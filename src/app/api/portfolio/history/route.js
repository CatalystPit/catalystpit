// Private, on-demand read of the existing licensed daily archive. No provider calls or refresh writes.
import {auth} from '@clerk/nextjs/server';
import {db} from '../../../../lib/db';
import {tickerDailyCandles} from '../../../../lib/schema';
import {and,inArray,gte,lte,asc} from 'drizzle-orm';
import {listPortfolios,listPositions} from '../../../../lib/portfolio/portfolio-store';
import {portfolioBackcast} from '../../../../lib/portfolio/portfolio-math.mjs';
import {comparisonHistory} from '../../../../lib/research/stock-comparison.mjs';
import {validatedChartDailyRows} from '../../../../lib/market/candles.mjs';
import {LICENSED_CANDLE_SOURCES} from '../../../../lib/licensing/providers.mjs';
import {lastCompletedSession} from '../../../../lib/market/market-session.mjs';
import {chartContinuity} from '../../../../lib/price-continuity.mjs';
import {apiRateLimit} from '../../../../lib/api-guard.mjs';
export const runtime='nodejs';
export const maxDuration=20;
const headers={'Cache-Control':'private, no-store'};
const reply=(body,status=200)=>Response.json(body,{status,headers});
const DAYS={'1M':30,'3M':90,'6M':180,'1Y':365};
const BENCHMARKS=new Set(['SPY','QQQ','DIA']);
export async function GET(request){
  try{
    const {userId}=await auth();if(!userId)return reply({error:'unauthorized'},401);
    const limited=await apiRateLimit(request,'chart','provider');
    if(limited)return reply({error:'Too many requests; try again shortly.'},429);
    const sp=new URL(request.url).searchParams,id=Number(sp.get('id')),range=sp.get('range')||'3M',benchmark=sp.get('benchmark')||'SPY';
    if(!Number.isSafeInteger(id)||id<=0||!Object.hasOwn(DAYS,range)||!BENCHMARKS.has(benchmark))return reply({error:'Invalid portfolio or range'},400);
    if(!(await listPortfolios(userId)).some(p=>p.id===id))return reply({error:'Portfolio not found'},404);
    const positions=await listPositions(userId,id);
    if(positions.length>50)return reply({available:false,reason:'Historical analysis supports up to 50 positions per portfolio. Current allocation and gains remain available.',points:[]});
    if(!positions.length)return reply({available:false,reason:'No open positions',points:[]});
    const symbols=[...new Set([...positions.map(p=>p.ticker),benchmark])];
    const endDate=lastCompletedSession(Date.now()),startDate=new Date(Date.parse(endDate+'T00:00:00Z')-DAYS[range]*86400000).toISOString().slice(0,10);
    const d=tickerDailyCandles;
    const candles=await db.select({ticker:d.ticker,date:d.date,open:d.open,high:d.high,low:d.low,close:d.close,volume:d.volume,source:d.source}).from(d)
      .where(and(inArray(d.ticker,symbols),gte(d.date,startDate),lte(d.date,endDate),inArray(d.source,LICENSED_CANDLE_SOURCES))).orderBy(asc(d.ticker),asc(d.date));
    const grouped=new Map(symbols.map(t=>[t,[]]));for(const c of candles)grouped.get(c.ticker)?.push(c);
    const histories=symbols.map(ticker=>{
      const {bars,rejected}=validatedChartDailyRows(grouped.get(ticker),{ticker,endDate});
      return comparisonHistory(ticker,range,{ticker,range,candles:bars,count:bars.length,meta:{source:'tiingo',rejected,priceContinuity:chartContinuity(bars)}});
    });
    return reply({...portfolioBackcast(positions,histories,benchmark),requestedFrom:startDate,completedThrough:endDate,range,portfolioId:id});
  }catch(e){console.log('[portfolio_history] read failed',e.message);return reply({error:'Historical prices unavailable'},503);}
}

