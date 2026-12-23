'use client';
import {useState,useRef,useEffect} from 'react';
import {C} from '../lib/cp-shared';
import {portfolioInsights,pct,signedMoney} from '../lib/portfolio/portfolio-math.mjs';
const card={background:C.white,border:'1px solid '+C.border,borderRadius:8,padding:14,minWidth:0};
const control={border:'1px solid '+C.border,borderRadius:6,padding:'8px 12px',background:C.white,color:C.ink,minHeight:44,fontSize:13};
const muted={fontSize:12,color:C.muted,lineHeight:1.5};
const tone=v=>v>0?C.green:v<0?C.red:C.ink;
const share=v=>v==null?'—':v.toFixed(1)+'%';
function Contributors({title,rows}){
  return <div><h3 style={{fontSize:13,margin:'0 0 8px'}}>{title}</h3>{!rows.length?<p style={muted}>None among priced positions.</p>:rows.map(r=><div key={r.ticker} style={{display:'flex',justifyContent:'space-between',gap:8,padding:'6px 0',borderBottom:'1px solid '+C.border,fontSize:12}}><a href={'/ticker/'+encodeURIComponent(r.ticker)} style={{color:C.ink,fontWeight:700}}>{r.ticker}</a><span style={{color:tone(r.unrealizedPL),fontWeight:600}}>{signedMoney(r.unrealizedPL)}</span></div>)}</div>;
}
function PerformanceChart({data}){
  const pts=data.points,W=680,H=210,left=62,right=18,top=18,bottom=30;
  const values=pts.flatMap(p=>[p.portfolio,p.benchmark,0]);
  const high=Math.max(1,...values),low=Math.min(-1,...values),base=Date.parse(data.from),span=Date.parse(data.to)-base;
  const x=t=>left+(Date.parse(t)-base)/span*(W-left-right);
  const y=v=>top+(high-v)/(high-low)*(H-top-bottom);
  const path=k=>pts.map((p,i)=>(i?'L':'M')+x(p.time).toFixed(1)+' '+y(p[k]).toFixed(1)).join(' ');
  return <div style={{minWidth:0}}>
    <div style={{display:'flex',flexWrap:'wrap',gap:16,fontSize:13,margin:'8px 0'}}><strong style={{color:C.green}}>Current holdings {pct(data.portfolioChange)}</strong><strong style={{color:'#9A6A26'}}>{data.benchmark||'SPY'} {pct(data.benchmarkChange)}</strong></div>
    <svg viewBox={'0 0 '+W+' '+H} width="100%" role="img" aria-label={'Hypothetical price return '+pct(data.portfolioChange)+'; '+(data.benchmark||'SPY')+' '+pct(data.benchmarkChange)+' from '+data.from+' to '+data.to} style={{display:'block',maxHeight:300}}>
      {[high,0,low].map(v=><g key={v}><line x1={left} x2={W-right} y1={y(v)} y2={y(v)} stroke={C.border} strokeDasharray={v===0?'4 4':undefined}/><text x={left-7} y={y(v)+4} fill={C.muted} fontSize={12} textAnchor="end">{v.toFixed(1)}%</text></g>)}
      <path d={path('portfolio')} stroke={C.green} fill="none" strokeWidth={2.5}/><path d={path('benchmark')} stroke="#9A6A26" fill="none" strokeWidth={2.5}/>
      <text x={left} y={H-5} fontSize={12} fill={C.muted}>{data.from}</text><text x={W-right} y={H-5} textAnchor="end" fontSize={12} fill={C.muted}>{data.to}</text>
    </svg>
    <div style={{display:'flex',gap:16,flexWrap:'wrap',fontSize:12}}><strong>Max observed drawdown: {pct(data.risk?.portfolioDrawdown)}</strong><strong>{data.benchmark||'SPY'} drawdown: {pct(data.risk?.benchmarkDrawdown)}</strong><strong>Relative return: {data.risk?.relativeReturn==null?'—':data.risk.relativeReturn.toFixed(2)+' pp'}</strong></div>
    <p style={muted}>{data.sessions} common completed sessions · {data.from} to {data.to}. {data.to!==data.completedThrough?'Archive does not reach the latest completed session. ':''}Requested from {data.requestedFrom}; shorter coverage is possible.</p>
  </div>;
}
export default function PortfolioAnalytics({rows,portfolioId}){
  const info=portfolioInsights(rows),[range,setRange]=useState('3M'),[benchmark,setBenchmark]=useState('SPY'),[result,setResult]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const request=useRef(null);useEffect(()=>()=>request.current?.abort(),[]);
  async function load(){
    request.current?.abort();const controller=new AbortController();request.current=controller;setResult(null);setLoading(true);setError('');
    try{const r=await fetch('/api/portfolio/history?id='+portfolioId+'&range='+range+'&benchmark='+benchmark,{cache:'no-store',signal:controller.signal});const j=await r.json();if(!r.ok)throw Error(j.error||'History unavailable');if(!controller.signal.aborted)setResult(j);}
    catch(e){if(!controller.signal.aborted)setError(e.message||'History unavailable');}
    finally{if(!controller.signal.aborted)setLoading(false);}
  }
  return <section style={{display:'grid',gap:12,minWidth:0}} aria-label="Portfolio analytics">
    <div style={card}><h2 style={{fontSize:17,margin:'0 0 10px'}}>Concentration & unrealised gains</h2>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(128px,1fr))',gap:10}}>
        {[['Largest holding',info.largest?info.largest.ticker+' · '+share(info.largest.weightPct):'—'],['Top five weight',share(info.topFive)],['Profitable / losing',info.winners+' / '+info.losers],['Break-even',String(info.flat)]].map(([l,v])=><div key={l} style={{padding:10,background:C.surface,borderRadius:5}}><div style={muted}>{l}</div><strong style={{fontSize:16,color:C.ink}}>{v}</strong></div>)}
      </div>
      <p style={muted}>{info.priced} of {rows.length} holdings priced. {info.missing?'Partial; weights and gain/loss counts cover priced holdings only.':'Weights reflect current market value.'}</p>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(220px,100%),1fr))',gap:16}}><Contributors title="Top dollar gainers" rows={info.gainers}/><Contributors title="Top dollar losses" rows={info.decliners}/></div>
    </div>
    <div style={card}><h2 style={{fontSize:17,margin:'0 0 8px'}}>{'Hypothetical price performance vs. '+benchmark}</h2>
      <p style={muted}>Replays your current share quantities through cached split-adjusted daily closing prices. Not your actual portfolio return: excludes purchases, sales, cash flows, taxes and dividends. No holdings are omitted.</p>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <select aria-label="Portfolio history range" value={range} disabled={loading} style={control} onChange={e=>{setRange(e.target.value);setResult(null);setError('');}}>{['1M','3M','6M','1Y'].map(r=><option key={r}>{r}</option>)}</select>
        <select aria-label="Benchmark" value={benchmark} style={control} disabled={loading} onChange={e=>{setBenchmark(e.target.value);setResult(null);setError('');}}>{['SPY','QQQ','DIA'].map(t=><option key={t}>{t}</option>)}</select>
        <button disabled={loading||!rows.length||rows.length>50} style={{...control,background:C.green,color:'white'}} onClick={load}>{loading?'Loading…':'Analyze history'}</button>
      </div>
      {rows.length>50&&<p style={muted}>Historical analysis is limited to 50 positions; current analytics still include all positions.</p>}
      {error&&<p role="alert" style={{...muted,color:C.red}}>{error}</p>}
      {result&&(result.available?<PerformanceChart data={result}/>:<p role="status" style={muted}>{result.reason}{result.missing?.length?' · '+result.missing.join(', '):''}</p>)}
    </div>
  </section>;
}

