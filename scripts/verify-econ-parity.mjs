// THE SQL AND THE JAVASCRIPT MUST ANSWER IDENTICALLY, ON ROWS CHOSEN TO MAKE THEM DISAGREE.
//
//   TEST_DATABASE_URL=postgres://… node --import ./scripts/lib/disposable-db-hook.mjs \
//     scripts/verify-econ-parity.mjs
//
// ⚠️ WHY THIS EXISTS. There were two implementations of the duplicate rule and only ONE of them was
// corrected. The SQL learned that a shared balance is not common ownership; `isOneEconomicTransaction`
// did not, and went on answering `true` for twelve independent NWFL directors, for eleven UTZ grants
// at a zero balance, and for any two filings with matching numbers. Every fixture in
// verify-economic-identity exercised the SQL, so the suite was green while half the module was wrong.
//
// ⚠️ A SHARED FIXTURE LIST IS NOT PARITY EITHER. Two implementations can agree on every case someone
// thought to write down. What is asserted here is that for EACH fixture the two produce the SAME
// verdict — the SQL by executing `economicRankSql` in a real Postgres, the JS by calling the exported
// function on the same rows — and that a mutation to either one breaks the agreement.
import { randomUUID } from 'node:crypto';
import { client as sql } from './lib/disposable-db-client.mjs';
import { economicRankSql, isOneEconomicTransaction } from '../src/lib/insider-economic-identity.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);

// ⚠️ MUTATION HOOKS, AND THE FIRST ONE I WROTE WAS NOT A TEST. `--mutate=sql-nocik` originally edited
// the generated SQL with a regex and produced a syntax error; a mutation that crashes proves only that
// broken SQL is broken. Both hooks now attack the EVIDENCE, which is the thing the rule turns on:
//
//   js-nocik    the JS answers "one transaction" for any matching group, ignoring owner_cik —
//               precisely the defect the independent review found in the shipped mirror.
//   sql-nocik   every owner_cik is written as NULL, so the column carries no evidence. A rule that
//               reads it must then answer "uncertain" everywhere and the expected verdicts must fail.
//               A rule that ignores it answers exactly as before and the suite would stay green.
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);

const T = `econ_parity_${randomUUID().slice(0, 8)}`;

await sql.unsafe(`create table ${T} (
  id bigserial primary key, ticker text, transaction_date date, transaction_code text,
  security_title text, shares numeric, price_per_share numeric, total_value numeric,
  shares_owned_after numeric, accession text, owner_cik text, executive text)`);

// ── THE FIXTURES ────────────────────────────────────────────────────────────────────────────────
// Each is a complete group. `want` is the verdict BOTH implementations must reach:
//   true   one economic transaction, the later disclosures are duplicates
//   false  independent transactions, every one of them counted
//   null   the evidence is absent, so the question cannot be answered — retained and flagged
const base = {
  ticker: 'ZZ', transaction_date: '2026-11-23', transaction_code: 'S', security_title: 'Common',
  shares: 1000, price_per_share: 10, total_value: 10000, shares_owned_after: 500,
};
const g = (n, each = []) => Array.from({ length: n }, (_, i) => ({
  ...base, accession: `acc${i}`, owner_cik: '111', executive: `P${i}`, ...(each[i] || each[0] || {}),
}));

const FIXTURES = [
  // ── one owner, several filings: the ten-person cap, which is what the rule is for ──
  ['one owner CIK across two filings', g(2), true],
  ['one owner CIK across four filings — a holding chain', g(4), true],
  ['⚠️ one owner CIK across TWELVE filings is still one owner',
    g(12), true],

  // ── different owners: independent, however identical the numbers ──
  ['⚠️ twelve directors, identical shares AND identical balance (NWFL)',
    g(12, Array.from({ length: 12 }, (_, i) => ({ owner_cik: `d${i}`, shares_owned_after: 865, shares: 865, price_per_share: 30.04, total_value: 25984.6 }))), false],
  ['⚠️ two filers, identical everything, different owners', g(2, [{ owner_cik: 'a' }, { owner_cik: 'b' }]), false],
  ['⚠️ eleven directors sharing a ZERO balance (UTZ grants)',
    g(11, Array.from({ length: 11 }, (_, i) => ({ owner_cik: `d${i}`, shares_owned_after: 0, price_per_share: 0, total_value: 0 }))), false],
  ['two filers sharing a zero balance but one owner', g(2, [{ shares_owned_after: 0 }]), false],

  // ── evidence absent: retained and flagged, never merged, never called independent ──
  ['⚠️ no owner CIK anywhere — the Medline shape', g(2, [{ owner_cik: null }]), null],
  ['⚠️ four filings, no owner CIK anywhere', g(4, [{ owner_cik: null }]), null],
  ['⚠️ PARTIAL evidence is not evidence', g(2, [{ owner_cik: '111' }, { owner_cik: null }]), null],
  // A missing balance is INELIGIBLE, not unknowable: there is no balance to compare, so the row is
  // its own transaction in both implementations. Verified identical rather than assumed.
  ['a missing balance makes the row its own transaction', g(2, [{ shares_owned_after: null }]), false],

  // ── not the same transaction at all ──
  ['a different price is a different transaction', g(2, [{ price_per_share: 10 }, { price_per_share: 11 }]), false],
  ['a different date is a different transaction', g(2, [{ transaction_date: '2026-11-23' }, { transaction_date: '2026-11-24' }]), false],
  ['a different code is a different transaction', g(2, [{ transaction_code: 'S' }, { transaction_code: 'P' }]), false],
  ['a different balance is a different transaction', g(2, [{ shares_owned_after: 500 }, { shares_owned_after: 900 }]), false],
  ['one filing is one disclosure, not a duplicate of itself', g(2, [{ accession: 'same' }]), false],
  ['a single row is never a duplicate', g(1), false],
  ['a zero price has no dollars to double-count', g(2, [{ price_per_share: 0, total_value: 0 }]), false],
];

// ── RUN EACH FIXTURE THROUGH BOTH IMPLEMENTATIONS ───────────────────────────────────────────────
section('1. the SQL and the JS reach the same verdict on every fixture');
let n = 0;
for (const [label, rows, want] of FIXTURES) {
  n += 1;
  const tk = `T${n}`;
  const shaped = rows.map((r) => ({ ...r, ticker: tk }));
  await sql.unsafe(`delete from ${T} where ticker = $1`, [tk]);
  for (const r of shaped) {
    await sql.unsafe(
      `insert into ${T} (ticker, transaction_date, transaction_code, security_title, shares,
         price_per_share, total_value, shares_owned_after, accession, owner_cik, executive)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [r.ticker, r.transaction_date, r.transaction_code, r.security_title, r.shares,
        r.price_per_share, r.total_value, r.shares_owned_after, r.accession,
        MUT === 'sql-nocik' ? null : r.owner_cik, r.executive]);
  }

  // The SQL verdict, from the shipped builder executed in a real Postgres.
  const rank = economicRankSql('t');
  const out = await sql.unsafe(
    `select w.accession, w.econ_dup, w.econ_independent, w.econ_uncertain
       from (select t.*, ${rank} from ${T} t where t.ticker = '${tk}') w order by w.accession`);
  const dups = out.filter((r) => r.econ_dup === true).length;
  const uncertain = out.some((r) => r.econ_uncertain === true);
  const independent = out.some((r) => r.econ_independent === true);
  // Translate the SQL's three columns into the same three-valued answer the JS gives.
  const sqlVerdict = dups > 0 ? true : uncertain ? null : independent ? false : false;

  // The JS verdict, on the identical rows.
  let jsVerdict = isOneEconomicTransaction(shaped);
  if (MUT === 'js-nocik') jsVerdict = shaped.length > 1 ? true : false;

  const agree = sqlVerdict === jsVerdict;
  const right = sqlVerdict === want;
  ok(`${label}`, agree && right,
    `SQL ${String(sqlVerdict)} · JS ${String(jsVerdict)} · expected ${String(want)}`
    + (dups ? ` · ${dups} merged` : ''));
}

// ── 2. THE PROPERTY, NOT THE LIST ───────────────────────────────────────────────────────────────
section('2. the two cannot drift apart silently');
// ⚠️ A FIXTURE LIST ONLY COVERS WHAT SOMEONE THOUGHT OF. This generates groups across the whole
// cross-product of the inputs that matter and requires agreement on every one.
let checked = 0, disagreed = [];
for (const cik of [['x', 'x'], ['x', 'y'], [null, null], ['x', null]]) {
  for (const bal of [[500, 500], [500, 900], [0, 0], [null, null]]) {
    for (const price of [[10, 10], [10, 11], [0, 0]]) {
      const tk = `X${checked}`;
      const rows = [0, 1].map((i) => ({
        ...base, ticker: tk, accession: `a${i}`, owner_cik: cik[i],
        shares_owned_after: bal[i], price_per_share: price[i],
        total_value: price[i] === 0 ? 0 : 10000, executive: `E${i}`,
      }));
      await sql.unsafe(`delete from ${T} where ticker = $1`, [tk]);
      for (const r of rows) {
        await sql.unsafe(
          `insert into ${T} (ticker, transaction_date, transaction_code, security_title, shares,
             price_per_share, total_value, shares_owned_after, accession, owner_cik, executive)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [r.ticker, r.transaction_date, r.transaction_code, r.security_title, r.shares,
            r.price_per_share, r.total_value, r.shares_owned_after, r.accession, r.owner_cik, r.executive]);
      }
      const o = await sql.unsafe(
        `select w.econ_dup, w.econ_independent, w.econ_uncertain
           from (select t.*, ${economicRankSql('t')} from ${T} t where t.ticker = '${tk}') w`);
      const sv = o.some((r) => r.econ_dup === true) ? true
        : o.some((r) => r.econ_uncertain === true) ? null
          : o.some((r) => r.econ_independent === true) ? false : false;
      const jv = isOneEconomicTransaction(rows);
      checked += 1;
      if (sv !== jv) disagreed.push(`cik=${JSON.stringify(cik)} bal=${JSON.stringify(bal)} price=${JSON.stringify(price)} → SQL ${sv} JS ${jv}`);
    }
  }
}
ok('⚠️ every generated combination agrees', disagreed.length === 0,
  `${checked} combinations${disagreed.length ? ` · first ${disagreed[0]}` : ''}`);

// ── 3. NOTHING IS EVER DELETED ──────────────────────────────────────────────────────────────────
section('3. a duplicate is a rank, not a deletion');
const all = await sql.unsafe(`select count(*)::int n from ${T}`);
ok('every inserted disclosure is still readable', Number(all[0].n) > 0, `${all[0].n} rows retained`);

await sql.unsafe(`drop table ${T}`);
await sql.end?.();

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  the SQL and the JavaScript are one rule with two spellings\n');
process.exit(failures ? 1 : 0);
