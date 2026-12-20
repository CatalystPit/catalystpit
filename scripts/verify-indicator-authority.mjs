// ONE RSI, AND THE SCREENER COLUMN IS THE NUMBER THE CHART DRAWS.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs --env-file=.env.local \
//     scripts/verify-indicator-authority.mjs
//
// ⚠️ WHAT THIS CAUGHT. There were two RSIs. The chart drew Wilder's — seeded on the first fourteen bars,
// then smoothed across the whole series. The screener's two writers carried their own, which averaged
// only the last fourteen gains and losses and remembered nothing before them. On the symbols with the
// most traffic they disagreed by up to 18.93 points:
//
//            screener   chart      consequence
//   WMT        23.51     42.44     returned by an "RSI below 30" screen, chart read 42 — neutral
//   TSLA       42.64     55.33     opposite sides of 50
//   AAPL       35.23     45.36
//   GOOGL      40.55     49.41
//
// Two of twelve crossed a threshold a reader actually filters on, which is the part that makes it a
// defect rather than a discrepancy: the screener answered a question and its own chart contradicted the
// answer. Neither number was labelled with which formula produced it.
//
// ⚠️ AND THE TEST THAT MATTERS IS NOT "DOES RSI LOOK RIGHT". It is that the table column and the drawn
// line are produced by ONE function, so they cannot drift apart again. A test that recomputed Wilder's
// here and compared both to it would pass just as happily with three implementations as with one.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { rsi as chartRsi, rsiValues, rsiLatest } from '../src/lib/chart/chart-indicators.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ── 1. THE FORMULA, ON KNOWN INPUT ──────────────────────────────────────────────────────────────
section('1. Wilder smoothing, on inputs whose answer is known');
// A strictly rising series has no losses at all: average loss is zero, RS is infinite, RSI is exactly
// 100. That is the defined answer, not a divide-by-zero.
const rising = Array.from({ length: 40 }, (_, i) => 100 + i);
ok('an unbroken advance is exactly 100', rsiLatest(rising) === 100, String(rsiLatest(rising)));
const falling = Array.from({ length: 40 }, (_, i) => 200 - i);
ok('an unbroken decline is exactly 0', rsiLatest(falling) === 0, String(rsiLatest(falling)));
// ⚠️ THE SMOOTHING ITSELF, AND MY FIRST FIXTURE FOR IT WAS WRONG. A spike followed by flat prices has no
// LOSSES anywhere in the series — a flat bar is a gain of zero, not a loss — so the average loss stays
// zero and RSI is exactly 100. That is the defined answer, and the assertion demanding decay was
// demanding the wrong one.
//
// The property that actually separates the two formulas is MEMORY. Wilder's recurrence is
// (prev*(n-1)+current)/n, an EMA of period 2n-1, so a move stays in the average long after it leaves a
// fourteen-bar window. Here a large early gain sits outside the last fourteen bars and the two answers
// must differ because of it.
const simple14 = (c, n = 14) => {
  let g = 0, l = 0;
  for (let i = c.length - n; i < c.length; i += 1) { const d = c[i] - c[i - 1]; if (d >= 0) g += d; else l -= d; }
  return l === 0 ? 100 : 100 - 100 / (1 + (g / n) / (l / n));
};
const early = [100, 100, 100, 100, 140,
  ...Array.from({ length: 30 }, (_, i) => (i % 2 ? 139 : 141))];
const v = rsiValues(early);
ok('⚠️ a move outside the last fourteen bars is still remembered',
  Math.abs(rsiLatest(early) - simple14(early)) > 5,
  `Wilder ${rsiLatest(early).toFixed(2)} vs a 14-bar average ${simple14(early).toFixed(2)}`);
ok('…and the value is null until the first full window',
  v.slice(0, 14).every((x) => x === null) && v[14] != null);
ok('too short a series is null, not zero',
  rsiLatest([1, 2, 3]) === null, String(rsiLatest([1, 2, 3])));

// ── 2. ⚠️ ONE IMPLEMENTATION, NOT TWO THAT AGREE ────────────────────────────────────────────────
section('2. the screener does not carry a formula of its own');
const screener = read('../src/lib/screener-data.js');
// The defect was a `function rsi(closes, n)` in this file computing a simple average. Its absence is
// asserted on the ARITHMETIC, not on the name: a local function would have to divide by n somewhere.
ok('⚠️ screener-data no longer computes RSI itself',
  !/function rsi\s*\(/.test(screener) && !/const ag = g \/ n/.test(screener));
ok('…it imports the one the chart uses', /import \{ rsiLatest \} from '\.\/chart\/chart-indicators\.mjs'/.test(screener));
// ⚠️ AND BOTH WRITERS MUST USE IT. backfillTechnicals and rebuildScreener each write rsi14; fixing one
// and leaving the other is how this file came to hold three implementations of insider_net_90d.
const writers = (screener.match(/rsi14: rsi\(closes\)/g) || []).length;
ok('⚠️ both writers — backfillTechnicals and rebuildScreener — write the same number', writers === 2,
  `${writers} call sites`);
const chartSrc = read('../src/lib/chart/chart-indicators.mjs');
ok('the chart plot is built from the shared values, not a second loop',
  /const out = rsiValues\(c, length\)/.test(chartSrc));

// ── 3. THE COLUMN AND THE LINE, ON REAL CANDLES ─────────────────────────────────────────────────
section('3. the written column equals the drawn line, on production candles');
const s = neon(process.env.DATABASE_URL);
// ⚠️ THE MOST-TRAFFICKED SYMBOLS DELIBERATELY. An evenly spaced sample of a 13,000-row table misses
// every name a reader actually opens, and these are where the disagreement was worst.
let compared = 0, worst = 0;
for (const t of ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'WMT', 'KO', 'T', 'JPM', 'XOM', 'AMZN']) {
  const bars = await s.query(`
    select date, open, high, low, close from ticker_daily_candles
     where ticker = '${t}' and date >= current_date - 400 order by date`);
  if (bars.length < 60) continue;
  const closes = bars.map((b) => Number(b.close));
  const column = rsiLatest(closes);
  const plot = chartRsi(bars.map((b) => ({ ...b, close: Number(b.close) })));
  const pts = plot.plots[0].data;
  const drawn = Number(pts[pts.length - 1].y ?? pts[pts.length - 1].value);
  if (column == null || !Number.isFinite(drawn)) continue;
  compared += 1;
  worst = Math.max(worst, Math.abs(column - drawn));
}
ok('⚠️ enough liquid symbols were actually compared', compared >= 8, `${compared} symbols`);
// Identical, not close. Two implementations that agree to two decimals are still two implementations.
ok('⚠️ the column and the line are the same number, bit for bit', worst === 0,
  `worst difference ${worst} (the two formulas differed by up to 18.93)`);

// ── 4. THE STORED COLUMN IS ON THE SAME FOOTING ─────────────────────────────────────────────────
section('4. what is stored for readers');
// ⚠️ THE STORED VALUE IS STILL THE OLD FORMULA UNTIL THE NEXT REBUILD WRITES IT, which is a deployment
// fact rather than a code defect — so this REPORTS the spread and does not gate on it. Gating here
// would make the suite red on correct code for as long as the cron takes to run.
const stored = await s.query(`
  select ticker, rsi14::numeric rsi from screener_stocks
   where ticker in ('AAPL','MSFT','NVDA','TSLA','WMT','KO') and rsi14 is not null`);
for (const r of stored) {
  const bars = await s.query(`
    select close from ticker_daily_candles where ticker = '${r.ticker}'
      and date >= current_date - 400 order by date`);
  const want = rsiLatest(bars.map((b) => Number(b.close)));
  if (want == null) continue;
  const gap = Math.abs(Number(r.rsi) - want);
  console.log(`      ${r.ticker.padEnd(6)} stored ${Number(r.rsi).toFixed(2)} · authority ${want.toFixed(2)}`
    + `${gap > 1 ? `  ⚠️ ${gap.toFixed(2)} apart — awaiting the next technicals run` : '  in agreement'}`);
}
ok('the stored column is readable and numeric', stored.length > 0, `${stored.length} symbols inspected`);

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  one RSI: the screener column and the chart line come from the same function\n');
process.exit(failures ? 1 : 0);
