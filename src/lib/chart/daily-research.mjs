// Daily stock research over the exact completed-session Tiingo bars the ticker chart already has.
// Never calls a vendor or uses a live overlay. Do not publish indicators across a price-series break.
import { smaValues, rsiLatest, macd, atr } from './chart-indicators.mjs';

const finite=v=>typeof v==='number'&&Number.isFinite(v);
const last=(xs)=>xs.at(-1)??null;
export function buildDailyResearch(bars,meta,symbol) {
  if (meta?.timeframe!=='1D'||meta?.source!=='tiingo'||meta.kind!=='daily'||!bars?.length) return null;
  const asOf=last(bars).time;
  const base={symbol,asOf,stale:meta.providerStale===true,available:false,reason:null};
  const cleanTime=t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t);
  if (!meta.priceContinuity || meta.priceContinuity.usable!==true || meta.priceContinuity.possibleBreaks!==0)
    return {...base,reason:'Price continuity is not verified across this chart history.'};
  if (bars.some((b,i)=>!cleanTime(b.time)||(i>0&&b.time<=bars[i-1].time)||
    ![b.open,b.high,b.low,b.close].every(v=>finite(v)&&v>0)||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))
    return {...base,reason:'Chart bars did not pass the research data checks.'};
  const close=last(bars).close,closes=bars.map(b=>b.close);
  const sma={};
  for (const length of [20,50,200]) {
    const value=last(smaValues(closes,length));
    sma[length]=finite(value)&&value>0?{value,distance:(close/value-1)*100}:null;
  }
  const latestRSI=closes.some(v=>v!==closes[0])?rsiLatest(closes,14):null;
  const macdPlots=macd(bars).plots;
  const valueOf=key=>last(macdPlots.find(p=>p.key===key)?.data||[])?.value??null;
  const latestATR=last(atr(bars).plots[0]?.data||[])?.value??null;
  const vol=bars.slice(-21,-1).map(b=>b.volume),currentVolume=last(bars).volume;
  const avg=vol.length===20&&vol.every(v=>finite(v)&&v>=0)?vol.reduce((a,b)=>a+b,0)/20:null;
  const relativeVolume=finite(currentVolume)&&currentVolume>=0&&avg>0?currentVolume/avg:null;
  const annual=bars.slice(-252);
  const highLow=annual.length===252?{high:Math.max(...annual.map(b=>b.high)),low:Math.min(...annual.map(b=>b.low))}:null;
  return {...base,available:true,close,bars:bars.length,sma,rsi:finite(latestRSI)?latestRSI:null,
    macd:{line:valueOf('macd'),signal:valueOf('signal'),histogram:valueOf('hist')},
    atr:finite(latestATR)?latestATR:null,relativeVolume:finite(relativeVolume)?relativeVolume:null,
    averageVolume:avg,highLow};
}
