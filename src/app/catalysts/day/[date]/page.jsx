import { notFound } from 'next/navigation';
import { pageMeta } from '../../../../lib/seo';
import { recentEventDossiers } from '../../../../lib/seo/catalyst-event.server.mjs';
import { eventsOnDate } from '../../../../lib/seo/catalyst-evidence.mjs';
import CatalystLayout, {link} from '../../CatalystLayout';
import EventList from '../../EventList';
export const revalidate = 900;
export function generateStaticParams() { return []; }
export async function generateMetadata({params}) {
  const date = (await params).date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  return {...pageMeta({title:'SEC stock catalysts filed '+date,description:'Market-wide material SEC filings on '+date+' UTC, with links to the original records.',path:'/catalysts/day/'+date}),robots:{index:false,follow:true}};
}
export default async function DayArchive({params}) {
  const day = (await params).date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) notFound();
  const events = eventsOnDate(await recentEventDossiers(),day);
  if (!events.length) notFound();
  return <CatalystLayout><nav><a style={link} href="/catalysts">Stock catalysts</a></nav>
    <h1>Material SEC filings — <time dateTime={day}>{day}</time> (UTC)</h1>
    <p>{events.length} qualifying filings across the market for this date. SEC source metadata and related issuer history are linked for each filing.</p>
    <EventList events={events}/>
  </CatalystLayout>;
}
