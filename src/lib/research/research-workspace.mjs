// Research views only: preserve exact statement periods, sources and missing values.
// No network calls or new estimates. Historical archived screener observations
// are not a substitute for point-in-time source facts.
export const VALUATION_ARCHIVE_START = '2026-12-21';
const finite = v => typeof v === 'number' && Number.isFinite(v);
const positive = v => finite(v) && v > 0;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = v => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const sameNumber = (a,b) => finite(a) && finite(b) && Math.abs(a-b)<=Math.max(.005,Math.abs(b)*1e-6);
const field = (periods, group, key, end) => {
  const section=periods[group], i=section?.columns?.indexOf(end)??-1;
  const row=section?.rows?.find(r=>r.key===key), proof=row?.evidence?.[i];
  if(i<0 || !finite(row?.values?.[i]) || proof?.end!==end || proof?.value!==row.values[i] || !proof.sources?.length) return null;
  const units=new Set(proof.sources.map(s=>s.unit));
  if(units.size!==1 || [...units].some(u=>!/^[A-Z]{3}$/.test(u)) || proof.sources.some(s=>!s.accn || !s.tag)) return null;
  return {value:row.values[i],proof,unit:[...units][0]};
};
export function extraFinancialRatios(periods={},mode='annual') {
  const columns=(periods.income?.columns||periods.balance?.columns||periods.cashflow?.columns||[]).slice();
  const rows=[];
  const build=(key,label,inputs,formula,{percent=false,flow=false,method='same_period_ratio'}={})=>{
    const evidence=columns.map(end=>{
      const cells=inputs.map(([g,k])=>field(periods,g,k,end));
      if(cells.some(c=>!c) || new Set(cells.map(c=>c.unit)).size!==1) return null;
      if(flow && (!cells[0].proof.start || cells.some(c=>c.proof.start!==cells[0].proof.start))) return null;
      const value=formula(...cells.map(c=>c.value));
      return finite(value)?{value,end,start:cells[0].proof.start||null,method,sources:cells.flatMap(c=>c.proof.sources)}:null;
    });
    if(evidence.some(Boolean)) rows.push({key,label,percent,multiple:!percent,values:evidence.map(e=>e?.value??null),evidence});
  };
  const ratio=(n,d)=>d>0?n/d:null;
  const log=(n,d)=>d>0?n/d*100:null;
  build('historicalCurrentRatio','Current ratio',[['balance','currentAssets'],['balance','currentLiabilities']],ratio);
  build('cashCurrentLiabilities','Cash / current liabilities',[['balance','cash'],['balance','currentLiabilities']],ratio);
  build('classifiedLongTermDebtEquity','Reported long-term debt portions / parent equity',[['balance','currentDebt'],['balance','noncurrentDebt'],['balance','equity']],
    (a,b,e)=>a>=0&&b>=0&&e>0?(a+b)/e:null,{method:'classified_debt_equity'});
  if(mode==='annual') {
    build('netEndingAssets','Annual parent net income / ending assets',[['income','net'],['balance','assets']],log,{percent:true,method:'ending_balance_return'});
    build('netEndingEquity','Annual parent net income / ending parent equity',[['income','net'],['balance','equity']],log,{percent:true,method:'ending_balance_return'});
  }
  build('fcfRevenue','FCF / reported revenue',[['cashflow','fcf'],['income','revenue']],log,{percent:true,flow:true});
  build('fcfContractRevenue','FCF / customer-contract revenue',[['cashflow','fcf'],['income','contractRevenue']],log,{percent:true,flow:true});
  return rows.length?{columns,rows}:null;
}

// Archive selection uses only records retained on/after the reconciled December 21 baseline.
// A snapshot ratio must independently reconcile to its stored positive denominator; there
// is no split adjustment, implied share count, forward filling, or backdating of present data.
export function verifiedValuationObservations(rows,ticker) {
  const out=[];
  for(const r of Array.isArray(rows)?rows:[]) {
    if(r.ticker!==ticker || r.source!=='screener_rebuild' || r.assetType!=='stock' || !day(r.asOf) || r.asOf<VALUATION_ARCHIVE_START) continue;
    const captured=new Date(r.capturedAt);
    if(!Number.isFinite(captured.getTime()) || captured.toISOString().slice(0,10)<r.asOf) continue;
    const cap=r.marketCap;
    const check=(observed,denom,numerator=cap)=>positive(numerator)&&positive(denom)&&positive(observed)&&sameNumber(observed,numerator/denom)?observed:null;
    // P/E needs independently stored completed closing price, not market-cap / shares
    // (issuer-wide cap can include other classes). Until that exact price and split
    // basis are retained, do not offer historical P/E.
    const ps=check(r.ps,r.revenueTtm),pb=check(r.pb,r.equity);
    if(ps===null&&pb===null) continue;
    out.push({asOf:r.asOf,capturedAt:captured.toISOString(),ps,pb});
  }
  return out.sort((a,b)=>b.asOf.localeCompare(a.asOf));
}

export function sortNullable(rows,key,direction='desc') {
  const sign=direction==='asc'?1:-1;
  return [...rows].sort((a,b)=>{
    const x=a[key],y=b[key],xn=x==null||x===''||(typeof x==='number'&&!finite(x)),yn=y==null||y===''||(typeof y==='number'&&!finite(y));
    if(xn!==yn) return xn?1:-1;
    if(!xn&&!yn) {const compare=finite(x)&&finite(y)?x-y:String(x).localeCompare(String(y));if(compare) return sign*compare;}
    return String(a.ticker||a.sector||'').localeCompare(String(b.ticker||b.sector||''));
  });
}
export function breadthSummary(m) {
  if(!m||!Number.isInteger(m.measured)||m.measured<=0) return null;
  const a=m.advancing,d=m.declining;
  if(!Number.isInteger(a)||a<0||!Number.isInteger(d)||d<0||a+d>m.measured) return null;
  return {advancing:a,declining:d,unchanged:m.measured-a-d,measured:m.measured,advancePct:a/m.measured*100,declinePct:d/m.measured*100,unchangedPct:(m.measured-a-d)/m.measured*100};
}
export function moveWatchlistTicker(rows,ticker,offset) {
  const order=rows.map(r=>r.ticker), i=order.indexOf(ticker), j=i+offset;
  if(![-1,1].includes(offset)||i<0||j<0||j>=order.length||new Set(order).size!==order.length)return null;
  [order[i],order[j]]=[order[j],order[i]];return order;
}
export function validOwnedListId(raw,def,ownedIds) {
  if(raw===null||raw===undefined||raw==='')return def;
  if(!/^\d+$/.test(String(raw)))return null;
  const id=Number(raw);
  return Number.isSafeInteger(id)&&id>0&&ownedIds.includes(id)?id:null;
}
export function validReorder(order,current) {
  if(!Array.isArray(order)||order.length!==current.length||new Set(order).size!==order.length)return false;
  const expected=new Set(current.map(r=>r.ticker));
  return order.every(t=>typeof t==='string'&&expected.has(t));
}
