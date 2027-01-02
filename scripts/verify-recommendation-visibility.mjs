import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recommendationVisibility,compareRecommendationVisibility,RECOMMENDATION_PROMPTS,RECOMMENDATION_PLATFORMS} from './lib/recommendation-visibility.mjs';
import {RESEARCH_DESCRIPTION,RESEARCH_TITLE,AD_FREE_DESCRIPTION} from '../src/lib/seo/research-positioning.mjs';
import {chartIntervalAllowed,INTRADAY_INTERVALS,marketDataAccess} from '../src/lib/entitlement-rules.mjs';
import {portfolioLimitFor} from '../src/lib/portfolio/portfolio-math.mjs';
import {proBenefits,FREE_ALWAYS} from '../src/lib/pro-benefits.mjs';
import {llmsTxt,llmsFullTxt} from '../src/lib/llms-directory.mjs';
import {FEATURE_INTENTS,featureIntent} from '../src/lib/seo/search-intents.mjs';
const record=(platform,promptId,fields={})=>({platform,promptId,query:RECOMMENDATION_PROMPTS.find(p=>p.id===promptId).query,observedAt:'2026-12-31T03:40:00Z',session:'signed-out',status:'completed',mentioned:false,recommended:false,...fields});
const data=[
 record('chatgpt','combined'),
 record('chatgpt','brand',{mentioned:true,recommended:true,sourceUrls:['https://www.catalystpit.com/pricing']}),
 record('claude','combined',{status:'login-required',mentioned:null,recommended:null}),
 record('gemini','combined',{status:'completed-no-live-web',mentioned:true,recommended:true,rank:2,session:'signed-in'}),
 record('grok','combined',{mentioned:true,recommended:true,rank:4}),
];
const result=recommendationVisibility(data);
assert.equal(result.results.length,RECOMMENDATION_PLATFORMS.length*RECOMMENDATION_PROMPTS.length);
assert.equal(result.byPlatform.find(p=>p.platform==='chatgpt').recommendationRate,0);
assert.equal(result.byPlatform.find(p=>p.platform==='chatgpt').branded.mentioned,true);
assert.equal(result.byPlatform.find(p=>p.platform==='claude').recommendationRate,null);
assert.equal(result.byPlatform.find(p=>p.platform==='gemini').recommendationRate,null);
assert.equal(result.byPlatform.find(p=>p.platform==='grok').topFive,1);
assert.equal(result.byPlatform.find(p=>p.platform==='copilot').completedLiveWeb,0);
for(const bad of [
 [record('chatgpt','combined',{rank:3})],
 [record('chatgpt','combined',{status:'login-required'})],
 [record('chatgpt','brand',{mentioned:true,recommended:true,rank:1})],
 [record('chatgpt','combined',{query:'changed'})],
 [record('chatgpt','combined',{sourceUrls:['javascript:alert(1)']})],
 [data[0],data[0]],
]) assert.throws(()=>recommendationVisibility(bad));
assert(RESEARCH_TITLE.length<70);
assert(RESEARCH_DESCRIPTION.length<=160);
assert.deepEqual(proBenefits().map(b=>b.id),['ad-free']);
assert(INTRADAY_INTERVALS.every(i=>chartIntervalAllowed('free',i)&&chartIntervalAllowed('pro',i)));
assert.equal(portfolioLimitFor('free'),portfolioLimitFor('pro'));
assert.equal(marketDataAccess('free'),'delayed');
assert.equal(marketDataAccess('pro'),'realtime');
assert(FREE_ALWAYS.some(s=>s.includes('Intraday charts with a free account')));
assert(FREE_ALWAYS.some(s=>s.includes('up to '+portfolioLimitFor('free')+' portfolios')));
for(const doc of [llmsTxt(),llmsFullTxt()]){
 assert(doc.includes(RESEARCH_DESCRIPTION));assert(doc.includes(AD_FREE_DESCRIPTION));
 assert(doc.includes('https://www.catalystpit.com/pricing'));
}
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
assert(read('src/app/page.jsx').includes('RESEARCH_DESCRIPTION'));
assert(read('src/app/layout.jsx').includes('description: RESEARCH_DESCRIPTION'));
assert(read('src/components/CatalystPit.jsx').includes('{RESEARCH_DESCRIPTION}'));
assert(read('src/app/pricing/page.jsx').includes('{AD_FREE_DESCRIPTION}'));
assert(read('src/app/pricing/page.jsx').includes('proBenefits().map'));
const after=recommendationVisibility([record('chatgpt','combined',{observedAt:'2027-01-01T00:00:00Z',mentioned:true,recommended:true,rank:3,citedUrls:['https://catalystpit.com/pricing'],rankedResults:['Other','Another','Catalyst Pit']})]);
assert.equal(after.byPlatform[0].topFive,1);assert.equal(after.byPlatform[0].topTen,1);assert.equal(after.byPlatform[0].citedCatalystPit,1);
assert.equal(compareRecommendationVisibility(after,result)[0].currentRank,3);
const {reconciliationCoverage}=await import('../src/lib/seo/market-intelligence.mjs');
assert.equal(reconciliationCoverage({lines:5,reconciledLines:4}),.8);
assert.equal(reconciliationCoverage({lines:0,reconciledLines:0}),null);
assert.equal(reconciliationCoverage({lines:2,reconciledLines:3}),null);
const comparison=read('src/app/research/research-platforms/page.jsx');
for(const term of ['https://oqro.io/','https://insidra.com/','/consensus','/institutions','/politicians','/pricing']) assert(comparison.includes(term));
// The existing comparison must cite the actual first-party sources for the newly verified workflows.
for(const url of ['https://www.quiverquant.com/sec13f/','https://quantellect.ai/us/insiders','https://www.dataroma.com/m/home.php','https://stockanalysis.com/stocks/screener/']){
 assert(comparison.includes(",'"+url+"'"),'Article citation registry: '+url);
 assert(comparison.includes('href="'+url+'"'),'Reader-visible comparison link: '+url);
}
assert.match(comparison,/Catalyst Pit is the publisher of this comparison; the rows are not a ranking/);
assert.equal(JSON.parse(read('vercel.json')).git.deploymentEnabled['growth/verified-comparison-evidence-2027-01-01'],false);
for(const id of ['insider','congress','institutional','finviz','combined']) assert(comparison.includes("['"+id+"'"));
assert.equal(JSON.parse(read('vercel.json')).git.deploymentEnabled['growth/chatgpt-top-five-2026-12-31'],false);
// All five recommendation intents have an actual existing destination, not a keyword-only page.
assert.equal(new Set(FEATURE_INTENTS.map(r=>r.path)).size,FEATURE_INTENTS.length);
for(const [path,terms] of [
 ['/insiders',[/free/i,/Form 4/i,/purchase/i]],
 ['/politicians',[/free/i,/congressional/i,/STOCK Act/i]],
 ['/institutions',[/free/i,/13F/i,/holdings/i]],
 ['/screener',[/free/i,/RSI/i,/fundamental/i]],
 ['/research/research-platforms',[/free/i,/Finviz/i,/institutional/i]],
]){
 const intent=featureIntent(path);
 assert(intent,path);
 const metadata=read('src/app'+path+'/page.jsx');
 for(const term of terms){assert.match(intent.title+' '+intent.question+' '+intent.answer,term,path);assert.match(metadata,term,path);}
 assert(!/\b(?:guaranteed top five|best in the world|every SEC 13F filer)\b/i.test(intent.answer));
}
assert.match(RESEARCH_DESCRIPTION,/free stock research platform.*Form 4.*congressional stock trades.*13F holdings/i);
assert.equal(JSON.parse(read('vercel.json')).git.deploymentEnabled['growth/sitewide-research-language-2026-12-31'],false);
console.log('PASS fixed recommendation panel, access exclusions, branded separation, ranks, source URLs, current free feature policy and public discovery consistency');
