import { createHash } from 'node:crypto';
import { canonicalSymbol } from '../ticker-alias.mjs';
import { isIngestableSymbol, tickerPath } from '../ticker-symbol.mjs';
import { displayCompanyName } from '../company-name.mjs';
import { verifiedFiling } from './catalyst-evidence.mjs';
import { EQUITY_TYPES } from '../market/security-type.mjs';
const EQUITIES=new Set([...EQUITY_TYPES].map(t=>t.toLowerCase()));
export const isResearchEquity=type=>EQUITIES.has(String(type??'').toLowerCase());

const classification = v => {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  return s && !/^(unknown|unclassified|n\/?a|none|null|other|not available|-)$/i.test(s) ? s : null;
};
export function cohortSlug(kind, label) {
  if (!['sector','industry'].includes(kind) || !classification(label)) return null;
  const key = classification(label).toLowerCase();
  const readable = key.normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,75) || 'classification';
  return kind+'-'+readable+'-'+createHash('sha256').update(key).digest('hex').slice(0,12);
}
export const cohortPath = (kind,label) => {
  const slug = cohortSlug(kind,label);
  return slug ? '/research/industries/'+slug : null;
};
export function stockPair(left,right) {
  let a = canonicalSymbol(String(left ?? '').trim().toUpperCase());
  let b = canonicalSymbol(String(right ?? '').trim().toUpperCase());
  if (!isIngestableSymbol(a) || !isIngestableSymbol(b) || a === b) return null;
  [a,b] = [a,b].sort();
  return { symbols:[a,b], path:'/research/compare/'+encodeURIComponent(a)+'/'+encodeURIComponent(b) };
}
// Named, classified stocks from the existing screener/security master, never a popularity list.
// A security belongs to its sector and its industry, but counts within each are unique symbols.
export function buildDirectory(rows, eligible = []) {
  const allowed = new Set(eligible.map(canonicalSymbol)), stocks = new Map();
  for (const row of rows) {
    const raw = String(row.ticker ?? '').trim().toUpperCase(), symbol = canonicalSymbol(raw);
    if (!isIngestableSymbol(symbol) || !isResearchEquity(row.asset_type)) continue;
    const sector = classification(row.sector), industry = classification(row.industry);
    const name = displayCompanyName(row.name);
    if (!name || name.toUpperCase() === symbol || [row.sector,row.industry,row.country,row.asset_type].some(s=>s && String(s).trim().toLowerCase() === name.toLowerCase())) continue;
    if (stocks.has(symbol) && raw !== symbol) continue;
    stocks.set(symbol,{symbol,name,sector,industry,href:tickerPath(symbol),indexable:allowed.has(symbol)});
  }
  const map = new Map();
  for (const stock of stocks.values()) for (const kind of ['sector','industry']) {
    const label = stock[kind], slug = cohortSlug(kind,label);
    if (!slug) continue;
    if (!map.has(slug)) map.set(slug,{kind,label,slug,path:'/research/industries/'+slug,stocks:[]});
    map.get(slug).stocks.push(stock);
  }
  const cohorts = [...map.values()].map(c=>{
    c.stocks.sort((a,b)=>a.symbol.localeCompare(b.symbol));
    const relevant = c.stocks.filter(s=>s.indexable);
    // One reproducible pair per industry, no combinations or market-cap favoritism.
    const pair = c.kind === 'industry' && relevant.length >= 2 ? stockPair(relevant[0].symbol,relevant[1].symbol) : null;
    return {...c,indexable:relevant.length>=2,pair};
  }).sort((a,b)=>a.kind.localeCompare(b.kind)||a.label.localeCompare(b.label));
  const unclassifiedStocks=[...stocks.values()].filter(s=>!s.sector&&!s.industry).sort((a,b)=>a.symbol.localeCompare(b.symbol));
  return {stockCount:stocks.size,classifiedCount:stocks.size-unclassifiedStocks.length,cohorts,unclassifiedStocks};
}
export function directoryPaths(directory) {
  return directory.cohorts.filter(c=>c.indexable).map(c=>c.path);
}
// All comparisons access the same guest-safe public view; no new derived financial ratios.
const metric = (group,key,label,format,date) => ({group,key,label,format,date});
export const comparisonMetrics = [
  metric('market','lastClose','Last completed close','usd','asOf'),
  metric('identity','marketCap','Market capitalization','money',null),
  metric('fundamentals','revenueTtm','Revenue (TTM)','money','ttmAsOf'),
  metric('fundamentals','netIncomeTtm','Net income (TTM)','money','ttmAsOf'),
  metric('fundamentals','epsDilutedTtm','Diluted EPS (TTM)','usd','ttmAsOf'),
  metric('fundamentals','freeCashFlow','Free cash flow','money','ttmAsOf'),
  metric('fundamentals','grossMargin','Gross margin','pct','ttmAsOf'),
  metric('fundamentals','operMargin','Operating margin','pct','ttmAsOf'),
  metric('fundamentals','netMargin','Net margin','pct','ttmAsOf'),
  metric('fundamentals','roe','Return on equity','pct','ttmAsOf'),
  metric('fundamentals','roa','Return on assets','pct','ttmAsOf'),
  metric('fundamentals','revGrowthTtm','Revenue growth (TTM)','pct','ttmAsOf'),
  metric('fundamentals','epsGrowthTtm','EPS growth (TTM)','pct','ttmAsOf'),
  metric('fundamentals','totalDebt','Total debt','money','ttmAsOf'),
  metric('fundamentals','cash','Cash','money','ttmAsOf'),
  metric('fundamentals','currentRatio','Current ratio','ratio','ttmAsOf'),
  metric('fundamentals','debtEquity','Debt/equity','ratio','ttmAsOf'),
];
export function comparisonRows(views) {
  return comparisonMetrics.map(m=>({...m,values:views.map(v=>{
    const group=v?.[m.group], value=group?.[m.key];
    const date=m.date?group?.[m.date]:null;
    return typeof value==='number' && Number.isFinite(value) && (!m.date||date) ? {value,date}:null;
  })}));
}
export function comparisonIndexable(pair, views, directory, eligible) {
  return eligible.every(Boolean) && views.every(v=>v?.identity?.companyName && v?.fundamentals?.ttmAsOf)
    && comparisonRows(views).filter(r=>r.group==='fundamentals'&&r.values.every(Boolean)).length>=3
    && directory?.cohorts.some(c=>c.indexable&&c.pair?.path===pair.path);
}
const DAY=86400000;
export function historicalStudy(rows, end) {
  const until=Date.parse(end);
  if (!Number.isFinite(until)||new Date(until).toISOString().slice(11)!=='00:00:00.000Z') throw Error('Expected completed UTC date boundary');
  const from=until-90*DAY, unique=new Map();
  for (const r of rows) {
    const e=verifiedFiling(r,until-1);
    if(e && Date.parse(e.filedAt)>=from) unique.set(e.accession,e);
  }
  if(!unique.size) return null;
  const windows=Array.from({length:3},(_,i)=>({
    from:new Date(from+i*30*DAY).toISOString().slice(0,10),
    to:new Date(from+(i+1)*30*DAY-1).toISOString().slice(0,10),filings:0,issuers:new Set(),symbols:new Set(),lags:[],topics:new Map(),sameDay:0,oneToFour:0,fivePlus:0
  }));
  for(const e of unique.values()){
    const w=windows[Math.floor((Date.parse(e.filedAt)-from)/(30*DAY))];
    const lag=Math.round((Date.parse(e.filedAt.slice(0,10))-Date.parse(e.reportDate))/DAY);
    w.filings++;w.issuers.add(e.cik);w.symbols.add(e.symbol);w.lags.push(lag);
    if(lag===0)w.sameDay++;else if(lag<=4)w.oneToFour++;else w.fivePlus++;
    for(const t of e.topics){const existing=w.topics.get(t.code);w.topics.set(t.code,{...t,count:(existing?.count||0)+1});}
  }
  return {from:windows[0].from,to:windows[2].to,filings:unique.size,issuers:new Set([...unique.values()].map(e=>e.cik)).size,
    windows:windows.map(({lags,issuers,symbols,topics,...w})=>{
      lags.sort((a,b)=>a-b);const n=lags.length;
      const median=n?(lags[Math.floor((n-1)/2)]+lags[Math.floor(n/2)])/2:null;
      return {...w,issuers:issuers.size,symbols:symbols.size,median,topics:[...topics.values()].sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code))};
    }),examples:[...unique.values()].sort((a,b)=>b.filedAt.localeCompare(a.filedAt)||a.accession.localeCompare(b.accession)).slice(0,8).map(({symbol,company,source,reportDate,filedAt,accession})=>({symbol,company,source,reportDate,filedAt,accession}))};
}
export function studyCsv(study){
  if(!study) return null;
  const head='from_utc,to_utc,filings,distinct_issuers,distinct_symbols,same_day,one_to_four_days,five_plus_days,median_calendar_days';
  return [head,...study.windows.map(w=>[w.from,w.to,w.filings,w.issuers,w.symbols,w.sameDay,w.oneToFour,w.fivePlus,w.median??''].join(','))].join('\n')+'\n';
}
