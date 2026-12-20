// Why does a security have licensed candle history but no bar on the latest completed session?
// READ ONLY. A presentation layer over lib/market/stale-candles.mjs — it writes no SQL of its own.
//
// ⚠️ IT USED TO WRITE ITS OWN SQL, AND THAT IS HOW AN INVALID QUERY SHIPPED. This script, the monitor
// and the benchmark each carried a hand-written copy of the rebuild's staleness query. All three ran
// against a real database and all three passed, while the copy in the rebuild had a missing comma
// between two CTEs and could not parse at all. Three green reconstructions of a broken query.
//
// ── What the removal rule requires, and what it refuses ─────────────────────────────────────────
//
//   item 2.01  "Completion of Acquisition OR Disposition of Assets" — filed by the ACQUIRER as well
//              as the target, and by anyone who bought or sold a plant or a subsidiary. Counts only
//              when corroborated, by the same issuer, within thirty days, by a delisting notice, a
//              change in control or a Form 25.
//   item 3.01  "Notice of Delisting or Failure to Satisfy a Continued Listing Rule or Transfer of
//              Listing" — three different events in one code. ON ITS OWN IT IS NO LONGER EVIDENCE OF
//              ANYTHING. A bid-price deficiency a company is still curing reads identically to a
//              completed delisting, and stopped bars cannot separate them, because a security halted
//              pending a cure has no bars either. It is reported as a deficiency, and the security is
//              classified by its gap and its filing activity like any other.
//   Form 25    the exchange's application to strike the security from listing — the only
//              self-sufficient signal, and still checked against the last bar, because a Form 25 for
//              a warrant class does not delist the common.
//
// Confirmed facts and inferred causes are reported separately, because they are not the same kind of
// claim: "this issuer filed a Form 25 on 2026-12-02" is a fact, and "this looks like a vendor gap" is
// a residual after the facts run out.
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { buildStaleCandlesQuery, staleRowToSignals } from '../src/lib/market/stale-candles.mjs';
import { classifyStaleness } from '../src/lib/market/volume-staleness.mjs';

const s = neon(process.env.DATABASE_URL);
const LIQUID = 100000;

const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
if (!latest) { console.log('no completed licensed session'); process.exit(0); }

const allT = (await s.query('select distinct ticker from ticker_daily_candles')).map((r) => r.ticker);
const priced = new Set((await s.query(`
  select ticker from ticker_daily_candles where source = any(${SRC}) and date = '${latest}'::date`))
  .map((r) => r.ticker));
const candidates = allT.filter((t) => !priced.has(t));
const rows = candidates.length
  ? await s.query(buildStaleCandlesQuery({ sessionDate: latest, candidates }))
  : [];

const classed = rows.map((r) => {
  const sig = staleRowToSignals(r);
  const liquid = (sig.avg30 ?? 0) >= LIQUID;
  return {
    ...r, sig, liquid,
    eligible: liquid && r.asset_type === 'Stock' && (sig.lastClose ?? 0) >= 1,
    staleness: classifyStaleness({ hasCurrentBar: false, baselineComplete: true, ...sig }),
  };
});

const tally = (list) => [...list.reduce((m, r) => m.set(r.staleness, (m.get(r.staleness) || 0) + 1), new Map())]
  .sort((a, b) => b[1] - a[1]);

console.log(`\n  latest completed licensed session: ${latest}  (quorum-selected, not max(date))`);
console.log(`  securities with licensed history and no bar on it: ${classed.length}\n`);

// ── CONFIRMED: removal evidenced by a Form 25, or an acquisition with corroboration ──────────────
const confirmed = classed.filter((r) => r.delist_signal === true);
console.log(`  ── CONFIRMED FACTS: removal evidence specific to the security (${confirmed.length}) ──`);
for (const [kind, n] of [...confirmed.reduce((m, r) => m.set(r.delist_kind, (m.get(r.delist_kind) || 0) + 1), new Map())]) {
  console.log(`    ${String(n).padStart(4)}  ${kind}`);
}

// ── CONFIRMED: the symbol was replaced ──────────────────────────────────────────────────────────
const changed = classed.filter((r) => r.staleness === 'symbol_changed');
console.log(`\n  ── CONFIRMED FACTS: the symbol was replaced (${changed.length}) ──`);
console.log('  The same CIK filing under a different ticker after the last bar is not a vendor gap and');
console.log('  not an ingestion failure: the symbol is over, and the company trades on under another.');
for (const r of changed.sort((a, b) => Number(b.avg30 || 0) - Number(a.avg30 || 0)).slice(0, 20)) {
  console.log(`      ${String(r.ticker).padEnd(7)} gap ${String(r.gap_sessions).padStart(3)}  now files as ${r.successors || '?'}`);
}

// ── REPORTED, NOT CONFIRMED: an unresolved listing deficiency ───────────────────────────────────
const deficiency = classed.filter((r) => r.listing_deficiency === true && r.delist_signal !== true);
console.log(`\n  ── REPORTED, NOT CONFIRMED: item 3.01 with no corroboration (${deficiency.length}) ──`);
console.log('  ⚠️ THESE WOULD HAVE BEEN CALLED DELISTED BY THE PREVIOUS RULE. A continued-listing');
console.log('  deficiency is a notice, not an outcome: it can be cured, and a transfer between exchanges');
console.log('  files the same item. Each is now classified by its gap and its filing activity instead.');
for (const r of deficiency.sort((a, b) => Number(b.avg30 || 0) - Number(a.avg30 || 0)).slice(0, 20)) {
  console.log(`      ${String(r.ticker).padEnd(7)} 3.01 ${r.item301_at}  gap ${String(r.gap_sessions).padStart(3)}`
    + `  now reads as ${r.staleness}`);
}

// ── INFERRED: the residual ──────────────────────────────────────────────────────────────────────
console.log('\n  ── INFERRED CAUSES: the residual after the facts run out ──');
for (const [k, n] of tally(classed)) {
  const liq = classed.filter((r) => r.staleness === k && r.liquid).length;
  const elig = classed.filter((r) => r.staleness === k && r.eligible).length;
  console.log(`    ${String(n).padStart(4)}  ${k.padEnd(20)} ${String(liq).padStart(4)} liquid  ${String(elig).padStart(3)} eligible`);
}

const attention = classed.filter((r) => r.eligible && r.staleness !== 'delisted' && r.staleness !== 'symbol_changed');
console.log(`\n  ── ELIGIBLE FOR MARKET DISCOVERY AND NOT EXPLAINED (${attention.length}) ──`);
if (attention.length) {
  console.log(`  ${'sym'.padEnd(7)} ${'gap'.padStart(4)} ${'avg vol'.padStart(12)} ${'last bar'.padEnd(11)} ${'class'.padEnd(18)} evidence`);
  for (const r of attention.sort((a, b) => Number(b.avg30 || 0) - Number(a.avg30 || 0))) {
    const ev = [r.form25_at && `25@${r.form25_at}`, r.item301_at && `3.01@${r.item301_at}`,
      r.item201_at && `2.01@${r.item201_at}`, r.last_form4 && `F4@${r.last_form4}`,
      r.last_8k && `8K@${r.last_8k}`].filter(Boolean).join(' ')
      || (r.no_8k_history ? 'none — no 8-K history at all (FPI: 6-K/20-F, not ingested)' : 'none');
    console.log(`  ${String(r.ticker).padEnd(7)} ${String(r.gap_sessions).padStart(4)}`
      + ` ${Math.round(Number(r.avg30 || 0)).toLocaleString().padStart(12)}`
      + ` ${String(r.last_bar).padEnd(11)} ${r.staleness.padEnd(18)} ${ev}`);
  }
}

// ⚠️ THE NAMED SECURITIES, INDIVIDUALLY, because "nine are delisted" is a claim about specific
// securities and must be answerable security by security rather than as a count.
const WATCH = (process.env.STALE_WATCH || 'AES,TECH,OGN,PSNL,VAL,HZO,DSGR,IPXG,OMH,FULC,TGL').split(',');
console.log('\n  ── NAMED SECURITIES, ONE VERDICT EACH ──');
for (const t of WATCH) {
  const r = classed.find((x) => x.ticker === t);
  if (!r) { console.log(`  ${t.padEnd(7)} has a bar on ${latest} — not stale`); continue; }
  const fact = r.delist_kind === 'form_25' ? `CONFIRMED: Form 25 filed ${r.form25_at}`
    : r.delist_kind === 'acquisition' ? `CONFIRMED: item 2.01 ${r.item201_at}, corroborated`
    : r.staleness === 'symbol_changed' ? `CONFIRMED: symbol replaced, now files as ${r.successors}`
    : r.no_8k_history ? 'BLIND: no 8-K history at all — a foreign private issuer files 6-K/20-F,'
      + ' which we do not ingest, so neither the removal tests nor the symbol-change test can see it'
    : r.listing_deficiency ? `REPORTED: item 3.01 ${r.item301_at}, deficiency not corroborated`
    : 'inferred: no dated removal evidence';
  console.log(`  ${t.padEnd(7)} ${r.staleness.padEnd(18)} gap ${String(r.gap_sessions).padStart(3)}  ${fact}`);
}
console.log();
