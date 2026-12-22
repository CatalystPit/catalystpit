import {sql} from 'drizzle-orm';
import {db} from '../../../../lib/db';
import {apiRateLimit} from '../../../../lib/api-guard.mjs';
import {lastCompletedSession} from '../../../../lib/market/market-session.mjs';
import {LICENSED_CANDLE_SOURCES_SQL} from '../../../../lib/licensing/providers.mjs';
import {tickerInput} from '../../../../lib/research/nport.mjs';
import {checkedHistory,chartDescription,similarReturnScore} from '../../../../lib/research/chart-discovery.mjs';
import {RESEARCH_EQUITY_TYPES} from '../../../../lib/research/market-research.mjs';
export const runtime='nodejs';
export const maxDuration=20;
export async function GET(request){
  const ticker=tickerInput(new URL(request.url).searchParams.get('ticker'));
  if(!ticker)return Response.json({error:'Invalid ticker'},{status:400});
  const limited=await apiRateLimit(request,'chart-discovery','heavy');if(limited)return limited;
  try{
    const through=lastCompletedSession();
    const res=await db.execute(sql`
      with candidates as (select ticker from screener_stocks where asset_type in (${sql.join(RESEARCH_EQUITY_TYPES.map(t=>sql`${t}`),sql`, `)}) and price>0 and market_cap>0
          order by market_cap desc,ticker limit 200),
      universe as (select ticker from candidates union select ${ticker}::text)
      select u.ticker,b.date::text as date,b.open,b.high,b.low,b.close,b.volume,b.source
      from universe u cross join lateral (
        select date,open,high,low,close,volume,source from ticker_daily_candles
        where ticker=u.ticker and date<=${through}::date and source=any(${sql.raw(LICENSED_CANDLE_SOURCES_SQL)})
        order by date desc limit 60
      ) b order by u.ticker,b.date asc`);
    const map=new Map();for(const r of res.rows??res){if(!map.has(r.ticker))map.set(r.ticker,[]);map.get(r.ticker).push(r);}
    const history=new Map([...map].map(([t,rows])=>[t,checkedHistory(rows,t,through)]));
    const anchor=history.get(ticker),description=chartDescription(anchor,through);
    const similar=[],patterns=[];
    let eligible=0;
    for(const [t,b] of history){
      if(t===ticker)continue;
      const d=chartDescription(b,through);if(!d)continue;eligible++;
      const score=description?similarReturnScore(anchor,b):null;
      if(score!==null)similar.push({ticker:t,score, ...d});
      if(d.pattern||d.candle)patterns.push({ticker:t,...d});
    }
    return Response.json({ticker,through,description,eligible,similar:similar.sort((a,b)=>b.score-a.score||a.ticker.localeCompare(b.ticker)).slice(0,15),patterns,scope:'Top 200 classified equities by screener market cap; up to 60 completed sessions.'},{headers:{'Cache-Control':'public, s-maxage=1800, stale-while-revalidate=3600'}});
  }catch{return Response.json({error:'Chart discovery unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
