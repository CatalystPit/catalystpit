// No I/O. A vendor mismatch is evidence to investigate, not permission to overwrite.
// The entire existing history must be covered, on the same current price basis, and the
// flagged interval must actually differ. No deletion, guessed split factors or ticker aliases.
import { isTradingDay } from './market-session.mjs';
const fields=['open','high','low','close','volume'];
const validNum=(x)=>x!=null&&x!==''&&Number.isFinite(Number(x));
const near=(a,b)=>validNum(a)&&validNum(b)&&Math.abs(+a-+b)<=Math.max(1e-6,Math.abs(+b)*1e-5);
const same=(a,b,keys=fields)=>keys.every(k=>near(a?.[k],b?.[k]));
export const sameVendorSymbol=(a,b)=>String(a??'').toUpperCase().replace(/\./g,'-')===String(b??'').toUpperCase().replace(/\./g,'-') && !!a && !!b;
const marketFamily=(v)=>{
  const s=String(v??'').toUpperCase();
  if (/NASDAQ|^XNAS$/.test(s)) return 'NASDAQ';
  if (/NYSE|AMEX|ARCA|^XNYS$|^XASE$/.test(s)) return 'NYSE';
  if (/OTC|PINK|GREY/.test(s)) return 'OTC';
  if (/CBOE|BATS/.test(s)) return 'CBOE';
  return null;
};
const tokens=v=>new Set(String(v??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(x=>x.length>2&&!['inc','corp','corporation','company','limited','ltd','llc','fund','etf','trust','holdings','group','the','and','class','plc'].includes(x)));
export function matchingSeedIdentity(local, vendor, ticker) {
  if (!sameVendorSymbol(ticker,vendor?.symbol)) return false;
  const a=marketFamily(local?.exchange),b=marketFamily(vendor?.exchange);
  if (a&&b&&a!==b) return false;
  const x=tokens(local?.company),y=tokens(vendor?.name);
  if (x.size&&y.size) {
    const shared=[...x].filter(t=>y.has(t)).length;
    return shared>0 && shared/Math.min(x.size,y.size)>=0.5;
  }
  // No local name is not a licence to guess the issuer from a symbol alone.
  return !!a&&a===b;
}
const offset=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export function planHistoryRepair({ticker,stored,vendor,through,flagDates=[],seed=false,source='tiingo_split_adj'}) {
  const refuse=result=>({result,rows:[]});
  if (!Array.isArray(stored)||!Array.isArray(vendor)||!vendor.length) return refuse('vendor_empty');
  if (vendor.length>12000||stored.length>12000) return refuse('history_exceeds_bound');
  if (stored.some(r=>r.source!==source)) return refuse('different_provenance');
  if (seed&&stored.length) return refuse('already_has_history');
  if (!seed&&!stored.length) return refuse('stored_history_missing');
  const vb=new Map();
  for (const v of vendor) {
    if (v.ticker!==ticker||v.source!==source||v.date>through||!isTradingDay(v.date)||vb.has(v.date)
        ||fields.some(k=>!validNum(v[k]))||v.low<=0||v.high<v.low||v.open<v.low-1e-6||v.open>v.high+1e-6||v.close<v.low-1e-6||v.close>v.high+1e-6||v.volume<0) return refuse('invalid_vendor_series');
    vb.set(v.date,v);
  }
  if (seed) {
    if (!vb.has(through)) return refuse('vendor_not_current');
    return {result:'seed_ready',rows:vendor};
  }
  const old=new Map();
  for (const row of stored) {
    if (old.has(row.date)||!vb.has(row.date)) return refuse('vendor_does_not_cover_stored_history');
    old.set(row.date,row);
  }
  // A common ticker or issuer is not a common security. Require actual matching recent tape
  // on up to three distinct sessions before allowing a historical correction.
  const anchors=stored.slice(-3);
  if (anchors.length<2||!anchors.every(r=>same(r,vb.get(r.date),['open','high','low','close']))) return refuse('latest_identity_anchor_mismatch');
  const confirmed=flagDates.some(d=>stored.some(r=>r.date>=offset(d,-14)&&r.date<=offset(d,14)&&!same(r,vb.get(r.date),['open','high','low','close'])));
  if (!confirmed) return refuse('flag_not_reproduced');
  const rows=vendor.filter(r=>!old.has(r.date)||!same(old.get(r.date),r));
  return rows.length?{result:'repair_ready',rows}:refuse('already_matches');
}
