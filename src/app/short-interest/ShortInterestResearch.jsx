'use client';
import {useState,useRef,useEffect} from 'react';
import { C } from '../../lib/cp-shared';
import { ResearchFrame,researchButton,researchCard } from '../../components/ResearchBoard';
import {qty,percent,valueText} from '../../lib/research/market-research.mjs';
const columns=[
  {key:'ticker',title:'Ticker',render:r=><a style={{color:C.green,fontWeight:700}} href={'/ticker/'+encodeURIComponent(r.ticker)}>{r.ticker}</a>},
  {key:'issueName',title:'FINRA issue name'},{key:'assetType',title:'Type'},
  ...[['shortShares','Short shares',qty],['previousShares','Previous shares',qty],['changePercent','Period change',percent],['daysToCover','Days to cover',valueText],['avgVolume','Average daily volume',qty]].map(([key,title,fmt])=>({key,title,align:'right',render:r=>fmt(r[key])})),
  {key:'marketCenter',title:'Market code'}
];
const initFilters={kind:'all',q:'',sort:'shortShares',dir:'desc',page:0};
export default function ShortInterestResearch({initial}){
  const [data,setData]=useState(initial),[filters,setFilters]=useState(initFilters),[applied,setApplied]=useState(initFilters),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const ref=useRef(null);useEffect(()=>()=>ref.current?.abort(),[]);
  async function load(next){ref.current?.abort();const ctrl=new AbortController();ref.current=ctrl;setBusy(true);setError('');
    try{const r=await fetch('/api/short-interest/market?'+new URLSearchParams(next),{signal:ctrl.signal}),d=await r.json();if(!r.ok)throw Error(d.error||'Report unavailable');
      if(!ctrl.signal.aborted){setData(d);setApplied(next);setFilters(next);}
    }catch(e){if(!ctrl.signal.aborted)setError(e.message);}finally{if(!ctrl.signal.aborted)setBusy(false);}
  }
  const rows=data?.rows??[],total=data?.total??0,pages=Math.max(1,Math.ceil(total/50));
  return <ResearchFrame title="Short interest" subtitle="Market-wide reported short positions from the latest stored consolidated FINRA settlement report.">
    <section style={researchCard}><div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}><strong>Settlement: {data?.settlementDate||'Unavailable'}</strong>
      <a href="https://www.finra.org/finra-data/browse-catalog/equity-short-interest" target="_blank" rel="noreferrer" style={{color:C.green}}>FINRA source ↗</a>
    </div><p style={{fontSize:13,color:C.muted,marginBottom:0}}>Twice-monthly settlement data, not daily short volume or real-time positioning. Free-float percentages are unavailable without an approved denominator. Days to cover and reported changes are FINRA values; the latest stored report can be partial during ingestion.</p></section>
    <section style={researchCard} aria-label="Short-interest rankings">
      <form onSubmit={e=>{e.preventDefault();load({...filters,page:0})}} style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:12}}>
        <input aria-label="Filter by symbol or name" placeholder="Filter symbol or name" maxLength={80} value={filters.q} onChange={e=>setFilters(f=>({...f,q:e.target.value}))} style={{...researchButton,fontSize:16,maxWidth:'100%'}}/>
        <select aria-label="Security type" style={researchButton} value={filters.kind} onChange={e=>setFilters(f=>({...f,kind:e.target.value}))}><option value="all">All reported securities</option><option value="stock">Stocks</option><option value="etf">ETFs</option><option value="unknown">Unclassified</option></select>
        <select aria-label="Sort short interest" style={researchButton} value={filters.sort} onChange={e=>setFilters(f=>({...f,sort:e.target.value}))}>{columns.map(c=><option key={c.key} value={c.key}>{c.title}</option>)}</select>
        <select aria-label="Sort direction" style={researchButton} value={filters.dir} onChange={e=>setFilters(f=>({...f,dir:e.target.value}))}><option value="desc">Descending</option><option value="asc">Ascending</option></select>
        <button style={researchButton} disabled={busy}>{busy?'Loading…':'Apply filters'}</button>
      </form>
      {error&&<p role="alert" style={{color:C.red}}>{error} · Previously loaded results retained.</p>}
      <p style={{fontSize:13,color:C.muted}}>{data?total.toLocaleString()+' matching records · Page '+(applied.page+1)+' of '+pages:'Report unavailable'}</p>
      {rows.length>0?<div role="region" aria-label="FINRA rankings; scroll for all columns" tabIndex={0} style={{overflowX:'auto'}}><table style={{borderCollapse:'collapse',width:'100%',fontSize:13,whiteSpace:'nowrap'}}>
        <thead><tr>{columns.map(c=><th key={c.key} scope="col" style={{padding:9,textAlign:c.align||'left',borderBottom:'1px solid '+C.border}}><button style={{...researchButton,minHeight:30,border:0,padding:0,fontWeight:700}} disabled={busy} onClick={()=>load({...applied,sort:c.key,dir:applied.sort===c.key&&applied.dir==='desc'?'asc':'desc',page:0})}>{c.title}{applied.sort===c.key?(applied.dir==='desc'?' ↓':' ↑'):''}</button></th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.ticker}>{columns.map(c=><td key={c.key} style={{padding:9,textAlign:c.align||'left',borderBottom:'1px solid '+C.border}}>{c.render?c.render(r):r[c.key]??'—'}</td>)}</tr>)}</tbody>
      </table></div>:<p>{busy?'Loading report…':'No records to display.'}</p>}
      {pages>1&&<div style={{display:'flex',justifyContent:'center',alignItems:'center',gap:12,marginTop:12}}><button style={researchButton} disabled={busy||applied.page===0} onClick={()=>load({...applied,page:applied.page-1})}>Previous</button><span>{applied.page+1} / {pages}</span><button style={researchButton} disabled={busy||applied.page+1>=pages} onClick={()=>load({...applied,page:applied.page+1})}>Next</button></div>}
    </section>
  </ResearchFrame>;
}
