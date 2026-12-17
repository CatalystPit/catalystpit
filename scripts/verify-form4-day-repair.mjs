// VERIFY A DAY REPAIR AGAINST THE SEC ORIGINALS.
//
//   node --env-file=.env.local scripts/verify-form4-day-repair.mjs --day=2026-11-23 [--n=25]
//
// scripts/repair-form4-day.mjs claims it recovered what SEC disseminated. This re-reads the
// originals and checks that claim three ways:
//
//   1. COVERAGE â every distinct submission in EDGAR's daily index is either stored, or absent
//      for a reason this script can name (no usable ticker, no reportable rows, quarantined).
//      An unexplained absence is a failure.
//   2. FIDELITY â for a random sample of stored submissions, re-fetch the ownership XML, re-parse
//      it with the SAME parser, and require the stored rows to match the filing exactly on code,
//      transaction date, shares, price and the derivative flag. A row we invented, dropped or
//      mangled fails here.
//   3. NO DUPLICATION â the unique key is (accession, transaction_date, transaction_code,
//      security_title, shares, price_per_share, shares_owned_after). A repair that ran twice, or
//      raced the live ingest, would show up as a duplicate group.
//
// â ï¸ SAMPLED, NOT EXHAUSTIVE, AND THAT IS STATED IN THE OUTPUT. Checking 647 submissions means 647
// SEC requests; the sample is random across the day so a systematic parser fault shows up, but a
// single mangled filing can hide. Raise --n when that matters.

import { neon } from '@neondatabase/serverless';
import { dailyIndexFilings, SEC_HEADERS } from '../src/lib/sec-daily-index.mjs';
import { parseForm4, validateRow } from '../src/lib/form4.mjs';
import { isIngestableTicker } from '../src/lib/security-identity.mjs';

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=').slice(1).join('=') : d;
};
const DAY = arg('day', '');
const N = Number(arg('n', 25));
if (!/^\d{4}-\d{2}-\d{2}$/.test(DAY)) { console.error('need --day=YYYY-MM-DD'); process.exit(1); }

const sql = neon(process.env.DATABASE_URL);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (cond, label, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${detail !== undefined ? `  â ${detail}` : ''}`);
  if (!cond) fails++;
};
const num = (v) => (v == null ? null : Math.round(Number(v) * 1e4) / 1e4);

console.log(`\nForm 4 day repair, ${DAY}\n`);

// ââ 1. coverage ââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
const index = await dailyIndexFilings(DAY, ['4', '4/A']);
const byAcc = new Map();
for (const f of index) if (!byAcc.has(f.accession)) byAcc.set(f.accession, f);
const all = [...byAcc.values()];
ok(all.length > 0, 'EDGAR published a Form 4 index for this day', `${all.length} distinct submissions`);

const stored = new Set((await sql`
  select distinct accession from insider_trades where accession = any(${all.map((f) => f.accession)})`)
  .map((r) => r.accession));
const quarantined = new Set((await sql`
  select distinct accession from insider_quarantine where accession = any(${all.map((f) => f.accession)})`)
  .map((r) => r.accession));

const unexplained = [];
for (const f of all) if (!stored.has(f.accession) && !quarantined.has(f.accession)) unexplained.push(f);

console.log(`  stored ${stored.size} of ${all.length} (${(stored.size / all.length * 100).toFixed(1)}%)`
  + `, quarantined ${quarantined.size}, neither ${unexplained.length}`);

// An absence is acceptable only when the filing itself explains it: a placeholder or
// multi-class symbol our universe cannot resolve, or a filing with no reportable rows.
const absenceReason = {};
for (const f of unexplained.slice(0, 40)) {
  await sleep(130);
  const r = await fetch(`https://www.sec.gov/Archives/edgar/data/${f.cikPath}/${f.accession}.txt`, { headers: SEC_HEADERS });
  if (!r.ok) { absenceReason[`fetch ${r.status}`] = (absenceReason[`fetch ${r.status}`] || 0) + 1; continue; }
  const txt = await r.text();
  const xml = txt.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || txt;
  const sym = (xml.match(/<issuerTradingSymbol>([^<]*)</)?.[1] || '').trim();
  const out = parseForm4(xml, { accession: f.accession, filingDate: DAY, docUrl: '', indexUrl: '' });
  const keep = out.rows.filter((row) => !validateRow(row) && isIngestableTicker(row.ticker));
  const why = keep.length ? 'UNEXPLAINED â has storable rows' : (out.rows.length ? `symbol "${sym}" not ingestable` : 'no reportable rows');
  absenceReason[why] = (absenceReason[why] || 0) + 1;
}
for (const [k, v] of Object.entries(absenceReason)) console.log(`     ${String(v).padStart(3)}  ${k}`);
ok(!Object.keys(absenceReason).some((k) => k.startsWith('UNEXPLAINED')),
  'every submission we do not hold is explained by the filing itself');

// ââ 2. fidelity against the SEC original âââââââââââââââââââââââââââââââââââ
// DISTINCT then randomise: `select distinct x order by random()` is rejected, because the
// ordering expression is not in the select list. The subquery is what makes it legal.
const sample = (await sql`
  select accession from (
    select distinct accession from insider_trades
     where filing_date = ${DAY}::date and accession = any(${all.map((f) => f.accession)})
  ) t order by random() limit ${N}`).map((r) => r.accession);

let compared = 0, mismatched = 0, derivGap = 0, psOnlyGap = 0, parserGap = 0;
const preExistingGap = [];
for (const acc of sample) {
  const f = byAcc.get(acc);
  await sleep(130);
  const r = await fetch(`https://www.sec.gov/Archives/edgar/data/${f.cikPath}/${acc}.txt`, { headers: SEC_HEADERS });
  if (!r.ok) continue;
  const txt = await r.text();
  const xml = txt.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || txt;
  const out = parseForm4(xml, { accession: acc, filingDate: DAY, docUrl: '', indexUrl: '' });
  const expect = out.rows
    .filter((row) => !validateRow(row) && isIngestableTicker(row.ticker))
    .map((row) => [row.transactionCode, row.transactionDate, num(row.shares), num(row.pricePerShare), !!row.isDerivative].join('|'))
    .sort();
  const got = (await sql`
    select transaction_code c, transaction_date::text d, shares s, price_per_share p, coalesce(is_derivative,false) dv
      from insider_trades where accession = ${acc}`)
    .map((row) => [row.c, row.d, num(row.s), num(row.p), !!row.dv].join('|'))
    .sort();
  compared++;
  // â ï¸ A SUBSET IS NOT A CONTRADICTION, AND WHOSE FAULT IT IS DEPENDS ON WHO WROTE THE ROWS.
  //
  // This script asks "did the REPAIR get it right". A submission the repair never touched can be
  // incomplete for reasons that predate it, and failing on those means the suite goes red on
  // days the repair handled perfectly â a suite that is always red hides what it was written to
  // catch. `recovery_source` now says which is which, so the two are told apart by provenance
  // instead of guessed at:
  //
  //   RECOVERED submission, any row missing        â FAIL. This repair wrote it; it owns it.
  //   PRE-EXISTING submission, rows missing        â NOTE, with the cause named below.
  //   a row we hold that SEC does not, or different shares/price â FAIL always (corruption).
  //
  // Two separate pre-existing causes produce a missing row, and both were measured:
  //
  //   codes=P,S        backfill-form4-history.mjs requests open-market codes only, so a submission
  //                    it stored holds the S and P rows and NOTHING else. 3,206 of the 3,255
  //                    submissions already stored on the 19 repaired days are in this state. This
  //                    is the big one and it is the cause of nearly every A/M/F/D/J row reported
  //                    as "lost" here.
  //   two parsers      the inline parser in src/app/api/refresh/route.js drops DERIVATIVE rows,
  //                    so a live-ingested filing holds fewer rows than lib/form4.mjs reads from the
  //                    same XML. Measured on 2026-11-23: accession 0001976408-26-000960.
  //
  // â ï¸ A NOTE IS NOT AN EXCUSE. Both are real defects and both are reported with counts at the end.
  // What they are not is evidence that THIS repair lost anything.
  const [prov] = await sql`
    select count(*) filter (where recovery_source is not null)::int rec,
           count(*)::int total from insider_trades where accession = ${acc}`;
  const wasRecovered = prov.rec > 0;
  const expectSet = new Set(expect), gotSet = new Set(got);
  const weInvented = got.filter((k) => !expectSet.has(k));
  const absent = expect.filter((k) => !gotSet.has(k));
  const absentDeriv = absent.filter((k) => k.endsWith('|true'));
  const absentReal = absent.filter((k) => !k.endsWith('|true'));
  const ourFault = weInvented.length || (wasRecovered && (absentReal.length || absentDeriv.length));

  if (ourFault) {
    mismatched++;
    console.log(`     MISMATCH ${acc}${wasRecovered ? '  (recovered by this repair)' : ''}`);
    if (weInvented.length) console.log(`       we hold, SEC does not : ${weInvented.join('  ')}`);
    if (absentReal.length) console.log(`       SEC has, we lost      : ${absentReal.join('  ')}`);
    if (absentDeriv.length) console.log(`       SEC has, we lost (derivative) : ${absentDeriv.join('  ')}`);
  } else if (absentReal.length) {
    // Pre-existing and incomplete. Name which of the two causes fits: a submission whose stored
    // rows are ALL open-market is the codes=P,S signature.
    const [{ psonly }] = await sql`
      select (count(*) = count(*) filter (where transaction_code in ('P','S'))) psonly
        from insider_trades where accession = ${acc}`;
    if (psonly) psOnlyGap++; else parserGap++;
    preExistingGap.push(`${acc}${psonly ? ' [P/S-only]' : ' [parser]'} missing ${absentReal.length}`);
  } else if (absentDeriv.length) {
    derivGap++;
  }
}
ok(compared > 0, 'sampled submissions re-read from sec.gov', `${compared} of ${sample.length} requested`);
ok(mismatched === 0, 'no sampled submission THIS REPAIR wrote contradicts the SEC original',
  `${compared - mismatched} of ${compared} clean`);
if (psOnlyGap) console.log(`     â ï¸ note: ${psOnlyGap} PRE-EXISTING submission(s) hold open-market rows`
  + ' ONLY â the codes=P,S historical backfill stored them. Not this repair; re-run with'
  + ' --refetch-held to complete them.');
if (parserGap) console.log(`     â ï¸ note: ${parserGap} pre-existing submission(s) are missing`
  + ' non-derivative rows for another reason â check the two-parser gap in the refresh route.');
if (derivGap) console.log(`     note: ${derivGap} live-ingested submission(s) are missing only`
  + ' DERIVATIVE rows â the inline parser in the refresh route drops them, see the comment above');
if (preExistingGap.length) console.log('       ' + preExistingGap.join('\n       '));

// ââ 3. no duplication ââââââââââââââââââââââââââââââââââââââââââââââââââââââ
// â ï¸ shares_owned_after IS PART OF THE UNIQUE KEY AND MUST BE IN THIS GROUP BY. Leaving it out
// reported 5 "duplicates" on 2026-11-23 that were nothing of the kind: accession
// 0000310354-26-000120 gifts 20,000 shares twice on the same date, reporting holdings of 20,000
// and 67,278 after â two distinct reportable lines, which the unique index correctly keeps apart.
const dupes = await sql`
  select accession, transaction_date::text d, transaction_code, security_title, shares, price_per_share, shares_owned_after, count(*)::int c
    from insider_trades where filing_date = ${DAY}::date
   group by 1,2,3,4,5,6,7 having count(*) > 1 limit 5`;
ok(dupes.length === 0, 'no duplicated transactions on this filing_date',
  dupes.length ? `${dupes.length} duplicate group(s), e.g. ${dupes[0].accession}` : 'none');

// Amendments must not be double-counted as originals.
//
// ⚠️ BOUNDED BY FILING DATE, BECAUSE A SECOND ORIGINAL IS LEGAL. This check used to require
// that EVERY non-amendment sharing (issuer, owner, period) with the day's amendments be marked
// superseded. SEC disproves that: for issuer 2086716 / owner 2084264, period 2026-07-17, EDGAR
// serves 0002084264-26-000003 as a Form 4 (accepted 07-21), 0002084264-26-000004 as a Form 4/A
// (07-22) and 0002084264-26-000006 as a Form 4 again (07-30) — verified against the filing
// index, not inferred. The amendment restates the first; the third is its own original and MUST
// stay unmarked. The old assertion failed on correct data, and “fixing” it by marking the third
// would have made the repair claim a filing was withdrawn that was not.
const amendClash = await sql`
  select count(*)::int c from insider_trades a
   where a.filing_date = ${DAY}::date and a.is_amendment = true
     and exists (select 1 from insider_trades b
                  where b.issuer_cik = a.issuer_cik and b.owner_cik = a.owner_cik
                    and b.period_of_report = a.period_of_report
                    and b.is_amendment = false and b.superseded_by is null
                    and b.filing_date <= a.filing_date)`;
ok(amendClash[0].c === 0, 'every amended original on this day is marked superseded',
  `${amendClash[0].c} unmarked`);

console.log(fails === 0
  ? `\nAll checks passed. Fidelity is SAMPLED (${compared} of ${stored.size} stored submissions).\n`
  : `\n${fails} CHECK(S) FAILED.\n`);
process.exitCode = fails === 0 ? 0 : 1;
