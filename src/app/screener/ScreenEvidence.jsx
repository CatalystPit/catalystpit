'use client';

import { useEffect, useRef } from 'react';
import { C } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import DateText from '../../lib/date-text.mjs';
import { rowEvidence } from '../../lib/screener-evidence.mjs';

export function EvidenceButton({ ticker, onClick }) {
  return <button type="button" aria-label={`Why ${ticker} matches`} onClick={e => { e.stopPropagation(); onClick(ticker); }}
    style={{ background: C.white, border: '1px solid '+C.border, borderRadius: 5, color: C.green, padding: '5px 8px', minHeight: 28, cursor: 'pointer', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}>
    Why here?
  </button>;
}

// Native dialog supplies keyboard focus containment, Escape and top-layer rendering on mobile.
// No ads inside the panel; the result list stays mounted behind it.
export default function ScreenEvidence({ row, criteria, remaining, previous, next, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      if (el.open) el.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  const evidence = rowEvidence(row, criteria);
  const button = { background: C.white, color: C.text, border: '1px solid '+C.border, borderRadius: 6, padding: '8px 12px', minHeight: 36, cursor: 'pointer' };
  return <dialog ref={dialog} aria-labelledby="screen-evidence-title" {...NO_ADS}
    onCancel={e => { e.preventDefault(); onClose(); }}
    className="cp-evidence-dialog"
    style={{ boxSizing: 'border-box', width: 'min(540px, calc(100% - 24px))', maxHeight: '85dvh', padding: 20, border: '1px solid '+C.border, borderRadius: 12, color: C.text, background: C.white, overflowY: 'auto' }}>
    <style>{'.cp-evidence-dialog::backdrop { background: rgba(0,0,0,.5); }'}</style>
    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12 }}>
      <div style={{ minWidth:0, overflowWrap:'anywhere' }}>
        <h2 id="screen-evidence-title" style={{ margin:'0 0 4px', fontSize:20, color:C.ink }}>Why {row.ticker} is here</h2>
        <div style={{ fontSize:13, color:C.muted }}>{row.company || row.ticker}</div>
      </div>
      <button type="button" autoFocus onClick={onClose} style={button}>Close</button>
    </div>
    <p style={{ fontSize:12, color:C.muted, lineHeight:1.5 }}>
      Values used by the screen, not the live quote overlay. Screener row updated: <DateText value={row.updatedAt} format={v => new Date(v).toLocaleString('en-US', { timeZone:'UTC', year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })+' UTC'} empty="Unavailable" />. Individual filing dates are available in the linked research where reported, not in this aggregate.
    </p>
    <div style={{ display:'grid', gap:10 }} aria-live="polite">
      {evidence.map(e => <section key={e.key} style={{ border:'1px solid '+C.border, borderRadius:8, padding:12, overflowWrap:'anywhere' }}>
        <div style={{ display:'flex', flexWrap:'wrap', justifyContent:'space-between', gap:6, fontSize:13 }}>
          <strong>{e.label}</strong>
          <strong style={{color: e.status === 'match' ? C.green : e.status === 'mismatch' ? C.red : C.muted}}>{e.status === 'match' ? 'Matches' : e.status === 'mismatch' ? 'Value differs' : 'Unavailable'}</strong>
        </div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:'6px 20px', marginTop:8, fontSize:13 }}>
          <span><span style={{color:C.muted}}>Value: </span><strong>{e.actual}</strong></span>
          <span><span style={{color:C.muted}}>Required: </span>{e.required}</span>
        </div>
        {e.source && <div style={{ marginTop:8, fontSize:11, color:C.muted }}>{e.source}{e.href && <> · <a href={e.href} style={{color:C.green}}>View research</a></>}</div>}
        {(e.key === 'insiderBuy90d' || e.key === 'insiderBuyers90d') && e.actual === 'No' && <small>Absence of a recorded purchase is not proof that none occurred.</small>}
      </section>)}
    </div>
    {remaining > 0 && <p style={{fontSize:12,color:C.muted}}>{remaining} other requested {remaining === 1 ? 'filter is' : 'filters are'} not explained here. Review the active filters and any ignored-filter notice above the results.</p>}
    <div style={{ display:'flex', alignItems:'center', flexWrap:'wrap', gap:8, marginTop:16 }}>
      <button type="button" style={button} disabled={!previous} onClick={previous}>Previous result</button>
      <button type="button" style={button} disabled={!next} onClick={next}>Next result</button>
      <a href={'/ticker/'+encodeURIComponent(row.ticker)} style={{ color:C.green, fontWeight:600, fontSize:13 }}>Open stock page →</a>
    </div>
  </dialog>;
}
