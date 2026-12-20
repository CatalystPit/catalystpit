# Market capitalization: common-equity authority

Reviewed December 20, 2026. The signed-out public screener and heatmap exposed two different cap sources. The clearest defective value was FNMFO: multiplying the issuer's common shares by a preferred security's price produced $19.687 trillion. A cap is not simply price times any shares outstanding from the same issuer.

## Release

- Both existing SEC metadata writers require a positively classified single domestic common listing, dated shares and an approved completed-session close. An ambiguous or unclassified instrument does not acquire a generic cap. This is deliberately conservative: a previously populated ambiguous listing can become unavailable.
- The normal nightly screener rebuild computes reviewed issuer-level caps from precise, accession-linked class counts and the same licensed EOD snapshot used by the screener. The heatmap reads only the resulting screener market cap, never a stale metadata fallback. No new cron or database schema; no change to raw filings, historical candles or price entitlements.
- For listed common classes, sum class shares times their own USD close. For validated unlisted convertible classes, value by the relevant listed class's documented conversion equivalent. ADRs divide ordinary shares by ordinary shares represented by one ADS before multiplying by the USD ADS close. These are issuer equity-value estimates, not intraday cap feeds or official index weights. The same issuer value on both class listings is counted once on a named benchmark.
- Do not turn a missing constituent price, an expired count, an unverified split history, a class/type contradiction or a failed vendor request into a partial cap. Retain all index members in equal-size mode. No ratio inferred from symbol spelling or price plausibility.
- The reviewed set is bounded: 44 issuers, 50 output tickers. Before sizing, the rebuild calls the existing licensed Tiingo daily-bar method at most once per distinct required quote, eight concurrent requests, only starts another batch inside a 12-second time budget, and refuses any non-unit split factor or incomplete trading-session history. Existing cron timeouts still apply. The original market-wide generic path has dated and type guards, not a complete market-wide split-history or multi-class valuation engine.
- Existing approved metadata rows are refreshed with reviewed caps after screener upserts; non-common/unknown generic caps are cleared. Neither SEC metadata writer can overwrite reviewed market-cap values. No legacy/unapproved provenance is promoted.
- Reference counts are literal *reported share facts*, not fixed calculated market caps. Domestic quarterly facts expire 150 days after count date; annual foreign facts 400 days. Meta additionally stops at January 19, 2027 pending recapitalization review. Review and update from the next filing, even before expiry; the existing screener heartbeat records reviewed cap coverage and expiring reference count, the cron JSON includes reasons/tickers due within 21 days. This is a reviewed reference seed, not automatic discovery of new capital structures. No stale reference is published indefinitely.

## Evidence

Tiingo class-share split-history requests use a dash in the vendor symbol but retain the canonical dot symbol for internal evidence and pricing. Thomson Reuters uses the [November 11, 2026 SEC 6-K exhibit](https://www.sec.gov/Archives/edgar/data/1075124/000119312526456883/d129320dex991.htm) reporting 433,458,865 common shares outstanding at October 31, after the May reverse split; the previous annual count is no longer used.

Each entry in `src/lib/market/market-cap-reference.mjs` includes the exact SEC filing or exhibit link, accession, filing date, count date and class member. Listed class mappings are explicit, including GOOG/GOOGL, BRK.A/B, LEN/LEN.B, BF.A/B, NWS/NWSA, and MKC/MKC.V. Meta's existing structure and conversion terms have a fixed review cutoff. TSM's 5:1 ADS terms are in its annual report; ARM's 1:1 and PDD's 4:1 terms are on their annual cover pages. Other valuation evidence includes:

- Datadog [2026 Q3 10-Q](https://www.sec.gov/Archives/edgar/data/1561550/000162828026070292/ddog-20260930.htm), equal economic rights except voting and conversion.
- Robinhood [2025 10-K](https://www.sec.gov/Archives/edgar/data/1783879/000178387926000029/hood-20251231.htm), one-for-one conversion.
- Estée Lauder [2026 proxy](https://www.sec.gov/Archives/edgar/data/1001250/000110465926112176/tm2623505-1_def14a.htm), one-for-one class conversion.
- Expedia [2025 10-K equity disclosure](https://www.sec.gov/Archives/edgar/data/1324424/000132442426000008/R21.htm), equal dividend rights.
- Nebius [financial statement exhibit](https://www.sec.gov/Archives/edgar/data/1513845/000110465926126238/nbis-ex99d2.htm), pari passu distributions.
- Erie [annual report](https://www.sec.gov/Archives/edgar/data/922621/000119312526116779/d439233dars.pdf), 2,400-to-one Class B conversion; as-converted estimate rather than separate traded Class B quote.
- Strategy [2026 Q1 10-Q](https://www.sec.gov/Archives/edgar/data/1050446/000105044626000031/mstr-20260331.htm), one-for-one conversion; preferred stock excluded.

## Verification and remaining gaps

The deterministic authority suite runs in fast and comprehensive, including the real cover-page inputs, negative unit/price/freshness/split/classification cases and consumer wiring. A preview cannot establish freshly rebuilt stored values because previews share the production database. After approved deployment, run the existing production screener rebuild or let its scheduled run finish. Then compare the public screener and named heatmap results. Inspect coverage and withheld reasons rather than treating missing ratios as zero. Do not manually patch market_cap independent of the rebuild: it owns dependent valuation ratios and consistent publication.

Still require separately verified class/economic interest mappings: ABNB (Class H subsidiary/endowment treatment) and CVNA (LLC-unit exchange basis). TKO includes the economic interest in paired external OpCo units on a documented as-exchanged basis, not standalone non-economic Class B stock. Shopify excludes the non-economic Founder Share. Coinbase and Block use the common share rights documented directly in the Q3 filing; DoorDash, CoreWeave, Ralph Lauren, Rocket, EchoStar, Constellation Brands, Okta, and Universal Health use documented share conversion terms. VYLR has a share count but no licensed session price. Additional securities elsewhere in the universe and exact generic single-class split consistency require further data work. No claim of perfect coverage. Do not widen eligibility just to satisfy a coverage count.

Rollback: revert the PR, redeploy and run the ordinary rebuild; no raw records or schema were changed. Do not label storage refreshed until the actual run has completed.
