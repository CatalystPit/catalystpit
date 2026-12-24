// Real shipped SQL against disposable PGlite. No credentials, vendors, or production writes.
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { buildStaleCandlesQuery, candleArchiveCoverage, candleCoverageNote } from '../src/lib/market/stale-candles.mjs';
import { LICENSED_CANDLE_SOURCES } from '../src/lib/licensing/providers.mjs';
const symbols = Array.from({length: 100}, (_,i) => 'T'+i);
const session = '2026-12-22';
const coverage = candleArchiveCoverage(symbols, new Set(symbols.slice(0,60)));
assert.equal(coverage.ok, false);
assert.equal(coverage.missing,40);
assert.match(candleCoverageNote(coverage,session),/ALARM.*60\/100.*60\.0%/);
assert.equal(candleArchiveCoverage(symbols,new Set(symbols.slice(0,75))).ok,false,'preserve strict >75% threshold');
assert.equal(candleArchiveCoverage(symbols,new Set(symbols.slice(0,76))).ok,true);
assert.equal(candleArchiveCoverage(symbols,new Set(symbols)).ok,true);
assert.equal(candleArchiveCoverage([],new Set()).ok,false);
const pg = new PGlite();
try {
  await pg.exec(`create table ticker_daily_candles(ticker text,date date,close float8,volume float8,source text,primary key(ticker,date));
    create table eightk_filings(ticker text,cik text,filed_at timestamptz,items text,accession text);
    create table insider_trades(ticker text,filing_date date);
    create table screener_stocks(ticker text primary key,company text,asset_type text,price float8,avg_vol float8,market_cap float8);
    insert into ticker_daily_candles
    select 'T'||n, '2026-12-19'::date-d, 40+n,100000,'${LICENSED_CANDLE_SOURCES[0]}'
    from generate_series(0,99)n cross join generate_series(0,49)d;
    insert into ticker_daily_candles select 'T'||n,'2026-12-22',40+n,100000,'${LICENSED_CANDLE_SOURCES[0]}'
    from generate_series(0,59)n;
    insert into ticker_daily_candles values ('T60','2026-12-22',99,5,'polygon'),
    ('UNLICENSED','2026-12-19',99,5,'polygon'),('FUT','2026-12-23',99,5,'${LICENSED_CANDLE_SOURCES[0]}'),
    ('FUT','2026-12-19',99,5,'${LICENSED_CANDLE_SOURCES[0]}');
    insert into eightk_filings values ('T61','100','2026-12-19','25','filing');`);
  const normalize = rows => rows.sort((a,b)=>a.ticker.localeCompare(b.ticker));
  const candidateList = [...symbols,'UNLICENSED','FUT','NONEXISTENT','T61'];
  const scoped = buildStaleCandlesQuery({sessionDate:session,candidates:candidateList});
  const indexed = normalize((await pg.query(scoped)).rows);
  const original = normalize((await pg.query(buildStaleCandlesQuery({sessionDate:session}))).rows);
  assert.deepEqual(indexed, original, 'bounded query retains every original metric and verdict');
  assert.equal(indexed.length,40);
  assert.ok(indexed.every(r=>coverage.candidates.includes(r.ticker)));
  assert.equal(indexed.find(r=>r.ticker==='T60').last_bar,'2026-12-19','unlicensed current bar is ignored');
  assert.equal(indexed.find(r=>r.ticker==='T61').delist_kind,'form_25');
  // Check exact result for the actual missing-set, not a subset of it.
  assert.deepEqual(normalize((await pg.query(buildStaleCandlesQuery({sessionDate:session,candidates:coverage.candidates}))).rows),indexed);
  // Current, future, unknown and duplicate symbols exercise the latest-row bound.
  assert.deepEqual((await pg.query(buildStaleCandlesQuery({sessionDate:session,candidates:['T0','FUT','UNLICENSED','NONEXISTENT']}))).rows,[]);
  assert.match(scoped,/where c\.ticker = t\.ticker and c\.source = any\([\s\S]*?order by c\.date desc limit 1/,'scoped form has a single latest-row lookup rather than a history aggregate');
  // A foreign issuer's reviewed 6-K and Nasdaq replacement must explain the old
  // symbol's cessation without making an unrelated gap or a ticker reuse disappear.
  await pg.exec(`insert into ticker_daily_candles values
    ('OMH','2026-12-07',2,100000,'${LICENSED_CANDLE_SOURCES[0]}'),
    ('OTHER','2026-12-07',2,100000,'${LICENSED_CANDLE_SOURCES[0]}');`);
  const replacement = (await pg.query(buildStaleCandlesQuery({sessionDate:session,candidates:['OMH','OTHER']}))).rows;
  assert.equal(replacement.find(r=>r.ticker==='OMH').successors,'OMSW');
  assert.equal(replacement.find(r=>r.ticker==='OMH').symbol_changed,true);
  assert.equal(replacement.find(r=>r.ticker==='OTHER').symbol_changed,false);
  await pg.exec(`insert into ticker_daily_candles values ('OMH','2026-12-16',4,100000,'${LICENSED_CANDLE_SOURCES[0]}');`);
  assert.equal((await pg.query(buildStaleCandlesQuery({sessionDate:session,candidates:['OMH']}))).rows[0].symbol_changed,false);
  console.log('PASS: real scoped SQL equals unbounded results at 60% coverage; strict archive alarm retained, no symbols truncated');
} finally { await pg.close(); }
