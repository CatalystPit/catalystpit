import { cache } from 'react';
import { notFound } from 'next/navigation';
import { pageMeta } from '../../../../lib/seo';
import { readResearchDirectory } from '../../../../lib/seo/universe-research.server.mjs';
import { recentEventDossiers } from '../../../../lib/seo/catalyst-event.server.mjs';
import { tickerPath } from '../../../../lib/ticker-symbol.mjs';
import CatalystLayout,{link,panel} from '../../../catalysts/CatalystLayout';
export const revalidate=3600;
const getCohort=cache(async slug=>{
  const directory=await readResearchDirectory();
  return {directory,cohort:directory?.cohorts.find(c=>c.slug===slug)};
});
export async function generateMetadata({params}){
  const {slug}=await params,{cohort:c}=await getCohort(slug);
  return pageMeta({title:c?c.label+' '+c.kind+' stocks and research':'Stock classification',description:c?'Explore '+c.stocks.length+' classified stocks, company research links and recent SEC disclosures.':'Stock classification research',path:'/research/industries/'+encodeURIComponent(slug),robots:{index:!!c?.indexable,follow:true}});
}
export default async function Cohort({params}){
  const {slug}=await params,{directory,cohort:c}=await getCohort(slug);
  if(!directory)return <CatalystLayout><h1>Stock classification temporarily unavailable</h1><a style={link} href="/research/industries">Sector and industry directory</a></CatalystLayout>;
  if(!c)notFound();
  const universe=new Set(c.stocks.map(s=>s.symbol));
  let events=null;
  try{const all=await recentEventDossiers();if(all.length)events=all.filter(e=>universe.has(e.symbol));}catch{}
  const sectors=new Map();
  for(const s of c.stocks){const label=s[c.kind==='sector'?'industry':'sector'];if(label)sectors.set(label,(sectors.get(label)||0)+1);}
  const otherKind=c.kind==='sector'?'industry':'sector';
  return <CatalystLayout><p><a style={link} href="/research/industries">All sectors and industries</a></p>
    <h1>{c.label}: {c.kind} stocks and research</h1><p>{c.stocks.length.toLocaleString('en-US')} named stock symbols in this classification. Classifications describe company businesses and do not imply equivalent investments.</p>
    {events?<section style={panel}><h2>Recent material SEC disclosures</h2><p>{events.length} verified filings across {new Set(events.map(e=>e.symbol)).size} stock symbols in the available rolling 30-day filing catalogue.</p>
      {events.length>0?<ul>{events.slice(0,12).map(e=><li key={e.accession}><a style={link} href={tickerPath(e.symbol)}>{e.symbol}</a> — {e.topics.map(t=>t.label).join('; ')} · {e.filedAt.slice(0,10)} · <a style={link} href={e.source}>SEC filing</a></li>)}</ul>:<p>No qualifying filings for this group in the available catalogue.</p>}
      <p><a style={link} href="/catalysts">Market-wide filing catalogue</a></p>
    </section>:<p>Recent disclosure data is temporarily unavailable.</p>}
    {sectors.size>0&&<section style={panel}><h2>{c.kind==='sector'?'Industries represented':'Sectors represented'}</h2><ul>
      {[...sectors].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([label,count])=>{const other=directory.cohorts.find(g=>g.kind===otherKind&&g.label.toLowerCase()===label.toLowerCase());return <li key={label}>{other?<a style={link} href={other.path}>{label}</a>:label} — {count}</li>;})}
    </ul></section>}
    <p>{c.pair&&<><a style={link} href={c.pair.path}>Compare {c.pair.symbols.join(' and ')}</a> · </>}<a style={link} href="/research/compare">Compare any two covered stocks</a></p>
    <section style={panel}><h2>All {c.label} stocks in the directory</h2><ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:8,paddingLeft:20}}>
      {c.stocks.map(s=><li key={s.symbol}><a href={s.href} style={link}>{s.symbol} — {s.name}</a></li>)}</ul></section>
    <p>Source: existing named security master and screener classification. The list counts securities, not distinct companies. SEC data is limited to the ingested, verified filing catalogue. Missing classifications are not guessed. <a style={link} href="/research/editorial-standards">Methodology</a>.</p>
  </CatalystLayout>;
}
