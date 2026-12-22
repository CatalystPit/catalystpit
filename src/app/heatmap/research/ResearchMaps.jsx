'use client';
import { useEffect,useMemo,useState } from 'react';
import { C } from '../../../lib/cp-shared';
import HeatmapCanvas from '../../../components/heatmap/HeatmapCanvas';
import { scaleFor } from '../../../lib/heatmap/heatmap-layout.mjs';
import { ResearchFrame,researchButton,researchCard,ResearchBoard } from '../../../components/ResearchBoard';
import { researchMapRows,MAP_RANGES,matches,percent,qty,money } from '../../../lib/research/market-research.mjs';
export default function ResearchMaps({initial}){
  const [mode,setMode]=useState('etf'),[data,setData]=useState({etf:initial}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [field,setField]=useState('changePct'),[factor,setFactor]=useState('size'),[query,setQuery]=useState(''),[limit,setLimit]=useState(150),[weight,setWeight]=useState('equal'),[coverage,setCoverage]=useState(null);
  useEffect(()=>{if(data[mode]!==undefined)return;const ctrl=new AbortController();setBusy(true);setError('');
    fetch('/api/research-universe?'+new URLSearchParams({mode}),{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('Map snapshot unavailable');return r.json()}).then(d=>{if(!ctrl.signal.aborted)setData(old=>({...old,[mode]:d.rows}))}).catch(e=>{if(!ctrl.signal.aborted)setError(e.message)}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false)});
    return ()=>ctrl.abort();
  },[mode,data]);
  const base=data[mode]??null;
  const chosen=useMemo(()=>base?[...base].filter(r=>matches(r,query)).sort((a,b)=>mode==='etf'?(b.volume??-1)-(a.volume??-1)||a.ticker.localeCompare(b.ticker):(b.marketCap??0)-(a.marketCap??0)||a.ticker.localeCompare(b.ticker)).slice(0,limit):null,[base,query,limit,mode]);
  const rows=useMemo(()=>chosen?researchMapRows(chosen,{mode,field,factor}):null,[chosen,mode,field,factor]);
  const [pick,setPick]=useState(null);
  const active=chosen?.find(r=>r.ticker===pick);
  const columns=[{key:'ticker',title:'Ticker',render:r=><a href={'/ticker/'+encodeURIComponent(r.ticker)} style={{color:C.green}}>{r.ticker}</a>},{key:'company',title:'Name'},{key:'sector',title:mode==='factor'?'Factor cohort':'Group'},{key:'pct',title:MAP_RANGES[field]+' return',render:r=>percent(r.pct),align:'right'}];
  const selectMode=m=>{setMode(m);setPick(null);setQuery('');setCoverage(null);setBusy(false);setError('');};
  return <ResearchFrame title="ETF & factor heatmaps" subtitle="Completed-session research maps using the existing screener universe. Compare investment funds or group equities by transparent factor characteristics." links={<a href="/heatmap" style={{...researchButton,textDecoration:'none'}}>Market heatmap →</a>}>
    <section style={researchCard}>
      <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:10}}>
        <div role="group" aria-label="Map type">{[['etf','ETF map'],['factor','Equity factors']].map(([v,t])=><button key={v} style={{...researchButton,background:mode===v?C.green:C.white,color:mode===v?'white':C.ink}} aria-pressed={mode===v} onClick={()=>selectMode(v)}>{t}</button>)}</div>
        <select aria-label="Return period" value={field} onChange={e=>setField(e.target.value)} style={researchButton}>{Object.entries(MAP_RANGES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        {mode==='factor'&&<><select aria-label="Factor group" style={researchButton} value={factor} onChange={e=>setFactor(e.target.value)}><option value="size">Market-cap size</option><option value="momentum">One-month momentum</option><option value="value">Valuation (P/E)</option><option value="sector">Sector</option></select><select aria-label="Tile weight" style={researchButton} value={weight} onChange={e=>setWeight(e.target.value)}><option value="equal">Equal size</option><option value="cap">Market cap</option></select></>}
        <select aria-label="Number of tiles" value={limit} onChange={e=>setLimit(Number(e.target.value))} style={researchButton}>{[50,150,300,500].map(n=><option key={n}>{n}</option>)}</select>
        <input aria-label="Filter map securities" placeholder="Filter ticker or name" value={query} onChange={e=>{setQuery(e.target.value);setPick(null)}} style={{...researchButton,fontSize:16,maxWidth:'100%'}}/>
      </div>
      {error?<p role="alert">{error}</p>:busy||base===null?<p role="status">{busy?'Loading research map…':'Snapshot unavailable'}</p>:<>
        <HeatmapCanvas rows={rows} scale={scaleFor(MAP_RANGES[field])} weightMode={mode==='factor'?weight:'equal'} autoHeight minHeight={300} maxHeight={1500} onCoverage={setCoverage} onPick={setPick} />
        <p style={{fontSize:12,color:C.muted}}>{rows?.length??0} selected · {coverage?coverage.drawn+' visible · ':''}{rows?.filter(r=>r.pct!==null).length??0} measured. Green = gain, red = loss, grey = unavailable. {mode==='etf'?'Equal-size tiles; funds ordered by latest reported trading volume (not AUM).':'Top 500 classified equities by market cap, grouped by selected factor; not factor-index returns.'}</p>
        {active&&<div style={{...researchCard,display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}><strong>{active.ticker}</strong><span>{active.company||''}</span><span>{percent(active[field])}</span><a style={{color:C.green}} href={'/ticker/'+encodeURIComponent(active.ticker)}>Research →</a>{mode==='etf'&&<a style={{color:C.green}} href={'/etfs/'+encodeURIComponent(active.ticker)}>Fund holdings →</a>}</div>}
      </>}
      <p style={{fontSize:12,color:C.muted}}>Private maps are available in your <a href="/portfolio" style={{color:C.green}}>portfolio</a> and <a href="/watchlist" style={{color:C.green}}>watchlist</a>.</p>
    </section>
    <ResearchBoard rows={rows} columns={columns} defaultSort="pct" caption="Map constituents"/>
  </ResearchFrame>;
}
