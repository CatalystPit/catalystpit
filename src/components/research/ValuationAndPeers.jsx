'use client';
import {useState,useEffect,useRef} from 'react';
import {C} from '../../lib/cp-shared';
import {isIngestableSymbol} from '../../lib/ticker-symbol.mjs';

const fmt=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
const num=(v,kind)=>typeof v==='number'&&Number.isFinite(v)?kind==='money'?'$'+fmt.format(v):v.toFixed(2)+(kind==='pct'?'%':'×'):'—';
const control={fontSize:13,border:'1px solid '+C.border,background:C.white,color:C.ink,borderRadius:6,padding:'8px 12px',cursor:'pointer'};
const cells={padding:'9px 10px',borderBottom:'1px solid '+C.border,textAlign:'right',whiteSpace:'nowrap',fontSize:12};
function DataTable({title,columns,rows}) {
  return <div role="region" aria-label={title+'; scroll for all columns'} tabIndex={0} style={{overflowX:'auto',maxWidth:'100%',marginTop:12,border:'1px solid '+C.border,borderRadius:8}}>
    <table style={{borderCollapse:'separate',borderSpacing:0,width:'100%',fontVariantNumeric:'tabular-nums'}}>
      <thead><tr>{columns.map((c,i)=><th key={c} scope="col" style={{...cells,background:C.surface,color:C.muted,textAlign:i===0?'left':'right'}}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=>j===0?<th key={j} scope="row" style={{...cells,position:'sticky',left:0,zIndex:1,background:C.white,color:C.ink,textAlign:'left',fontWeight:600}}>{v}</th>:<td key={j} style={cells}>{v}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
function Archive({state}) {
  const points=state?.observations||[];
  const [metric,setMetric]=useState('ps');
  if(!points.length)return <p style={{fontSize:12,color:C.muted}}>No reconciled historical valuation observations available since {state?.archiveStart||'the verified baseline'}. There is no backfill from today’s ratios.</p>;
  const max=Math.max(1,...points.map(p=>p[metric]||0)),latest=points.slice(0,30).reverse();
  return <>
    <label style={{display:'flex',gap:8,alignItems:'center',fontSize:12,color:C.muted}}>Valuation metric
      <select aria-label="Historical valuation metric" value={metric} onChange={e=>setMetric(e.target.value)} style={control}><option value="ps">Price / sales</option><option value="pb">Price / book</option></select>
    </label>
    <div role="region" aria-label="Captured valuation observations; scroll horizontally" tabIndex={0} style={{overflowX:'auto',marginTop:10}}>
      <div style={{display:'grid',gridTemplateColumns:'repeat('+latest.length+',minmax(76px,1fr))',gap:6,minWidth:latest.length*82}}>
        {latest.map(p=><div key={p.asOf} style={{fontSize:11,textAlign:'center',color:C.muted}}>
          <strong style={{color:C.ink}}>{num(p[metric])}</strong>
          <div style={{height:82,display:'flex',alignItems:'flex-end',justifyContent:'center',borderBottom:'1px solid '+C.border}}>
            {typeof p[metric]==='number'&&<div style={{height:p[metric]/max*80,width:'60%',background:C.green,borderRadius:'3px 3px 0 0'}}/>}
          </div><time dateTime={p.asOf}>{p.asOf}</time>
        </div>)}
      </div>
    </div>
    <DataTable title="Captured valuation data" columns={['Observation date','P/S','P/B','Captured (UTC)']} rows={points.map(p=>[<time dateTime={p.asOf}>{p.asOf}</time>,num(p.ps),num(p.pb),<time dateTime={p.capturedAt}>{p.capturedAt.slice(0,16).replace('T',' ')}</time>])}/>
    <p style={{fontSize:11,color:C.muted}}>Bars represent saved observations, not equal time intervals. Captured ratios are arithmetically reconciled to the retained market cap and statement denominator. No assumed history, P/E, or EV multiples without price/split or complete debt evidence.</p>
  </>;
}
const peerFields=[['Market cap','marketCap','money'],['P/E','pe'],['P/S','ps'],['P/B','pb'],['EV/EBITDA','evEbitda'],['ROIC','roic','pct'],['ROE','roe','pct'],['Operating margin','operMargin','pct'],['Debt / equity','debtEquity']];
export default function ValuationAndPeers({symbol,peers=[],industry}) {
  const symbols=[...new Set([symbol,...peers.map(p=>p.symbol)])].filter(isIngestableSymbol).slice(0,5);
  const key=symbols.join(',');
  const [archive,setArchive]=useState({status:'idle'});
  const [compare,setCompare]=useState({status:'idle'});
  const request=useRef({archive:0,compare:0});
  useEffect(()=>{request.current.archive++;request.current.compare++;setArchive({status:'idle'});setCompare({status:'idle'});},[symbol,key]);
  async function load(kind) {
    const set=kind==='archive'?setArchive:setCompare,id=++request.current[kind];
    set({status:'loading'});
    try{
      const url=kind==='archive'?'/api/research/valuation?ticker='+encodeURIComponent(symbol):'/api/screener?ticker='+encodeURIComponent(key)+'&pageSize=10';
      const r=await fetch(url),j=await r.json();
      if(id!==request.current[kind])return;
      if(!r.ok||j.error|| (kind==='archive'?j.ticker!==symbol||!Array.isArray(j.observations):!Array.isArray(j.rows)))throw Error('unavailable');
      if(kind==='archive')set({status:'ready',...j});
      else {
        const map=new Map(j.rows.filter(row=>symbols.includes(row.ticker)).map(row=>[row.ticker,row]));
        set({status:'ready',rows:symbols.map(t=>map.get(t)||{ticker:t})});
      }
    } catch{if(id===request.current[kind])set({status:'error'});}
  }
  return <section aria-label="Valuation and industry comparison" style={{border:'1px solid '+C.border,borderRadius:9,padding:14,marginTop:16,minWidth:0}}>
    <h3 style={{fontSize:15,color:C.ink,margin:'0 0 8px'}}>Historical valuation</h3>
    <p style={{fontSize:12,color:C.muted,margin:'0 0 10px'}}>Retained screener observations with arithmetic reconciliation since the verified baseline. Not a reconstructed ten-year series.</p>
    {archive.status==='ready'?<Archive state={archive}/>:<button type="button" style={control} disabled={archive.status==='loading'} onClick={()=>load('archive')}>{archive.status==='loading'?'Loading…':archive.status==='error'?'Retry valuation history':'Load valuation history'}</button>}
    {archive.status==='error'&&<p role="status" style={{color:C.muted,fontSize:12}}>The archive could not be read. Missing data is not zero.</p>}
    <h3 style={{fontSize:15,color:C.ink,margin:'22px 0 5px'}}>Industry comparison</h3>
    <p style={{fontSize:12,color:C.muted,margin:'0 0 10px'}}>{industry||'Industry classification'} · Securities from the existing same-industry classification, not a claim of comparable business models. Values come from the stored screener snapshot; filing periods and coverage can differ.</p>
    {symbols.length<2?<p style={{fontSize:12,color:C.muted}}>No classified industry comparison available.</p>:compare.status==='ready'?<>
      <DataTable title="Same industry comparison" columns={['Metric',...compare.rows.map(r=>r.ticker)]} rows={[
        ...peerFields.map(([label,field,kind])=>[label,...compare.rows.map(r=>num(r[field],kind))]),
        ['Snapshot updated (UTC)',...compare.rows.map(r=>r.updatedAt?String(r.updatedAt).slice(0,10):'—')],
        ['Research',...compare.rows.map(r=><a style={{color:C.green}} href={'/ticker/'+encodeURIComponent(r.ticker)}>View {r.ticker}</a>)]
      ]}/>
      <a style={{fontSize:12,color:C.green,display:'inline-block',marginTop:8}} href={'/screener?ticker='+encodeURIComponent(key)}>Open these securities in the screener</a>
    </>:<button type="button" style={control} disabled={compare.status==='loading'} onClick={()=>load('compare')}>{compare.status==='loading'?'Loading…':compare.status==='error'?'Retry industry comparison':'Load industry comparison'}</button>}
    {compare.status==='error'&&<p role="status" style={{color:C.muted,fontSize:12}}>The comparison could not be loaded.</p>}
  </section>;
}
