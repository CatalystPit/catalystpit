// CHART SYMBOL COMPARISON: the arithmetic, and the four ways it lies.
//
// A comparison overlay is the one chart feature whose output LOOKS right when it is wrong. Two
// lines, both smooth, both plausible, measured from different starting days — nothing on screen
// says so. So the assertions here are about the claims the picture makes, not about whether a
// function returns an array:
//
//   1. Both series are measured from ONE instant, and that instant is one both actually traded.
//   2. A symbol with a hole in the base's calendar gets a gap, not a carried-forward price.
//   3. A symbol with too little overlap is REFUSED by name, never drawn and never silently dropped.
//   4. A symbol whose history starts late is marked partial, so two numbers from two periods are
//      not presented as an answer to one question.
//
//   node scripts/verify-chart-compare.mjs
//   node scripts/verify-chart-compare.mjs --mutate=<hook>
import { readFile } from 'node:fs/promises';
import {
  MAX_COMPARE, MIN_OVERLAP_BARS, COMPARE_COLORS, COMPARE_SCALE_ID, REFUSALS,
  compareColor, refusalText, baseRange, comparePercentSeries, basePercentSeries,
  compareLegend, formatPercent, addCompare, removeCompare, normaliseCompareList,
} from '../src/lib/chart/chart-compare.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mutating = (h) => MUT === h;
const near = (a, b, eps = 1e-9) => typeof a === 'number' && Math.abs(a - b) < eps;

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// A daily series: ten sessions, 100 → 110.
const day = (n) => `2026-11-${String(n).padStart(2, '0')}`;
const base = Array.from({ length: 10 }, (_, i) => ({
  time: day(i + 1), open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 1000,
}));

console.log('— 1. one baseline, and it is a day both traded —');
{
  const cmp = base.map((b, i) => ({ ...b, close: 50 + i * 2 }));          // 50 → 68, +36%
  const s = comparePercentSeries(base, cmp);
  ok('a full-overlap series is not refused', s.refused === null, String(s.refused));
  ok('it starts at exactly zero', near(s.points[0].value, 0));
  ok('its baseline is the first shared bar', s.baselineTime === day(1));
  ok('the last value is measured from that baseline', near(s.points[9].value, ((68 - 50) / 50) * 100));
  const b = basePercentSeries(base);
  ok('the base is measured the same way', near(b.points[9].value, ((109 - 100) / 100) * 100));
  ok('the base baseline is its own first bar', b.baselineTime === day(1));
  // THE CLAIM THE PICTURE MAKES: over this window the comparison gained 36% and the base 9%.
  ok('the two numbers describe the same window',
    b.baselineTime === s.baselineTime && b.points.length === s.points.length);
}
{
  // A symbol that only starts trading on session 6. Its baseline MUST be session 6, not session 1,
  // and it must not be back-filled to the left edge at 0%.
  const late = base.slice(5).map((b, i) => ({ ...b, close: 20 + i }));
  const real = comparePercentSeries(base, late, { minOverlap: 3 });
  // ⚠️ THE MUTATION IS AN IMPLEMENTATION THAT BACK-FILLS — the plausible wrong answer, in which a
  // late-listing symbol is pinned to the base's first session at 0% and drawn across a window it
  // did not trade. Every assertion in this block has to go red against it, or none of them is
  // measuring the thing that makes the picture true.
  const s = mutating('baselinedrift')
    ? { ...real, baselineTime: day(1), points: base.map((b, i) => ({ time: b.time, value: i })) }
    : real;
  ok('a late-listing symbol is measured from its own first session', s.baselineTime === day(6));
  ok('it is not back-filled across the window', s.points.length === 5);
  ok('its first point is zero at its own start', near(s.points[0].value, 0));
  ok('its line does not start at the left edge', s.points[0].time === day(6));
  const lg = compareLegend('IPO', s, { baseBaselineTime: day(1) });
  ok('a shorter window is reported as partial', lg.partial === true);
  ok('a partial legend still carries its number', typeof lg.percent === 'number');
  ok('a partial legend says where it starts from', lg.from === day(6));
  const full = compareLegend('SAME', comparePercentSeries(base, base.map((b) => ({ ...b, close: b.close * 2 }))), { baseBaselineTime: day(1) });
  ok('a full-window legend is not marked partial', full.partial === false);
}

console.log('— 2. a missing day is a gap, never a carried price —');
{
  // Sessions 3 and 7 did not trade for the comparison symbol.
  const holed = base.filter((b) => b.time !== day(3) && b.time !== day(7)).map((b, i) => ({ ...b, close: 10 + i }));
  const s = comparePercentSeries(base, holed);
  ok('only real bars become points', s.points.length === 8);
  const times = new Set(s.points.map((p) => p.time));
  ok('the missing sessions are absent', !times.has(day(3)) && !times.has(day(7)));
  ok('no point was invented for them', s.points.every((p) => holed.some((h) => h.time === p.time)));
  ok('the surviving points keep the base calendar', s.points.every((p) => base.some((b) => b.time === p.time)));
}
{
  // A comparison with DEEPER history must be clipped to the base's window, not widen the axis.
  const deeper = [
    { time: '2026-10-20', open: 1, high: 1, low: 1, close: 1, volume: 1 },
    { time: '2026-10-21', open: 1, high: 1, low: 1, close: 1, volume: 1 },
    ...base.map((b) => ({ ...b, close: 200 + b.close })),
  ];
  const s = comparePercentSeries(base, deeper);
  ok('a deeper history is clipped to the base range', s.points.length === 10);
  ok('the axis is not widened to the left', s.points[0].time === day(1));
  ok('the baseline is the base window start, not the deeper start', s.baselineTime === day(1));
  const r = baseRange(base);
  ok('baseRange reports the base window', r.from === day(1) && r.to === day(10) && r.bars === 10);
  ok('baseRange of nothing is null', baseRange([]) === null && baseRange(null) === null);
}

console.log('— 3. refusals are named, not drawn and not dropped —');
{
  const thin = base.slice(0, 3).map((b) => ({ ...b, close: 5 }));
  const s = comparePercentSeries(base, thin);
  ok('three bars in a ten-bar window is refused', s.refused === (mutating('drawthin') ? null : 'thin-overlap'));
  ok('a refused series carries no points', s.points.length === 0);
  ok('a refusal still reports the overlap it had', s.overlap === 3);
  ok('MIN_OVERLAP_BARS is the floor', MIN_OVERLAP_BARS === 5);
  ok('exactly the floor is allowed',
    comparePercentSeries(base, base.slice(0, 5).map((b) => ({ ...b, close: 5 + b.close }))).refused === null);
  ok('one below the floor is not',
    comparePercentSeries(base, base.slice(0, 4).map((b) => ({ ...b, close: 5 + b.close }))).refused === 'thin-overlap');

  const other = [{ time: '2025-01-02', open: 1, high: 1, low: 1, close: 1, volume: 1 }];
  ok('a non-overlapping symbol is refused as no-overlap', comparePercentSeries(base, other).refused === 'no-overlap');
  ok('an empty series is refused as no-bars', comparePercentSeries(base, []).refused === 'no-bars');
  ok('no base means no comparison', comparePercentSeries([], base).refused === 'no-bars');
  const zero = base.map((b) => ({ ...b, close: b.time === day(1) ? 0 : b.close }));
  ok('a zero baseline is refused rather than dividing by it', comparePercentSeries(base, zero).refused === 'zero-baseline');
  ok('a zero-baseline base is refused too', basePercentSeries(base.map((b, i) => ({ ...b, close: i === 0 ? 0 : b.close }))).refused === 'zero-baseline');
  ok('no refusal produces Infinity or NaN',
    comparePercentSeries(base, base).points.every((p) => Number.isFinite(p.value)));

  // ⚠️ EVERY REFUSAL CODE HAS READER-FACING TEXT. A code with no sentence reaches the UI as a blank
  // explanation, which is how "cannot be compared" becomes "nothing here" in a reader's head.
  for (const code of ['no-bars', 'no-overlap', 'thin-overlap', 'no-baseline', 'zero-baseline']) {
    ok(`${code} has a sentence`, typeof REFUSALS[code] === 'string' && REFUSALS[code].length > 20);
  }
  ok('an unknown code still gets a sentence', refusalText('weird').length > 20);
  const lg = compareLegend('NOPE', comparePercentSeries(base, []));
  ok('a refused legend carries the sentence, not a number', lg.percent === null && typeof lg.text === 'string');
  ok('a refused legend is not marked partial', lg.partial === false);
}

console.log('— 4. the list, and what a saved layout may carry —');
{
  ok('the base symbol cannot compare against itself', addCompare([], 'AAPL', 'AAPL').length === 0);
  ok('a duplicate is a no-op', addCompare(['MSFT'], 'msft', 'AAPL').length === 1);
  ok('a symbol is upper-cased on the way in', addCompare([], 'msft', 'AAPL')[0] === 'MSFT');
  ok('the cap holds', addCompare(['A', 'B', 'C', 'D'], 'E', 'AAPL').length === (mutating('nocap') ? 5 : MAX_COMPARE));
  ok('MAX_COMPARE is four', MAX_COMPARE === 4);
  ok('removal is case-insensitive', removeCompare(['MSFT', 'NVDA'], 'msft').length === 1);
  ok('removing something absent changes nothing', removeCompare(['MSFT'], 'TSLA').length === 1);

  // The stored list is re-validated on READ, because it outlives the code that wrote it.
  const dirty = ['msft', 'AAPL', 'MSFT', '', null, 'TOOLONGSYMBOL123', '../etc/passwd', '1INCH', 'BRK.B', 'NVDA', 'TSLA', 'GOOG'];
  const clean = normaliseCompareList(dirty, 'AAPL');
  ok('the base symbol is stripped from a stored list', !clean.includes('AAPL'));
  ok('duplicates are collapsed', clean.filter((s) => s === 'MSFT').length === 1);
  ok('a malformed symbol never becomes a request', !clean.some((s) => /[^A-Z0-9.\-]/.test(s)));
  ok('an over-long symbol is refused', !clean.includes('TOOLONGSYMBOL123'));
  ok('a number-leading symbol is refused', !clean.includes('1INCH'));
  ok('a class symbol survives', clean.includes('BRK.B'));
  ok('the stored list is capped on read as well as on write', clean.length <= MAX_COMPARE);
  ok('a non-array stored value is empty, not a crash', normaliseCompareList(null, 'AAPL').length === 0);
}

console.log('— 5. presentation —');
{
  ok('a gain carries its sign', formatPercent(12.37) === '+12.4%');
  ok('a loss carries its sign', formatPercent(-3.04) === '-3.0%');
  ok('zero is zero, not +0', formatPercent(0) === '0.0%');
  ok('an absent number is an em dash, never 0%', formatPercent(null) === '—' && formatPercent(NaN) === '—');
  ok('there are as many colours as the cap allows', COMPARE_COLORS.length >= MAX_COMPARE);
  ok('the colours are distinct', new Set(COMPARE_COLORS).size === COMPARE_COLORS.length);
  ok('colour assignment wraps rather than returning undefined', !!compareColor(MAX_COMPARE + 3));
  // ⚠️ NOT THE CANDLE COLOURS. A comparison line in the up/down green or red reads as direction,
  // which is a different statement from "this is the second symbol".
  ok('no comparison colour is a red/green pair member',
    COMPARE_COLORS.every((c) => !/^#(0f9d58|d93025|26a69a|ef5350)$/i.test(c)));
  ok('percent has its own price scale', COMPARE_SCALE_ID === 'compare');
}

console.log('— 6. the chart uses it, on its own axis, through the licensed path —');
{
  const chart = stripComments(await readFile('src/components/chart/CPChart.jsx', 'utf8'));
  ok('CPChart imports the comparison module', /from\s+['"].*chart-compare/.test(chart));
  ok('comparison bars come from the same licensed endpoint as the base',
    /barsUrl\(/.test(chart) && /normalizeBars\(/.test(chart),
    'a second provider for the compare symbol would be an unlicensed feed');
  ok('comparison lines are not drawn on the price scale',
    new RegExp(`priceScaleId:\\s*COMPARE_SCALE_ID|priceScaleId:\\s*['"]${COMPARE_SCALE_ID}['"]`).test(chart));
  ok('the base gets a percent line when comparison is on', /basePercentSeries\(/.test(chart));
  ok('refusals reach the reader', /refusalText\(/.test(chart));
  ok('the stored list is normalised before it is used', /normaliseCompareList\(/.test(chart));
  const settings = stripComments(await readFile('src/lib/chart/chart-settings.mjs', 'utf8'));
  ok('the comparison list is part of persisted view state', /compare/i.test(settings));
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);
