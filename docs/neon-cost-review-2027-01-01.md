# Cost follow-up: review only

No production deploy, database mutation, new quota, provider, cache service, dependency, schedule change, or additional infrastructure. Existing cost PRs and their production usage baselines remain authoritative.

1. **Transfer:** the internal consensus history uses only date/high/low/close. Keep full public OHLCV and full historical range. Six read-only ticker samples show 29.5–31.6% smaller serialized payloads; not a bill saving estimate.
2. **Duplicate work:** raw daily history and quality queries share only identical currently pending reads. Keys separate ticker, date cutoff, window, projection. Settled data is never cached, failure clears the pending entry, preloaded contexts remain authoritative, and each caller normalizes its own result.
3. **Ingestion:** existing scoped feed-state, unseen-source deduplication, quiet-sweep policy and minute cron are kept intact. Trusted cluster maintenance selects trusted sources first, then identifies canonical rows using coalesce(cluster_id, seq). No changed importance floor, updates, cadence or error handling. Read-only SELECT parity was zero differences; sample plan 836.8 ms -> 16.9 ms and shared hits+reads 2,020,981 -> 16,615. This is a read-only query-plan comparison, not a production UPDATE benchmark.
4. **Compute:** same query eliminates repeated index probes across all low-importance canonicals. Local disposable PostgreSQL tests execute the real update and compare all row states, returned IDs, repeated calls, varied source arrays, and floors.
5. **Capacity:** current autoscaling 0.25–8 CU; keep unchanged. Recent hourly means exceed 2 CU; hourly data cannot establish peak capacity. Compare matched weekdays and market hours over seven complete days AFTER approved deployment, examine p95/p99 latency, cache misses, query deltas, active connections, cron health and freshness. Do not cap or force scale-to-zero until peak headroom is proved. No index or data removal.

The previous market-structure presentation script incorrectly asserted retired paid research gating. Tests now verify the full canonical payload for all access levels, preserve deep-field/quality checks, and retain synthetic legacy leakage-detector checks. No product source changes for this test repair.

Release gate: all 77 local deterministic fixture gates passed; require exact production-equivalent local build and integration tests when configured. Never point write-path tests at production. Owner approval before merge/deploy, and post-deploy billing comparison before claiming cash savings.
