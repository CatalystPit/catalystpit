# PR #13 — migration, deployment, backfill and rollback

Nothing here has been executed. Every step is ordered so that **the step before it is safe to stop at**,
and each one states how to undo it.

The ordering principle throughout: **a schema change ships before the code that needs it, and a code
change ships before the data it corrects.** Each stage leaves the product correct on its own.

---

## Stage 0 — before anything

| | |
|---|---|
| Commit | the head of `integration/all-three` |
| CI | `fast` green, `comprehensive` green — **both required before merging** |
| Neon | note the current LSN / take a branch, so stages 3 and 5 have a restore point |
| Nothing is live yet | a merge is not a deploy; Vercel deploys from `origin/main` |

---

## Stage 1 — `drizzle/0035_insider_net_coverage.sql` (approved, not executed)

Two additive nullable columns on `screener_stocks`: `insider_value_withheld`, `insider_econ_duplicates`.

- **Before the code.** The rebuild writes them; until then they read `NULL`, which every consumer
  already handles as "not computed".
- Applied twice against disposable Postgres — idempotent, `ADD COLUMN IF NOT EXISTS`.
- **Rollback:** the two `DROP COLUMN IF EXISTS` in the file's footer. No data is lost — `screener_stocks`
  is rewritten wholesale by the 08:30 UTC rebuild.
- **Safe to stop here.** The current code ignores both columns.

## Stage 2 — `drizzle/0036_form4_reporting_owners.sql` (not executed)

One new table plus one index. Touches no existing column and no existing row.

- **Before the code.** `writeReportingOwners` degrades to a logged no-op when the table is absent —
  asserted by `verify-reporting-owners`, which runs the real function against a dropped table and
  requires that it neither throws nor claims success. So the code may equally ship first; this ordering
  is simply the one that produces no log noise.
- **Rollback:** `DROP INDEX`, `DROP TABLE`. Nothing else — `insider_trades` is never touched, so there
  is nothing to restore, and the duplicate rule falls back to the single-owner evidence it uses today.
- **Safe to stop here.** An empty table changes nothing.

## Stage 3 — `drizzle/ci-readonly-grant.sql` (approved, **blocked**)

SELECT on 30 research tables for `catalystpit_ci_readonly`. Not a migration; run once as an owner role.

⚠️ **This is the only remaining blocker on `comprehensive`.** I could not execute it: the sandbox
refused the production privilege change, and I did not work around it. Until it runs, `rooms-ssr` and
`impact` fail in CI because the production **build** cannot prerender the research rooms.

- 28 tables stay unreadable by design — billing, signup, portfolios, watchlists, all `pit_*` user
  content, operational tables. Listed in the file.
- No default privileges: a table added later is **not** covered, deliberately.
- **Rollback:** `REVOKE SELECT ON <the same list>`. The role returns to 14 tables. Granting or revoking
  a read privilege alters no data, and the role has never held a write privilege — verified before and
  after: *non-SELECT privileges: NONE*.

## Stage 4 — merge and deploy the code

Merge `integration/all-three` into `main`; Vercel deploys from `origin/main`.

What changes on deploy, in the order a reader would notice it:

| change | first visible |
|---|---|
| RSI consolidated onto the chart's Wilder implementation | the screener column still shows the OLD value until the 08:50 UTC `backfillTechnicals` run; the chart is correct immediately. **They disagree for one cycle.** |
| Insider dollars: `econ_dup` / `econ_independent` / `econ_uncertain` | next 08:30 UTC rebuild |
| Pro gets the fastest licensed prices | immediately, bounded by `market:tiingo:realtime_stop` |
| `writeReportingOwners` begins recording | next reconciler run |
| `$9.99` on the terminal Pro button (was `$20`) | immediately |

- **Rollback:** `git revert` the merge and redeploy. KV caches expire within 300s; `screener_stocks`
  and `insider_net_90d` are rewritten nightly; `insider_trades` is unmodified by this release.

## Stage 5 — backfills (each needs its own approval)

Run **after** stage 4 has been observed for at least one full cron cycle, and one at a time.

**5a — reporting owners, historic.** Re-read retained SEC documents and populate
`form4_reporting_owners`. Reads our own archive; no SEC refetch, no write outside the new table.
*Rollback:* `TRUNCATE form4_reporting_owners`.

**5b — issuer symbols.** `scripts/backfill-issuer-symbols.mjs --dry-run` first; `--apply` is **not
implemented** and the owner reviews the dry run before any write path is added.

Current dry run, resolution asked of the production resolver `issuer-symbol-resolve.mjs` — *not* a copy
of its logic, which is what the first version of that script got wrong:

```
rewrite  41    resolved by CIK, one symbol or the class named by security_title
leave   458    the resolver refuses rather than guesses
                 325  AMBIGUOUS_SHARE_CLASS  (230 of them Zillow: the filings say Class C,
                                              Zillow's Class C trades as Z and ZG is Class A)
                 133  CIK_NOT_LISTED / other
```

Needs `ticker_as_filed` (additive, nullable) first, so every original string is preserved.
*Rollback:* `update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null where
ticker_as_filed is not null`.

**5c — the fourth evidence tier.** Once 5a has data, extend `economicRankSql` and
`isOneEconomicTransaction` together — the parity harness requires identical verdicts — so that
accessions sharing a reporting person merge on evidence. **Medline's assertion then flips from
"flagged uncertain" to "merged", and its test comment says so**, which is why that change will be
deliberate rather than a surprise.

---

## What is NOT in this release

- **Medline is still over-counted by about $1.98bn**, flagged `econ_uncertain`, not corrected. The
  mechanism ships; the evidence arrives with 5a.
- **499 malformed issuer symbols remain**, ratcheted so a new one fails the gate. No new filing can
  acquire one — `resolveIssuerSymbol` has run at ingest since before this release.
- **Branch protection is not enabled.** Required checks would be `fast` and `comprehensive`; enable only
  once both are green, which needs stage 3.
- **No new infrastructure cost.** No cron entries, no subscriptions, no provisioned services. The
  disposable Postgres is a GitHub Actions service container and the ad-free suite's database is
  in-process.
