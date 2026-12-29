import { pathKind, monitoringQueries, parseCsv, stratifiedSample } from './search-observatory.mjs';
import { isSiteCitation } from './citation-domain.mjs';
const PLATFORMS=['chatgpt','gemini','claude','grok','perplexity','copilot'];
const ownUrl=(raw,origin)=>{
  try{const u=new URL(raw);return u.origin===origin&&!u.hash&&!u.search&&!u.username&&!u.password?u.href:null;}catch{return null;}
};
const metrics=r=>({clicks:r.clicks,impressions:r.impressions,position:r.position,ctr:r.ctr});
// Each URL appears once in the current sitemap inventory. Page observations and
// query observations remain separate; no assumed page/query associations.
export function growthFollowup({urls,origin,performance=[],indexReports=[],samples=[]}){
  const eligible=[...new Set(urls.map(u=>ownUrl(u,origin)).filter(Boolean))].sort();
  const pageMap=new Map(),queryQueue=[],indexMap=new Map(),sampleMap=new Map();
  for(const p of performance){
    if(p.dimension==='query'){
      for(const r of p.opportunities)if(r.clicks===0&&r.position>0&&r.position<=10)
        queryQueue.push({engine:p.source,query:r.term,...metrics(r),intent:r.intent});
    }else if(p.dimension==='page'){
      for(const r of p.opportunities){
        const u=ownUrl(r.term,origin);if(!u)continue;
        if(!pageMap.has(u))pageMap.set(u,{});
        const byEngine=pageMap.get(u);
        if(Object.hasOwn(byEngine,p.source))throw Error('Duplicate page observation for engine; use one reporting segment');
        byEngine[p.source]=metrics(r);
      }
    }
  }
  const push=(map,key,value)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(value);};
  for(const report of indexReports)for(const row of report.rows){
    const u=ownUrl(row.url,origin);if(u)push(indexMap,u,{engine:report.engine,reason:row.reason,lastCrawled:row.lastCrawled});
  }
  for(const s of samples){
    const u=ownUrl(s.url,origin);if(u)push(sampleMap,u,{status:s.status??null,issues:s.issues??[]});
  }
  const eligibleSet=new Set(eligible),rows=eligible.map(url=>{
    const observed=pageMap.get(url)??{},indexExamples=indexMap.get(url)??[],httpSamples=sampleMap.get(url)??[];
    const observedMetrics=Object.values(observed);
    const top10Zero=observedMetrics.some(r=>r.clicks===0&&r.position>0&&r.position<=10);
    const sampledProblem=httpSamples.some(s=>s.issues.length);
    const recovery=indexExamples.some(r=>/discovered|crawled.*not indexed|soft 404/i.test(r.reason));
    const action=sampledProblem?'inspect-live-technical-issue':top10Zero?'review-observed-serp':recovery?'inspect-indexing-example':indexExamples.length?'confirm-exclusion-intent':'monitor';
    return {url,family:pathKind(new URL(url).pathname),action,observedPageMetrics:observed,indexExamples,httpSamples};
  });
  const priority={'inspect-live-technical-issue':0,'review-observed-serp':1,'inspect-indexing-example':2,'confirm-exclusion-intent':3,'monitor':4};
  // Never sum impressions across engines or page and query dimensions.
  const maxImpressions=r=>Math.max(0,...Object.values(r.observedPageMetrics).map(x=>x.impressions));
  rows.sort((a,b)=>priority[a.action]-priority[b.action]||maxImpressions(b)-maxImpressions(a)||a.url.localeCompare(b.url));
  const offInventory=[...new Set([...indexMap.keys(),...pageMap.keys()])].filter(url=>!eligibleSet.has(url)).sort().map(url=>({
    url,indexExamples:indexMap.get(url)??[],observedPageMetrics:pageMap.get(url)??{},action:'verify-canonical-or-intent-before-submission'
  }));
  queryQueue.sort((a,b)=>b.impressions-a.impressions||a.engine.localeCompare(b.engine)||a.query.localeCompare(b.query));
  const summary={inventory:rows.length,tickerUrls:rows.filter(r=>r.family==='ticker').length,
    actions:Object.fromEntries(Object.keys(priority).map(a=>[a,rows.filter(r=>r.action===a).length])),
    queryOpportunities:queryQueue.length,offInventory:offInventory.length};
  return {summary,rows,queryQueue,offInventory,limitations:['Sitemap membership is not proved indexation. Missing search rows are unmeasured, not zero.',
    'Search Console exclusion examples may be capped; off-inventory URLs may be intentional redirects or noindex.',
    'Page and query observations are separate; no attribution without an actual paired report.']};
}
// Stable panel: a bounded set of real high-demand page rows and a reproducible,
// evenly spaced sample of the remaining universe. All tickers retain all queries.
export function aiCoveragePanel(followup,{demandCount=6,universeCount=12}={}){
  const tickerRows=followup.rows.filter(r=>r.family==='ticker');
  const all=monitoringQueries(tickerRows.map(r=>r.url).sort());
  const ranked=tickerRows.filter(r=>r.action==='review-observed-serp').slice(0,demandCount).map(r=>r.url);
  const chosen=new Set(ranked);
  const remainder=tickerRows.filter(r=>!chosen.has(r.url)).map(r=>r.url);
  for(const item of stratifiedSample({ticker:remainder},universeCount))chosen.add(item.url);
  const chosenQueries=all.filter(r=>chosen.has(r.canonicalUrl));
  const panel=PLATFORMS.flatMap(platform=>chosenQueries.flatMap(r=>[r.queries[1],r.queries[2]].map(query=>({
    platform,query,expectedTickerUrl:r.canonicalUrl,cohort:ranked.includes(r.canonicalUrl)?'observed-page-opportunity':'universe-sample',outcome:'not-tested',observedAt:null,citedUrls:[]
  }))));
  return {all,platforms:PLATFORMS,panel,scope:'Frozen manual non-brand panel; measure actual citations only. Expected ticker URL is a research target, not an expected citation.'};
}
// A frozen plan is separate from observations; previously observed outcomes never carry
// forward into a new period. Ad hoc prompt cohorts must also be explicitly registered.
export function validateAiPlan(plan,origin){
  if(!Array.isArray(plan))throw Error('AI plan must be an array');
  const keys=new Set();
  return plan.map(p=>{
    if(!PLATFORMS.includes(p.platform)||typeof p.query!=='string'||!p.query.trim()||p.query!==p.query.trim())throw Error('Invalid AI plan prompt');
    const key=p.platform+'\n'+p.query;
    if(keys.has(key))throw Error('Duplicate AI plan prompt');
    keys.add(key);
    for(const target of [p.expectedTickerUrl,p.expectedFeatureUrl])if(target!=null&&!ownUrl(target,origin))throw Error('Invalid AI plan target');
    return {...p,outcome:'not-tested',observedAt:null,citedUrls:[]};
  });
}
export function recordAiPanel(panel,csv,origin){
  panel=validateAiPlan(panel,origin);
  const known=new Map(panel.map(p=>[p.platform+'\n'+p.query,p])),seen=new Set();
  for(const row of parseCsv(csv)){
    const key=row.platform+'\n'+row.query;
    if(!known.has(key)||seen.has(key)||!['cited','not-cited'].includes(row.outcome)||!Number.isFinite(Date.parse(row.observedat)))
      throw Error('Incomplete, duplicate or unmatched panel observation');
    seen.add(key);
    const urls=(row.citedurls??'').split(';').filter(Boolean).map(s=>new URL(s));
    if(urls.some(u=>!['https:','http:'].includes(u.protocol)||u.username||u.password))throw Error('Invalid source URL');
    const citedHere=urls.some(u=>isSiteCitation(u,origin));
    if((row.outcome==='cited')!==citedHere)throw Error('Outcome contradicts observed source links');
    known.set(key,{...known.get(key),outcome:row.outcome,observedAt:new Date(row.observedat).toISOString(),citedUrls:urls.map(u=>u.href)});
  }
  const results=[...known.values()];
  return {results,byPlatform:PLATFORMS.map(platform=>{
    const rows=results.filter(r=>r.platform===platform),tested=rows.filter(r=>r.outcome!=='not-tested').length,cited=rows.filter(r=>r.outcome==='cited').length;
    return {platform,planned:rows.length,tested,cited,citationRateAmongTested:tested?cited/tested:null};
  })};
}

