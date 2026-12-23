import { pageMeta } from '../../../lib/seo';
import { readFilingDataset } from '../../../lib/seo/growth-assets.server.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const revalidate=900;
const path='/research/catalyst-topics',title='Stock catalysts by SEC filing topic';
export async function generateMetadata(){
  const d=await readFilingDataset();
  return pageMeta({path,title,description:'Find recent earnings results, acquisitions, financing and other material company disclosures by SEC Form 8-K item.',robots:{index:!!d,follow:true}});
}
export default async function Topics(){
  const d=await readFilingDataset();
  return <CatalystLayout><h1>{title}</h1><p>Explore material SEC Form 8-K disclosures across all covered issuers, classified by the actual reported item code. A filing is evidence of a disclosure, not proof that it caused a price movement.</p>
  {d?<section style={panel}><h2>Recent material disclosures</h2><p>{d.rows.length.toLocaleString('en-US')} unique accessions from {d.issuers.toLocaleString('en-US')} SEC issuers; observed {d.earliest.slice(0,10)} to {d.latest.slice(0,10)} UTC. One filing can appear under more than one topic.</p><ul style={{paddingLeft:24}}>{d.topics.map(t=><li key={t.code}><a style={link} href={path+'/'+t.code}>Item {t.code} — {t.label}</a> · {t.rows.length} filings, {t.issuers} issuers</li>)}</ul></section>:<p>Filing data is temporarily unavailable.</p>}
  <p><a style={link} href="/research/data">Download and cite this dataset</a> · <a style={link} href="/research/catalyst-monitor">Cross-source catalyst monitor</a> · <a style={link} href="/insiders">Insider buying and selling</a> · <a style={link} href="/politicians">Congress trades</a> · <a style={link} href="/institutions">Institutional holdings</a> · <a style={link} href="/earnings-calendar">Earnings calendar</a> · <a style={link} href="/scan">Market movers</a></p>
  </CatalystLayout>;
}
