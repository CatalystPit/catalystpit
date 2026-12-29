import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { LICENSED_CANDLE_SOURCES_SQL } from '../src/lib/licensing/providers.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const source = read('src/lib/consensus/build-context.mjs');
const start = source.indexOf('// Disjoint date ranges:');
assert.ok(start >= 0);
const fragment = source.slice(start, source.indexOf('select ticker, coalesce(usable', start));
const templates = [...fragment.matchAll(/db\.execute\(sql\x60([\s\S]*?)\x60\)/g)].map(m => m[1]);
assert.equal(templates.length, 2);
const param = name => '$' + '{' + name + '}';
const replace = s => s.replaceAll(param('arr'), "ARRAY['X','Y','MISSING']")
  .replaceAll(param('W.candleDays'), '1475').replaceAll(param('marketFrom'), "'2026-01-05'")
  .replaceAll(param('through'), "'2026-01-09'").replaceAll(param('sql.raw(SRC)'), LICENSED_CANDLE_SOURCES_SQL);
const db = new PGlite();
try {
  await db.exec("CREATE TABLE ticker_daily_candles(ticker text,date date,open float8,high float8,low float8,close float8,volume float8,source text,PRIMARY KEY(ticker,date));");
  await db.exec("INSERT INTO ticker_daily_candles VALUES " +
    "('X','2025-12-31',11,12,10,11.5,50,'tiingo_split_adj')," +
    "('X','2026-01-02',12,13,11,12.5,60,'tiingo_split_adj')," +
    "('X','2026-01-03',90,100,80,99,1,'tiingo_split_adj')," +
    "('X','2026-01-05',13,14,12,13.5,70,'tiingo_split_adj')," +
    "('X','2026-01-06',14,15,13,14.5,80,'polygon')," +
    "('X','2026-01-07',15,16,14,NULL,90,'tiingo_split_adj')," +
    "('X','2026-01-09',16,17,15,16.5,100,'tiingo_split_adj')," +
    "('X','2026-01-12',17,18,16,17.5,110,'tiingo_split_adj')," +
    "('Y','2026-01-02',10,11,9,10.5,60,'tiingo_split_adj')," +
    "('Y','2026-01-05',NULL,12,10,11,50,'tiingo_split_adj');");
  const prior = (await db.query("select ticker,date::text as date,open,high,low,close,volume from ticker_daily_candles where ticker = any(ARRAY['X','Y','MISSING']) and date >= current_date - make_interval(days => 1475) and date <= '2026-01-09'::date and source = any(" + LICENSED_CANDLE_SOURCES_SQL + ") and extract(isodow from date) between 1 and 5 order by ticker,date asc")).rows;
  assert.equal(prior.length,7);
  const older=(await db.query(replace(templates[0]))).rows;
  const recent=(await db.query(replace(templates[1]))).rows;
  const toClose=({ticker,date,close})=>({ticker,date,close});
  const toBar=({ticker,date,open,high,low,close})=>({ticker,date,open,high,low,close});
  for (const ticker of ['X','Y','MISSING']) {
    assert.deepEqual([...older,...recent].filter(x=>x.ticker===ticker).map(toClose),prior.filter(x=>x.ticker===ticker).map(toClose));
    assert.deepEqual(recent.filter(x=>x.ticker===ticker),prior.filter(x=>x.ticker===ticker && x.date>='2026-01-05').map(toBar));
  }
  assert.ok(older.every(x=>Object.keys(x).length===3));
  assert.ok(recent.every(x=>!Object.hasOwn(x,'volume')));
  assert.match(read('src/lib/evidence/reaction-data.js'), /price\.reaction-closes/);
  assert.match(read('src/lib/consensus/market-facts.js'), /price\.market-bars/);
  assert.ok(!source.includes("families.set('price.candles'"));
  const old=['*/15 13-20 * * 1-5','0 * * * *'];
  const actual=JSON.parse(read('vercel.json')).crons.filter(x=>x.path==='/api/cron/pit-snapshot').map(x=>x.schedule);
  const includes=(field,n)=>field==='*'||field.split(',').some(part=>{
    if(part.startsWith('*/')) return n%Number(part.slice(2))===0;
    if(part.includes('-')) {const [a,b]=part.split('-').map(Number);return n>=a&&n<=b;}
    return n===Number(part);
  });
  const matches=(expr,d,h,m)=>{const [min,hour,day,month,dow]=expr.split(' ');assert.equal(day,'*');assert.equal(month,'*');return includes(min,m)&&includes(hour,h)&&includes(dow,d);};
  let original=0,updated=0;
  for(let d=0;d<7;d++) for(let h=0;h<24;h++) for(let m=0;m<60;m++) {
    const o=old.filter(e=>matches(e,d,h,m)).length, n=actual.filter(e=>matches(e,d,h,m)).length;
    assert.equal(Boolean(n),Boolean(o));assert.ok(n<=1);original+=o;updated+=n;
  }
  assert.equal(original,328);assert.equal(updated,288);
  console.log('PASS: exact reaction and market rows, no volume/unused historic OHLC, missing/invalid source/weekend/boundary cases, identical cron freshness with 40 fewer overlapping schedule entries per week.');
} catch (e) { console.error(e.message);process.exitCode=1; } finally { await db.close(); }
