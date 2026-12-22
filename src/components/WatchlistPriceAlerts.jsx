'use client';
import {useState,useEffect,useRef} from 'react';
import {C} from '../lib/cp-shared';
import {CUSTOM_KEYS} from '../lib/alerts/custom-alert-rules.mjs';
import {watchAlertInput} from '../lib/research/watchlist-layout.mjs';
const control={border:'1px solid '+C.border,background:C.white,color:C.ink,borderRadius:6,padding:'8px 10px',fontSize:13,minHeight:44,maxWidth:'100%',boxSizing:'border-box'};
const allowed=new Set(['price_above','price_below','change_above','change_below','news','halt',...CUSTOM_KEYS]);
const text={fontSize:12,color:C.muted,lineHeight:1.5};
export default function WatchlistPriceAlerts({rows=null,defaultOpen=false}){
  const [opened,setOpened]=useState(defaultOpen);
  return <details open={opened} onToggle={e=>setOpened(e.currentTarget.open)} style={{border:'1px solid '+C.border,borderRadius:6,padding:10}}>
    <summary style={{cursor:'pointer',fontWeight:700,fontSize:13}}>Price & change alerts · technical & filing rules</summary>
    {opened&&<RuleControls rows={rows}/>}
  </details>;
}
function RuleControls({rows}){
  const [data,setData]=useState(null),[ticker,setTicker]=useState(''),[type,setType]=useState('price_above'),[threshold,setThreshold]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[note,setNote]=useState(''),[filter,setFilter]=useState('all');
  const abort=useRef(null);
  const tickers=(rows||[]).map(r=>r.ticker).filter(t=>/^[A-Z]{1,6}$/.test(t));
  const types=(data?.types||[]).filter(t=>allowed.has(t.key));
  const meta=types.find(t=>t.key===type);
  const chosen=rows===null?ticker.trim().toUpperCase():tickers.includes(ticker)?ticker:tickers[0]||'';
  const rule=watchAlertInput(chosen,type,threshold,types);
  async function call(method='GET',body,id){
    setBusy(true);setError('');setNotice('');abort.current?.abort();const controller=new AbortController();abort.current=controller;
    try{
      const r=await fetch('/api/alerts'+(id?'?id='+id:''),{method,cache:'no-store',signal:controller.signal,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
      const j=await r.json();if(!r.ok||!Array.isArray(j.alerts))throw Error(j.error||'Alerts could not be loaded');
      if(controller.signal.aborted)return;
      setData(prev=>({alerts:j.alerts,types:Array.isArray(j.types)?j.types:prev?.types||[]}));
      if(method==='POST'){setThreshold('');setNote('');setNotice('Alert created.');}
      else if(method==='PATCH')setNotice('Alert updated.');
      else if(method==='DELETE')setNotice('Alert removed.');
    }catch(e){if(!controller.signal.aborted)setError(e.message);}
    finally{if(!controller.signal.aborted)setBusy(false);}
  }
  useEffect(()=>{call();return()=>abort.current?.abort();},[]);
  const labelFor=a=>data?.types.find(t=>t.key===a.type)?.label||a.type;
  return <div style={{marginTop:10,minWidth:0}}>
    <p style={text}>Create account-level price/change, completed-session technical and filing alerts. Rules use the existing evaluator and in-app bell. Price data can be delayed or end-of-day; daily volume is not live consolidated volume. Filing alerts use public disclosure time, not transaction dates. A triggered rule must be re-armed.</p>
    {error&&<p role="alert" style={{...text,color:C.red}}>{error} <button style={control} disabled={busy} onClick={()=>call()}>Retry</button></p>}
    {notice&&<p role="status" style={text}>{notice}</p>}
    {data&&<><form onSubmit={e=>{e.preventDefault();if(rule&&!busy)call('POST',{...rule,note:note.trim()||null});}} style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
      {rows===null?<input aria-label="Alert ticker" placeholder="Ticker" maxLength={6} style={control} value={ticker} onChange={e=>setTicker(e.target.value.toUpperCase())} disabled={busy}/>:<select aria-label="Alert ticker" style={control} value={chosen} onChange={e=>setTicker(e.target.value)} disabled={!tickers.length||busy}>{tickers.map(t=><option key={t}>{t}</option>)}</select>}
      <select aria-label="Alert condition" style={control} value={type} onChange={e=>{setType(e.target.value);setThreshold('');}} disabled={busy}>{types.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select>
      {meta?.needsThreshold&&<input aria-label="Alert threshold" type="number" step="any" inputMode="decimal" placeholder={type.startsWith('price_')?'Price ($)':type.startsWith('rsi_')?'RSI (0–100)':type==='eod_volume_above'?'Shares':'Change (%)'} style={control} value={threshold} onChange={e=>setThreshold(e.target.value)} disabled={busy}/>}
      <input aria-label="Alert note" placeholder="Optional note" maxLength={140} value={note} onChange={e=>setNote(e.target.value)} style={control} disabled={busy}/>
      <button type="submit" style={{...control,background:C.green,color:'white'}} disabled={busy||!rule}>Create alert</button>
    </form>{rows!==null&&!tickers.length&&<p style={text}>Add a supported ticker (one to six letters) to create an alert.</p>}{meta?.basis&&<p style={text}>{meta.basis}</p>}
    <h3 style={{fontSize:13,margin:'14px 0 5px'}}>Account alert rules</h3>
    <p style={text}>Manage existing rules even if a symbol moves to another list.</p>
    {data.alerts.filter(a=>allowed.has(a.type)).length===0&&<p style={text}>No rules yet.</p>}
    <select aria-label="Filter alert rules" value={filter} onChange={e=>setFilter(e.target.value)} style={control}><option value="all">All rules</option><option value="active">Armed</option><option value="inactive">Inactive</option></select>
    {data.alerts.filter(a=>allowed.has(a.type)&&(filter==='all'||a.active===(filter==='active'))).map(a=><div key={a.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',borderBottom:'1px solid '+C.border,padding:'6px 0',fontSize:12}}>
      <span><strong>{a.symbol}</strong> · {labelFor(a)} {a.threshold==null?'':a.threshold} · {a.active?'Armed':'Inactive'}{a.lastTriggeredAt?' · Last triggered '+String(a.lastTriggeredAt).slice(0,10):''}{a.note?' · '+a.note:''}</span>
      <div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" style={control} disabled={busy} onClick={()=>call('PATCH',{id:a.id,active:!a.active})}>{a.active?'Pause':'Re-arm'}</button><button type="button" style={control} disabled={busy} onClick={()=>{if(window.confirm('Remove this alert rule?'))call('DELETE',null,a.id);}}>Remove</button></div>
    </div>)}</>}
    {!data&&busy&&<p role="status" style={text}>Loading rules…</p>}
  </div>;
}

