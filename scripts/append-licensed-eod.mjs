// APPEND EACH COMPLETED SESSION'S LICENSED DAILY BAR — the operator's door to the job.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local \
//        scripts/append-licensed-eod.mjs [--limit=N] [--pace=150] [--budget=0] [--dry] [--no-probe]
//
// ⚠️ THE LOOP MOVED OUT OF THIS FILE AND INTO src/lib/market/eod-append.mjs, where /api/cron/eod-append
// calls it too. It used to live here, and that was the defect: the pipeline's only writer for
// ticker_daily_candles was a script a person had to remember to run. It was last run before the
// 2026-11-27 session, so 11-30 landed 186 of ~14,400 tickers and 12-01 landed 15 — below quorum, so
// every reader correctly held the old session and the whole product showed two-session-old prices
// with nothing red anywhere.
//
// This file is now the catch-up tool: unbudgeted by default (a person can wait; a 300-second Vercel
// invocation cannot), and otherwise the same rules, because they are literally the same code.
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import { appendLicensedEod, appendNote, APPEND_SOURCE, DEFAULT_PACE_MS } from '../src/lib/market/eod-append.mjs';

const args = process.argv.slice(2);
const n = (k, d) => {
  const v = (args.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
  return v === undefined || v === '' ? d : Number(v);
};

const res = await appendLicensedEod({
  limit: n('limit', 0),
  paceMs: n('pace', DEFAULT_PACE_MS),
  // 0 means "no wall" — the default for a human-run catch-up. Number.MAX_SAFE_INTEGER rather than
  // Infinity so the elapsed comparison stays numeric.
  budgetMs: n('budget', 0) || Number.MAX_SAFE_INTEGER,
  probe: !args.includes('--no-probe'),
  write: !args.includes('--dry'),
});

console.log(`${appendNote(res)}${args.includes('--dry') ? '   [DRY RUN — nothing written]' : ''}`);
console.log(`  ok ${res.ok} · done ${res.done} · examined ${res.examined} · extended ${res.extended}`
  + ` · already current ${res.current} · no bars ${res.nobars} · failed ${res.failed}`
  + ` · ${res.rowsWritten} rows · ${res.remaining} still behind`);
if (res.problems.length) {
  console.log(`\nfirst ${Math.min(20, res.problems.length)} problem(s):`);
  for (const p of res.problems.slice(0, 20)) console.log(`  ${p}`);
}
// ⚠️ THE COVERAGE TAIL IS THE ACTUAL VERIFICATION, and the counters above are not a substitute for
// it. "extended 14,400" says requests succeeded; this says a session reached quorum, which is the
// only thing the heatmap, breadth and the Screener's prices respond to.
const after = await db.execute(sql`
  select date::text as date, count(distinct ticker)::int as tickers
    from ticker_daily_candles
   where source = ${APPEND_SOURCE} and date > now() - interval '10 days'
   group by date order by date desc limit 6`);
console.log('\nlicensed coverage per recent session now:');
for (const r of (after.rows ?? after)) console.log(`  ${r.date}  ${String(r.tickers).padStart(6)} tickers`);

process.exit(res.ok ? 0 : 1);
