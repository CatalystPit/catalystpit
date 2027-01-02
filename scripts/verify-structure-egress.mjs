import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { marketStructure } from '../src/lib/structure/engine.mjs';
import { structureFamily } from '../src/lib/consensus/structure-family.mjs';
import { normaliseHistory, EVIDENCE_PROJECTION, HISTORY_PROJECTION } from '../src/lib/structure/history-projection.mjs';

let checks = 0;
const eq = (a,b,msg) => { assert.deepEqual(a,b,msg); checks++; };
const check = (a,msg) => { assert.ok(a,msg); checks++; };
const series = (n, kind, start='2014-01-01') => {
  const out=[]; let d=Date.parse(start); let i=0;
  while (out.length < n) {
    const date=new Date(d); d+=86400000;
    if ([0,6].includes(date.getUTCDay())) continue;
    let close=kind===0 ? 100+Math.sin(i/13)*4+i*.025 : kind===1 ? 200+Math.sin(i/6)*5-i*.03 : kind===2 ? 100 : 100+Math.sin(i/15)*20+Math.cos(i/5)*5;
    const high=close+1+i%3, low=close-1-i%2;
    out.push({date:date.toISOString().slice(0,10), open:close+Math.sin(i/7), high, low, close, volume:Math.floor(1000+i*17)});
    i++;
  }
  return out;
};
for (const n of [0,1,29,30,31,60,100,400,1000,3017]) for (const kind of [0,1,2,3]) {
  const full=series(n,kind);
  for (const priceQuality of [null,{usable:true},{usable:false,reason:'continuity'}]) {
    const asOf='2026-12-31';
    const raw=normaliseHistory(full);
    const hlc=normaliseHistory(full.map(({date,high,low,close})=>({date,high,low,close})),{evidenceOnly:true});
    const baseline=structureFamily(marketStructure(raw,{asOf,priceQuality}));
    const projected=structureFamily(marketStructure(hlc,{asOf,priceQuality}));
    eq(projected,baseline,`family parity n=${n} kind=${kind}`);
  }
}
const sample=series(1000,3);
for (const cutoff of [null,'2014-03-01','2014-01-01','2013-01-01']) {
  const full=normaliseHistory(sample,{cutoff}), reduced=normaliseHistory(sample,{cutoff,evidenceOnly:true});
  eq(reduced,full.map(({date,high,low,close})=>({date,high,low,close})),'same rows and HLC values even at cutoff');
}
const bad=[{date:'2026-01-01',open:'2',high:'3',low:'1',close:'2',volume:'4'},{date:'2026-01-02',open:'0',high:'NaN',low:'0',close:'2',volume:'0'}];
eq(normaliseHistory(bad),[{date:'2026-01-01',open:2,high:3,low:1,close:2,volume:4}],'public raw loader is unchanged');
eq(normaliseHistory(bad,{evidenceOnly:true}),[{date:'2026-01-01',high:3,low:1,close:2}],'same invalid-row rule');
eq(HISTORY_PROJECTION,'date::text as date, open, high, low, close, volume','public query includes all original fields');
eq(EVIDENCE_PROJECTION,'date::text as date, high, low, close','consensus query omits only unused columns');
const data=readFileSync(new URL('../src/lib/structure/structure-data.js',import.meta.url),'utf8');
const evidence=readFileSync(new URL('../src/lib/consensus/evidence.js',import.meta.url),'utf8');
check(data.includes('evidenceOnly ? EVIDENCE_PROJECTION : HISTORY_PROJECTION'),'query uses both verified projections');
check(data.includes('readDailyHistory(ticker, { ...options, evidenceOnly: false })'),'public load cannot request reduced projection');
check(data.includes('readDailyHistory(ticker, { ctx, evidenceOnly: true })'),'internal evidence path actually uses reduced projection');
check(data.includes('return structureFamily(marketStructure(bars, { priceQuality: quality }))'),'projected engine output never returned to API');
check(evidence.includes('return tickerStructureEvidence(ticker, { ctx }).catch(() => structureFamily(null))'),'production consensus uses new path, same fallback');
check(data.includes('date >= (current_date - make_interval(days => ${days}))') && data.includes('order by date asc'),'history window and order retained');
// Execute the literal shipped projections against a disposable real Postgres engine.
const pg = new PGlite();
try {
  await pg.exec(`create table ticker_daily_candles (
    ticker text not null, date date not null, open float8 not null, high float8 not null,
    low float8 not null, close float8 not null, volume float8 not null,
    primary key (ticker,date)
  ); insert into ticker_daily_candles values
  ('AAA', current_date-4400, 1,3,1,2,50),
  ('AAA', current_date-30, 2,4,1,3,100),
  ('AAA', current_date-10, 3,5,2,4,250),
  ('AAA', current_date-1, 4,6,3,5,1000),
  ('BBB', current_date-1, 10,11,9,10,2000);`);
  for (const [ticker,days,cutoff] of [['AAA',4380,null],['AAA',20,null],['AAA',4380,'cutoff'],['BBB',4380,null],['MISSING',4380,null]]) {
    const where = 'from ticker_daily_candles where ticker = $1 and date >= current_date - make_interval(days => $2)' +
      (cutoff ? ' and date <= current_date - 10' : '') + ' order by date asc';
    const oldRows=(await pg.query('select '+HISTORY_PROJECTION+' '+where,[ticker,days])).rows;
    const newRows=(await pg.query('select '+EVIDENCE_PROJECTION+' '+where,[ticker,days])).rows;
    eq(newRows,oldRows.map(({date,high,low,close})=>({date,high,low,close})),'actual SQL projection and date window parity');
  }
} finally { await pg.close(); }
console.log(`Structure evidence projection: ${checks} checks passed.`);
