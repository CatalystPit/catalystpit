/** Original aggregate of verified SEC accession-level dossiers; no raw vendor data. */
const DAY=86400000;
const iso=t=>new Date(t).toISOString().slice(0,10);
const count=(map,key,value)=>map.set(key,(map.get(key)||0)+value);
const sort=map=>[...map.entries()].map(([key,count])=>({key,count})).sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key));
const summarize=(events,from,to)=>{
  const eligible=events.filter(e=>e.filedAt.slice(0,10)>=from&&e.filedAt.slice(0,10)<=to);
  const types=new Map(), symbols=new Map(), days=new Map(), labels=new Map();
  for(const e of eligible){
    count(symbols,e.symbol,1);count(days,e.filedAt.slice(0,10),1);
    for(const topic of new Map((e.topics||[]).map(t=>[t.code,t])).values()){
      count(types,topic.code,1);labels.set(topic.code,topic.label);
    }
  }
  return {from,to,filings:eligible.length,symbols:symbols.size,
    topics:sort(types).map(t=>({code:t.key,label:labels.get(t.key),count:t.count})),
    issuers:sort(symbols).map(t=>({symbol:t.key,count:t.count})),
    days:sort(days).sort((a,b)=>a.key.localeCompare(b.key)).map(t=>({day:t.key,count:t.count}))};
};
/** Previous two COMPLETE UTC weeks (rolling, not calendar weeks). Never include today's partial day. */
export function marketIntelligence(events,now=Date.now()){
  if(!Array.isArray(events)||!Number.isFinite(now))return null;
  const today=Date.parse(iso(now));
  const byAccession=new Map();
  for(const e of events){
    if(!e||!/^\d{10}-\d{2}-\d{6}$/.test(e.accession)||!e.symbol||
      !Array.isArray(e.topics)||!e.topics.length||!Number.isFinite(Date.parse(e.filedAt))||
      Date.parse(e.filedAt)>now||typeof e.source!=='string'||!/^https:\/\/(www\.)?sec\.gov\//i.test(e.source))continue;
    if(!byAccession.has(e.accession))byAccession.set(e.accession,e);
  }
  const unique=[...byAccession.values()];
  // An entirely unreadable/empty catalogue cannot establish that the market had no filings.
  if(!unique.length)return null;
  return {asOf:iso(today-DAY), latest:summarize(unique,iso(today-7*DAY),iso(today-DAY)),
    prior:summarize(unique,iso(today-14*DAY),iso(today-8*DAY))};
}
const csvCell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
/** Counts only, never export raw filings, licensed prices or fund-level data. */
export function marketReportCsv(report){
  if(!report)return null;
  const lines=[['period_start_utc','period_end_utc','metric','category','count']];
  for(const scope of [report.latest,report.prior]){
    const row=(metric,key,n)=>lines.push([scope.from,scope.to,metric,key,n]);
    row('unique_filings','all',scope.filings);row('distinct_symbols','all',scope.symbols);
    for(const t of scope.topics)row('item_code',t.code,t.count);
    for(const t of scope.days)row('filing_date',t.day,t.count);
  }
  return lines.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
/** Explicit projection: no hidden filing metadata, withheld dollar amounts or newer-day existence. */
export function publicInsiderActivity(raw){
  if(!raw?.day||!raw?.buys||!raw?.sells)return null;
  const side=s=>({lines:s.lines,companies:s.companies,reconciledLines:s.reconciledLines,
    value:s.reconciledValue,unpriced:s.unpricedLines,irreconcilable:s.irreconcilableLines});
  const rank=(rows)=>(rows||[]).filter(r=>typeof r.value==='number'&&Number.isFinite(r.value)&&r.value>0)
    .map(r=>({ticker:r.ticker,executive:r.executive,role:r.role,value:r.value,lines:r.lines,filings:r.filings,
      filed:r.filed,filingUrl:typeof r.filingUrl==='string'&&/^https:\/\/(www\.)?sec\.gov\//i.test(r.filingUrl)?r.filingUrl:null}));
  const w=raw.weekly;
  // Rank only positive reconciled dollars; count all visible purchase symbols.
  const weekly=w?.from&&w?.to&&w.to===raw.day?{
    from:w.from,to:w.to,symbols:Number(w.symbols),rankedSymbols:Number(w.rankedSymbols),
    rows:(w.rows||[]).filter(r=>Number.isFinite(Number(r.value))&&Number(r.value)>0)
      .map(r=>({ticker:r.ticker,lines:Number(r.lines),reconciled:Number(r.reconciled),value:Number(r.value),
        filingUrl:typeof r.filing_url==='string'&&/^https:\/\/(www\.)?sec\.gov\//i.test(r.filing_url)?r.filing_url:null}))
  }:null;
  return {day:raw.day,buys:side(raw.buys),sells:side(raw.sells),
    topBuys:rank(raw.top?.buys),topSells:rank(raw.top?.sells),
    days:(raw.dayOptions||[]).map(d=>({day:d.day,buys:d.buys,sells:d.sells})),...(weekly?{weekly}:{})};
}

/** Share of visible economic records whose prices reconciled, not trade-size coverage. */
export function reconciliationCoverage(side){
  const n=side?.lines,r=side?.reconciledLines;
  return Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(r)&&r>=0&&r<=n?r/n:null;
}
