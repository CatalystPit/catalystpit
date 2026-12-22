'use client';
import {useMemo,useState} from 'react';
import {C} from '../lib/cp-shared';
import {privateMapRows,percent} from '../lib/research/market-research.mjs';
import HeatmapCanvas from './heatmap/HeatmapCanvas';
import {researchButton,researchCard} from './ResearchBoard';
// No additional requests, persisted account data or shared caches. Only entitled rows handed down
// from the currently selected private list are used by the existing market treemap renderer.
export default function WorkspaceHeatmap({rows,mode}){
  const [open,setOpen]=useState(false),[selected,setSelected]=useState(null);
  const tiles=useMemo(()=>privateMapRows(rows,mode),[rows,mode]);
  const active=rows.find(r=>r.ticker===selected);
  return <section style={researchCard} aria-label={mode+' heatmap'}>
    <button type="button" style={researchButton} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{(open?'Hide':'Show')+' '+mode+' heatmap'}</button>
    {open&&<><p style={{fontSize:12,color:C.muted}}>Color shows each security's displayed price change; freshness and change basis may differ per row. {mode==='portfolio'?'Area is current priced holding value; unpriced holdings are excluded.':'Equal-size securities in the selected list.'} Gray = unavailable.</p>
    <HeatmapCanvas rows={tiles} weightMode={mode==='portfolio'?'cap':'equal'} autoHeight minHeight={300} maxHeight={900} onPick={setSelected}/>
    <p style={{fontSize:12,color:C.muted}}>{tiles.length} of {rows.length} securities mapped · {tiles.filter(r=>r.pct!==null).length} with measured changes.</p>
    {active&&<div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',fontSize:13}}><strong>{active.ticker}</strong><span>{active.company||''}</span><span>{percent(active.changePct)}</span><span>{active.freshness||'Freshness unavailable'} · {active.changeBasis||'Change basis unavailable'}</span><a style={{color:C.green}} href={'/ticker/'+encodeURIComponent(active.ticker)}>Research →</a></div>}</>}
  </section>;
}
