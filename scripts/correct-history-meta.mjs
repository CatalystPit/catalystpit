// scripts/correct-history-meta.mjs
//
//   node --env-file=.env.local scripts/correct-history-meta.mjs --dry-run
//   node --env-file=.env.local scripts/correct-history-meta.mjs
//
// ── ⚠️ TWO DIFFERENT FACTS WERE SHARING ONE FLAG ────────────────────────────
//
// insider_history_meta.complete answers "did the historical sweep run to the end of its window
// without unreadable days". It does NOT answer "do we hold every transaction type over that
// window", and the UI phrase "complete coverage" invites exactly that second reading. Both were
// true-ish and the row still misled, because the note advertised a window the data does not have:
//
//     note     : "backfill 2023-09-12..2025-03-03, codes=P,S"
//     reality  : zero rows and zero quarantine entries exist before 2025-03-03.
//
// So the note named 2023-09-12..2025-03-03 as covered when insider_trades starts 2025-03-03, and
// readers took "codes=P,S" to end on 2025-03-03 when open-market-only actually runs to 2026-02-25.
//
// ── ⚠️ WHAT THIS SCRIPT MAY AND MAY NOT TOUCH ───────────────────────────────
//
//   MUST NOT  insider_ingest_state           the completed sweep cursor. Nothing here writes it.
//   MUST NOT  complete                       its stored value is the honest answer to the question
//                                            it actually asks (the sweep did finish). Rewriting it
//                                            would destroy audit information, and `complete` is
//                                            WRITTEN ONLY — verified: no production module selects
//                                            it, so no walk is gated on it and none can restart.
//   PRESERVES the original note verbatim     copied to sweep_note before note is rewritten, so the
//                                            original audit string survives the correction.
//   ADDS      all_codes_from                 the date from which EVERY transaction code is present.
//                                            This is the field the UI needed and never had.
//
// Production reads only covered_from and covered_to (conviction-pipeline.mjs, evidence/resolve.js,
// score-conviction.mjs, build-insider-context.mjs). covered_to was three months stale, which is
// corrected here from the data rather than from a literal.

import { neon } from '@neondatabase/serverless';

const DRY = process.argv.includes('--dry-run');
const sql = neon(process.env.DATABASE_URL);

const [before] = await sql`select * from insider_history_meta where id = 1`;
console.log('BEFORE\n' + JSON.stringify(before, null, 2));

// ── derive every value from the data, never from a literal ──────────────────
const days = await sql`
  select to_char(filing_date,'YYYY-MM-DD') d, count(*)::int n,
         count(*) filter (where transaction_code in ('P','S'))::int ps
    from insider_trades where filing_date is not null group by 1 order by 1`;
const [span] = await sql`select to_char(min(filing_date),'YYYY-MM-DD') mn,
  to_char(max(filing_date),'YYYY-MM-DD') mx from insider_trades`;

// The first day the record stops being open-market-only AND stays that way for ten filing days.
// A single mixed day inside the historical era would otherwise move the boundary by months.
let allCodesFrom = null;
for (let i = 0; i < days.length; i++) {
  const win = days.slice(i, i + 10);
  if (win.length === 10 && win.every((r) => r.ps !== r.n)) { allCodesFrom = days[i].d; break; }
}
// Days after that boundary that are STILL 100.0% open-market: the codes=P,S signature surviving in
// isolation. They are the exception to all_codes_from and must be named, not averaged away.
const exceptions = days.filter((r) => allCodesFrom && r.d > allCodesFrom && r.ps === r.n).map((r) => r.d);

console.log(`\nderived: covered ${span.mn}..${span.mx}`);
console.log(`derived: all transaction codes from ${allCodesFrom}`);
console.log(`derived: ${exceptions.length} later day(s) still open-market-only: ${exceptions.join(' ') || '(none)'}`);

const note = `rows ${span.mn}..${span.mx}. Open-market only (P,S) ${span.mn}..`
  + `${days.find((r) => r.d === allCodesFrom) ? days[days.findIndex((r) => r.d === allCodesFrom) - 1]?.d : '?'}; `
  + `all transaction codes from ${allCodesFrom}`
  + (exceptions.length ? `, EXCEPT ${exceptions.length} day(s) still open-market-only: ${exceptions.join(' ')}` : '')
  + `. complete=sweep finished, NOT full transaction-type coverage. No rows exist before ${span.mn}.`;

console.log(`\nnew note (${note.length} chars):\n  ${note}`);

if (DRY) { console.log('\nDRY RUN — nothing written.'); process.exit(0); }

await sql`alter table insider_history_meta add column if not exists all_codes_from date`;
await sql`alter table insider_history_meta add column if not exists sweep_note text`;
// COALESCE: the original audit string is copied once and never overwritten by a re-run.
await sql`update insider_history_meta
     set sweep_note     = coalesce(sweep_note, note),
         note           = ${note},
         covered_to     = ${span.mx}::date,
         all_codes_from = ${allCodesFrom}::date,
         updated_at     = now()
   where id = 1`;

const [after] = await sql`select * from insider_history_meta where id = 1`;
console.log('\nAFTER\n' + JSON.stringify(after, null, 2));

const [cur] = await sql`select cursor_date::text cd from insider_ingest_state where job = 'form4-backfill'`;
console.log(`\ncursor untouched: ${cur.cd === '2023-09-12' ? 'YES' : 'NO — ' + cur.cd}`);
console.log(`complete flag untouched: ${after.complete === before.complete ? 'YES' : 'NO'}`);
console.log(`original note preserved in sweep_note: ${after.sweep_note === before.note ? 'YES' : 'NO'}`);
