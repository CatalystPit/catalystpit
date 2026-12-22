'use client';
import { useMemo,useState } from 'react';
import { C } from '../lib/cp-shared';
import { matches,orderRows } from '../lib/research/market-research.mjs';
export const researchButton={font:'inherit',fontSize:13,minHeight:40,padding:'8px 12px',border:'1px solid '+C.border,borderRadius:6,background:C.white,color:C.ink,cursor:'pointer'};
export const researchCard={background:C.white,border:'1px solid '+C.border,borderRadius:10,padding:14,minWidth:0};
export function ResearchFrame({title,subtitle,children,links}){
  return <main style={{maxWidth:1500,margin:'0 auto',padding:'16px clamp(12px,2vw,24px)',display:'grid',gap:14,minWidth:0}}>
    <header style={{display:'flex',gap:12,alignItems:'center',justifyContent:'space-between',flexWrap:'wrap'}}>
      <div><h1 style={{fontSize:'clamp(26px,4vw,40px)',lineHeight:1.15,margin:'0 0 6px'}}>{title}</h1><p style={{color:C.muted,fontSize:14,margin:0,maxWidth:780}}>{subtitle}</p></div>{links}
    </header>{children}
  </main>;
}
export function ResearchBoard({rows,columns,defaultSort,filter,actions,caption,initialSize=50}){
  const [q,setQ]=useState(''),[sort,setSort]=useState(defaultSort),[dir,setDir]=useState('desc'),[page,setPage]=useState(0);
  const filtered=useMemo(()=>orderRows((rows??[]).filter(r=>matches(r,q)&&(!filter||filter(r))),sort,dir),[rows,q,sort,dir,filter]);
  const totalPages=Math.max(1,Math.ceil(filtered.length/initialSize)),current=Math.min(page,totalPages-1);
  return <section style={researchCard} aria-label={caption}>
    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:12}}>
      <input aria-label="Filter by symbol or name" placeholder="Filter symbol or name" style={{...researchButton,fontSize:16,maxWidth:'100%'}} value={q} onChange={e=>{setQ(e.target.value);setPage(0)}}/>
      <span style={{fontSize:12,color:C.muted}}>{filtered.length.toLocaleString()} securities</span>
      <label style={{fontSize:12,marginLeft:'auto'}}>Sort <select style={researchButton} value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}} aria-label="Sort research results">{columns.map(c=><option key={c.key} value={c.key}>{c.title}</option>)}</select></label>
      <button style={researchButton} onClick={()=>{setDir(d=>d==='asc'?'desc':'asc');setPage(0)}}>{dir==='asc'?'Ascending ↑':'Descending ↓'}</button>
    </div>
    {rows===null?<p role="status">Data temporarily unavailable.</p>:!filtered.length?<p>No matching securities.</p>:<div role="region" aria-label={caption+'; scroll for all columns'} tabIndex={0} style={{overflowX:'auto'}}>
      <table style={{borderCollapse:'collapse',width:'100%',fontSize:13,whiteSpace:'nowrap'}}>
        <thead><tr>{columns.map(c=><th key={c.key} scope="col" aria-sort={sort===c.key?(dir==='asc'?'ascending':'descending'):'none'} style={{textAlign:c.align??'left',padding:9,borderBottom:'1px solid '+C.border}}><button style={{...researchButton,border:0,minHeight:30,padding:0,fontWeight:700}} onClick={()=>{if(sort===c.key)setDir(d=>d==='asc'?'desc':'asc');else{setSort(c.key);setDir('desc')}setPage(0)}}>{c.title}{sort===c.key?(dir==='asc'?' ↑':' ↓'):''}</button></th>)}{actions&&<th scope="col">Research</th>}</tr></thead>
        <tbody>{filtered.slice(current*initialSize,(current+1)*initialSize).map(r=><tr key={r.ticker}>{columns.map(c=><td key={c.key} style={{textAlign:c.align??'left',padding:9,borderBottom:'1px solid '+C.border}}>{c.render?c.render(r):r[c.key]??'—'}</td>)}{actions&&<td style={{padding:9,borderBottom:'1px solid '+C.border}}>{actions(r)}</td>}</tr>)}</tbody>
      </table>
    </div>}
    {totalPages>1&&<div style={{display:'flex',alignItems:'center',gap:12,justifyContent:'center',marginTop:12}}><button style={researchButton} disabled={!current} onClick={()=>setPage(current-1)}>Previous</button><span>Page {current+1} of {totalPages}</span><button style={researchButton} disabled={current+1>=totalPages} onClick={()=>setPage(current+1)}>Next</button></div>}
  </section>;
}
