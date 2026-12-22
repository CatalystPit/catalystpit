// Official US release schedules. Never infer a release time, forecast or actual value.
export const ECONOMIC_SOURCES = Object.freeze({
  BLS:'https://www.bls.gov/schedule/news_release/bls.ics',
  BEA:'https://www.bea.gov/news/schedule',
  FED:'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
});
const eastern = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function parts(ms){const p=Object.fromEntries(eastern.formatToParts(ms).map(x=>[x.type,x.value]));return {day:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`};}
export const easternDay=ms=>parts(ms).day;
function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function timeValue(s){return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);}
function category(title){if(/consumer price|producer price|import and export price|personal income and outlays/i.test(title))return 'Inflation';if(/employment|unemployment|job openings|labor|labour|earnings|productivity/i.test(title))return 'Labor';if(/GDP|gross domestic product|corporate profits|trade|investment/i.test(title))return 'Growth & trade';return 'Other';}
const decodeICS=s=>String(s||'').replace(/\\[nN]/g,' ').replace(/\\([,;\\])/g,'$1').trim();
function dateOfICS(line){
  const [key,...rest]=line.split(':');const value=rest.join(':');const m=value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);if(!m)return null;
  const day=`${m[1]}-${m[2]}-${m[3]}`;if(!validDay(day))return null;
  if(!m[4])return {day,time:null};
  const time=`${m[4]}:${m[5]}`;if(!timeValue(time)||Number(m[6])>59)return null;
  if(m[7])return parts(Date.parse(`${day}T${time}:${m[6]}Z`));
  // BLS uses an explicit Eastern tzid (or a floating time on its Eastern release schedule).
  const zone=key.match(/TZID="?([^;"]+)/i)?.[1];if(zone&&!/^(America\/New_York|US\/Eastern|Eastern Standard Time)$/i.test(zone))return null;
  return {day,time};
}
function normalize(events){const by=new Map();for(const e of events)if(validDay(e.day)&&e.title&&(!e.time||timeValue(e.time)))by.set(`${e.source}|${e.day}|${e.time||''}|${e.title}`,e);return [...by.values()].sort((a,b)=>a.day.localeCompare(b.day)||(a.time||'').localeCompare(b.time||'')||a.title.localeCompare(b.title));}
export function parseBlsCalendar(ics){
  const text=String(ics||'').replace(/\r?\n[ \t]/g,'');if(!/BEGIN:VCALENDAR/i.test(text))throw Error('Invalid BLS calendar');
  const events=[];for(const match of text.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)\r?\nEND:VEVENT/gi)){
    const lines=match[1].split(/\r?\n/);if(lines.some(l=>/^STATUS:CANCELLED$/i.test(l)))continue;
    const dt=lines.find(l=>/^DTSTART[;:]/i.test(l));const start=dt&&dateOfICS(dt);const title=decodeICS(lines.find(l=>/^SUMMARY[;:]/i.test(l))?.split(':').slice(1).join(':'));
    if(!start||!title||title.length>500)continue;
    events.push({...start,title,category:category(title),source:'BLS',url:ECONOMIC_SOURCES.BLS,status:'Published schedule'});
  }
  if(!events.length)throw Error('BLS calendar contains no readable events');return normalize(events);
}
const months='January February March April May June July August September October November December'.split(' ');
const plain=s=>String(s).replace(/<br\s*\/?\s*>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
// BEA publishes an HTML table headed by the calendar year; never derive the year from reference periods.
export function parseBeaCalendar(html,year){
  if(!Number.isInteger(year)||year<2000||year>2100)throw Error('Invalid schedule year');
  const text=String(html||'');if(!new RegExp(`Year\\s+${year}\\b`,'i').test(plain(text)))throw Error('BEA schedule year not found');
  const events=[];for(const row of text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const cells=[...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>plain(m[1]));if(cells.length<2)continue;
    const m=cells[0].match(/^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)$/i);if(!m)continue;
    const mo=months.findIndex(x=>x.toLowerCase()===m[1].toLowerCase())+1,h=Number(m[3]);if(h<1||h>12)continue;
    const day=`${year}-${String(mo).padStart(2,'0')}-${m[2].padStart(2,'0')}`,time=`${String(h%12+(m[5].toUpperCase()==='PM'?12:0)).padStart(2,'0')}:${m[4]}`;
    const title=(cells.length>=3?cells[2]:cells[1]);if(!title||title.length>500)continue;
    events.push({day,time,title,category:category(title),source:'BEA',url:ECONOMIC_SOURCES.BEA,status:'Published schedule'});
  }
  if(!events.length)throw Error('BEA calendar contains no readable events');return normalize(events);
}
// Verified Fed calendar, last updated Dec 9 2026. Deliberately tentative, including the revised Nov
// 2027 meeting; do not assume 2pm decision times or invent future meetings beyond the official list.
export const FED_VERIFIED_ON='2026-12-22';
const fedDates=[['2027-01-26','2027-01-27'],['2027-03-16','2027-03-17'],['2027-04-27','2027-04-28'],['2027-06-08','2027-06-09'],['2027-07-27','2027-07-28'],['2027-09-14','2027-09-15'],['2027-10-26','2027-10-27'],['2027-11-16','2027-11-17'],['2028-01-25','2028-01-26']];
export function fedMeetings(){return fedDates.map(([start,day])=>({day,time:null,title:`FOMC meeting (${start} to ${day})${day==='2027-10-27'?' — monetary policy strategy meeting':''}`,category:'Monetary policy',source:'FED',url:ECONOMIC_SOURCES.FED,status:'Tentative official date',verifiedOn:FED_VERIFIED_ON}));}
export function calendarWindow(events,{from,days=30,source='all',category='all',query=''}={}){
  if(!validDay(from)||![7,14,30,90].includes(days))return [];
  const to=new Date(Date.parse(from)+days*86400000).toISOString().slice(0,10),q=query.trim().toLowerCase();
  return normalize(events||[]).filter(e=>e.day>=from&&e.day<to&&(source==='all'||e.source===source)&&(category==='all'||e.category===category)&&(!q||e.title.toLowerCase().includes(q)));
}
