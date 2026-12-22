// All inputs come from existing completed-session screener/price APIs or source-linked annual SEC
// statements. Missing, conflicting or unsupported data is never coerced to zero.
import { isTradingDay, previousTradingDay } from '../market/market-session.mjs';
import { secFilingIndex } from '../sec/statement-links.mjs';
import { SCREEN_COLUMNS } from '../screener-layout.mjs';

export const COMPARISON_GROUPS = [
  {title:'Profile & market', keys:['company','sector','industry','exchange','assetType','marketCap','price','changePct','volume','relVol']},
  {title:'Valuation', keys:['pe','ps','pb','pCash','pFcf','fcfFiscalYearEnd','evEbitda','capitalFiscalYearEnd']},
  {title:'Financial strength', keys:['roe','roa','roic','capitalFiscalYearEnd','grossMargin','operMargin','netMargin','currentRatio','quickRatio','debtEquity','ltDebtEquity']},
  {title:'Growth', keys:['epsGrowthQoq','epsGrowthTtm','epsGrowth3y','epsGrowth5y','epsFiscalYearEnd','salesGrowthQoq','revGrowthTtm','salesGrowth3y','salesGrowth5y','revenueFiscalYearEnd']},
  {title:'Technical & performance', keys:['rsi14','sma20','sma50','sma200','hi52','lo52','atr14','beta','volatility','perf1w','perf1m','perf3m','perf6m','perfYtd','perf1y','perf3y','perf5y']},
];
const finite = v => typeof v==='number' && Number.isFinite(v);
const date = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const compact = new Intl.NumberFormat('en-US', {notation:'compact', maximumFractionDigits:2});
export function exactScreenerRows(symbols, payload) {
  if (!Array.isArray(payload?.rows) || payload.error) return null;
  const result = Object.create(null), wanted = new Set(symbols), duplicate = new Set();
  for (const row of payload.rows) {
    // The single-symbol screener endpoint supports prefixes. Do not ever match a prefix.
    if (!wanted.has(row?.ticker)) continue;
    if (Object.hasOwn(result,row.ticker)) duplicate.add(row.ticker);
    else result[row.ticker] = row;
  }
  for (const key of duplicate) delete result[key];
  return result;
}
export function metricDisplay(key, row) {
  const v = row?.[key], type = SCREEN_COLUMNS[key]?.[1];
  // No undocumented fallback to forward estimates / short-interest fields / other ratios.
  if (!type || v == null) return '—';
  if (type==='text') return typeof v==='string'&&v.trim()?v:'—';
  if (!finite(v)) return '—';
  if(type==='pct'||type==='signedPct') return (type==='signedPct'&&v>0?'+':'')+v.toFixed(2)+'%';
  if(type==='cap'||type==='money') return '$'+compact.format(v);
  if(type==='vol') return compact.format(v);
  if(type==='price') return '$'+v.toFixed(2);
  if(type==='ratio') return v.toFixed(2)+'×';
  return v.toFixed(2);
}
// Strict identity plus server-reconciled continuity. Stale cache is a real historical series, but
// its actual dates (and stale flag) must stay next to the measurement.
export function comparisonHistory(symbol, range, payload) {
  const reject = reason => ({symbol,available:false,reason,bars:[],stale:false});
  if(payload?.ticker!==symbol || payload?.range!==range || payload?.error ||
    payload?.meta?.source!=='tiingo' || !Array.isArray(payload?.candles)) return reject('Licensed daily history unavailable');
  if(payload.meta.priceContinuity?.usable!==true || payload.meta.priceContinuity?.possibleBreaks!==0 ||
    payload.meta.rejected !== 0) return reject('Price continuity or source validation not established');
  const bars=[];
  for (const b of payload.candles) {
    // The daily route validates the stored row's ticker and licensed source, then strips both
    // from public candles. Match the verified envelope and reject any conflicting optional identity.
    if(!b || (b.ticker!==undefined && b.ticker!==symbol) || !date(b.date) || !isTradingDay(b.date) ||
      ![b.open,b.high,b.low,b.close].every(v=>finite(v)&&v>0) ||
      b.low>Math.min(b.open,b.close) || b.high<Math.max(b.open,b.close) ||
      (bars.length&&b.date<=bars.at(-1).time)) return reject('Invalid or conflicting daily candle identity');
    bars.push({time:b.date,close:b.close});
  }
  if(bars.length<2 || payload.count!==bars.length) return reject('Insufficient verified daily candles');
  return {symbol,available:true,bars,reason:null,stale:payload.meta.providerStale===true,
    from:bars[0].time,to:bars.at(-1).time};
}
export function pearson(a,b) {
  if(a.length!==b.length||a.length<20||!a.every(finite)||!b.every(finite))return null;
  const n=a.length, ma=a.reduce((x,y)=>x+y,0)/n, mb=b.reduce((x,y)=>x+y,0)/n;
  let cov=0, va=0,vb=0;
  for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;cov+=x*y;va+=x*x;vb+=y*y;}
  if(!(va>0&&vb>0))return null;
  const r=cov/Math.sqrt(va*vb);
  return finite(r)?Math.max(-1,Math.min(1,r)):null;
}
export function alignComparison(histories) {
  const included=histories.filter(h=>h?.available===true), excluded=histories.filter(h=>!h?.available);
  const empty={included:included.map(h=>h.symbol),excluded,series:[],dates:[],correlations:[],pairs:0,from:null,to:null};
  if(included.length<2)return {...empty,reason:'At least two securities need verified daily history'};
  const maps=included.map(h=>new Map(h.bars.map(b=>[b.time,b.close])));
  const dates=included[0].bars.map(b=>b.time).filter(d=>maps.every(m=>m.has(d)));
  if(dates.length<2)return {...empty,reason:'No sufficient common trading dates'};
  const from=dates[0],to=dates.at(-1);
  const series=included.map((h,i)=>{
    const base=maps[i].get(from);
    const points=dates.map(time=>({time,value:(maps[i].get(time)/base-1)*100}));
    return {symbol:h.symbol,points,change:points.at(-1).value,stale:h.stale};
  });
  if(series.some(s=>s.points.some(p=>!finite(p.value))))return {...empty,reason:'Nonfinite price calculation'};
  // All correlations use exactly the same observed sessions. Missing days never become
  // multi-session returns passed off as daily returns; weekends/market holidays are not gaps.
  const returns=maps.map(()=>[]);
  for(let i=1;i<dates.length;i++){
    if(previousTradingDay(dates[i])!==dates[i-1])continue;
    maps.forEach((m,j)=>returns[j].push(m.get(dates[i])/m.get(dates[i-1])-1));
  }
  return {included:series.map(s=>s.symbol),excluded,series,dates,from,to,pairs:returns[0].length,
    correlations:returns.map(a=>returns.map(b=>pearson(a,b))),reason:null};
}
export const STATEMENT_FIELDS=[
 ['income','revenue','Reported revenue'],['income','contractRevenue','Revenue from customer contracts'],
 ['income','operating','Operating income'],['income','net','Net income attributable to parent'],
 ['cashflow','cfo','Operating cash flow'],['cashflow','fcf','Free cash flow (CFO − cash PP&E purchases)'],
 ['balance','assets','Total assets'],['balance','liabilities','Total liabilities'],['balance','equity','Parent equity'],
];
export function annualComparisonSnapshot(symbol,payload) {
  if(payload?.ticker!==symbol || payload?.meta?.source!=='sec-edgar' || !payload.available ||
    !/^[A-Z]{3}$/.test(payload.currency||'') || !/^\d{10}$/.test(payload.cik||'')) return null;
  const sec=payload.annual||{};
  const end=[...new Set(Object.values(sec).flatMap(s=>Array.isArray(s?.columns)?s.columns.filter(date):[]))].sort().at(-1);
  if(!end)return null;
  const cells=Object.create(null);
  for(const [section,key] of STATEMENT_FIELDS) {
    const t=sec[section],i=t?.columns?.indexOf(end)??-1;
    const r=t?.rows?.find(r=>r.key===key),v=r?.values?.[i],e=r?.evidence?.[i];
    if(i<0||!finite(v)||e?.value!==v||e?.end!==end||!Array.isArray(e.sources)||!e.sources.length)continue;
    if(e.sources.some(s=>s.unit!==payload.currency||s.end!==end||!finite(s.val)||!secFilingIndex(payload.cik,s.accn)))continue;
    cells[key]={value:v,method:e.method,links:[...new Map(e.sources.map(s=>[s.accn,{url:secFilingIndex(payload.cik,s.accn),filed:s.filed}])).values()]};
  }
  return {symbol,end,currency:payload.currency,cells,stale:payload.meta.stale===true};
}

// Use existing read-only endpoints; one bounded request at a time, no timers or automatic retries.
export async function loadComparison(symbols,range,{signal,fetcher=fetch,onProgress=()=>{}}={}) {
  let rows=null, screenError=null;
  try {
    const q=new URLSearchParams({ticker:symbols.join(',')+',',pageSize:String(Math.max(10,symbols.length)),sort:'ticker',dir:'asc'});
    const r=await fetcher('/api/screener?'+q,{cache:'no-store',signal});
    if(r.status===403||r.status===429)return {rows:null,screenError:'Request limited; try again later',histories:[]};
    if(r.ok)rows=exactScreenerRows(symbols,await r.json());
    if(!rows)screenError='Screener snapshot temporarily unavailable';
  }catch{if(signal?.aborted)throw new Error('cancelled');screenError='Screener snapshot temporarily unavailable';}
  if(symbols.length>6){
    onProgress('Loading archived daily history in one batch…');
    try{
      const r=await fetcher('/api/charts/compare?'+new URLSearchParams({symbols:symbols.join(','),range}),{signal});
      const d=r.ok?await r.json():null;
      if(!Array.isArray(d?.histories)||d.range!==range)throw new Error('Unavailable');
      const histories=symbols.map(symbol=>{
        const h=d.histories.find(x=>x.symbol===symbol);
        return h||{symbol,available:false,reason:'Archive history unavailable',bars:[]};
      });
      return {rows,screenError,histories};
    }catch{if(signal?.aborted)throw new Error('cancelled');return {rows,screenError,histories:symbols.map(symbol=>({symbol,available:false,reason:'Archive comparison unavailable',bars:[]}))};}
  }
  const histories=[];
  let stopped=false;
  for(const symbol of symbols){
    if(signal?.aborted)throw new Error('cancelled');
    if(stopped){histories.push({symbol,available:false,reason:'Not requested after a rate limit',bars:[]});continue;}
    onProgress('Loading '+symbol+' price history…');
    try{
      const q=new URLSearchParams({ticker:symbol,range});
      const r=await fetcher('/api/chart-daily?'+q,{cache:'no-store',signal});
      if(r.status===403||r.status===429){stopped=true;histories.push({symbol,available:false,reason:'History request limited',bars:[]});continue;}
      histories.push(r.ok?comparisonHistory(symbol,range,await r.json()):{symbol,available:false,reason:'Daily history unavailable',bars:[]});
    }catch{if(signal?.aborted)throw new Error('cancelled');histories.push({symbol,available:false,reason:'Daily history unavailable',bars:[]});}
  }
  if(signal?.aborted)throw new Error('cancelled');
  return {rows,screenError,histories};
}
export async function loadAnnualSnapshots(symbols,{signal,fetcher=fetch,onProgress=()=>{}}={}) {
  const result=Object.create(null),errors=Object.create(null);
  let stopped=false;
  for(const symbol of symbols){
    if(signal?.aborted)throw new Error('cancelled');
    if(symbols.indexOf(symbol)>=6){errors[symbol]='Annual statements limited to first six symbols per request; open smaller group';continue;}
    if(stopped){errors[symbol]='Not requested after a source pause';continue;}
    onProgress('Loading '+symbol+' annual statements…');
    try{
      const r=await fetcher('/api/financials?'+new URLSearchParams({ticker:symbol}),{cache:'no-store',signal});
      // Existing financials route returns 503 during a SEC backoff. Do not continue or retry.
      if([403,429,503].includes(r.status)){stopped=true;errors[symbol]='Source unavailable or temporarily paused';continue;}
      const data=r.ok?await r.json():null;
      const value=annualComparisonSnapshot(symbol,data);
      if(value)result[symbol]=value;else errors[symbol]='No supported annual statements';
      if(data?.meta?.stale===true)stopped=true; // stale result can mean upstream is already paused
    }catch{if(signal?.aborted)throw new Error('cancelled');errors[symbol]='Statement unavailable';stopped=true;}
  }
  if(signal?.aborted)throw new Error('cancelled');
  return {result,errors};
}

