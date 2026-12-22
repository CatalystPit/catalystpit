'use client';
import WorkspaceHeatmap from './WorkspaceHeatmap';
import {useState,useEffect,useRef} from 'react';
import {useAuth} from '@clerk/nextjs';
import {C,TickerLogo} from '../lib/cp-shared';
import WatchlistChanges from './WatchlistChanges';
import AlertToggle from './AlertToggle';
import WatchlistPriceAlerts from './WatchlistPriceAlerts';
import AlertSubsOrphans from './AlertSubsOrphans';
import LocalResearchNotes from './LocalResearchNotes';
import {moveWatchlistTicker} from '../lib/research/research-workspace.mjs';
import {isIngestableSymbol} from '../lib/ticker-symbol.mjs';
import {WATCH_COLUMNS,DEFAULT_WATCH_PREFS,watchPrefs,watchPrefKey,watchRows} from '../lib/research/watchlist-layout.mjs';
import {earningsTiming} from '../lib/research/earnings-research.mjs';
const fmt=(n)=>typeof n==='number'&&Number.isFinite(n)?n.toFixed(2):'—';
const day=(s)=>s&&typeof s==='string'?s.slice(0,10):'—';
const control={border:'1px solid '+C.border,background:C.white,color:C.ink,borderRadius:6,padding:'8px 10px',fontSize:13};
const label={fontSize:10,color:C.muted};
async function json(url,options) {
  const r=await fetch(url,{cache:'no-store',...options}),j=await r.json();
  if(!r.ok)throw Error(j.error||'Request failed');return j;
}
export default function WatchlistSection(){
  const {userId}=useAuth();
  return <WatchlistAccount key={userId||"unresolved"} userId={userId}/>;
}
function WatchlistAccount({userId}){
  const [lists,setLists]=useState(null),[selected,setSelected]=useState(null),[rows,setRows]=useState(null);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [name,setName]=useState(''),[ticker,setTicker]=useState(''),[query,setQuery]=useState('');
  const prefKey=watchPrefKey(userId,selected);
  const [stored,setStored]=useState({key:null,prefs:DEFAULT_WATCH_PREFS});
  const prefs=stored.key===prefKey?stored.prefs:DEFAULT_WATCH_PREFS;
  const {sort,direction,columns}=prefs;
  useEffect(()=>{let saved=null;try{if(prefKey)saved=JSON.parse(localStorage.getItem(prefKey));}catch{}setStored({key:prefKey,prefs:watchPrefs(saved)});},[prefKey]);
  function changePrefs(patch){const next=watchPrefs({...prefs,...patch});setStored({key:prefKey,prefs:next});try{if(prefKey)localStorage.setItem(prefKey,JSON.stringify(next));}catch{setNotice('Layout is saved for this session only.');}}

  const [earnings,setEarnings]=useState({});const request=useRef(0);
  const chosen=lists?.lists?.find(l=>l.id===selected);
  async function getLists(preferred) {
    const result=await json('/api/watchlist/lists');
    if(!Array.isArray(result.lists))throw Error('List inventory unavailable');
    setLists(result);const id=result.lists.some(l=>l.id===preferred)?preferred:result.defaultId;setSelected(id);return id;
  }
  async function load(id) {
    const version=++request.current;setRows(null);setEarnings({});
    try {
      const r=await json('/api/watchlist?prices=1&listId='+id);
      if(!Array.isArray(r))throw Error("Watchlist data unavailable");
      if(request.current===version)setRows(r);
    }catch(e){if(request.current===version){setError(e.message);setRows(null);}}
  }
  useEffect(()=>{if(userId)getLists().catch(e=>setError(e.message));return()=>{request.current++;};},[userId]);
  useEffect(()=>{if(selected!=null)load(selected);},[selected]);
  async function mutate(url,method,body,refreshLists=false){
    if(busy)return;setBusy(true);setError('');
    try{
      const result=await json(url,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      if(refreshLists){
        const next=method==='POST'&&url.endsWith('/lists')?result.lists?.find(l=>!lists?.lists?.some(old=>old.id===l.id))?.id:selected;
        const id=await getLists(next);if(id===selected)await load(id);setName('');
      }else {
        // Reordering/removing keeps retained entitled prices, rather than re-requesting quotes.
        if(method==='POST'){setTicker('');await load(selected);}
        else if(Array.isArray(result))setRows(prev=>result.map(r=>prev?.find(p=>p.ticker===r.ticker)||r));
        await getLists(selected);
      }
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function showEarnings(t){
    const version=request.current;setEarnings(p=>({...p,[t]:'loading'}));
    try {
      const j=await json('/api/earnings?ticker='+encodeURIComponent(t));
      if(version===request.current)setEarnings(p=>({...p,[t]:j?.ticker===t&&!j.error?earningsTiming(j?.next):'unavailable'}));
    } catch {if(version===request.current)setEarnings(p=>({...p,[t]:'unavailable'}));}
  }
  const ordered=watchRows(rows,query,prefs);
  const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
  const renderValue=(key,r)=>{
    const n=r[key], present=typeof n==='number'&&Number.isFinite(n);
    if(key==='price')return <><strong>{present?'$'+fmt(n):'—'}</strong><div style={label}>{present?r.freshness||'Basis unavailable':'Unavailable'}</div></>;
    if(key==='changePct')return <><strong style={{color:n>0?C.green:n<0?C.red:C.muted}}>{present?fmt(n)+'%':'—'}</strong><div style={label}>{r.changeBasis||''}</div></>;
    if(key==='form4')return r.lastForm4?r.lastForm4.action+' · '+day(r.lastForm4.date):'—';
    if(key==='earnings'){const e=earnings[r.ticker];return e?e==='loading'?'Loading…':e==='unavailable'?'Unavailable':<span title={e.detail}>{e.label}<div style={label}>{e.detail}</div></span>:<button style={control} onClick={()=>showEarnings(r.ticker)}>Check</button>;}
    if(['company','sector','industry'].includes(key))return n||'—';
    if(!present)return '—';
    if(key==='marketCap')return '$'+compact.format(n);
    if(key==='volume')return compact.format(n);
    if(['perf1m','perfYtd'].includes(key))return fmt(n)+'%';
    if(['pe','relVol'].includes(key))return fmt(n)+'×';
    return fmt(n);
  };
  async function moveTo(t,listId){
    if(busy||!listId||listId===selected)return;
    setBusy(true);setError('');try{
      await json('/api/watchlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticker:t,listId})});
      setNotice(t+' moved. Existing alert subscriptions are unchanged.');await getLists(selected);await load(selected);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const base='/api/watchlist';
  return <section aria-label="Watchlist workspace" className="cp-watch-workspace" style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:12,minWidth:0}}>
    <style>{'.cp-watch-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr));gap:10px;align-items:center;padding:12px;border-bottom:1px solid '+C.border+';min-width:0}.cp-watch-row>*{min-width:0;overflow-wrap:anywhere}.cp-watch-symbol{min-width:0;overflow-wrap:anywhere;word-break:break-word}.cp-watch-row>a>*:first-child{flex-shrink:0}.cp-watch-controls>label{min-width:0;max-width:100%;display:grid;gap:4px}.cp-watch-controls>label select{width:100%;min-width:0}.cp-watch-workspace button,.cp-watch-workspace select,.cp-watch-workspace input{min-height:36px;box-sizing:border-box;min-width:0;max-width:100%}@media(max-width:700px){.cp-watch-row{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cp-watch-workspace button,.cp-watch-workspace select,.cp-watch-workspace input{min-height:44px}.cp-watch-actions{grid-column:1/-1}.cp-watch-controls{flex-wrap:wrap}}'}</style>
    <div style={{background:C.white,border:'1px solid '+C.border,borderRadius:8,padding:12,display:'grid',gridTemplateColumns:'minmax(0,1fr)',minWidth:0,gap:10}}>
      <div className="cp-watch-controls" style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
        <label style={label}>WATCHLIST <select aria-label="Select watchlist" style={control} value={selected??''} disabled={busy||!lists} onChange={e=>{setError('');setRows(null);setSelected(Number(e.target.value));}}>
          {(lists?.lists||[]).map(l=><option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}
        </select></label>
        <input style={control} aria-label="List name" placeholder="List name" maxLength={40} value={name} onChange={e=>setName(e.target.value)} />
        <button style={control} disabled={busy||!lists||!name.trim()} onClick={()=>mutate(base+'/lists','POST',{name},true)}>Create list</button>
        <button style={control} disabled={busy||!chosen||!name.trim()} onClick={()=>mutate(base+'/lists','PATCH',{id:selected,name},true)}>Rename</button>
        {chosen&&!chosen.isDefault&&<button style={control} disabled={busy} onClick={()=>{if(window.confirm('Delete '+chosen.name+' and its tickers?'))mutate(base+'/lists?id='+selected,'DELETE',null,true);}}>Delete list</button>}
      </div>
      <form style={{display:'flex',gap:8,flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();const t=ticker.trim().toUpperCase();if(!isIngestableSymbol(t)){setError('Enter a valid ticker symbol.');return;}mutate(base,'POST',{ticker:t,listId:selected});}}>
        <input style={control} aria-label="Ticker to add" placeholder="Ticker e.g. AAPL" value={ticker} onChange={e=>setTicker(e.target.value.toUpperCase())} maxLength={15}/>
        <button style={control} disabled={busy||!selected||!rows||!ticker.trim()}>Add / move ticker</button>
      </form>
      <div style={{fontSize:11,color:C.muted}}>Each ticker belongs to one list. Adding it to another moves it. Evidence alerts remain explicit opt-in.</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <input style={control} aria-label="Filter watchlist" placeholder="Filter ticker, company or sector" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select style={control} aria-label="Sort watchlist" value={sort} onChange={e=>changePrefs({sort:e.target.value})}>
          <option value="manual">Saved order</option><option value="ticker">Ticker</option>{WATCH_COLUMNS.filter(([k])=>!['form4','earnings'].includes(k)).map(([k,n])=><option key={k} value={k}>{n}</option>)}
        </select>
        <select aria-label="Sort direction" style={control} value={direction} disabled={sort==='manual'} onChange={e=>changePrefs({direction:e.target.value})}><option value="asc">Ascending</option><option value="desc">Descending</option></select>
      </div>
      <details style={{border:'1px solid '+C.border,borderRadius:6,padding:10}}>
        <summary style={{cursor:'pointer',fontSize:13,fontWeight:700}}>Customize columns ({columns.length})</summary>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(140px,100%),1fr))',gap:4,marginTop:8}}>
          {WATCH_COLUMNS.map(([k,n])=><label key={k} style={{display:'flex',gap:6,alignItems:'center',fontSize:12}}><input type="checkbox" checked={columns.includes(k)} onChange={e=>changePrefs({columns:e.target.checked?[...columns,k]:columns.filter(v=>v!==k)})}/>{n}</label>)}
        </div><button style={control} onClick={()=>changePrefs(DEFAULT_WATCH_PREFS)}>Reset columns and sorting</button><p style={label}>Layout saved per list and account on this browser. Valuation, technical and volume columns are cached screener snapshots, not live quotes.</p>
      </details>
      {error&&<div role="alert" style={{color:C.red,fontSize:12}}>{error} <button style={control} disabled={busy} onClick={()=>{setError('');if(selected)load(selected);else getLists().catch(e=>setError(e.message));}}>Retry</button></div>}
      {notice&&<div role="status" style={{color:C.muted,fontSize:12}}>{notice}</div>}
      {!rows&&!error&&<p style={{color:C.muted}}>{userId?'Loading watchlist…':'Sign in to view your watchlists.'}</p>}
      {rows&&ordered.length===0&&<p style={{color:C.muted}}>{rows.length?'No matching tickers.':'No tickers in this list yet.'}</p>}
      {ordered.map(r=><div key={r.ticker} className="cp-watch-row">
        <a href={'/ticker/'+encodeURIComponent(r.ticker)} style={{display:'flex',alignItems:'center',gap:6,color:C.green,fontWeight:700,textDecoration:'none'}}><TickerLogo symbol={r.ticker} size={22}/><span className="cp-watch-symbol">{r.ticker}</span></a>
        {WATCH_COLUMNS.filter(([k])=>columns.includes(k)).map(([k,n])=><div key={k}><div style={label}>{n.toUpperCase()}</div>{renderValue(k,r)}</div>)}
        <div className="cp-watch-actions" style={{display:'flex',gap:5,alignItems:'center',flexWrap:'wrap'}}>
          <AlertToggle symbol={r.ticker} variant="button" onNotice={setNotice}/>
          {sort==='manual'&&!query.trim()&&[-1,1].map(offset=><button key={offset} style={control} aria-label={'Move '+r.ticker+(offset<0?' up':' down')} disabled={busy||!moveWatchlistTicker(rows,r.ticker,offset)} onClick={()=>mutate(base,'PATCH',{listId:selected,order:moveWatchlistTicker(rows,r.ticker,offset)})}>{offset<0?'↑':'↓'}</button>)}
          {lists?.lists?.length>1&&<select aria-label={'Move '+r.ticker+' to another list'} style={control} value="" disabled={busy} onChange={e=>moveTo(r.ticker,Number(e.target.value))}><option value="">Move to…</option>{lists.lists.filter(l=>l.id!==selected).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>}
          <button style={control} aria-label={'Remove '+r.ticker} disabled={busy} onClick={()=>mutate(base+'?listId='+selected+'&ticker='+encodeURIComponent(r.ticker),'DELETE')}>Remove</button>
        </div>
      </div>)}
      {chosen?.isDefault&&rows?.length>0&&<WatchlistChanges enabled/>}
      {lists?.lists?.length===1&&rows&&<AlertSubsOrphans watched={rows.map(r=>r.ticker)}/>}
    </div>
    {selected&&rows?.length>0&&<WorkspaceHeatmap key={'map:'+selected} mode="watchlist" rows={rows}/>}
    {selected&&rows&&<WatchlistPriceAlerts rows={rows}/>}
    {selected&&<LocalResearchNotes key={selected} scope="watchlist" id={selected}/>}
  </section>;
}


