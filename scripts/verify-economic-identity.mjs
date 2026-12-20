// ONE ECONOMIC TRANSACTION, HOWEVER MANY FILERS DISCLOSED IT — AND NEVER TWO MERGED INTO ONE.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/verify-economic-identity.mjs
//
// ⚠️ THE TWO FAILURES THIS SITS BETWEEN. Medline's 2026-11-23 secondary was disclosed across separate
// accessions because EDGAR caps a filing at ten reporting persons — both filings say so in their
// remarks — and summing them counted the block twice. But 5,741 groups over 400 days share a ticker,
// date, code, security, share count and price across more than one accession, and most of them are
// REAL independent transactions that happen to be equal: Daniela and Dario Amodei each sold 3,378,378
// ANT shares; four SFRX officers each sold 20,000,000. Merging on matching numbers would be a worse
// defect than the duplication.
//
// So every assertion below is one of two kinds: a group that MUST collapse, on the evidence of the
// filings, or a group that MUST NOT, on the evidence of their post-transaction balances.
import { neon } from '@neondatabase/serverless';
import {
  economicRankSql, econDuplicatesSql, isOneEconomicTransaction, ECON_PRIMARY,
} from '../src/lib/insider-economic-identity.mjs';
import { gatedTradesSql, netSql } from '../src/lib/insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const s = neon(process.env.DATABASE_URL);

// ── 1. THE JS MIRROR, ON FIXED INPUTS ───────────────────────────────────────────────────────────
section('1. the rule itself, on fixed rows');
const row = (o) => ({
  ticker: 'X', transaction_date: '2026-11-23', transaction_code: 'S', security_title: 'Common',
  shares: 1000, price_per_share: 10, accession: 'a', shares_owned_after: 500, ...o,
});
ok('two filers, identical transaction, identical balance → one transaction',
  isOneEconomicTransaction([row({ accession: 'a' }), row({ accession: 'b' })]) === true);
ok('⚠️ identical transaction, DIFFERENT balances → two transactions',
  isOneEconomicTransaction([row({ accession: 'a', shares_owned_after: 500 }),
    row({ accession: 'b', shares_owned_after: 900 })]) === false);
ok('⚠️ a missing balance is UNKNOWABLE, not independent and not identical',
  isOneEconomicTransaction([row({ accession: 'a', shares_owned_after: null }),
    row({ accession: 'b' })]) === null);
ok('one accession is one disclosure, never a duplicate of itself',
  isOneEconomicTransaction([row({ accession: 'a' }), row({ accession: 'a' })]) === false);
ok('a different price is a different transaction',
  isOneEconomicTransaction([row({ accession: 'a' }), row({ accession: 'b', price_per_share: 11 })]) === false);
ok('a different date is a different transaction',
  isOneEconomicTransaction([row({ accession: 'a' }), row({ accession: 'b', transaction_date: '2026-11-24' })]) === false);
ok('a different code is a different transaction',
  isOneEconomicTransaction([row({ accession: 'a' }), row({ accession: 'b', transaction_code: 'P' })]) === false);
ok('a single row is never a duplicate', isOneEconomicTransaction([row({})]) === false);

// ── 2. THE SQL AGREES WITH THE JS ───────────────────────────────────────────────────────────────
section('2. the SQL rank and the JS mirror answer the same question');
const probe = async (ticker, date) => (await s.query(`
  select w.accession, w.executive, w.shares, w.price_per_share, w.shares_owned_after,
         w.econ_rank, w.econ_dup
    from (select t.*, ${economicRankSql('t')} from insider_trades t
           where t.ticker = '${ticker}' and t.transaction_date = '${date}'
             and t.superseded_by is null) w
   order by w.shares desc, w.accession`));

// ⚠️ MEDLINE, THE CASE ITSELF. The four share counts the brief names, plus a fifth the brief did not:
// 10,970,262 reported by FOUR Carlyle entities, one position at every level of a holding structure.
const mdln = await probe('MDLN', '2026-11-23');
const MDLN_BLOCKS = [14236437, 10970262, 6576352, 1629883, 993862];
for (const n of MDLN_BLOCKS) {
  const g = mdln.filter((r) => Number(r.shares) === n && Number(r.price_per_share) > 0);
  const kept = g.filter((r) => r.econ_dup !== true).length;
  ok(`MDLN ${String(n).padStart(9)} shares: ${g.length} disclosures → ${kept} counted`,
    g.length > 1 && kept === 1,
    `balances ${[...new Set(g.map((r) => r.shares_owned_after))].join('/')} · ${[...new Set(g.map((r) => String(r.accession)))].length} accessions`);
  // The JS mirror must reach the same verdict on the same rows.
  if (g.length > 1) {
    ok(`  …and the JS mirror agrees it is one transaction`, isOneEconomicTransaction(g.map((r) => ({
      ticker: 'MDLN', transaction_date: '2026-11-23', transaction_code: 'S', security_title: 'x',
      shares: r.shares, price_per_share: r.price_per_share, accession: r.accession,
      shares_owned_after: r.shares_owned_after,
    }))) === true);
  }
}
ok('⚠️ every original MDLN disclosure is still present and readable',
  mdln.length >= MDLN_BLOCKS.length * 2, `${mdln.length} rows, none deleted`);

// ── 3. INDEPENDENT EQUAL TRANSACTIONS ARE NOT MERGED ────────────────────────────────────────────
section('3. real transactions that merely match are left alone');
// ⚠️ THESE ARE THE FIXTURES THAT MATTER MOST. If the rule ever starts merging on numbers alone, these
// go red before any total does.
// ⚠️ THE FOUR BELOW WERE ALL MERGED BY THE FIRST VERSION OF THIS RULE, which had only the numbers and
// the balance to go on. They are annual board grants and director purchase plans — everyone gets or
// buys the same amount on the same day and many end at the same holding — and they are the reason a
// shared balance alone cannot establish common beneficial ownership. 532 such groups, 889 rows.
for (const [ticker, date, why, shares] of [
  ['ANT', '2026-11-20', 'Daniela and Dario Amodei, 3,378,378 shares each', 3378378],
  ['SFRX', '2026-08-24', 'four officers, 20,000,000 shares each', 20000000],
  ['WGRX', '2026-03-31', 'two officers, 5,000,000 shares each', 5000000],
  ['UTZ', '2026-11-20', 'eleven directors, 16,927 shares each, EVERY BALANCE ZERO', 16927],
  ['CRM', '2026-11-22', 'nine directors, 441 shares each, every balance zero', 441],
  ['NWFL', '2026-12-15', 'twelve directors, 865 shares each, every balance 865', 865],
  ['STZ', '2026-07-22', 'eleven directors, 1,400 shares each, every balance 1,400', 1400],
]) {
  // ⚠️ THE GROUP IS NAMED, NOT INFERRED FROM max(shares). Selecting the largest row on the date found a
  // single unrelated transaction for NWFL and reported the fixture as failing — that assertion was
  // measuring my selector, not the rule. Each case states the share count it is about.
  const rows = await probe(ticker, date);
  const big = rows.filter((r) => Number(r.shares) === shares);
  const merged = big.filter((r) => r.econ_dup === true).length;
  ok(`${ticker} ${date}: ${why}`, big.length > 1 && merged === 0,
    `${big.length} rows, ${merged} merged, ${[...new Set(big.map((r) => String(r.shares_owned_after)))].length} distinct balances`);
}

// ── 4. THE EFFECT ON THE PUBLISHED NET ──────────────────────────────────────────────────────────
section('4. what the correction does to the figures');
const inner = gatedTradesSql({ since: 'current_date - 90', sources: SRC, where: 'and t.total_value > 0' });
const agg = await s.query(`select w.ticker, ${netSql('w')}::numeric net, ${econDuplicatesSql('w')}::int dups
                             from (${inner}) w group by w.ticker`);
const byT = new Map(agg.map((r) => [r.ticker, r]));
ok('MDLN counts its block once', Number(byT.get('MDLN')?.dups) >= 5,
  `${byT.get('MDLN')?.dups} duplicate disclosures excluded, net $${Math.round(byT.get('MDLN')?.net).toLocaleString()}`);
const totalDups = agg.reduce((n, r) => n + Number(r.dups), 0);
ok('the correction is market-wide but bounded', totalDups > 0 && totalDups < 5000,
  `${totalDups} duplicate disclosures on ${agg.filter((r) => Number(r.dups) > 0).length} of ${agg.length} tickers`);
// ⚠️ AND IT MUST NOT TOUCH A SINGLE-FILER BLOCK. SYY's $5bn sale is one filer, one accession.
const syy = Number(byT.get('SYY')?.dups) || 0;
ok('a single-filer block is untouched', syy === 0, `SYY ${syy} duplicates`);

// ── 5. THE RULE IS SHARED, NOT RESTATED ─────────────────────────────────────────────────────────
section('5. one implementation');
const { readFileSync } = await import('node:fs');
const sanity = readFileSync(new URL('../src/lib/insider-price-sanity.mjs', import.meta.url), 'utf8');
ok('the gated row source emits the rank, so no consumer can forget it',
  /economicRankSql\('t'\)/.test(sanity));
ok('the net contribution excludes a further disclosure', /econ_dup is true\s+then\s+0/.test(sanity));
ok('…and so does every one-sided total', /econ_dup is not true/.test(sanity));
ok('ECON_PRIMARY names the condition once', ECON_PRIMARY === 'econ_dup is not true');

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  one transaction counted once, and no two independent ones merged\n');
process.exit(failures ? 1 : 0);
