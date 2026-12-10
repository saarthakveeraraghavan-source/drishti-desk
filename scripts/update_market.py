#!/usr/bin/env python3
"""Rebuild the snapshot or append one locally downloaded SEC N-PORT XML report."""
import argparse
import calendar
import json
import math
import re
from datetime import date
from pathlib import Path
from xml.etree import ElementTree

DATA = Path(__file__).resolve().parents[1] / 'data' / 'market.json'
SYMBOLS = {
    'INE009A01021': 'INFY', 'INE040A01034': 'HDFCBANK',
    'INE467B01029': 'TCS', 'INE002A01018': 'RELIANCE',
}
ADJUSTMENTS = {
    'HDFCBANK': ('2025-08-27', 'https://www.hdfc.bank.in/content/dam/hdfcbankpws/in/en/personal-banking/about-us/stakeholders-information/disclosures/other-stock-exchange-disclosure/18/28aug2025-se-disclosure-allotment.pdf'),
    'RELIANCE': ('2024-10-28', 'https://www.ril.com/sites/default/files/2024-10/SE_29102024.pdf'),
}


def from_xml(path, accession, filed):
    doc = ElementTree.parse(path).getroot()
    for node in doc.iter():
        node.tag = node.tag.split('}')[-1]
    if doc.findtext('.//genInfo/seriesId') != 'S000022341':
        raise ValueError('Expected iShares India 50 ETF series S000022341')

    monthly = doc.find('.//monthlyTotReturn[@classId="C000064225"]')
    if monthly is None:
        raise ValueError('Missing INDY share-class returns')
    holdings = {}
    for holding in doc.findall('.//invstOrSec'):
        isin = holding.find('identifiers/isin')
        symbol = SYMBOLS.get(isin.get('value')) if isin is not None else None
        fx = holding.find('currencyConditional')
        currency = fx.get('curCd') if fx is not None else holding.findtext('curCd')
        if symbol and holding.findtext('units') == 'NS' and currency == 'INR':
            if symbol in holdings:
                raise ValueError(f'Multiple holdings with the same ISIN for {symbol}')
            row = {'shares': float(holding.findtext('balance')), 'usd': float(holding.findtext('valUSD'))}
            if fx is not None and fx.get('exchangeRt'):
                row['inrPerUsd'] = float(fx.get('exchangeRt'))
            holdings[symbol] = row

    return {
        'period': doc.findtext('.//genInfo/repPdDate'), 'filed': filed, 'accession': accession,
        'monthlyReturns': [float(monthly.get(f'rtn{i}')) for i in (1, 2, 3)], 'holdings': holdings,
    }


def build(records):
    if not records:
        raise ValueError('No SEC reports supplied')
    records = sorted(records, key=lambda record: record['period'])
    dates = []
    series = {symbol: [] for symbol in [*SYMBOLS.values(), 'BENCHMARK']}
    previous_quarter = None
    benchmark = 100.0
    for record in records:
        period = date.fromisoformat(record['period'])
        filed = date.fromisoformat(record['filed'])
        accession = record['accession']
        if filed < period or not re.fullmatch(r'\d{10}-\d{2}-\d{6}', accession):
            raise ValueError(f'Invalid filing metadata for {period}')
        if period.month % 3 or period.day != calendar.monthrange(period.year, period.month)[1]:
            raise ValueError(f'Expected a calendar quarter end, received {period}')
        quarter = period.year * 4 + (period.month - 1) // 3
        if previous_quarter is not None and quarter != previous_quarter + 1:
            raise ValueError(f'Quarterly series has a gap or duplicate at {period}')
        returns = record['monthlyReturns']
        if len(returns) != 3 or any(not math.isfinite(r) or r <= -100 for r in returns):
            raise ValueError(f'Invalid reported returns for {period}')
        if previous_quarter is not None:
            benchmark *= math.prod(1 + r / 100 for r in returns)
        previous_quarter = quarter
        dates.append(record['period'])
        series['BENCHMARK'].append(round(benchmark, 8))
        record['url'] = f"https://www.sec.gov/Archives/edgar/data/1100663/{accession.replace('-', '')}/{accession}-index.htm"
        if set(record['holdings']) != set(SYMBOLS.values()):
            raise ValueError(f'Incomplete holdings for {period}')
        for symbol, holding in record['holdings'].items():
            if any(not math.isfinite(holding[key]) or holding[key] <= 0 for key in ('shares', 'usd')):
                raise ValueError(f'Invalid holding for {symbol} on {period}')
            mark = holding['usd'] / holding['shares']
            if symbol in ADJUSTMENTS and record['period'] < ADJUSTMENTS[symbol][0]:
                mark /= 2
            series[symbol].append(round(mark, 8))

    return {
        'asOf': dates[-1], 'frequency': 'quarterly', 'dates': dates, 'series': series,
        'benchmark': {
            'symbol': 'INDY', 'name': 'iShares India 50 ETF', 'unit': 'USD total-return index, base 100',
            'sourceUrl': 'https://www.ishares.com/us/literature/summary-prospectus/sp-ishares-india-50-etf-3-31.pdf',
        },
        'source': {
            'name': 'iShares Trust via SEC EDGAR', 'url': 'https://www.sec.gov/data-research/sec-markets-data/form-n-port-data-sets',
            'description': 'Quarter-end USD fund valuations per Indian share. N-PORT Part C gives shares and USD value. Part B.5 gives monthly ETF total returns. The comparison fund tracks the Nifty 50. Equity marks exclude cash dividends.',
            'mirror': 'https://huggingface.co/datasets/trader298/sec-nport', 'mirrorLicense': 'CC0-1.0',
            'units': 'USD per share, back-adjusted for the listed 1-for-1 bonus issues.',
        },
        'adjustments': {s: {'recordDate': d, 'divisorForEarlierMarks': 2, 'sourceUrl': u} for s, (d, u) in ADJUSTMENTS.items()},
        'records': records,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--filing', type=Path)
    parser.add_argument('--accession')
    parser.add_argument('--filed')
    args = parser.parse_args()
    filings = json.loads(DATA.read_text())['records']
    if args.filing:
        if not args.accession or not args.filed:
            parser.error('Pass --accession and --filed YYYY-MM-DD with --filing')
        row = from_xml(args.filing, args.accession, args.filed)
        filings = [r for r in filings if r['period'] != row['period']] + [row]
    result = build(filings)
    temporary = DATA.with_suffix('.json.tmp')
    temporary.write_text(json.dumps(result, indent=2) + '\n')
    temporary.replace(DATA)
    print(f"Verified {len(filings)} quarterly reports through {result['asOf']}")
