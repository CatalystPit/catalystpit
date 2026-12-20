// YTD, BETA, HISTORICAL EXTREMES AND QUOTE FIELDS. Fixed inputs, known answers. No I/O at all.
//
//   node scripts/verify-performance-metrics.mjs
//
// ⚠️ EVERY CASE BELOW HAS AN ANSWER DERIVED BY HAND, not from the implementation. A suite that asks
// the code what it computes and then asserts that answer proves only that the code is deterministic.
import assert from 'node:assert/strict';
import {
  ytdReturn, alignedBeta, returnsByDate, extremeOverHistory, hasEstablishedWindow,
  completed52WeekSessions, completed52WeekRange,
} from '../src/lib/market/performance.mjs';
import { isTradingDay } from '../src/lib/market/market-session.mjs';
import { shapeQuote, finiteOrNull } from '../src/lib/market/quote-shape.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const near = (a, b, eps = 1e-9) => a != null && Math.abs(a - b) < eps;

// ── 1. YEAR TO DATE ─────────────────────────────────────────────────────────────────────────────
section('1. year to date is measured from the close the year started FROM');
// ⚠️ THE OWNER'S CASE, EXACTLY. Prior-year close 100, then 110 and 110.
const owner = [
  { date: '2025-12-31', close: 100 },
  { date: '2026-01-02', close: 110 },
  { date: '2026-01-05', close: 110 },
];
const y = ytdReturn(owner, 2026);
ok('⚠️ prior close 100, then 110 and 110 → +10%', near(y.pct, 10),
  `got ${y.pct === null ? 'null' : `${y.pct.toFixed(4)}%`}, basis ${y.basis}`);
ok('…and the basis is the PRIOR year\'s final close, not January\'s first', y.basis === '2025-12-31');
// What the old rule did, stated as its own assertion so the regression is named.
const oldWay = owner.find((b) => b.date >= '2026-01-01').close;
ok('…the superseded rule would have reported 0.00%', near((110 / oldWay - 1) * 100, 0),
  'first close OF the year was 110, and 110/110 is 1');

ok('a fall is negative: 100 → 80 is -20%',
  near(ytdReturn([{ date: '2025-12-31', close: 100 }, { date: '2026-03-02', close: 80 }], 2026).pct, -20));
ok('an unchanged price is exactly 0%, which is a real answer',
  near(ytdReturn([{ date: '2025-12-31', close: 50 }, { date: '2026-03-02', close: 50 }], 2026).pct, 0));
// ⚠️ A JANUARY LISTING HAS NO YEAR-TO-DATE RETURN. Publishing its since-listing return under this name
// is the overstatement; null with a reason is the honest answer.
const ipo = ytdReturn([{ date: '2026-02-01', close: 10 }, { date: '2026-03-01', close: 20 }], 2026);
ok('⚠️ a security that listed this year reports null, not +100%',
  ipo.pct === null && ipo.reason === 'no_prior_close', `reason ${ipo.reason}`);
ok('no bars at all reports null', ytdReturn([], 2026).pct === null);
ok('a zero or negative prior close cannot be a denominator',
  ytdReturn([{ date: '2025-12-31', close: 0 }, { date: '2026-01-02', close: 5 }], 2026).pct === null);
// ⚠️ MULTIPLE PRIOR YEARS: the reference is the LAST close before 1 January, not the earliest held.
ok('with years of history the reference is the latest close before 1 January',
  ytdReturn([
    { date: '2024-06-01', close: 10 }, { date: '2025-06-02', close: 50 },
    { date: '2025-12-30', close: 200 }, { date: '2026-01-02', close: 220 },
  ], 2026).basis === '2025-12-30');

// ── 2. BETA ─────────────────────────────────────────────────────────────────────────────────────
section('2. beta pairs returns by date, not by position');
// ⚠️ THE FIXTURE IS BUILT FROM THE RETURNS, NOT FROM A PRICE FORMULA. The first version used
// (1 ± 0.02)^i against (1 ± 0.01)^i and asserted beta 2; that series is not twice the market's return
// on any day — the signs alternate and the compounding diverges — so 2.49 was the arithmetically
// correct answer to the wrong question, and the assertion was testing my algebra rather than the code.
// Here the market's daily returns are fixed and varied, and the security's are exactly twice each one.
const days = [];
for (let t=Date.parse('2026-01-02T12:00:00Z'); days.length<40; t+=86400000) {
  const d=new Date(t).toISOString().slice(0,10);
  if (isTradingDay(d)) days.push(d);
}
// Deterministic, varied, and not alternating — a one-day shift must change the answer.
const mktRets = days.slice(1).map((_, i) => (((i * 37) % 23) - 11) / 1000);
const fromRets = (rets, mult) => {
  const closes = [100];
  for (const r of rets) closes.push(closes[closes.length - 1] * (1 + r * mult));
  return days.map((d, i) => ({ date: d, close: closes[i] }));
};
const bench = fromRets(mktRets, 1);
const doubled = fromRets(mktRets, 2);
const b2 = alignedBeta(doubled, bench);
ok('a security moving twice the market has beta ≈ 2', b2.beta != null && Math.abs(b2.beta - 2) < 0.02,
  `beta ${b2.beta?.toFixed(4)} over ${b2.pairs} pairs`);
const b1 = alignedBeta(bench.map((b) => ({ ...b })), bench);
ok('the benchmark against itself is exactly 1', near(b1.beta, 1, 1e-9), `beta ${b1.beta}`);

// ⚠️ THE DEFECT ITSELF: a gap in the security's series. Position pairing shifts every later pair; date
// pairing simply drops the missing day.
const gapped = doubled.filter((b) => b.date !== days[10]);
const bg = alignedBeta(gapped, bench);
ok('⚠️ a missing day drops TWO adjacent pairs and leaves the rest aligned',
  near(bg.beta, 2) && bg.pairs === b2.pairs - 2,
  `beta ${bg.beta?.toFixed(3)} over ${bg.pairs} pairs (was ${b2.pairs})`);
// The superseded behaviour, computed here so the regression has a number attached.
{
  const unaligned = bars => bars.slice(1).map((b,i)=>b.close/bars[i].close-1);
  const own = unaligned(gapped);
  const mkt = unaligned(bench);
  const n = Math.min(own.length, mkt.length);
  const r = own.slice(-n); const m = mkt.slice(-n);
  const rm = r.reduce((s, x) => s + x, 0) / n; const mm = m.reduce((s, x) => s + x, 0) / n;
  let cov = 0; let vm = 0;
  for (let i = 0; i < n; i++) { cov += (r[i] - rm) * (m[i] - mm); vm += (m[i] - mm) ** 2; }
  const positional = (cov / n) / (vm / n);
  ok('…where position pairing gave a materially different answer',
    Math.abs(positional - 2) > 0.5, `positional beta ${positional.toFixed(3)} vs aligned ${bg.beta?.toFixed(3)}`);
}
const gapBench = bench.filter(b=>b.date!==days[10]);
ok('a missing benchmark session also removes both adjacent intervals',
  near(alignedBeta(doubled,gapBench).beta,2) && alignedBeta(doubled,gapBench).pairs===37);
ok('a gap in BOTH histories is still not a daily return',
  near(alignedBeta(gapped,gapBench).beta,2) && alignedBeta(gapped,gapBench).pairs===37);
for (const bad of [null,0,-1,NaN]) {
  const invalid=doubled.map((b,i)=>i===10?{...b,close:bad}:b);
  ok('invalid close is not a real return: '+String(bad),
    alignedBeta(invalid,bench).pairs===37 && near(alignedBeta(invalid,bench).beta,2));
}
ok('too little overlap reports null with a reason',
  alignedBeta(doubled.slice(0, 5), bench).reason === 'insufficient_overlap');
ok('a flat benchmark cannot produce a beta',
  alignedBeta(doubled, days.map((d) => ({ date: d, close: 100 }))).reason === 'benchmark_flat');
ok('no shared dates at all reports null, never 0',
  alignedBeta(doubled, [{ date: '1999-01-01', close: 1 }, { date: '1999-01-02', close: 2 }]).beta === null);

// ── 3. HISTORICAL EXTREMES ──────────────────────────────────────────────────────────────────────
section('3. "all time" states the history it had');
const hist = [
  { date: '2024-11-18', close: 10 }, { date: '2025-06-02', close: 40 }, { date: '2026-12-18', close: 20 },
];
const ext = extremeOverHistory(hist);
ok('the high and low come from the closes held', ext.high === 40 && ext.low === 10);
ok('⚠️ the coverage is returned, so no surface need imply the security\'s whole life',
  ext.since === '2024-11-18' && ext.bars === 3, `since ${ext.since}, ${ext.bars} bars`);
ok('the distance from the high is negative below it', near(ext.pctFromHigh, (20 / 40 - 1) * 100));
ok('no history reports null rather than 0', extremeOverHistory([]).high === null);

section('4. a window shorter than its name is not established');
const through='2026-12-18';
const sessions=completed52WeekSessions(through);
const full=sessions.sessions.map((date,i)=>({date,close:100,high:i===100?180:110,low:i===70?45:90}));
const bounds=completed52WeekRange(full,through);
ok('52 calendar weeks uses session H/L, not closes',bounds.high===180 && bounds.low===45);
ok('new listing / 150 sessions is not a 52-week range',
  completed52WeekRange(full.slice(-150),through).high===null);
ok('one missing interior session invalidates the range',
  completed52WeekRange(full.filter((_,i)=>i!==100),through).high===null);
ok('a stale final session invalidates the range',completed52WeekRange(full.slice(0,-1),through).low===null);
ok('invalid wick is not a zero-price low',completed52WeekRange(full.map((b,i)=>i===70?{...b,low:null}:b),through).low===null);
ok('date outside the range and unfinished future bar never affect it',
  completed52WeekRange([{date:'2025-12-18',high:999,low:1},...full,{date:'2026-12-21',high:999,low:1}],through).high===180);
ok('duplicate session is not counted as valid coverage',completed52WeekRange([...full,full[0]],through).high===null);
ok('52 weeks needs most of 252 sessions',
  hasEstablishedWindow(new Array(252), 252) && !hasEstablishedWindow(new Array(45), 252));
ok('…and the tolerance admits a normal holiday year', hasEstablishedWindow(new Array(240), 252));

// ── 5. QUOTE FIELDS ─────────────────────────────────────────────────────────────────────────────
section('5. a missing quote field is unknown, never zero');
// ⚠️ THE OWNER'S SECOND CASE, EXACTLY: price 101, prior close 100, percentage change absent.
const q = shapeQuote({ price: 101, prevClose: 100 });
ok('⚠️ price 101, prevClose 100, changePct absent → +1%, not 0%', near(q.dp, 1),
  `dp ${q.dp}, d ${q.d}`);
ok('…and the absolute change is +1', near(q.d, 1));
const noPc = shapeQuote({ price: 101 });
ok('⚠️ with no previous close the change is null, not the whole share price',
  noPc.dp === null && noPc.d === null, `d ${noPc.d}, dp ${noPc.dp}`);
ok('a stated 0% is kept — a security that did not move really did not move',
  shapeQuote({ price: 100, prevClose: 100, changePct: 0 }).dp === 0);
ok('a stated percentage wins over the derived one',
  shapeQuote({ price: 101, prevClose: 100, changePct: 7.5 }).dp === 7.5);
ok('no price at all is not a quote', shapeQuote({ prevClose: 100 }) === null);
ok('absent high, low and open are null, not 0',
  (() => { const r = shapeQuote({ price: 10 }); return r.h === null && r.l === null && r.o === null; })());
ok('finiteOrNull refuses every shape of absence',
  [null, undefined, '', NaN, Infinity, 'x', {}].every((v) => finiteOrNull(v) === null)
  && finiteOrNull(0) === 0 && finiteOrNull('1.5') === 1.5,
  'and keeps a real zero');

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  year to date, beta, extremes and quote fields answer from known inputs\n');
process.exit(failures ? 1 : 0);
