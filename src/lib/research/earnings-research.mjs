// Display SEC announcement cadence without converting a passed estimate into an observation.
export function earningsTiming(next) {
  if (!next?.date || !/^\d{4}-\d{2}-\d{2}$/.test(next.date)) return {label:'Unavailable',detail:'No reliable reporting cadence available.'};
  if (next.basis==='confirmed' && next.method==='sec-8k-item-202')
    return {label:'Reported '+next.date,detail:'SEC Form 8-K Item 2.02 already filed.'};
  if (next.basis==='confirmed' && next.method==='licensed-calendar')
    return {label:'Confirmed '+next.date,detail:'Confirmed scheduled date.'};
  if (next.basis!=='estimated') return {label:'Unavailable',detail:'No reliable reporting cadence available.'};
  return {label:(next.imminent?'Due / estimate passed · ':'Estimated · ')+next.date,
    detail:(next.series==='item-2.02'?'Based on prior earnings releases.':'Based on prior periodic filings; results may be announced earlier.')+' Not a confirmed schedule.'};
}
// SEC submission date in New York, not the fiscal period date or the UTC day.
const eastern = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
export function filingDay(row) {
  const ms=Date.parse(row?.filedAt); if(!Number.isFinite(ms))return null;
  const parts=Object.fromEntries(eastern.formatToParts(ms).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
export function earningsFilings(rows,query='',day='all') {
  const q=query.trim().toLowerCase();
  return (rows||[]).filter(r=>(day==='all'||filingDay(r)===day)&&[r.ticker,r.company].some(v=>String(v||'').toLowerCase().includes(q)));
}
