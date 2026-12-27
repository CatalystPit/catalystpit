import {distributionInventory} from './lib/distribution-evidence.mjs';
import {publicReaderContext,publicFeatureDistributionPaths} from '../src/lib/seo/public-growth.mjs';
// Existing read-only CI credential. No writes, network provider calls, per-stock crawl, or new job.
import assert from 'node:assert/strict';
import {stockSearchAnswers} from '../src/lib/seo/stock-search-answers.mjs';
import {candidateInventory,TICKER_INTENT_FAMILIES} from './lib/search-demand.mjs';
import {INDEXABLE_ROUTES,SITE_URL} from '../src/lib/seo.js';
import { readEquityIdentitySnapshot, directoryRow } from '../src/lib/seo/equity-directory.server.mjs';
import { readIndexableInventory } from '../src/lib/ticker-resolve.server.mjs';
import { buildDirectory } from '../src/lib/seo/universe-research.mjs';
import { alphabeticalDirectory } from '../src/lib/seo/growth-assets.mjs';
import { equityProfileFromRow, publicEquityCoverage } from '../src/lib/seo/equity-profile.mjs';
import { buildPublicView, buildEligibility, isIndexableTicker } from '../src/lib/ticker-seo-view.mjs';
import { getTickerBundle } from '../src/lib/ticker-seo.mjs';
import { stockFeedPath } from '../src/lib/seo/acquisition-nine.mjs';
import { db } from '../src/lib/db.js';
import { sql } from 'drizzle-orm';
import { EQUITY_TYPES } from '../src/lib/market/security-type.mjs';
import { displayCompanyName } from '../src/lib/company-name.mjs';
import { canonicalSymbol } from '../src/lib/ticker-alias.mjs';
import { isIngestableSymbol } from '../src/lib/ticker-symbol.mjs';
process.on('uncaughtException',err=>{console.log('FAIL equity inventory: '+err.message);process.exit(1);});
const raw=await readEquityIdentitySnapshot(), profiles=raw.map(directoryRow);
const inventory=await readIndexableInventory({equityRows:profiles});
const eligible=new Set(inventory.symbols), old=new Set(inventory.legacy);
const before=alphabeticalDirectory(buildDirectory(profiles,inventory.legacy),inventory.legacy);
const after=alphabeticalDirectory(buildDirectory(profiles,inventory.symbols),inventory.symbols);
const priorMissing=before.groups.flatMap(g=>g.stocks).filter(s=>!s.indexable);
const stillMissing=priorMissing.filter(s=>!eligible.has(s.symbol));
// Also reconcile the exact previous directory selection, not just the new directory against itself.
// This is an audit of the superseded selection, not another active eligibility implementation.
const previousRead=await db.execute(sql`SELECT s.ticker,coalesce(m.name,s.company) name,s.sector,s.industry,s.country,s.asset_type
  FROM screener_stocks s LEFT JOIN security_identity m ON m.ticker=s.ticker
  WHERE s.asset_type IN (${sql.join([...EQUITY_TYPES].map(t=>sql`${t}`),sql.raw(','))}) AND coalesce(m.name,s.company) IS NOT NULL`);
const previousDirectory=new Set(inventory.legacy);
for(const r of previousRead.rows??previousRead??[]){
  const symbol=canonicalSymbol(String(r.ticker??'').trim().toUpperCase()), name=displayCompanyName(r.name);
  if(!isIngestableSymbol(symbol)||!name||name.toUpperCase()===symbol||[r.sector,r.industry,r.country,r.asset_type].some(s=>s&&String(s).trim().toLowerCase()===name.toLowerCase()))continue;
  previousDirectory.add(symbol);
}
const previousDirectoryOnly=[...previousDirectory].filter(s=>!old.has(s));
const unresolvedPrevious=previousDirectoryOnly.filter(s=>!eligible.has(s));
let accepted=0, excludedInvalid=0, sameRule=0;
for(let i=0;i<raw.length;i++){
  const r=raw[i], profile=equityProfileFromRow(profiles[i]);
  // Whole population: use the actual selected SQL identity rows with the shipped public-view
  // builder, not a reconstructed eligibility rule or market cap/price approximation.
  const v=buildPublicView(r.ticker,{identity:r,master:r.master_name?{name:r.master_name}:null});
  const e=buildEligibility(v);
  assert.equal(e.equityProfile,!!profile,`row/public eligibility divergence: ${r.ticker}`);sameRule++;
  if(profile){accepted++;assert(stockSearchAnswers(v).some(a=>a.id==='ticker-identity'&&a.answer.includes(profile.symbol)),r.ticker);assert(isIndexableTicker(e));assert(eligible.has(profile.symbol));assert(publicEquityCoverage(v));assert(stockFeedPath(profile.symbol));}
  else excludedInvalid++;
}
assert(raw.length>1000,'empty or implausible equity snapshot');
assert(inventory.legacy.length>1000,'empty or implausible prior universe');
assert.equal(stillMissing.length,0,`still missing: ${stillMissing.map(s=>s.symbol).join(',')}`);
assert.equal(unresolvedPrevious.length,0,`previous-directory identities needing correction: ${unresolvedPrevious.join(',')}`);
assert.equal(after.total,after.indexable,'directory/sitemap mismatch');
assert(inventory.legacy.every(s=>eligible.has(s)),'legacy canonical coverage regression');
// Full set reconciliation above; a bounded set of actual full bundles additionally checks the
// source selection and complete page model without 500+ production reads on every PR.
const pick=(xs,n)=>Array.from({length:Math.min(n,xs.length)},(_,i)=>xs[Math.floor(i*xs.length/Math.min(n,xs.length))]);
const samples=[...new Set([...pick(priorMissing.map(s=>s.symbol),12),...pick(inventory.legacy,8)])];
for(const symbol of samples){const b=await getTickerBundle(symbol);assert(b,`bundle unavailable ${symbol}`);assert(isIndexableTicker(b.eligibility),`actual page noindex ${symbol}`);if(!old.has(symbol))assert(publicEquityCoverage(b.public),`missing real coverage profile ${symbol}`);}
console.log('PRODUCTION COVERAGE '+JSON.stringify({priorCanonical:old.size,priorDirectory:previousDirectory.size,priorDirectoryOnly:previousDirectoryOnly.length,nowCanonical:eligible.size,nowDirectory:after.total,unresolvedPreviousDirectory:unresolvedPrevious.length,unresolvedDirectory:after.total-after.indexable,previouslyEligibleLost:inventory.legacy.filter(s=>!eligible.has(s)).length,actualIdentityRowsChecked:sameRule,validEquityProfiles:accepted,invalidOrUnnamedRowsExcluded:excludedInvalid,actualFullBundlesVerified:samples.length,exampleNewSymbols:pick(previousDirectoryOnly.sort(),8)}));

const intents=candidateInventory([...inventory.symbols.map(s=>SITE_URL+'/ticker/'+s),...INDEXABLE_ROUTES.map(r=>SITE_URL+r.path)],SITE_URL);
assert.equal(intents.ticker.length,eligible.size);assert(intents.features.every(f=>f.indexableCandidate));
console.log('SEARCH INTENT COVERAGE '+JSON.stringify({actualEligibleTickers:intents.ticker.length,actualProfileRowsChecked:sameRule,proposedTickerQueries:intents.ticker.length*TICKER_INTENT_FAMILIES.length,allPublicFeatureQuestions:intents.features.length,allCoreIndexableRoutes:INDEXABLE_ROUTES.length,realBundlesVerified:samples.length}));

assert([...eligible].every(symbol=>publicReaderContext('/ticker/'+symbol)?.kind==='ticker'),'eligible ticker missing distribution context');
assert(publicFeatureDistributionPaths().every(path=>INDEXABLE_ROUTES.some(r=>r.path===path)),'feature distribution path not in canonical registry');
console.log('MASTER GROWTH COVERAGE '+JSON.stringify({actualEligibleTickers:eligible.size,publicFeatureDistributionPaths:publicFeatureDistributionPaths().length,coreIndexablePaths:INDEXABLE_ROUTES.length}));

// Exercise the actual (not generated) resolved eligible securities and fixed public route registry.
const realDestinations=[...new Set([...inventory.symbols.map(s=>SITE_URL+'/ticker/'+s),...INDEXABLE_ROUTES.map(r=>SITE_URL+r.path)])];
const distribution=distributionInventory(realDestinations,SITE_URL);
assert.equal(distribution.length,realDestinations.length,'actual canonical distribution coverage');
for(const row of distribution)for(const [source,link] of Object.entries(row.links)){const u=new URL(link);assert.equal(u.searchParams.get('utm_source'),source);u.search='';assert.equal(u.href,row.url);}
console.log('REAL DISTRIBUTION COVERAGE '+JSON.stringify({destinations:distribution.length,tickers:eligible.size,links:distribution.length*5}));
