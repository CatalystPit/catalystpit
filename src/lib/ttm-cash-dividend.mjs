// Pure projection of licensed Tiingo daily-bar corporate actions. Deliberately
// not wired to production until stored legacy 400-day aggregates are reconciled.
import { isTradingDay, previousTradingDay } from './market/market-session.mjs';
const dateOK = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d+'T00:00:00Z')) && new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
export function trailingDividendWindow(asOf) {
  if (!dateOK(asOf) || !isTradingDay(asOf)) return null;
  const [y,m,d] = asOf.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y-1,m,0)).getUTCDate();
  const cutoff = [String(y-1).padStart(4,'0'),String(m).padStart(2,'0'),String(Math.min(d,lastDay)).padStart(2,'0')].join('-');
  // Include the preceding trading session as proof that the whole interval
  // was returned, rather than accepting an IPO or truncated provider history.
  return { cutoff, from:previousTradingDay(cutoff,{inclusive:true}), to:asOf };
}
export function trailingCashDividend(result, asOf) {
  const win = trailingDividendWindow(asOf);
  if (!win || !result?.ok || result.provider !== 'tiingo' || !Array.isArray(result.bars)) return null;
  const map = new Map();
  for (const b of result.bars) {
    if (!dateOK(b.time) || b.time > win.to) return null;
    if (b.time < win.from) continue;
    if (!isTradingDay(b.time) || map.has(b.time) || !Number.isFinite(b.divCash) || b.divCash < 0 ||
        !Number.isFinite(b.splitFactor) || b.splitFactor <= 0) return null;
    map.set(b.time,b);
  }
  if (!map.has(win.from)) return null;
  let sum=0, factor=1;
  for(let date=win.to;date && date>win.cutoff;date=previousTradingDay(date)){
    const bar=map.get(date);
    if (!bar) return null; // missing session: not proof of zero dividend
    if (bar.splitFactor!==1 && bar.divCash!==0) return null; // simultaneous cash/split basis ambiguous
    sum += bar.divCash/factor;
    factor *= bar.splitFactor; // older ex-date cash is per pre-split share; translate to asOf basis
    if (!Number.isFinite(sum) || !Number.isFinite(factor) || factor<=0) return null;
  }
  return sum;
}
