import {resolveNextEarnings} from '../earnings-next.mjs';
import {filingDay} from './earnings-research.mjs';
// Only distinct, observed Item 2.02 dates; an amendment/duplicate does not create a reporting cycle.
export function estimateCalendar(rows,{now=Date.now()}={}){
  const grouped=new Map();for(const r of rows||[]){if(!r.ticker||!r.cik)continue;const day=filingDay({filedAt:r.filedAt});const event=String(r.reportDate||'').slice(0,10);if(!day)continue;const safe=/^\d{4}-\d{2}-\d{2}$/.test(event)&&event<=day?event:day;
    if(!grouped.has(r.ticker))grouped.set(r.ticker,{ticker:r.ticker,company:r.company||null,ciks:new Set(),dates:new Set()});const g=grouped.get(r.ticker);g.ciks.add(String(r.cik));g.dates.add(safe);}
  const out=[];for(const g of grouped.values()){if(g.ciks.size!==1||g.dates.size<4)continue;const next=resolveNextEarnings({announcements:[...g.dates].map(event=>({event})),now});if(next?.basis==='estimated')out.push({ticker:g.ticker,company:g.company,next});}
  return out.sort((a,b)=>a.next.date.localeCompare(b.next.date)||a.ticker.localeCompare(b.ticker));
}
