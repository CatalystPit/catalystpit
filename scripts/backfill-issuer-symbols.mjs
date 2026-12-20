// WHAT THE ISSUER-SYMBOL BACKFILL WOULD DO, ROW BY ROW, WITHOUT DOING IT.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/backfill-issuer-symbols.mjs --dry-run
//
// ⚠️ --dry-run IS THE DEFAULT AND THE ONLY MODE THIS SCRIPT IMPLEMENTS. Applying the correction needs
// the owner's approval on the output below, and the write path is deliberately absent from this file
// rather than present behind a flag — a flag is one typo away from a production write.
//
// See docs/ingestion-corrections.md. The short version: `issuerTradingSymbol` is typed by the filer,
// 499 rows hold 26 values that are not symbols, and `issuer_cik` can resolve most of them. What it
// cannot do is choose between share classes, and a filing covering GEF and GEF-B covers both.
import { neon } from '@neondatabase/serverless';
import { secTickerIndex } from '../src/lib/market/sec-classification.mjs';

if (process.argv.includes('--apply')) {
  console.error('This script does not implement --apply. See docs/ingestion-corrections.md.');
  process.exit(2);
}

const s = neon(process.env.DATABASE_URL);
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,9}$/;

const rows = await s.query(`
  select id, ticker, issuer_cik, security_title, transaction_date::text d, accession
    from insider_trades
   where superseded_by is null and ticker !~ '^[A-Z][A-Z0-9.-]{0,9}$'
   order by ticker, id`);

const map = await secTickerIndex();
if (!map) { console.error('SEC company_tickers.json unavailable — cannot plan without it.'); process.exit(1); }
const byCik = new Map();
for (const [sym, cik] of map) {
  const c = String(cik).replace(/^0+/, '');
  if (!byCik.has(c)) byCik.set(c, []);
  byCik.get(c).push(sym);
}

// ⚠️ THE CLASS IS CHOSEN FROM security_title OR NOT AT ALL. "Class B Common Stock" against candidates
// GEF and GEF-B picks GEF-B; "Common Stock" against the same pair picks nothing, because a filing that
// says only "Common Stock" for an issuer with two classes has not told us which.
const classOf = (title) => (String(title || '').match(/\bclass\s+([A-Z])\b/i) || [])[1]?.toUpperCase() || null;
const pick = (cands, title) => {
  if (cands.length === 1) return { to: cands[0], why: 'one symbol for this CIK' };
  const cls = classOf(title);
  if (!cls) return { to: null, why: `${cands.length} classes and the security title names none` };
  const hit = cands.filter((c) => new RegExp(`[.-]${cls}$`).test(c));
  if (hit.length === 1) return { to: hit[0], why: `security title says class ${cls}` };
  if (cls === 'A') {
    // Class A is frequently the unsuffixed symbol: GEF is class A, GEF-B is class B.
    const plain = cands.filter((c) => !/[.-][A-Z]$/.test(c));
    if (plain.length === 1) return { to: plain[0], why: 'class A is the unsuffixed symbol' };
  }
  return { to: null, why: `class ${cls} matches ${hit.length} of ${cands.length} candidates` };
};

const plan = { rewrite: [], ambiguous: [], unresolved: [] };
for (const r of rows) {
  const cands = byCik.get(String(r.issuer_cik ?? '').replace(/^0+/, ''));
  if (!cands) { plan.unresolved.push({ ...r, why: 'issuer CIK is not in SEC company_tickers.json' }); continue; }
  const { to, why } = pick(cands, r.security_title);
  if (to && SYMBOL.test(to)) plan.rewrite.push({ ...r, to, why, cands });
  else plan.ambiguous.push({ ...r, why, cands });
}

const group = (list) => {
  const m = new Map();
  for (const r of list) {
    const k = `${r.ticker}|${r.to ?? ''}|${r.why}`;
    if (!m.has(k)) m.set(k, { ...r, n: 0 });
    m.get(k).n += 1;
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
};

console.log(`\n═══ ISSUER SYMBOL BACKFILL — DRY RUN, NOTHING WRITTEN ═══\n`);
console.log(`  ${rows.length} rows hold a value that is not a symbol.\n`);

console.log(`── WOULD REWRITE (${plan.rewrite.length} rows) ──`);
for (const r of group(plan.rewrite)) {
  console.log(`  ${String(r.n).padStart(4)} rows  [${String(r.ticker).slice(0, 18).padEnd(18)}] → ${String(r.to).padEnd(8)}  ${r.why}`);
}

console.log(`\n── ⚠️ WOULD LEAVE ALONE, AMBIGUOUS (${plan.ambiguous.length} rows) ──`);
console.log(`     The CIK resolves, but to several share classes and the filing does not say which.`);
console.log(`     Choosing one would replace a visibly wrong value with an invisibly wrong one.`);
for (const r of group(plan.ambiguous)) {
  console.log(`  ${String(r.n).padStart(4)} rows  [${String(r.ticker).slice(0, 18).padEnd(18)}] candidates ${r.cands.join('/')}  — ${r.why}`);
}

console.log(`\n── ⚠️ WOULD LEAVE ALONE, UNRESOLVED (${plan.unresolved.length} rows) ──`);
for (const r of group(plan.unresolved)) {
  console.log(`  ${String(r.n).padStart(4)} rows  [${String(r.ticker).slice(0, 18).padEnd(18)}] cik ${r.issuer_cik ?? '—'}  — ${r.why}`);
}

const after = plan.ambiguous.length + plan.unresolved.length;
console.log(`\n── SUMMARY ──`);
console.log(`  rewrite ${plan.rewrite.length} · leave ${after} (${plan.ambiguous.length} ambiguous, ${plan.unresolved.length} unresolved)`);
console.log(`  the verify-same-day-accessions ratchet would move 499 → ${after}`);
console.log(`\n  ⚠️ NOTHING WAS WRITTEN. Every original value would be preserved in ticker_as_filed.`);
console.log(`  Rollback: update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null`);
console.log(`            where ticker_as_filed is not null;\n`);
