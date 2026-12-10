// Provider metadata is informational. Only a dated, admitted issuer record can influence a forecast.
const fedRupeeUrl = 'https://www.federalreserve.gov/releases/h10/hist/dat00_in.htm';
const pibFeedUrl = 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3&reg=3';
const feedMonths = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
function sourceDate(day, month, year) {
  const m = feedMonths.indexOf(month.toUpperCase()) + 1;
  if (!m || +day < 1 || +day > 31) return '';
  return `${year.length === 2 ? '20' + year : year}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
async function readFeedUrl(url, fetcher) {
  const response = await fetcher(url, {signal:AbortSignal.timeout(4200), headers:{'User-Agent':'DrishtiDesk/1.0 (educational project; https://github.com/saarthakveeraraghavan-source/drishti-desk)', Accept:'*/*'}});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}
async function readSecCompany(symbol, cik, fetcher, checkedAt) {
  const url = `https://data.sec.gov/submissions/CIK${cik}.json`;
  const source = JSON.parse(await readFeedUrl(url,fetcher));
  if (+source.cik !== +cik) throw new Error('Filer identity mismatch');
  const recent = source.filings.recent;
  const items = [];
  for (let i = 0; i < recent.form.length && items.length < 2; i++) {
    const form=recent.form[i], date=recent.filingDate[i], accession=recent.accessionNumber[i];
    if (!/^(6-K|20-F)(\/A)?$/.test(form) || !/^\d{10}-\d{2}-\d{6}$/.test(accession) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (date > checkedAt.slice(0,10) || Date.parse(recent.acceptanceDateTime?.[i]) > Date.parse(checkedAt)) continue;
    const detail = recent.primaryDocDescription?.[i] || form;
    items.push({id:'SEC-'+accession,symbol,kind:'filing',date,publisher:'SEC EDGAR',title:`${source.name} filed Form ${form}`,passage:`${form} | ${date} | ${accession} | ${detail}`,url:`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll('-','')}/${accession}-index.htm`,locator:`EDGAR submissions · form, filingDate, accessionNumber, primaryDocDescription · ${accession}`,signal:0,caveat:'Filing metadata confirms that the document was filed. This record carries no direction for returns.'});
  }
  if (!items.length) throw new Error('No dated issuer records');
  return items;
}
async function readFedRupee(fetcher, checkedAt) {
  const html = await readFeedUrl(fedRupeeUrl,fetcher);
  if (!/Historical Rates for the Indian Rupee/i.test(html)) throw new Error('Unexpected currency table');
  const rows=[...html.matchAll(/<th\b[^>]*>\s*(\d{1,2})-([A-Z]{3})-(\d{2})\s*<\/th>\s*<td\b[^>]*>\s*([\d.]+)\s*<\/td>/gi)];
  for (const [,day,month,year,rate] of rows.reverse()) {
    const date=sourceDate(day,month,year);
    if(!date || date>checkedAt.slice(0,10) || !(+rate>0)) continue;
    return [{id:'FED-INR-'+date,symbol:'MARKET',kind:'market',date,publisher:'Federal Reserve Board',title:`Indian rupee at ${rate} per US dollar`,passage:`${day}-${month}-${year} | ${rate}`,url:fedRupeeUrl,locator:`H.10 · Historical Rates for the Indian Rupee · Date and Rate columns · ${date}`,signal:0,caveat:'Daily reference observation published weekly. Currency context carries no company-specific directional vote.'}];
  }
  throw new Error('No dated rate rows');
}
function feedXmlText(raw) {
  return raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/,'$1').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'").trim();
}
async function readPibNews(fetcher, checkedAt) {
  const xml=await readFeedUrl(pibFeedUrl,fetcher);
  if(!/<rss\b/i.test(xml)) throw new Error('RSS unavailable');
  const selected=[];
  for(const [,item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const title=feedXmlText(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const releaseId=item.match(/<link>https:\/\/(?:www\.)?pib\.gov\.in\/PressReleaseIframePage\.aspx\?PRID=(\d+)<\/link>/i)?.[1];
    if(!releaseId || !/\b(financ\w*|bank\w*|econom\w*|investment|industry|industries|exports?|manufacturing|energy|petroleum|technology|inflation)\b/i.test(title)) continue;
    selected.push({title,releaseId});
    if(selected.length===2) break;
  }
  const results=await Promise.allSettled(selected.map(async ({title,releaseId})=>{
    const url=`https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=${releaseId}`;
    const page=await readFeedUrl(url,fetcher);
    const officialTitle=page.match(/property=["']og:title["']\s+content=["']([^"]+)["]/i)?.[1];
    if (!officialTitle || feedXmlText(officialTitle).replace(/\s+/g,' ') !== title.replace(/\s+/g,' ')) throw new Error('Headline mismatch');
    const timestamp=page.match(/id=["']PrDateTime["'][^>]*>([\s\S]{1,400}?)<\/div>/i)?.[1] || '';
    const matched=timestamp.match(/\b(\d{1,2})\s+([A-Z]{3})\s+(20\d{2})\b/i);
    if(!matched) throw new Error('Missing publisher date');
    const date=sourceDate(matched[1],matched[2],matched[3]);
    if(!date || date>checkedAt.slice(0,10)) throw new Error('Invalid publisher date');
    const positive=title.match(/\b(growth|improves?|expands?|strengthens?|gains?|approves?|expansion)\b/i)?.[0];
    const negative=title.match(/\b(declines?|falls?|loss(?:es)?|weakens?|risk|crisis|shortage)\b/i)?.[0];
    const tone=positive && negative?'mixed':positive?'positive':negative?'negative':'unscored';
    return {id:'PIB-'+releaseId,symbol:'MARKET',kind:'headline',date,publisher:'Press Information Bureau, Government of India',title,passage:title,url,locator:`PIB English press desk · RSS item headline · release ${releaseId}`,signal:0,tone,caveat:`Headline tone: ${tone}${positive||negative?' (matched words: '+[positive,negative].filter(Boolean).join(', ')+')':''}. Government announcements are context only; headline tone has zero forecast weight.`};
  }));
  const items=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
  if(selected.length && !items.length) throw new Error('Unable to verify headline publication dates');
  return items;
}
// Last independently fetched source records from the hackathon. A failed refresh retains the historical source date.
const feedSnapshotAt = "2026-12-10T14:23:49.256Z";
const feedSnapshot = [
  [
    {
      "id": "SEC-0001067491-26-000044",
      "symbol": "INFY",
      "kind": "filing",
      "date": "2026-10-28",
      "publisher": "SEC EDGAR",
      "title": "Infosys Ltd filed Form 6-K",
      "passage": "6-K | 2026-10-28 | 0001067491-26-000044 | DISCLOSURE OF RESULTS OF OPERATIONS AND FINANCIAL CONDITION",
      "url": "https://www.sec.gov/Archives/edgar/data/1067491/000106749126000044/0001067491-26-000044-index.htm",
      "locator": "EDGAR submissions · form, filingDate, accessionNumber, primaryDocDescription · 0001067491-26-000044",
      "signal": 0,
      "caveat": "Filing metadata confirms that the document was filed. This record carries no direction for returns."
    },
    {
      "id": "SEC-0001067491-26-000042",
      "symbol": "INFY",
      "kind": "filing",
      "date": "2026-10-23",
      "publisher": "SEC EDGAR",
      "title": "Infosys Ltd filed Form 6-K",
      "passage": "6-K | 2026-10-23 | 0001067491-26-000042 | DISCLOSURE OF RESULTS OF OPERATIONS AND FINANCIAL CONDITION",
      "url": "https://www.sec.gov/Archives/edgar/data/1067491/000106749126000042/0001067491-26-000042-index.htm",
      "locator": "EDGAR submissions · form, filingDate, accessionNumber, primaryDocDescription · 0001067491-26-000042",
      "signal": 0,
      "caveat": "Filing metadata confirms that the document was filed. This record carries no direction for returns."
    }
  ],
  [
    {
      "id": "SEC-0001193125-26-492560",
      "symbol": "HDFCBANK",
      "kind": "filing",
      "date": "2026-12-10",
      "publisher": "SEC EDGAR",
      "title": "HDFC BANK LTD filed Form 6-K",
      "passage": "6-K | 2026-12-10 | 0001193125-26-492560 | FORM 6-K",
      "url": "https://www.sec.gov/Archives/edgar/data/1144967/000119312526492560/0001193125-26-492560-index.htm",
      "locator": "EDGAR submissions · form, filingDate, accessionNumber, primaryDocDescription · 0001193125-26-492560",
      "signal": 0,
      "caveat": "Filing metadata confirms that the document was filed. This record carries no direction for returns."
    },
    {
      "id": "SEC-0001193125-26-490195",
      "symbol": "HDFCBANK",
      "kind": "filing",
      "date": "2026-12-08",
      "publisher": "SEC EDGAR",
      "title": "HDFC BANK LTD filed Form 6-K",
      "passage": "6-K | 2026-12-08 | 0001193125-26-490195 | FORM 6-K",
      "url": "https://www.sec.gov/Archives/edgar/data/1144967/000119312526490195/0001193125-26-490195-index.htm",
      "locator": "EDGAR submissions · form, filingDate, accessionNumber, primaryDocDescription · 0001193125-26-490195",
      "signal": 0,
      "caveat": "Filing metadata confirms that the document was filed. This record carries no direction for returns."
    }
  ],
  [
    {
      "id": "FED-INR-2026-12-04",
      "symbol": "MARKET",
      "kind": "market",
      "date": "2026-12-04",
      "publisher": "Federal Reserve Board",
      "title": "Indian rupee at 92.9700 per US dollar",
      "passage": "4-DEC-26 | 92.9700",
      "url": "https://www.federalreserve.gov/releases/h10/hist/dat00_in.htm",
      "locator": "H.10 · Historical Rates for the Indian Rupee · Date and Rate columns · 2026-12-04",
      "signal": 0,
      "caveat": "Daily reference observation published weekly. Currency context carries no company-specific directional vote."
    }
  ],
  [
    {
      "id": "PIB-2347886",
      "symbol": "MARKET",
      "kind": "headline",
      "date": "2026-12-10",
      "publisher": "Press Information Bureau, Government of India",
      "title": "Ministry of Panchayati Raj Holds Second Regional Workshop in Kolkata to Facilitate Effective Implementation of 16th Finance Commission Recommendations for Rural Local Bodies",
      "passage": "Ministry of Panchayati Raj Holds Second Regional Workshop in Kolkata to Facilitate Effective Implementation of 16th Finance Commission Recommendations for Rural Local Bodies",
      "url": "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2347886",
      "locator": "PIB English press desk · RSS item headline · release 2347886",
      "signal": 0,
      "tone": "unscored",
      "caveat": "Headline tone: unscored. Government announcements are context only; headline tone has zero forecast weight."
    }
  ]
];
export async function fetchLiveFeed(fetcher=fetch) {
  const checkedAt=new Date().toISOString();
  const sources=[['SEC EDGAR · Infosys',()=>readSecCompany('INFY','0001067491',fetcher,checkedAt)],['SEC EDGAR · HDFC Bank',()=>readSecCompany('HDFCBANK','0001144967',fetcher,checkedAt)],['Federal Reserve · INR/USD',()=>readFedRupee(fetcher,checkedAt)],['PIB · economic headlines',()=>readPibNews(fetcher,checkedAt)]];
  const results=await Promise.allSettled(sources.map(([,read])=>read()));
  const items=[],providers=[];
  results.forEach((result,i)=>{
    const name=sources[i][0];
    if(result.status==='rejected') {
      const cached=feedSnapshot[i];
      items.push(...cached.map(item=>({...item,retrieval:'snapshot',retrievedAt:feedSnapshotAt})));
      providers.push({name,status:'cached',detail:'Refresh failed ('+(result.reason?.message || 'provider unreachable')+'). Showing archived source records from '+feedSnapshotAt.slice(0,10)+'.'});
      return;
    }
    items.push(...result.value.map(item=>({...item,retrieval:'live',retrievedAt:checkedAt})));
    providers.push({name,status:result.value.length?'ok':'empty',detail:result.value.length?`${result.value.length} dated records · latest ${result.value.map(x=>x.date).sort().at(-1)}`:'No economic headlines in the current feed.'});
  });
  items.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  return {checkedAt,items,providers};
}
