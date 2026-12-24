import { EQUITY_TYPES } from '../market/security-type.mjs';
import { displayCompanyName } from '../company-name.mjs';
import { canonicalSymbol } from '../ticker-alias.mjs';
import { isIngestableSymbol } from '../ticker-symbol.mjs';

const EQUITIES = new Set([...EQUITY_TYPES].map(t=>t.toLowerCase()));
export const isResearchEquity = type => EQUITIES.has(String(type??'').toLowerCase());

// Same identity precedence as the ticker bundle. Never treat a classification as a name.
export function publicIdentityName(row, masterName) {
  const clean = value => {
    if (value == null) return null;
    const name = String(value).trim();
    if (!name || [row?.industry,row?.sector,row?.country,row?.asset_type].some(d=>d!=null&&String(d)===name)) return null;
    return name;
  };
  return clean(masterName) ?? clean(row?.company);
}

// Only affirmatively classified, genuinely named screener equities qualify for the overview path.
// A price, a guessed type, an arbitrary ticker, a lone 13F row or a nameless identity never qualifies.
// The stock directory, bulk sitemap and actual guest page all use this exact predicate.
export function namedEquityProfile({symbol, name, sector, industry, country, assetType} = {}) {
  const raw = String(symbol??'');
  const canonical = canonicalSymbol(raw);
  const company = displayCompanyName(name);
  if (!isIngestableSymbol(raw) || !isIngestableSymbol(canonical) || !isResearchEquity(assetType) || !company ||
      company.toUpperCase()===raw || company.toUpperCase()===canonical ||
      /^(unknown|unclassified|n\/?a|none|null|other|not available|-)$/i.test(company) ||
      [sector,industry,country,assetType].some(s=>s&&String(s).trim().toLowerCase()===company.toLowerCase())) return null;
  return {symbol:canonical,name:company,type:String(assetType).toLowerCase()==='adrc'?'American depositary receipt (ADR)':'Stock'};
}

export function equityProfileFromView(view) {
  const id=view?.identity;
  if(!id) return null;
  return namedEquityProfile({symbol:view.symbol,name:id.companyName,sector:id.sector,industry:id.industry,country:id.country,assetType:id.assetType});
}

export function equityProfileFromRow(row) {
  return namedEquityProfile({symbol:row.ticker,name:row.name,sector:row.sector,industry:row.industry,country:row.country,assetType:row.asset_type});
}

// Coverage is descriptive, not a new financial calculation. Missing coverage is not a zero or a
// claim that an issuer has no news, filings, positions or trades. Dates are shown by the existing
// guest-safe sections, never fabricated here or in the sitemap.
export function publicEquityCoverage(view) {
  const profile=equityProfileFromView(view);
  if(!profile) return null;
  const id=view.identity;
  const fields=[['Security type',profile.type],['Exchange',id.exchange],['Sector',id.sector],['Industry',id.industry],['Country',id.country]].filter(([,v])=>v);
  const statuses=[['Completed-session prices','market'],['Historical performance','performance'],['SEC financial results','fundamentals'],['Insider disclosures','insiders'],['Congressional disclosures','congress'],['Institutional holdings','institutions'],['SEC 8-K filings','filings'],['Market news','news'],['Reported short interest','shortInterest']].map(([label,key])=>({label,available:(view.coverage?.[key]??0)>0}));
  return {...profile,fields,statuses};
}

// Full-population set reconciliation without requesting every ticker page or querying a vendor.
export function indexabilityInventory(namedRows, evidenceRows, equityRows) {
  const names=new Set(namedRows.map(r=>String(r.ticker??'')).filter(isIngestableSymbol));
  const namedCanonical=new Set([...names].map(canonicalSymbol));
  const legacy=new Set(), evidence=new Set();
  for(const row of evidenceRows) {
    const raw=String(row.ticker??'');
    if(!isIngestableSymbol(raw)) continue;
    const canonical=canonicalSymbol(raw);
    if(names.has(raw)&&raw===canonical) legacy.add(raw);
    if(namedCanonical.has(canonical)) evidence.add(canonical);
  }
  const equity=new Set(equityRows.map(equityProfileFromRow).filter(Boolean).map(p=>p.symbol));
  const symbols=[...new Set([...evidence,...equity])].sort();
  return {legacy:[...legacy].sort(),evidence:[...evidence].sort(),equity:[...equity].sort(),symbols};
}
