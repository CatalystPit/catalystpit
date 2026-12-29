// Offline operator projection of the current canonical inventory and actual AI observations.
// Never fetch, post, infer rankings, or generate public crawlable UTM URLs.
import { isSiteCitation } from './citation-domain.mjs';
const CHANNELS=['youtube','instagram','facebook','x','linkedin'];
function publicUrl(raw,origin){
 try {
  const u=new URL(raw);
  if(u.origin!==origin||u.protocol!=='https:'||u.username||u.password||u.search||u.hash||/^\/(?:api|account|admin|sign-in|sign-up|watchlist|portfolio|settings)(?:\/|$)/i.test(u.pathname))return null;
  return u.href;
 }catch{return null;}
}
export function distributionInventory(urls,origin){
 const canonical=[...new Set(urls.map(u=>publicUrl(u,origin)).filter(Boolean))].sort();
 return canonical.map(url=>({url,links:Object.fromEntries(CHANNELS.map(channel=>{
  const u=new URL(url);u.searchParams.set('utm_source',channel);u.searchParams.set('utm_medium','social');u.searchParams.set('utm_campaign','research_distribution');
  return [channel,u.href];
 }))}));
}
// One count per actual prompt response per exact hostname. Not a brand ownership map,
// citation share estimate or a web search ranking. Keep providers separated.
export function competitorEvidence(panels,origin){
 const groups=new Map(), seen=new Set();
 for(const panel of panels)for(const r of panel?.results??[]){
  if(!r.platform||!r.query||!['cited','not-cited','not-tested'].includes(r.outcome))throw Error('Invalid panel row');
  const key=r.platform+'\n'+r.query;
  if(seen.has(key))throw Error('Duplicate provider/prompt across panels');
  seen.add(key);
  const g=groups.get(r.platform)??{provider:r.platform,planned:0,tested:0,cited:0,domains:new Map(),gaps:[]};g.planned++;
  if(r.outcome!=='not-tested'){
   if(!Number.isFinite(Date.parse(r.observedAt)))throw Error('Missing observation date');
   const links=(r.citedUrls??[]).map(raw=>new URL(raw));
   if(links.some(u=>!['https:','http:'].includes(u.protocol)||u.username||u.password))throw Error('Invalid citation URL');
   const domains=[...new Set(links.filter(u=>!isSiteCitation(u,origin)).map(u=>u.host.toLowerCase().replace(/^www\./,'')))];
   const own=links.some(u=>isSiteCitation(u,origin));
   if(own!==(r.outcome==='cited'))throw Error('Citation outcome disagrees with observed links');
   g.tested++;if(own)g.cited++;
   for(const host of domains)g.domains.set(host,(g.domains.get(host)||0)+1);
   if(!own)g.gaps.push({query:r.query,target:r.expectedTickerUrl??r.expectedFeatureUrl??null,observedAt:r.observedAt,otherSources:links.map(u=>u.href),next:'Review actual answer and source evidence before changing the target'});
  }
  groups.set(r.platform,g);
 }
 return [...groups.values()].map(g=>({provider:g.provider,planned:g.planned,tested:g.tested,cited:g.cited,domains:[...g.domains].map(([host,observations])=>({host,observations})).sort((a,b)=>b.observations-a.observations||a.host.localeCompare(b.host)),gaps:g.gaps}));
}

