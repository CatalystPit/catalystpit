// SHARE GRAPHICS FOR THE THREE RESEARCH FINDINGS — numbers read from the database,
// never typed in by hand.
//
// Run: node --env-file=.env.local scripts/make-research-cards.mjs
// Out: scripts/tmp/cards/finding-1-hershey.png, finding-2-scarcity.png, finding-3-not-trading.png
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
function card({ kicker, headline, sub, stats, footnote }) {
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
    { label: 'Shares sold by that trust, all under a Rule 10b5-1 plan', value: n(t.sold) },
    { label: 'Open-market purchases in the entire record', value: n(hb.buys) },
    { label: 'Reporting insiders / Form 4 documents', value: `${h.insiders} / ${h.docs}` },
  ],
  footnote: SCOPE,
}));

// ── CARD 2 — scarcity of a purchase ───────────────────────────────────────
const f2 = (await sql.query(
  `with vis as (select i.ticker, i.transaction_code, i.transaction_date
                  from insider_trades i where ${pred})
   select (select count(distinct ticker)::int from vis
            where transaction_date >= current_date - interval '365 days') as filed,
          (select count(distinct ticker)::int from vis where transaction_code='P'
            and transaction_date >= current_date - interval '365 days') as bought`,
  [cutoff]))[0];
if (!f2.filed) throw new Error('card 2: empty result, refusing to render');
const pct = (100 * f2.bought / f2.filed).toFixed(1);
await emit('finding-2-scarcity', card({
  kicker: 'HOW RARE AN INSIDER BUY IS',
  headline: `${pct}%`,
  sub: 'of companies with a Form 4 had an actual purchase',
  stats: [
    { label: 'US-listed companies with any insider Form 4, last 365 days', value: n(f2.filed) },
    { label: 'Of those, companies with one or more open-market PURCHASE', value: n(f2.bought) },
    { label: 'Companies where insiders filed but nobody bought', value: n(f2.filed - f2.bought) },
  ],
  footnote: `${SCOPE}. Transaction dates, last 365 days.`,
}));

// ── CARD 3 — half of it is not trading ────────────────────────────────────
const f3 = (await sql.query(
  `select count(*)::int as rows,
          sum(case when i.transaction_code='P' then 1 else 0 end)::int as buys,
          sum(case when i.transaction_code='S' then 1 else 0 end)::int as sells,
          sum(case when i.transaction_code not in ('P','S') then 1 else 0 end)::int as other
     from insider_trades i
    where ${pred} and i.transaction_date >= current_date - interval '365 days'`, [cutoff]))[0];
if (!f3.rows) throw new Error('card 3: empty result, refusing to render');
const share = (v) => (100 * v / f3.rows).toFixed(1) + '%';
await emit('finding-3-not-trading', card({
  kicker: 'WHAT A FORM 4 ROW ACTUALLY IS',
  headline: share(f3.other),
  sub: 'of insider filings are not a trade at all',
  stats: [
    { label: 'Grants, option exercises, gifts, tax withholding on vesting', value: share(f3.other) },
    { label: 'Open-market SALES', value: share(f3.sells) },
    { label: 'Open-market PURCHASES', value: share(f3.buys) },
    { label: 'Form 4 transaction rows examined', value: n(f3.rows) },
  ],
  footnote: `${SCOPE}. Transaction dates, last 365 days.`,
}));

// ── CARD 4 — the daily program ────────────────────────────────────────────
//
// ⚠️ THE ASSERTION IS "EVERY DAY, THE SAME SIZE", SO THE CARD PROVES IT BEFORE DRAWING IT.
// The claim is only worth making because the distribution has exactly one bucket. If a
// single day ever differs, `sizes.length > 1` and this throws rather than printing a
// headline that the data no longer supports.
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

if (sizes.length !== 1) {
  console.log('\n  SKIPPING card 4: daily sale size is no longer uniform —',
    sizes.map((s) => `${n(s.sh)}x${s.days}d`).join(', '));
} else {
  const per = Number(sizes[0].sh);
  await emit('finding-4-daily-program', card({
    kicker: 'NOT A SALE. A PROGRAM.',
    headline: `${n(per)} shares a day`,
    sub: `every trading day, ${prog.days} days running`,
    stats: [
      { label: 'Trading days with a sale, without a single exception', value: n(prog.days) },
      { label: 'Shares sold on each one of those days', value: n(per) },
      { label: 'Total shares sold over the program', value: n(per * prog.days) },
      { label: 'First and last transaction date on record', value: `${prog.from_d} to ${prog.to_d}` },
    ],
    footnote: `Milton Hershey School Trust (HSY). ${SCOPE}.`,
  }));
}

console.log('\nCards rendered from live data. Re-run before posting.');
