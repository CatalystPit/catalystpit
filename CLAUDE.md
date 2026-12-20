# Catalyst Pit — working rules

## Before computing any financial metric, read `docs/metric-authority.md`

Every metric this product publishes has **one** authoritative implementation. That file says which.

**Import it. Do not write a second one** — not in a new route, not in a verification script, not
inline "just this once". Two implementations of one metric is a defect whether or not they currently
agree, because they will not keep agreeing. Every defect corrected in PR #13 was a second copy:

- `insider_net_90d` had three. The public default `/screener` opened with a $9.9bn warrant exercise.
- The staleness query had four. The one that shipped was invalid SQL; the three reconstructions passed.
- The verdict and its label were two copies of one predicate, and had already drifted apart.

## Verification

- `npm run verify:release` — the full gate, grouped. `verify:fast` for the pull-request subset,
  `verify:fixtures` for the deterministic ones (no database, no network).
- Write tests run against a **disposable Postgres**, never production. `scripts/lib/disposable-db-hook.mjs`
  refuses to load without `TEST_DATABASE_URL` and refuses a URL that looks like Neon.
- **Test the shipped object.** A suite that reconstructs a query, or asserts a source spelling, proves
  nothing about what runs. Prefer executing the real function or the real SQL.
- **Never change a test merely to make it pass.** If an assertion goes red on correct code, the
  assertion was pinning a spelling rather than a property — fix what it asserts, keep the coverage, and
  say in the comment what it was asserting before.
- A **late production job is not a code regression**. Report it; do not gate a release on it.

## Environment traps that have each cost real time

- A **backtick inside a SQL comment** terminates the JavaScript template literal holding it. `node --check`
  still reports the file valid; only the build catches it. Eight occurrences so far. No backticks in SQL.
- Sources are **mixed CRLF/LF**: multi-line string replacement from a shell silently matches nothing.
  Use the file-editing tools, not `sed`/`node -e` surgery.
- `.env.local` **cannot be sourced by bash** — the `&` in `DATABASE_URL` empties it. Use `node --env-file`.
- `MSYS_NO_PATHCONV=1` is required for `git show 'ref:path'` and for `--paths=/foo` from Git Bash.
- Git worktrees need a `node_modules` junction.

## Standing constraints

- No new subscriptions, paid APIs, cron entries (vercel.json is at the Pro cap of 40) or production
  schema changes without the owner's approval.
- No production writes from a test or a script.
- The business model is **free research for everyone, funded by advertising**. The $9.99 monthly
  subscription removes advertising only. Do not gate research behind it.
- The homepage layout is approved and fixed. Market Discovery is its own page.
