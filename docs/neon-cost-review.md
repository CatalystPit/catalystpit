# Database cost review — first review batch

## What was already changed

Do not repeat the existing market-session-aware Tiingo refresh policy, bounded consensus candle
window, institutional breadth summary, or primary-feed unseen-event filter. The earlier releases
already implement those changes. The current consensus materializer explicitly avoids reusing
stale classification rows, so simply re-enabling old reuse is not a safe cost fix.

## Remaining proven scheduled-work duplication

The rotating ticker warmer requested four routes per ticker, including the signed-in-only intraday
chart route with no authenticated user. That request always reaches the existing entitlement gate
instead of warming a cache. No change to market-data entitlements is necessary. Its daily chart
request also performs database coverage and candle reads, even on sessions already present.

Use the existing four-hour schedule to warm completed-session history twice per UTC day, partitioned
across all 108 configured popular tickers. Keep the frequent profile/earnings rotation unchanged.
No new cron entry, service, database schema, credential, public route, cache, data vendor, or data
retention change. Direct chart requests and the independent all-symbol EOD pipeline keep their
existing policies. A failed background history attempt may wait until its next scheduled partition
or a real user request, rather than being retried every rotation; this is an intentional tradeoff
for optional prewarming, not a change to the user-facing data freshness policy.

The one-minute primary-source worker and one-minute backlog worker both unconditionally repeat
`parkExhausted`, `adoptClusterWording`, and `applyTrustedFloor`. Keep every backlog pass and every
fresh pass that writes, folds, projects, or enriches an event. On quiet fresh sweeps, retain a
five-minute recovery pass as a safeguard against a backlog outage. Unknown counts run the existing
maintenance, not skip it. The maximum avoided duplicate workload on an entirely quiet day is 3,456
database statements; actual savings depend on event volume. Both one-minute schedules remain.

Remove the recurring options-enrichment schedule only: that route explicitly returns disabled,
never queries the database, and prices nothing (no approved licensed options vendor). Retain the
route itself. This removes 336 no-op scheduled requests per week without any feature or data loss;
it is a Vercel workload reduction, not a Neon billing claim.

For the current schedules, the deterministic test models 202 rotating job invocations each week:

| Work | Before | After |
|---|---:|---:|
| Rotating warmup endpoint requests | 16,160 | 9,592 |
| Of which daily-history reads | 4,040 | 1,512 |
| Of which unauthorized intraday attempts | 4,040 | 0 |

These are scheduled request counts, not measured database calls, bytes, provider calls, or billed
savings. The separate five-minute popular profile warmer is unchanged. The fixture asserts the
current roster capacity, per-step concurrency, complete history partition coverage, independent
failure handling, mode routing, and authorization. The existing release gate includes it.

## Remaining account-level audit (manual, read only)

1. In the authorized Neon console, record the current daily compute-unit hours, active time,
   public transfer, storage and history, active compute endpoint count, and autoscale bounds.
   Record the same quantities for a period after the prior cost changes; do not extrapolate an
   older report as a current invoice.
2. With an authorized existing read-only credential that can view statement statistics, run
   `node --env-file=.env.local scripts/neon-cost-audit.mjs --capture before.json`. Keep snapshots
   private and outside version control. Repeat over a representative market day to `after.json`.
   Compare offline with `node scripts/neon-cost-audit.mjs --compare before.json after.json`.
   No new jobs or extensions, no writes, and no resetting statistics. Query IDs, family labels,
   calls, returned rows, execution time, and buffer/temp counters are recorded without SQL text.
   Incomplete visibility, evictions or counter resets must be reported rather than hidden.
3. Use the interval rankings, not old lifetime totals, to identify actual current heavy readers
   and writers. Inspect their existing indexes and query plans with non-executing EXPLAIN first.
   Do not run expensive load tests on production or expose database diagnostics in public CI logs.
4. Optimize only measured remaining callers. Preserve alert latency, stock coverage, free/member
   price policies, research accuracy, public crawlability and existing data retention.
5. After owner-approved deployment, verify production and compare representative usage intervals
   for seven days. Track actual platform usage and costs separately from query workload proxies.
   If the agreed monthly target is not sustainable, evaluate a fixed-price managed PostgreSQL
   migration using a benchmark and rollback plan; never provision it without explicit approval.

The review batch does not establish the current cost or complete the account-level audit. No
production query statistics were collected by its local fixtures. Actual billing impact is pending.

## Live indexed evidence query

The single-symbol fallback for press-release evidence was filtering recent rows with scalar
`= ANY(tickers)`, which prevents PostgreSQL from using the existing GIN array index.
Use `tickers && ARRAY[ticker]::text[]` instead (parameterized by Drizzle). No index creation,
new storage or changed evidence window. The preloaded batched context, fields, ordering, limit,
source-quality gate and evidence classifier remain untouched. Read-only live parity across ten
symbols (large caps, smaller names, a dotted share class and a missing ticker) returned identical
ordered JSON. Three bounded live EXPLAIN ANALYZE comparisons used the existing GIN index and
reduced buffer work; the fixture prevents the application query from drifting. Measurements are
not monthly billing savings. A separate session-count rewrite failed parity and performance
and is deliberately excluded.

## Scoped feed-state reads

The primary source poll loop formerly selected the full feed_state table on each sweep and once
more for the SEC projection. The table also contains unrelated job state. Bind the selected feed
registry keys (including only-mode selection) in one SQL request per sweep; retain fresh reads,
conditional HTTP headers, backoff and quota state. Load the SEC projection key directly using the
existing single-key getter. The legacy full view remains available for other callers. Live read-only
comparison found exact row parity for all registered keys, and the projection key existed. No new
index, table, cache or polling frequency. Per-row sizes are a workload indicator, not billed bytes.
