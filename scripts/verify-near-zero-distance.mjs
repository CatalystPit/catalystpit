// pct: 0 must mean AT the extreme, not near it.
//
// ⚠️ THIS PINS A ONE-CHARACTER FIX THAT TWO BRANCHES MADE INDEPENDENTLY. `Number(cond.pct || 5)`
// turns a requested 0 into 5, because 0 is falsy — so near52wHigh:{pct:0} silently asked for
// "within 5% of the high", the opposite of what it says, and the New 52-Week Highs link returned
// FEAM, BLNK, WWB and BOOM, none of which the panel held. Both PR #11 and the Market Discovery
// branch changed it to `??`. A fix nobody tests is a fix that comes back.
//
// ⚠️ IT ASSERTS THE PREDICATE, NOT THE DEFAULT. Checking that pct: 0 "returns fewer rows than
// pct: 5" would pass with `|| 5` still in place on any day the two happened to differ. The test is
// that the pct: 0 result set is EXACTLY the set satisfying price >= hi52 — computed independently
// here, in SQL, without going through the filter registry at all.
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import { screenerStocks } from '../src/lib/schema.js';
import { buildConds } from '../src/lib/screener-filters.js';
import { DISCOVERY_BASE } from '../src/lib/discovery-links.mjs';

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures++;
};

async function viaFilters(extra) {
  const conds = buildConds({ ...DISCOVERY_BASE, ...extra });
  const rows = await db.select({ ticker: screenerStocks.ticker }).from(screenerStocks)
    .where(sql.join(conds, sql` and `));
  return new Set(rows.map((r) => r.ticker));
}

// The eligibility universe stated directly, so the comparison does not depend on the registry.
const BASE_SQL = sql`asset_type = 'Stock' and price >= 1 and avg_vol >= 100000`;

async function viaSql(predicate) {
  const res = await db.execute(sql`select ticker from screener_stocks where ${BASE_SQL} and ${predicate}`);
  return new Set((res.rows ?? res).map((r) => r.ticker));
}

const eq = (a, b) => a.size === b.size && [...a].every((t) => b.has(t));

// ── 52-WEEK HIGHS ───────────────────────────────────────────────────────────────────────────────
const hiFilter = await viaFilters({ near52wHigh: { pct: 0 } });
const hiTruth = await viaSql(sql`hi52 is not null and price is not null and price >= hi52`);
check('near52wHigh {pct: 0} === price >= hi52', eq(hiFilter, hiTruth),
  `filter ${hiFilter.size} vs truth ${hiTruth.size}`);

// ── 52-WEEK LOWS ────────────────────────────────────────────────────────────────────────────────
const loFilter = await viaFilters({ near52wLow: { pct: 0 } });
const loTruth = await viaSql(sql`lo52 is not null and price is not null and price <= lo52`);
check('near52wLow  {pct: 0} === price <= lo52', eq(loFilter, loTruth),
  `filter ${loFilter.size} vs truth ${loTruth.size}`);

// ── THE REGRESSION ITSELF ───────────────────────────────────────────────────────────────────────
// ⚠️ With `|| 5`, pct: 0 and pct: 5 return the SAME set. That equality is the bug's signature, so
// the test is that they DIFFER — and that pct: 0 is a strict subset of pct: 5, which is what
// "at the high" being stricter than "within 5% of it" means.
const hiFive = await viaFilters({ near52wHigh: { pct: 5 } });
check('pct: 0 is not silently pct: 5', !eq(hiFilter, hiFive), `0 -> ${hiFilter.size}, 5 -> ${hiFive.size}`);
check('pct: 0 is a strict subset of pct: 5', hiFilter.size < hiFive.size && [...hiFilter].every((t) => hiFive.has(t)));

// ⚠️ AND THE DEFAULT MUST SURVIVE. `??` must still fall back to 5 when pct is absent or null,
// or this fix would quietly turn every unspecified near-filter into an exact-extreme filter.
const hiDefault = await viaFilters({ near52wHigh: {} });
const hiNull = await viaFilters({ near52wHigh: { pct: null } });
check('absent pct still defaults to 5', eq(hiDefault, hiFive), `absent ${hiDefault.size} vs 5 ${hiFive.size}`);
check('null pct still defaults to 5', eq(hiNull, hiFive), `null ${hiNull.size} vs 5 ${hiFive.size}`);

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  exact-zero distance verified\n');
process.exit(failures ? 1 : 0);
