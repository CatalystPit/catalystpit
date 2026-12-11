// WHAT WE ACTUALLY COVER, PER DATASET, ACROSS THE WHOLE SYMBOL UNIVERSE.
//
// Priority 6 of the stock-by-stock brief asks for this as numbers rather than impressions, and it is
// the evidence base for deciding which stock-level pages are justified at all. Every count below is
// restricted to NAMED symbols where the brief's question is about pages, because a page with no
// company name is not a research page no matter how many rows sit behind it — that is the rule
// indexableSymbols() already enforces and this script must not quietly disagree with it.
//
// Run: node --env-file=.env.local scripts/measure-ticker-coverage.mjs

import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. Run with: node --env-file=.env.local');
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const n = (v) => Number(v).toLocaleString('en-US');

const rows = async (q) => { const r = await q; return r; };
const one = async (q) => (await q)[0];

console.log('\n=== CATALYST PIT TICKER COVERAGE ===\n');

// ── the universe ────────────────────────────────────────────────────────────
const u = await one(sql`
  SELECT
    (SELECT count(*)::int FROM security_identity WHERE name IS NOT NULL AND name <> '') AS named,
    (SELECT count(*)::int FROM security_identity)                                       AS identity_rows,
    (SELECT count(DISTINCT ticker)::int FROM screener_stocks)                           AS screener,
    (SELECT count(DISTINCT ticker)::int FROM ticker_daily_candles)                      AS candles`);
console.log('UNIVERSE');
console.log(`  security_identity rows            ${n(u.identity_rows)}`);
console.log(`  ...with a company name            ${n(u.named)}   <- the gate every indexable page passes`);
console.log(`  symbols in screener_stocks        ${n(u.screener)}`);
console.log(`  symbols with a daily candle       ${n(u.candles)}`);

// ── per-dataset coverage, named symbols only ────────────────────────────────
// Each dataset is asked separately and joined to the name gate in SQL. One UNION with a filter on
// top planned at 59s on this schema (see ticker-resolve.server.mjs); these are index scans.
const named = sql`SELECT ticker FROM security_identity WHERE name IS NOT NULL AND name <> ''`;

const datasets = [
  ['insider Form 4 activity',      sql`SELECT DISTINCT ticker FROM insider_trades`],
  ['...with a PURCHASE on record', sql`SELECT DISTINCT ticker FROM insider_trades WHERE transaction_code = 'P'`],
  ['13F institutional ownership',  sql`SELECT DISTINCT ticker FROM ticker_institutional_ownership WHERE filer_count >= 20`],
  ['congressional trades',         sql`SELECT DISTINCT ticker FROM congress_trades WHERE ticker IS NOT NULL`],
  ['material 8-K filings',         sql`SELECT DISTINCT ticker FROM eightk_filings`],
  ['news / primary events',        sql`SELECT DISTINCT unnest(tickers) AS ticker FROM primary_events WHERE cluster_id IS NULL AND display_ready`],
];

const nameSet = new Set((await rows(named)).map((r) => String(r.ticker)));
const sets = {};
console.log('\nPER-DATASET COVERAGE  (named symbols only)');
for (const [label, q] of datasets) {
  const all = (await rows(q)).map((r) => String(r.ticker));
  const hit = all.filter((t) => nameSet.has(t));
  sets[label] = new Set(hit);
  const pct = ((hit.length / nameSet.size) * 100).toFixed(1);
  console.log(`  ${label.padEnd(32)} ${n(hit.length).padStart(7)}  (${pct}% of named)   raw rows incl. unnamed: ${n(all.length)}`);
}

// ── how many datasets does a page have? ─────────────────────────────────────
const FIVE = ['insider Form 4 activity', '13F institutional ownership', 'congressional trades',
              'material 8-K filings', 'news / primary events'];
const depth = new Map();
for (const t of nameSet) {
  let d = 0;
  for (const k of FIVE) if (sets[k].has(t)) d++;
  depth.set(t, d);
}
const hist = [0, 0, 0, 0, 0, 0];
for (const d of depth.values()) hist[d]++;
console.log('\nRESEARCH DEPTH  (how many of the five datasets a named symbol has)');
for (let d = 0; d <= 5; d++) {
  const pct = ((hist[d] / nameSet.size) * 100).toFixed(1);
  const note = d === 0 ? '   <- named but no research: NOT indexable, not in sitemap' : '';
  console.log(`  ${d} dataset${d === 1 ? ' ' : 's'}  ${n(hist[d]).padStart(7)}  (${pct}%)${note}`);
}
const indexable = nameSet.size - hist[0];
console.log(`\n  ELIGIBLE FOR INDEXING (name + >=1 dataset)   ${n(indexable)}`);

// ── the insider sub-page question, which is what the brief asks to evaluate ──
// A dedicated /ticker/X/insiders page is only justified where there is materially more than the main
// page already shows. The main page renders a 12-month window plus the newest filings; the threshold
// below is deliberately about ROWS A READER CANNOT ALREADY SEE.
console.log('\nINSIDER SUB-PAGE JUSTIFICATION  (named symbols)');
const ins = await rows(sql`
  SELECT i.ticker,
         count(*)::int                                        AS filings,
         count(*) FILTER (WHERE i.transaction_code = 'P')::int AS purchases,
         count(DISTINCT i.executive)::int                   AS insiders,
         max(i.filing_date)::text                              AS newest
  FROM insider_trades i
  JOIN security_identity s ON s.ticker = i.ticker AND s.name IS NOT NULL AND s.name <> ''
  WHERE i.is_amendment IS NOT TRUE
  GROUP BY i.ticker`);
const tiers = [10, 25, 50, 100, 250];
for (const t of tiers) {
  const c = ins.filter((r) => r.filings >= t).length;
  console.log(`  >= ${String(t).padStart(3)} Form 4 filings            ${n(c).padStart(7)}`);
}
const deep = ins.filter((r) => r.filings >= 25 && r.insiders >= 5);
console.log(`  >= 25 filings AND >= 5 insiders    ${n(deep.length).padStart(7)}   <- a distinct page has something to say`);
const fresh = ins.filter((r) => r.newest >= new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
console.log(`  newest filing within 90 days       ${n(fresh.length).padStart(7)}   <- fresher than the competing SERP`);
const both = ins.filter((r) => r.filings >= 25 && r.insiders >= 5
  && r.newest >= new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
console.log(`  BOTH deep and fresh                ${n(both.length).padStart(7)}`);

console.log('\nTOP 15 BY FORM 4 DEPTH');
for (const r of ins.sort((a, b) => b.filings - a.filings).slice(0, 15)) {
  console.log(`  ${r.ticker.padEnd(8)} ${String(r.filings).padStart(5)} filings  ${String(r.insiders).padStart(4)} insiders  ${String(r.purchases).padStart(4)} purchases  newest ${r.newest}`);
}
console.log('');
