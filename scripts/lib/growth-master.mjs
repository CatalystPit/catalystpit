// Consolidate the existing inventory/action queue, query reports and citation observations.
// A coverage/readiness decision is not a ranking or citation outcome. No HTTP/DB/account actions.
import { candidateInventory } from './search-demand.mjs';
import { publicReaderContext } from '../../src/lib/seo/public-growth.mjs';
import { FEATURE_INTENTS, WORKSPACE_INTENTS } from '../../src/lib/seo/search-intents.mjs';
import { pathKind } from './search-observatory.mjs';

const PLATFORMS=['chatgpt','gemini','claude','grok','perplexity','copilot'];
export function featureAiPlan(urls,origin){
 const present=new Set(urls);
 // Separate from the frozen ticker panel; never change its denominator to hide poor results.
 return PLATFORMS.flatMap(platform=>FEATURE_INTENTS.filter(f=>present.has(origin+f.path)).map(f=>({
   platform,query:f.question,expectedFeatureUrl:origin+f.path,cohort:'public-feature',outcome:'not-tested',observedAt:null,citedUrls:[]
 })));
}
export function masterGrowthReview({urls,origin,followup,ai,featureAi,observedIntentQueues=[],crawlerEligibility=null}){
 const inventory=candidateInventory(urls,origin);
 const current=new Set(urls);
 const pages=followup.rows;
 const groups=new Map();
 for(const r of pages){
   const p=new URL(r.url).pathname,kind=pathKind(p),context=publicReaderContext(p),f=groups.get(kind)||{kind,pages:0,observedPageRows:0,technicalSamples:0,indexExamples:0,distributionContext:0};
   f.pages++;if(Object.keys(r.observedPageMetrics).length)f.observedPageRows++;
   if(r.httpSamples.length)f.technicalSamples++;if(r.indexExamples.length)f.indexExamples++;
   if(context)f.distributionContext++;groups.set(kind,f);
 }
 const presentFeatures=inventory.features.filter(f=>f.indexableCandidate);
 const absentFeatures=inventory.features.filter(f=>!f.indexableCandidate).map(f=>f.path);
 const topQueryRows=observedIntentQueues.map(q=>({engine:q.engine,reportedRows:q.rows.length,top10ZeroClick:q.rows.filter(r=>r.clicks===0&&r.position>0&&r.position<=10).length}));
 const state=(id,scope,evidence,next)=>({id,scope,evidence,next});
 return {
  scope:{uniqueInventory:current.size,tickerUrls:inventory.ticker.length,proposedTickerQueryCandidates:inventory.ticker.reduce((n,r)=>n+r.queries.length,0),
    eligibleFeatureQuestions:presentFeatures.length,missingFeatureDestinations:absentFeatures,workspaces:WORKSPACE_INTENTS,
    groups:[...groups.values()].sort((a,b)=>a.kind.localeCompare(b.kind))},
  nine:[
   state('ai','All stock candidates + public feature questions; frozen stock panel and separate feature panel',
    {tickerPanel:ai.byPlatform,featurePanel:featureAi.byPlatform},'Observe actual citations, source URLs and access gaps; keep aggregate engine AI reports separate.'),
   state('earned-authority','All eligible public research destinations',{state:'external-evidence-required'},'Check approved outreach replies, bounces and independently verify live editorial referring URLs; no inferred backlinks.'),
   state('original-research','All changed issuer and feature cohorts',{state:'source-validation-required'},'Use existing growth desk and source-linked article registry; promote verified material filings only.'),
   state('ctr','Distinct measured search dimensions',{queryReports:topQueryRows,pagesWithMeasuredMetrics:pages.filter(r=>Object.keys(r.observedPageMetrics).length).length},'Review observed page or actual paired page-query results; compare same engine and comparable periods before changing metadata.'),
   state('indexing','Every distinct current canonical sitemap URL',{actions:followup.summary.actions,offInventory:followup.summary.offInventory,crawlerEligibility:crawlerEligibility?.map(r=>({agent:r.agent,checked:r.checkedUrls,blocked:r.blocked.length}))??null},'Check actual engine indexing and bounded representative live samples. Eligibility is not indexing.'),
   state('editorial-expertise','All verified research assets and sources',{state:'external-evidence-required'},'Use public citation methodology, submit only relevant approved expert contributions; record published sources.'),
   state('newsletter','Public features and eligible stock research',{state:'analytics-required'},'Use existing signup/referral reports and distinguish attributed from unallocated totals.'),
   state('social','Public canonical destinations',{state:'analytics-required'},'Use tagged public URLs in approved campaigns and observe referral sessions; no new tracking services.'),
   state('retention','All public feature/stock research and existing free signed-in tools',{state:'analytics-required'},'Review actual human sessions, repeat visits, newsletter signups and free account registrations; no inferred totals.'),
  ],
  limitations:['The sitemap snapshot is the supplied input, not Google/Bing index coverage.','No reported rows means unmeasured, not zero; citation outcome is separate from referrals and crawler traffic.','All eligible stocks remain in the action queue. A bounded sample tests actual pages; it does not claim to crawl them all.','External links, authority and rankings require observed evidence; the review is never a guarantee.']
 };
}
