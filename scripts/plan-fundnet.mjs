// The screener's 13F quarter-over-quarter aggregate: its plan, its cost, and its answer.
//
// ⚠️ THE QUERY TEXT IS LIFTED FROM THE SHIPPED MODULE, never retyped. On 2026-11-30 this statement
// took the nightly screener down — it ran past the route's 300-second ceiling, so the rebuild was
// killed before it wrote a row or a heartbeat, and the Screener served 38-hour-old data while the
// job's record was indistinguishable from a cron that never fired. A measurement of a paraphrase
// would have been worthless: the whole defect was in a join's POSITION.
//
//   node --env-file=.env.local scripts/plan-fundnet.mjs              EXPLAIN only, instant
//   node --env-file=.env.local scripts/plan-fundnet.mjs --run        run it and time it
//   node --env-file=.env.local scripts/plan-fundnet.mjs --analyze    EXPLAIN ANALYZE
//
// Runs over TCP rather than the HTTP driver so a statement that outlives the serverless fetch
// timeout is reported as a slow statement instead of a dead connection.
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

function shippedQuery(q0 = '2026-09-30', prevQ = '2026-06-30') {
  const src = readFileSync('src/lib/screener-data.js', 'utf8');
  // The template literal that holds the aggregate, located by its opening and closing fences
  // rather than by line number, so an edit above it does not silently shift the window.
  // Anchored on the aggregate's own first CTE, because `const rows = await db.execute(sql`` also
  // opens licensedEod's query 200 lines earlier in the same module.
  const anchor = src.indexOf('      filed_both as (');
  const open = src.lastIndexOf('await db.execute(sql`', anchor);
  if (anchor < 0 || open < 0) throw new Error('the aggregate is not where this script expects it');
  const from = src.indexOf('`', open) + 1;
  // ⚠️ THE END IS FOUND BY THE QUERY'S LAST LINE, NOT BY THE NEXT BACKTICK. The SQL comments inside
  // this template quote identifiers in backticks, so searching for the closing fence alone runs
  // past the statement and swallows the JavaScript after it — which fails as a syntax error on a
  // `${...}` from an unrelated query, 200 lines away from anything to do with this one.
  const tail = src.indexOf('group by pf.ticker', from);
  const to = src.indexOf('`', tail);
  if (tail < 0 || to < 0) throw new Error('the aggregate template is not closed where expected');
  return src.slice(from, to)
    .replace(/\$\{q0\}/g, `'${q0}'::date`)
    .replace(/\$\{prevQ\}/g, `'${prevQ}'::date`);
}

const Q = shippedQuery();
const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 30, idle_timeout: 30 });
try {
  const [{ work_mem: wm }] = await sql`show work_mem`;
  console.log(`work_mem = ${wm}`);
  if (process.argv.includes('--run')) {
    await sql.unsafe('set statement_timeout = 600000');
    const t = Date.now();
    const rows = await sql.unsafe(Q);
    const secs = ((Date.now() - t) / 1000).toFixed(1);
    const scored = rows.filter((r) => r.net !== null).map((r) => Number(r.net));
    console.log(`${rows.length} tickers in ${secs}s · ${scored.length} scored · `
      + `range ${Math.min(...scored)}..${Math.max(...scored)} · >= 2: ${scored.filter((v) => v >= 2).length}`
      + ` · <= -2: ${scored.filter((v) => v <= -2).length}`);
  } else {
    const verb = process.argv.includes('--analyze') ? 'explain (analyze, buffers, timing)' : 'explain';
    for (const r of await sql.unsafe(`${verb} ${Q}`)) console.log(r['QUERY PLAN']);
  }
} finally { await sql.end(); }
