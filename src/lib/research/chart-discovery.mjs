import { validatedChartDailyRows } from '../market/candles.mjs';
import { chartContinuity } from '../price-continuity.mjs';
import { detectCandle,detectPattern } from '../chart/chart-patterns.mjs';
import { pearson } from './stock-comparison.mjs';
import { previousTradingDay } from '../market/market-session.mjs';
export function checkedHistory(rows,ticker,through){
  const {bars,rejected}=validatedChartDailyRows(rows,{ticker,endDate:through});
  if(rejected||bars.length<2||bars.some((b,i)=>i&&b.date<=bars[i-1].date))return null;
  const continuity=chartContinuity(bars);
  if(!continuity.usable||continuity.possibleBreaks!==0)return null;
  return bars;
}
export function chartDescription(bars,through){
  if(!bars||bars.length<20||bars.at(-1).date!==through)return null;
  if(bars.some((b,i)=>i&&previousTradingDay(b.date)!==bars[i-1].date))return null;
  return {candle:detectCandle(bars.at(-1),bars.at(-2)),pattern:detectPattern(bars),asOf:through};
}
// Exact overlapping consecutive sessions only. Correlation of daily returns, not raw price levels.
export function similarReturnScore(a,b){
  if(!a||!b||a.length<21||b.length<21)return null;
  const other=new Map(b.map(x=>[x.date,x.close])),x=[],y=[];
  for(let i=1;i<a.length;i++){
    const p=a[i-1],q=a[i];
    if(previousTradingDay(q.date)!==p.date||!other.has(p.date)||!other.has(q.date))continue;
    x.push(q.close/p.close-1);y.push(other.get(q.date)/other.get(p.date)-1);
  }
  return pearson(x,y);
}
