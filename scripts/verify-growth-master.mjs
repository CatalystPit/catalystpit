import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {INDEXABLE_ROUTES,canonical} from '../src/lib/seo.js';
import {FEATURE_INTENTS,WORKSPACE_INTENTS} from '../src/lib/seo/search-intents.mjs';
import {PUBLIC_SCREENS} from '../src/lib/screener-presets.mjs';
import {publicReaderContext,publicFeatureDistributionPaths,newsletterLink,answerAnchor,citationText} from '../src/lib/seo/public-growth.mjs';
import {campaignLink,researchShareTargets,SOCIAL_CHANNELS} from '../src/lib/seo/share-links.mjs';
import {stockAnswers} from '../src/lib/seo/stock-answers.mjs';
import {stockSearchAnswers} from '../src/lib/seo/stock-search-answers.mjs';
import {ESOA_PURCHASES,FILING_STORIES,storyPath,storyArticleSchema} from '../src/lib/research/filing-stories.mjs';
import {tickerEditorialLinks} from '../src/lib/seo/editorial-links.mjs';
import {growthFollowup,aiCoveragePanel,recordAiPanel} from './lib/growth-followup.mjs';
import {featureAiPlan,masterGrowthReview} from './lib/growth-master.mjs';
const origin='https://www.catalystpit.com';
const staticPaths=INDEXABLE_ROUTES.map(r=>r.path);
const fixed=publicFeatureDistributionPaths();
assert.equal(new Set(fixed).size,fixed.length);
assert.equal(fixed.length,FEATURE_INTENTS.length+PUBLIC_SCREENS.length+1);
for(const path of staticPaths){
 const ctx=publicReaderContext(path);
 const deliberatelyUnchanged=['/','/contact','/privacy','/terms','/disclaimer','/affiliates'].includes(path);
 assert.equal(!!ctx,!deliberatelyUnchanged,path);
 if(ctx){const n=new URL(newsletterLink(ctx));assert.equal(n.hostname,'newsletter.catalystpit.com');assert.equal(n.searchParams.get('utm_medium'),'website');}
}
for(const path of fixed){
 assert(staticPaths.includes(path),path);
 const context=publicReaderContext(path);
 assert.equal(context.kind,'feature');const url=origin+path;
 for(const source of SOCIAL_CHANNELS){const tag=new URL(campaignLink(url,source));assert.equal(tag.origin+tag.pathname,url);assert.equal(tag.searchParams.get('utm_source'),source);}
 assert.equal(researchShareTargets(url,context.title).copy,url);assert(citationText(url,context.title).includes(url));
}
for(const w of WORKSPACE_INTENTS){
 const c=publicReaderContext(w.path);
 assert.equal(c?.kind??null,w.state==='workspace-noindex'?'workspace':null);
 if(c)assert.equal(c.landing,w.landing);
}
for(const raw of ['/account','/u/example','/sign-in','/sign-up','/settings','/portfolio','/watchlist','/api/charts','/screener?portfolio=secret','/ticker/BRK-B','/ticker/BRK.B?private=1','/research/%2e%2e/account','/ticker/NONE','/ticker/A%2FB']){
 assert(!publicReaderContext(raw),raw);
}
assert.throws(()=>citationText(origin+'/ticker/AAPL?account=1','Foo'));
assert.throws(()=>answerAnchor('<script>'));assert.equal(answerAnchor('catalyst-topic'),'answer-catalyst-topic');
const n=12750,stockPaths=Array.from({length:n},(_,i)=>'/ticker/X'+i.toString(36).toUpperCase());
for(const p of stockPaths){const c=publicReaderContext(p);assert.equal(c.kind,'ticker');assert(c.path===p);assert.equal(new URL(campaignLink(origin+p,'youtube')).pathname,p);}
const now=Date.parse('2026-12-24T12:00:00Z'),v={symbol:'TEST',identity:{companyName:'Test issuer',assetType:'Stock'},market:{asOf:'2026-12-23',lastClose:5},coverage:{market:1}};
const anchors=[...stockAnswers(v),...stockSearchAnswers(v,now)].map(a=>answerAnchor(a.id));
assert.equal(new Set(anchors).size,anchors.length);
const urls=[...stockPaths,...staticPaths].map(p=>origin+p);
const f=growthFollowup({urls,origin});
const p=aiCoveragePanel(f);
const empty='platform,query,outcome,observed_at,cited_urls\n';
const ai=recordAiPanel(p.panel,empty,origin),feature=featureAiPlan(urls,origin);
assert.equal(feature.length,FEATURE_INTENTS.length*6);
assert.equal(new Set(feature.map(x=>x.platform+'\n'+x.query)).size,feature.length);
assert.equal(ai.byPlatform.every(x=>x.tested===0&&x.citationRateAmongTested===null),true);
const fe=recordAiPanel(feature,empty,origin);
const review=masterGrowthReview({urls,origin,followup:f,ai,featureAi:fe});
assert.equal(review.scope.tickerUrls,n);assert.equal(review.scope.proposedTickerQueryCandidates,n*14);
assert.equal(review.scope.uniqueInventory,urls.length);assert.deepEqual(review.scope.missingFeatureDestinations,[]);
assert.equal(review.nine.length,9);assert.equal(new Set(review.nine.map(x=>x.id)).size,9);
assert.equal(review.nine[0].evidence.featurePanel.every(x=>x.tested===0&&x.citationRateAmongTested===null),true);
assert(review.nine.some(x=>x.id==='earned-authority'&&x.evidence.state==='external-evidence-required'));
const absentUrls=urls.filter(u=>u!==origin+FEATURE_INTENTS[0].path);
const absent=featureAiPlan(absentUrls,origin);
assert.equal(absent.length,feature.length-6);
const story=FILING_STORIES.find(x=>x.slug.startsWith('esoa-'));
assert(story&&story.sources.length===3&&story.table.rows.length===4);
assert.equal(ESOA_PURCHASES.reduce((a,r)=>a+r.shares,0),115775);
assert.equal(ESOA_PURCHASES.reduce((a,r)=>a+r.shares*r.priceCents,0),99439175);
assert.equal(story.answer.includes('86.4%'),true);assert(story.answer.includes('$994,392'));
assert(story.sections.flatMap(s=>s.paragraphs).join(' ').includes('27.9%'));
assert(tickerEditorialLinks('ESOA').some(x=>x.path===storyPath(story)));
assert(story.method.includes('signature dates'));
const schema=storyArticleSchema(story,canonical,'CatalystPit');assert.equal(schema.author.name,'Catalyst Pit Research');assert.equal(schema.publisher['@id'],canonical('/')+'#organization');
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
assert(read('src/lib/cp-shared.jsx').includes('<PublicGrowthLinks key={pathname} pathname={pathname}'));
assert(read('src/app/research/PublicGrowthLinks.jsx').includes('publicReaderContext(pathname)'));
assert(read('src/app/ticker/[symbol]/StockAnswers.jsx').includes('id={answerAnchor(a.id)}'));
assert(read('src/app/research/editorial-standards/page.jsx').includes('id="cite-research"'));
console.log('PASS MASTER GROWTH: '+n+' stock identities; '+fixed.length+' tagged public feature/screen destinations; '+staticPaths.length+' core route dispositions; '+feature.length+' separate AI feature observations planned, not measured; nine evidence stages, ESOA exact arithmetic and privacy boundaries');
