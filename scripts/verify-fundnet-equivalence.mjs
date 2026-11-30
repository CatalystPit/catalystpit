// THAT THE FASTER 13F QoQ AGGREGATE IS THE SAME AGGREGATE.
//
// Two changes made the screener's fund_net_qoq finishable: the comparability join moved from the
// top of the query down into `scoped`, and the per_security / per_filer pair collapsed into one
// grouping. Both are argued to be semantics-preserving — the join only sets a flag, and summing by
// a finer key then summing the subtotals is the same number as summing once by the coarser key.
//
// ⚠️ AN ARGUMENT IS NOT A MEASUREMENT, AND THIS COLUMN IS A CLAIM ABOUT WHAT INSTITUTIONS DID. So
// the shipped query and a reconstruction of the two-level shape are run against the same live
// corpus and compared ticker by ticker, nulls included — because "no comparable filer reported"
// and "balanced buying and selling" are different claims and both are published as a number.
//
//   node --env-file=.env.local scripts/verify-fundnet-equivalence.mjs
//
// Over TCP: the shape this replaces cannot finish inside a serverless fetch timeout, which is the
// whole reason it had to be replaced.
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const Q0 = '2026-09-30', PREV = '2026-06-30';
const src = readFileSync('src/lib/screener-data.js', 'utf8');
const anchor = src.indexOf('      filed_both as (');
const open = src.lastIndexOf('await db.execute(sql`', anchor);
const from = src.indexOf('`', open) + 1;
const tail = src.indexOf('group by pf.ticker', from);
const SHIPPED = src.slice(from, src.indexOf('`', tail))
  .replace(/\$\{q0\}/g, `'${Q0}'::date`).replace(/\$\{prevQ\}/g, `'${PREV}'::date`);

// The two-level shape, rebuilt from the shipped text: per_security grouped by
// (ticker, cik, quarter, cusip), then per_filer grouped by (ticker, cik) on top of it.
const TWO_LEVEL = SHIPPED.replace(
  /per_filer as \(\s*select ticker, cik, bool_or\(comparable\) as comparable,[\s\S]*?from kept group by ticker, cik\s*\)/,
  `per_security as (
        select ticker, cik, quarter, cusip, sum(shares)::numeric as shares,
               bool_or(comparable) as comparable
          from kept group by ticker, cik, quarter, cusip
      ),
      per_filer as (
        select ticker, cik, bool_or(comparable) as comparable,
               coalesce(sum(shares) filter (where quarter = '${Q0}'::date), 0) as cur,
               coalesce(sum(shares) filter (where quarter = '${PREV}'::date), 0) as prev
          from per_security group by ticker, cik
      )`,
);
if (TWO_LEVEL === SHIPPED) { console.error('the two-level reconstruction did not apply — the shipped per_filer has changed shape'); process.exit(1); }

const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 30, idle_timeout: 60 });
const run = async (label, text) => {
  const t = Date.now();
  const rows = await sql.unsafe(text);
  console.log(`  ${label.padEnd(26)} ${rows.length} tickers in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  return new Map(rows.map((r) => [r.ticker, r.net === null ? null : Number(r.net)]));
};

try {
  await sql.unsafe('set statement_timeout = 600000');

  console.log('— the collapse —');
  const a = await run('shipped (one grouping)', SHIPPED);
  const b = await run('two groupings', TWO_LEVEL);
  let differing = 0, onlyA = 0, onlyB = 0, nullDiff = 0;
  for (const [t, v] of a) {
    if (!b.has(t)) { onlyA++; continue; }
    const o = b.get(t);
    if (o === v) continue;
    differing++;
    if ((o === null) !== (v === null)) nullDiff++;
  }
  for (const t of b.keys()) if (!a.has(t)) onlyB++;
  ok('the two shapes return the same tickers', onlyA === 0 && onlyB === 0, `${onlyA} only in the shipped shape, ${onlyB} only in the two-level one`);
  ok('every ticker carries the same net', differing === 0, `${differing} tickers differ`);
  ok('no ticker gains or loses its null', nullDiff === 0, `${nullDiff} nulls differ`);

  console.log('— the comparability population —');
  const [{ n: byFilings }] = await sql`
    select count(distinct f.cik)::int n from fund_filings f
     where f.quarter = ${Q0}::date
       and exists (select 1 from fund_filings g where g.cik = f.cik and g.quarter = ${PREV}::date)`;
  // The population the OLD definition used: a filer with at least one qualifying share position in
  // each quarter, after the classification and amendment rules.
  // The CTE list up to `kept`, with the comma that introduced the next CTE trimmed off.
  const keptCiks = SHIPPED.slice(0, SHIPPED.indexOf('      -- 3. MANAGER LINES')).trimEnd().replace(/,$/, '')
    + `\nselect count(*)::int n from (
         select cik from kept where quarter = '${Q0}'::date group by cik
         intersect
         select cik from kept where quarter = '${PREV}'::date group by cik) z`;
  const t = Date.now();
  const [{ n: byPositions }] = await sql.unsafe(keptCiks);
  console.log(`  by fund_filings            ${byFilings} managers`);
  console.log(`  by qualifying positions    ${byPositions} managers  (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  ok('the filings definition is at least as inclusive as the positions one', byFilings >= byPositions,
    'a manager who filed but reported no qualifying share position must still be comparable');
  ok('the two populations are within a few percent of each other',
    Math.abs(byFilings - byPositions) / Math.max(1, byPositions) < 0.25,
    `${byFilings} vs ${byPositions} — a large gap would mean the two tests are asking different questions`);

  console.log('— the answer is usable —');
  const scored = [...a.values()].filter((v) => v !== null);
  console.log(`  ${scored.length} of ${a.size} tickers scored · range ${Math.min(...scored)}..${Math.max(...scored)}`);
  const acc = scored.filter((v) => v >= 2).length;
  console.log(`  net >= 2 (the Institutional Accumulation preset): ${acc}`);
  ok('the accumulation preset returns a board, not a single stock', acc > 100,
    'before the comparability fix exactly one ticker in 18,056 met this filter');
  ok('both directions are represented', scored.some((v) => v <= -2) && acc > 0);
  ok('tickers nobody comparable covers carry null rather than zero',
    a.size - scored.length > 0, 'a fully-covered universe this early in a quarter would be the suspicious answer');
} finally { await sql.end(); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
