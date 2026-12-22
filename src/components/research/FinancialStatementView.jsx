'use client';
import { useState } from 'react';
import { C } from '../../lib/cp-shared';
import { secFilingIndex as filing } from '../../lib/sec/statement-links.mjs';
import { extraFinancialRatios } from '../../lib/research/research-workspace.mjs';
import { selectStatementTrend } from '../../lib/sec/statement-trends.mjs';

const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
const exact=new Intl.NumberFormat('en-US',{maximumSignificantDigits:15});
function format(v,row) {
  if (!Number.isFinite(v)) return '—';
  if (row.percent) return v.toFixed(2)+'%';
  if (row.multiple) return v.toFixed(2)+'×';
  if (row.perShare) return new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumSignificantDigits:6}).format(v);
  return compact.format(v);
}
const methodNames={same_period_ratio:'Exact-period ratio of the reported amounts',classified_debt_equity:'Sum of explicitly reported current and noncurrent long-term debt portions divided by parent equity (not total debt)',ending_balance_return:'Annual parent net income divided by ending balance × 100',cumulative_difference:'Difference of exact cumulative periods',subtract_ppe:'Operating cash flow less cash PP&E purchases',margin_percent:'Same-period income divided by reported revenue × 100',contract_revenue_ratio_percent:'Same-period income divided by customer-contract revenue × 100 (not necessarily total revenue)'};
function EvidenceValue({row,i,cik}) {
  const value=row.values[i],e=row.evidence?.[i];
  if (!Number.isFinite(value)) return <span style={{color:C.hint}}>—</span>;
  const color=value<0?C.red:C.ink;
  const text=format(value,row);
  if (!e?.sources?.length) return <span style={{color}}>{text}</span>;
  const source=e.sources[0],url=filing(cik,source.accn);
  if (e.method==='reported'&&url) return <a href={url} target="_blank" rel="noopener noreferrer"
    title={exact.format(value)+' '+source.unit+' · '+source.tag+' · '+(source.start?source.start+' to ':'')+source.end+' · filed '+source.filed+' · '+source.accn}
    aria-label={row.label+' '+text+', SEC filing '+source.accn} style={{color,textDecoration:'underline',textDecorationColor:C.border,textUnderlineOffset:3}}>{text}</a>;
  return <details style={{color,textAlign:'right'}}><summary style={{cursor:'pointer',listStyle:'none',textDecoration:'underline dotted',textUnderlineOffset:3}} title="Show calculation and sources">{text}<span style={{fontSize:9,color:C.dim}}> ⓘ</span></summary>
    <div style={{fontSize:11,fontWeight:400,marginTop:6,minWidth:170,whiteSpace:'normal',textAlign:'left',lineHeight:1.5}}>
      <div>{methodNames[e.method]||'Calculation'}: {exact.format(value)}{row.percent?'%':''}</div>
      {e.sources.map((s,j)=>{const href=filing(cik,s.accn);return <div key={j} style={{marginTop:4}}>
        {s.tag.split(':').at(-1)}: {exact.format(s.val)} {s.unit}<br/>{s.start?s.start+' → ':''}{s.end}
        {href&&<><br/><a href={href} target="_blank" rel="noopener noreferrer" style={{color:C.green}}>SEC filing · {s.filed}</a></>}
      </div>})}
    </div>
  </details>;
}
function StatementTable({title,section,cik,currency}) {
  if (!section?.rows?.length) return null;
  const pinned={position:'sticky',left:0,background:C.white,zIndex:1,boxShadow:'1px 0 0 '+C.border};
  return <section style={{marginTop:24}}>
    <h3 style={{fontSize:14,color:C.ink,margin:'0 0 8px',fontWeight:700}}>{title}</h3>
    <div role="region" tabIndex={0} aria-label={title+'; scroll horizontally for historical periods'} style={{overflowX:'auto',border:'1px solid '+C.border,borderRadius:8}}>
      <table style={{width:'100%',borderCollapse:'separate',borderSpacing:0,fontVariantNumeric:'tabular-nums'}}>
        <thead><tr><th scope="col" style={{...pinned,minWidth:148,maxWidth:180,padding:'10px 8px',textAlign:'left',fontSize:11,color:C.dim,borderBottom:'1px solid '+C.border}}>{(title==='Margins'||title==='Liquidity, debt & profitability')?'Ratio':currency+' · as reported'}</th>
          {section.columns.map(end=><th key={end} scope="col" style={{padding:'10px 8px',minWidth:100,textAlign:'right',whiteSpace:'nowrap',fontSize:11,color:C.muted,borderBottom:'1px solid '+C.border}}><time dateTime={end}>{end}</time></th>)}</tr></thead>
        <tbody>{section.rows.map(r=><tr key={r.key}>
          <th scope="row" style={{...pinned,padding:'10px 8px',fontWeight:500,textAlign:'left',fontSize:12,color:C.text,borderBottom:'1px solid '+C.surface,verticalAlign:'top'}}>{r.label}</th>
          {r.values.map((v,i)=><td key={i} style={{padding:'10px 8px',textAlign:'right',fontSize:12,fontWeight:600,whiteSpace:'nowrap',verticalAlign:'top',borderBottom:'1px solid '+C.surface}}><EvidenceValue row={r} i={i} cik={cik}/></td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
function Trend({periods,currency}) {
  const entries=[['income','revenue'],['income','contractRevenue'],['income','epsDiluted'],['income','epsBasic'],['income','gross'],['income','operating'],['income','net'],['cashflow','cfo'],['cashflow','fcf'],['balance','assets'],['balance','equity'],['ratios','operatingMargin'],['ratios','netMargin'],['ratios','operatingContractRatio'],['ratios','netContractRatio'],['analysis','historicalCurrentRatio'],['analysis','cashCurrentLiabilities'],['analysis','classifiedLongTermDebtEquity'],['analysis','netEndingAssets'],['analysis','netEndingEquity'],['analysis','fcfRevenue'],['analysis','fcfContractRevenue']]
    .map(([group,key])=>({group,row:periods[group]?.rows?.find(r=>r.key===key),columns:periods[group]?.columns})).filter(o=>o.row);
  const [chosen,setChosen]=useState('');
  const selected=selectStatementTrend(entries,chosen);
  if (!selected) return null;
  const {row,columns}=selected;
  const points=columns.map((end,i)=>({end,value:row.values[i]})).reverse();
  const max=Math.max(1,...points.map(p=>Math.abs(p.value||0)));
  const latest=points.at(-1);
  return <div style={{padding:12,border:'1px solid '+C.border,borderRadius:8,marginTop:12}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
      <div><div style={{fontWeight:700,fontSize:13,color:C.ink}}>Financial trends</div><div style={{fontSize:11,color:C.muted,marginTop:3}}>{latest?.end}: <strong style={{color:C.ink}}>{format(latest?.value,row)}{row.percent||row.multiple?'':row.perShare?' '+currency+'/share':' '+currency}</strong></div></div>
      <label style={{fontSize:12,color:C.muted}}>Metric{' '}<select value={row.key} onChange={e=>setChosen(e.target.value)} style={{maxWidth:'100%',border:'1px solid '+C.border,borderRadius:5,padding:'6px 8px',color:C.ink,background:C.white}}>{entries.map(o=><option key={o.row.key} value={o.row.key}>{o.row.label}</option>)}</select></label>
    </div>
    <div role="region" tabIndex={0} aria-label={row.label+' historical trend; scroll for all periods'} style={{overflowX:'auto',marginTop:10}}>
      <div style={{display:'grid',gridTemplateColumns:'repeat('+points.length+',minmax(70px,1fr))',gap:4,minWidth:points.length*74}}>
        {points.map(p=>{const has=Number.isFinite(p.value),height=has?Math.abs(p.value)/max*62:0;return <div key={p.end} style={{textAlign:'center',fontSize:10,color:C.muted}}>
          <div style={{height:64,display:'flex',alignItems:'flex-end',justifyContent:'center',borderBottom:'1px solid '+C.border}}>
            {has&&p.value>0&&<div style={{height,width:'58%',background:C.green,borderRadius:'3px 3px 0 0'}}/>}
          </div>
          <div style={{height:64,display:'flex',justifyContent:'center',alignItems:'flex-start'}}>
            {has&&p.value<0&&<div style={{height,width:'58%',background:C.red,borderRadius:'0 0 3px 3px'}}/>}
            {has&&p.value===0&&<span style={{color:C.ink}}>0</span>}
            {!has&&<span>—</span>}
          </div>
          <strong style={{color:C.ink}}>{format(p.value,row)}</strong><div><time dateTime={p.end}>{p.end}</time></div>
        </div>})}
      </div>
    </div>
  </div>;
}
export default function FinancialStatementView({data,mode,earningsOnly=false}) {
  const base=data[mode]||{},periods=earningsOnly?{income:base.income&&{...base.income,rows:(base.income.rows||[]).filter(r=>['revenue','contractRevenue','net','epsBasic','epsDiluted'].includes(r.key))}}:{...base,analysis:extraFinancialRatios(base,mode)},currency=data.currency||'Reported currency';
  const has=Object.values(periods).some(s=>s?.rows?.length);
  return <div style={{minWidth:0,maxWidth:'100%'}}>
    <div style={{fontSize:12,color:C.muted,marginTop:10,lineHeight:1.5}}>{mode==='annual'?'Up to 10 fiscal years':'Up to 12 fiscal quarters'} · {currency} · Exact period-end dates. Select an underlined figure to inspect its filing or calculation.</div>
    {data.meta?.stale&&<div role="status" style={{fontSize:12,color:C.muted,marginTop:8}}>SEC refresh unavailable. Showing the retained statement snapshot from {data.meta.fetchedAt?.slice(0,10)}.</div>}
    {!has?<p style={{fontSize:13,color:C.muted}}>No verified {mode} statements available in the selected reporting currency.</p>:<>
      <Trend key={mode} periods={periods} currency={currency}/>
      <StatementTable title="Income statement" section={periods.income} cik={data.cik} currency={currency}/>
      <StatementTable title="Margins" section={periods.ratios} cik={data.cik} currency={currency}/>
      <StatementTable title="Liquidity, debt & profitability" section={periods.analysis} cik={data.cik} currency={currency}/>
      <StatementTable title="Balance sheet" section={periods.balance} cik={data.cik} currency={currency}/>
      <StatementTable title="Cash flow" section={periods.cashflow} cik={data.cik} currency={currency}/>
    </>}
    <p style={{fontSize:11,color:C.dim,lineHeight:1.6,marginTop:16}}>SEC EDGAR CompanyFacts · {data.taxonomy==='ifrs-full'?'IFRS':'US GAAP'}. Amounts use the reporting currency, not converted USD. Customer-contract revenue is shown separately from broad reported revenue; explicit ratios using contract revenue are not standardized company-wide margins. Historical values may reflect later restatements. Quarterly totals are reported discrete quarters or differences of compatible cumulative periods; EPS is never differenced. Free cash flow is defined here as operating cash flow minus cash PP&E purchases. Missing or ambiguous evidence is withheld. Not every filed line item is available in standardized XBRL.</p>
  </div>;
}

