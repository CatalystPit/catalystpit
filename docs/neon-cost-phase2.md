# Neon cost review, phase 2

No new provider, infrastructure, cron, cache, index, schema change, or data deletion. The first
cost PR is already deployed; this is a separate workload reduction.

- Institutional consensus: materialize distinct quarter pairs and comparable filer sets once per
  statement, and aggregate disclosure dates once per quarter. Preserve stock-specific latest
  quarters, report comparability, option exclusions, every output column and the single-symbol
  fallback. Production read-only parity returned 39 and 159 rows with zero differences. Plan
  samples: 3,571.7 to 1,536.6 ms (40 requested symbols); 2,565.2 to 836.0 ms (160 requested
  symbols). Shared buffer hits+reads fell by 84.9% and 90.2% respectively. These are sample query
  metrics, not monthly savings.
- Completed-session counts: use a recent 90-day range where at least 30 distinct dates are
  available, otherwise retain the exact full-archive query. Preserve the original text ordering
  and source gates, including a conservative full-scan fallback for ancient/BC dates.
  Both licensed and all-source live read-only checks matched all 30 rows. Sample runtimes:
  licensed 1,504.9 to 193.7 ms; all-source 1,104.3 to 99.2 ms. No stale cache or smaller quorum.
- PGlite fixture runs the actual institutional query and session builder against dense, sparse,
  empty, ancient and unlicensed datasets. It also covers comparability, options and absent-symbol
  cases. Existing release gate continues to run.

Production compute limits remain unchanged. Billing savings require approval, deployment and an
interval-matched usage comparison. No claim of a fixed monthly savings figure.
