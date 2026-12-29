import { pathKind, freshTickerQueue } from './search-observatory.mjs';
const ticker=(raw,origin)=>{
 try{const u=new URL(raw,origin);return u.origin===origin&&!u.search&&!u.hash&&!u.username&&!u.password&&pathKind(u.pathname)==='ticker'?u.href:null;}catch{return null;}
};
// The directory export is observed evidence, not a mandate to index every security.
export function reconcileTickerDirectory(urls,directoryLinks,origin){
 const canonical=new Set(urls.map(u=>ticker(u,origin)).filter(Boolean));
 const directory=new Set(directoryLinks.map(u=>ticker(u,origin)).filter(Boolean));
 return {canonicalTickers:canonical.size,directoryTickers:directory.size,matched:[...canonical].filter(u=>directory.has(u)).length,
  sitemapOnly:[...canonical].filter(u=>!directory.has(u)).sort(),
  directoryOnly:[...directory].filter(u=>!canonical.has(u)).sort(),
  limitation:'Confirm export completeness, canonical status and eligibility before changing or submitting any URL.'};
}
export function reconcileCatalystFreshness(mainXml,catalystXml,origin){
 const main=new Map(freshTickerQueue(mainXml,origin).map(r=>[r.url,r.lastModified]));
 const changed=freshTickerQueue(catalystXml,origin);
 return {compared:changed.length,missing:changed.filter(r=>!main.has(r.url)),
  newerThanMain:changed.filter(r=>main.has(r.url)&&Date.parse(r.lastModified)>Date.parse(main.get(r.url))).map(r=>({...r,mainLastModified:main.get(r.url)})),
  limitation:'Check coordinated cache timestamps and qualifying filing data before treating discrepancies as defects.'};
}
// Compare actual, same-dimension reports only. Missing rows remain unmeasured.
export function compareMeasuredCtr(previous,current){
 if(previous.source!==current.source||previous.dimension!==current.dimension)throw Error('Incompatible CTR reports');
 const earlier=new Map(previous.opportunities.map(r=>[r.term,r]));
 return current.opportunities.filter(r=>earlier.has(r.term)).map(r=>{
  const old=earlier.get(r.term);
  return {term:r.term,previous:{clicks:old.clicks,impressions:old.impressions,position:old.position,ctr:old.ctr},current:{clicks:r.clicks,impressions:r.impressions,position:r.position,ctr:r.ctr},ctrChange:r.ctr-old.ctr};
 });
}

// Operator-verified live external link observations, not outreach attempts or AI citations.
// A referring domain is not automatically authoritative.
export function verifiedReferringLinks(records,urls,origin){
 if(!Array.isArray(records))throw Error('Referring evidence must be an array');
 const inventory=new Set(urls),seen=new Set(),rows=[];
 for(const r of records){
  const from=new URL(r.referringUrl),to=new URL(r.targetUrl);
  const site=new URL(origin).hostname.replace(/^www\./,'');
  if(!['https:','http:'].includes(from.protocol)||from.username||from.password||from.hostname.replace(/^www\./,'')===site||from.hostname.endsWith('.'+site)||!inventory.has(to.href)||!Number.isFinite(Date.parse(r.observedAt))||r.status!=='verified-live-link')throw Error('Invalid verified referring evidence');
  const key=from.href+'\n'+to.href;
  if(seen.has(key))continue;
  seen.add(key);rows.push({referringUrl:from.href,targetUrl:to.href,observedAt:new Date(r.observedAt).toISOString()});
 }
 return {links:rows,distinctReferringDomains:new Set(rows.map(r=>new URL(r.referringUrl).hostname.replace(/^www\./,''))).size,
  limitation:'Only supplied independently verified live links; editorial quality and authority require manual review.'};
}
