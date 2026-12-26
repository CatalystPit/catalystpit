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

## Restore point — recorded 2026-12-20 before any DDL

| | |
|---|---|
| database | `neondb` · role `neondb_owner` |
| WAL LSN | `19/9A1049A8` |
| UTC | `2026-12-20T11:54:46Z` |

⚠️ **THIS TIMESTAMP WAS RECORDED FIVE HOURS LATE AND IS CORRECTED HERE.** The capture read
`now() at time zone 'utc'`, but this server's `TimeZone` is already **GMT**, so `now()` is UTC
already — `AT TIME ZONE 'utc'` stripped the zone to a naive timestamp, which the driver then handed
back re-tagged as UTC, adding five hours. A restore point five hours late would restore to a moment
*after* the migrations and after whatever else ran, which is the opposite of what it is for. The LSN
is exact and was never affected. On this database use `now()` as it stands, and cross-check any
recorded time against an independent clock — the GitHub deployment log is what caught this one.

Neon point-in-time restore covers this within its history retention window. No branch was taken, so
no storage cost was added.

⚠️ **One trap from applying these.** On the Neon serverless driver `sql.unsafe(text)` returns an
`UnsafeRawSql` **fragment**, not a query — it is not thenable, so `await` yields the object and
nothing executes. The first apply printed `ok` for all four statements and ran none of them; it was
caught only because the verification step immediately after said the table did not exist. Use
`sql.query(text)`. (`scripts/lib/disposable-db-client.mjs` is postgres.js, where `sql.unsafe` *is* a
query — the two drivers disagree about the same method name.)

## Stage 1 — `drizzle/0035_insider_net_coverage.sql` (**executed 2026-12-20**)

⚠️ **AND IT WAS ALREADY APPLIED BEFORE THE MIGRATION RAN.** Both columns existed on production before
any statement here was executed. `/api/screener` calls `ensureScreenerTables()`, which runs
`ADD COLUMN IF NOT EXISTS` for every column this branch declares — so the first request to any
**preview** deployment of this branch applied stage 1 to the production database, because a preview
shares production's `DATABASE_URL`. Harmless in this case: additive, nullable, exactly what 0035
declares. But it means **a preview of this codebase can change production's schema**, and "a merge is
not a deploy" does not hold for DDL.

Verified after: `integer`, nullable, no default, on `screener_stocks`.

Two additive nullable columns on `screener_stocks`: `insider_value_withheld`, `insider_econ_duplicates`.

- **Before the code.** The rebuild writes them; until then they read `NULL`, which every consumer
  already handles as "not computed".
- Applied twice against disposable Postgres — idempotent, `ADD COLUMN IF NOT EXISTS`.
- **Rollback:** the two `DROP COLUMN IF EXISTS` in the file's footer. No data is lost — `screener_stocks`
  is rewritten wholesale by the 08:30 UTC rebuild.
- **Safe to stop here.** The current code ignores both columns.

## Stage 2 — `drizzle/0036_form4_reporting_owners.sql` (**executed 2026-12-20**)

Verified after: five columns with the declared types and nullability, `recorded_at` defaulting to
`now()`, PK `(accession, owner_cik)`, index `form4_reporting_owners_owner_idx (owner_cik, accession)`,
0 rows. `insider_trades` unchanged at 60 columns and 335,846 rows. Public tables 88 → 89. Both files
re-applied a second time with no error and no change.

**No grant is needed yet.** Nothing in the gate reads this table from production until the stage 5c
evidence tier lands; `verify-reporting-owners` runs against a disposable Postgres. When 5c ships the
CI role needs `GRANT SELECT ON form4_reporting_owners`, which is a separate approval.

One new table plus one index. Touches no existing column and no existing row.

- **Before the code.** `writeReportingOwners` degrades to a logged no-op when the table is absent —
  asserted by `verify-reporting-owners`, which runs the real function against a dropped table and
  requires that it neither throws nor claims success. So the code may equally ship first; this ordering
  is simply the one that produces no log noise.
- **Rollback:** `DROP INDEX`, `DROP TABLE`. Nothing else — `insider_trades` is never touched, so there
  is nothing to restore, and the duplicate rule falls back to the single-owner evidence it uses today.
- **Safe to stop here.** An empty table changes nothing.

## Stage 3 — `drizzle/ci-readonly-grant.sql` (approved, **executed 2026-12-20**)

SELECT for `catalystpit_ci_readonly`, bringing it to **42 tables, SELECT only**. Not a migration; it
was run once as an owner role, and the file in the repo now records the statement **as executed** —
which is not the one first proposed. Three differences, all deliberate:

| | |
|---|---|
| `evidence_alerts`, `evidence_alerts_sent`, `evidence_alert_subs` | withheld — alert delivery carries subscriber identity and send history, and the gate exercises that path against a disposable database |
| `cik_now` | **does not exist**; granting on a missing relation aborts the whole statement |
| `ticker_price_quality`, `ticker_price_breaks` | added — the price-continuity tables the build reads when it prerenders the rooms |

- Nothing else stays unreadable by accident — billing, signup, portfolios, watchlists, all `pit_*`
  user content and the operational tables are listed in the file.
- No default privileges: a table added later is **not** covered, deliberately.
- **Rollback:** `REVOKE SELECT ON <the same list>`. The role returns to 14 tables. Granting or revoking
  a read privilege alters no data, and the role has never held a write privilege — verified before and
  after: *non-SELECT privileges: NONE*.

## Stage 4 — merge and deploy the code (**done 2026-12-20**)

Merged as `868a829` (PR #13, merge commit; `a78b47a` and PR #15's `e8c5ef7` both remain ancestors).
Vercel Production deployment of `868a829` succeeded at `2026-12-20T12:21:14Z`.

**Verified on production, not inferred:** `/market-discovery` serves 200; `/scan` carries the
cross-source section, its rows and the absence-is-not-evidence sentence in the served bytes;
`/api/insiders?view=notable` carries `valueWithheld`; `/api/screener` rows carry
`insiderValueWithheld` and `insiderEconDuplicates` from 0035. The app exposes no commit SHA, so each
of these is a behaviour only this release's code produces.

**`/api/insiders`: all 45 view × window combinations answered 200** with a real payload —
`scripts/verify-insiders-api.mjs`, which exists because one window is not a test of a route whose
window decides its cache key.

What changes on deploy, in the order a reader would notice it:

| change | first visible |
|---|---|
| RSI consolidated onto the chart's Wilder implementation | the screener column still shows the OLD value until the 08:50 UTC `backfillTechnicals` run; the chart is correct immediately. **They disagree for one cycle.** |
| `rel_vol` computed for every security with a current bar, not just the slice the time-walled technicals pass reached | next 08:30 UTC rebuild. Measured before: **0 of 18,354 rows on 2026-12-20, 2,438 the day before** — Market Discovery's Unusual Volume panel reads that column and empties with it |
| Insider dollars: `econ_dup` / `econ_independent` / `econ_uncertain` | next 08:30 UTC rebuild |
| Pro gets the fastest licensed prices | immediately, bounded by `market:tiingo:realtime_stop` |
| `writeReportingOwners` begins recording | next reconciler run |
| `$9.99` on the terminal Pro button (was `$20`) | immediately |
| `/api/insiders` pulse, heatmap and notable answer 200 on a cold cache | immediately — they answered **500** on every window production does not keep warm until `1f5fe0b`; see below |

⚠️ **THE ONE DEFECT THE GATE COULD NOT SEE, AND WHY.** `sinceWindow()` returned a drizzle `sql.raw()`
object that three views interpolated into raw SQL text, so Postgres received
`t.transaction_date >= '[object Object]' and [object Object]` and every uncached view 500'd. Both
preview sweeps caught it and both looked like flakiness, because **these views are KV-cached and
production writes the same keys a preview reads** — `insider:pulse:30d` and friends were being served
from a healthy deployment's cache, so only the view whose key had lapsed showed the fault, a different
one each time.

Proven by comparing the two deployments on the same windows at the same moment:

```
  90d  pulse/heatmap/notable   pre-fix 500 ([object Object] in the body)   fixed 200
  7d   pulse/heatmap/notable   pre-fix 500 ([object Object] in the body)   fixed 200
  30d  pulse/heatmap/notable   pre-fix 200   fixed 200   ← production's warm key masks it
```

`gatedTradesSql` now throws a `TypeError` naming the offending argument when any piece is not a
string, so the next caller fails loudly at the call site instead of three layers away.

- **Rollback:** `git revert` the merge and redeploy. KV caches expire within 300s; `screener_stocks`
  and `insider_net_90d` are rewritten nightly; `insider_trades` is unmodified by this release.

## Stage 5 — backfills (each needs its own approval)

Run **after** stage 4 has been observed for at least one full cron cycle, and one at a time.

**5a — reporting owners, historic.** ⚠️ **THIS DESCRIPTION WAS WRONG AND IS CORRECTED HERE.** It said
"reads our own archive; no SEC refetch". There is no archive: `form4-reconcile.mjs` fetches each
document from `https://www.sec.gov/Archives/...` through `paced()`. Measured instead:

| | |
|---|---|
| distinct accessions in `insider_trades` | **162,670** |
| already carrying an `owner_cik` on their rows | **162,005** |
| carrying none at all — the joint filings | **665** |
| `form4_reporting_owners` rows today | 0 |

So it splits in two, and only the second half touches the network:

- **5a-i — from our own rows, no SEC request at all.** `form4.mjs` stores an `owner_cik` only when a
  submission names *exactly one* reporting owner, so a non-null CIK already **is** that filing's
  complete owner set. 162,005 accessions insert straight from `insider_trades` with
  `source = 'backfill-from-trades'`. One statement, no network, no parse.
- **5a-ii — 665 documents re-read from EDGAR.** The joint filings, which is precisely where the
  evidence is missing. At the reconciler's existing pacing this is minutes, not hours, and it is
  bounded by a count we can state in advance. **Medline is in this set** — 75 MDLN accessions, 59
  with a CIK and 16 without, and the 2026-11-23 block's filers (Carlyle, Blackstone, Hellman &
  Friedman entities) all land here.

*Rollback:* `TRUNCATE form4_reporting_owners`. Nothing else is written.
*Still to write:* the 5a-ii runner. 5a-i is a single INSERT … SELECT and needs no script.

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

**5c — the fourth evidence tier.** ⚠️ **THE EVIDENCE DOES NOT SAY WHAT THIS PLAN ASSUMED, AND MEDLINE
IS NOT FIXED BY IT.** 5a's data is in; `scripts/verify-ownership-evidence.mjs` asks it directly, with
no new rule in the way, because a rule checked against itself proves nothing. Measured over the 148
currently-uncertain multi-accession groups:

| | |
|---|---|
| full evidence | **147** groups — share a reporting person **47**, provably disjoint **100** |
| partial evidence | 1 group — stays uncertain |
| value the 47 double-count | **$160,624,158** |

**Medline is not among the 47.** All five of its uncertain groups have full evidence and **zero**
reporting persons in common, and the owner sets say why — its 2026-11-23 block was filed layer by layer
down one ownership chain:

```
…478552  BX Mozart ML-2 Holdco L.P.                14,236,437 shares   9 owners
…478553  BCP 8 Holdings Mozart Manager L.L.C.      14,236,437 shares   7 owners   DISJOINT
…054231  TC Group Cayman Investment Holdings, L.P. 10,970,262 shares   6 owners
…054234  CP Circle ML Holdco GP, LLC               10,970,262 shares   9 owners   DISJOINT
…054235  Carlyle Group Inc.                        10,970,262 shares   9 owners   DISJOINT
…054236  Carlyle Mozart Coinvestment Holdings L.P. 10,970,262 shares   5 owners   DISJOINT
```

Each submission names a different layer's signatories — the partnership, its general partner, the
manager, the ultimate parent. They are affiliated **by chain of control**, which a Form 4 expresses in
its footnotes and relationship fields, not by naming a person in common. So a shared-reporting-person
tier is the wrong test for Medline, and `verify-ownership-evidence` now asserts the opposite of what it
was written to assert: **Medline must REMAIN uncertain on this evidence**, so that a later loosening
cannot quietly merge a chain of control nothing has established.

So 5c is still worth doing, for what it actually does: 47 groups merged on evidence, and **100 groups
moved out of "cannot tell" into a stated independence**. It is not the Medline correction. ~$1.98bn
stays flagged.

---

## What is NOT in this release

- **Medline is still over-counted by about $1.98bn**, flagged `econ_uncertain`, not corrected. The
  mechanism ships; the evidence arrives with 5a.
- **459 malformed issuer symbols remain** (was 499). ⚠️ **AND THE CLAIM THAT "NO NEW FILING CAN ACQUIRE
  ONE" WAS FALSE.** `resolveIssuerSymbol` did run at ingest — and manufactured a new malformed symbol
  every time it was asked, because it did not await its universe lookup, so a Promise reached the
  insert and was serialised as the string `{}`. 41 such rows were written between 2026-12-16 and
  2026-12-18. Fixed in PR #17 (`ced9129`), deployed 2026-12-20; the resolver is async, and a lookup
  answering with anything but a string or null now raises.

  Backfill 5b corrected **40** of those 41 on 2026-12-20 — `CRD.A` 16, `VTEX` 12, `WSO` 6, `HEI` 3,
  `SVC` 1, `SIRI` 1, `BIO` 1 — each preserving `{}` in `ticker_as_filed`. The 41st is **superseded**
  (accession `0000025475-26-000100`, superseded by `…000104`) and is deliberately left as it is: a
  superseded row is the record of what was filed at the time, and the amendment that replaced it is
  what every surface reads.

  The 459 remaining are refusals, not omissions: 405 ambiguous share classes (230 of them Zillow —
  the filings say Class C, Zillow's Class C trades as `Z` and `ZG` is Class A), 53 CIKs absent from
  SEC's `company_tickers.json`, 1 security we do not carry.
- **Branch protection IS active, through repository ruleset 30045383 — not through the legacy
  branch-protection API.** ⚠️ This section previously said `main` was unprotected and gave a
  `PUT …/branches/main/protection` call to run. **Both were wrong, and acting on them would have
  created a second, overlapping control.** `GET /branches/main/protection` answers *"Branch not
  protected"* for a repository whose default branch is governed by a **ruleset**, because the two
  systems are separate and the old endpoint cannot see the new one. A 404 from that endpoint is not
  evidence of an unprotected branch.

  **Ruleset 30045383 "Protect production main"** — `enforcement: active`, target `~DEFAULT_BRANCH`:

  | rule | what it does |
  |---|---|
  | `deletion` | `main` cannot be deleted |
  | `non_fast_forward` | no force-push |
  | `pull_request` | changes land through a PR; 0 approvals required, with `require_extra_approval_for_unattributed_changes: true` |
  | `required_status_checks` | **`fast`**, with `strict_required_status_checks_policy: true` (the branch must be up to date) |

  ⚠️ **`comprehensive` IS NOT A REQUIRED CHECK IN THE RULESET, AND THAT IS WORTH KNOWING RATHER THAN
  CHANGING.** It only runs when the `full-verify` label is applied — `pull_request` does not trigger on
  labelling unless `labeled` is in `types`, which is why it reported `skipped` on this PR until the
  label went on. A check that is required but conditional would block every unlabelled PR forever.
  Requiring it would mean making it unconditional first. **Not changed here; the owner owns this
  ruleset.**

  `health (report only)` is likewise not required, which is right: it reports production job state — a
  late or failed cron — rather than a property of the code under review.
- **`rel_vol` is still 0 in production** until the first rebuild after stage 4. The writer ships here and
  is proven by `verify-rebuild-write-path` against a disposable Postgres; `verify-screener-coverage`
  records it as pending rather than dead, and that entry comes out once the column fills.
- **No new infrastructure cost.** No cron entries, no subscriptions, no provisioned services. The
  disposable Postgres is a GitHub Actions service container and the ad-free suite's database is
  in-process.
