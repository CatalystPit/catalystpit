import { readFile,writeFile } from 'node:fs/promises';
import { sitemapLocations,inventory,stratifiedSample,parseRobots,robotsAllowed,pageSignals,searchOpportunities,aiReport,monitoringQueries,indexCoverageReport,linkCoverage,freshTickerQueue,emergingPageQueue } from './lib/search-observatory.mjs';
const args=process.argv.slice(2);
const opt=name=>{const i=args.indexOf('--'+name);return i>=0?args[i+1]:null;};
const origin=new URL(opt('origin')||'https://www.catalystpit.com').origin;
const sample=Number(opt('sample')??2);
if(!Number.isInteger(sample)||sample<0||sample>10)throw Error('--sample must be 0–10 per page family');
const fetchText=async(url)=>{
  const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(25000),headers:{'User-Agent':'CatalystPit-Search-Health/1.0'}});
  return {status:res.status,headers:Object.fromEntries(res.headers),html:await res.text()};
};
const robots=await fetchText(origin+'/robots.txt');
if(robots.status!==200)throw Error('Could not fetch robots.txt: '+robots.status);
const roots=[...robots.html.matchAll(/^Sitemap:\s*(\S+)\s*$/gmi)].map(m=>m[1]);
if(!roots.length)throw Error('No sitemap declarations');
const docs={},queue=[...new Set(roots)];
while(queue.length){
  const url=queue.shift();
  if(Object.hasOwn(docs,url))continue;
  if(new URL(url).origin!==origin)throw Error('Unexpected sitemap host: '+url);
  const res=await fetchText(url);
  if(res.status!==200)throw Error('Sitemap failed: '+url+' '+res.status);
  docs[url]=res.html;const parsed=sitemapLocations(res.html);
  if(parsed.kind==='index')queue.push(...parsed.entries);
  if(Object.keys(docs).length>100)throw Error('Excessive sitemap nesting');
}
const audit=inventory(docs,origin);
const rules=Object.fromEntries(['Googlebot','Bingbot','OAI-SearchBot','Claude-SearchBot','PerplexityBot'].map(a=>[a,parseRobots(robots.html,a)]));
const blocked=[];
for(const group of Object.values(audit.groups))for(const url of group){
  const u=new URL(url),agents=Object.keys(rules).filter(a=>!robotsAllowed(u.pathname+u.search,rules[a]));
  if(agents.length)blocked.push({url,agents});
}
const samples=[];
for(const item of stratifiedSample(audit.groups,sample)){
  try{const res=await fetchText(item.url);samples.push({...item,...pageSignals({url:item.url,...res})});}
  catch(e){samples.push({...item,issues:['fetch-failed'],error:e.message});}
}
const performance=[];
for(const source of ['google','bing'])for(const dimension of ['page','query']){
  const file=opt(source+'-'+dimension);
  if(file)performance.push(searchOpportunities(await readFile(file,'utf8'),{source,dimension,origin}));
}
const ai=[];
for(const platform of ['bing-ai','google-ai','chatgpt','gemini','claude','grok','perplexity','copilot']){
  const file=opt(platform);
  ai.push(file?aiReport(await readFile(file,'utf8'),{platform}):{platform,state:'not-measured'});
}
const indexReports=[];
const currentSitemap=new Set(Object.values(audit.groups).flat());
for(const engine of ['google','bing']){
  const file=opt(engine+'-index');
  if(file)indexReports.push({engine,...indexCoverageReport(await readFile(file,'utf8'),origin,{sitemapUrls:currentSitemap})});
}
// GSC exports each reason as its own CSV with just URL and Last crawled.
for(const [key,reason] of [['discovered','Discovered - currently not indexed'],['crawled','Crawled - currently not indexed'],['soft-404','Soft 404'],['noindex','Excluded by noindex tag'],['duplicate','Alternate page with proper canonical tag'],['redirect','Page with redirect'],['blocked','Blocked by robots.txt']]){
  const file=opt('google-'+key);
  if(file){
    const n=opt('google-'+key+'-total');
    indexReports.push({engine:'google',...indexCoverageReport(await readFile(file,'utf8'),origin,{reason,sitemapUrls:currentSitemap,total:n===null?null:Number(n)})});
  }
}
// Separately inspect examples from every observed issue/family, even if no longer submitted.
// An intentional redirect/noindex on a previously reported URL isn't a current sitemap defect.
const exclusions=[];
for(const report of indexReports){
  const groups={};
  for(const row of report.rows){if(row.kind!=='other-property')(groups[row.reason+' / '+row.kind]??=[]).push(row.url);}
  for(const selected of stratifiedSample(groups,sample)){
    const url=new URL(selected.url);
    try{exclusions.push({...selected,...pageSignals({url:url.href,...await fetchText(url.href)}),inCurrentSitemap:currentSitemap.has(url.href)});}
    catch(e){exclusions.push({...selected,issues:['fetch-failed'],error:e.message});}
  }
}
const links=opt('internal-links')?linkCoverage(await readFile(opt('internal-links'),'utf8'),audit.groups,origin):{state:'not-measured'};
const latest=docs[origin+'/sitemap-catalysts.xml'];
const recentChanges=latest?freshTickerQueue(latest,origin):[];
const emerging=emergingPageQueue(recentChanges,performance,currentSitemap);
const queueAll=monitoringQueries(audit.groups.ticker??[]);
const queryFile=opt('query-output');
if(queryFile)await writeFile(queryFile,JSON.stringify(queueAll,null,2)+'\n');
const publicAudit={files:audit.files,uniqueUrls:audit.uniqueUrls,groups:Object.fromEntries(Object.entries(audit.groups).map(([k,v])=>[k,v.length])),structuralProblems:audit.problems,robotsBlocked:blocked,samples,sampledCount:samples.length,queryUniverse:queueAll.length,queryFamilies:queueAll.length?queueAll[0].queries.length:0};
const report={observedAt:new Date().toISOString(),origin,coverage:publicAudit,performance,ai,indexReports,exclusions,links,recentChanges,emerging,limitations:['Sitemap discovery is not indexation. Actual index status requires engine reports.','HTTP checks are stratified samples, not a crawl of every page. Same-origin sitemap inventory and robots checks cover every URL.','No search volume/ranking/citation is inferred from a generated query. Search export rows and AI platforms remain distinct.','No page-query relationship is assumed from separate search exports.']};
if(opt('output'))await writeFile(opt('output'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({coverage:publicAudit,indexReports:indexReports.map(r=>({engine:r.engine,count:r.rows.length,reasons:r.reasons,families:r.families,reportedTotal:r.reportedTotal})),links:{state:links.state,unlinkedCandidates:links.unlinkedCandidates?.length},recentChangedTickers:recentChanges.length,performance:performance.map(p=>({source:p.source,dimension:p.dimension,rows:p.rows,top:p.opportunities.slice(0,10)})),ai:ai.map(a=>({platform:a.platform,state:a.state,rows:a.rows?.length})),limitations:report.limitations},null,2));
if(audit.problems.length||blocked.length||samples.some(s=>s.issues.length))process.exitCode=1;
