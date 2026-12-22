'use client';
import {useState,useRef,useEffect} from 'react';
import {C} from '../../lib/cp-shared';
import {researchCard,researchButton} from '../../components/ResearchBoard';
import {workspaceLink} from '../../lib/research/chart-workspace.mjs';
export default function ChartDiscovery({symbol,onPick}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState('all');
  const ref=useRef(null);
  useEffect(()=>()=>ref.current?.abort(),[]);
  async function run(){ref.current?.abort();const ctrl=new AbortController();ref.current=ctrl;setBusy(true);setError('');setData(null);
    try{const r=await fetch('/api/charts/discover?'+new URLSearchParams({ticker:symbol}),{signal:ctrl.signal}),d=await r.json();if(!r.ok)throw Error(d.error||'Discovery unavailable');if(!ctrl.signal.aborted)setData(d);}
    catch(e){if(!ctrl.signal.aborted)setError(e.message);}finally{if(!ctrl.signal.aborted)setBusy(false);}
  }
  const tags=[...new Set((data?.patterns??[]).flatMap(r=>[r.pattern,r.candle]).filter(Boolean))].sort();
  const visible=(data?.patterns??[]).filter(r=>filter==='all'||r.pattern===filter||r.candle===filter);
  const link=t=><button type="button" onClick={()=>onPick(t)} style={{...researchButton,color:C.green,minHeight:34}}>{t}</button>;
  const table=(rows,similar=false)=><div role="region" aria-label={similar?'Similar charts':'Detected patterns'} tabIndex={0} style={{overflowX:'auto'}}><table style={{width:'100%',fontSize:13,borderCollapse:'collapse',whiteSpace:'nowrap'}}><thead><tr>{['Ticker',...(similar?['Return correlation']:[]),'Candlestick','Chart pattern'].map(h=><th key={h} style={{textAlign:'left',padding:8,borderBottom:'1px solid '+C.border}}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.ticker}>{[link(r.ticker),...(similar?[r.score.toFixed(3)]:[]),r.candle||'—',r.pattern||'—'].map((v,i)=><td key={i} style={{padding:8,borderBottom:'1px solid '+C.border}}>{v}</td>)}</tr>)}</tbody></table></div>;
  return <section style={{...researchCard,marginTop:12}} aria-label="Pattern and similar-chart discovery"><h2 style={{margin:'0 0 8px',fontSize:18}}>Pattern & similar-chart discovery</h2><button style={researchButton} onClick={run} disabled={busy}>{busy?'Scanning archived candles…':'Scan for '+symbol}</button>
    <p style={{fontSize:12,color:C.muted}}>Completed-session candles only; heuristic patterns are not predictions. Similarity measures correlation of overlapping daily returns (at least 20 pairs).</p>
    {error&&<p role="alert" style={{color:C.red}}>{error}</p>}
    {data&&<><p style={{fontSize:13}}>{data.through} · {data.scope} · {data.eligible} candidates with validated recent history.</p><p><strong>{symbol}</strong> · {data.description?(data.description.candle||'No candle pattern')+' · '+(data.description.pattern||'No chart pattern'):'Insufficient current validated history'}</p>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,400px),1fr))',gap:14}}>
      <div><h3>Similar charts</h3>{data.similar.length?<>{table(data.similar,true)}<a style={{color:C.green}} href={workspaceLink([symbol,...data.similar.slice(0,11).map(r=>r.ticker)])}>Open matches in chart grid →</a></>:<p>No verified matches.</p>}</div>
      <div><h3>Detected patterns</h3><select aria-label="Filter chart pattern" style={researchButton} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All detected patterns</option>{tags.map(t=><option key={t}>{t}</option>)}</select>{visible.length?table(visible.slice(0,50)): <p>No detected patterns.</p>}<p style={{fontSize:12,color:C.muted}}>Showing {Math.min(50,visible.length)} of {visible.length} matches.</p></div></div>
    </>}
  </section>;
}
