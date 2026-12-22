import { db } from '../../../../lib/db';
import { sql } from 'drizzle-orm';
import { apiRateLimit } from '../../../../lib/api-guard.mjs';
import { lastCompletedSession } from '../../../../lib/market/market-session.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../../../../lib/licensing/providers.mjs';
import { parseSymbols,COMPARISON_RANGES } from '../../../../lib/research/chart-workspace.mjs';
import { checkedHistory } from '../../../../lib/research/chart-discovery.mjs';
export const runtime='nodejs';
export const maxDuration=20;
export async function GET(request){
  const p=new URL(request.url).searchParams,symbols=parseSymbols(p.get('symbols')),range=p.get('range');
  if(!symbols||symbols.length<2||!COMPARISON_RANGES.includes(range))return Response.json({error:'Invalid comparison'},{status:400});
  const limited=await apiRateLimit(request,'archive-compare','heavy');if(limited)return limited;
  try{
    const now=Date.now(),through=lastCompletedSession(now),from=range==='YTD'?new Date(now).getUTCFullYear()+'-01-01':new Date(now-86400000*({'1M':30,'3M':90,'6M':180,'1Y':365,'5Y':1825}[range])).toISOString().slice(0,10);
    const res=await db.execute(sql`
      select ticker,date::text as date,open,high,low,close,volume,source
      from ticker_daily_candles where ticker in (${sql.join(symbols.map(s=>sql`${s}`),sql`, `)})
      and source=any(${sql.raw(LICENSED_CANDLE_SOURCES_SQL)}) and date between ${from}::date and ${through}::date
      order by ticker,date asc`);
    const map=new Map(symbols.map(t=>[t,[]]));for(const r of res.rows??res)map.get(r.ticker)?.push(r);
    const histories=symbols.map(symbol=>{
      const bars=checkedHistory(map.get(symbol),symbol,through);
      if(!bars)return {symbol,available:false,reason:'Insufficient verified archived history',bars:[],stale:false};
      const first=bars[0].date,last=bars.at(-1).date;
      return {symbol,available:true,bars:bars.map(b=>({time:b.date,close:b.close})),reason:null,stale: last!==through||Date.parse(first)-Date.parse(from)>7*86400000,from:first,to:last};
    });
    return Response.json({histories,range,from,through,source:'licensed archived completed-session candles'},{headers:{'Cache-Control':'public, s-maxage=900, stale-while-revalidate=1800'}});
  }catch{return Response.json({error:'Archive comparison unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
