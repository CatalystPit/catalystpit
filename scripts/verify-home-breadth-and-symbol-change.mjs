// Real production breadth SQL in disposable local Postgres (PGlite); no live DB or vendor calls.
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { computeMarketBreadth } from '../src/lib/market-breadth.server.mjs';
import { corporateActionFor, applyCorporateActionsToSymbolList } from '../src/lib/corporate-actions.mjs';
import { missingReviewedSuccessors } from '../src/lib/market/stale-candles.mjs';
import { summariseStaleness } from '../src/lib/market/volume-staleness.mjs';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES } from '../src/lib/licensing/providers.mjs';

const db = new PGlite();
const sql = async (parts, ...values) => {
  const q = parts.map((p,i) => p + (i < values.length ? '$'+(i+1) : '')).join('');
  return (await db.query(q, values)).rows;
};
const source = LICENSED_CANDLE_SOURCES[0];
try {
  await db.exec(`create table ticker_daily_candles(ticker text,date date,close numeric,source text,primary key(ticker,date));
    create table screener_stocks(ticker text primary key,asset_type text,exchange text);
    insert into screener_stocks select 'S'||i,'Stock','NASDAQ' from generate_series(1,60) i;
    insert into screener_stocks values ('GAP','Stock','NYSE'),('ABSENT','Stock','NYSE'),('ETF','ETF','NYSE');`);
  await db.query(`insert into ticker_daily_candles
    select 'S'||i,'2026-12-24'::date,10,$1 from generate_series(1,60) i
    union all select 'S'||i,'2026-12-28'::date,case when i<=20 then 11 when i<=40 then 9 else 10 end,$1
    from generate_series(1,60) i`,[source]);
  for (const day of ['2026-12-25','2026-12-26','2026-12-27','2026-12-29'])
    await db.query("insert into ticker_daily_candles select 'STRAY'||i,$1::date,7,$2 from generate_series(1,65) i",[day,source]);
  await db.query("insert into ticker_daily_candles values ('GAP','2026-12-28',9,$1),('GAP','2026-12-23',4,$1),('ABSENT','2026-12-24',9,$1),('ETF','2026-12-28',10,$1),('ETF','2026-12-24',9,$1)",[source]);
  // Unlicensed bars cannot create an eligible close or change date counts.
  await db.exec("insert into ticker_daily_candles values ('GAP','2026-12-24',2,'unlicensed')");
  const now = Date.parse('2026-12-29T14:00:00Z');
  const first = await computeMarketBreadth({sql,now});
  assert.equal(first.ok,true);
  assert.equal(first.as_of_session,'2026-12-28');
  assert.equal(first.prior_session,'2026-12-24');
  assert.deepEqual([first.adv,first.decl,first.unch,first.adv_eligible],[20,20,20,60]);
  assert.equal(first.no_prior_close,1);
  assert.equal(first.not_trading,1);
  assert.equal(first.universe,62);
  const saved = (await db.query('select * from market_breadth')).rows[0];
  assert.equal(saved.adv_eligible,60);
  // No two qualifying dates: never replace a good snapshot by zeros.
  await db.exec("delete from ticker_daily_candles where date='2026-12-24'");
  const failed = await computeMarketBreadth({sql,now});
  assert.equal(failed.ok,false);
  assert.deepEqual((await db.query('select * from market_breadth')).rows[0],saved);
  assert.deepEqual(pickSessionDates([{date:'2026-12-28',n:1}],2,{requireQuorum:true}),[]);
  assert.deepEqual(pickSessionDates([{date:'2026-12-28',n:1}],2),['2026-12-28']);
  console.log('PASS: real breadth SQL handles weekends, holiday, unfinished session, licensing, missing closes and snapshot preservation');
} finally { await db.close(); }

assert.equal(corporateActionFor('XPON').successorTicker,'ENGY');
assert.equal(corporateActionFor('ENGY').formerTicker,'XPON');
assert.deepEqual(applyCorporateActionsToSymbolList([{ticker:'XPON',name:'Expion'}]),[{ticker:'ENGY',name:'Expion Energy, Inc.'}]);
const priced = new Set(), known = new Set(['XPON']);
assert.deepEqual(missingReviewedSuccessors('2026-12-21',priced,[],known),[]);
const missing = missingReviewedSuccessors('2026-12-28',priced,[],known);
assert.deepEqual(missing,['ENGY']);
assert.equal(summariseStaleness([],{ran:true,missingSuccessors:missing}).ok,false);
priced.add('ENGY');
assert.deepEqual(missingReviewedSuccessors('2026-12-28',priced,[],known),[]);
assert.equal(summariseStaleness([],{ran:true,missingSuccessors:[]}).ok,true);
console.log('PASS: verified rename removes retired search symbol, keeps missing successor alarm until licensed bar is present');
