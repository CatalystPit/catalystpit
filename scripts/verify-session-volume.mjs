import assert from 'node:assert/strict';
import { sessionVolume } from '../src/lib/market/session-volume.mjs';
import { resolveSessionFacts, STALENESS_POLICY } from '../src/lib/market/volume-staleness.mjs';
import { readFileSync } from 'node:fs';
const input = {volume:300, average:150, observations:30, known:30, minimum:0};
assert.deepEqual(sessionVolume(input),{volume:300,avgVol:150,relVol:2});
for (const changes of [{volume:null},{known:29},{observations:1,known:1},{minimum:-1},{average:0},{average:NaN},{volume:-1},{observations:31,known:31}]) {
  assert.equal(sessionVolume({...input,...changes}).relVol,null);
}
assert.equal(sessionVolume({...input, volume:0}).relVol,0);
assert.equal(sessionVolume({...input,volume:null}).volume,null);
for (let n=2;n<=300;n++) {
  const a = Array.from({length:n},(_,i)=> (1+i*17)%181);
  const w = a.slice(-30);
  const avg = w.reduce((x,y)=>x+y,0)/w.length;
  const r = sessionVolume({volume:String(a.at(-1)),observations:w.length,known:w.length,average:String(avg),minimum:Math.min(...w)});
  assert.equal(r.relVol,a.at(-1)/avg);
}
const src = readFileSync(new URL('../src/lib/screener-data.js',import.meta.url),'utf8');
assert.match(src,/b\.date <= c\.date[\s\S]*?b\.source = any[\s\S]*?order by b\.date desc limit 30/);
// A calendar-year high/low may need more than 253 rows (and a vendor may carry extra rows).
// The wider query establishes the calendar range; session-count RSI/performance stay at 253.
assert.match(src,/order by date desc limit 270/);
assert.match(src,/const closes = series\.slice\(-253\)\.map/);
assert.match(src,/completed52WeekRange\(series, poly\.date\)/);
assert.doesNotMatch(src,/coalesce\(excluded\.volume, screener_stocks\.volume\)/);

// ⚠️ THESE TWO ASSERTIONS USED TO PIN THE SPELLING:
//
//     assert.match(src, /const vol = pg\?\.volume \?\? null/)
//     assert.match(src, /relVol: pg\?\.relVol \?\? null/)
//
// and they went red on code that is MORE correct than the code they were written for. The property
// they meant to protect is "a missing bar publishes no volume and no ratio"; what they actually
// required is that one specific expression appear verbatim in the file. The decision now lives in
// market/volume-staleness.mjs, where it answers five different reasons a bar can be missing instead
// of one — so the expression is gone and the property is stronger. Assert the property.
const {volume:v0,relVol:r0} = resolveSessionFacts({session:{},previous:{volume:9,relVol:9,avgVol:9},staleness:'vendor_gap_recent'});
assert.equal(v0,null,'a missing bar must publish no volume');
assert.equal(r0,null,'a missing bar must publish no relative volume');
for (const staleness of Object.keys(STALENESS_POLICY)) {
  // ⚠️ THE SESSION CARRIES A PRICE AND A CHANGE ON PURPOSE. Without them `s.price ?? null` is null
  // whatever the policy says, so the two assertions below passed under a mutation that set
  // publishPrice: true on vendor_gap_recent — they were asserting the fixture, not the rule.
  const r = resolveSessionFacts({session:{avgVol:777,price:12.5,changePct:3.3},previous:{avgVol:777,price:12.5},staleness});
  // ⚠️ THE SUBSTITUTION THAT STARTED ALL OF THIS: `?? s?.avg`, average volume standing in for the
  // session's actual share count. No class may do it, and `current` least of all.
  assert.notEqual(r.volume,777,`${staleness} published average volume as actual volume`);
  if (staleness !== 'current' && staleness !== 'incomplete_baseline') {
    assert.equal(r.price,null,`${staleness} published a price without a current bar`);
    assert.equal(r.changePct,null,`${staleness} published a change without a current bar`);
  }
}
// ── The carry-forward that republished a stale price as today's ─────────────────────────────────
//
// ⚠️ THE COALESCE IS NOT FORBIDDEN, IT IS CONDITIONAL, and the difference is the whole fix. A run
// that gets NO market snapshot measured nothing and must overwrite nothing — publishing nulls there
// would blank every price on the site. A run that gets a healthy snapshot and still has no bar for
// one security has measured that security's absence, and must publish it. The old clause could not
// tell those apart, so inside a healthy snapshot it rewrote the last known price as today's, every
// run, for as long as the security stayed missing: 238 securities on 2026-12-19, IPXG among them at
// a price fourteen sessions old, inside the New 52-Week Lows panel.
//
// So: exactly one coalesce, and the snapshot path publishing `excluded.price` beside it.
//
// ⚠️ AND THE PATTERN INCLUDES `price: sql` ON PURPOSE. Counting the bare `coalesce(excluded.price,
// screener_stocks.price)` matches the two COMMENTS that explain why the clause is conditional, so the
// assertion would be measuring its own documentation — the exact failure mode that has put this
// codebase's absence checks in the red before.
assert.equal((src.match(/price: sql`coalesce\(excluded\.price, screener_stocks\.price\)`/g) || []).length, 1,
  'the price coalesce must survive exactly once, in the no-snapshot branch');
assert.match(src, /poly[\s\S]{0,120}price: sql`excluded\.price`/,
  'within a real snapshot the resolved price must be published, not coalesced over');
console.log('299 denominator comparisons, missing and zero handling, staleness policy and snapshot source checks passed');
