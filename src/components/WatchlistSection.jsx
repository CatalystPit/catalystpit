'use client';
import {useState,useEffect,useRef} from 'react';
import {C,TickerLogo} from '../lib/cp-shared';
import WatchlistChanges from './WatchlistChanges';
import AlertToggle from './AlertToggle';
import AlertSubsOrphans from './AlertSubsOrphans';
import LocalResearchNotes from './LocalResearchNotes';
import {sortNullable,moveWatchlistTicker} from '../lib/research/research-workspace.mjs';
import {isIngestableSymbol} from '../lib/ticker-symbol.mjs';
const fmt=(n)=>typeof n==='number'&&Number.isFinite(n)?n.toFixed(2):'—';
const day=(s)=>s&&typeof s==='string'?s.slice(0,10):'—';
const control={border:'1px solid '+C.border,background:C.white,color:C.ink,borderRadius:6,padding:'8px 10px',fontSize:13};
const label={fontSize:10,color:C.muted};
async function json(url,options) {
  const r=await fetch(url,{cache:'no-store',...options}),j=await r.json();
  if(!r.ok)throw Error(j.error||'Request failed');return j;
}
export default function WatchlistSection(){
  const [lists,setLists]=useState(null),[selected,setSelected]=useState(null),[rows,setRows]=useState(null);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [name,setName]=useState(''),[ticker,setTicker]=useState(''),[query,setQuery]=useState(''),[sort,setSort]=useState('manual');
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
      if(request.current===version)setRows(Array.isArray(r)?r:[]);
    }catch(e){if(request.current===version){setError(e.message);setRows(null);}}
  }
  useEffect(()=>{getLists().catch(e=>setError(e.message));return()=>{request.current++;};},[]);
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
      if(version===request.current)setEarnings(p=>({...p,[t]:j?.next?.date||'unavailable'}));
    } catch {if(version===request.current)setEarnings(p=>({...p,[t]:'unavailable'}));}
  }
  const visible=(rows||[]).filter(r=>r.ticker.includes(query.trim().toUpperCase()));
  const ordered=sort==='manual'?visible:sortNullable(visible,sort,sort==='ticker'?'asc':'desc');
  const base='/api/watchlist';
  return <section aria-label="Watchlist workspace" className="cp-watch-workspace" style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:12,minWidth:0}}>
    <style>{'.cp-watch-row{display:grid;grid-template-columns:minmax(90px,1fr) minmax(115px,1fr) minmax(110px,1fr) minmax(105px,1fr) auto;gap:10px;align-items:center;padding:12px;border-bottom:1px solid '+C.border+';min-width:0}.cp-watch-row>*{min-width:0;overflow-wrap:anywhere}.cp-watch-symbol{min-width:0;overflow-wrap:anywhere;word-break:break-word}.cp-watch-row>a>*:first-child{flex-shrink:0}.cp-watch-controls>label{min-width:0;max-width:100%;display:grid;gap:4px}.cp-watch-controls>label select{width:100%;min-width:0}.cp-watch-workspace button,.cp-watch-workspace select,.cp-watch-workspace input{min-height:36px;box-sizing:border-box;min-width:0;max-width:100%}@media(max-width:700px){.cp-watch-row{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cp-watch-workspace button,.cp-watch-workspace select,.cp-watch-workspace input{min-height:44px}.cp-watch-actions{grid-column:1/-1}.cp-watch-controls{flex-wrap:wrap}}'}</style>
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
      <div style={{fontSize:11,color:C.muted}}>Each ticker belongs to one list. Adding it to another moves it. Alerts remain explicit opt-in.</div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <input style={control} aria-label="Filter watchlist" placeholder="Filter ticker" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select style={control} aria-label="Sort watchlist" value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="manual">Saved order</option><option value="ticker">Ticker A–Z</option><option value="price">Price high to low</option><option value="changePct">Change high to low</option>
        </select>
      </div>
      {error&&<div role="alert" style={{color:C.red,fontSize:12}}>{error} <button style={control} disabled={busy} onClick={()=>{setError('');if(selected)load(selected);else getLists().catch(e=>setError(e.message));}}>Retry</button></div>}
      {notice&&<div role="status" style={{color:C.muted,fontSize:12}}>{notice}</div>}
      {!rows&&!error&&<p style={{color:C.muted}}>Loading watchlist…</p>}
      {rows&&ordered.length===0&&<p style={{color:C.muted}}>{rows.length?'No matching tickers.':'No tickers in this list yet.'}</p>}
      {ordered.map(r=><div key={r.ticker} className="cp-watch-row">
        <a href={'/ticker/'+encodeURIComponent(r.ticker)} style={{display:'flex',alignItems:'center',gap:6,color:C.green,fontWeight:700,textDecoration:'none'}}><TickerLogo symbol={r.ticker} size={22}/><span className="cp-watch-symbol">{r.ticker}</span></a>
        <div><div style={label}>PRICE · {r.price==null?'Unavailable':r.freshness||'basis unavailable'}</div><strong>{r.price==null?'—':'$'+fmt(r.price)}</strong> <span style={{color:r.changePct>0?C.green:r.changePct<0?C.red:C.muted,fontSize:12}}>{r.changePct==null?'—':fmt(r.changePct)+'%'}</span><div style={label}>{r.changeBasis||''}</div></div>
        <div><div style={label}>LAST FORM 4</div>{r.lastForm4?(r.lastForm4.action+' · '+day(r.lastForm4.date)):'—'}</div>
        <div><div style={label}>EST. FILING DATE</div>{earnings[r.ticker]?earnings[r.ticker]==='loading'?'Loading…':earnings[r.ticker]==='unavailable'?'—':day(earnings[r.ticker]):<button style={control} onClick={()=>showEarnings(r.ticker)}>Check</button>}</div>
        <div className="cp-watch-actions" style={{display:'flex',gap:5,alignItems:'center',flexWrap:'wrap'}}>
          <AlertToggle symbol={r.ticker} variant="icon" onNotice={setNotice}/>
          {sort==='manual'&&!query.trim()&&[-1,1].map(offset=><button key={offset} style={control} aria-label={'Move '+r.ticker+(offset<0?' up':' down')} disabled={busy||!moveWatchlistTicker(rows,r.ticker,offset)} onClick={()=>mutate(base,'PATCH',{listId:selected,order:moveWatchlistTicker(rows,r.ticker,offset)})}>{offset<0?'↑':'↓'}</button>)}
          <button style={control} aria-label={'Remove '+r.ticker} disabled={busy} onClick={()=>mutate(base+'?listId='+selected+'&ticker='+encodeURIComponent(r.ticker),'DELETE')}>Remove</button>
        </div>
      </div>)}
      {chosen?.isDefault&&rows?.length>0&&<WatchlistChanges enabled/>}
      {lists?.lists?.length===1&&rows&&<AlertSubsOrphans watched={rows.map(r=>r.ticker)}/>}
    </div>
    {selected&&<LocalResearchNotes key={selected} scope="watchlist" id={selected}/>}
  </section>;
}
