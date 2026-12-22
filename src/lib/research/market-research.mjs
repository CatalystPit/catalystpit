import { EQUITY_TYPES, SECURITY_TYPES } from '../market/security-type.mjs';
// Use exact exchange-classification vocabulary. Filter tokens are lowercase UI values only.
export const RESEARCH_EQUITY_TYPES = Object.freeze([...EQUITY_TYPES]);
export const RESEARCH_ETF_TYPE = SECURITY_TYPES.find(type => type === 'ETF');
export function researchTypeFilter(kind) {
  return kind === 'stock' ? RESEARCH_EQUITY_TYPES : kind === 'etf' ? [RESEARCH_ETF_TYPE] : [];
}
// Public research boards use the completed-session screener snapshot, not live quotes.
// Null is unknown, including zero-like strings and non-finite values.
export const numberOrNull = n => typeof n==='number' && Number.isFinite(n) ? n : null;
export const finite = n => numberOrNull(n)!==null;
export const money = n => finite(n) ? '$'+new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(n) : '—';
export const qty = n => finite(n) ? new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(n) : '—';
export const percent = n => finite(n) ? (n>0?'+':'')+n.toFixed(2)+'%' : '—';
export const valueText = n => finite(n) ? n.toFixed(2) : '—';
export function orderRows(rows,key,dir='desc') {
  const sign=dir==='asc'?1:-1;
  return [...rows].sort((a,b)=>{
    const x=a[key],y=b[key];
    const invalid=v=>v==null||(typeof v==='number'&&!finite(v));
    if(invalid(x)||invalid(y))return invalid(x)===invalid(y)?a.ticker.localeCompare(b.ticker):invalid(x)?1:-1;
    const cmp=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));
    return sign*cmp||a.ticker.localeCompare(b.ticker);
  });
}
export const matches=(r,q)=>[r.ticker,r.company,r.issueName,r.sector,r.industry].some(v=>String(v??'').toLowerCase().includes(q.trim().toLowerCase()));
export const factorGroup=(row,factor)=>{
  if(factor==='size')return !finite(row.marketCap)||row.marketCap<=0?'Unknown':row.marketCap>=200e9?'Mega cap':row.marketCap>=10e9?'Large cap':row.marketCap>=2e9?'Mid cap':'Small / micro cap';
  if(factor==='momentum')return !finite(row.perf1m)?'Unknown':row.perf1m>=10?'1M gain ≥ 10%':row.perf1m<=-10?'1M loss ≥ 10%':'1M between −10% and +10%';
  if(factor==='value')return !finite(row.pe)||row.pe<=0?'Unavailable / nonpositive P/E':row.pe<15?'P/E below 15':row.pe<=30?'P/E 15–30':'P/E above 30';
  return row.sector||'Unclassified';
};
export const MAP_RANGES={changePct:'1D',perf1w:'1W',perf1m:'1M',perf1y:'1Y'};
export function researchMapRows(rows,{mode='etf',field='changePct',factor='size'}={}){
  return rows.map(r=>({ticker:r.ticker,company:r.company,marketCap:mode==='factor'?numberOrNull(r.marketCap):null,
    sector:mode==='factor'?factorGroup(r,factor):'Exchange-traded funds',pct:numberOrNull(r[field])}));
}
// These views never request prices, save the portfolio or combine users. They use only already
// entitled workspace rows; percentage basis and weakest-row freshness are displayed in the caller.
export function privateMapRows(rows,mode) {
  return rows.map(r=>({ticker:r.ticker,company:r.company,sector:r.sector||'Unclassified',
    marketCap:mode==='portfolio'?numberOrNull(r.marketValue):null,pct:numberOrNull(r.changePct)}))
    .filter(r=>mode!=='portfolio'||r.marketCap>0);
}
