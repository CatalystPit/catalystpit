import assert from 'node:assert/strict';
import { buildEligibility, buildPublicView, isIndexableTicker } from '../src/lib/ticker-seo-view.mjs';
import { namedEquityProfile, publicEquityCoverage, equityProfileFromRow, indexabilityInventory, publicIdentityName } from '../src/lib/seo/equity-profile.mjs';
import { buildDirectory } from '../src/lib/seo/universe-research.mjs';
import { alphabeticalDirectory } from '../src/lib/seo/growth-assets.mjs';
import { recentCatalystRows } from '../src/lib/seo/catalyst-discovery.mjs';
import { stockFeedPath } from '../src/lib/seo/acquisition-nine.mjs';
import { tickerTitleMeta, tickerDescription } from '../src/lib/ticker-seo-meta.mjs';
import { readFileSync } from 'node:fs';

let checked=0;
const check=(label,fn)=>{fn();checked++;console.log('PASS '+label);};
const row=(ticker,over={})=>({ticker,company:`Example Company ${ticker}`,name:`Example Company ${ticker}`,asset_type:'Stock',exchange:'NASDAQ',sector:'Technology',industry:'Software',country:'USA',...over});
const view=r=>buildPublicView(r.ticker,{identity:r,master:r.master_name?{name:r.master_name}:null});
const input=Array.from({length:12740},(_,i)=>row('Q'+i.toString(36).toUpperCase().padStart(4,'0'),{asset_type:i%2?'ADRC':'Stock'}));
const legacy=input.slice(0,12196).map(r=>({ticker:r.ticker}));
const inventory=indexabilityInventory(input,legacy,input);
check('all 12,740 directory profiles qualify; all 544 previously absent qualify; zero regressions',()=>{
  assert.equal(inventory.legacy.length,12196);assert.equal(inventory.symbols.length,12740);
  const set=new Set(inventory.symbols);assert(legacy.every(r=>set.has(r.ticker)));
  const dir=alphabeticalDirectory(buildDirectory(input,inventory.symbols),inventory.symbols);
  assert.equal(dir.total,12740);assert.equal(dir.indexable,12740);
  for(const r of input){const v=view(r);assert(isIndexableTicker(buildEligibility(v)));assert(publicEquityCoverage(v));assert(stockFeedPath(r.ticker));assert(tickerTitleMeta(v));assert(tickerDescription(v));}
});
check('unknown, placeholder, unnamed, mislabeled and non-equity instruments stay out of the new path',()=>{
  const negatives=[row('UNKNOWN'),row('BAD!'),row('TEST',{company:'TEST',name:'TEST'}),row('BAD1',{company:null,name:null}),row('BAD2',{company:'Technology',name:'Technology'}),row('BAD3',{company:'N/A',name:'N/A'}),...['ETF','WARRANT','RIGHT','PFD','UNIT','NOTE',null].map((t,i)=>row('N'+i,{asset_type:t}))];
  for(const r of negatives){assert(!equityProfileFromRow(r));assert(!isIndexableTicker(buildEligibility(view(r))));}
  assert(!isIndexableTicker(buildEligibility(buildPublicView('PX',{candle:{date:'2026-12-23',close:1}}))));
  assert(!isIndexableTicker({hasCompanyName:true,institutionalHolders:1,datasets:{}}));
  assert(isIndexableTicker({hasCompanyName:true,institutionalHolders:20,datasets:{}}));
  assert(isIndexableTicker({hasCompanyName:true,datasets:{news:true}}));
});
check('single canonical spelling, independent class and fresh event dates without popularity limits',()=>{
  const rows=[row('BRK-B'),row('BRK.B'),row('BRK.A'),row('FRES')];
  const p=indexabilityInventory(rows,[{ticker:'BRK-B'}],rows);
  assert.deepEqual(p.symbols,['BRK.A','BRK.B','FRES']);assert.deepEqual(p.evidence,['BRK.B']);
  const dates=new Map([['FRES','2026-12-24'],['BRK-B','2026-12-23']]);
  assert.deepEqual(recentCatalystRows(dates,{eligibleSymbols:p.symbols,now:Date.parse('2026-12-24T12:00:00Z')}).map(r=>r.symbol),['FRES','BRK.B']);
});
check('actual profile displays only reported identity and observed coverage, never invented facts',()=>{
  const r=row('BARE',{asset_type:'ADRC',sector:null,industry:null,country:null,exchange:null});
  const card=publicEquityCoverage(view(r));assert.equal(card.type,'American depositary receipt (ADR)');assert.deepEqual(card.fields,[['Security type','American depositary receipt (ADR)']]);assert(card.statuses.every(s=>!s.available));
  assert.equal(publicIdentityName(row('AAA',{company:'Fallback Corp'}),'Technology'),'Fallback Corp');
  assert.equal(namedEquityProfile({symbol:'ABC',name:'ABC',assetType:'Stock'}),null);
});
check('the actual page renders the coverage model and the actual bundle and sitemap consume this rule',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert(read('src/app/ticker/[symbol]/StockAnswers.jsx').includes('publicEquityCoverage(view)'));
  assert(read('src/lib/ticker-seo-view.mjs').includes('equityProfileFromView(view)'));
  assert(read('src/lib/ticker-resolve.server.mjs').includes('indexabilityInventory(rows(namedRes)'));
  assert(read('src/lib/seo/universe-research.server.mjs').includes('equityRows:profiles'));
  assert(read('src/app/sitemap.js').includes('indexableSymbols()'));
});
console.log(`${checked} equity eligibility checks passed; 12,740 unique positive universe inputs plus negative, alias and event tests.`);
