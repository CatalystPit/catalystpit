import { cache } from 'react';
import { notFound,permanentRedirect } from 'next/navigation';
import { pageMeta } from '../../../../../lib/seo';
import { stockPair,comparisonRows,comparisonIndexable } from '../../../../../lib/seo/universe-research.mjs';
import { getTickerSeoBundle } from '../../../../../lib/ticker-seo.server.mjs';
import { isIndexableTicker } from '../../../../../lib/ticker-seo-view.mjs';
import { readResearchDirectory } from '../../../../../lib/seo/universe-research.server.mjs';
import { tickerPath } from '../../../../../lib/ticker-symbol.mjs';
import CatalystLayout,{link,panel} from '../../../../catalysts/CatalystLayout';
export const revalidate=21600;
const load=cache(async(left,right)=>{
  const pair=stockPair(left,right);
  if(!pair)return null;
  const [a,b,directory]=await Promise.all([...pair.symbols.map(getTickerSeoBundle),readResearchDirectory()]);
  const bundles=[a,b],views=bundles.map(b=>b?.public);
  if(!views.every(v=>v?.identity?.companyName))return {pair,views,indexable:false,valid:false};
  return {pair,views,valid:true,indexable:!!comparisonIndexable(pair,views,directory,bundles.map(b=>isIndexableTicker(b.eligibility)))};
});
export async function generateMetadata({params}){
  const {left,right}=await params,r=await load(left,right);
  return pageMeta({title:r?.valid?r.pair.symbols.join(' vs ')+' stock comparison':'Stock comparison',description:r?.valid?'Compare '+r.views.map(v=>v.identity.companyName).join(' and ')+' with dated financials, recent filings and completed-session closes.':'Compare covered stock symbols.',path:r?.pair.path??'/research/compare',robots:{index:!!r?.indexable,follow:true}});
}
const cell={padding:'9px 10px',borderBottom:'1px solid var(--cp-border)',textAlign:'left',verticalAlign:'top'};
function format(value,type){
  if(type==='pct')return value.toLocaleString('en-US',{maximumFractionDigits:2})+'%';
  if(type==='money'||type==='usd')return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:type==='money'?'compact':'standard',maximumFractionDigits:2}).format(value);
  return value.toLocaleString('en-US',{maximumFractionDigits:2})+'×';
}
export default async function Pair({params}){
  const {left,right}=await params,r=await load(left,right);
  if(!r)notFound();
  if(left!==r.pair.symbols[0]||right!==r.pair.symbols[1])permanentRedirect(r.pair.path);
  if(!r.valid)return <CatalystLayout><h1>Comparison unavailable</h1><p>We could not verify a named research record for both stocks. <a style={link} href="/research/compare">Choose another pair</a>.</p></CatalystLayout>;
  const {views,pair}=r;
  const rows=comparisonRows(views);
  return <CatalystLayout><p><a href="/research/compare" style={link}>Compare other stocks</a> · <a href="/research/industries" style={link}>Browse industries</a></p>
    <h1>{pair.symbols.join(' vs ')}: stock comparison</h1>
    <p><a style={link} href={'/compare?symbols='+encodeURIComponent(pair.symbols.join(','))}>Open full comparison workspace: valuation multiples, historical returns, correlations and annual statements</a></p>
    <section style={panel}><div style={{overflowX:'auto'}}><table style={{width:'100%',minWidth:450,borderCollapse:'collapse',fontSize:14}}><thead><tr><th style={cell}>Metric</th>{views.map(v=><th key={v.symbol} style={cell}><a style={link} href={tickerPath(v.symbol)}>{v.identity.companyName} ({v.symbol})</a></th>)}</tr></thead><tbody>
      {['sector','industry'].map(k=><tr key={k}><th style={cell} scope="row">{k==='sector'?'Sector':'Industry'}</th>{views.map(v=><td key={v.symbol} style={cell}>{v.identity[k]||'Unavailable'}</td>)}</tr>)}
      {rows.map(row=><tr key={row.key}><th scope="row" style={cell}>{row.label}</th>{row.values.map((v,i)=><td key={views[i].symbol} style={cell}>{v?<>{format(v.value,row.format)}{v.date&&<small style={{display:'block'}}>{v.date}</small>}</>:'Unavailable'}</td>)}</tr>)}
    </tbody></table></div><p>Periods and coverage can differ. Unknown values are not zero. Market capitalization is shown only when the ticker research authority permits it. See each ticker for valuation history and source statements.</p></section>
    <h2>Ownership and disclosure evidence</h2><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))',gap:12}}>
      {views.map(v=><section key={v.symbol} style={panel}><h3>{v.symbol}</h3><p>{v.institutions?.holders!=null? v.institutions.holders.toLocaleString('en-US')+' reported 13F holders'+(v.institutions.asOfQuarter?' · quarter '+v.institutions.asOfQuarter: ' · reporting period unavailable')+'.':'13F holder count unavailable.'}</p>
        {v.insiders?.window&&<p>Form 4 records in {v.insiders.window.windowDays} days: {v.insiders.window.buys} purchases, {v.insiders.window.sells} sales, {v.insiders.window.other} other transactions. Latest filing: {v.insiders.window.latestFilingDate||'unavailable'}.</p>}
        {v.filings?.recent?.length?<ul>{v.filings.recent.slice(0,4).map((f,i)=><li key={i}>{f.items?.join(', ')||'SEC Form 8-K'} · {f.filedAt?.slice(0,10)||'date unavailable'} {f.filingUrl&&<a href={f.filingUrl} style={link}>SEC source</a>}</li>)}</ul>:<p>No recent filing rows available in this comparison.</p>}
        <p><a style={link} href={tickerPath(v.symbol)}>Full stock research and source evidence</a></p></section>)}
    </div><p>Comparison uses the same public completed-session and SEC financial data as each stock page. It is not a recommendation. <a style={link} href="/research/editorial-standards">Research methodology</a>.</p>
  </CatalystLayout>;
}
