// One-time, approved repair of the 2026-12-20 vendor reconciliation. Runs only from the existing
// authenticated production EOD cron while the measured completed session is still current.
// No new schedule, table, paid service, raw SEC mutation, or write credential in CI.
import { sql } from 'drizzle-orm';
import { db } from '../db.js';
import { getDailyBars, getSecurity } from './tiingo.mjs';
import { tiingoDailyToCanonical, assertCanonicalCandles } from './candles.mjs';
import { lastCompletedSession, isTradingDay } from './market-session.mjs';
import { APPEND_SOURCE, SEED_LOOKBACK_DAYS } from './eod-append.mjs';
import { analyzeSeries } from '../price-continuity.mjs';
import { matchingSeedIdentity, sameVendorSymbol, planHistoryRepair } from './history-repair-plan.mjs';
import targets from './history-repair-targets.json' with {type:'json'};

const key='job:history-repair-20261220';
const targetList=[...Object.entries(targets.historical).map(([ticker,flagDates])=>({ticker,flagDates,seed:false})),
  ...targets.missing.map(ticker=>({ticker,flagDates:[],seed:true}))];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const rowsOf=r=>r.rows??r;
const queryRows=async q=>rowsOf(await db.execute(q));
const offset=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const fingerprint=sql`md5(coalesce(string_agg(row(date,open,high,low,close,volume,source)::text,'|' order by date),''))`;
export const readStoredHistory=async ticker=>(await queryRows(sql`
  select coalesce(jsonb_agg(jsonb_build_object('date',date::text,'open',open,'high',high,'low',low,'close',close,'volume',volume,'source',source) order by date),'[]'::jsonb) bars,
    ${fingerprint} as hash from ticker_daily_candles where ticker=${ticker}`))[0];
let lastRequest=0;
const paced=async fn=>{await pause(Math.max(0,260-(Date.now()-lastRequest)));lastRequest=Date.now();return fn();};
async function reconcileOne(target,through) {
  const {ticker,seed,flagDates}=target;
  const snapshot=await readStoredHistory(ticker);
  const stored=snapshot.bars;
  if (!Array.isArray(stored)) return {ticker,result:'invalid_snapshot'};
  if (seed&&stored.length) return {ticker,result:'already_has_history'};
  if (!seed&&(!stored.length||stored.some(r=>r.source!==APPEND_SOURCE))) return {ticker,result:'missing_or_other_provenance'};
  let vendorTicker=ticker;
  let meta=await paced(()=>getSecurity(vendorTicker));
  if (!meta.ok && meta.status===404 && ticker.includes('.')) {
    vendorTicker=ticker.replaceAll('.','-');meta=await paced(()=>getSecurity(vendorTicker));
  }
  if (!meta.ok||!sameVendorSymbol(ticker,meta.security?.symbol)) return {ticker,result:'vendor_identity_unverified'};
  if (seed) {
    const [identity]=await queryRows(sql`select company,exchange from screener_stocks where ticker=${ticker} and asset_type in ('Stock','ETF')`);
    if (!matchingSeedIdentity(identity,meta.security,ticker)) return {ticker,result:'seed_identity_unverified'};
  }
  const from=seed?offset(through,-SEED_LOOKBACK_DAYS):stored[0].date;
  const payload=await paced(()=>getDailyBars(vendorTicker,{from,to:through}));
  if (!payload.ok||!payload.bars?.length) return {ticker,result:'vendor_unavailable'};
  // Missing volume or split factors are ambiguity, not permission to manufacture a zero or factor.
  const finished=payload.bars.filter(b=>b.time>=from && b.time<=through && isTradingDay(b.time));
  if (finished.some(b=>b.volume==null||!Number.isFinite(b.volume)||b.volume<0||b.splitFactor==null||!(b.splitFactor>0))) return {ticker,result:'incomplete_vendor_fields'};
  const canonical=tiingoDailyToCanonical(finished.map(b=>({...b,date:b.time})),{ticker});
  assertCanonicalCandles(canonical,{ticker});
  if (canonical.length!==finished.length) return {ticker,result:'incomplete_vendor_conversion'};
  const plan=planHistoryRepair({ticker,stored,vendor:canonical,through,flagDates,seed,source:APPEND_SOURCE});
  if (!plan.rows.length) return {ticker,result:plan.result};
  return applyVerifiedHistoryRepair({ticker,snapshot,plan,seed});
}
export async function applyVerifiedHistoryRepair({ticker,snapshot,plan,seed=false}) {
  // Atomic and optimistic: if any existing row changed since the comparison, write nothing.
  // Inserts and corrections are in one statement; never delete, never overwrite other provenance.
  const [result]=await queryRows(sql`
    with incoming as (
      select * from jsonb_to_recordset(${JSON.stringify(plan.rows)}::jsonb)
      as x(date date,open float8,high float8,low float8,close float8,volume float8,source text)
    ), proof as (
      select ${fingerprint} as hash from ticker_daily_candles where ticker=${ticker}
    ), written as (
      insert into ticker_daily_candles(ticker,date,open,high,low,close,volume,source)
      select ${ticker},i.date,i.open,i.high,i.low,i.close,i.volume,i.source
      from incoming i cross join proof p where p.hash=${snapshot.hash}
      on conflict(ticker,date) do update set open=excluded.open,high=excluded.high,low=excluded.low,
        close=excluded.close,volume=excluded.volume,source=excluded.source
      where ticker_daily_candles.source=${APPEND_SOURCE}
      returning date
    ) select count(*)::int as written from written`);
  if (Number(result.written)!==plan.rows.length) return {ticker,result:'concurrent_change_or_incomplete_write',written:Number(result.written)||0};
  // Read back actual committed data; a driver/statement success is not the proof.
  const check=await readStoredHistory(ticker);
  const byDate=new Map(check.bars.map(b=>[b.date,b]));
  const verified=plan.rows.every(r=>{const b=byDate.get(r.date);return b&&b.source===APPEND_SOURCE&&['open','high','low','close','volume'].every(k=>Math.abs(Number(b[k])-r[k])<=Math.max(1e-6,Math.abs(r[k])*1e-8));});
  if (!verified) return {ticker,result:'readback_mismatch',written:Number(result.written)};
  // The chart inspects its current series, but evidence-reaction calculations also consult the
  // persisted continuity verdict. Refresh that derived verdict on just this verified ticker;
  // a vendor-confirmed genuine break is retained, not automatically cleared.
  try {
    const a=analyzeSeries(check.bars);
    const breaks=a.breaks.map(b=>({date:b.date,kind:b.kind,ratio:b.ratio,anomaly:b.anomaly,before_level:b.before,after_level:b.after,gap_days:b.gap}));
    const [quality]=await queryRows(sql`
      with incoming as (
        select * from jsonb_to_recordset(${JSON.stringify(breaks)}::jsonb)
          as x(date date,kind text,ratio float8,anomaly float8,before_level float8,after_level float8,gap_days integer)
      ), proof as (
        select ${fingerprint} as hash from ticker_daily_candles where ticker=${ticker}
      ), removed as (
        delete from ticker_price_breaks where ticker=${ticker} and break_date not in(select date from incoming)
        and (select hash from proof)=${check.hash}
      ), upserted as (
        insert into ticker_price_breaks(ticker,break_date,kind,ratio,anomaly,before_level,after_level,gap_days)
        select ${ticker},date,kind,ratio,anomaly,before_level,after_level,gap_days from incoming
        where (select hash from proof)=${check.hash}
        on conflict(ticker,break_date) do update set kind=excluded.kind,ratio=excluded.ratio,
         anomaly=excluded.anomaly,before_level=excluded.before_level,after_level=excluded.after_level,gap_days=excluded.gap_days
      ), verdict as (
        insert into ticker_price_quality(ticker,usable,reason,last_break,break_count,bars,level,scanned_at)
        select ${ticker},${a.usable},${a.reason},${a.lastBreak}::date,${a.breaks.length},${a.bars},${a.level},now()
          where (select hash from proof)=${check.hash}
        on conflict(ticker) do update set usable=excluded.usable,reason=excluded.reason,last_break=excluded.last_break,
          break_count=excluded.break_count,bars=excluded.bars,level=excluded.level,scanned_at=excluded.scanned_at
        returning ticker
      ) select count(*)::int as written from verdict`);
    if (quality.written!==1) return {ticker,result:'price_verified_quality_pending',written:Number(result.written)};
    return {ticker,result:seed?'seed_verified':'repair_verified',written:Number(result.written),remainingBreaks:a.breaks.length};
  } catch {
    return {ticker,result:'price_verified_quality_pending',written:Number(result.written)};
  }
}
export async function runApprovedHistoryRepair({budgetMs=160000,limit=70}={}) {
  const through=lastCompletedSession();
  if (process.env.VERCEL_ENV!=='production'||through!==targets.session) return {active:false,reason:'outside_approved_production_session'};
  const started=Date.now();
  // Existing operational table, one cursor/lease row. No additional migration or recurring scan.
  await db.execute(sql`insert into feed_state(feed_key,last_polled_at,last_status,consecutive_failures,events_seen,note)
    values(${key},now(),200,0,0,'approved finite history repair') on conflict(feed_key) do nothing`);
  const [lease]=await queryRows(sql`update feed_state set last_status=202,last_polled_at=now()
    where feed_key=${key} and events_seen<${targetList.length}
      and (last_status<>202 or last_polled_at<now()-interval '10 minutes') returning events_seen::int as cursor`);
  if (!lease) return {active:false,reason:'complete_or_leased'};
  let cursor=lease.cursor;
  const restore=(await queryRows(sql`select pg_current_wal_lsn()::text lsn,now()::text as at`))[0];
  console.log('[history-repair] checkpoint',JSON.stringify({cursor,restore}));
  const results=[];
  try {
    for (;cursor<targetList.length && results.length<limit && Date.now()-started<budgetMs;) {
      const target=targetList[cursor];
      let result;
      try {result=await reconcileOne(target,through);}
      catch {result={ticker:target.ticker,result:'verification_or_write_error'};}
      results.push(result);
      console.log('[history-repair]',JSON.stringify(result));
      cursor++;
      await db.execute(sql`update feed_state set events_seen=${cursor},last_polled_at=now(),note=${target.ticker+': '+result.result} where feed_key=${key}`);
    }
  } finally {
    await db.execute(sql`update feed_state set last_status=200,last_polled_at=now(),last_success_at=now(),
      note=${'reviewed '+cursor+' of '+targetList.length+' candidates; inspect per-symbol verdicts'} where feed_key=${key}`);
  }
  return {active:true,reviewed:cursor,total:targetList.length,done:cursor===targetList.length,results,ms:Date.now()-started};
}
