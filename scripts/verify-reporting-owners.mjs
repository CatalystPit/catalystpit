// THE REPORTING-OWNER SET IS PERSISTED, AND ITS ABSENCE CANNOT COST US A FILING.
//
//   TEST_DATABASE_URL=postgres://… node --import ./scripts/lib/disposable-db-hook.mjs \
//     scripts/verify-reporting-owners.mjs
//
// ⚠️ WHAT THIS IS FOR. insider_trades.owner_cik is NULL on a joint filing, deliberately — parseForm4
// stores a CIK only when a submission names exactly one reporting owner, because taking the first
// would staple owner A's identity to owner B's transactions undetectably. That null is honest, and it
// is also why the economic-duplicate rule can only answer "cannot tell" about Medline: every filer is
// an entity and every accession is a joint filing, so about $1.98bn of double-counting stays in the
// published figure, flagged rather than corrected.
//
// form4_reporting_owners holds the set the parser has always computed and nothing ever stored.
//
// ⚠️ AND THE SECOND ASSERTION MATTERS AS MUCH AS THE FIRST. This is bookkeeping: a filing whose owners
// we could not record is still a filing we hold. If the table is missing — on a deployment that ships
// the code before the migration, which is the ORDER THIS RELEASE USES — the trades must still land.
// Writing trades and then throwing over an enrichment would be strictly worse than not having it.
import { randomUUID } from 'node:crypto';
import { client as sql } from './lib/disposable-db-client.mjs';
import { writeReportingOwners } from '../src/lib/form4-write.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const query = async (text, params = []) => sql.unsafe(text, params);
const T = 'form4_reporting_owners';

// ── 1. THE ABSENT TABLE, FIRST — BEFORE IT IS CREATED ───────────────────────────────────────────
section('1. a missing table cannot cost us a filing');
await sql.unsafe(`drop table if exists ${T}`);
let threw = null;
let n = 0;
try {
  n = await writeReportingOwners(query, [{ accession: 'x-1', ownerCiks: ['111', '222'] }], { source: 'test' });
} catch (e) { threw = e; }
ok('⚠️ writing owners against a missing table does not throw', threw === null,
  threw ? String(threw.message).slice(0, 80) : 'returned cleanly');
ok('…and reports nothing written rather than claiming success', n === 0, `${n} rows`);

// ── 2. NOW WITH THE TABLE ───────────────────────────────────────────────────────────────────────
section('2. the owner set is stored as a set');
await sql.unsafe(`create table ${T} (
  accession text not null, owner_cik text not null, owner_name text, source text,
  recorded_at timestamptz not null default now(), primary key (accession, owner_cik))`);

const acc = `0001193125-26-${randomUUID().slice(0, 6)}`;
ok('a joint filing writes one row per reporting owner',
  await writeReportingOwners(query, [{ accession: acc, ownerCiks: ['111', '222', '333'] }], { source: 'test' }) === 3);

// ⚠️ IDEMPOTENT, BECAUSE THE RECONCILER RE-READS A DAY. A second pass over the same filing must not
// double the evidence or fail on the primary key.
const again = await writeReportingOwners(query, [{ accession: acc, ownerCiks: ['111', '222', '333'] }], { source: 'test' });
const [{ count }] = await sql.unsafe(`select count(*)::int count from ${T} where accession = $1`, [acc]);
ok('⚠️ a second pass over the same filing adds nothing', Number(count) === 3, `${count} rows after re-run (${again} touched)`);

// Duplicates inside one filing are one owner, not two.
const acc2 = `${acc}-b`;
ok('a repeated CIK in one filing is one owner',
  await writeReportingOwners(query, [{ accession: acc2, ownerCiks: ['444', '444', ' 444 '] }], { source: 'test' }) === 1);

// Blank and null CIKs are not owners.
const acc3 = `${acc}-c`;
await writeReportingOwners(query, [{ accession: acc3, ownerCiks: ['', null, '  ', '555'] }], { source: 'test' });
const got = await sql.unsafe(`select owner_cik from ${T} where accession = $1`, [acc3]);
ok('⚠️ blanks and nulls are not reporting persons', got.length === 1 && got[0].owner_cik === '555',
  JSON.stringify(got.map((r) => r.owner_cik)));

// A filing with no owners at all is skipped, not written as a row with no owner.
const before = (await sql.unsafe(`select count(*)::int c from ${T}`))[0].c;
await writeReportingOwners(query, [{ accession: `${acc}-d`, ownerCiks: [] }], { source: 'test' });
const after = (await sql.unsafe(`select count(*)::int c from ${T}`))[0].c;
ok('a filing naming no owners writes nothing', Number(before) === Number(after));

// ── 3. THE EVIDENCE THE RULE WILL ASK FOR ───────────────────────────────────────────────────────
section('3. the question the duplicate rule asks');
// ⚠️ THIS IS THE POINT OF THE WHOLE TABLE: do two accessions share a reporting person? Two joint
// filings of one block do; twelve directors who each bought the same number of shares do not.
await writeReportingOwners(query, [
  { accession: 'blockA', ownerCiks: ['P1', 'P2', 'P3'] },   // the paired filings of one block
  { accession: 'blockB', ownerCiks: ['P3', 'P4', 'P5'] },   // share P3
  { accession: 'dirA', ownerCiks: ['D1'] },                 // and twelve directors share nobody
  { accession: 'dirB', ownerCiks: ['D2'] },
], { source: 'test' });
const shares = async (a, b) => Number((await sql.unsafe(
  `select count(*)::int c from ${T} x join ${T} y on y.owner_cik = x.owner_cik
    where x.accession = $1 and y.accession = $2`, [a, b]))[0].c);
ok('⚠️ two joint filings of one block share a reporting person', await shares('blockA', 'blockB') === 1);
ok('⚠️ two directors share none', await shares('dirA', 'dirB') === 0);
ok('…and a filing trivially shares with itself, which is not evidence of anything',
  await shares('blockA', 'blockA') === 3);

await sql.unsafe(`drop table if exists ${T}`);
await sql.end?.();

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  the owner set is recorded, idempotent, and its absence costs no filing\n');
process.exit(failures ? 1 : 0);
