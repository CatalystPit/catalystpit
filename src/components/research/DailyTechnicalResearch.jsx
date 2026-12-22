'use client';
import { C } from '../../lib/cp-shared';
const num=(n,decimal=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:decimal,maximumFractionDigits:decimal}):'—';
const dollar=n=>Number.isFinite(n)?'$'+num(n,Math.abs(n)<1?4:2):'—';
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+num(n)+'%':'—';
function Stat({label,value,detail}) {
  return <div style={{padding:'10px 8px',minWidth:0,borderTop:'1px solid '+C.border}}>
    <div style={{fontSize:11,color:C.muted,marginBottom:4}}>{label}</div>
    <div className="cp-num" style={{fontSize:16,fontWeight:700,color:C.ink,overflowWrap:'anywhere'}}>{value}</div>
    {detail&&<div style={{fontSize:10,color:C.dim,marginTop:4,lineHeight:1.35}}>{detail}</div>}
  </div>;
}
export default function DailyTechnicalResearch({snapshot,symbol}) {
  const data=snapshot?.symbol===symbol?snapshot:null;
  return <section aria-label="Daily technical analysis" style={{borderTop:'1px solid '+C.border,padding:'14px 16px'}}>
    <div style={{display:'flex',alignItems:'baseline',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
      <h3 style={{margin:0,fontSize:14,color:C.ink}}>Daily technical analysis</h3>
      {data?.asOf&&<span style={{fontSize:11,color:C.muted}}>As of <time dateTime={data.asOf}>{data.asOf}</time> · Tiingo{data.stale?' · retained data':''}</span>}
    </div>
    {!data?<p style={{fontSize:12,color:C.muted,marginBottom:0}}>Select the 1D chart interval to view completed-session technical indicators.</p>:!data.available?
      <p style={{fontSize:12,color:C.muted,marginBottom:0}}>{data.reason}</p>:<>
      <div style={{fontSize:11,color:C.muted,marginTop:6}}>Last daily close: {dollar(data.close)} · {data.bars.toLocaleString()} available daily bars</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(126px,1fr))',gap:'0 12px',marginTop:8}}>
        {[20,50,200].map(n=><Stat key={n} label={'SMA '+n} value={dollar(data.sma[n]?.value)} detail={data.sma[n]?pct(data.sma[n].distance)+' vs. average':'Insufficient history'}/>)}
        <Stat label="RSI (14)" value={num(data.rsi)} detail={data.rsi==null?'Unavailable':data.rsi>=70?'At or above 70':data.rsi<=30?'At or below 30':'Between 30 and 70'}/>
        <Stat label="MACD (12,26,9)" value={num(data.macd.line,4)} detail={data.macd.signal!=null?'Signal '+num(data.macd.signal,4)+' · hist '+num(data.macd.histogram,4):'Signal unavailable'}/>
        <Stat label="ATR (14)" value={dollar(data.atr)} detail="Wilder true range"/>
        <Stat label="Relative volume" value={data.relativeVolume==null?'—':num(data.relativeVolume)+'×'} detail="Last bar vs. previous 20 bars"/>
        <Stat label="252-bar high" value={dollar(data.highLow?.high)}/>
        <Stat label="252-bar low" value={dollar(data.highLow?.low)}/>
      </div>
      <div style={{marginTop:8,fontSize:11,lineHeight:1.45,color:C.dim}}>Computed from the same split-adjusted, completed-session price history as the chart. Indicator readings are descriptive, not buy/sell recommendations. Missing windows are not estimated.</div>
    </>}
  </section>;
}
