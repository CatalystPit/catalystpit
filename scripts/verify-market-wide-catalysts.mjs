import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifiedFiling, collectEventDossiers, buildDossier, eventPath, eventSitemapXml, secFilingIdentity, eventCitation, tickerEventLinks, eventDateGroups, eventsOnDate } from '../src/lib/seo/catalyst-evidence.mjs';
import { newsStories, newsSitemapXml } from '../src/lib/seo/news-discovery.mjs';
import { tickerEditorialLinks } from '../src/lib/seo/editorial-links.mjs';
import { freshnessPlan } from '../src/lib/seo/event-freshness.mjs';
import { changedEventUrls } from '../src/lib/seo/indexnow.mjs';
import { FILING_STORIES, storyArticleSchema } from '../src/lib/research/filing-stories.mjs';
import { canonical, INDEXABLE_ROUTES, SITE_NAME } from '../src/lib/seo.js';
import { ROOM_SUMMARY, llmsTxt, llmsFullTxt } from '../src/lib/llms-directory.mjs';

const now = Date.parse('2026-12-23T15:00:00Z');
let checks=0;
function check(name,fn) { fn(); checks++; console.log('PASS '+name); }
function fixture(n,{symbol='ZQ'+n.toString(36).toUpperCase().padStart(4,'0'),filed='2026-12-23T12:00:00Z',items='1.01,2.03,9.01',...overrides}={}) {
  const cik=String(100000+n), accession=cik.padStart(10,'0')+'-26-'+String(n).padStart(6,'0');
  return {ticker:symbol,company:'Example Issuer '+n,cik,accession,items,material:true,filed_at:filed,report_date:filed.slice(0,10),filing_url:'https://www.sec.gov/Archives/edgar/data/'+cik+'/'+accession.replaceAll('-','')+'/'+accession+'-index.htm',...overrides};
}
const universe=Array.from({length:7000},(_,i)=>fixture(i+1));
const events=collectEventDossiers(universe,now);
check('all 7,000 different eligible symbols get unique event URLs, regardless of market capitalization',()=>{
  assert.equal(events.length,7000);assert.equal(new Set(events.map(e=>e.symbol)).size,7000);
  assert.equal(new Set(events.map(e=>e.path)).size,7000);assert(events.every(e=>e.indexable));
});
const xml=eventSitemapXml(events,canonical);
check('all 7,000 eligible URLs are advertised; canonical; no synthetic lastmod',()=>{
  assert.equal([...xml.matchAll(/<loc>/g)].length,7000); assert(xml.includes(canonical(events.at(-1).path)));assert(!xml.includes('<lastmod>'));
});
const row=fixture(8,{items:'2.02,9.01'}), priorNew=fixture(9,{symbol:row.ticker,filed:'2026-12-20T12:00:00Z',items:'2.03'});
const prior={...priorNew,cik:row.cik,company:row.company,filing_url:priorNew.filing_url.replace('/'+priorNew.cik+'/','/'+row.cik+'/')};
check('date archives preserve all 7,000 events without a fixed ticker selection',()=>{ const dates=eventDateGroups(events); assert.equal(dates.reduce((sum,d)=>sum+d.count,0),7000); assert.equal(dates.flatMap(d=>eventsOnDate(events,d.day)).length,7000); });
check('isolated single category is browseable but not indexable',()=>{const e=buildDossier(row,[],now);assert(e&&!e.indexable);assert(!eventSitemapXml([e],canonical).includes(e.path));});
check('genuine prior filing qualifies and uses matching CIK and security',()=>{const e=buildDossier(row,[prior,prior,priorNew],now);assert(e.indexable);assert.equal(e.priorCount,1);assert.equal(e.related[0].accession,prior.accession);});
check('bulk and direct eligibility agree',()=>{const e=collectEventDossiers([row,prior],now).find(e=>e.accession===row.accession);assert.deepEqual(e,buildDossier(row,[prior],now));});
check('future, mismatched CIK, foreign URLs, pseudo Form 25, malformed/filler symbol and date are rejected',()=>{
  for(const bad of [
    {...row,filed_at:'2026-12-24T12:00:00Z'},
    {...row,cik:'999999'},
    {...row,filing_url:row.filing_url.replace('www.sec.gov','sec.gov.evil.test')},
    {...row,items:'25-NSE'}, {...row,items:'2.02,25'}, {...row,items:'9.01'},
    {...row,ticker:'!!!'}, {...row,report_date:'2026-02-30'},
    {...row,company:null}, {...row,material:false}, {...row,accession:'wrong'},
    {...row,filing_url:row.filing_url+'?foo=x'},
  ]) assert.equal(verifiedFiling(bad,now),null);
});
check('same registrant can have a different submitter accession prefix',()=>assert(verifiedFiling(prior,now)));
check('unverified primary document falls back only to matching SEC index',()=>assert.equal(verifiedFiling({...row,primary_doc_url:'https://example.com/file'},now).source,row.filing_url));
check('canonical share class and classified unregistered sale instead of inferred dilution',()=>{
  const e=verifiedFiling(fixture(10,{symbol:'BRK-B',items:'3.02,1.01'}),now);
  assert.equal(e.symbol,'BRK.B');assert(e.topics[0].label.includes('Unregistered'));
});
check('exact citation source, not made-up publication date or causal price claim',()=>{
  const e=buildDossier(row,[prior],now), s=eventCitation(e,canonical);
  assert.equal(s.url,canonical(e.path));assert.deepEqual(s.citation,[e.source,prior.filing_url]);assert.equal(s['@type'],'WebPage');assert(!s.datePublished);
});
check('ticker links come from verified public projection, not a hard-coded list',()=>{
  const e=verifiedFiling(row,now); const view={filings:{recent:[{eventPath:e.path,filingUrl:e.source,items:e.codes,filedAt:e.filedAt,reportDate:e.reportDate}]}};
  assert.equal(tickerEventLinks(view)[0].path,e.path);
  assert.deepEqual(tickerEventLinks({filings:{recent:[{...view.filings.recent[0],eventPath:null}]}}),[]);
  for(const s of ['FUL','AIR','BORR','MSTR','CARS','COF'])assert(tickerEditorialLinks(s).length>0);
});
check('original dated news only, methodology is excluded, dates never fabricated',()=>{
  const stories=newsStories(now);
  assert.deepEqual(stories.map(s=>s.slug).sort(), [
    'aar-mro-acquisition-financing-december-2026', 'borr-insider-buying-december-2026',
    'capital-one-cars-com-acquisition-december-2026', 'hb-fuller-ams-acquisition-financing-december-2026',
    'matinas-pipe-financing-december-2026', 'strategy-mstr-stock-sale-proceeds-december-2026',
  ]);assert(stories.every(s=>s.news&&s.sources.length));
  const x=newsSitemapXml(canonical,SITE_NAME,now);
  assert.equal([...x.matchAll(/<news:news>/g)].length,6);
  assert(x.includes('/research/matinas-pipe-financing-december-2026'));
  assert(!x.includes('short-interest-vs-short-sale-volume')); assert(!x.includes('/catalysts/'));
  assert.deepEqual(newsStories(Date.parse('2026-12-26T00:00:00Z')).map(s=>s.slug),['ionis-astrazeneca-agreement-december-2026']);
  assert.equal(newsStories(Date.parse('2026-12-28T00:00:00Z')).length,0);
  for(const story of FILING_STORIES)assert.equal(storyArticleSchema(story,canonical,SITE_NAME)['@type'],story.news?'NewsArticle':'Article');
});
check('targeted refresh canonicalizes aliases, ignores invalid input and is a no-op on quiet runs',()=>{
  assert.deepEqual(freshnessPlan(),{tags:[],paths:[]});
  const plan=freshnessPlan({tickers:['BRK-B','BRK.B','NEW9','BAD!'],accessions:[row.accession,row.accession,'???']});
  assert(plan.tags.includes('ticker-seo:BRK.B'));assert(plan.paths.includes('/ticker/NEW9'));assert(plan.paths.includes(eventPath(row.accession)));assert(plan.paths.includes('/sitemap-events.xml'));assert(!plan.tags.includes('ticker-seo-bundle'));assert(!plan.paths.includes('/ticker/BRK-B'));
});
check('IndexNow prioritizes actual indexable new events; no stale or isolated single-category URLs',()=>{
  const old=buildDossier(fixture(33,{filed:'2026-12-18T12:00:00Z'}),[],now);
  const eligible=buildDossier(row,[prior],now), single=buildDossier(row,[],now);
  const result=changedEventUrls([old,single,eligible],{now});
  assert.equal(result.length,1);assert(result[0].endsWith(eligible.path));
});
check('AI directories enumerate both sitemap sources and the standards page',()=>{
  for(const p of ['/catalysts','/research/editorial-standards'])assert(INDEXABLE_ROUTES.some(r=>r.path===p)&&ROOM_SUMMARY[p]);
  for(const text of [llmsTxt(),llmsFullTxt({})]) for(const p of ['/sitemap-events.xml','/sitemap-news.xml','/research/editorial-standards'])assert(text.includes(canonical(p)));
});
check('release hooks only refresh recorded feed changes, not full-universe invalidations',()=>{
  const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert(source('src/app/api/cron/eightk/route.js').includes('ingestEightK({ onChanged:'));
  assert(source('src/lib/primary-events.js').includes('if (event._seq) onChanged'));
  assert(source('src/app/api/cron/screener-meta/route.js').includes('changedEventUrls(events'));
  assert(source('src/lib/ticker-seo.server.mjs').includes('tickerSeoTag(sym)'));
});
console.log(checks+' market-wide catalyst checks passed.');
