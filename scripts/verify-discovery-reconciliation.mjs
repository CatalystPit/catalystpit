import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FILING_STORIES,storyArticleSchema} from '../src/lib/research/filing-stories.mjs';
import {newsStories,newsSitemapXml} from '../src/lib/seo/news-discovery.mjs';
import {changedEditorialUrls,submitUrls} from '../src/lib/seo/indexnow.mjs';
import {recordAiPanel,validateAiPlan} from './lib/growth-followup.mjs';
import {competitorEvidence} from './lib/distribution-evidence.mjs';
import {reconcileTickerDirectory,reconcileCatalystFreshness,compareMeasuredCtr,verifiedReferringLinks} from './lib/discovery-reconciliation.mjs';
import {sitemapLocations,searchOpportunities} from './lib/search-observatory.mjs';
const origin='https://www.catalystpit.com',canonical=p=>origin+p,now=Date.parse('2026-12-28T12:00Z');
const story=(slug,published)=>({slug,published,news:true,title:'A & B',answer:'Answer',sources:[{}],table:{rows:[['x']]}});
const recent=story('recent','2026-12-27'),old=story('older','2026-12-25'),future=story('future','2026-12-29'),invalid={...recent,slug:'no-source',sources:[]};
const all=[old,recent,future,invalid,story('invalid-date','2026-02-30')];
assert.deepEqual(newsStories(now,all),[recent]);
const live=newsSitemapXml(canonical,'Catalyst Pit',now,all);
assert.match(live,/<news:publication_date>2026-12-27/);assert.match(live,/A &amp; B/);
assert.deepEqual(sitemapLocations(live).entries,[canonical('/research/recent')]);
const quiet=newsSitemapXml(canonical,'Catalyst Pit',now,[old,future,invalid]);
assert.deepEqual(sitemapLocations(quiet).entries,[canonical('/research/older')]);
assert.doesNotMatch(quiet,/<news:news>/);assert.match(quiet,/<lastmod>2026-12-25/);
assert.equal(sitemapLocations(newsSitemapXml(canonical,'Catalyst Pit',now,[future,invalid])).entries.length,0);
assert.deepEqual(changedEditorialUrls({now,stories:all}),[canonical('/research/recent')]);
assert.deepEqual(changedEditorialUrls({now,stories:[old]}),[]);
let calls=0;
const submitted=await submitUrls([...changedEditorialUrls({now,stories:all}),...changedEditorialUrls({now,stories:all}),canonical('/ticker/ABC')],{fetchImpl:async(url,opts)=>{calls++;assert.deepEqual(JSON.parse(opts.body).urlList,[canonical('/research/recent'),canonical('/ticker/ABC')]);return {status:202};}});
assert.equal(calls,1);assert.equal(submitted.submitted,2);assert.equal(submitted.ok,true);
const plan=[{platform:'chatgpt',query:'Test actual citation',expectedFeatureUrl:canonical('/screener')}];
const header='platform,query,outcome,observed_at,cited_urls\n',csv=url=>header+'chatgpt,Test actual citation,cited,2026-12-28T12:00:00Z,'+url+'\n';
for(const url of [origin+'/screener','https://catalystpit.com/screener']){
 const measured=recordAiPanel(plan,csv(url),origin);
 assert.equal(measured.byPlatform[0].cited,1);assert.equal(competitorEvidence([measured],origin)[0].cited,1);
 assert.equal(validateAiPlan(measured.results,origin)[0].outcome,'not-tested');
}
for(const url of ['https://evil.catalystpit.com/','https://catalystpit.com:444/','https://catalystpit.com.evil.test/'])assert.throws(()=>recordAiPanel(plan,csv(url),origin),/contradicts/);
assert.throws(()=>validateAiPlan([...plan,...plan],origin),/Duplicate/);
const urls=Array.from({length:12760},(_,i)=>canonical('/ticker/Z'+i));
const dir=reconcileTickerDirectory(urls,[...urls.slice(1),canonical('/ticker/OTHER'),urls[1],canonical('/ticker/ABC/insiders')],origin);
assert.equal(dir.matched,12759);assert.equal(dir.canonicalTickers,12760);assert.deepEqual(dir.sitemapOnly,[urls[0]]);assert.deepEqual(dir.directoryOnly,[canonical('/ticker/OTHER')]);
const xml=rows=>'<urlset>'+rows.map(([u,d])=>'<url><loc>'+u+'</loc><lastmod>'+d+'</lastmod></url>').join('')+'</urlset>';
const freshness=reconcileCatalystFreshness(xml([[urls[0],'2026-12-25'],[urls[1],'2026-12-27']]),xml([[urls[0],'2026-12-27'],[urls[1],'2026-12-27'],[urls[2],'2026-12-27']]),origin);
assert.equal(freshness.newerThanMain.length,1);assert.equal(freshness.missing.length,1);
const perf=(u,clicks,impressions,position)=>searchOpportunities('Top pages,Clicks,Impressions,CTR,Position\n'+u+','+clicks+','+impressions+','+(clicks/impressions*100)+'%,'+position+'\n',{source:'google',dimension:'page',origin});
const prior=perf(urls[0],1,100,5),current=perf(urls[0],2,100,5);
assert.equal(compareMeasuredCtr(prior,current).length,1);
assert.ok(compareMeasuredCtr(prior,current)[0].ctrChange>0);
assert.deepEqual(compareMeasuredCtr(prior,perf(urls[1],2,100,5)),[]);
assert.throws(()=>compareMeasuredCtr(prior,{...current,source:'bing'}),/Incompatible/);
const link={referringUrl:'https://research.example/article',targetUrl:urls[0],observedAt:'2026-12-28T12:00Z',status:'verified-live-link'};
assert.equal(verifiedReferringLinks([link,link],urls,origin).links.length,1);
assert.throws(()=>verifiedReferringLinks([{...link,status:'outreach-sent'}],urls,origin),/Invalid/);
assert.throws(()=>verifiedReferringLinks([{...link,referringUrl:origin+'/research/own'}],urls,origin),/Invalid/);
// The root title template appends the brand. The original editorial title must remain
// the article headline and must never be clipped by the search-title budget.
const template=readFileSync(new URL('../src/app/layout.jsx',import.meta.url),'utf8');
assert.match(template,/template: '%s · CatalystPit'/);
const component=readFileSync(new URL('../src/app/research/FilingStory.jsx',import.meta.url),'utf8');
assert.match(component,/title: story\.seoTitle \?\? story\.title/);
assert.match(component,/openGraph: \{ \.\.\.meta\.openGraph, title: story\.title \}/);
const titles=new Set();
for(const story of FILING_STORIES){
 const title=story.seoTitle??story.title;
 assert.ok(title.trim()===title&&(title+' · CatalystPit').length<70,story.slug);
 assert.ok(!titles.has(title),story.slug);titles.add(title);
 assert.equal(storyArticleSchema(story,canonical,'CatalystPit').headline,story.title);
}
console.log('PASS all registered editorial search titles under 70 characters (including brand), original article headlines retained');
console.log('PASS editorial sitemap lifecycle, IndexNow receipts, AI citation consistency, 12,760 ticker reconciliation, measured CTR comparisons');
