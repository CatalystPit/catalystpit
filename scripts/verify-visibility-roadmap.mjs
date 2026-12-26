import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadHomeStreams} from '../src/lib/home-refresh.mjs';
import {INDEXABLE_ROUTES} from '../src/lib/seo.js';
import {FEATURE_INTENTS} from '../src/lib/seo/search-intents.mjs';
import {researchSummary} from '../src/lib/seo/sitewide-growth.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const tick=()=>new Promise(r=>setImmediate(r));
const base={fetchNews:async()=>[],fetchInsiders:async()=>({trades:[]}),fetchPoliticians:async()=>({trades:[]}),fetchClusters:async()=>[],onTape:()=>{}};
const keys=[];
const filing=deferred(),tape=deferred();let seen=null,finished=false;
const pending=loadHomeStreams({...base,fetchKey:key=>{keys.push(key);return key==='ticker_tape'?tape.promise:{stories:[{title:'Fixture story'}],insiders:[]};},fetchFilings:()=>filing.promise,onTape:r=>seen=r}).then(r=>{finished=true;return r;});
tape.resolve([{symbol:'AAPL',price:100}]);await tick();
assert.equal(seen?.[0]?.sym,'AAPL');assert.equal(finished,false,'tape must paint before a slow disclosure response');
filing.resolve([]);const model=await pending;assert.equal(model.news[0].headline,'Fixture story');
assert.deepEqual(keys.sort(),['pit_snapshot','ticker_tape'],'one unused market snapshot request removed');
const blocked=deferred();let researchDone=false;let settled=false;
await loadHomeStreams({...base,fetchKey:key=>key==='ticker_tape'?blocked.promise:{stories:[{title:'Independent research'}]},fetchFilings:async()=>[],onTapeSettled:()=>settled=true}).then(r=>{assert.equal(r.news[0].headline,'Independent research');researchDone=true;});
assert.equal(researchDone,true);assert.equal(settled,false);blocked.resolve(null);await tick();assert.equal(settled,true);
let fallbacks=0;await loadHomeStreams({...base,fetchKey:async()=>null,fetchFilings:async()=>[],fetchNews:async()=>{fallbacks++;return [];},fetchInsiders:async()=>{fallbacks++;return {trades:[]};},fetchPoliticians:async()=>{fallbacks++;return {trades:[]};},fetchClusters:async()=>{fallbacks++;return [];}});assert.equal(fallbacks,4);
const root=read('src/components/CatalystPit.jsx'),footer=read('src/lib/cp-shared.jsx'),directory=read('src/app/research/stocks/page.jsx'),letter=read('src/app/research/stocks/[letter]/page.jsx');
assert(root.includes('href="/research/stocks"'));assert(footer.includes("href: '/research/stocks'"));assert(directory.includes("href={path+'/'+g.letter}"));assert(letter.includes('href={s.href}'));assert(letter.includes('getInsiderSubpageSymbols()')&&letter.includes("href={s.href+'/insiders'}"));
const eligible=new Set(INDEXABLE_ROUTES.map(r=>r.path));
for(const a of FEATURE_INTENTS){assert(a.answer.length>40&&a.question.includes('?'));assert(eligible.has(a.path));}
for(const path of ['cluster-buys/ClusterBuysView','ceo-cfo-buying/CeoCfoBuyingView']){
 const src=read('src/app/insiders/'+path+'.jsx');assert(src.includes('No absence of activity can be inferred'));assert(src.includes('Array.isArray(data?.'));
}
const ticker=read('src/app/ticker/[symbol]/TickerPage.jsx');assert.equal((ticker.match(/>Stock research<\/span>/g)||[]).length,2);
assert(read('src/app/ticker/[symbol]/StockAnswers.jsx').includes('Where can I verify {view.symbol} disclosures?'));
const api=read('src/app/api/congress-trades/route.js'),server=read('src/app/politicians/page.jsx'),query=read('src/lib/congress-trades-page.js'),transactions=read('src/app/politicians/CongressTransactions.jsx');
assert(api.includes("eodCutoffIso(loggedIn ? 'member' : 'guest')")&&api.includes('readCongressTradesPage(searchParams,cutoff)'));
assert(server.includes('eodCutoffIso("guest")')&&server.includes('.then(publicCongressTable)'));
assert(query.includes('insertedAt')&&query.includes('::timestamptz')&&transactions.includes('href={tickerPath(t.ticker)}'));
assert(researchSummary({symbol:'EXAMPLE'},[]).includes('limited dated evidence'));
console.log('PASS independent homepage streams (tape-before-filings and research-before-tape), fewer requests, full directory link contracts, '+FEATURE_INTENTS.length+' tool definitions, unavailable/zero separation, ticker headings and fallback answer.');
