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
  return publicInsiderActivity(await insiderDailyActivity({mode:'latest',dateField:'filing',cutoff}));
},['organic-market-insiders-v1'],{revalidate:3600});
export async function readPublicInsiderActivity(){
  if(!process.env.DATABASE_URL)return null;
  try{return await cachedInsiders(eodCutoffIso('guest'));}
  catch(err){console.warn('[market-intelligence] insider report unavailable',err?.message);return null;}
}
