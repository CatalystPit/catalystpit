# Search-demand and whole-market relevance
December 24, 2026. Owner-approved scope: search phrase research, public competitor gaps,
fresh catalyst intent, long-tail questions, every public research feature, AI retrieval, and daily
performance review. All changes are read-only or static; no additional vendor, cron, storage
schema, subscriptions, scraping service or paid keyword tools. Existing hosting usage may vary.

## 1. Real search demand and measurement
Use Google Search Console and Bing Webmaster Tools first, with actual query reports and separate
page reports. The private owner report collects dated impressions, clicks and positions—not
search volume, not a site-wide estimate, not a query-to-URL join. Do not commit private
analytics exports to the public repository. Query rows that are absent from a report are unmeasured.
The existing owner growth desk remains the reporting cadence; do not create another application job.

Observed search themes in the owner dashboards include company names, stock prices, ticker symbols,
market movers/unusual volume, RSI screener, executive purchases, congressional disclosures and
individual stock catalysts. The survey is a dated sample, not exhaustive or evidence of rankings
for all securities. The actual values and queries belong in the owner's private report.

## 2. Competitor gap audit (public features, not claimed competitors' keyword volumes)
- [Finviz maps and screener](https://finviz.com/blog/new-stock-market-maps-for-market-cap-52-week-highs-lows-themes-and-insider-trading/):
  market-cap maps, highs/lows, market themes and insider activity. Our existing /heatmap,
  /market-discovery, /screener and /insiders address matching research intents, with the
  source-linked disclosure monitor to differentiate. The new tools directory routes the questions.
- [Stock Analysis screener](https://stockanalysis.com/stocks/screener/): stock price, market cap,
  performance, indicators, financials and valuation filters. Route equivalent supported intent
  to the screener, ticker research, technical analysis and public stock comparison. Do not claim
  parity in data fields or rank; analyst and other unavailable fields are not advertised.
- The differentiators are dated SEC Form 4 and 8-K research, congressional reports and 13F
  context. Use reported dates and primary evidence, not inferred motives or price causes.
- [Google generative AI feature guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide):
  useful crawlable content and ordinary SEO matter; special markup/llms.txt is not required.
  The lightweight AI directory is a navigation convenience, not a guaranteed ranking factor.

## 3–4. Actual catalyst and long-tail search intent
The canonical ticker server renders questions and results from the existing guest-safe view,
including verified identity, actual price ranges and dates, available filed balance-sheet facts,
reported annual dividends, and item-classified material 8-K research with verified SEC URL.
Recent 8-K theme/date can appear in the metadata only when a verified event fits the snippet
alongside real price and evidence. Preserve stable stock identity in titles, canonicals and
robots gates. Do not manufacture headlines, missing metrics, 52-week ranges from shorter windows,
future events, or a reason for a price change. Existing news/filings/insider/context answers stay
in place. No extra query or provider call per stock, no per-query URL, no popularity allowlist.

## 5. Public feature coverage
The shared question registry covers each actual public research room and maps chart and
comparison workspaces to indexable substantive guides. The tools directory links the existing
screens, stock directory, filing monitors, financial comparison, market maps, news, calendars,
short interest, ETFs, and disclosure research. A concise contextual feature answer is shown
in the shared footer of relevant feature routes. The chart guide is a single indexable landing
page, not a page for every chart setting. Interactive chart/compare state is kept noindex.
Authenticated watchlist and portfolio, unverified crypto coverage, community and account
surfaces stay excluded from indexing; legal pages and original articles retain their own copy.
Existing article and screen metadata is authoritative; do not create duplicate keyword pages.

## 6. AI search
Each actual question is paired with its canonical destination. The stock questions are rendered
as normal accessible HTML, with dates, availability and original source links where applicable.
The AI-readable directories and research sitemap include the two new guide URLs and the
verified-named-stock/ADR eligibility rule. The existing fixed AI observation panel remains
comparable. Never claim that an AI platform cited a page unless the answer/source was observed.

## 7. Daily owner review (existing automation only)
Export or read current and comparable prior periods in each actual engine. Use the script below
on local files; the candidate inventory lists every eligible ticker and query family, but those
are proposed target questions, **not measured demand**. The actual publishing function uses the
guest coverage for that ticker. The separate query queue ranks observed top-10/zero-click
opportunities, preserves missing data as unavailable, and compares equal-length disjoint periods.
Check actual AI visibility first (Bing AI Performance, Google generative AI report if available,
and the existing non-brand citation panel). Then review Google/Bing query/page performance,
indexability and changed-stock sitemap. Retain raw observations privately. Never sum different
engine or dimension metrics, and do not auto-publish a proposed keyword or claim rankings.

```sh
node scripts/search-demand.mjs --sitemaps private/sitemaps \
  --from YYYY-MM-DD --to YYYY-MM-DD --google-query private/google-query.csv \
  --bing-query private/bing-query.csv --output private/search-demand.json
# Add --google-previous-query/--bing-previous-query and --previous-from/--previous-to
# when an equal-length, non-overlapping prior export from that engine is available.
```

The existing growth-followup operator report also includes full query-candidate coverage
and separate observed intent queues. No export is generated by the public site.

## Release gates
The existing fast CI runs the 12,748-ticker fixture, all feature routes and workspace dispositions,
actual read-only stock directory and canonical inventory, and bounded real page bundles.
Reconcile preview sitemap/directory and verify representative large and obscure tickers,
fresh source-linked events, two new guides, direct feature question, robots and canonical URLs.
The preview is not evidence that a search platform has indexed or ranked the pages.
