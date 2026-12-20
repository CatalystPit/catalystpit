// One-time post-rebuild reconciliation, no recurring cron or vendor requests.
// The expected values are independently reconstructed in SQL from selected SEC filings.
import {readFile} from 'node:fs/promises';
import {neon} from '@neondatabase/serverless';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
import {CONCEPTS} from '../src/lib/sec/xbrl-concepts.mjs';
if (!process.env.DATABASE_URL_READONLY) {
  console.error('DATABASE_URL_READONLY required (no production owner credential fallback)');
  process.exit(2);
}
const sql=neon(process.env.DATABASE_URL_READONLY);
const query=await readFile(new URL('./verify-fiscal-screen-live.sql',import.meta.url),'utf8');
const results=await sql.query(query,[lastCompletedSession(),[...CAP_REFERENCE_TICKERS],CONCEPTS.revenue.chain]);
console.table(results);
const keys=['growth3_mismatch','growth5_mismatch','revenue_date_mismatch','pfcf_mismatch','eligible_pfcf_missing'];
const stock=results.find(r=>r.asset_type==='Stock');
const covered=stock && ['growth3_covered','growth5_covered','pfcf_covered'].every(k=>Number(stock[k])>0);
if(!covered||results.some(r=>keys.some(k=>Number(r[k])!==0))) {
  console.error('Fiscal metrics reconciliation failed, or the post-release rebuild has not landed.');
  process.exitCode=1;
}
