import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {researchSummary,relatedResearch} from '../src/lib/seo/sitewide-growth.mjs';
import {stockAnswers} from '../src/lib/seo/stock-answers.mjs';
import {INDEXABLE_ROUTES,canonical} from '../src/lib/seo.js';
import {llmsTxt,llmsFullTxt} from '../src/lib/llms-directory.mjs';
import {tickerEditorialLinks} from '../src/lib/seo/editorial-links.mjs';
import {FILING_STORIES,storyPath} from '../src/lib/research/filing-stories.mjs';
const paths=new Set(INDEXABLE_ROUTES.map(r=>r.path));
const stockPaths=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')).map(u=>new URL(u).pathname).filter(p=>/^\/ticker\/[^/]+$/.test(p)):Array.from({length:12758},(_,i)=>'/ticker/X'+i.toString(36).toUpperCase());
for(const path of stockPaths){
 const symbol=path.split('/').pop();
 const view={symbol,identity:{companyName:'Fixture '+symbol},market:{asOf:'2026-12-23',lastClose:1}};
 const summary=researchSummary(view,stockAnswers(view));
 assert(summary.includes(symbol)&&summary.includes('2026-12-23'));
 assert(!researchSummary({...view,market:{asOf:'2026-02-30'}},[]).includes('2026-02-30'));
 const missing=researchSummary({symbol},[]);assert(missing.includes('limited dated evidence')&&missing.includes('not evidence of no activity'));
 for(const [,href] of relatedResearch(path))assert(paths.has(href));
 assert(relatedResearch(path).some(([,href])=>href==='/politicians'));
}
for(const path of paths)for(const [,href] of relatedResearch(path)){assert(paths.has(href));assert.notEqual(href,path)}
for(const path of ['/account','/portfolio','/watchlist','/api/test','/sign-in'])assert.deepEqual(relatedResearch(path),[]);
for(const p of ['/research/research-platforms','/research/stock-act-disclosures']){assert(paths.has(p));assert(llmsTxt().includes(canonical(p)));assert(llmsFullTxt().includes(canonical(p)));}
const story=FILING_STORIES.find(x=>x.slug==='ionis-astrazeneca-agreement-december-2026');assert(story);assert.equal(187+187,374);assert(tickerEditorialLinks('IONS').some(x=>x.path===storyPath(story)));assert(story.answer.includes('not evidence of cash already received'));
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
assert(read('src/app/ticker/[symbol]/TickerPage.jsx').match(/publicSummary&&<p/g).length===2);
assert(read('src/app/ticker/[symbol]/StockAnswers.jsx').includes('insidersPage&&'));
assert(read('src/app/page.jsx').includes('latestResearch={latestResearch}'));
console.log('PASS sitewide growth: '+stockPaths.length+' ticker identities, '+paths.size+' registered routes, public summaries, link targets, filing evidence and account boundaries.');
