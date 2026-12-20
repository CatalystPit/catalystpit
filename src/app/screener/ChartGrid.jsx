'use client';
import { useEffect, useState } from 'react';
import { C } from '../../lib/cp-shared';
import { EvidenceButton } from './ScreenEvidence';
import { GRID_SIZE, priceLine } from '../../lib/screener-charts.mjs';

export default function ChartGrid({rows, offset, rank, rankLabel, formatRank, onExplain}) {
  const [start, setStart] = useState(0);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const slice = rows.slice(start, start + GRID_SIZE);
  const symbols = slice.map(r => r.ticker).join(',');
  const current = result?.symbols === symbols ? result : null;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/api/screener/charts?symbols=' + encodeURIComponent(symbols), { signal })
      .then(r => { if (!r.ok) throw Error(); return r.json(); })
      .then(data => { if (!signal.aborted) setResult({symbols, ...data}); })
      .catch(() => { if (!signal.aborted) setResult({symbols, error:true}); });
    return () => controller.abort();
  }, [symbols, attempt]);
  const button = {background:C.white, color:C.text, border:'1px solid '+C.border, padding:'6px 12px', borderRadius:6, cursor:'pointer'};
  return <section aria-label="Closing price charts" style={{padding:12}}>
    <div style={{display:'flex', flexWrap:'wrap', gap:10, alignItems:'center', marginBottom:14, fontSize:13}}>
      <strong aria-live="polite">Results {offset+start+1}–{offset+start+slice.length}</strong>
      <span style={{color:C.muted}}>Up to 60 daily closes · Change over displayed dates · Independent scales</span>
      <button style={button} disabled={!start} onClick={()=>setStart(start-GRID_SIZE)}>Previous charts</button>
      <button style={button} disabled={start+GRID_SIZE>=rows.length} onClick={()=>setStart(start+GRID_SIZE)}>Next charts</button>
    </div>
    {current?.error && <p role="alert">Charts unavailable. <button style={button} onClick={()=>{setResult(null);setAttempt(a=>a+1);}}>Retry</button></p>}
    <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap:12}}>
      {slice.map((r,i) => {
        const line = priceLine(current?.series?.[r.ticker] || []);
        const color = !line || line.change === 0 ? C.muted : line.change > 0 ? C.green : C.red;
        const href = '/ticker/' + encodeURIComponent(r.ticker);
        return <article key={r.ticker} style={{minWidth:0,background:C.white, border:'1px solid '+C.border,borderRadius:8,padding:14}}>
          <a href={href} style={{display:'block',textDecoration:'none',color:C.ink}}>
            <div style={{display:'flex',justifyContent:'space-between'}}>
              <strong>{offset+start+i+1}. {r.ticker}</strong>
              {line && <span style={{color}}>{line.change>0?'+':''}{line.change.toFixed(2)}%</span>}
            </div>
            <div style={{color:C.muted,fontSize:12,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.company || r.ticker}</div>
            {line ? <>
              <svg role="img" aria-label={r.ticker+' closing prices, '+line.count+' observations'} viewBox="0 0 280 90" style={{width:'100%',height:100}}>
                <polyline points={line.path} stroke={color} strokeWidth="2" fill="none" strokeLinejoin="round" />
              </svg>
              <div style={{display:'flex',justifyContent:'space-between',fontSize:11}}>
                <span>{line.from.date} · ${line.from.close.toFixed(2)}</span>
                <span>{line.to.date} · ${line.to.close.toFixed(2)}</span>
              </div>
              {line.to.date < current.through && <small>Latest session missing</small>}
            </> : <p style={{minHeight:84}}>{!current?'Loading chart…':current.error?'Chart unavailable':'Insufficient closing history'}</p>}
          </a>
          <div style={{borderTop:'1px solid '+C.border,marginTop:10,paddingTop:9,display:'flex',justifyContent:'space-between',flexWrap:'wrap',alignItems:'center',gap:8,fontSize:12}}>
            <span>{rankLabel} · {formatRank(r[rank])}</span>
            {onExplain && <EvidenceButton ticker={r.ticker} onClick={onExplain} />}
            <a href={href+'/insiders'} style={{color:C.green}}>Insider activity →</a>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
