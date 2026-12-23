import {licensedFetch} from '../licensing/providers.mjs';
import {ECONOMIC_SOURCES,parseBlsCalendar,parseBeaCalendar,fedMeetings,easternDay} from './economic-calendar.mjs';
import {blsSnapshot,BLS_SNAPSHOT_VERIFIED} from './bls-snapshot.mjs';
// Existing public page ISR + Next fetch cache, no vendor keys, cron or database writes.
async function read(url){const response=await licensedFetch(url,{redirect:'error',next:{revalidate:21600},signal:AbortSignal.timeout(8000),headers:{'User-Agent':'CatalystPit economic calendar contact@catalystpit.com'}});if(!response.ok)throw Error('Source unavailable');const body=await response.text();if(body.length>3000000)throw Error('Source too large');return body;}
export async function loadEconomicCalendar(now=Date.now()){
  const today=easternDay(now),year=Number(today.slice(0,4));
  const requests=[['BLS',read(ECONOMIC_SOURCES.BLS).then(parseBlsCalendar)],['BEA current year',read(ECONOMIC_SOURCES.BEA+'?full=1').then(t=>parseBeaCalendar(t,year))],['BEA next year',read(ECONOMIC_SOURCES.BEA+'/next-year').then(t=>parseBeaCalendar(t,year+1))]];
  const settled=await Promise.allSettled(requests.map(x=>x[1]));
  const fallback=settled[0].status!=='fulfilled';
  return {today,events:[...fedMeetings(),...(fallback?blsSnapshot():[]),...settled.flatMap(s=>s.status==='fulfilled'?s.value:[])],sources:requests.map(([source],i)=>({source,available:settled[i].status==='fulfilled',...(i===0&&fallback?{snapshot:BLS_SNAPSHOT_VERIFIED}: {})}))};
}
