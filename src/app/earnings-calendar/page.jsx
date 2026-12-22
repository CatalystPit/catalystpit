import { pageMeta } from '../../lib/seo';
import { loadRecentEarnings } from '../../lib/home-discovery.mjs';
import RoomChrome from '../../components/RoomChrome';
import EarningsResearch from './EarningsResearch';
export const metadata=pageMeta({title:'Earnings Calendar & Stock Earnings Research',description:'Explore recently filed earnings releases, SEC-reported quarterly and annual EPS and revenue, and clearly labeled ticker-specific estimated reporting dates.',path:'/earnings-calendar'});
export const revalidate=7200;
export default async function EarningsCalendarPage(){
  const rows=await loadRecentEarnings({limit:100,days:14}).catch(()=>null);
  return <RoomChrome active="Earnings"><EarningsResearch rows={rows}/></RoomChrome>;
}
