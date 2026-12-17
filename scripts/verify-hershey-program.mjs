// THE CLAIM BEHIND THE HERSHEY POST, AND THE CALENDAR IT WAS CHECKED AGAINST.
//
// Run: node --env-file=.env.local scripts/verify-hershey-program.mjs
//
// ── ⚠️ WHAT THIS SUITE EXISTS TO STOP ──────────────────────────────────────
//
// A draft post said the Milton Hershey School Trust sold "on 185 consecutive trading days" and
// "every single trading day". At the time the database supported neither: it held 185 distinct
// transaction DATES against 187 scheduled NYSE sessions in the window.
//
// ⚠️ THE TWO MISSING SESSIONS WERE OUR DEFECT, NOT A PAUSE IN THE SELLING, AND THEY ARE NOW
// REPAIRED. Form 4 accession 0000950142-26-003141, filed 2026-11-23, reports 10,000 shares on
// each of 2026-11-19 and 2026-11-20 and was absent from our corpus, along with 488 other
// submissions from that filing_date — the live ingest reads a sliding getcurrent window and
// never looks back at a past day, so a ~19h outage over that day's post-close burst was
// permanent. scripts/repair-form4-day.mjs re-read the EDGAR daily index for 2026-11-23 and took
// coverage from 24.4% to 96.0% of EDGAR's 647 distinct submissions.
//
// So the record now holds 187 reported sale dates against 187 scheduled sessions, and the
// uninterrupted sequence IS established. This suite fails the moment any of that stops being
// true — in either direction.
//
// So the published claim is "185 reported sale dates, each totalling 10,000 shares", and this
// suite fails the moment that stops being true — including if the backfill lands and makes it 187,
// which is a change the post must follow rather than survive.

import { neon } from '@neondatabase/serverless';
import { visibleRowPredicate } from '../src/lib/ticker-insiders.mjs';
import { eodCutoffIso } from '../src/lib/entitlement-rules.mjs';

const sql = neon(process.env.DATABASE_URL);
const cutoff = eodCutoffIso('free');
const pred = visibleRowPredicate(1, 'i');

// ⚠️ FULL NYSE CLOSURES IN 2026 THAT FALL INSIDE THE WINDOW. Nov 27 (day after Thanksgiving) and
// Dec 24 are EARLY CLOSES — they are scheduled sessions and are deliberately not listed.
const HOLIDAYS = new Set(['2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03',
  '2026-09-07', '2026-11-26']);
const FROM = '2026-03-16';
// ── ⚠️ THE END OF THE WINDOW IS A MOVING TARGET, AND A HARDCODED ONE WENT STALE ──
//
// This read 2026-12-09 and was correct when written. On 2026-12-16 the suite failed four checks —
// not because anything was wrong, but because the trust had kept selling: accession
// 0000950142-26-003272, filed 2026-12-14, reports 10,000 shares on each of 2026-12-10 and
// 2026-12-11. A fixed end date turns "the programme continued" into "the verifier is broken", and
// the risk is that someone bumps the EXPECT numbers to make it green without checking which it was.
//
// So the window now ENDS at the latest reported sale date in the data, resolved at run time, and
// --to= overrides it for reproducing a published figure. EXPECT stays hardcoded on purpose: it is
// the snapshot the drafts were written against, and a change in it must be a deliberate edit with
// the new numbers read off this output, never a silent drift.
// ── ⚠️ THE WINDOW MUST BE DERIVED THROUGH THE SAME GATE AS THE ROWS ──────────
//
// This read max(transaction_date) from the UNFILTERED table while every row below is drawn through
// visibleRowPredicate at the free cutoff. The two disagree by exactly one filing day, because Form 4s
// arrive after the bell and the free tier holds the newest day back — so on 2026-12-16 the window
// stretched to 12-16 while the rows stopped at 12-11, and the suite reported "3 scheduled sessions
// with no row" for three days the trust HAD sold on and we simply could not show yet. That is the
// worst kind of red: it accuses the data of a gap that is really a visibility boundary, and the
// tempting "fix" is to bump EXPECT to numbers no reader can verify on the page the post links to.
//
// Both halves now read the same gate, so the window ends at the last PUBLICLY VISIBLE sale date and
// the post can only ever claim what a visitor can confirm.
const TO = (process.argv.find((a) => a.startsWith('--to=')) || '').split('=')[1]
  || (await sql.query(`select to_char(max(i.transaction_date),'YYYY-MM-DD') d from insider_trades i
       where i.ticker = 'HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'
         and i.transaction_code = 'S'`, [cutoff]))[0].d;
// The published figures. Changing a number here is the only way to change the post's claim.
// Snapshot the published drafts are written against. Updated 2026-12-16 from 187/1,870,000/77 after
// accession 0000950142-26-003272 (filed 2026-12-14) extended the sequence by two sessions.
const EXPECT = { dates: 189, perDay: 10000, total: 1890000, sessions: 189, filings: 78 };

let fails = 0;
const ok = (cond, label, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${detail !== undefined ? `  — ${detail}` : ''}`);
  if (!cond) fails++;
};

const sessions = [];
for (let d = new Date(`${FROM}T00:00:00Z`); d <= new Date(`${TO}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
  const iso = d.toISOString().slice(0, 10);
  const dow = d.getUTCDay();
  if (dow !== 0 && dow !== 6 && !HOLIDAYS.has(iso)) sessions.push(iso);
}

const rows = await sql.query(
  `select i.transaction_date::text as td, sum(i.shares)::numeric as sh
     from insider_trades i
    where i.ticker='HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'
      and i.transaction_code='S'
    group by 1 order by 1`, [cutoff]);
const flags = (await sql.query(
  `select count(*)::int as rows, sum(case when i.rule_10b5_1 then 1 else 0 end)::int as flagged,
          count(distinct i.filing_url)::int as filings
     from insider_trades i
    where i.ticker='HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'
      and i.transaction_code='S'`, [cutoff]))[0];
const perFiling = await sql.query(
  `select sum(i.shares)::numeric as sh, count(distinct i.transaction_date)::int as dates
     from insider_trades i
    where i.ticker='HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'
      and i.transaction_code='S'
    group by i.filing_url`, [cutoff]);

const have = new Set(rows.map((r) => r.td));
const missing = sessions.filter((s) => !have.has(s));
const outside = rows.filter((r) => !sessions.includes(r.td));
const sizes = new Set(rows.map((r) => String(r.sh)));
const total = rows.reduce((a, r) => a + Number(r.sh), 0);

console.log(`\nHershey Trust Co. sale dates, ${FROM} to ${TO}\n`);
ok(sessions.length === EXPECT.sessions, 'the window holds the expected number of NYSE sessions',
  `${sessions.length} scheduled`);
ok(rows.length === EXPECT.dates, 'reported sale dates on record', String(rows.length));
ok(sizes.size === 1, 'every reported date carries the SAME daily total',
  [...sizes].map((v) => Number(v).toLocaleString('en-US')).join(' / '));
ok(sizes.size === 1 && Number([...sizes][0]) === EXPECT.perDay, 'that total is 10,000 shares');
ok(total === EXPECT.total, 'shares across all reported dates', total.toLocaleString('en-US'));
ok(outside.length === 0, 'no reported sale date falls outside a scheduled session',
  outside.map((r) => r.td).join(', ') || 'none');
ok(flags.flagged === flags.rows, 'every row carries the Rule 10b5-1 checkbox',
  `${flags.flagged} of ${flags.rows}`);
ok(flags.filings === EXPECT.filings, 'Form 4 documents behind those dates', String(flags.filings));

// ⚠️ THE SHAPE OF EACH FILING IS THE PUBLISHED CLAIM, NOT A CURIOSITY. "A 30,000-share sale is one
// filing covering three dates" is only true because every filing's total is 10,000 x its dates.
const shaped = perFiling.filter((f) => Number(f.sh) === EXPECT.perDay * f.dates).length;
ok(shaped === perFiling.length, 'every filing totals 10,000 x the dates it covers',
  `${shaped} of ${perFiling.length}`);
const byTotal = new Map();
for (const f of perFiling) byTotal.set(Number(f.sh), (byTotal.get(Number(f.sh)) || 0) + 1);
console.log('   per-filing totals: '
  + [...byTotal].sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k.toLocaleString('en-US')} x ${v} filings`).join(', '));

// ── any scheduled session with no row, named rather than glossed ──
console.log(`
  scheduled sessions with no row here: ${missing.length}`);
for (const m of missing) {
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${m}T00:00:00Z`).getUTCDay()];
  console.log(`     ${m} ${dow}  — no row. Reconcile against the EDGAR daily index for the filing`);
  console.log('                    dates around it before concluding the trust did not sell.');
}
ok(missing.length === EXPECT.sessions - EXPECT.dates,
  'every scheduled session in the window has a reported sale date', `${missing.length} missing`);
console.log(fails === 0
  ? `
All checks passed. The post may say "${EXPECT.dates} reported sale dates, each totalling `
    + `${EXPECT.perDay.toLocaleString('en-US')} shares" — and, because ${EXPECT.dates} dates now match `
    + `all ${EXPECT.sessions} scheduled NYSE sessions in the window, it may say the selling was `
    + 'uninterrupted across them. It may NOT infer intent from the Rule 10b5-1 checkbox.\n'
  : `
${fails} CHECK(S) FAILED — do not publish the Hershey post until this is resolved.
`);
process.exitCode = fails === 0 ? 0 : 1;
