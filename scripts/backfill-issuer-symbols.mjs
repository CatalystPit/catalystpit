// WHAT THE ISSUER-SYMBOL BACKFILL WOULD DO, ROW BY ROW, WITHOUT DOING IT.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/backfill-issuer-symbols.mjs --dry-run
//
// ⚠️ --dry-run IS THE DEFAULT AND --apply IS NOT IMPLEMENTED. Applying the correction needs the
// owner's approval on the output below, and the write path is absent from this file rather than
// present behind a flag — a flag is one typo away from a production write.
//
// ── ⚠️ THE RESOLUTION IS NOT WRITTEN HERE, AND THE FIRST VERSION OF THIS SCRIPT GOT THAT WRONG ──
//
// I reimplemented CIK-to-symbol resolution inline, with my own class-suffix heuristic. That is the
// exact defect CLAUDE.md is about, and it is worse in a backfill than anywhere else: the backfill
// would have written one answer while live ingest wrote another, so the 499 historic rows and every
// future filing would disagree about the same issuer by construction.
//
// src/lib/issuer-symbol-resolve.mjs already does this, by CIK, with the security title for class
// disambiguation, and form4-reconcile.mjs ALREADY CALLS IT on every ingest — which is why no NEW row
// carries a malformed symbol. The 499 are historic, written before that resolver existed. So this
// script asks the production resolver what it would say, and reports that.
import { neon } from '@neondatabase/serverless';
import { resolveIssuerSymbol, RESOLVE_REJECT } from '../src/lib/issuer-symbol-resolve.mjs';
import { cikTickerClasses } from '../src/lib/sec-daily-index.mjs';
import { makeUniverseLookup } from '../src/lib/form4-reconcile.mjs';

if (process.argv.includes('--apply')) {
  console.error('This script does not implement --apply. See docs/ingestion-corrections.md.');
  process.exit(2);
}

const s = neon(process.env.DATABASE_URL);
const query = async (text, params = []) => s.query(text, params);

const rows = await s.query(`
  select id, ticker, issuer_cik, security_title, transaction_date::text d, accession
    from insider_trades
   where superseded_by is null and ticker !~ '^[A-Z][A-Z0-9.-]{0,9}$'
   order by ticker, id`);

const cikClasses = await cikTickerClasses();
const inUniverse = makeUniverseLookup(query);

const plan = { rewrite: [], refused: [] };
for (const r of rows) {
  // ⚠️ THE SAME CALL form4-reconcile.mjs MAKES, with the same arguments, so the answer is the answer
  // live ingest would give for this filing today.
  const got = await resolveIssuerSymbol({
    rawSymbol: r.ticker, issuerCik: r.issuer_cik, securityTitle: r.security_title,
    cikClasses, inUniverse,
  });
  if (got?.ticker) plan.rewrite.push({ ...r, to: got.ticker, why: got.basis || 'resolved by CIK' });
  else plan.refused.push({ ...r, why: got?.reject || 'no resolution' });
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

console.log('\n═══ ISSUER SYMBOL BACKFILL — DRY RUN, NOTHING WRITTEN ═══\n');
console.log(`  ${rows.length} historic rows hold a value that is not a symbol.`);
console.log('  Resolution is asked of src/lib/issuer-symbol-resolve.mjs — the module live ingest uses,');
console.log('  so the backfill cannot disagree with ingest about the same issuer.\n');

console.log(`── WOULD REWRITE (${plan.rewrite.length} rows) ──`);
for (const r of group(plan.rewrite)) {
  console.log(`  ${String(r.n).padStart(4)} rows  [${String(r.ticker).slice(0, 18).padEnd(18)}] → ${String(r.to).padEnd(9)} ${r.why}`);
}

console.log(`\n── ⚠️ WOULD LEAVE AS FILED (${plan.refused.length} rows) ──`);
console.log('     The resolver refuses rather than guesses. Each reason is its own decision for the owner;');
console.log('     a wrong symbol that LOOKS right is worse than one that is visibly broken.');
for (const r of group(plan.refused)) {
  console.log(`  ${String(r.n).padStart(4)} rows  [${String(r.ticker).slice(0, 18).padEnd(18)}] cik ${String(r.issuer_cik ?? '—').padEnd(9)} — ${r.why}`);
}
console.log(`\n     reject codes: ${Object.values(RESOLVE_REJECT).join(', ')}`);

console.log('\n── SUMMARY ──');
console.log(`  rewrite ${plan.rewrite.length} · leave ${plan.refused.length}`);
console.log(`  the verify-same-day-accessions ratchet would move ${rows.length} → ${plan.refused.length}`);
console.log('\n  ⚠️ NOTHING WAS WRITTEN. Every original value would be preserved in ticker_as_filed.');
console.log('  Rollback: update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null');
console.log('            where ticker_as_filed is not null;\n');
