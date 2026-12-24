import 'server-only';
import { unstable_cache } from 'next/cache';
import { eodCutoffIso } from '../entitlement-rules.mjs';
import { recentEventDossiers } from './catalyst-event.server.mjs';
import { marketIntelligence,publicInsiderActivity } from './market-intelligence.mjs';
export async function readMarketIntelligence(){
  try {return marketIntelligence(await recentEventDossiers());}
  catch(err){console.warn('[market-intelligence] filing report unavailable',err?.message);return null;}
}
// Reuse the existing market-wide daily Form 4 authority; one shared cached read per
// cutoff, no per-symbol fan-out and no added job. Never cache a member-only read.
const cachedInsiders=unstable_cache(async cutoff=>{
  const {insiderDailyActivity}=await import('../insider-queries.mjs');
  return publicInsiderActivity(await insiderDailyActivity({mode:'latest',dateField:'filing',cutoff,includeWeek:true}));
},['organic-market-insiders-v2'],{revalidate:3600});
export async function readPublicInsiderActivity(){
  if(!process.env.DATABASE_URL)return null;
  try{return await cachedInsiders(eodCutoffIso('guest'));}
  catch(err){console.warn('[market-intelligence] insider report unavailable',err?.message);return null;}
}

// Reuse the Congress aggregate (public, 30-day transaction-date basis). No
// raw transactions or disclosed dollar estimates leave this server function.
const cachedCongressPurchases=unstable_cache(async()=>{
  const {mostTradedStocks}=await import('../congress-overview.js');
  const rows=await mostTradedStocks({window:'30d',limit:15,sort:'buys'});
  return rows.filter(r=>r.buys>0).map(r=>({ticker:r.ticker,buys:r.buys}));
},['organic-congress-purchases-v1'],{revalidate:3600});
export async function readCongressPurchaseRanks(){
  if(!process.env.DATABASE_URL)return null;
  try{return await cachedCongressPurchases();}
  catch(err){console.warn('[market-intelligence] congress purchase report unavailable',err?.message);return null;}
}
