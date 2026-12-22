import {resolveNextEarnings} from '../earnings-next.mjs';
import {filingDay} from './earnings-research.mjs';
// Only distinct, observed Item 2.02 dates; an amendment/duplicate does not create a reporting cycle.
export function estimateCalendar(rows,{now=Date.now()}={}){
  const grouped=new Map();for(const r of rows||[]){if(!r.ticker||!r.cik)continue;const day=filingDay({filedAt:r.filedAt});const event=String(r.reportDate||'').slice(0,10);if(!day)continue;const safe=/^\d{4}-\d{2}-\d{2}$/.test(event)&&event<=day?event:day;
    if(!grouped.has(r.ticker))grouped.set(r.ticker,{ticker:r.ticker,company:r.company||null,ciks:new Set(),dates:new Set()});const g=grouped.get(r.ticker);g.ciks.add(String(r.cik));g.dates.add(safe);}
  const out=[];for(const g of grouped.values()){if(g.ciks.size!==1||g.dates.size<4)continue;const next=resolveNextEarnings({announcements:[...g.dates].map(event=>({event})),now});if(next?.basis==='estimated')out.push({ticker:g.ticker,company:g.company,next});}
  return out.sort((a,b)=>a.next.date.localeCompare(b.next.date)||a.ticker.localeCompare(b.ticker));
}

// SEC submissions assert the exact ticker and CIK; don't use a different share class or invented fiscal dates.
export function estimateFromSubmission({ticker,company,cik,submission,now=Date.now()}){
  const identity=String(cik||'').replace(/^0+/,'');
  if(!identity||String(submission?.cik||'').replace(/^0+/,'')!==identity||!submission?.tickers?.includes(ticker))return null;
  const b=submission?.filings?.recent||{}, announcements=[];
  const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  for(let i=0;i<(b.form||[]).length;i++){
    if(b.form[i]!=='8-K'||!String(b.items?.[i]||'').split(',').map(s=>s.trim()).includes('2.02'))continue;
    const filed=b.filingDate?.[i],event=b.reportDate?.[i];
    if(!valid(filed)||Date.parse(filed)>now)continue;
    announcements.push(valid(event)&&event<=filed?event:filed);
  }
  const dates=[...new Set(announcements)];
  if(dates.length<4)return null;
  const next=resolveNextEarnings({announcements:dates.map(event=>({event})),now});
  return next?.basis==='estimated'?{ticker,company,next}:null;
}
