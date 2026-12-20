'use client';

import { useMemo, useState } from 'react';
import { C } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import { sortConstituents } from '../../lib/heatmap/heatmap-constituents.mjs';
import { capShort } from '../../lib/heatmap/sector-summary.mjs';

const PAGE_SIZE = 25;
const pct = v => typeof v === 'number' && Number.isFinite(v) ? (v > 0 ? '+' : '')+v.toFixed(2)+'%' : '—';
const field = {fontSize:12,padding:'7px 10px',borderRadius:6,border:'1px solid '+C.border,background:C.white,color:C.ink};
const th = {padding:'8px 10px',textAlign:'left',color:C.muted,fontSize:11,whiteSpace:'nowrap',borderBottom:'1px solid '+C.border};
const td = {padding:'9px 10px',fontSize:12,borderBottom:'1px solid '+C.border};

export default function HeatmapConstituents({ rows, timeframe, title, open, onToggle, boardName }) {
  const [order,setOrder]=useState('cap');
  const [page,setPage]=useState(0);
  const sorted=useMemo(()=>sortConstituents(rows,order),[rows,order]);
  const last=Math.max(0,Math.ceil(sorted.length/PAGE_SIZE)-1);
  const current=Math.min(page,last);
  const shown=sorted.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE);
  return <section id="heatmap-constituents" aria-labelledby="hm-constituents-title" {...NO_ADS}
    style={{background:C.white,border:'1px solid '+C.border,borderRadius:10,padding:12,margin:'0 0 14px',scrollMarginTop:80,minWidth:0}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
      <h2 id="hm-constituents-title" style={{fontSize:15,margin:0,color:C.ink}}>{title} securities · {sorted.length.toLocaleString()}</h2>
      <button type="button" data-heatmap-list-toggle aria-expanded={open} aria-controls="hm-constituents-list" style={{...field,cursor:'pointer'}} onClick={onToggle}>{open?'Hide list':'View securities'}</button>
    </div>
    {open && <div id="hm-constituents-list">
      <p style={{fontSize:12,color:C.muted,margin:'9px 0'}}>All securities in this selection from {boardName}, including tiles too small to draw. Returns use the same {timeframe} snapshot as the map.</p>
      <label style={{fontSize:12,color:C.muted,display:'flex',gap:8,alignItems:'center',margin:'8px 0'}}>Sort
        <select aria-label="Sort securities" style={field} value={order} onChange={e=>{setOrder(e.target.value);setPage(0);}}>
          <option value="cap">Market cap</option><option value="gainers">Highest return</option><option value="losers">Lowest return</option><option value="ticker">Ticker</option>
        </select>
      </label>
      {!shown.length ? <p style={{fontSize:13,color:C.muted}}>No securities in this selection.</p> : <div style={{overflowX:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse',minWidth:360}}>
          <thead><tr><th scope="col" style={th}>Ticker</th><th scope="col" style={th}>Company</th><th scope="col" style={{...th,textAlign:'right'}}>{timeframe} return</th><th scope="col" style={{...th,textAlign:'right'}}>Market cap</th></tr></thead>
          <tbody>{shown.map(r=><tr key={r.ticker}>
            <td style={td}><a href={'/ticker/'+encodeURIComponent(r.ticker)} style={{fontWeight:700,color:C.green,whiteSpace:'nowrap'}}>{r.ticker}</a></td>
            <td style={{...td,overflowWrap:'anywhere'}}>{r.company || '—'}</td>
            <td style={{...td,textAlign:'right',whiteSpace:'nowrap',color:r.pct==null?C.muted:r.pct>0?C.green:r.pct<0?C.red:C.text}}>{pct(r.pct)}</td>
            <td style={{...td,textAlign:'right',whiteSpace:'nowrap'}}>{capShort(r.marketCap) || '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {sorted.length > PAGE_SIZE && <div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:8}}>
        <button type="button" data-heatmap-list-prev style={field} disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button>
        <span aria-live="polite" style={{fontSize:12,color:C.muted}}>{current*PAGE_SIZE+1}–{current*PAGE_SIZE+shown.length} of {sorted.length}</span>
        <button type="button" data-heatmap-list-next style={field} disabled={current===last} onClick={()=>setPage(current+1)}>Next</button>
      </div>}
    </div>}
  </section>;
}
