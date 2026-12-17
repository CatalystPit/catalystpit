# Plan — rebuilding the 2025-03-03 → 2026-02-25 Form 4 record

**Not executed. Nothing in this document has been run.** Decision 2 asked for an incremental,
SEC-compliant plan and explicitly said not to run it as a prerequisite for audience growth.

---

## The estimate was about half the real cost, and it is really two jobs

The brief put this at "approximately 60,000 historical requests". Measured on 2026-12-17, that is
close to the cost of **one** of the two jobs hiding inside it, and they have different values.

| | Job A — complete the filings we hold | Job B — recover filings we never stored |
|---|---|---|
| What is wrong | stored, but only the P/S lines | not stored at all |
| Why | `backfill-form4-history.mjs --codes=P,S` kept only open-market lines | filings with no P/S line were skipped entirely |
| Submissions | **47,135** | **≈ 65,000** (estimated, see below) |
| SEC requests | **47,380** (47,135 documents + 245 daily indexes) | ≈ 65,000 documents, indexes shared with A |
| At 6 req/s sustained | **≈ 2.2 h** | ≈ 3.0 h |
| What it fixes | `all_codes_from` moves from 2026-02-26 back to 2025-03-03 | coverage percentage for the era |
| Depends on | nothing | the daily indexes, which Job A already fetches |

**Job B's figure is an estimate and is labelled as one.** Three sampled days show we hold 13.8%
(2025-03-04, an outlier at 3,535 submissions), 47.9% (2025-09-10) and 36.6% (2026-01-14) of EDGAR's
distinct Form 4 submissions. Taking ~42% for the two normal days against 47,135 held gives ≈ 112,000
total, hence ≈ 65,000 never stored. **This is not a measured total** — measuring it exactly costs 245
daily-index fetches, which is 1 minute of work and should be step 0.

## Do Job A first, and possibly only Job A

Job A is the one that makes the metadata honest. It is also self-limiting: every submission is
already identified in our own table, so it needs no discovery, cannot run away, and its progress is
countable at any moment (`recovery_source IS NOT NULL` per day).

Job B buys coverage percentage on a 10–22 month old record that no visitor has asked for. It is
worth doing eventually; it is not worth doing before the growth work.

## Execution shape

The tooling already exists and is verified. Nothing new needs writing.

```
# step 0 — measure Job B exactly instead of estimating it (245 requests, ~1 min)
node --env-file=.env.local scripts/repair-form4-range.mjs \
     --ranges=2025-03-03:2026-02-25 --dry-run

# step 1 — Job A, one month at a time, newest first
node --env-file=.env.local scripts/repair-form4-range.mjs \
     --ranges=2026-02-02:2026-02-25 --refetch-held --n=6
```

**Newest month first, deliberately.** The newest month is the most-read and the most likely to be
cited; if the run is stopped it has already delivered the part that matters most.

**One month per invocation, ~20 filing days, ~4,000 requests, ~11 minutes at 6 req/s.** Twelve
invocations covers the era. Each one is independently valuable and independently abandonable.

### Why it is safe to run and safe to stop

Every one of these is already proven by the 19-day repair, not asserted here:

- **Idempotent.** `insertTradeRows` takes `ON CONFLICT … inserted_at = LEAST(existing, incoming)`. A
  re-run writes 0 rows — asserted by check 8 of `verify-repair-safety.mjs`.
- **No alert blast.** `inserted_at` is the filing's own SEC acceptance instant, so a 2025 filing
  reads as a 2025 filing to the alert watermark and to the Free/Pro freshness gate. Check 5 runs the
  live cron's own predicate against the live Upstash watermark.
- **No state damage.** The backfill cursor and `insider_history_meta` are snapshotted and compared
  byte-for-byte before and after (checks 6 and 7).
- **Rate limit.** `repair-form4-range.mjs` spawns one day at a time and each child paces itself; SEC
  Fair Access measures a sustained rate per client, so sequential is the point, not a limitation.
- **Stoppable.** Killing it mid-day loses at most that day's fetches, and re-running the day is free.

### After each month

```
node --env-file=.env.local scripts/verify-repair-safety.mjs --day=<a day in the month>
node --env-file=.env.local scripts/correct-history-meta.mjs    # re-derive all_codes_from
```

`correct-history-meta.mjs` derives the boundary from the rows, so the metadata follows the data
automatically and cannot be left claiming more than was recovered.

## Two things to fix before, not after

1. **The derivative-leg defect.** `/api/refresh`'s inline parser drops derivative rows: 194 of 207
   code-C filings since 2026-11-01 hold no derivative leg, and `acquired_disposed` is NULL on 33,365
   of 35,682 rows. Re-ingesting 47,135 historical submissions through the *good* parser while the
   *live* path keeps dropping legs means doing this work twice. Route `/api/refresh` through
   `lib/form4.mjs` + `form4-write.mjs` first. See
   `docs/hershey-conversion-research-2026-12-17.md`.

2. **The six remaining `codes=P,S` days** — 2026-06-22, 06-23, 06-24, 06-25, 06-26 and 06-29. Same
   defect, same fix, ~15 minutes, and they sit *after* `all_codes_from`, so they are the one thing
   currently forcing that field to carry an exception list. Awaiting approval.

## What this plan will not claim

Coverage will not reach 100%, and the report must not say it does. Some filings carry no usable
issuer identifier and some carry no reportable rows; those are quarantined with a reason and counted
as explained, never as recovered. The 19-day repair reached 98.0% on its last six days with 21 gaps
left standing, and that is the honest shape of the result.
