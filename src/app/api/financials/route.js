// Read-only ticker statements from the same SEC CompanyFacts source, with per-cell provenance.
// Independent from the screener ingestion. No new database, queue, subscription or cron.
import { buildStatementHistory, STATEMENT_HISTORY_VERSION } from '../../../lib/sec/statement-history.mjs';

export const runtime = 'nodejs';
export const maxDuration = 20;
const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const SEC_UA = { 'User-Agent': 'CatalystPit contact@catalystpit.com' };
const TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;
const CIK_MAP_KEY = 'sec:cik_map';
const TTL = 24 * 3600;
const TTL_STALE = 7 * 24 * 3600;
const SEC_BACKOFF_KEY = 'sec:financials:backoff';
const SEC_BACKOFF_SECONDS = 15 * 60;
let secBackoffUntil = 0;

async function kvGet(key) {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const r = await fetch(`${KV_URL}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    if (!r.ok) return null;
    return (await r.json()).result ?? null;
  } catch { return null; }
}
async function kvSet(key, value, ttlSec) {
  if (!KV_URL || !KV_TOKEN) return;
  try {
    await fetch(`${KV_URL}/set/${encodeURIComponent(key)}?ex=${ttlSec}`, {
      method: 'POST', headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'text/plain' }, body: value,
    });
  } catch { /* non-fatal */ }
}

async function recordSecBackoff(status) {
  if (status!==403 && status!==429) return;
  secBackoffUntil=Date.now()+SEC_BACKOFF_SECONDS*1000;
  await kvSet(SEC_BACKOFF_KEY,String(secBackoffUntil),SEC_BACKOFF_SECONDS);
}
async function isSecBlocked() {
  if (Date.now()<secBackoffUntil) return true;
  const until=Number(await kvGet(SEC_BACKOFF_KEY));
  if (Number.isFinite(until)&&until>Date.now()) {secBackoffUntil=until;return true;}
  return false;
}
async function getCikMap() {
  const hit = await kvGet(CIK_MAP_KEY);
  if (hit != null) { try { return JSON.parse(hit); } catch { /* refetch */ } }
  try {
    const r = await fetch('https://www.sec.gov/files/company_tickers.json', { headers: SEC_UA });
    if (!r.ok) { await recordSecBackoff(r.status); return null; }
    const data = await r.json();
    const map = {};
    for (const e of Object.values(data)) map[e.ticker] = String(e.cik_str).padStart(10, '0');
    await kvSet(CIK_MAP_KEY, JSON.stringify(map), TTL_STALE);
    return map;
  } catch { return null; }
}


const empty = (ticker,cik,reason) => ({ticker,cik:cik??null,available:false,annual:null,quarterly:null,
  meta:{source:'sec-edgar',version:STATEMENT_HISTORY_VERSION,reason}});
async function buildFinancials(ticker) {
  if (await isSecBlocked()) return {...empty(ticker,null,'source_temporarily_paused'),error:true};
  const map=await getCikMap();
  if (!map) return {...empty(ticker,null,'source_unavailable'),error:true};
  const cik=Object.hasOwn(map,ticker)?map[ticker]:null;
  if (!cik || !/^\d{10}$/.test(cik)) return empty(ticker,null,'no_mapped_filer');
  let facts;
  try {
    const r=await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`,{headers:SEC_UA,cache:'no-store'});
    if (r.status===404) return empty(ticker,cik,'no_companyfacts');
    // No immediate retry on throttling/denial or transient provider errors.
    if (!r.ok) { await recordSecBackoff(r.status); return {...empty(ticker,cik,'source_unavailable'),error:true}; }
    facts=await r.json();
  } catch { return {...empty(ticker,cik,'source_unavailable'),error:true}; }
  if (Number(facts?.cik)!==Number(cik) || !facts?.facts) return {...empty(ticker,cik,'identity_or_payload_mismatch'),error:true};
  const history=buildStatementHistory(facts);
  return {ticker,cik,entityName:facts.entityName||null,...history,meta:{source:'sec-edgar',version:STATEMENT_HISTORY_VERSION,
    fetchedAt:new Date().toISOString(),reason:history.available?null:'no_supported_statement_facts'}};
}
export async function GET(request) {
  let ticker='';
  try {
    ticker=(new URL(request.url).searchParams.get('ticker')||'').toUpperCase().trim();
    if (!TICKER_RE.test(ticker)) return Response.json({error:'Invalid ticker'},{status:400});
    const key=`financials:v${STATEMENT_HISTORY_VERSION}:${ticker}`;
    // A public ?refresh=1 used to bypass the cache and repeatedly call the SEC. Intentionally ignore it.
    let stale=null;
    const hit=await kvGet(key);
    if (hit!=null) {
      try {
        const payload=JSON.parse(hit);
        if (payload?.ticker===ticker && payload?.meta?.version===STATEMENT_HISTORY_VERSION) {
          const age=Date.now()-Date.parse(payload.meta.fetchedAt);
          if (Number.isFinite(age) && age>=0 && age<TTL*1000) return Response.json({...payload,cached:true});
          if (payload.available && Number.isFinite(age) && age>=0 && age<TTL_STALE*1000) stale=payload;
        }
      } catch { /* refetch */ }
    }
    const fresh=await buildFinancials(ticker);
    if (fresh.error) {
      if (stale) return Response.json({...stale,cached:true,meta:{...stale.meta,stale:true}});
      return Response.json(fresh,{status:503});
    }
    const payload={...fresh,meta:{...fresh.meta,fetchedAt:fresh.meta.fetchedAt||new Date().toISOString()}};
    await kvSet(key,JSON.stringify(payload),payload.available?TTL_STALE:TTL);
    return Response.json({...payload,cached:false});
  } catch (e) {
    console.log(`[financials] ${ticker} route error: ${e.message}`);
    return Response.json({...empty(ticker,null,'source_unavailable'),error:true},{status:503});
  }
}
