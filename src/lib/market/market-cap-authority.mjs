// Issuer common-equity value, in USD, at the last licensed completed session.
// The reference covers only reviewed class/ADS mappings. It is not a security classifier.
import { CAP_REFERENCE, CAP_REFERENCE_TICKERS } from './market-cap-reference.mjs';
import { lastCompletedSession, previousTradingDay, isTradingDay } from './market-session.mjs';

export { CAP_REFERENCE_TICKERS };
const dayMs = 86400000;
const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const positive = n => n != null && Number.isFinite(Number(n)) && Number(n)>0;
const days = (a,b) => (Date.parse(b)-Date.parse(a))/dayMs;
export function commonCapEligible(type) { return type === 'Stock'; }
export function reviewedCapEligible(type) { return type == null || type === 'Stock' || type === 'ADRC'; }

// An unclassified listing, a preferred, a fund, an ADR without an approved ratio, and
// a domestic issuer with multiple known common listings must not receive issuer shares x its quote.
export function singleSecurityCap({ price, priceDate, shares, sharesAsOf, assetType, singleCommon, filesDomestic, filesForeign }) {
  if (!commonCapEligible(assetType) || !singleCommon || !filesDomestic || filesForeign ||
      !positive(price) || !positive(shares) || !day(priceDate) || !day(sharesAsOf) ||
      days(sharesAsOf,priceDate)<0 || days(sharesAsOf,priceDate)>400) return null;
  const v=Number(price)*Number(shares);
  return positive(v)?v:null;
}
export function singleCommonListings(index, types) {
  const norm=t=>String(t).replace(/\./g,'-');
  const peers=new Map();
  for (const [t,id] of index??[]) {
    const typ=types.get(t) ?? types.get(t.replace(/-/g,'.'));
    if (typ==null || commonCapEligible(typ) || typ==='ADRC') {
      const k=String(id);
      if (!peers.has(k)) peers.set(k,new Set());
      peers.get(k).add(norm(t));
    }
  }
  const singles=new Set();
  for (const [t,typ] of types) {
    const cik=index?.get(t)??index?.get(norm(t));
    if (cik && commonCapEligible(typ) && peers.get(String(cik))?.size===1 &&
        peers.get(String(cik)).has(norm(t))) singles.add(t);
  }
  return singles;
}
export function referencePriceRequests(session, now=Date.now()) {
  if (!day(session) || !isTradingDay(session) || session>lastCompletedSession(now) ||
      days(session,lastCompletedSession(now))>7) return [];
  // Reviewed US listing symbols are canonical internally; Tiingo uses dashes
  // for class suffixes. Never rename the stored ticker or the split-evidence key.
  const req=new Map();
  for (const ref of CAP_REFERENCE) {
    if (ref.validBefore && session>=ref.validBefore) continue;
    for (const leg of ref.legs) {
      if (days(leg.asOf,session)<0 || days(leg.asOf,session)>ref.maxAgeDays) continue;
      const old=req.get(leg.ticker);
      if (!old || leg.asOf<old.from) req.set(leg.ticker,{ticker:leg.ticker,vendorTicker:leg.ticker.replace('.', '-'),from:leg.asOf,to:session});
    }
  }
  return [...req.values()];
}
// Split evidence must cover every market session from the reported share date to the
// valuation date. We explicitly refuse splits rather than applying a guessed factor to
// a class's share count, especially where unlisted classes or ADS ratios are involved.
export function splitEvidenceOk(result, from, to) {
  if (!result?.ok || !Array.isArray(result.bars) || !day(from) || !day(to)) return false;
  const bars=new Map(result.bars.map(b=>[b.time,b]));
  let cursor=to;
  while (cursor>from) {
    const b=bars.get(cursor);
    if (!b || b.splitFactor==null || Number(b.splitFactor)!==1) return false;
    cursor=previousTradingDay(cursor);
  }
  return true;
}
export function calculateReviewedCap(ref,{session, prices, types, splitChecks, now=Date.now()}) {
  if (!day(session) || !isTradingDay(session) || session>lastCompletedSession(now) || days(session,lastCompletedSession(now))>7 ||
      (ref.validBefore && session>=ref.validBefore)) return {value:null,reason:'session-or-reference-expired'};
  let total=0;
  for (const leg of ref.legs) {
    if (!day(leg.asOf) || days(leg.asOf,session)<0 || days(leg.asOf,session)>ref.maxAgeDays)
      return {value:null,reason:'share-count-stale'};
    if (!positive(leg.shares) || !positive(leg.sharesPerQuote) || !reviewedCapEligible(types.get(leg.ticker)))
      return {value:null,reason:'security-or-unit-unverified'};
    if (!splitChecks.get(leg.ticker)) return {value:null,reason:'split-history-unverified'};
    const quote=prices.get(leg.ticker);
    if (!positive(quote?.price)) return {value:null,reason:'no-licensed-session-price'};
    total += Number(leg.shares)/Number(leg.sharesPerQuote)*Number(quote.price);
  }
  return positive(total)?{value:total,reason:null}:{value:null,reason:'invalid-cap'};
}
export function reviewedCaps({session,prices,types,splitChecks,now=Date.now()}) {
  const caps=new Map(), reasons={}, expiring=[];
  for (const ref of CAP_REFERENCE) {
    if (day(session) && (ref.legs.some(l=>ref.maxAgeDays-days(l.asOf,session)<=21) ||
      (ref.validBefore && days(session,ref.validBefore)<=21))) expiring.push(ref.tickers.join('/'));
    const result=calculateReviewedCap(ref,{session,prices,types,splitChecks,now});
    for (const t of ref.tickers) caps.set(t,reviewedCapEligible(types.get(t))?result.value:null);
    if (result.reason) reasons[result.reason]=(reasons[result.reason]??0)+1;
  }
  return {caps,reasons,expiring};
}
export function publishedCap(ticker,type,old,reviewed) {
  return CAP_REFERENCE_TICKERS.has(ticker) ? (reviewed.get(ticker)??null) :
    commonCapEligible(type) && positive(old) ? Number(old) : null;
}
