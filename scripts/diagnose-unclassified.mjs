// WHY 36 HEATMAP-ELIGIBLE SECURITIES CARRY NO SECTOR.
//
// quality.classification reports 36 of 158 unclassified, 29.2% of the measured heatmap weight.
// Every one of the 36 has NO sic_code in either screener_stocks or screener_meta, and sector is
// derived from the SIC — so the question is not "why is the mapping failing" but "why is there no
// code to map". This answers it per ticker, against SEC's own records, before anything is written.
//
//   node --env-file=.env.local scripts/diagnose-unclassified.mjs
//
// ⚠️ GENERIC CONTACT IN THE USER-AGENT. SEC asks automated clients to identify themselves; the
// production module carries the owner's own address because the owner put it there. A diagnostic
// script has no business sending a personal address to an outside service, so it names the client
// and the site.
import postgres from 'postgres';
import { sicToMarketSector } from '../src/lib/market-taxonomy.mjs';

const UA = { 'User-Agent': 'CatalystPit Research (contact via catalystpit.com)' };
const pad10 = (cik) => String(cik).padStart(10, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 30 });
let rows;
try {
  rows = await sql`
    select s.ticker, coalesce(s.company, m.name) company, m.asset_type,
           coalesce(s.market_cap, m.market_cap)::float8 mcap
      from screener_stocks s
      left join screener_meta m on m.ticker = s.ticker
     where coalesce(s.market_cap, m.market_cap) > 0
       and coalesce(m.asset_type, '') in ('Stock', 'ADRC')
       and (coalesce(s.sector, m.sector) is null or trim(coalesce(s.sector, m.sector)) = '')
     order by coalesce(s.market_cap, m.market_cap) desc`;
} finally { await sql.end(); }

console.log(`${rows.length} unclassified, ${(rows.reduce((a, r) => a + r.mcap, 0) / 1e9).toFixed(1)}B of weight\n`);

// SEC's own ticker→CIK index: one request for the whole market.
const idxRes = await fetch('https://www.sec.gov/files/company_tickers.json', { headers: UA, cache: 'no-store' });
if (!idxRes.ok) { console.error(`SEC index unavailable: ${idxRes.status}`); process.exit(1); }
const idxJson = await idxRes.json();
const byTicker = new Map();
for (const v of Object.values(idxJson || {})) {
  if (v?.ticker && v?.cik_str) byTicker.set(String(v.ticker).toUpperCase(), String(v.cik_str));
}
console.log(`SEC index: ${byTicker.size} tickers\n`);

// Dot-class only. PBR.A and PBR are the same issuer by the exchange's own convention for a share
// class; anything else (a trailing letter on a preferred or a note) is NOT inferable from the
// string and is reported as such rather than guessed at.
const dotBase = (t) => (t.includes('.') ? t.split('.')[0] : null);

const cache = new Map();
async function sicFor(cik) {
  if (cache.has(cik)) return cache.get(cik);
  const r = await fetch(`https://data.sec.gov/submissions/CIK${pad10(cik)}.json`, { headers: UA, cache: 'no-store' });
  let out = null;
  if (r.ok) {
    const j = await r.json();
    const sic = parseInt(String(j?.sic ?? ''), 10);
    out = Number.isFinite(sic) && sic > 0
      ? { sic, description: j?.sicDescription || null, name: j?.name || null, tickers: j?.tickers || [] }
      : { sic: null, description: null, name: j?.name || null, tickers: j?.tickers || [] };
  }
  cache.set(cik, out);
  await sleep(140);
  return out;
}

const buckets = { direct: [], viaDotBase: [], inIndexNoSic: [], notInIndex: [] };
for (const r of rows) {
  const t = r.ticker.toUpperCase();
  const own = byTicker.get(t);
  if (own) {
    const got = await sicFor(own);
    if (got?.sic) buckets.direct.push({ ...r, cik: own, ...got, sector: sicToMarketSector(got.sic) });
    else buckets.inIndexNoSic.push({ ...r, cik: own, name: got?.name ?? null });
    continue;
  }
  const base = dotBase(t);
  const baseCik = base ? byTicker.get(base) : null;
  if (baseCik) {
    const got = await sicFor(baseCik);
    buckets.viaDotBase.push({ ...r, base, cik: baseCik, ...got, sector: got?.sic ? sicToMarketSector(got.sic) : null });
    continue;
  }
  buckets.notInIndex.push(r);
}

const show = (label, list, extra = () => '') => {
  const w = list.reduce((a, r) => a + r.mcap, 0) / 1e9;
  console.log(`\n── ${label}: ${list.length} securities, ${w.toFixed(2)}B`);
  for (const r of list) {
    console.log(`   ${r.ticker.padEnd(8)} ${(r.mcap / 1e9).toFixed(2).padStart(8)}B  ${String(r.asset_type).padEnd(5)} `
      + `${String(r.sic ?? '').padStart(4)} ${String(r.sector ?? '').padEnd(10)} ${extra(r)} ${String(r.company || '').slice(0, 34)}`);
  }
};
show('SEC knows this ticker and gives a SIC (our resolver should have had it)', buckets.direct);
show('a dot-class ticker whose ISSUER SEC classifies', buckets.viaDotBase, (r) => `via ${r.base}`);
show('SEC knows the ticker and publishes no SIC', buckets.inIndexNoSic);
show('not in SEC\'s ticker index at all', buckets.notInIndex);
