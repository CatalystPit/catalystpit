import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { stockSearchAnswers,latestSearchCatalyst } from '../src/lib/seo/stock-search-answers.mjs';
import { tickerTitleMeta,tickerDescription } from '../src/lib/ticker-seo-meta.mjs';
import { FEATURE_INTENTS,WORKSPACE_INTENTS,featureQuestions } from '../src/lib/seo/search-intents.mjs';
import { INDEXABLE_ROUTES } from '../src/lib/seo.js';
import { ROOM_SUMMARY,llmsTxt,llmsFullTxt } from '../src/lib/llms-directory.mjs';
import { candidateInventory,compareQueryDemand,demandFamily,TICKER_INTENT_FAMILIES } from './lib/search-demand.mjs';
import { PUBLIC_SCREENS } from '../src/lib/screener-presets.mjs';
const now=Date.parse('2026-12-24T12:00:00Z'),origin='https://www.catalystpit.com';
const url='https://www.sec.gov/Archives/edgar/data/123/000000012326000001/filing.htm';
const view={symbol:'SMALL',identity:{companyName:'Sample Industries',assetType:'Stock',exchange:'NASDAQ',industry:'Technology'},
 coverage:{market:1,filings:1,fundamentals:1},market:{asOf:'2026-12-23',lastClose:3},
 performance:{asOf:'2026-12-23',range:{high:5,low:1,highDate:'2026-12-13',lowDate:'2026-12-01',sessions:18}},
 fundamentals:{ttmAsOf:'2026-09-30',assets:1000,totalDebt:0,cash:50},
 dividend:{asOf:'2026-12-20',perShareAnnual:0.001,yieldPct:2,yieldBasisDate:'2026-12-23'},
 filings:{recent:[{filedAt:'2026-12-23T12:00:00Z',items:['1.01','9.01'],filingUrl:url}]}};
const r=stockSearchAnswers(view,now);
assert.deepEqual(r.map(a=>a.id),['ticker-identity','price-history','balance-sheet','dividend','catalyst-topic']);
assert(r.find(a=>a.id==='balance-sheet').answer.includes('Reported total debt $0'));
assert(r.find(a=>a.id==='price-history').answer.includes('18-session window'));
assert(!r.find(a=>a.id==='price-history').answer.includes('52-week'));
assert(r.find(a=>a.id==='catalyst-topic').answer.includes('Material agreement'));
assert(r.find(a=>a.id==='catalyst-topic').links[0].url===url);
assert(!latestSearchCatalyst({...view,filings:{recent:[{...view.filings.recent[0],filedAt:'2026-12-25'}]}},now));
assert(!latestSearchCatalyst({...view,filings:{recent:[{...view.filings.recent[0],filingUrl:'https://fake.example/filing'}]}},now));
assert(!latestSearchCatalyst({...view,filings:{recent:[{...view.filings.recent[0],items:['9.01','7.01']}]}},now));
assert(!stockSearchAnswers({...view,performance:{...view.performance,unavailableReason:'split'}},now).some(a=>a.id==='price-history'));
assert(!stockSearchAnswers({...view,dividend:{perShareAnnual:1}},now).some(a=>a.id==='dividend'));
assert.deepEqual(stockSearchAnswers({symbol:'UNKNOWN'}),[]);
assert.deepEqual(stockSearchAnswers(null),[]);
assert(!stockSearchAnswers({...view,symbol:'BRK-B'},now).length);
assert(!stockSearchAnswers({...view,identity:{companyName:'Unknown',assetType:'Stock'}},now).some(a=>a.id==='ticker-identity'));
const recent=new Date(Date.now()-86400000).toISOString().slice(0,10);
const liveMeta={...view,identity:{companyName:'Short Co',assetType:'Stock'},market:{asOf:recent,lastClose:3},filings:{recent:[{filedAt:recent,items:['1.01'],filingUrl:url}]}};
assert(tickerDescription(liveMeta).includes('Material agreement'));
assert(tickerDescription(liveMeta).includes('last close'));
assert(!tickerDescription({...liveMeta,filings:{recent:[{...liveMeta.filings.recent[0],filingUrl:'https://invalid.example/doc'}]}}).includes('Material agreement'));
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
assert(read('src/lib/cp-shared.jsx').includes('featureIntent(pathname)'));
assert(read('src/app/ticker/[symbol]/StockAnswers.jsx').includes('...stockSearchAnswers(view)'));
assert(read('src/app/research/tools/page.jsx').includes('FEATURE_INTENTS.map'));
assert(read('src/app/research/technical-analysis/page.jsx').includes('href="/charts"'));
const paths=new Set(INDEXABLE_ROUTES.map(x=>x.path));
assert.equal(new Set(FEATURE_INTENTS.map(x=>x.path)).size,FEATURE_INTENTS.length);
for(const x of FEATURE_INTENTS){assert(paths.has(x.path),x.path);assert(x.question.endsWith('?')&&x.answer.length>60);assert(ROOM_SUMMARY[x.path]);for(const p of x.related)assert(paths.has(p)||WORKSPACE_INTENTS.some(w=>w.path===p),p)}
for(const x of WORKSPACE_INTENTS){assert(!paths.has(x.path),x.path);if(x.landing)assert(paths.has(x.landing))}
for(const s of PUBLIC_SCREENS)assert(paths.has('/research/screens/'+s.slug));
assert(featureQuestions().length===FEATURE_INTENTS.length);
for(const p of ['/research/tools','/research/technical-analysis'])assert(llmsTxt().includes(origin+p)&&llmsFullTxt().includes(origin+p));
assert.equal(new Set(INDEXABLE_ROUTES.map(x=>x.path)).size,INDEXABLE_ROUTES.length);
assert.deepEqual([...Object.keys(ROOM_SUMMARY)].sort(),[...paths].sort());
const symbols=Array.from({length:12748},(_,i)=>'X'+i.toString(36).toUpperCase());
const urls=[...symbols.map(s=>origin+'/ticker/'+s),...INDEXABLE_ROUTES.map(x=>origin+x.path),origin+'/ticker/BRK-B',origin+'/ticker/ZZZZZZ?tab=1',origin+'/ticker/X0',origin+'/account?private=1'];
const inv=candidateInventory(urls,origin);
assert.equal(inv.ticker.length,symbols.length);
assert(inv.features.every(f=>f.indexableCandidate));
assert.equal(inv.ticker.reduce((n,t)=>n+t.queries.length,0),symbols.length*TICKER_INTENT_FAMILIES.length);
for(let i=0;i<symbols.length;i++){
 const v={symbol:symbols[i],identity:{companyName:'Verified issuer '+i,assetType:i%2?'Stock':'ADRC',exchange:'NYSE'},coverage:{}};
 const a=stockSearchAnswers(v,now);assert(a.length===1&&a[0].answer.includes(v.symbol));assert(tickerTitleMeta(v).text.includes(v.symbol));assert(tickerDescription(v).includes(v.symbol));assert(!tickerDescription(v).includes('last close'));
}
const header='Top queries,Clicks,Impressions,Position\n';
const g=compareQueryDemand({source:'google',origin,currentCsv:header+'CMG stock,0,100,6\nRSI screener,2,10,5\n',previousCsv:header+'CMG stock,1,80,7\nOLD stock,0,12,12\n',currentPeriod:{from:'2026-12-17',to:'2026-12-23'},previousPeriod:{from:'2026-12-10',to:'2026-12-16'}});
assert.equal(g.rows[0].impressionDelta,20);
assert.equal(g.rows[0].positionImprovement,1);
assert.equal(g.rows[0].clickDelta,-1);
assert.equal(g.rows[1].previous,null);
assert.equal(g.missingFromCurrent[0].current,null);
assert.equal(g.rows[1].intent,'screening');
assert.equal(demandFamily('FRME stock purchases by executives'),'insider');
assert.equal(demandFamily('SHOP stock why moving catalyst'),'catalyst');
assert.equal(demandFamily('chipotle mexican grill stock'),'price-or-company');
assert.throws(()=>compareQueryDemand({source:'bing',origin,currentCsv:header+'CMG stock,0,100,6',currentPeriod:{from:'2026-12-17',to:'2026-12-23'},previousCsv:header+'CMG stock,0,90,7',previousPeriod:{from:'2026-12-16',to:'2026-12-22'}}));
console.log('PASS SEARCH INTENT COVERAGE: '+symbols.length+' fixture ticker identities, '+(symbols.length*TICKER_INTENT_FAMILIES.length)+' proposed ticker query candidates, '+FEATURE_INTENTS.length+' public feature questions, '+paths.size+' indexable feature/article/screen paths, '+WORKSPACE_INTENTS.length+' workspace dispositions; evidence, dates, separate query metrics and period guard');
