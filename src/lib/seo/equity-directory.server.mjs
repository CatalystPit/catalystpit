import 'server-only';
import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { db } from '../db.js';
import { EQUITY_TYPES } from '../market/security-type.mjs';
import { ALIAS_GROUPS } from '../ticker-alias.mjs';
import { publicIdentityName } from './equity-profile.mjs';

// The directory already reads these stored identity/classification fields. Share its bounded bulk
// read with sitemap eligibility rather than probing every ticker or adding a refresh job. The few
// verified alias groups need the very same canonical-first identity and master choice as BUNDLE_SQL.
const types=sql.join([...EQUITY_TYPES].map(t=>sql`${t}`),sql.raw(','));
const spellings=Object.entries(ALIAS_GROUPS).flatMap(([canonical,{aliases}])=>[canonical,...aliases]);
const aliasList=sql.join(spellings.map(t=>sql`${t}`),sql.raw(','));
const groups=sql.join(Object.entries(ALIAS_GROUPS).map(([canonical,{aliases}])=>sql`(${canonical}::text,ARRAY[${sql.join([canonical,...aliases].map(t=>sql`${t}`),sql.raw(','))}]::text[])`),sql.raw(','));

export async function readEquityIdentitySnapshot() {
  const result=await db.execute(sql`
    SELECT s.ticker,s.company,s.exchange,s.sector,s.industry,s.country,s.asset_type,m.name AS master_name
      FROM screener_stocks s LEFT JOIN security_identity m ON m.ticker=s.ticker
      WHERE s.asset_type IN (${types}) AND s.ticker NOT IN (${aliasList})
    UNION ALL
    SELECT g.canonical AS ticker,s.company,s.exchange,s.sector,s.industry,s.country,s.asset_type,m.name AS master_name
      FROM (VALUES ${groups}) AS g(canonical,spellings)
      JOIN LATERAL (
        SELECT company,exchange,sector,industry,country,asset_type FROM screener_stocks
        WHERE ticker=ANY(g.spellings) ORDER BY (ticker=g.canonical) DESC LIMIT 1
      ) s ON true
      LEFT JOIN LATERAL (
        SELECT name FROM security_identity WHERE ticker=ANY(g.spellings)
        ORDER BY (ticker=g.canonical) DESC LIMIT 1
      ) m ON true
      WHERE s.asset_type IN (${types})
  `);
  const rows=result?.rows??result??[];
  if(!rows.length) throw Error('Named equity identity source unavailable');
  return rows;
}

export function directoryRow(r) {
  return {ticker:r.ticker,name:publicIdentityName(r,r.master_name),sector:r.sector,industry:r.industry,country:r.country,asset_type:r.asset_type};
}

// Keep the compact row cache below Next's entry-size limit; same six-hour cadence as the prior
// classification directory, no separate schedule and no provider calls.
const cached=unstable_cache(async()=> (await readEquityIdentitySnapshot()).map(directoryRow).map(r=>[r.ticker,r.name,r.sector,r.industry,r.country,r.asset_type]),['named-equity-identity-v1'],{revalidate:21600});
export async function readEquityDirectoryRows() {
  return (await cached()).map(([ticker,name,sector,industry,country,asset_type])=>({ticker,name,sector,industry,country,asset_type}));
}
