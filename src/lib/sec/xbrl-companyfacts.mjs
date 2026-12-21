// Per-issuer supplemental facts. Standard concepts only; SEC frames remain
// the authority for share counts and the primary source for other facts.
import { CONCEPTS, QUARTERLY_KEYS, ANNUAL_ONLY_KEYS } from './xbrl-concepts.mjs';
import { validateDuration, validateInstant, deriveFourthQuarter, fiscalLabel, computeTtm } from './xbrl-facts.mjs';
import { selectFacts } from './xbrl-select.mjs';
import { selectFiscalQualityFacts } from './fiscal-quality.mjs';

export const COMPANYFACTS_SOURCE = 'sec:xbrl-companyfacts';
export const COMPANYFACTS_Q4_SOURCE = 'sec:xbrl-companyfacts-derived-q4';
const ANNUAL_FORM = /^(10-K|20-F|40-F)(\/A)?$/;
const FORMS = /^(10-[KQ]|20-F|40-F|6-K)(\/A)?$/;
const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const cutoff = (now, days) => new Date(now.getTime() - days * 86400000).toISOString().slice(0,10);
const keyFor = f => [f.ticker, f.concept, f.periodEnd].join('|');

export function selectCompanyFacts(doc, cikToTickers, now = new Date(), perShareTickers = null, qualityPerShareTickers = perShareTickers) {
  const cik = Number(doc?.cik);
  if (!Number.isSafeInteger(cik) || !cikToTickers.has(cik) || !doc.facts) return [];
  const today = now.toISOString().slice(0,10);
  const oldest = cutoff(now, 1140);
  const oldestFiscalHistory = cutoff(now, 2400);
  const frames = { quarterly: [], instant: [], annual: [], annualForQuarterly: [] };
  for (const [concept, c] of Object.entries(CONCEPTS)) {
    // A CIK-level fact is not a share-class count. Never supplement market-cap shares.
    if (concept === 'sharesOutstanding' || (c.perShare && (cikToTickers.get(cik).length > 1 || (perShareTickers && !perShareTickers.has(cikToTickers.get(cik)[0]))))) continue;
    const unit = c.unit === 'USD-per-shares' ? 'USD/shares' : c.unit;
    for (const [chainIndex, tag] of c.chain.entries()) {
      const entries = doc.facts[c.taxonomy]?.[tag]?.units?.[unit];
      if (!Array.isArray(entries)) continue;
      const picked = new Map();
      const pick = (bucket,row) => {
        const key = bucket + '|' + row.end;
        const prior = picked.get(key);
        if (!prior || row.filed > prior.row.filed) picked.set(key,{bucket,row,conflict:false});
        else if (row.filed === prior.row.filed &&
          (prior.row.val !== row.val || prior.row.start !== row.start)) prior.conflict = true;
      };
      for (const row of entries) {
        if (!FORMS.test(row.form || '') || !date(row.filed) || !date(row.end) ||
            row.filed > today || row.end > row.filed || row.end < (concept==='revenue' ? oldestFiscalHistory : oldest) ||
            !Number.isFinite(row.val) || !/^\d{10}-\d{2}-\d{6}$/.test(row.accn || '')) continue;
        if (row.start != null && !date(row.start)) continue;
        // Keep annual filing provenance distinct from twelve-month comparative
        // values in quarterly documents. Never extend the quarterly/TTM history.
        if (['revenue','operatingCashFlow','capex'].includes(concept) &&
            ANNUAL_FORM.test(row.form) && validateDuration(row,'annual').ok &&
            (concept==='revenue' || row.end>=cutoff(now,550))) pick('fiscal',row);
        if (row.end < oldest) continue;
        let bucket;
        if (c.kind === 'instant' && validateInstant(row).ok) {
          if (row.end < cutoff(now, 200)) continue;
          bucket = 'instant';
        } else if (QUARTERLY_KEYS.includes(concept) && validateDuration(row,'quarter').ok) bucket = 'quarterly';
        else if (validateDuration(row,'annual').ok) {
          if (ANNUAL_ONLY_KEYS.includes(concept)) {
            if (row.end < cutoff(now, 550)) continue;
            bucket = 'annual';
          } else if (QUARTERLY_KEYS.includes(concept)) bucket = 'annualForQuarterly';
        }
        if (bucket) pick(bucket,row);
      }
      for (const {bucket,row,conflict} of picked.values()) {
        if (conflict) continue;
        frames[bucket==='fiscal'?'annual':bucket].push({concept:bucket==='fiscal'?'fiscal:'+concept:concept,tag,taxonomy:c.taxonomy,unit:c.unit,frame:null,chainIndex,rows:[{...row,cik}]});
      }
    }
  }
  const selected = selectFacts({frames,cikToTickers,keepAnnual:true});
  const newestQuarter = new Map();
  for (const f of selected) if (QUARTERLY_KEYS.includes(f.concept)) {
    const k=f.concept;
    if (!newestQuarter.has(k) || f.periodEnd > newestQuarter.get(k)) newestQuarter.set(k,f.periodEnd);
  }
  const base = selected.filter(f => f.concept.startsWith('annual:') ? f.periodEnd >= oldest : !QUARTERLY_KEYS.includes(f.concept) || newestQuarter.get(f.concept) >= cutoff(now, 200))
    .map(f => ({...f,source: f.source === 'sec:xbrl-derived-q4' ? COMPANYFACTS_Q4_SOURCE : COMPANYFACTS_SOURCE}));
  return [...base,...selectFiscalQualityFacts(doc,cikToTickers.get(cik),now,qualityPerShareTickers)];
}

export function mergeSupplementalFacts(frames, supplements, cikToTickers) {
  const result = new Map(frames.map(f => [keyFor(f), f]));
  for (const f of supplements) {
    if (f.source === COMPANYFACTS_Q4_SOURCE || f.concept === 'sharesOutstanding' || !cikToTickers.get(Number(f.cik))?.includes(f.ticker)) continue;
    const key = keyFor(f);
    const prior = result.get(key);
    // Direct filing fact can fix a derived Q4; do not override a selected direct
    // frame or mix a contradictory identity into the existing history.
    if (!prior || (prior.source?.includes('derived-q4') && f.source === COMPANYFACTS_SOURCE) ||
      (f.source === COMPANYFACTS_SOURCE && prior.cik === f.cik && prior.val === f.val && prior.tag === f.tag && prior.periodStart === f.periodStart)) result.set(key,f);
  }
  // Rebuild Q4 from the *actual chosen* three quarters each night, not a cached
  // subtraction with a different restatement basis. Preserve the annual input.
  const quartersBy = new Map();
  for (const f of result.values()) if (QUARTERLY_KEYS.includes(f.concept)) {
    const k=f.ticker+'|'+f.concept;
    if (!quartersBy.has(k)) quartersBy.set(k,[]);
    quartersBy.get(k).push(f);
  }
  for (const annual of [...result.values()]) {
    if (!annual.concept.startsWith('annual:')) continue;
    const concept=annual.concept.slice(7);
    const k=annual.ticker+'|'+concept;
    if (result.has(k+'|'+annual.periodEnd)) continue;
    const quarters=(quartersBy.get(k)||[]).filter(q=>q.tag===annual.tag)
      .map(q=>({start:q.periodStart,end:q.periodEnd,val:q.val,accn:q.accn}));
    const derived=deriveFourthQuarter({annual:{start:annual.periodStart,end:annual.periodEnd,val:annual.val,accn:annual.accn,tag:annual.tag},quarters});
    if (derived) result.set(k+'|'+derived.end,{...annual,concept,periodStart:derived.start,periodEnd:derived.end,val:derived.val,
      fiscalLabel:fiscalLabel(derived.end,Number(derived.end.slice(5,7))),source:COMPANYFACTS_Q4_SOURCE});
  }
  return [...result.values()];
}

/** A bounded, rotating queue of issuers with actual missing recent fiscal data. */
export function supplementalQueue(facts, cikToTickers, stockCaps, now=new Date(), max=8) {
  const byTicker = new Map();
  for (const f of facts) if (['revenue','epsDiluted'].includes(f.concept)) {
    if (!byTicker.has(f.ticker)) byTicker.set(f.ticker,{revenue:[],epsDiluted:[]});
    byTicker.get(f.ticker)[f.concept].push({start:f.periodStart,end:f.periodEnd,val:f.val});
  }
  const latestFiscal = new Map(), latestQuality = new Map();
  for (const f of facts) if (f.concept==='fiscal:revenue' && (!latestFiscal.has(f.ticker) || f.periodEnd>latestFiscal.get(f.ticker))) latestFiscal.set(f.ticker,f.periodEnd);
  for (const f of facts) if (f.concept==='fiscal:quality:operatingIncome' && (!latestQuality.has(f.ticker)||f.periodEnd>latestQuality.get(f.ticker))) latestQuality.set(f.ticker,f.periodEnd);
  const candidates=[], fiscalCandidates=[];
  for (const [cik,tickers] of cikToTickers) {
    const stocks=tickers.filter(t=>stockCaps.has(t));
    if (!stocks.length) continue;
    if (stocks.some(t=>!latestFiscal.has(t)||latestFiscal.get(t)<cutoff(now,365)||!latestQuality.has(t)||latestQuality.get(t)<latestFiscal.get(t))) fiscalCandidates.push({cik,cap:Math.max(...stocks.map(t=>stockCaps.get(t)||0))});
    if (!stocks.some(t=> {
      const f=byTicker.get(t);
      if (!f) return true;
      return [f.revenue,f.epsDiluted].some(q=> {
        const r=computeTtm(q);
        return !r.ok || r.endDate < cutoff(now,200);
      });
    })) continue;
    candidates.push({cik,cap:Math.max(...stocks.map(t=>stockCaps.get(t)||0))});
  }
  candidates.sort((a,b)=>b.cap-a.cap||a.cik-b.cik);
  const day=Math.floor(now.getTime()/86400000);
  const top=candidates.slice(0,80), rest=candidates.slice(80);
  const pick=(list,n)=>Array.from({length:Math.min(n,list.length)},(_,i)=>list[(day*n+i)%list.length].cik);
  const coreMax=Math.max(0,max-Math.min(2,fiscalCandidates.length));
  const chosen=[...pick(top,Math.ceil(coreMax/2)),...pick(rest,Math.floor(coreMax/2))];
  fiscalCandidates.sort((a,b)=>b.cap-a.cap||a.cik-b.cik);
  const unpicked=fiscalCandidates.filter(c=>!chosen.includes(c.cik));
  chosen.push(...pick(unpicked,Math.min(2,max-chosen.length)));
  for (const c of [...pick(top,Math.ceil(max/2)),...pick(rest,Math.floor(max/2))]) if (!chosen.includes(c) && chosen.length<max) chosen.push(c);
  return chosen;
}

/** No paid vendor; callers enforce the existing cron's remaining time budget. */
export async function fetchCompanyFacts(cik,fetchImpl=fetch) {
  try {
    const res=await fetchImpl('https://data.sec.gov/api/xbrl/companyfacts/CIK'+String(cik).padStart(10,'0')+'.json',{
      headers:{'User-Agent':'CatalystPit Research contact@catalystpit.com','Accept-Encoding':'gzip'},
      signal:AbortSignal.timeout(5000), cache:'no-store'});
    if (!res.ok) return {ok:false,stop:res.status===429||res.status>=500,reason:'http-'+res.status};
    const doc=await res.json();
    if (Number(doc.cik)!==Number(cik)||!doc.facts) return {ok:false,reason:'identity-or-payload-mismatch'};
    return {ok:true,doc};
  } catch(e) { return {ok:false,stop:true,reason:'request-failed'}; }
}
