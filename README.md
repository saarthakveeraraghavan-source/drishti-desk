# Drishti Desk

An evidence-linked, multi-agent paper research desk for Indian equities, built during PromptWaves, December 2026. Education and paper scenarios only. Forecasts can be wrong and real investments can lose money.

## AI assistance

OpenAI Codex (GPT-6) assisted with research, implementation, tests, documentation and demo production. The running desk's statistical models and rules are disclosed separately below. No participant or team role is attributed to the coding assistant.

[Open the public desk](https://drishti-desk-promptwaves.veeraraghava-5150.chatgpt.site) · [Submission screenshots and demo](submission/media/)

## Run it

Use Node.js 22 or later. No packages or API keys are required.

```sh
npm start
npm test
npm run build
```

Open http://127.0.0.1:4178 after starting the server. The build emits an ES-module Worker at `dist/server/index.js`. The local HTTP adapter runs the same verification logic as the public deployment.

## A 90-second judge walkthrough

1. Open **Research**, select HDFC Bank and save the baseline forecast receipt. Inspect a source passage and its dated market record.
2. In **Shock room**, select **Policy decision** and click **Verify and rerun**. The archived RBI passage records a 50 basis point repo-rate increase on December 4. The desk uses the accepted event once and the HDFC model drops four percentage points under its declared rate-sensitivity assumption.
3. Run **Unverified rumour** and **Poisoned document**. The trail identifies the missing source or instruction-like text, with zero numerical effect. Repeating an admitted event also gives zero additional weight.
4. Paste an original passage and a specific source URL to try your own case. Supported issuer and central-bank HTML releases can be fetched independently. Unmatched documents go to review. The dated, attributed catalog also supports verified PDF passages.
5. Inspect **Portfolio** for exposure, cash and stress outcomes. **Evidence** shows dates and retrieval status for fresh or cached sources. Runs and saved receipts are scoped to the browser.

## Research design

The market analyst estimates the probability of outperforming the iShares India 50 ETF over one reported quarter. It finds up to 12 prior periods with similar trailing excess price returns, then counts wins over their subsequent matured quarters. Four pseudo-wins and four pseudo-losses shrink the probability toward 50%. The filing analyst assigns a bounded directional overlay to eligible, dated disclosures. The risk skeptic challenges the estimate using recent drawdown. The judge reconciles those contributions and admits numerical shock effects only from the verifier. These agents are deterministic statistical and rule-based programs, with no hosted language model or per-run model fee.

The interface displays a Brier score for expanding-window, out-of-sample **price-only** predictions. At the December build there are only six scored outcomes per company. This small retrospective evaluation cannot establish calibration. Filing signs, drawdown slopes, and sector sensitivity to rate changes are modeling assumptions. The HDFC sensitivity models funding pressure; repricing can have different effects in practice. Public verification of a rate decision establishes the event, not the accuracy of its portfolio implications.

The price record contains quarterly, split/bonus-adjusted USD fund marks. The comparator is a fund tracking Nifty 50. Its USD total return includes distributions, while individual equity marks exclude cash dividends. September 30 is the most recent price observation in the build, filed November 23. The dashboard checks newer company filings, rupee observations, and news separately. It has no intraday equity feed. The paper replay uses period-end marks, omits costs and filing-publication lag, and is an illustrative stress exercise. Cash earns zero. A drawdown trigger is evaluated only when marks arrive.

The long-only allocator holds cash when the estimated probability is at or below 50%. Limits are 18% per position, 27% per sector and 5% modeled loss across three named stress scenarios. At an observed drawdown of 8% the replay locks future allocations to cash. Losses can exceed these assumptions between observations. A risk-off result with 100% cash is a valid decision.

## Provenance and data sources

| Source | Input and audit location |
|---|---|
| [SEC Form N-PORT datasets](https://www.sec.gov/data-research/sec-markets-data/form-n-port-data-sets), [CC0 structured mirror](https://huggingface.co/datasets/trader298/sec-nport) | 13 iShares India 50 ETF quarterly reports, September 2023 through September 2026. Part C holdings and Part B.5 fund returns. Each record in [market.json](data/market.json) contains the specific EDGAR filing, publication date, holdings, and returns. |
| [iShares India 50 ETF prospectus](https://www.ishares.com/us/literature/summary-prospectus/sp-ishares-india-50-etf-3-31.pdf) | Comparator mandate. Bonus-issue references for HDFC Bank and Reliance are stored under `adjustments` in the market dataset. |
| Infosys, TCS, HDFC Bank and Reliance investor relations | Issuer-reported results. The [evidence catalog](data/evidence.json) records exact passages, URLs, dates, and page or section locators. |
| Reserve Bank of India | December 2026 monetary policy decision and urban consumer confidence survey. Dates, attributed short excerpts and retrieval locators appear in the same catalog. |
| [SEC submissions](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) | Latest accessible EDGAR filings for Infosys and HDFC Bank, with accession-specific URLs. |
| [Federal Reserve H.10](https://www.federalreserve.gov/releases/h10/hist/dat00_in.htm) | Dated INR per USD reference observations, published weekly. |
| [Press Information Bureau](https://www.pib.gov.in/ViewRss.aspx?lang=1&reg=3) | Economic headlines with publisher attribution. Headline tone is contextual and receives zero numerical weight. |

The live endpoint caches results for five minutes and labels provider failures and dated fallback records. External intake requires an eligible HTTPS primary-source host and passage matching. Unseen language and independently unavailable documents can result in abstention. The checks reduce manipulation risk without claiming general detection. User submissions cannot execute tools or change allocation limits.

To extend the price history, download an original India 50 ETF N-PORT XML from EDGAR, then run `python3 scripts/update_market.py --filing FILE --accession ACCESSION --filed YYYY-MM-DD`. Run without options to rebuild the derived series from the archived records.

## Demo production

The screenshots and video show the running desk. Synthetic narration uses Piper and the [LJSpeech voice](https://huggingface.co/rhasspy/piper-voices/blob/v1.0.0/en/en_US/ljspeech/medium/MODEL_CARD). Sources and links in the demo are provided for education. The project has no order-routing code or live brokerage integration.
