// Credential-free: tile weights and the constituent list derive from the same exact payload.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAP_WEIGHT,EQUAL_WEIGHT,groupBySector,layoutTiles,tileWeight,tileCoverage,fitBoardHeight,heatColor } from '../src/lib/heatmap/heatmap-layout.mjs';
import { sortConstituents } from '../src/lib/heatmap/heatmap-constituents.mjs';
import { sectorSummary,summarizeGroup } from '../src/lib/heatmap/sector-summary.mjs';
import { filterBySector,ALL_SECTORS } from '../src/lib/heatmap/heatmap-universe.mjs';
import { isRealtime } from '../src/lib/entitlement-rules.mjs';
const rows=[
  {ticker:'LARGE',sector:'Technology',marketCap:900e9,pct:1},
  {ticker:'SMALL',sector:'Technology',marketCap:100e9,pct:9},
  {ticker:'ZERO',sector:'Technology',marketCap:10e9,pct:0},
  {ticker:'UNKNOWN',sector:'Energy',marketCap:1e9,pct:null},
  {ticker:'NO_CAP',sector:'Energy',marketCap:null,pct:-4},
];
const eq=assert.deepEqual;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
let passes=0;function check(label,fn){fn();passes++;console.log('PASS '+label);}
const area=t=>t.w*t.h;
const geometry=(mode)=>layoutTiles(rows.slice(0,2),1000,500,{minArea:0,weightMode:mode}).filter(t=>t.kind==='tile');
check('default cap geometry is unchanged',()=>eq(layoutTiles(rows,1200,700),layoutTiles(rows,1200,700,{weightMode:CAP_WEIGHT})));
check('cap weights make 900:100 a 9:1 tile-area ratio',()=>{const a=geometry(CAP_WEIGHT);near(area(a[0])/area(a[1]),9);});
check('equal weighting makes the same two stocks equally sized',()=>{const mode=process.env.VERIFY_MUTATE==='equal-as-cap'?CAP_WEIGHT:EQUAL_WEIGHT;const a=geometry(mode);near(area(a[0])/area(a[1]),1);});
check('equal-weight sectors use security counts, not fabricated capital',()=>eq(groupBySector(rows,EQUAL_WEIGHT).map(x=>[x.name,x.value]),[['Technology',3],['Energy',2]]));
check('missing cap is not a cap weight',()=>eq(tileWeight(rows[4],CAP_WEIGHT),0));
check('equal mode includes missing cap without changing its stored value',()=>{eq(tileWeight(rows[4],EQUAL_WEIGHT),1);eq(rows[4].marketCap,null);});
check('both modes preserve return color independent of size',()=>{for(const m of [CAP_WEIGHT,EQUAL_WEIGHT]){const a=geometry(m).find(t=>t.ticker==='LARGE');eq(a.pct,1);eq(heatColor(a.pct),heatColor(1));}});
check('equal mode fits both desktop and small viewports',()=>{for(const w of [1440,390]){const h=fitBoardHeight(rows,w,{weightMode:EQUAL_WEIGHT});const ts=layoutTiles(rows,w,h,{weightMode:EQUAL_WEIGHT});assert(ts.every(t=>t.x>=-0.01&&t.y>=-0.01&&t.x+t.w<=w+0.01&&t.y+t.h<=h+0.01));eq(tileCoverage(rows,ts,EQUAL_WEIGHT).total,5);}});
check('sector summary gives equal-weighted mean of measured returns only',()=>near(summarizeGroup('Technology',rows.slice(0,3)).pctEqualWeighted,10/3));
check('all unknown equal-weight returns stay absent',()=>eq(summarizeGroup('Energy',[rows[3]]).pctEqualWeighted,null));
check('zero return is included, null excluded, cap weighted metric remains distinct',()=>{const t=sectorSummary(rows);near(t.market.pctEqualWeighted,1.5);near(t.market.pctCapWeighted,(900+900)/(900+100+10));eq(t.market.unmeasured,1);eq(t.market.unchanged,1);});
check('constituent list covers filtered board including undrawn securities',()=>eq(sortConstituents(filterBySector(rows,'Energy'),'ticker').map(r=>r.ticker),['NO_CAP','UNKNOWN']));
check('null returns sort last, never as flat',()=>{const mode=process.env.VERIFY_MUTATE==='null-as-zero'? rows.map(r=>({...r,pct:r.pct??0})):rows;eq(sortConstituents(mode,'losers').map(r=>r.ticker),['NO_CAP','ZERO','LARGE','SMALL','UNKNOWN']);});
check('highest return sort reverses measured order, keeps null last',()=>eq(sortConstituents(rows,'gainers').map(r=>r.ticker),['SMALL','LARGE','ZERO','NO_CAP','UNKNOWN']));
check('cap sort holds null last, original input order is unchanged',()=>{eq(sortConstituents(rows,'cap').map(r=>r.ticker),['LARGE','SMALL','ZERO','UNKNOWN','NO_CAP']);eq(rows.map(r=>r.ticker),['LARGE','SMALL','ZERO','UNKNOWN','NO_CAP']);eq(sortConstituents(filterBySector(rows,ALL_SECTORS)).length,5);});
check('Pro and legacy elite can request licensed fastest snapshots; public and members cannot request realtime',()=>{for(const t of ['pro','elite'])eq(isRealtime(t),true);for(const t of ['free','member','guest',null])eq(isRealtime(t),false);});
const client=readFileSync(new URL('../src/app/heatmap/MarketHeatmapClient.jsx',import.meta.url),'utf8');
check('heatmap calls central entitlement authority and keeps request separation',()=>{assert.match(client,/setEntitled\(isRealtime\(j\?\.tier\)\)/);assert.match(client,/rt \? '&rt=1'/);assert.doesNotMatch(client,/j\?\.tier === 'elite'/);});
check('late network results cannot replace the active board',()=>{assert.match(client,/id !== requestId\.current\) return;/);assert.match(client,/next\?\.timeframe !== tf \|\| next\?\.universe !== uni/);assert.match(client,/id === moversRequestId\.current/);});
check('labels describe loaded window and constituent list draws from actual filtered rows',()=>{assert.match(client,/const shownTimeframe = data\?\.timeframe/);assert.match(client,/const shownUniverse = data\?\.universe/);assert.match(client,/rows=\{rows\} timeframe=\{shownTimeframe\}/);assert.match(client,/weightMode=\{weightMode\}/);assert.match(client,/Color saturates at ±\{scale\}% for \{shownTimeframe\}/);});
check('map is the first main content, before full freshness methodology and the expandable securities list',()=>{
  const map=client.indexOf('<div className="cp-hm-board"');
  assert.ok(map>0);
  for(const after of ['<HeatmapConstituents key=', '{/* ── FRESHNESS.', '<SectorTable />']){
    assert.ok(client.indexOf(after)>map,after+' must follow the map');
  }
  assert.ok(client.indexOf('aria-label="Data freshness"')<map);
});
console.log(`${passes} passed`);
