// THE CLAIM BEHIND THE HERSHEY POST, AND THE CALENDAR IT WAS CHECKED AGAINST.
//
// Run: node --env-file=.env.local scripts/verify-hershey-program.mjs
//
// ── ⚠️ WHAT THIS SUITE EXISTS TO STOP ──────────────────────────────────────
//
// A draft post said the Milton Hershey School Trust sold "on 185 consecutive trading days" and
// "every single trading day". The database supports neither. It supports exactly this: there are
// 185 distinct transaction DATES on record and the total on every one of them is 10,000 shares.
//
// Consecutiveness is a claim about the EXCHANGE CALENDAR, which lives nowhere in our data.
// 2026-03-16 to 2026-12-09 holds 187 scheduled NYSE sessions. Two of them — 2026-11-19 and
// 2026-11-20 — have no row here, and the reason is ours: Form 4 accession 0000950142-26-003141,
// filed 2026-11-23, is on EDGAR reporting 10,000 shares on each of those dates and is absent from
// our corpus. That filing_date carried 158 of EDGAR's 1,334 Form 4 submissions against ~40% on
// every neighbouring day.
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
const TO = '2026-12-09';
// The published figures. Changing a number here is the only way to change the post's claim.
const EXPECT = { dates: 185, perDay: 10000, total: 1850000, sessions: 187, filings: 76 };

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

// ── the two sessions with no row, named rather than glossed ──
console.log(`\n  scheduled sessions with no row here: ${missing.length}`);
for (const m of missing) {
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${m}T00:00:00Z`).getUTCDay()];
  console.log(`     ${m} ${dow}  — covered by EDGAR accession 0000950142-26-003141, filed 2026-11-23,`);
  console.log('                    which is NOT in our corpus. 10,000 shares on that date.');
}
ok(missing.length === EXPECT.sessions - EXPECT.dates,
  'the gap is exactly the two sessions in the missing filing', String(missing.length));

console.log(fails === 0
  ? `\nAll checks passed. The post may say "${EXPECT.dates} reported sale dates, each totalling `
    + `${EXPECT.perDay.toLocaleString('en-US')} shares" and must not say "consecutive".\n`
  : `\n${fails} CHECK(S) FAILED — do not publish the Hershey post until this is resolved.\n`);
process.exitCode = fails === 0 ? 0 : 1;
