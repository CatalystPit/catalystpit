import { pageMeta } from '../../lib/seo';
import { loadRecentEarnings } from '../../lib/home-discovery.mjs';
import {loadEconomicCalendar} from '../../lib/research/economic-calendar.server';
import {loadEstimatedCalendar} from '../../lib/research/earnings-calendar.server';
import RoomChrome from '../../components/RoomChrome';
import EarningsResearch from './EarningsResearch';
export const metadata=pageMeta({title:'Economic & Earnings Calendar | Stock Earnings Research',description:'Explore recently filed earnings releases, SEC-reported quarterly and annual EPS and revenue, and clearly labeled ticker-specific estimated reporting dates.',path:'/earnings-calendar'});
export const revalidate=7200;
export default async function EarningsCalendarPage(){
  const [rows,economic,estimates]=await Promise.all([loadRecentEarnings({limit:100,days:14}).catch(()=>null),loadEconomicCalendar().catch(()=>null),loadEstimatedCalendar().catch(()=>null)]);
  return <RoomChrome active="Earnings"><EarningsResearch rows={rows} economic={economic} estimates={estimates}/></RoomChrome>;
}

