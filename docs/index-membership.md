# Benchmark membership references

The market heatmap offers S&P 500, Nasdaq-100 and Dow Jones 30. Size-ranked legacy endpoints are not index substitutes and no longer appear in the selector.

Membership is a dated, public factual reference, not a live licensed index feed. Data in the ticker-only arrays is adapted from the pinned Wikipedia revisions linked in `src/lib/index-membership.mjs` (CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/). Each official change announcement is linked and applied by its Eastern trading date.

Reviewed 2026-12-20: 503 securities / 500 companies in S&P 500, 101 / 100 in Nasdaq-100, 30 / 30 in Dow. Included changes announced for 2026-12-21. The UI exposes the source, review date, missing-company count, and an overdue notice after 31 days. It does not claim to provide official index returns or float-adjusted/price index weights; it draws current member companies by full market cap or equal size. Multiple share classes of the same issuer contribute a single issuer-cap tile.

## Upkeep

Review index-provider announcements when they issue membership changes, update the pinned source reference and effective-date timeline in the shared module, and re-run the index membership and release gates. Confirm independently rather than treating an ETF portfolio or a size ranking as exact membership. Never change index membership before its effective date. An overdue reference is flagged; it must not be described as current without review. No live paid index subscription, new scheduled database scan or additional vendor integration is introduced here.

Legacy size ranking now requires affirmative Stock/ADRC classification. FNMFO, a Fannie Mae Series 2004-1 preferred stock with a bogus $19.69T value, was included because its classification was unknown. It must never be drawn as a common-equity company. Original data and provider cap calculations are not rewritten by this PR.


The first preview revealed 32 S&P, 19 Nasdaq-100 and 1 Dow member companies with no market cap in either stored cap field (including Alphabet and Meta). Named membership retains all available companies regardless of cap, including in equal-size mode, constituent lists and equal-weight return calculations. Equal size is the initial view when caps are missing. Optional cap-size view excludes unknown caps and is visibly flagged partial; sector tables disclose known-cap coverage. No share-count guess or new financial-data writer is introduced. The existing cap writer's underlying missing data remains a separate financial data issue.
