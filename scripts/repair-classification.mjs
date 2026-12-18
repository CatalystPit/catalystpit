// Classifies the heatmap-eligible securities that carry no SIC, from SEC's own submissions record.
//
// ⚠️ THIS IS THE SWEEP backfillMeta NOW RUNS NIGHTLY, RUN ONCE BY HAND so production does not wait
// for 07:30. It writes nothing it cannot source: resolveClassifications returns only tickers SEC
// actually classifies, and the UPDATE coalesces, so a null from SEC can never erase a good value.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/repair-classification.mjs [--apply] [--limit=N]
//
// Default is a dry run that prints what it would write.
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import { resolveClassifications } from '../src/lib/market/sec-classification.mjs';
import { HEATMAP_ELIGIBLE_SQL, RESOLVED_ASSET_TYPE_JOIN } from '../src/lib/heatmap/heatmap-universe.mjs';

const apply = process.argv.includes('--apply');
const limit = Number((process.argv.find((a) => a.startsWith('--limit=')) || '').slice(8)) || 600;

const res = await db.execute(sql`
  select m.ticker, coalesce(s.market_cap, m.market_cap)::float8 mcap
    from screener_meta m
    join screener_stocks s on s.ticker = m.ticker
    ${sql.raw(RESOLVED_ASSET_TYPE_JOIN)}
   where m.sic_code is null
     and coalesce(s.market_cap, m.market_cap) > 0
     and ${sql.raw(HEATMAP_ELIGIBLE_SQL)}
   order by coalesce(s.market_cap, m.market_cap) desc
   limit ${limit}`);
const rows = res.rows ?? res;
console.log(`${rows.length} heatmap-eligible securities with no SIC`
  + ` · ${(rows.reduce((a, r) => a + Number(r.mcap || 0), 0) / 1e9).toFixed(1)}B of weight`);
if (!rows.length) process.exit(0);

const found = await resolveClassifications(rows.map((r) => r.ticker), {
  onProgress: (done, total, hits) => console.log(`  asked ${done}/${total}, ${hits} classified`),
});
console.log(`SEC classified ${found.size} of ${rows.length}`);

const byTicker = new Map(rows.map((r) => [r.ticker, Number(r.mcap || 0)]));
let wrote = 0, weight = 0;
for (const [ticker, c] of found) {
  console.log(`  ${ticker.padEnd(8)} sic ${String(c.sicCode).padStart(4)} ${String(c.sector ?? '(unmapped)').padEnd(22)} ${c.industry ?? ''}`);
  weight += byTicker.get(ticker) || 0;
  if (!apply) continue;
  await db.execute(sql`
    update screener_meta
       set sic_code = coalesce(sic_code, ${c.sicCode}),
           sector   = coalesce(nullif(trim(sector), ''), ${c.sector}),
           industry = coalesce(nullif(trim(industry), ''), ${c.industry}),
           updated_at = now()
     where ticker = ${ticker}`);
  wrote += 1;
}
console.log(`${apply ? `wrote ${wrote}` : 'dry run — would write ' + found.size} rows`
  + ` · ${(weight / 1e9).toFixed(2)}B of weight classified`);
const unresolved = rows.filter((r) => !found.has(r.ticker));
if (unresolved.length) {
  console.log(`\n${unresolved.length} SEC could not classify (left blank rather than guessed):`);
  for (const r of unresolved.slice(0, 40)) console.log(`  ${r.ticker.padEnd(8)} ${(Number(r.mcap) / 1e9).toFixed(2)}B`);
}
