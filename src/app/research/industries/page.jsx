import { pageMeta } from '../../../lib/seo';
import { readResearchDirectory } from '../../../lib/seo/universe-research.server.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const revalidate=21600;
const path='/research/industries';
const title='Stock market sectors and industries';
const description='Browse all available stock classifications and research individual companies, sector groups, industry peers and verified disclosures.';
export async function generateMetadata(){
  const d=await readResearchDirectory();
  return pageMeta({path,title,description,...(!d?{robots:{index:false,follow:true}}:{})});
}
export default async function Industries(){
  const d=await readResearchDirectory();
  return <CatalystLayout><h1>{title}</h1>
    <p>Research stocks by the existing company sector and industry classifications. All named operating-company equities in the screener (common stocks and ADRs) are eligible, not only the most traded symbols.</p>
    {d?<><p>{d.classifiedCount.toLocaleString('en-US')} of {d.stockCount.toLocaleString('en-US')} named screener stocks have a usable sector or industry classification. Stocks without verified classification are also linked below and remain available in the <a style={link} href="/screener">stock screener</a>.</p>
      {['sector','industry'].map(kind=><section key={kind} style={panel}><h2>{kind==='sector'?'Sectors':'Industries'}</h2>
        <ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:8,paddingLeft:20}}>
          {d.cohorts.filter(c=>c.kind===kind).map(c=><li key={c.slug}><a style={link} href={c.path}>{c.label}</a> — {c.stocks.length.toLocaleString('en-US')} stocks</li>)}
        </ul></section>)}
      {d.unclassifiedStocks.length>0&&<section style={panel}><h2>Stocks without a verified sector or industry</h2><p>These {d.unclassifiedStocks.length.toLocaleString('en-US')} named equities have individual research pages, but no usable classification. Their businesses are not guessed.</p><details><summary style={{cursor:'pointer',color:'var(--cp-green)'}}>Browse all unclassified equities</summary><ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:8,paddingLeft:20}}>{d.unclassifiedStocks.map(s=><li key={s.symbol}><a href={s.href} style={link}>{s.symbol} — {s.name}</a></li>)}</ul></details></section>}
    </>:<p>Classification data is temporarily unavailable; no empty universe is inferred.</p>}
    <p><a style={link} href="/research/compare">Compare two stocks</a> · <a style={link} href="/research/historical-disclosures">Historical SEC disclosure study</a> · <a style={link} href="/research">Research home</a></p>
  </CatalystLayout>;
}
