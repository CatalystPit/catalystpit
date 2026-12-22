import {CUSTOM_KEYS,validThreshold} from '../alerts/custom-alert-rules.mjs';
import {sortNullable} from './research-workspace.mjs';
export const WATCH_COLUMNS=[
  ['price','Price'],['changePct','Change %'],['company','Company'],['sector','Sector'],['industry','Industry'],
  ['marketCap','Market cap'],['pe','P/E'],['rsi14','RSI (14)'],['volume','Volume'],['relVol','Relative volume'],
  ['perf1m','1-month change'],['perfYtd','YTD change'],['form4','Last Form 4'],['earnings','Earnings timing'],
];
const keys=new Set(WATCH_COLUMNS.map(c=>c[0]));
export const DEFAULT_WATCH_PREFS=Object.freeze({columns:['price','changePct','form4','earnings'],sort:'manual',direction:'desc'});
export function watchPrefs(value){
  return {columns:Array.isArray(value?.columns)?[...new Set(value.columns.filter(k=>keys.has(k)))]:[...DEFAULT_WATCH_PREFS.columns],
    sort:value?.sort==='ticker'||value?.sort==='manual'||keys.has(value?.sort)&&!['form4','earnings'].includes(value.sort)?value.sort:'manual',
    direction:value?.direction==='asc'?'asc':'desc'};
}
export function watchPrefKey(userId,listId){
  return userId&&Number.isSafeInteger(listId)&&listId>0?'cp:watchlist-layout:v1:'+userId+':'+listId:null;
}
export function watchRows(rows,query,prefs){
  const q=query.trim().toLowerCase(),p=watchPrefs(prefs);
  const filtered=(rows||[]).filter(r=>[r.ticker,r.company,r.sector,r.industry].some(v=>String(v||'').toLowerCase().includes(q)));
  return p.sort==='manual'?filtered:sortNullable(filtered,p.sort,p.direction);
}

// The existing alert API currently accepts ordinary 1–6 letter symbols. Do not offer a rule that
// it cannot accept or a blank threshold which Number('') would silently convert to zero.
export function watchAlertInput(symbol,type,threshold,types) {
  const meta=(types||[]).find(t=>t.key===type);
  if(!/^[A-Z]{1,6}$/.test(symbol)||!meta||meta.creatable===false||!(['price_above','price_below','change_above','change_below','news','halt'].includes(type)||CUSTOM_KEYS.has(type)))return null;
  if(!meta.needsThreshold)return {symbol,type,threshold:null};
  const n=validThreshold(type,threshold);if(n===null)return null;
  return {symbol,type,threshold:n};
}
