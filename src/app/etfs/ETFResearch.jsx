'use client';
import {useState,useRef,useEffect} from 'react';
import { C } from '../../lib/cp-shared';
import { ResearchBoard,ResearchFrame,researchCard,researchButton } from '../../components/ResearchBoard';
import {qty,percent,money,valueText} from '../../lib/research/market-research.mjs';
import {tickerInput,accessionInput} from '../../lib/research/nport.mjs';
import {comparisonLink,workspaceLink} from '../../lib/research/chart-workspace.mjs';
const columns=[{key:'ticker',title:'Ticker',render:r=><a href={'/etfs/'+encodeURIComponent(r.ticker)} style={{color:C.green,fontWeight:700}}>{r.ticker}</a>},{key:'company',title:'Fund name'},{key:'exchange',title:'Exchange'},
  ...[['price','Close',n=>Number.isFinite(n)?'$'+valueText(n):'—'],['changePct','1D',percent],['perf1w','1W',percent],['perf1m','1M',percent],['perfYtd','YTD',percent],['perf1y','1Y',percent],['volume','Volume',qty]].map(([key,title,fmt])=>({key,title,align:'right',render:r=>fmt(r[key])}))];
const category={EC:'Equity-common',EP:'Equity-preferred',DBT:'Debt',STIV:'Short-term investment vehicle',DE:'Derivative',DCO:'Derivative – commodity',DCR:'Derivative – credit',DEQ:'Derivative – equity',DFE:'Derivative – foreign exchange',DIR:'Derivative – interest rate',DO:'Derivative – other',RA:'Real assets',OTHER:'Other'};
function FundReport({data}){
  const r=data?.report;
  return <div style={{display:'grid',gap:12}}>
    {data?.source&&<a href={data.source} target="_blank" rel="noreferrer" style={{color:C.green}}>Browse the SEC registrant's filings ↗</a>}
    {!r?<p role="status" style={{color:C.muted}}>{data?.reason||'No verified holdings available.'}</p>:<>
      <header><h3 style={{margin:'0 0 6px'}}>{r.seriesName||r.ticker} · {r.seriesId}</h3><div style={{color:C.muted,fontSize:13}}>Portfolio as of {r.asOf} · Filed {r.filed||'date not supplied'} · <a href={r.url} target="_blank" rel="noreferrer" style={{color:C.green}}>Original Form N-PORT ↗</a></div><div style={{fontSize:12,color:C.muted}}>{data.scope}. Historical public disclosure, not today's holdings.</div></header>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:8}}>
        {[['Reported net assets',money(r.netAssets)],['Reported total assets',money(r.totalAssets)],['Reported liabilities',money(r.liabilities)],['Position records',qty(r.holdingsCount)],['Expense ratio','Unavailable'],['NAV per share','Unavailable']].map(([k,v])=><div key={k} style={{...researchCard,padding:10}}><small style={{color:C.muted}}>{k}</small><div style={{fontSize:19,fontWeight:700}}>{v}</div></div>)}
      </div>
      <section><h4>Filed asset-category exposure (% of net assets)</h4><p style={{fontSize:12,color:C.muted}}>Signed filed weights, not normalized. {r.weightedCount} of {r.holdingsCount} position records have a filed weight; derivatives, leverage and liabilities can produce totals other than 100%.</p>
        {r.allocations.map(a=><div key={a.category} style={{display:'grid',gridTemplateColumns:'minmax(100px,180px) minmax(0,1fr) 78px',gap:8,alignItems:'center',fontSize:12,marginBottom:6}}><span>{category[a.category]||a.category}</span><div style={{height:10,background:C.bg,borderRadius:4}}><div style={{background:a.weightPct>=0?C.green:C.red,height:10,width:Math.min(100,Math.abs(a.weightPct))+'%',borderRadius:4}}/></div><span style={{textAlign:'right'}}>{percent(a.weightPct)}</span></div>)}
      </section>
      <section><h4>Holdings and exposures · top {r.holdings.length} by absolute filed weight</h4><div role="region" aria-label="Filed fund holdings; scroll for all columns" tabIndex={0} style={{overflowX:'auto'}}><table style={{borderCollapse:'collapse',fontSize:12,minWidth:720,width:'100%'}}><thead><tr>{['Name / instrument','CUSIP','Category','Country','Value (USD)','Filed weight'].map(x=><th key={x} style={{textAlign:'left',padding:8,borderBottom:'1px solid '+C.border}}>{x}</th>)}</tr></thead><tbody>{r.holdings.map((h,i)=><tr key={i}>{[h.name+(h.title&&h.title!==h.name?' · '+h.title:''),h.cusip,category[h.assetCategory]||h.assetCategory,h.country,money(h.valueUSD),percent(h.weightPct)].map((v,j)=><td key={j} style={{padding:8,borderBottom:'1px solid '+C.border}}>{v??'—'}</td>)}</tr>)}</tbody></table></div></section>
    </>}
  </div>;
}
export default function ETFResearch({rows,initialTicker="",profile=null}){
  const [symbol,setSymbol]=useState(initialTicker),[acc,setAcc]=useState(''),[data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState([]);
  const controller=useRef(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function lookup(t,accession=''){
    const ticker=tickerInput(t);
    if(!ticker||(accession&&!accessionInput(accession))){setError('Enter a valid ticker and optional SEC accession (0000000000-00-000000).');return;}
    controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;
    setSymbol(ticker);setAcc(accession);setData(null);setError('');setBusy(true);
    try{const q=new URLSearchParams({ticker});if(accession)q.set('accession',accession);
      const r=await fetch('/api/etfs/holdings?'+q,{signal:ctrl.signal}),body=await r.json();
      if(!r.ok)throw Error(body.error||'SEC holdings unavailable.');
      if(!ctrl.signal.aborted)setData(body);
    }catch(e){if(!ctrl.signal.aborted)setError(e.message||'SEC holdings unavailable.');}
    finally{if(!ctrl.signal.aborted)setBusy(false);}
  }
  function toggle(t){setSelected(old=>old.includes(t)?old.filter(x=>x!==t):old.length<12?[...old,t]:old);}
  return <ResearchFrame title={profile?profile.ticker+" · "+(profile.company||"ETF research"):"ETF research"} subtitle="Compare exchange-traded funds using our completed-session price history and public SEC portfolio reports." links={<div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{profile&&<a href="/etfs" style={researchButton}>All ETFs</a>}<a href="/heatmap/research" style={{...researchButton,textDecoration:'none'}}>ETF heatmap →</a></div>}>
    <section style={researchCard} aria-label="Fund holdings research">
      <h2 style={{margin:'0 0 10px'}}>Fund holdings & disclosures</h2>
      <form onSubmit={e=>{e.preventDefault();lookup(symbol,acc.trim())}} style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
        <input aria-label="ETF ticker" placeholder="Ticker e.g. SPY" maxLength={10} style={{...researchButton,fontSize:16,width:130}} value={symbol} onChange={e=>setSymbol(e.target.value.toUpperCase())}/>
        <input aria-label="SEC accession (optional)" placeholder="SEC accession (optional)" maxLength={20} style={{...researchButton,fontSize:16,maxWidth:'100%'}} value={acc} onChange={e=>setAcc(e.target.value)}/>
        <button style={{...researchButton,background:C.green,color:'#fff'}} disabled={busy||!symbol.trim()}>{busy?'Loading…':'Research holdings'}</button>
        {symbol&&tickerInput(symbol)&&<a href={'/ticker/'+encodeURIComponent(symbol)} style={{color:C.green}}>Price chart & research →</a>}
      </form>
      <p style={{fontSize:12,color:C.muted}}>N-PORT availability varies by registrant and series. Public reports lag the market. Expense ratios, NAV per share, and current fund flows are not inferred from prices or institutional filings.</p>
      {busy&&<p role="status">Checking SEC fund-series identity and filings…</p>}{error&&<p role="alert" style={{color:C.red}}>{error}</p>}{data&&<FundReport data={data}/>}
    </section>
    <section style={researchCard} aria-label="Compare selected funds"><div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><strong>{selected.length}/12 selected</strong>{selected.map(s=><button key={s} style={researchButton} onClick={()=>toggle(s)} aria-label={'Remove '+s}>{s} ×</button>)}{selected.length>=2&&<><a style={{color:C.green}} href={comparisonLink(selected)}>Compare selected →</a><a style={{color:C.green}} href={workspaceLink(selected)}>Open in charts →</a></>}</div></section>
    <ResearchBoard rows={rows} columns={columns} defaultSort="volume" caption="Exchange-traded fund directory" actions={r=><div style={{display:'flex',gap:6}}><button style={researchButton} aria-pressed={selected.includes(r.ticker)} onClick={()=>toggle(r.ticker)}>{selected.includes(r.ticker)?'Selected':'Compare'}</button><button style={researchButton} disabled={busy} onClick={()=>lookup(r.ticker)}>Holdings</button></div>}/>
  </ResearchFrame>;
}
