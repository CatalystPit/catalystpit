// What the board gains and loses when eligibility is read from the RESOLVED asset type instead of
// screener_meta's stale copy. Run before deploying the change, so "preserve accurate totals and
// layout" is a measurement rather than a hope.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/probe-heatmap-universe-change.mjs
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import { heatmapUniverse } from '../src/lib/heatmap/heatmap-store.js';
import { HEATMAP_ELIGIBLE_SQL, RESOLVED_ASSET_TYPE_JOIN } from '../src/lib/heatmap/heatmap-universe.mjs';

const OLD = "(m.asset_type is null or m.asset_type = any(ARRAY['Stock','ADRC']::text[]))";
const count = async (where, join = '') => {
  const r = await db.execute(sql`
    select count(*)::int n, coalesce(sum(coalesce(s.market_cap, m.market_cap)), 0)::float8 cap
      from screener_stocks s
      left join screener_meta m on m.ticker = s.ticker
      ${sql.raw(join)}
     where coalesce(s.market_cap, m.market_cap) > 0 and ${sql.raw(where)}`);
  return (r.rows ?? r)[0];
};

const before = await count(OLD);
const after = await count(HEATMAP_ELIGIBLE_SQL, RESOLVED_ASSET_TYPE_JOIN);
console.log(`eligible before  ${String(before.n).padStart(5)} securities  $${(before.cap / 1e12).toFixed(2)}T`);
console.log(`eligible after   ${String(after.n).padStart(5)} securities  $${(after.cap / 1e12).toFixed(2)}T`);

// WHAT LEFT, by the venue's own verdict — the whole justification for the change.
const left = await db.execute(sql`
  select coalesce(s.asset_type, a.asset_type, m.asset_type) rt, count(*)::int n,
         coalesce(sum(coalesce(s.market_cap, m.market_cap)), 0)::float8 cap
    from screener_stocks s
    left join screener_meta m on m.ticker = s.ticker
    ${sql.raw(RESOLVED_ASSET_TYPE_JOIN)}
   where coalesce(s.market_cap, m.market_cap) > 0
     and ${sql.raw(OLD)} and not ${sql.raw(HEATMAP_ELIGIBLE_SQL)}
   group by 1 order by n desc`);
console.log('\nno longer eligible, by the resolved type:');
for (const r of (left.rows ?? left)) {
  console.log(`  ${String(r.rt).padEnd(9)} ${String(r.n).padStart(4)}  $${(r.cap / 1e9).toFixed(1)}B`);
}

// The board itself: the top of it must not move, because the top of it is operating companies.
const top = await heatmapUniverse(500);
console.log(`\nheatmapUniverse(500) → ${top.length} tiles`);
console.log(`  top 12: ${top.slice(0, 12).map((r) => r.ticker).join(' ')}`);
const noSector = top.filter((r) => !r.sector);
console.log(`  tiles with no sector: ${noSector.length}`
  + (noSector.length ? ` (${noSector.slice(0, 12).map((r) => r.ticker).join(' ')})` : ''));
const bySector = new Map();
for (const r of top) bySector.set(r.sector || '(none)', (bySector.get(r.sector || '(none)') || 0) + (r.marketCap || 0));
console.log('  sector weight:');
for (const [s, c] of [...bySector].sort((a, b) => b[1] - a[1])) {
  console.log(`    ${String(s).padEnd(24)} $${(c / 1e12).toFixed(2)}T`);
}
