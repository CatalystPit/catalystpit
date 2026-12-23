import { cache } from 'react';
import { notFound } from 'next/navigation';
import { pageMeta } from '../../../../lib/seo';
import { readFilingDataset } from '../../../../lib/seo/growth-assets.server.mjs';
import { tickerPath } from '../../../../lib/ticker-symbol.mjs';
import CatalystLayout,{link,panel} from '../../../catalysts/CatalystLayout';
export const revalidate=900;
const load=cache(async code=>{const d=await readFilingDataset();return {d,t:d?.topics.find(t=>t.code===code)};});
export async function generateMetadata({params}){
  const {code}=await params,{t}=await load(code);
  return pageMeta({path:'/research/catalyst-topics/'+encodeURIComponent(code),title:t?t.label+' — SEC Form 8-K filings':'SEC filing topic',description:t?'Research '+t.rows.length+' recent material filings under SEC Form 8-K Item '+code+', with company links and original SEC documents.':'SEC filing research',robots:{index:!!t&&t.issuers>=3,follow:true}});
}
export default async function Topic({params}){
  const {code}=await params;if(!/^\d\.\d{2}$/.test(code))notFound();
  const {d,t}=await load(code);if(d&&!t)notFound();
  return <CatalystLayout><p><a style={link} href="/research/catalyst-topics">All SEC filing topics</a></p><h1>{t?t.label:'SEC filing topic'}</h1>
    {t?<><p>Form 8-K Item {code}: {t.rows.length} unique filing accessions from {t.issuers} SEC issuers in the recent catalog. A reported item does not establish price causality or the completion of a transaction.</p><section style={panel}><h2>Latest observed filings</h2><ul style={{paddingLeft:24}}>{t.rows.map(r=><li key={r.accession} style={{padding:'8px 0'}}><a style={link} href={tickerPath(r.symbol)}>{r.symbol} — {r.company}</a> · Filed {r.filedAt.slice(0,10)} UTC · Report date {r.reportDate} · <a style={link} href={r.path}>Filing dossier</a> · <a style={link} href={r.source}>Original SEC document</a></li>)}</ul></section></>:<p>Filing data is temporarily unavailable.</p>}
    <p><a style={link} href="/research/data">Download original dataset</a> · <a style={link} href="/research/catalyst-monitor">Other catalyst sources</a></p>
  </CatalystLayout>;
}
