# Authoritative calculations

Every financial metric Catalyst Pit publishes has **one** implementation. This file says which one.

It exists because the same metric was being computed in several places with different rules, and the
copies disagreed. Each row below was a real defect, found in production, after release:

- `insider_net_90d` had three implementations. Two ticker-level ones applied a price-sanity rule; the
  nightly aggregate did not, and also subtracted every non-BUY. The public default `/screener` opened
  with **LONA at $9,919,160,504** (a warrant exercise, share count stated ÷1000, on a $2.57 stock) and
  **LOOP at $3,226,556,313**. Two filings were **71.3%** of the market-wide "insiders bought" figure.
- The staleness query had four copies. The one that shipped was **invalid SQL** — a missing comma
  between two CTEs — while three hand-written reconstructions passed against a real database.
- Average volume stood in for actual volume when a bar was missing, and
  `coalesce(excluded.price, screener_stocks.price)` republished a delisted security's last price as
  today's, for as long as it stayed missing.

**If you are adding a metric that already appears below, import it. Do not write a second one.**

---

## Insider dollars

| | |
|---|---|
| **Definition** | Net open-market insider dollars over a window: purchases minus sales. |
| **Authority** | `src/lib/insider-price-sanity.mjs` |
| **Functions** | `irreconcilableSql`, `netSql`, `netContributionSql`, `valueWithheldSql`, `sideTotalSql`, `gatedTradesSql`; per row, `valueIsIrreconcilable` |
| **Session basis** | Transaction date, compared against our licensed close **on or before** it. |
| **Price basis** | `tiingo_split_adj` only. A security with no licensed close is **not judged**. |
| **Eligibility** | Only `BUY` and `SELL` are judged, and only they contribute. A grant, option exercise, gift, conversion or tax withholding contributes **zero** — never a negative. A stated price more than `MAX_RECONCILABLE_PRICE_RATIO` (10×) from our close, in either direction, has its **dollar figure withheld**; shares, person, role, dates and the filing link are published as filed. |
| **Missing data** | Four distinct states, never collapsed: a stated figure; a genuine zero (798 code-P rows file a price of 0); `null` + `valueWithheld: true` (filed but unreconcilable); `null` + `valueWithheld: false` (no figure filed). A window whose every market row was withheld reports `null`, **not 0** — zero is the claim "bought and sold to a wash". |
| **Consumers** | `screener-data.js` (nightly aggregate → `insider_net_90d`, and from there the screener, Market Discovery and the export) · `ticker-seo.mjs` · `ticker-insiders.mjs` · `insider-queries.mjs` · `api/insiders` (pulse, heatmap, notable) · `confluence.js` · `consensus/setup-board.js` · `api/cron/pit-snapshot` · `x-reply-context.mjs` · `api/bulls-bears` |
| **Regression test** | `verify-insider-net-parity.mjs`, `verify-insider-price-sanity.mjs` · fixtures: LONA, LOOP, UUU, PAM, TSLA (Musk's $23.34 strike against a $404.66 close must stay published) |

## Volume, and what a missing bar may still say

| | |
|---|---|
| **Definition** | Actual session volume, 30-session average volume, and their ratio. |
| **Authority** | `src/lib/market/volume-staleness.mjs` |
| **Functions** | `classifyStaleness`, `resolveSessionFacts`, `summariseStaleness`, `policyFor` |
| **Session basis** | The latest **completed** session, chosen by `pickSessionDates` (quorum), never `max(date)`. Gaps are counted in **licensed sessions**, not calendar days. |
| **Price basis** | `tiingo_split_adj`. |
| **Missing data** | Seven classes. `volume` is null in every class but `current` — **average volume may never stand in for actual volume**. `price` and `changePct` require a current bar, with no carry-forward: that is what makes "no stale figure reaches a ranking of current activity" provable in one step, since every discovery panel filters `price >= 1`. A still-listed security keeps its stored average for up to `STALE_SESSION_LIMIT` (5) sessions. |
| **Consumers** | `screener-data.js` → `screener_stocks`, and every surface that reads it |
| **Regression test** | `verify-volume-staleness.mjs` (50 checks, three consecutive rebuilds per case) · `verify-rebuild-write-path.mjs` (the real SQL against disposable Postgres) · fixtures: AES, IPXG, FULC, TGL, OMH |

## Relative strength index (RSI 14)

| | |
|---|---|
| **Authority** | `src/lib/chart/chart-indicators.mjs` — `rsiValues` (per bar), `rsiLatest` (the column). The chart's `rsi()` plot and both screener writers call these; `screener-data.js` computes none of it. |
| **Session basis** | Whatever candles the caller passes. `backfillTechnicals` and `rebuildScreener` both read `ticker_daily_candles`. |
| **Formula** | Wilder smoothing: seeded on the first 14 bars, then `(prev*(n-1)+current)/n`, which is an EMA of period `2n-1`. **Not** an average of the last 14 gains and losses. |
| **Missing data** | Fewer than `n+1` closes → `null`, never `0`. An unbroken advance is exactly `100` and an unbroken decline exactly `0` — defined answers, not divide-by-zero. |
| **Consumers** | The screener table and its RSI filters, the chart's RSI pane, screener presets and screens. |
| **Regression test** | `verify-indicator-authority.mjs` — asserts the column and the drawn line are the **same number bit for bit** on ten liquid symbols, and that `screener-data.js` contains no second formula |
| **⚠️ What this fixed** | Two formulas disagreeing by up to **18.93 points**: WMT read 23.51 in the screener and 42.44 on its chart, so an "RSI below 30" screen returned a security whose own chart showed it neutral. TSLA sat on opposite sides of 50. |

## Why a security has no current bar

| | |
|---|---|
| **Authority** | `src/lib/market/stale-candles.mjs` — `buildStaleCandlesQuery`, `staleRowToSignals` |
| **Eligibility** | Removal must be **evidenced**, dated and specific to the security. Only a Form 25/25-NSE, or item 2.01 corroborated within 30 days by 3.01/5.01/Form 25 from the **same CIK**, counts. **Item 3.01 alone never does** — it covers a cured deficiency and an exchange transfer as well as a delisting. A symbol whose CIK now files under a different ticker is `symbol_changed`, guarded against share classes. |
| **Missing data** | An unusable gap (null, zero, negative, fractional, boolean) is `unknown_gap`, never "recent". |
| **Regression test** | `verify-stale-candles-sql.mjs` — executes the **shipped** text against production and asserts no caller keeps a copy |

## Completed trading session

| | |
|---|---|
| **Authority** | `src/lib/market/session-quorum.mjs` — `pickSessionDates`, `SESSION_QUORUM_FLOOR`, `SESSION_QUORUM_FRACTION` |
| **Rule** | A date qualifies on row count against the median of recent dates. **`max(date)` is not a session** — a half-ingested day has a date and almost no rows. |
| **Consumers** | `licensedEod` in `screener-data.js` · `eod-change.mjs` · `movers-store.js` · the staleness monitor and audit |

## Vendor refusals

| | |
|---|---|
| **Authority** | `src/lib/market/seed-policy.mjs` — `classifySeedFailure`, `classifySeedPass`, `SEED_BACKOFF_DAYS` |
| **Rule** | `tiingo.mjs` returns a **structured** refusal; it does not throw. Only HTTP 404 is a statement about the symbol (30-day backoff). 403 is entitlement (7 days); timeout, network and 5xx are `vendor_error` (1 day); a missing key is `unconfigured` (1 day). An unrecognised reason falls to `vendor_error`, **never** to `unknown`. |
| **Missing data** | Six pass outcomes: `idle`, `deferred`, `seeded`, `refused`, `partial`, `vendor_down`. Only `vendor_down` is unhealthy. `threw` and `skipped` describe the pass not running and are recorded, never left as yesterday's verdict. |
| **Regression test** | `verify-seed-failure-classes.mjs` — the six reason strings are scraped out of `tiingo.mjs`, so a seventh cannot appear unclassified |

## Form 4 marker attribution

| | |
|---|---|
| **Authority** | `src/lib/chart/evidence-markers.mjs` — `markerLabelFor` |
| **Rule** | Every visible insider buy/sell arrow carries its direction label. Same-bar buys and sells are distinct. A single transaction with a known filed role may be named. A single canonical evidence item containing multiple transactions may name a role only when every row has the same positive reporting-owner CIK and the same verified lead role; otherwise it gets a group label. Multiple evidence items get a count rather than a reconstructed total. The historical timeline uses shared price and economic-identity gates, withholds group dollars when any amount is unreliable/uncertain, and never changes filing placement or the Evidence toggle. |
| **Date basis** | Date-only Postgres columns render with `timeZone: 'UTC'`. Without it a `2026-08-12` date shows as "Aug 11" west of UTC. |
| **Regression test** | `verify-chart-insider-attribution.mjs` · fixtures: TSM (32 records / 31 people), FCNCA (50 records / 1 buyer), MAIR (single), MTDR, LAC |

## Split-adjusted history

| | |
|---|---|
| **Authority** | `src/lib/market/eod-append.mjs` — `extendTicker`; `candles.mjs` — `tiingoDailyToCanonical`, `assertCanonicalCandles` |
| **Rule** | `ticker_daily_candles` is split-adjusted **by contract**. A split re-bases the whole series, so appending across one is refused unless the full refetch succeeds — stale-but-consistent beats an 8,160% move on the homepage. Provenance (`splitFactor`), never an inferred ratio. |
| **Regression test** | fixtures: RUBI (1-for-84.9), AZI (1-for-50), ZNB (1-for-8) |

---

## Workspace earnings, concentration and historical price research

| metric | authority and missing-data rule |
|---|---|
| Earnings timing | `earnings-next.mjs` computes reporting estimates; `research/earnings-research.mjs` only renders the source basis. A passed estimate is due, not observed; actual Item 2.02 filings are separate. Unknown dates are unavailable. |
| EPS and historical revenue | `sec/statement-history.mjs` exact-period, accession-linked amounts. Basic and diluted EPS remain distinct and are never differenced. Broad revenue and contract revenue are distinct concepts; missing cells are withheld. |
| Portfolio concentration / dollar gain leaders | `portfolio/portfolio-math.mjs:portfolioInsights` uses the existing valuePortfolio rows, only priced holdings; missing holdings are counted and partial coverage labelled. |
| Hypothetical current-holdings price return | `portfolio/portfolio-math.mjs:portfolioBackcast` sums current shares at validated split-adjusted closes via valuePortfolio, normalizes to the first common date; SPY normalized on the same dates. All holdings and SPY are mandatory; missing or invalid history suppresses the chart. No transactions, dividends, cashflows, realized or actual performance. `/api/portfolio/history` reads archived licensed data only. |
| Watchlist snapshot columns | `market/workspace-reference.js` exact-symbol join of the same screener snapshot; no alternate valuation calculations, price or entitlement override. Missing data stays null. Preferences are browser-local and account/list scoped. |

Regression: `scripts/verify-earnings-portfolio-watchlist.mjs` plus `verify-render.mjs`.

## ETF, short interest, chart discovery and research maps

| Metric | Authority and missing-data rule |
|---|---|
| ETF net assets / holdings exposure | `research/nport.mjs` reads the actual publicly filed N-PORT series, checks SEC ticker→CIK/series/class identity and the XML series/registrant. Position weights are signed as filed, not normalized. Asset-category sums cover every weighted row; unknown weights excluded and coverage reported. No sponsor 13F substitution, live AUM, NAV or expense ratio estimates. |
| Short-interest rankings | `research/universe-store.js:marketShortInterest` uses one common maximum FINRA settlement; published raw quantities, change and days to cover, no recomputation or legacy float. |
| Candlestick and chart pattern tags | `chart/chart-patterns.mjs` extracted unchanged from screener-data.js; both the screener and discovery call this implementation. No tag when insufficient or missing data. |
| Similar chart score | `research/chart-discovery.mjs:similarReturnScore` uses `stock-comparison.mjs:pearson` on overlapping consecutive completed-session returns, minimum 20 pairs, guarded OHLC and continuity. Not a prediction. |
| Factor cohorts and private heatmaps | `research/market-research.mjs` uses existing snapshot market cap, 1-month performance and P/E. Private portfolio area uses existing marketValue, watchlist equal area; no price recalculation, new quote request or shared cache. Map colors share heatmap-layout.mjs. |

Regression: `scripts/verify-market-research-expansion.mjs`, `verify-charting-and-comparison.mjs` and `verify-render.mjs`.

## Not yet consolidated

Stated here so the gaps are visible rather than discovered:

| metric | status |
|---|---|
| SMA 20/50/200, ATR, 52-week extremes, perf 1w–1y | **Two writers** — `rebuildScreener`'s chunk loop and `backfillTechnicals` — but now one formula each, since both call the same helpers in `screener-data.js`. The completed-session gate is still not shared between them. |
| Market breadth | `market-breadth` cron; its universe is known to have jumped 191 → 1,085 names on 2024-09-12. |
| Issuer trading symbols | 499 insider rows carry 19 values that are not symbols — `GEF, GEF-B`, `NASDAQ:DHC`, `&QUOT;OMEX&QUOT;`, a bare CIK. From the filer's hand-typed `issuerTradingSymbol`. **Reported and ratcheted by `verify-same-day-accessions`, not corrected** — needs an ingestion change and a production backfill. |

## Rule for future changes

1. Check this file before computing a financial metric.
2. If the metric is listed, **import the authority**. Do not restate its SQL, its threshold or its sign rule — not even "just this once, inline".
3. If you add a metric, add a row here, name a regression test, and say what it does with missing data.
4. If you find two implementations of one metric, that is a defect whether or not they currently agree. They will not keep agreeing.




## Calendar, recorded portfolio activity and custom alerts (roadmap 3/9/10)

| Metric or fact | Authority / unavailable rule |
|---|---|
| Published US economic schedule | `research/economic-calendar.mjs` parses official BLS ICS and BEA release tables, preserves Eastern timestamps and labels Fed meeting dates tentative (official schedule verified Dec 22, 2026). A failed source is displayed as unavailable, not an empty schedule. No forecast, consensus or actual value inferred. |
| Estimated upcoming earnings cohort | `research/earnings-calendar.mjs:estimateCalendar` calls `earnings-next.mjs:resolveNextEarnings` on distinct issuer-specific archived Item 2.02 dates, no mixed CIKs or insufficient histories. These are estimates only. The source is the top-500 equity universe, not market-wide coverage. |
| Hypothetical portfolio drawdown / relative return | `portfolio/portfolio-math.mjs:portfolioHistoryRisk` uses only the common observations produced by `portfolioBackcast`; no claim of actual account risk or performance, no missing holdings dropped. Relative return is percentage-point difference. |
| Recorded purchases, realized gains and dividend cash | `portfolio/portfolio-math.mjs:validateActivity` reuses `valuePosition` and `mergePosition` for average-cost holdings; only transactions explicitly recorded in the private journal are counted. Gross gain excludes fees/taxes; no historical activity inferred. Journal write and holding mutation are one atomic SQL statement, with owner and exact pre-mutation state required. |
| Completed-session RSI / volume alerts | `alerts/custom-alert-data.js` uses `rsiLatest` with the existing 253-close screener rebuild window and verified Tiingo bars. Volume requires the existing published screener volume to match the latest licensed actual bar and price. Missing/degraded data never fires; no intraday volume claim. |
| Custom public-event alerts | `alerts/custom-alert-rules.mjs` matches SEC Item 2.02 or canonical `alertsFor` evidence on public time after the arm watermark. Evidence rules reuse the existing evidence worker and shared batch context; no alternative 13F/insider/congress predicate. In-app delivery uses existing atomic claim/insert. |

Regression: `scripts/verify-calendar-portfolio-alerts.mjs` and `scripts/verify-portfolio-activity-postgres.mjs` (disposable PGlite, never production).
