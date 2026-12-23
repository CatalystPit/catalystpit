import 'server-only';
import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { EQUITY_TYPES } from '../market/security-type.mjs';
import { indexableSymbols } from '../ticker-resolve.server.mjs';
import { buildDirectory, historicalStudy } from './universe-research.mjs';
const cachedDirectory=unstable_cache(async()=>{
  const {db}=await import('../db.js');
  const [result,eligible]=await Promise.all([
    db.execute(sql`select s.ticker,coalesce(m.name,s.company) as name,s.sector,s.industry,s.country,s.asset_type
      from screener_stocks s left join security_identity m on m.ticker=s.ticker
      where s.asset_type in (${sql.join([...EQUITY_TYPES].map(t=>sql`${t}`),sql.raw(','))}) and coalesce(m.name,s.company) is not null`),
    indexableSymbols({fallbackToKnown:false}),
  ]);
  const rows=(result.rows??[]).map(r=>[r.ticker,r.name,r.sector,r.industry,r.country,r.asset_type]);
  if(!rows.length||!eligible.length)throw Error('Stock classification source unavailable');
  // Compact, single-copy payload; don't cache a second copy of each stock in each cohort.
  return {rows,eligible};
},['universe-research-directory-v2'],{revalidate:21600});
export async function readResearchDirectory(){
  if(!process.env.DATABASE_URL)return null;
  try{const {rows,eligible}=await cachedDirectory();return buildDirectory(rows.map(([ticker,name,sector,industry,country,asset_type])=>({ticker,name,sector,industry,country,asset_type})),eligible);}catch(e){console.error('[research directory]',e.message);return null;}
}
const cachedStudy=unstable_cache(async(end)=>{
  const {db}=await import('../db.js');
  const from=new Date(Date.parse(end)-90*86400000).toISOString();
  const result=await db.execute(sql`select accession,ticker,company,cik,items,material,primary_doc_url,filing_url,report_date::text as report_date,filed_at
    from eightk_filings where material=true and filed_at >= ${from}::timestamptz and filed_at < ${end}::timestamptz`);
  const study=historicalStudy(result.rows??[],end);
  if(!study)throw Error('No verified filings for historical study');
  return study;
},['historical-disclosure-study-v1'],{revalidate:86400});
export async function readHistoricalStudy(){
  if(!process.env.DATABASE_URL)return null;
  const end=new Date().toISOString().slice(0,10)+'T00:00:00.000Z';
  try{return await cachedStudy(end);}catch(e){console.error('[historical disclosure study]',e.message);return null;}
}

// Use the same cached universe and name authority as industry research.
export async function readAlphabeticalDirectory(){
  if(!process.env.DATABASE_URL)return null;
  try{
    const {rows,eligible}=await cachedDirectory();
    const {alphabeticalDirectory}=await import('./growth-assets.mjs');
    return alphabeticalDirectory(buildDirectory(rows.map(([ticker,name,sector,industry,country,asset_type])=>({ticker,name,sector,industry,country,asset_type})),eligible),eligible);
  }catch(e){console.error('[alphabetical directory]',e.message);return null;}
}
