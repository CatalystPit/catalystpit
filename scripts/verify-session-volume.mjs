import assert from 'node:assert/strict';
import { sessionVolume } from '../src/lib/market/session-volume.mjs';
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
assert.match(src,/const vol = pg\?\.volume \?\? null/);
assert.match(src,/relVol: pg\?\.relVol \?\? null/);
assert.match(src,/order by date desc limit 253/);
assert.doesNotMatch(src,/coalesce\(excluded\.volume, screener_stocks\.volume\)/);
console.log('299 denominator comparisons, missing and zero handling, and snapshot source checks passed');
