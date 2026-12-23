import {db} from '../db.js';
import {sql} from 'drizzle-orm';
import {lastCompletedSession,previousTradingDay} from '../market/market-session.mjs';
import {LICENSED_CANDLE_SOURCES} from '../licensing/providers.mjs';
import {validatedChartDailyRows} from '../market/candles.mjs';
import {chartContinuity} from '../price-continuity.mjs';
import {rsiLatest} from '../chart/chart-indicators.mjs';
import {TECHNICAL_KEYS} from './custom-alert-rules.mjs';
const rows=r=>r.rows??r;const uniq=a=>[...new Set(a)];const list=ids=>sql.join(ids.map(s=>sql`${s}`),sql`, `);
// All new work is derived from cached licensed daily bars and the existing canonical evidence
// resolver. No commercial API request, separate cron, email delivery or extra licensed feed.
export async function loadCustomAlertData(rules,now=Date.now()){
 const ctx={now,completedThrough:lastCompletedSession(now),technical:Object.create(null),earnings:Object.create(null),evidence:Object.create(null),failed:0};
 const tech=uniq(rules.filter(a=>TECHNICAL_KEYS.has(a.type)).map(a=>a.symbol));
 const earnings=uniq(rules.filter(a=>a.type==='earnings_filed').map(a=>a.symbol));
 const changes=uniq(rules.filter(a=>['change_above','change_below'].includes(a.type)).map(a=>a.symbol));
 if(earnings.length)try{
   const result=await db.execute(sql`select ticker,max(filed_at) as filed_at from eightk_filings where ticker in (${list(earnings)}) and '2.02'=any(regexp_split_to_array(coalesce(items,''),' *, *')) and filed_at<=${new Date(now).toISOString()}::timestamptz group by ticker`);
   for(const r of rows(result))ctx.earnings[r.ticker]=r.filed_at;
 }catch{ctx.failed++;}
 // Bounded indexed reads in chunks, shared across rules of the same ticker. Match the screener's
 // 253-close window and call its RSI authority. Reject stale, discontinuous and malformed history.
 for(let i=0;i<tech.length;i+=100)try{
   const syms=tech.slice(i,i+100);const result=await db.execute(sql`select t.ticker,b.date::text as date,b.open,b.high,b.low,b.close,b.volume,b.source,s.price as snapshot_price,s.volume as snapshot_volume
   from (select ticker from screener_stocks where ticker in (${list(syms)})) t
   join screener_stocks s on s.ticker=t.ticker cross join lateral (
     select date,open,high,low,close,volume,source from ticker_daily_candles where ticker=t.ticker and date<=${ctx.completedThrough}::date and source in (${list(LICENSED_CANDLE_SOURCES)})
     order by date desc limit 253
   ) b order by t.ticker,b.date`);
   const grouped=new Map();for(const r of rows(result)){if(!grouped.has(r.ticker))grouped.set(r.ticker,[]);grouped.get(r.ticker).push(r);}
   for(const [ticker,rs] of grouped){const {bars,rejected}=validatedChartDailyRows(rs,{ticker,endDate:ctx.completedThrough}),current=bars.at(-1),raw=rs.at(-1);if(rejected||current?.date!==ctx.completedThrough)continue;
     const continuity=chartContinuity(bars);const consecutive=bars.every((b,i)=>!i||previousTradingDay(b.date)===bars[i-1].date);const rsi=consecutive&&continuity.usable&&continuity.possibleBreaks===0?rsiLatest(bars.map(b=>b.close)):null;
     // The existing volume authority publishes a null for an incomplete/stale baseline. Require
     // the snapshot's current price and the exact bar volume to agree; never use an average.
     const volume=Number.isFinite(raw.snapshot_volume)&&raw.snapshot_price===current.close&&raw.snapshot_volume===current.volume?raw.snapshot_volume:null;
     ctx.technical[ticker]={date:current.date,rsi,volume};
   }
 }catch{ctx.failed++;}
 // Change % alerts need an honest settled-session fallback when Tiingo cannot supply an
 // intraday percentage. The published screener snapshot is the authority: exact current licensed
 // price/session, no inferred change or carried-forward value.
 if(changes.length)try{
   const result=await db.execute(sql`select s.ticker,s.change_pct,c.date::text as date from screener_stocks s join ticker_daily_candles c on c.ticker=s.ticker and c.date=${ctx.completedThrough}::date and c.source in (${list(LICENSED_CANDLE_SOURCES)}) and c.close=s.price where s.ticker in (${list(changes)}) and s.change_pct is not null`);
   for(const r of rows(result))if(Number.isFinite(r.change_pct))ctx.technical[r.ticker]={...ctx.technical[r.ticker],date:r.date,changePct:r.change_pct};
 }catch{ctx.failed++;}
 return ctx;
}
