// SHARE GRAPHICS FOR THE FOUR RESEARCH FINDINGS — numbers read from the database,
// never typed in by hand.
//
// Run: node --env-file=.env.local scripts/make-research-cards.mjs
// Out: scripts/tmp/cards/finding-{1-hershey,2-scarcity,3-not-trading,4-daily-size}.png
//
// ── ⚠️ EVERY ROLLING-YEAR FIGURE ON THESE CARDS IS A FILING-DATE WINDOW ────
//
// Cards 2 and 3 used `transaction_date >= current_date - 365 days` while their captions said
// "the last twelve months" of filings. Those are different windows and the mismatch was real:
// 5,310 companies against 5,329, 226,637 rows against 228,890.
//
// filing_date is the basis, for three reasons that are all checkable. It is bounded — the record
// runs 2025-03-03 to 2026-12-11, so a 365-day filing window sits wholly inside our coverage and
// is a COMPLETE window. transaction_date is not bounded: it runs 2002-02-26 to 2028-03-19, three
// rows carry impossible future dates, 876 predate our coverage, and its recent end is
// structurally incomplete because a trade made yesterday is filed tomorrow. And filing_date is
// what the public pages key on, so a card built on it cannot disagree with the page it links to.
//
// The captions below therefore say "filed", never "in the last year" without a unit.
//
// ── ⚠️ WHY THE CARD QUERIES ITS OWN NUMBERS ────────────────────────────────
//
// A graphic is the one asset nobody re-checks before posting. A hand-typed figure on an
// image outlives the draft it came from, cannot be corrected once shared, and is read by
// people who will never open the page behind it. Every number below is therefore read at
// the live FREE end-of-day cutoff through the same visibleRowPredicate the public pages
// use, so the card and the page it links to cannot disagree. A card built on a day the
// query fails is not built at all.
//
// ⚠️ 1200x630 IS NOT DECORATIVE. It is the aspect both Facebook and X crop least badly;
// anything important must stay inside a ~60px margin because mobile timelines trim edges.

import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { neon } from '@neondatabase/serverless';
import { visibleRowPredicate } from '../src/lib/ticker-insiders.mjs';
import { eodCutoffIso } from '../src/lib/entitlement-rules.mjs';

const BG = '#1E5C38';
const ACCENT = '#5AB87A';
const OUT = 'scripts/tmp/cards';

const sql = neon(process.env.DATABASE_URL);
const cutoff = eodCutoffIso('free');
const pred = visibleRowPredicate(1, 'i');

/** XML-escape. A company name containing & or an apostrophe breaks the SVG otherwise. */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const n = (v) => Number(v).toLocaleString('en-US');

// ── the shared frame every card uses ──────────────────────────────────────
// ⚠️ 102 CHARACTERS IS A MEASURED CEILING, NOT A STYLE RULE. The footnote baseline is shared with
// the right-aligned catalystpit.com wordmark, which occupies roughly the last 200px of the 1200px
// canvas. A 136-character footnote ran straight through it and the two strings overprinted — the
// card still rendered, still looked plausible as a thumbnail, and was unreadable at full size.
// Nothing downstream re-checks a PNG, so the check belongs here, where it can stop the render.
const FOOTNOTE_MAX = 102;

function card({ kicker, headline, sub, stats, footnote }) {
  if (footnote.length > FOOTNOTE_MAX) {
    throw new Error(`footnote is ${footnote.length} chars (max ${FOOTNOTE_MAX}); it would overprint the wordmark: "${footnote}"`);
  }
  const rows = (stats || []).map((s, i) => {
    // ⚠️ 398 + 50i KEEPS FOUR ROWS CLEAR OF THE FOOTNOTE. At the original 420 + 52i the
    // fourth row landed on y=576 and collided with the footnote baseline at 585.
    const y = 398 + i * 50;
    return `
    <text x="70" y="${y}" font-family="system-ui,Segoe UI,sans-serif" font-size="28"
          fill="#FFFFFF" fill-opacity="0.92">${esc(s.label)}</text>
    <text x="1130" y="${y}" text-anchor="end" font-family="Georgia,Times New Roman,serif"
          font-size="32" font-weight="bold" fill="${ACCENT}">${esc(s.value)}</text>
    <line x1="70" y1="${y + 14}" x2="1130" y2="${y + 14}" stroke="#FFFFFF" stroke-opacity="0.14"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${BG}"/>
  <text x="70" y="86" font-family="system-ui,Segoe UI,sans-serif" font-size="22"
        letter-spacing="3.2" fill="${ACCENT}">${esc(kicker)}</text>
  <text x="70" y="196" font-family="Georgia,Times New Roman,serif" font-size="76"
        font-weight="bold" fill="#FFFFFF">${esc(headline)}</text>
  <text x="70" y="268" font-family="Georgia,Times New Roman,serif" font-size="40"
        fill="${ACCENT}">${esc(sub)}</text>
  ${rows}
  <text x="70" y="598" font-family="system-ui,Segoe UI,sans-serif" font-size="19"
        fill="#FFFFFF" fill-opacity="0.66">${esc(footnote)}</text>
  <text x="1130" y="598" text-anchor="end" font-family="system-ui,Segoe UI,sans-serif"
        font-size="22" letter-spacing="1.4" fill="${ACCENT}">catalystpit.com</text>
  <rect x="0" y="620" width="1200" height="10" fill="${ACCENT}"/>
</svg>`;
}

async function emit(name, svg) {
  writeFileSync(`${OUT}/${name}.svg`, svg);
  await sharp(Buffer.from(svg)).png().toFile(`${OUT}/${name}.png`);
  console.log('  wrote', `${OUT}/${name}.png`);
}

mkdirSync(OUT, { recursive: true });
const asOf = (await sql.query(
  `select max(i.filing_date)::text as filed_to, min(i.filing_date)::text as filed_from
     from insider_trades i where ${pred}`, [cutoff]))[0];
const SCOPE = `SEC Form 4 filings held by CatalystPit, filed ${asOf.filed_from} to ${asOf.filed_to}`;
console.log('cutoff', cutoff, '| coverage filed', asOf.filed_from, '->', asOf.filed_to);

// ── CARD 1 — Hershey ──────────────────────────────────────────────────────
const h = (await sql.query(
  `select count(*)::int as txns, count(distinct i.filing_url)::int as docs,
          count(distinct i.executive)::int as insiders
     from insider_trades i where i.ticker='HSY' and ${pred}`, [cutoff]))[0];
const t = (await sql.query(
  `select count(*)::int as rows,
          sum(case when i.transaction_code='S' then i.shares else 0 end)::numeric as sold,
          sum(case when i.rule_10b5_1 then 1 else 0 end)::int as planned
     from insider_trades i
    where i.ticker='HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'`, [cutoff]))[0];
const hb = (await sql.query(
  `select count(*)::int as buys from insider_trades i
    where i.ticker='HSY' and i.transaction_code='P' and ${pred}`, [cutoff]))[0];

if (t.rows < 1 || h.txns < 1) throw new Error('card 1: empty result, refusing to render');
await emit('finding-1-hershey', card({
  kicker: 'WHO IS ACTUALLY FILING',
  headline: `${n(t.rows)} of Hershey's ${n(h.txns)}`,
  sub: 'insider transactions are one filer',
  stats: [
    { label: 'Hershey Trust Co., trustee for the Milton Hershey School', value: `${n(t.rows)} rows` },
    { label: 'Shares sold by that trust, every row flagged Rule 10b5-1', value: n(t.sold) },
    { label: 'Open-market purchases in the entire record', value: n(hb.buys) },
    { label: 'Reporting insiders / Form 4 documents', value: `${h.insiders} / ${h.docs}` },
  ],
  footnote: SCOPE,
}));

// ── CARD 2 — scarcity of a purchase ───────────────────────────────────────
const f2 = (await sql.query(
  `with vis as (select i.ticker, i.transaction_code, i.filing_date
                  from insider_trades i where ${pred})
   select (select count(distinct ticker)::int from vis
            where filing_date >= current_date - interval '365 days') as filed,
          (select count(distinct ticker)::int from vis where transaction_code='P'
            and filing_date >= current_date - interval '365 days') as bought`,
  [cutoff]))[0];
if (!f2.filed) throw new Error('card 2: empty result, refusing to render');
const pct = (100 * f2.bought / f2.filed).toFixed(1);
await emit('finding-2-scarcity', card({
  kicker: 'HOW RARE AN INSIDER BUY IS',
  headline: `${pct}%`,
  sub: 'of companies with a Form 4 had an open-market buy',
  stats: [
    { label: 'Companies with a Form 4 filed in the last 365 days', value: n(f2.filed) },
    { label: 'Of those, companies with one or more open-market PURCHASE', value: n(f2.bought) },
    { label: 'Companies where insiders filed but nobody bought', value: n(f2.filed - f2.bought) },
  ],
  footnote: `${SCOPE}. Filing dates, last 365 days.`,
}));

// ── CARD 3 — half of it is not trading ────────────────────────────────────
const f3 = (await sql.query(
  `select count(*)::int as rows,
          sum(case when i.transaction_code='P' then 1 else 0 end)::int as buys,
          sum(case when i.transaction_code='S' then 1 else 0 end)::int as sells,
          sum(case when i.transaction_code not in ('P','S') then 1 else 0 end)::int as other
     from insider_trades i
    where ${pred} and i.filing_date >= current_date - interval '365 days'`, [cutoff]))[0];
if (!f3.rows) throw new Error('card 3: empty result, refusing to render');
const share = (v) => (100 * v / f3.rows).toFixed(1) + '%';
await emit('finding-3-not-trading', card({
  kicker: 'WHAT A FORM 4 ROW ACTUALLY IS',
  headline: share(f3.other),
  sub: 'of rows are not an open-market trade',
  stats: [
    // ⚠️ "NEITHER" IS NOT "INVOLUNTARY". Inside this bucket, by Form 4 code: 35% equity awards
    // (A), 27% shares withheld to cover tax on vesting (F), 24% option and derivative exercises
    // (M), and the rest gifts (G), conversions (C) and dispositions to the issuer (D). Only F is
    // unambiguously automatic. An exercise is a decision and a gift is a decision, so the card says
    // what these rows are NOT — an open-market trade — and never calls them payroll.
    { label: 'Neither: awards, exercises, withholding, gifts, conversions', value: share(f3.other) },
    { label: 'Open-market SALES', value: share(f3.sells) },
    { label: 'Open-market PURCHASES', value: share(f3.buys) },
    { label: 'Form 4 rows filed in the last 365 days', value: n(f3.rows) },
  ],
  footnote: `${SCOPE}. Filing dates, last 365 days.`,
}));

// ── CARD 4 — the size of each reported sale ───────────────────────────────
//
// ⚠️ THIS CARD USED TO SAY "EVERY TRADING DAY, 185 DAYS RUNNING". IT WAS WRONG, AND HOW IT WAS
// WRONG IS THE WHOLE LESSON. The query below proves one thing precisely: there are 185 reported
// sale DATES and every one of them totals the same number of shares. It cannot prove those dates
// are consecutive exchange sessions, and they are not. 2026-03-16 to 2026-12-09 contains 187
// scheduled NYSE sessions (6 closures: Good Friday, Memorial Day, Juneteenth, the observed July 4,
// Labor Day, Thanksgiving). Two sessions — 2026-11-19 and 2026-11-20 — have no row here.
//
// THE RECONCILIATION, because "two missing days" has three possible causes and only one is true:
// Form 4 accession 0000950142-26-003141, filed 2026-11-23, is on EDGAR and reports 10,000 shares on
// each of those two dates. IT WAS ABSENT FROM OUR CORPUS, and was recovered on 2026-12-15.
//
// ⚠️ COUNT DISTINCT ACCESSIONS, NOT .idx LINES. An earlier version of this comment said EDGAR held
// 1,334 Form 4 submissions on 2026-11-23 and that ~40% was the normal capture rate. Both were wrong:
// form.idx lists a filing once PER FILER (issuer + each reporting owner), ~2.1x duplication. EDGAR
// disseminated 647 distinct submissions that day, we held 158 (24.4%), and the normal weekday
// capture rate is 81.9% — so the shortfall was larger than reported, not smaller. The day is now at
// 96.0%. See scripts/verify-hershey-program.mjs and docs/form4-integrity-2026-12-16.md.
//
// So the card states dates on record, which is what the page behind it shows, and says nothing
// about consecutiveness. A graphic that out-claims its own page is the one error that cannot be
// corrected after it is shared.
const sizes = await sql.query(
  `with d as (select i.transaction_date as td, sum(i.shares)::numeric as sh
                from insider_trades i
               where i.ticker='HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'
                 and i.transaction_code='S' group by 1)
   select sh, count(*)::int as days from d group by sh order by days desc`, [cutoff]);
const prog = (await sql.query(
  `with d as (select distinct i.transaction_date as td from insider_trades i
               where i.ticker='HSY' and ${pred} and i.executive ilike '%HERSHEY TRUST%'
                 and i.transaction_code='S')
   select min(td)::text as from_d, max(td)::text as to_d, count(*)::int as days from d`, [cutoff]))[0];
const planned = (await sql.query(
  `select count(*)::int as rows, sum(case when i.rule_10b5_1 then 1 else 0 end)::int as flagged
     from insider_trades i where i.ticker='HSY' and ${pred}
      and i.executive ilike '%HERSHEY TRUST%' and i.transaction_code='S'`, [cutoff]))[0];

if (sizes.length !== 1) {
  console.log('\n  SKIPPING card 4: the daily total is no longer uniform —',
    sizes.map((s) => `${n(s.sh)} on ${s.days} dates`).join(', '));
} else if (planned.flagged !== planned.rows) {
  // ⚠️ THE KICKER NAMES THE PLAN, SO THE PLAN HAS TO BE ON EVERY ROW. A 10b5-1 checkbox is a
  // statement the filer made on the form. It supports "reported as made under a plan" and nothing
  // about intent; if even one row is unflagged, the kicker is no longer accurate and this stops.
  console.log(`\n  SKIPPING card 4: ${planned.flagged} of ${planned.rows} rows carry the 10b5-1 flag`);
} else {
  const per = Number(sizes[0].sh);
  await emit('finding-4-daily-size', card({
    kicker: 'REPORTED SALES UNDER A RULE 10b5-1 PLAN',
    headline: `Exactly ${n(per)} shares`,
    sub: `on each of ${prog.days} reported sale dates`,
    stats: [
      { label: 'Reported sale dates, each one totalling the same', value: n(prog.days) },
      { label: 'Shares sold on every one of those dates', value: n(per) },
      { label: 'Shares sold across all of them', value: n(per * prog.days) },
      { label: 'First and last reported sale date', value: `${prog.from_d} to ${prog.to_d}` },
    ],
    footnote: `Hershey Trust Co. as trustee (HSY). SEC Form 4s filed ${asOf.filed_from} to ${asOf.filed_to}.`,
  }));
}

console.log('\nCards rendered from live data. Re-run before posting.');
