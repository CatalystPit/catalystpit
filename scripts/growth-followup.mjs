// Offline operator report. Input local sitemap exports and Search Console examples;
// no production writes, external AI calls or fabricated measurements.
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {inventory,indexCoverageReport,searchOpportunities,parseRobots,robotsAllowed,linkCoverage} from './lib/search-observatory.mjs';
import {growthFollowup,aiCoveragePanel,recordAiPanel,validateAiPlan} from './lib/growth-followup.mjs';
import {candidateInventory,demandFamily} from './lib/search-demand.mjs';
import {recommendationVisibility,compareRecommendationVisibility} from './lib/recommendation-visibility.mjs';
import {featureAiPlan,masterGrowthReview} from './lib/growth-master.mjs';
import {distributionInventory,competitorEvidence} from './lib/distribution-evidence.mjs';
import {reconcileTickerDirectory,reconcileCatalystFreshness,compareMeasuredCtr,verifiedReferringLinks} from './lib/discovery-reconciliation.mjs';
const args=process.argv.slice(2),opt=k=>{const i=args.indexOf('--'+k);if(i<0)return null;if(!args[i+1]||args[i+1].startsWith('--'))throw Error('Missing value for '+k);return args[i+1];};
const read=async k=>opt(k)?readFile(opt(k),'utf8'):null;
const origin=new URL(opt('origin')||'https://www.catalystpit.com').origin;
if(!opt('sitemaps')||!opt('output')||!opt('period'))throw Error('Specify --sitemaps directory --period actual report scope --output private.json');
const dir=opt('sitemaps'),docs={};
for(const file of await readdir(dir))if(/^sitemap.*\.xml$/.test(file))docs[origin+'/'+file]=await readFile(join(dir,file),'utf8');
if(!Object.keys(docs).length)throw Error('No XML sitemap exports');
const audit=inventory(docs,origin),urls=Object.values(audit.groups).flat(),urlSet=new Set(urls);
const performance=[];
for(const source of ['google','bing'])for(const dimension of ['page','query']){
  const csv=await read(source+'-'+dimension);
  if(csv)performance.push(searchOpportunities(csv,{source,dimension,origin}));
}
const indexReports=[];
for(const [key,reason] of [['discovered','Discovered - currently not indexed'],['crawled','Crawled - currently not indexed'],['soft-404','Soft 404'],['noindex','Excluded by noindex tag'],['duplicate','Alternate page with proper canonical tag'],['redirect','Page with redirect'],['blocked','Blocked by robots.txt']]){
  const csv=await read('google-'+key);if(csv)indexReports.push({engine:'google',...indexCoverageReport(csv,origin,{reason,sitemapUrls:urlSet})});
}
const auditInput=await read('observatory');
const parsedAudit=auditInput?JSON.parse(auditInput):null;
// Only actual HTML samples for the same origin are carried forward.
const samples=parsedAudit?.origin===origin?[...(parsedAudit.coverage?.samples??[]),...(parsedAudit.exclusions??[])]:[];
const followup=growthFollowup({urls,origin,performance,indexReports,samples});
const panel=aiCoveragePanel(followup);
const aiCsv=await read('ai-observations');
const frozen=await read('ai-frozen-panel');
if(frozen)panel.panel=validateAiPlan(JSON.parse(frozen),origin);
const ai=recordAiPanel(panel.panel,aiCsv??'platform,query,outcome,observed_at,cited_urls\n',origin);
const robots=await read('robots');
const agents=['Googlebot','Bingbot','OAI-SearchBot','Claude-SearchBot','PerplexityBot'];
const crawlerEligibility=robots?agents.map(agent=>{const rules=parseRobots(robots,agent);return {agent,checkedUrls:urls.length,blocked:urls.filter(raw=>{const u=new URL(raw);return !robotsAllowed(u.pathname+u.search,rules);})};}):null;
const searchIntents=candidateInventory(urls,origin);
const featurePanel=featureAiPlan(urls,origin);
const featureAi=recordAiPanel(featurePanel,await read('feature-ai-observations')??'platform,query,outcome,observed_at,cited_urls\n',origin);
const observedIntentQueues=performance.filter(p=>p.dimension==='query').map(p=>({engine:p.source,rows:p.opportunities.map(r=>({query:r.term,intent:demandFamily(r.term),impressions:r.impressions,clicks:r.clicks,position:r.position}))}));
const master=masterGrowthReview({urls,origin,followup,ai,featureAi,observedIntentQueues,crawlerEligibility});
const additionalPlan=await read('ai-additional-plan'),additionalCsv=await read('ai-additional-observations');
if(additionalCsv&&!additionalPlan)throw Error('Additional AI observations require a registered plan');
const additionalAi=additionalPlan?recordAiPanel(validateAiPlan(JSON.parse(additionalPlan),origin),additionalCsv??'platform,query,outcome,observed_at,cited_urls\n',origin):null;
const directoryExport=await read('directory-links');
const directoryReconciliation=directoryExport?reconcileTickerDirectory(urls,directoryExport.split(/\r?\n/).filter(Boolean),origin):null;
const mainXml=docs[origin+'/sitemap.xml'],catalystXml=docs[origin+'/sitemap-catalysts.xml'];
const freshnessReconciliation=mainXml&&catalystXml&&/<urlset\b/i.test(mainXml)?reconcileCatalystFreshness(mainXml,catalystXml,origin):null;
const links=await read('observed-links');
const linkReconciliation=links?linkCoverage(links,audit.groups,origin):null;
const referringEvidence=await read('verified-referring-links');
const verifiedLinks=referringEvidence?verifiedReferringLinks(JSON.parse(referringEvidence),urls,origin):null;
const ctrComparisons=[];
for(const report of performance){
  const previous=await read('previous-'+report.source+'-'+report.dimension);
  if(previous){
    if(!opt('previous-period'))throw Error('Previous performance requires actual --previous-period');
    const old=searchOpportunities(previous,{source:report.source,dimension:report.dimension,origin});
    ctrComparisons.push({engine:report.source,dimension:report.dimension,previousPeriod:opt('previous-period'),currentPeriod:opt('period'),rows:compareMeasuredCtr(old,report)});
  }
}
const competitorGaps={ticker:competitorEvidence([ai],origin),feature:competitorEvidence([featureAi],origin),additional:additionalAi?competitorEvidence([additionalAi],origin):null};
if(opt('distribution-output'))await writeFile(opt('distribution-output'),JSON.stringify(distributionInventory(urls,origin),null,2)+'\n');
const recommendationInput=await read('recommendation-observations');
const recommendations=recommendationVisibility(recommendationInput?JSON.parse(recommendationInput):[]);
const previousRecommendations=await read('previous-recommendation-observations');
const recommendationChanges=previousRecommendations?compareRecommendationVisibility(recommendations,recommendationVisibility(JSON.parse(previousRecommendations))):null;
const out={recommendations,recommendationChanges,verifiedLinks,directoryReconciliation,freshnessReconciliation,linkReconciliation,ctrComparisons,additionalAi,master,competitorGaps,featureAi,searchIntents,observedIntentQueues,observedAt:new Date().toISOString(),reportPeriod:opt('period'),origin,sitemapIssues:audit.problems,crawlerEligibility,followup,panel,ai};
await writeFile(opt('output'),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({summary:followup.summary,ai:ai.byPlatform,featureAi:featureAi.byPlatform,masterScope:master.scope,sitemapIssues:audit.problems.length,
  crawlerEligibility:crawlerEligibility?.map(r=>({agent:r.agent,checked:r.checkedUrls,blocked:r.blocked.length})),indexExamples:indexReports.map(r=>({reasons:r.reasons,scope:r.scope}))},null,2));

