// Offline measurement, using the existing search export parser and live sitemap inventory.
// No volume estimation, automatic rank scraping, provider calls, production writes or cross-engine sums.
import { FEATURE_INTENTS, WORKSPACE_INTENTS } from '../../src/lib/seo/search-intents.mjs';
import { searchOpportunities } from './search-observatory.mjs';
import { canonicalSymbol } from '../../src/lib/ticker-alias.mjs';
import { isIngestableSymbol } from '../../src/lib/ticker-symbol.mjs';

const normalize=q=>String(q).trim().toLowerCase().replace(/\s+/g,' ');
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
export const TICKER_INTENT_FAMILIES=Object.freeze([
 'stock price','share price','company profile','latest stock news','latest SEC filings and catalysts',
 'insider buying and selling','congressional stock trades','institutional ownership and 13F holdings',
 'earnings and financial statements','stock price history and technical charts','dividend and ex-dividend dates',
 'short interest and days to cover','sector and industry peers','stock comparison'
]);
export function candidateInventory(urls,origin){
 const canonicalUrls=new Set();for(const raw of urls){try{const u=new URL(raw);if(u.origin===origin&&!u.search&&!u.hash&&!u.username&&!u.password)canonicalUrls.add(u.href);}catch{}}
 const ticker=[];
 for(const url of canonicalUrls){
   const symbol=new URL(url).pathname.match(/^\/ticker\/([^/]+)$/)?.[1];
   if(!isIngestableSymbol(symbol)||canonicalSymbol(symbol)!==symbol)continue;
   ticker.push({symbol,url,queries:TICKER_INTENT_FAMILIES.map(f=>symbol+' '+f)});
 }
 const features=FEATURE_INTENTS.map(r=>({path:r.path,url:origin+r.path,query:r.question,indexableCandidate:canonicalUrls.has(origin+r.path)}));
 const accounted=new Set(features.map(f=>f.url));
 // Every remaining indexed feature/article/screen/profile is inventoried, not silently ignored;
 // the published page title/question is its authority. No invented query for a URL slug.
 const remaining=[...canonicalUrls].filter(u=>!accounted.has(u)&&!/^\/ticker\/[^/]+$/.test(new URL(u).pathname)).sort();
 return {ticker:ticker.sort((a,b)=>a.symbol.localeCompare(b.symbol)),features,remaining,workspaces:WORKSPACE_INTENTS,
  note:'Proposed intent candidates, not observed search demand or evidence each data category is available for each security. Use on-page guest coverage for publication.'};
}
export function demandFamily(query){
 const q=normalize(query);
 if(/\b(?:catalyst\s*pit)\b/.test(q))return 'brand';
 if(/\b(?:screener|stock screen|rsi screener|stock filter)\b/.test(q))return 'screening';
 if(/\b(?:heatmap|heat map|sector performance|market breadth)\b/.test(q))return 'market-map';
 if(/\b(?:fear and greed|fear & greed|market sentiment)\b/.test(q))return 'sentiment';
 if(/\b(?:stock chart|technical analysis|price history|historical price)\b/.test(q))return 'technical';
 if(/\b(?:dividend|ex-dividend|ex dividend)\b/.test(q))return 'dividend';
 if(/\b(?:insider|form 4|executive purchases|stock purchases by executives|ceo|cfo)\b/.test(q))return 'insider';
 if(/\b(?:congress|congressional|senator|politician|stock act)\b/.test(q))return 'congress';
 if(/\b(?:13f|institutional|holdings|ownership|hedge fund)\b/.test(q))return 'ownership';
 if(/\b(?:short interest|days to cover|short squeeze)\b/.test(q))return 'short-interest';
 if(/\b(?:earnings|financials|financial statements|revenue|cash flow|balance sheet|eps)\b/.test(q))return 'financials';
 if(/\b(?:gainers|losers|unusual volume|stock movers|market movers|moving stocks)\b/.test(q))return 'market-movers';
 if(/\b(?:8-k|filings?|catalysts?|news|why moving|why .* (?:up|down))\b/.test(q))return 'catalyst';
 if(/\b(?:vs|versus|compare|peers)\b/.test(q))return 'comparison';
 if(/\b(?:etf|fund holdings)\b/.test(q))return 'etf';
 if(/\b(?:stock|share price|quote|ticker|price)\b/.test(q))return 'price-or-company';
 return 'other-or-company-name';
}
const metrics=r=>({clicks:r.clicks,impressions:r.impressions,position:r.position,ctr:r.ctr});
export function compareQueryDemand({source,currentCsv,previousCsv=null,currentPeriod,previousPeriod=null,origin}){
 const period=p=>p&&day(p.from)&&day(p.to)&&p.from<=p.to;
 if(!period(currentPeriod)||previousCsv&&(!period(previousPeriod)||previousPeriod.to>=currentPeriod.from||
 Date.parse(previousPeriod.to)-Date.parse(previousPeriod.from)!==Date.parse(currentPeriod.to)-Date.parse(currentPeriod.from)))throw Error('Use valid, non-overlapping equal-length report periods');
 const read=csv=>{
   const report=searchOpportunities(csv,{source,dimension:'query',origin}),map=new Map();
   for(const row of report.opportunities){const key=normalize(row.term);if(map.has(key))throw Error('Duplicate query in report; export a single segment');map.set(key,row);}
   return map;
 };
 const current=read(currentCsv),previous=previousCsv?read(previousCsv):new Map(),families=new Map();
 const rows=[...current].map(([key,r])=>{
   const prior=previous.get(key),intent=demandFamily(r.term);
   const f=families.get(intent)||{intent,exportedQueries:0,impressions:0,clicks:0,top10ZeroClick:0};
   f.exportedQueries++;f.impressions+=r.impressions;f.clicks+=r.clicks;
   const opportunity=r.clicks===0&&r.position>0&&r.position<=10;
   if(opportunity)f.top10ZeroClick++;
   families.set(intent,f);
   return {query:r.term,intent,current:metrics(r),previous:prior?metrics(prior):null,
     impressionDelta:prior?r.impressions-prior.impressions:null,clickDelta:prior?r.clicks-prior.clicks:null,
     positionImprovement:prior&&r.position!=null&&prior.position!=null?prior.position-r.position:null,
     action:opportunity?'review-observed-result':'monitor'};
 });
 rows.sort((a,b)=>Number(b.action==='review-observed-result')-Number(a.action==='review-observed-result')||b.current.impressions-a.current.impressions||a.query.localeCompare(b.query));
 return {source,currentPeriod,previousPeriod:previousCsv?previousPeriod:null,measuredRows:rows.length,
  families:[...families.values()].sort((a,b)=>b.impressions-a.impressions),rows,
  missingFromCurrent:[...previous].filter(([k])=>!current.has(k)).map(([,r])=>({query:r.term,previous:metrics(r),current:null})),
  note:'Observed exported rows only; no query-to-page attribution without paired data, no inferred searches, and absent rows are unmeasured.'};
}
