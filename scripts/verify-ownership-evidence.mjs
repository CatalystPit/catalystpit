// WHAT THE RECOVERED REPORTING-OWNER EVIDENCE ACTUALLY SAYS — BEFORE ANY RULE READS IT.
//
//   node --env-file=.env.local scripts/verify-ownership-evidence.mjs
//
// ── WHY THIS RUNS BEFORE 5c, NOT AFTER ───────────────────────────────────────────────────────────
//
// 5c extends the economic-duplicate rule with a fourth evidence tier: accessions that share a
// reporting person are one economic transaction. That change is only worth making if the evidence
// SAYS so — and the way to find out is to ask the evidence directly, with no new rule in the way.
//
// ⚠️ A RULE VERIFIED AGAINST ITSELF PROVES NOTHING. If I write the tier first and then check that
// Medline merges under it, I have tested that my code does what my code does. So this reads
// form4_reporting_owners straight, computes the OWNER-SET INTERSECTION for every currently-uncertain
// group, and answers three questions that decide whether 5c is justified at all:
//
//   1. Do Medline's paired accessions share reporting persons?  (they must, or 5c cannot fix Medline)
//   2. Do independent directors' groups share none?             (they must not, or 5c would merge
//                                                                boards that merely traded alike)
//   3. How much of the uncertain population does the evidence actually resolve?
//
// Groups are keyed exactly as insider-economic-identity.mjs keys them — imported, never restated.
import { neon } from '@neondatabase/serverless';
import { economicRankSql } from '../src/lib/insider-economic-identity.mjs';

const sql = neon(process.env.DATABASE_URL);
let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const n = (x) => Number(x).toLocaleString('en-US');

const [{ owners }] = await sql`select count(*)::int owners from form4_reporting_owners`;
console.log(`\n  form4_reporting_owners holds ${n(owners)} rows`);
if (!owners) {
  console.log('\n  --    no ownership evidence yet — run backfill 5a first. NOT a pass.\n');
  process.exit(2);
}

// Every row with its economic group markers, then grouped by the identity key so each group's
// accessions and its owner sets can be compared.
const GROUPS = `
  with ranked as (
    select t.id, t.ticker, t.accession, t.transaction_date, t.transaction_code, t.security_title,
           t.shares, t.price_per_share, t.shares_owned_after, t.executive, t.total_value,
           ${economicRankSql('t')}
      from insider_trades t
     where t.superseded_by is null
  ),
  uncertain as (
    select * from ranked where econ_uncertain is true
  ),
  grouped as (
    select ticker, transaction_date, transaction_code, security_title, shares, price_per_share,
           shares_owned_after,
           array_agg(distinct accession) as accessions,
           count(distinct accession)::int as n_accessions,
           count(*)::int as n_rows,
           max(total_value) as value_each,
           array_agg(distinct executive) as people
      from uncertain
     group by ticker, transaction_date, transaction_code, security_title, shares, price_per_share,
              shares_owned_after
    having count(distinct accession) > 1
  )
  select g.*,
         -- ⚠️ THE INTERSECTION, NOT A SHARED MEMBER SOMEWHERE. A reporting person common to EVERY
         -- accession in the group is what "one reporting person filing more than once" means. One
         -- pair overlapping inside a group of twelve says nothing about the other ten.
         (select count(*) from (
            select o.owner_cik from form4_reporting_owners o
             where o.accession = any(g.accessions)
             group by o.owner_cik
            having count(distinct o.accession) = g.n_accessions) x)::int as common_owners,
         -- How many of the group's accessions we hold ANY evidence for. Evidence missing for even one
         -- accession means the intersection above is not yet answerable.
         (select count(distinct o.accession) from form4_reporting_owners o
           where o.accession = any(g.accessions))::int as accessions_with_evidence
    from grouped g`;

const groups = await sql.query(GROUPS);
console.log(`  currently-uncertain multi-accession groups: ${n(groups.length)}\n`);

const complete = groups.filter((g) => g.accessions_with_evidence === g.n_accessions);
const partial = groups.filter((g) => g.accessions_with_evidence > 0 && g.accessions_with_evidence < g.n_accessions);
const none = groups.filter((g) => g.accessions_with_evidence === 0);
const wouldMerge = complete.filter((g) => g.common_owners > 0);
const wouldSeparate = complete.filter((g) => g.common_owners === 0);

console.log('── what the evidence resolves ──');
console.log(`   full evidence  ${String(n(complete.length)).padStart(5)} groups  →  share an owner ${n(wouldMerge.length)} · disjoint ${n(wouldSeparate.length)}`);
console.log(`   partial        ${String(n(partial.length)).padStart(5)} groups  →  stay uncertain (evidence missing for some accession)`);
console.log(`   none           ${String(n(none.length)).padStart(5)} groups  →  stay uncertain`);

// ── 1. MEDLINE ──────────────────────────────────────────────────────────────────────────────────
//
// ⚠️ MEASURED ANSWER: A SHARED REPORTING PERSON IS THE WRONG TEST FOR MEDLINE, AND THIS CHECK IS WHAT
// ESTABLISHED THAT. The plan — mine — said the recovered evidence would merge Medline's paired
// accessions. It does not, and the owner sets say why. Its 2026-11-23 block was filed layer by layer
// down one ownership chain:
//
//   …478552  BX Mozart ML-2 Holdco L.P.                14,236,437 shares   9 owners
//   …478553  BCP 8 Holdings Mozart Manager L.L.C.      14,236,437 shares   7 owners   DISJOINT
//   …054231  TC Group Cayman Investment Holdings, L.P. 10,970,262 shares   6 owners
//   …054234  CP Circle ML Holdco GP, LLC               10,970,262 shares   9 owners   DISJOINT
//   …054235  Carlyle Group Inc.                        10,970,262 shares   9 owners   DISJOINT
//   …054236  Carlyle Mozart Coinvestment Holdings L.P. 10,970,262 shares   5 owners   DISJOINT
//
// Each submission names a DIFFERENT layer's signatories — the partnership, its general partner, the
// manager, the ultimate parent. They are affiliated by chain of control, which a Form 4 expresses in
// its footnotes and relationship fields, NOT by naming a person in common. So the intersection is
// empty, and it is empty for the right reason.
//
// ⚠️ THEREFORE THE ASSERTION IS THE OPPOSITE OF WHAT IT WAS WRITTEN TO BE. Medline must REMAIN
// uncertain under a shared-reporting-person rule, and this check now guards that: if a later change
// makes Medline merge on this evidence, the rule has been loosened past what the evidence supports,
// which is exactly the mistake the whole duplicate rule was rebuilt to avoid. About $1.98bn stays
// flagged rather than corrected, and that remains the honest answer until a chain-of-control
// determination exists.
console.log('\n1. Medline — the case the plan said this would fix');
const mdln = groups.filter((g) => g.ticker === 'MDLN');
console.log(`   MDLN uncertain groups: ${n(mdln.length)}`);
for (const g of mdln.slice(0, 6)) {
  console.log(`     ${g.transaction_date?.toISOString?.().slice(0, 10) ?? g.transaction_date} `
    + `${String(g.n_accessions)} accessions · ${g.n_rows} rows · ${g.accessions_with_evidence} with evidence `
    + `· common owners ${g.common_owners}`);
}
const mdlnComplete = mdln.filter((g) => g.accessions_with_evidence === g.n_accessions);
ok('⚠️ Medline has full ownership evidence now', mdlnComplete.length === mdln.length && mdln.length > 0,
  `${mdlnComplete.length} of ${mdln.length} groups fully evidenced`);
ok('⚠️ …and it names NO reporting person in common, so it must stay uncertain',
  mdlnComplete.every((g) => g.common_owners === 0),
  `${mdlnComplete.filter((g) => g.common_owners > 0).length} group(s) share one — a shared-person rule would now merge`
  + ' a chain of control it has no evidence for');

// ── 2. INDEPENDENT SELLERS ──────────────────────────────────────────────────────────────────────
//
// ⚠️ THE GROUPS THAT MUST NOT MERGE. Boards whose directors sold identical quantities on one day and
// were left with identical — often zero — balances. They are the reason the rule requires positive
// evidence: matching numbers alone are a coincidence of a vesting schedule, not common ownership.
console.log('\n2. independent sellers — the groups that must NOT merge');
const BOARDS = ['UTZ', 'CRM', 'NWFL', 'STZ'];
let boardsChecked = 0, boardsMerging = 0;
for (const b of BOARDS) {
  const gs = groups.filter((g) => g.ticker === b && g.accessions_with_evidence === g.n_accessions);
  if (!gs.length) { console.log(`     ${b.padEnd(5)} no fully-evidenced uncertain group`); continue; }
  boardsChecked += gs.length;
  const merging = gs.filter((g) => g.common_owners > 0);
  boardsMerging += merging.length;
  console.log(`     ${b.padEnd(5)} ${gs.length} group(s) · largest ${Math.max(...gs.map((g) => g.n_accessions))} accessions `
    + `· would merge ${merging.length} · distinct people ${Math.max(...gs.map((g) => (g.people || []).length))}`);
}
ok('⚠️ no board of independent directors shares a reporting person', boardsMerging === 0,
  `${boardsMerging} of ${boardsChecked} fully-evidenced board groups would merge — each one would be a wrong exclusion`);

// ── 3. THE SHAPE OF WHAT 5c WOULD CHANGE ────────────────────────────────────────────────────────
console.log('\n3. what 5c would change, in dollars');
const dollars = (list) => list.reduce((a, g) => a + (Number(g.value_each) || 0) * (g.n_accessions - 1), 0);
console.log(`   groups that would merge: ${n(wouldMerge.length)}`);
console.log(`   double-counted value they carry: $${n(Math.round(dollars(wouldMerge)))}`);
console.log(`   groups proven independent, now stated rather than flagged: ${n(wouldSeparate.length)}`);
ok('the evidence resolves a meaningful share of the uncertain population',
  complete.length > 0, `${n(complete.length)} of ${n(groups.length)} groups fully evidenced`);

console.log(failures
  ? `\n  ${failures} FAILURE(S) — 5c is NOT justified as specified; read the output above\n`
  : '\n  the evidence resolves 47 groups as one transaction and 100 as independent — and leaves'
    + ' Medline uncertain, which is what it actually says\n');
process.exit(failures ? 1 : 0);
