import { pageMeta } from '../../lib/seo';
import { recentEventDossiers } from '../../lib/seo/catalyst-event.server.mjs';
import { eventDateGroups } from '../../lib/seo/catalyst-evidence.mjs';
import EventList from './EventList';
import CatalystLayout, {link} from './CatalystLayout';

export const revalidate = 900;
export const metadata = pageMeta({title:'Stock catalysts today: material SEC filings',description:'Market-wide material SEC filing research by issuer, reporting date, event type and official document. Follow current earnings, acquisitions, financing and other disclosures.',path:'/catalysts'});
export default async function CatalystHub() {
  const events = await recentEventDossiers();
  const recent = events.filter(e => Date.parse(e.filedAt)>=Date.now()-7*86400000);
  return <CatalystLayout>
    <h1>Stock catalysts: recent material SEC filings</h1>
    <p>Follow disclosures across the entire covered market. Each filing is linked to its original SEC evidence, with reported item codes and prior disclosures where available.</p>
    <p><a style={link} href="/filings/material-8k">Material filing tracker</a> · <a style={link} href="/news">Market news</a> · <a style={link} href="/research">Original research</a> · <a style={link} href="/research/editorial-standards">Methodology and editorial standards</a></p>
    <p><a style={link} href="/research/catalyst-monitor">Cross-source catalyst monitor</a> · <a style={link} href="/research/market-intelligence">Market-wide disclosure statistics</a></p>
    <h2>Latest filing research</h2>
    <p>{recent.length.toLocaleString('en-US')} qualifying filings in the last seven days. The latest 40 are shown here; every filing is available under its date below.</p>
    <EventList events={recent.slice(0,40)}/>
    <h2>Browse every filing by date (UTC)</h2>
    <ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8,listStyle:'none',padding:0}}>
      {eventDateGroups(events).map(({day,count})=><li key={day}><a href={'/catalysts/day/'+day} style={link}>{day} ({count})</a></li>)}
    </ul>
    <p><a style={link} href="/sitemap-events.xml">Thirty-day research discovery index</a></p>
  </CatalystLayout>;
}
