'use client';
import {useState} from 'react';
import {C} from '../../lib/cp-shared';
import {calendarWindow,ECONOMIC_SOURCES} from '../../lib/research/economic-calendar.mjs';
import {earningsTiming} from '../../lib/research/earnings-research.mjs';
const panel={background:C.white,border:'1px solid '+C.border,borderRadius:8,padding:16,minWidth:0};
const ctrl={background:C.white,border:'1px solid '+C.border,borderRadius:6,color:C.ink,padding:'9px 10px',minHeight:44,maxWidth:'100%',boxSizing:'border-box'};
const note={fontSize:12,color:C.muted,lineHeight:1.5};const cell={fontSize:12,padding:'10px 8px',textAlign:'left',borderBottom:'1px solid '+C.border};
export default function MarketCalendars({economic,estimates,onResearch}){
 const [days,setDays]=useState(30),[from,setFrom]=useState(economic?.today||''),[source,setSource]=useState('all'),[category,setCategory]=useState('all'),[query,setQuery]=useState(''),[tickerQuery,setTickerQuery]=useState(''),[estMode,setEstMode]=useState('upcoming');
 const rows=calendarWindow(economic?.events,{from,days,source,category,query});const today=economic?.today||'';
 const end=today?new Date(Date.parse(today)+days*86400000).toISOString().slice(0,10):'';
 const projected=(estimates||[]).filter(r=>(estMode==='due'?r.next.imminent:!r.next.imminent&&r.next.date<end)&&[r.ticker,r.company].some(v=>String(v||'').toLowerCase().includes(tickerQuery.trim().toLowerCase())));
 return <>
  <section style={panel} aria-label="US economic calendar"><h2 style={{fontSize:18,margin:'0 0 6px'}}>US economic calendar</h2>
   <p style={note}>Official agency release schedules in Eastern time. Dates may change; no analyst forecasts or consensus values are supplied. Fed dates are tentative and sourced from its published schedule checked December 22, 2026.</p>
   <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
    <label style={note}>From <input aria-label="Economic calendar start date" type="date" value={from} onChange={e=>setFrom(e.target.value)} style={ctrl}/></label>
    <select aria-label="Calendar period" value={days} onChange={e=>setDays(Number(e.target.value))} style={ctrl}>{[7,14,30,90].map(d=><option key={d} value={d}>{d} days</option>)}</select>
    <select aria-label="Economic source" value={source} onChange={e=>setSource(e.target.value)} style={ctrl}>{['all','BLS','BEA','FED'].map(s=><option key={s} value={s}>{s==='all'?'All agencies':s}</option>)}</select>
    <select aria-label="Economic category" value={category} onChange={e=>setCategory(e.target.value)} style={ctrl}>{['all','Inflation','Labor','Growth & trade','Monetary policy','Other'].map(c=><option key={c} value={c}>{c==='all'?'All categories':c}</option>)}</select>
    <input aria-label="Find economic release" placeholder="Search releases" value={query} onChange={e=>setQuery(e.target.value)} style={ctrl}/><button type="button" style={ctrl} onClick={()=>{setFrom(today);setSource('all');setCategory('all');setQuery('');}}>Reset</button>
   </div>
   {economic?.sources?.some(s=>!s.available)&&<p role="status" style={note}>Live schedule unavailable: {economic.sources.filter(s=>!s.available).map(s=>s.source+(s.snapshot?' (selected published dates checked '+s.snapshot+'; through March 2027)':'')).join(', ')}. Dates may change; check the official agency links below.</p>}
   <div style={{overflowX:'auto',marginTop:10}} role="region" aria-label="Economic release schedule" tabIndex={0}>
    <table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['Date (ET)','Time (ET)','Release','Category','Source / status'].map(h=><th key={h} scope="col" style={cell}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={[r.source,r.day,r.time,r.title].join('|')}><td style={{...cell,whiteSpace:'nowrap'}}>{r.day}</td><td style={cell}>{r.time||'Not stated'}</td><td style={cell}>{r.title}</td><td style={cell}>{r.category}</td><td style={cell}><a href={r.url} style={{color:C.green}} target="_blank" rel="noreferrer">{r.source}</a><div style={note}>{r.status}</div></td></tr>)}</tbody></table>
    {!rows.length&&<p style={note}>No matching published dates in the available schedule. This does not establish that there are no releases.</p>}
   </div>
   <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:8,fontSize:12}}>{Object.entries(ECONOMIC_SOURCES).map(([key,url])=><a key={key} href={url} target="_blank" rel="noreferrer" style={{color:C.green}}>{key} official schedule</a>)}</div>
  </section>
  <section style={panel} aria-label="Estimated upcoming earnings"><h2 style={{fontSize:18,margin:'0 0 6px'}}>Estimated earnings dates</h2><p style={note}>Estimated from distinct SEC Item 2.02 reporting dates for up to 500 large-cap stocks with sufficient archived history; if the archive is empty, the largest 12 equity symbols are checked against SEC submissions. Not confirmed earnings announcements. A passed estimate stays due until new evidence arrives.</p>
   <div style={{display:'flex',flexWrap:'wrap',gap:8}}><select aria-label="Earnings timing" value={estMode} onChange={e=>setEstMode(e.target.value)} style={ctrl}><option value="upcoming">Upcoming estimates ({days} days)</option><option value="due">Due / estimate passed</option></select><input aria-label="Filter estimated earnings" style={ctrl} value={tickerQuery} placeholder="Find ticker or company" onChange={e=>setTickerQuery(e.target.value)}/></div>
   {estimates===null?<p role="status" style={note}>Reporting-history archive is temporarily unavailable.</p>:<><p style={note}>{projected.length} matching estimates · {(estimates||[]).length} modeled symbols</p><div style={{overflowX:'auto'}} role="region" aria-label="Estimated earnings dates" tabIndex={0}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['Ticker','Company','Estimated timing','Observations','Research'].map(h=><th key={h} scope="col" style={cell}>{h}</th>)}</tr></thead><tbody>{projected.map(r=><tr key={r.ticker}><td style={cell}><a style={{color:C.green}} href={'/ticker/'+encodeURIComponent(r.ticker)}>{r.ticker}</a></td><td style={cell}>{r.company||'—'}</td><td style={cell}>{earningsTiming(r.next).label}</td><td style={cell}>{r.next.observations}</td><td style={cell}><button type="button" style={ctrl} onClick={()=>onResearch(r.ticker)}>Results</button></td></tr>)}</tbody></table></div>{!projected.length&&<p style={note}>No matching estimates with sufficient archived evidence.</p>}</>}
  </section>
 </>;
}
