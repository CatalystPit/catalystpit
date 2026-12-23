import { pageMeta } from '../../lib/seo';
import { recentEventDossiers } from '../../lib/seo/catalyst-event.server.mjs';
import { eventTitle, stockResearchPath } from '../../lib/seo/catalyst-evidence.mjs';
import CatalystLayout, {link,panel} from './CatalystLayout';

export const revalidate = 900;
export const metadata = pageMeta({title:'Stock catalysts today: material SEC filings',description:'Market-wide material SEC filing research by issuer, reporting date, event type and official document. Follow current earnings, acquisitions, financing and other disclosures.',path:'/catalysts'});
export default async function CatalystHub() {
  const events = await recentEventDossiers();
  const recent = events.filter(e => Date.parse(e.filedAt)>=Date.now()-7*86400000);
  return <CatalystLayout>
    <h1>Stock catalysts: recent material SEC filings</h1>
    <p>Follow disclosures across the entire covered market. Each filing is linked to its original SEC evidence, with reported item codes and prior disclosures where available.</p>
    <p><a style={link} href="/filings/material-8k">Material filing tracker</a> · <a style={link} href="/news">Market news</a> · <a style={link} href="/research">Original research</a> · <a style={link} href="/research/editorial-standards">Methodology and editorial standards</a></p>
    <h2>Last seven days</h2>
    {recent.length ? <ul style={{listStyle:'none',padding:0}}>{recent.map(e=><li key={e.accession} style={panel}>
      <a style={{...link,fontWeight:700}} href={e.path}>{eventTitle(e)}</a>
      <div><a style={link} href={stockResearchPath(e)}>{e.symbol} stock research</a> · <a style={link} href={e.source}>Original SEC document</a></div>
      <div>Report date <time dateTime={e.reportDate}>{e.reportDate}</time> · {e.priorCount} prior material filings found in the preceding 30 days.</div>
    </li>)}</ul> : <p>No qualifying filings available in this window. Consult the <a style={link} href="/filings/material-8k">filing tracker</a> for the broader stream.</p>}
    <p><a style={link} href="/sitemap-events.xml">Thirty-day research discovery index</a></p>
  </CatalystLayout>;
}
