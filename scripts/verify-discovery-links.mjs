// Does each "All →" open the panel's own rows?
//
// ⚠️ IT COMPARES THE TWO QUERIES, NOT THE TWO CODE PATHS. The panel's rows come from
// loadDiscovery(); the destination's rows come from the SAME filter machinery the screener API uses
// (buildConds over the decoded `f` parameter, with the API's own sort, nulls placement and ticker
// tiebreak), run against the same snapshot. A link that merely "looks right" passes a code review
// and still opens a different market — which is exactly what shipped: Top Gainers carried a sort and
// no filters, so it opened all 18,354 rows with a bankrupt shell at +999,900% on top.
//
// ⚠️ SEQUENCE WHERE THE SCREENER CAN REPRODUCE THE ORDER, POOL MEMBERSHIP WHERE IT CANNOT.
// SORT_MAP whitelists fourteen columns; insiderBuyers90d and fundNetQoq are not among them, so those
// two categories rank the same qualifying pool by a different key and their top ten are legitimately
// different names. For them the test is that every row the panel shows QUALIFIES at the destination
// — if one did not, the link would be hiding a row the panel had just promised. The distinction is
// declared per entry as orderExact: false, not decided here.
import fs from 'node:fs';
import { sql, asc } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import { screenerStocks } from '../src/lib/schema.js';
import { buildConds, SORT_MAP } from '../src/lib/screener-filters.js';
import { loadDiscovery } from '../src/lib/home-discovery.mjs';
import { DISCOVERY_LINKS, discoveryHref, DISCOVERY_ROOMS } from '../src/lib/discovery-links.mjs';

const N = 10;
let failures = 0;

// Decode the link exactly as ScreenerClient does on mount, so the test exercises the STRING that
// ships rather than the object it was built from — the mistake verify-screener-screens records.
function filtersFromHref(href) {
  const q = new URLSearchParams(href.slice(href.indexOf('?') + 1));
  return { f: JSON.parse(decodeURIComponent(q.get('f'))), sort: q.get('sort'), dir: q.get('dir'),
    sort2: q.get('sort2'), dir2: q.get('dir2') };
}

function whereOf(f) {
  const conds = buildConds(f);
  return conds.length ? sql.join(conds, sql` and `) : undefined;
}

// ⚠️ THE API'S ORDER BY, TIEBREAK INCLUDED. api/screener/route.js orders
// `<col> <dir> nulls last, ticker asc`; without the tiebreak a tie reorders the rows and this
// reports a mismatch no reader would ever see.
async function destinationRows({ f, sort, dir, sort2, dir2 }) {
  const col = SORT_MAP[sort];
  if (!col) throw new Error(`sort column not whitelisted: ${sort}`);
  const rows = await db
    .select({ ticker: screenerStocks.ticker })
    .from(screenerStocks)
    .where(whereOf(f))
    .orderBy(...[
      dir === 'asc' ? sql`${col} asc nulls last` : sql`${col} desc nulls last`,
      ...(sort2 && SORT_MAP[sort2] ? [dir2 === 'asc' ? sql`${SORT_MAP[sort2]} asc nulls last` : sql`${SORT_MAP[sort2]} desc nulls last`] : []),
      asc(screenerStocks.ticker),
    ])
    .limit(N);
  return rows.map((r) => r.ticker);
}

async function destinationPool(f) {
  const rows = await db.select({ ticker: screenerStocks.ticker }).from(screenerStocks).where(whereOf(f));
  return new Set(rows.map((r) => r.ticker));
}

const panels = await loadDiscovery();
const expected = {};

console.log(`\n  ${'category'.padEnd(26)} ${'panel'.padStart(5)} ${'dest'.padStart(5)}  test  verdict`);
console.log(`  ${'-'.repeat(26)} ${'-'.repeat(5)} ${'-'.repeat(5)}  ----  -------`);

for (const [cat, entry] of Object.entries(DISCOVERY_LINKS)) {
  const panelRows = (panels[cat] || []).map((r) => r.ticker).slice(0, N);
  const parsed = filtersFromHref(discoveryHref(cat));
  const exact = entry.orderExact !== false;

  let ok;
  let destCount;
  let detail = '';
  try {
    if (exact) {
      const destRows = await destinationRows(parsed);
      destCount = destRows.length;
      ok = panelRows.length === destRows.length && panelRows.every((t, i) => t === destRows[i]);
      expected[cat] = { tickers: panelRows, total: (await destinationPool(parsed.f)).size };
      if (!ok) detail = `\n      panel: ${panelRows.join(' ')}\n      dest : ${destRows.join(' ')}`;
    } else {
      const pool = await destinationPool(parsed.f);
      destCount = pool.size;
      const missing = panelRows.filter((t) => !pool.has(t));
      ok = missing.length === 0;
      detail = ok
        ? `\n      pool ${pool.size} rows; all ${panelRows.length} panel rows qualify`
        : `\n      panel rows absent from destination: ${missing.join(' ')}`;
    }
  } catch (e) {
    console.log(`  ${cat.padEnd(26)} ${String(panelRows.length).padStart(5)} ${'ERR'.padStart(5)}        ${e.message}`);
    failures++;
    continue;
  }

  if (!ok) failures++;
  console.log(`  ${cat.padEnd(26)} ${String(panelRows.length).padStart(5)} ${String(destCount).padStart(5)}`
    + `  ${exact ? 'seq ' : 'pool'}  ${ok ? 'MATCH' : 'MISMATCH'}${detail}`);
}

// ⚠️ THE NON-SCREENER ROOMS ARE LISTED FOR THE HTTP CHECK, because the link this replaces
// (/research/screens/near-52-week-high) pointed at a route tree that was never built. A destination
// that 404s is worse than one with the wrong filters: it tells the reader the data is gone.
console.log('\n  non-screener destinations (existence checked over HTTP against the preview):');
for (const [cat, path] of Object.entries(DISCOVERY_ROOMS)) console.log(`    ${cat.padEnd(20)} ${path}`);

fs.writeFileSync(new URL('./.discovery-expected.json', import.meta.url), JSON.stringify(expected, null, 2));
console.log('  wrote .discovery-expected.json for the browser verifier');
console.log(failures ? `\n  ${failures} MISMATCH(ES)\n` : '\n  every destination returns its panel\'s rows\n');
process.exit(failures ? 1 : 0);
