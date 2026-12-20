// One-time, bounded read-only follow-up; no requests to a market-data vendor and no writes.
import { neon } from '@neondatabase/serverless';
import { rsiLatest } from '../src/lib/chart/chart-indicators.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
if (!process.env.DATABASE_URL_READONLY) throw new Error('read-only connection unavailable; NOT RUN');
const db=neon(process.env.DATABASE_URL_READONLY);
const q=(s,params=[])=>db.query(s,params,{fetchOptions:{signal:AbortSignal.timeout(115000)}});
const [priv]=await q("select current_user as role, has_table_privilege(current_user,'fund_holdings','SELECT') raw, has_table_privilege(current_user,'fund_holdings_breadth','SELECT') breadth, has_table_privilege(current_user,'fund_filings','SELECT') filings, has_table_privilege(current_user,'feed_state','SELECT') seed");
if(priv.role!=='catalystpit_ci_readonly'||!priv.raw||!priv.breadth)throw new Error('Expected restricted CI role with both 13F research tables');
let failures=0;
const through=lastCompletedSession();
const gaps=await q(`with missing as (
 select s.ticker,s.exchange, max(c.date) as last_bar
 from screener_stocks s left join lateral (select date from ticker_daily_candles where ticker=s.ticker and source='tiingo_split_adj' and date <= $1 order by date desc limit 1) c on true
 where lower(s.asset_type) in ('stock','etf') and s.price is null
 group by s.ticker,s.exchange
 ) select count(*)::int n,case when m.last_bar is null then 'no history' else 'stale history' end history,
 coalesce(nullif(m.exchange,''),'unknown') exchange,
 ${priv.seed?"coalesce(split_part(f.note,':',1),'no seed record')":"'seed metadata not permitted'"} as seed_status
 from missing m ${priv.seed?"left join feed_state f on f.feed_key='seed:'||m.ticker":""}
 group by 2,3,4 order by 2,3,4`,[through]);
console.log('GAP_CLASSIFICATION',JSON.stringify(gaps));
const irbt=await q(`select date::text,close from ticker_daily_candles where ticker='IRBT' and source='tiingo_split_adj' and date >= ($1::date-405) and date <= $1::date order by date`,[through]);
const [stored]=await q("select rsi14,updated_at from screener_stocks where ticker='IRBT'");
const cutoff=d=>new Date(Date.parse(d+'T00:00:00Z')-400*86400000).toISOString().slice(0,10);
const updated=stored?.updated_at?new Date(stored.updated_at).toISOString().slice(0,10):null;
console.log('IRBT_RSI',JSON.stringify({stored:stored?.rsi14,updated,through,bars:irbt.length,completedWindow:rsiLatest(irbt.filter(r=>r.date>=cutoff(through)).map(r=>Number(r.close))),writerWindow:updated?rsiLatest(irbt.filter(r=>r.date>=cutoff(updated)).map(r=>Number(r.close))):null,last253:rsiLatest(irbt.slice(-253).map(r=>Number(r.close)))}));
const quarters=await q("select distinct quarter::text from fund_holdings_breadth order by 1 desc");
if(!quarters.length)throw new Error('No institutional summary quarters; NOT VERIFIED');
let totals={raw_pairs:0,summary_pairs:0,mismatched:0,missing:0,extra:0,bad_dates:0};
for(const {quarter} of quarters){
 try{
 const [r]=await q(`with live as materialized (
 select ticker,count(distinct cik)::int breadth from fund_holdings where quarter=$1::date and put_call='' and ticker is not null group by ticker
 ), summary as (select ticker,breadth from fund_holdings_breadth where quarter=$1::date)
 select count(*) filter(where l.ticker is not null)::int raw_pairs,count(*) filter(where b.ticker is not null)::int summary_pairs,
 count(*) filter(where l.ticker is not null and b.ticker is not null and l.breadth<>b.breadth)::int mismatched,
 count(*) filter(where b.ticker is null)::int missing,count(*) filter(where l.ticker is null)::int extra
 from live l full join summary b using(ticker)`,[quarter]);
 let timing=null;
 if(priv.filings) [timing]=await q(`select count(*)::int filers,percentile_disc(0.5) within group(order by filed_date) median_filed,max(filed_date) latest_filed,count(*) filter(where filed_date is null or filed_date<quarter)::int bad_dates from fund_filings where quarter=$1::date`,[quarter]);
 console.log('13F_QUARTER',JSON.stringify({quarter,...r,...timing}));
 for(const k of Object.keys(totals))totals[k]+=Number(r[k]??timing?.[k]??0);
 }catch(e){failures++;console.error('QUARTER NOT VERIFIED',quarter,String(e.message).slice(0,180))}
}
console.log('13F_TOTAL',JSON.stringify({...totals,quarters:quarters.length,failedQuarters:failures,filingDateCheckRan:priv.filings}));
if(failures||totals.mismatched||totals.missing||totals.extra||!priv.filings)process.exitCode=1;
