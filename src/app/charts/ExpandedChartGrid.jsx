'use client';
import {useEffect,useState} from 'react';
import {C} from '../../lib/cp-shared';
import {isValidSymbol} from '../../lib/chart/chart-source.mjs';
import {priceLine} from '../../lib/screener-charts.mjs';
import {researchButton} from '../../components/ResearchBoard';
function Tile({panel,index,selected,onSelect,onChange,series}){
  const [draft,setDraft]=useState(panel.symbol);
  return <section style={{border:'1px solid '+(selected?C.green:C.border),background:C.white,borderRadius:8,padding:8,minWidth:0}}>
    <form onSubmit={e=>{e.preventDefault();if(isValidSymbol(draft))onChange(index,{symbol:draft.trim().toUpperCase()});}} style={{display:'flex',gap:4,flexWrap:'wrap'}}>
      <input aria-label={'Panel '+(index+1)+' ticker'} value={draft} maxLength={10} onChange={e=>setDraft(e.target.value.toUpperCase())} style={{...researchButton,width:84,flex:'1 1 75px',minWidth:0,padding:4}}/><button style={{...researchButton,padding:4}} disabled={!isValidSymbol(draft)}>Set</button>
    </form>
    <button type="button" onClick={()=>onSelect(index)} aria-pressed={selected} style={{...researchButton,width:'100%',padding:6,marginTop:4}}>{panel.symbol} · {selected?'Active':'Open'}</button>
    {series?<><svg viewBox="0 0 280 90" width="100%" role="img" aria-label={panel.symbol+' daily price history'}><polyline fill="none" stroke={series.change>=0?C.green:C.red} strokeWidth="2.5" points={series.path}/></svg><div style={{fontSize:11,color:C.muted}}>{series.from.date} → {series.to.date} · {series.change.toFixed(2)}%</div></>:<div style={{height:68,fontSize:12,color:C.muted,paddingTop:16}}>Archived history unavailable</div>}
  </section>;
}
export default function ExpandedChartGrid({panels,focused,onSelect,onChange}){
  const [series,setSeries]=useState(null),[error,setError]=useState('');
  const key=panels.map(p=>p.symbol).join(',');
  useEffect(()=>{const ctrl=new AbortController();setSeries(null);setError('');
    fetch('/api/screener/charts?'+new URLSearchParams({symbols:key}),{signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error('Daily previews unavailable');return r.json()}).then(d=>{if(!ctrl.signal.aborted)setSeries(d.series||{})}).catch(e=>{if(!ctrl.signal.aborted)setError(e.message)});
    return ()=>ctrl.abort();
  },[key]);
  return <section aria-label="Expanded daily chart grid"><p style={{fontSize:12,color:C.muted}}>Up to 60 archived daily closes per preview. Select a tile to open its full chart below; only that chart can request intraday data.</p>{!series&&!error&&<p role="status">Loading daily previews…</p>}{error&&<p role="alert">{error}</p>}
    <div className="cp-workspace-expanded">{panels.map((p,i)=><Tile key={i+':'+p.symbol} panel={p} index={i} selected={i===focused} onSelect={onSelect} onChange={onChange} series={priceLine(series?.[p.symbol]??[])}/>)}</div>
  </section>;
}
