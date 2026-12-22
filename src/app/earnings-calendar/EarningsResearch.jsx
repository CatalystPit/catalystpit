'use client';
import {useState,useRef,useEffect} from 'react';
import {C} from '../../lib/cp-shared';
import {isIngestableSymbol} from '../../lib/ticker-symbol.mjs';
import {earningsTiming,filingDay,earningsFilings} from '../../lib/research/earnings-research.mjs';
import MarketCalendars from './MarketCalendars';
import FinancialStatementView from '../../components/research/FinancialStatementView';
const panel={background:C.white,border:'1px solid '+C.border,borderRadius:8,padding:16,minWidth:0};
const control={background:C.white,border:'1px solid '+C.border,borderRadius:6,color:C.ink,padding:'9px 12px',fontSize:13,maxWidth:'100%',minHeight:44,boxSizing:'border-box'};
const cell={padding:'9px 10px',textAlign:'left',fontSize:12,borderBottom:'1px solid '+C.border};
export default function EarningsResearch({rows,economic,estimates=null}){
  const [query,setQuery]=useState(''),[day,setDay]=useState('all'),[ticker,setTicker]=useState('');
  const [result,setResult]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[mode,setMode]=useState('quarterly');
  const request=useRef(null),researchPanel=useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const dates=[...new Set((rows||[]).map(filingDay).filter(Boolean))].sort().reverse();
  const filtered=earningsFilings(rows,query,day);
  async function research(raw){
    const t=raw.trim().toUpperCase();
    if(!isIngestableSymbol(t)){setError('Enter a valid stock ticker.');return;}
    request.current?.abort();const controller=new AbortController();request.current=controller;
    setTicker(t);setError('');setResult(null);setLoading(true);setMode('quarterly');
    const lookup=async(path)=>{const r=await fetch(path+'?ticker='+encodeURIComponent(t),{signal:controller.signal});const j=await r.json();if(!r.ok||j.ticker!==t||j.error)throw Error('Unavailable');return j;};
    const [history,earnings]=await Promise.allSettled([lookup('/api/financials'),lookup('/api/earnings')]);
    if(controller.signal.aborted)return;
    setResult({ticker:t,history:history.status==='fulfilled'?history.value:null,earnings:earnings.status==='fulfilled'?earnings.value:null});
    setLoading(false);
  }
  const timing=earningsTiming(result?.earnings?.next);
  return <main style={{maxWidth:1380,margin:'auto',padding:'20px 16px 40px',display:'grid',gap:16,minWidth:0}}>
    <header><h1 style={{fontSize:28,color:C.ink,margin:'0 0 6px'}}>Economic & earnings calendars</h1><p style={{fontSize:13,color:C.muted,margin:0}}>Economic releases, estimated earnings dates, SEC-reported results and ticker research.</p></header>
    <section ref={researchPanel} style={panel} aria-label="Ticker earnings research">
      <h2 style={{fontSize:18,margin:'0 0 10px'}}>Research a stock</h2>
      <form style={{display:'flex',flexWrap:'wrap',gap:8}} onSubmit={e=>{e.preventDefault();research(ticker);}}>
        <input aria-label="Earnings ticker" placeholder="Ticker e.g. AAPL" maxLength={15} value={ticker} onChange={e=>setTicker(e.target.value.toUpperCase())} style={control}/>
        <button style={{...control,background:C.green,color:'white',fontWeight:700}} disabled={!ticker.trim()||loading}>Research earnings</button>
      </form>
      {error&&<p role="alert" style={{color:C.red}}>{error}</p>}
      {loading&&<p role="status" style={{fontSize:13,color:C.muted}}>Loading verified SEC results…</p>}
      {result&&<div style={{marginTop:16}}>
        <h3 style={{margin:'0 0 8px'}}><a href={'/ticker/'+encodeURIComponent(result.ticker)} style={{color:C.green}}>{result.ticker}</a> {result.history?.entityName||''}</h3>
        <div style={{background:C.surface,padding:12,borderRadius:6}}>
          <strong>{timing.label}</strong><div style={{fontSize:12,color:C.muted,marginTop:4}}>{result.earnings?timing.detail:'The reporting-date source could not be read.'}</div>
        </div>
        <div style={{display:'flex',gap:8,marginTop:14,flexWrap:'wrap'}}>
          {['quarterly','annual'].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>setMode(m)} style={{...control,background:mode===m?C.greenLight:C.white}}>{m==='quarterly'?'Quarterly results':'Annual results'}</button>)}
        </div>
        {result.history?.available?<FinancialStatementView key={result.ticker} data={result.history} mode={mode} earningsOnly/>:<p style={{fontSize:13,color:C.muted}}>{result.history?'No verified standardized statement history is available.':'SEC statement history could not be loaded. Try again.'}</p>}
      </div>}
      <p style={{fontSize:12,color:C.muted,lineHeight:1.5,margin:'12px 0 0'}}>Confirmed future earnings dates and analyst EPS/revenue consensus are not available from our current licensed sources. Estimates are not announcements; reported numbers come from SEC filings.</p>
    </section>
    <MarketCalendars economic={economic} estimates={estimates} onResearch={symbol=>{research(symbol);researchPanel.current?.scrollIntoView({block:"start"});}}/>
    <section style={panel} aria-label="Reported earnings calendar">
      <h2 style={{fontSize:18,margin:'0 0 6px'}}>Reported earnings calendar</h2>
      <p style={{fontSize:12,color:C.muted,margin:'0 0 12px'}}>Latest 100 Item 2.02 filings within 14 days · filing dates in Eastern time · not upcoming events.</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:10}}>
        <input aria-label="Filter reported companies" placeholder="Filter ticker or company" style={control} value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Filter filing date" value={day} onChange={e=>setDay(e.target.value)} style={control}><option value="all">All filing dates</option>{dates.map(d=><option key={d}>{d}</option>)}</select>
      </div>
      {rows===null?<p role="status" style={{color:C.muted}}>The filing index could not be read. This does not mean no companies reported.</p>:<>
        <div style={{fontSize:12,color:C.muted,marginBottom:8}}>{filtered.length} filings</div>
        <div role="region" aria-label="Reported earnings; scroll for all columns" tabIndex={0} style={{overflowX:'auto',maxWidth:'100%'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['Ticker','Company','Filed (ET)','SEC filing','Research'].map(h=><th key={h} scope="col" style={{...cell,color:C.muted}}>{h}</th>)}</tr></thead>
          <tbody>{filtered.map((r,i)=><tr key={(r.filingUrl||r.ticker+'-'+r.filedAt)+'-'+i}><td style={cell}><a href={'/ticker/'+encodeURIComponent(r.ticker)} style={{fontWeight:700,color:C.green}}>{r.ticker}</a></td><td style={cell}>{r.company||'—'}</td><td style={{...cell,whiteSpace:'nowrap'}}>{filingDay(r)||'—'}</td><td style={cell}>{r.filingUrl?<a href={r.filingUrl} target="_blank" rel="noopener noreferrer" style={{color:C.green}}>View filing</a>:'—'}</td><td style={cell}><button disabled={loading} style={control} onClick={()=>{research(r.ticker);researchPanel.current?.scrollIntoView({block:"start"});}}>Results</button></td></tr>)}</tbody></table>
          {!filtered.length&&<p style={{fontSize:13,color:C.muted}}>No matching filings in this displayed window.</p>}
        </div>
      </>}
      <a href="/filings/earnings-8k" style={{display:'inline-block',marginTop:10,color:C.green,fontSize:13}}>Open SEC earnings filings</a>
    </section>
  </main>;
}

