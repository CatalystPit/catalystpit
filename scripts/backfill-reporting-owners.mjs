// BACKFILL 5a — EVERY FORM 4'S REPORTING-OWNER SET, HISTORIC.
//
//   node --env-file=.env.local scripts/backfill-reporting-owners.mjs            # dry run (default)
//   node --env-file=.env.local scripts/backfill-reporting-owners.mjs --sample=12 # …and fetch N documents
//   node --env-file=.env.local scripts/backfill-reporting-owners.mjs --apply     # write
//
// ── WHAT THIS IS FOR ─────────────────────────────────────────────────────────────────────────────
//
// The economic-duplicate rule needs positive evidence of common beneficial ownership, and
// `insider_trades.owner_cik` is that evidence — but it is deliberately NULL on a joint filing, because
// form4.mjs stores a CIK only when a submission names exactly one reporting owner. Medline's
// 2026-11-23 secondary was filed across separate accessions (EDGAR caps a submission at ten reporting
// persons), every filer is an entity, and every accession is joint — so the rule can only answer
// "cannot tell", and about $1.98bn of double-counting stays in the published figure, flagged.
//
// ⚠️ IT IS TWO JOBS, AND ONLY ONE OF THEM TOUCHES THE NETWORK. The plan originally said "re-read
// retained SEC documents"; there is no archive, and a blanket re-read would be 162,670 fetches.
// Measured instead:
//
//     distinct accessions in insider_trades              162,670
//     already carrying an owner_cik on their rows        162,005   <- the set is already in our rows
//     carrying none at all — the joint filings               665   <- the only ones worth fetching
//
// A non-null owner_cik means the parser saw EXACTLY ONE reporting owner, so that CIK already IS the
// filing's complete owner set. Phase A inserts those from our own table with no SEC request at all.
// Phase B re-reads only the 665, which is precisely where the evidence is missing.
//
// ⚠️ NOTHING HERE IS WRITTEN OUTSIDE form4_reporting_owners. No column of insider_trades is read for
// anything but its accession and CIK, and none is modified.
//
// ── ROLLBACK ─────────────────────────────────────────────────────────────────────────────────────
//
//   delete from form4_reporting_owners where source = 'backfill-from-trades';   -- phase A only
//   delete from form4_reporting_owners where source = 'backfill-documents';     -- phase B only
//   truncate form4_reporting_owners;                                            -- everything
//
// The table is additive and nothing reads it yet: the fourth evidence tier (5c) is a separate change.
// So the rollback state is the current state — Medline back to flagged-uncertain — with no data lost
// anywhere else, because nothing else was touched.
import { neon } from '@neondatabase/serverless';
import { makePacer } from '../src/lib/form4-reconcile.mjs';
import { parseForm4 } from '../src/lib/form4.mjs';
import { writeReportingOwners } from '../src/lib/form4-write.mjs';

const APPLY = process.argv.includes('--apply');
const SAMPLE = Number((process.argv.find((a) => a.startsWith('--sample=')) || '').split('=')[1] || 0);
const ONLY = process.argv.find((a) => a === '--only-trades' || a === '--only-documents');

const sql = neon(process.env.DATABASE_URL);
const query = (text, params = []) => sql.query(text, params);
const n = (x) => Number(x).toLocaleString('en-US');
const L = (s = '') => console.log(s);

L(`\n  mode: ${APPLY ? '⚠️  APPLY — this writes to production' : 'DRY RUN (default; --apply to write)'}`);

// The table must exist (drizzle/0036). Without it, say so rather than failing obscurely.
const [{ oid }] = await sql`select to_regclass('public.form4_reporting_owners') as oid`;
if (!oid) { console.error('\n  form4_reporting_owners does not exist — apply drizzle/0036 first.\n'); process.exit(2); }
const before = Number((await sql`select count(*)::int c from form4_reporting_owners`)[0].c);
L(`  form4_reporting_owners holds ${n(before)} rows before this run\n`);

// ── PHASE A — THE SETS ALREADY IN OUR OWN ROWS ──────────────────────────────────────────────────
let aRows = 0;
if (ONLY !== '--only-documents') {
  L('── phase A — single-owner filings, from insider_trades (no SEC request) ──');
  const [cnt] = await sql`select count(*)::int pairs from (
      select distinct accession, owner_cik from insider_trades where owner_cik is not null) x`;
  const [accs] = await sql`select count(*)::int accs from (
      select accession from insider_trades where owner_cik is not null group by accession) x`;
  // ⚠️ A FILING MUST NOT ARRIVE HERE WITH TWO DIFFERENT CIKs. If one did, the invariant this phase
  // rests on — non-null owner_cik means exactly one reporting owner — would be false, and phase A
  // would be inventing joint sets out of rows that disagree. Checked, not assumed.
  const [multi] = await sql`select count(*)::int bad from (
      select accession from insider_trades where owner_cik is not null
       group by accession having count(distinct owner_cik) > 1) x`;
  L(`   accessions ${n(accs.accs)} · rows to insert ${n(cnt.pairs)}`);
  L(`   ⚠️ accessions whose rows disagree about the owner CIK: ${n(multi.bad)}  (must be 0)`);
  if (Number(multi.bad) > 0) {
    console.error('\n   REFUSING: the one-CIK-means-one-owner invariant does not hold. Investigate before writing.\n');
    process.exit(1);
  }
  if (APPLY) {
    const res = await sql.query(`insert into form4_reporting_owners (accession, owner_cik, source)
      select distinct accession, owner_cik, 'backfill-from-trades' from insider_trades
       where owner_cik is not null
      on conflict (accession, owner_cik) do nothing`);
    aRows = Array.isArray(res) ? res.length : 0;
    L(`   applied.`);
  } else {
    L('   dry run — nothing written.');
  }
}

// ── PHASE B — THE JOINT FILINGS, RE-READ FROM EDGAR ─────────────────────────────────────────────
if (ONLY !== '--only-trades') {
  L('\n── phase B — joint filings, re-read from EDGAR ──');
  const joint = await sql`select accession, max(filing_url) as filing_url, max(ticker) as ticker
      from insider_trades group by accession
     having bool_and(owner_cik is null) and max(filing_url) is not null
     order by max(transaction_date) desc`;
  L(`   joint accessions with a stored filing URL: ${n(joint.length)}`);

  // The document URL beside the index URL we stored: .../data/<cik>/<accession>.txt
  const docUrl = (filingUrl, accession) => {
    const m = String(filingUrl).match(/^(https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+)\//);
    return m ? `${m[1]}/${accession}.txt` : null;
  };
  const unaddressable = joint.filter((r) => !docUrl(r.filing_url, r.accession));
  L(`   of those, addressable: ${n(joint.length - unaddressable.length)}`
    + (unaddressable.length ? ` · UNADDRESSABLE ${n(unaddressable.length)} (stored URL in an unexpected shape)` : ''));

  const todo = SAMPLE > 0 ? joint.slice(0, SAMPLE) : (APPLY ? joint : []);
  if (!todo.length) {
    L(`   no documents fetched. Pass --sample=N to measure, or --apply to run all ${n(joint.length)}.`);
  } else {
    // ⚠️ THE RECONCILER'S OWN PACER, NOT A SECOND ONE. SEC measures a sustained rate across the
    // client; makePacer spaces requests evenly and backs off on 429/503. Six per second is what the
    // reconciler already uses in production, so this backfill is indistinguishable from a normal day.
    const paced = makePacer(6);
    let fetched = 0, parsed = 0, withOwners = 0, pairs = 0, failed = 0;
    const examples = [];
    for (const r of todo) {
      const url = docUrl(r.filing_url, r.accession);
      if (!url) { failed++; continue; }
      let res = null;
      try { res = await paced(url); } catch { res = null; }
      if (!res || !res.ok) { failed++; continue; }
      fetched++;
      const txt = await res.text();
      const xml = txt.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || txt;
      let out = null;
      try { out = parseForm4(xml, { accession: r.accession, filingDate: null, docUrl: url, indexUrl: r.filing_url }); }
      catch { failed++; continue; }
      parsed++;
      const ciks = out?.meta?.ownerCiks || [];
      if (ciks.length) { withOwners++; pairs += new Set(ciks).size; }
      if (examples.length < 8) examples.push({ ticker: r.ticker, accession: r.accession, ciks: [...new Set(ciks)] });
      if (APPLY && ciks.length) {
        await writeReportingOwners(query, [{ accession: r.accession, ownerCiks: ciks }], { source: 'backfill-documents' });
      }
    }
    L(`   fetched ${n(fetched)} · parsed ${n(parsed)} · naming owners ${n(withOwners)} · rows ${APPLY ? 'written' : 'that would be written'} ${n(pairs)} · failed ${n(failed)}`);
    for (const e of examples) L(`     ${String(e.ticker).padEnd(6)} ${e.accession}  ${e.ciks.length} owner(s): ${e.ciks.join(', ') || '(none named)'}`);
    if (SAMPLE > 0 && !APPLY) {
      const perAcc = withOwners ? pairs / withOwners : 0;
      L(`\n   extrapolated over all ${n(joint.length)} joint accessions: about ${n(Math.round(perAcc * joint.length))} rows`);
      L(`   at 6 requests/second that is about ${Math.ceil(joint.length / 6 / 60)} minute(s) of paced fetching`);
    }
  }
}

const after = Number((await sql`select count(*)::int c from form4_reporting_owners`)[0].c);
L(`\n  form4_reporting_owners: ${n(before)} -> ${n(after)} rows${APPLY ? '' : ' (unchanged — dry run)'}`);
if (!APPLY) L('  rollback for the apply run is in this file\'s header.\n');
else L(`  rollback: delete from form4_reporting_owners where source in ('backfill-from-trades','backfill-documents');\n`);
