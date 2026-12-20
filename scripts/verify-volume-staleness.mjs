// Consecutive rebuilds over fixtures. NO DATABASE AT ALL — not a read, not a write.
//
// ⚠️ THE BUG CLASS HERE IS "THE SECOND REBUILD", and a single-pass test cannot see it. A security
// that loses its average on Monday cannot get it back on Tuesday, because the value it would be
// preserved FROM is the one Monday nulled. So each case below is run through three consecutive
// rebuilds and the whole trajectory is asserted, not just the end state.
//
// ⚠️ FIXTURES, NOT THE DATABASE, BECAUSE THE QUESTION IS ABOUT SEQUENCES. Reproducing "a vendor bar
// missing for three days and then returning" against production would need writes. These shapes are
// taken from the real audit of 2026-12-18 (AES, FULC, TGL, and the 237 inactive shells) so they are
// not invented, but they run as pure data.
import {
  classifyStaleness, resolveSessionFacts, resolveVolume, isUsableGap,
  STALE_SESSION_LIMIT, STALENESS_POLICY, summariseStaleness, STALE_LIQUID_BREAK_AT,
} from '../src/lib/market/volume-staleness.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};

// One rebuild: given the stored row and what the vendor offers this session, produce the next row.
function rebuild(stored, vendor) {
  const staleness = classifyStaleness({
    hasCurrentBar: vendor.hasCurrentBar,
    gapSessions: vendor.gapSessions,
    delistSignal: vendor.delistSignal,
    symbolChanged: vendor.symbolChanged,
    issuerFiling: vendor.issuerFiling,
    baselineComplete: vendor.baselineComplete !== false,
  });
  // ⚠️ THE WHOLE PREVIOUS ROW IS HANDED BACK IN, not just its average, because the defect guarded
  // here was a carry-forward of the PRICE. If a stored price can reach a published one by any path,
  // this is where it shows.
  const out = resolveSessionFacts({ session: vendor.session, previous: stored, staleness });
  return {
    volume: out.volume, avgVol: out.avgVol, relVol: out.relVol, staleness: out.staleness,
    price: out.price, changePct: out.changePct, carryTechnicals: out.carryTechnicals,
    // What the rebuild would actually write for a technical, given the carry decision.
    rsi14: out.carryTechnicals ? (vendor.session?.rsi14 ?? stored.rsi14 ?? null) : null,
  };
}

const run = (stored, sessions) => {
  const trail = [];
  let row = stored;
  for (const v of sessions) { row = rebuild(row, v); trail.push(row); }
  return trail;
};

const CURRENT = (volume, avgVol, relVol) => ({
  hasCurrentBar: true, gapSessions: 0, delistSignal: false, issuerFiling: true,
  baselineComplete: true, session: { volume, avgVol, relVol, price: 50, changePct: 2.5, rsi14: 61 },
});
const MISSING = (gapSessions, o = {}) => ({
  hasCurrentBar: false, gapSessions, delistSignal: false, issuerFiling: true, session: {}, ...o,
});

const START = { volume: 1_000_000, avgVol: 900_000, relVol: 1.11, price: 42.5, changePct: 1.8, rsi14: 56 };

// ── 1. A TEMPORARILY MISSING VENDOR BAR, THEN RECOVERY ──────────────────────────────────────────
// FULC's real shape: a four-session gap on a security filing 8-Ks that week.
{
  const t = run(START, [MISSING(1), MISSING(2), CURRENT(1_200_000, 950_000, 1.26)]);
  ok('a short vendor gap keeps the average across consecutive rebuilds',
    t[0].avgVol === 900_000 && t[1].avgVol === 900_000,
    `${t[0].avgVol} -> ${t[1].avgVol}`);
  ok('…and never publishes a stale volume as current',
    t[0].volume === null && t[1].volume === null);
  ok('…and never publishes a ratio without a numerator',
    t[0].relVol === null && t[1].relVol === null);
  ok('…and the security stays inside the liquidity filter while absent',
    t[0].avgVol >= 100_000 && t[1].avgVol >= 100_000);
  ok('…and a returning bar restores all three', t[2].volume === 1_200_000 && t[2].relVol === 1.26);
}

// ── 2. THE GAP OUTLASTS THE LIMIT ───────────────────────────────────────────────────────────────
{
  const t = run(START, [MISSING(STALE_SESSION_LIMIT), MISSING(STALE_SESSION_LIMIT + 1)]);
  ok(`at exactly ${STALE_SESSION_LIMIT} sessions the average is still kept`, t[0].avgVol === 900_000);
  ok(`…and past it the security leaves the rankings`, t[1].avgVol === null, `staleness ${t[1].staleness}`);
  // ⚠️ THE SECOND-REBUILD TRAP: once nulled it must STAY nulled, not flicker back from a stale copy.
  const t2 = run(t[1], [MISSING(STALE_SESSION_LIMIT + 2)]);
  ok('…and it does not come back on the next rebuild', t2[0].avgVol === null);
}

// ── 3. A DELISTING IS IMMEDIATE, WHATEVER THE GAP ───────────────────────────────────────────────
// AES's real shape: 2.01 + 3.01 + Form 25-NSE, and only a sixteen-session gap.
{
  const t = run(START, [MISSING(1, { delistSignal: true })]);
  ok('a delisted security leaves the rankings on a one-session gap',
    t[0].avgVol === null && t[0].staleness === 'delisted');
  ok('…so a short gap cannot shelter it inside the liquidity filter', t[0].avgVol === null);
}

// ── 4. SUSPENDED vs INACTIVE ────────────────────────────────────────────────────────────────────
{
  const sus = run(START, [MISSING(40, { issuerFiling: true })])[0];
  const dead = run(START, [MISSING(400, { issuerFiling: false })])[0];
  ok('a long gap on a still-filing issuer reads as suspended', sus.staleness === 'suspended');
  ok('…and with no filings at all, as inactive', dead.staleness === 'inactive');
  ok('neither publishes volume, average or ratio',
    [sus, dead].every((r) => r.volume === null && r.avgVol === null && r.relVol === null));
}

// ── 5. AN INCOMPLETE BASELINE ───────────────────────────────────────────────────────────────────
// ⚠️ A REAL BAR WITH AN UNUSABLE HISTORY: the volume is a fact and must be published; the ratio is
// not computable and must not be. This is the IPO and the newly-relisted case.
{
  const t = run({ volume: null, avgVol: null, relVol: null }, [{
    hasCurrentBar: true, gapSessions: 0, delistSignal: false, issuerFiling: true,
    baselineComplete: false, session: { volume: 500_000, avgVol: null, relVol: null },
  }]);
  ok('an incomplete baseline still publishes the real volume', t[0].volume === 500_000);
  ok('…but no average and no ratio', t[0].avgVol === null && t[0].relVol === null,
    `staleness ${t[0].staleness}`);
}

// ── 6. THE SUBSTITUTION THAT STARTED ALL THIS ───────────────────────────────────────────────────
// ⚠️ main had `const vol = tk?.volume ?? pg?.volume ?? s?.avg ?? null` — average volume standing in
// for actual volume. No class may ever publish the average as the volume.
{
  // ⚠️ DERIVED FROM THE POLICY TABLE, so a class added later cannot quietly escape this assertion.
  const classes = Object.keys(STALENESS_POLICY);
  const leaked = classes.filter((staleness) => {
    const r = resolveVolume({ session: { avgVol: 777 }, previousAvgVol: 777, staleness });
    return r.volume === 777;
  });
  ok('no class publishes average volume as actual volume', leaked.length === 0, leaked.join(','));
  ok('the back-compat resolveVolume wrapper still answers the volume-only callers',
    resolveVolume({ session: { volume: 5, avgVol: 6, relVol: 7 }, staleness: 'current' }).volume === 5);
}

// ── 7. A RECOVERED SECURITY IS NOT PENALISED BY ITS OWN HISTORY ─────────────────────────────────
{
  const t = run(START, [MISSING(10), CURRENT(2_000_000, 1_500_000, 1.33), CURRENT(2_100_000, 1_600_000, 1.31)]);
  ok('a security nulled for a long gap recovers fully once bars return',
    t[1].avgVol === 1_500_000 && t[1].relVol === 1.33 && t[2].avgVol === 1_600_000);
}

// ── 8. AN UNKNOWN, NEGATIVE OR INVALID GAP ──────────────────────────────────────────────────────
// ⚠️ `Number(null) === 0`, AND THAT WAS THE BUG. The first version compared `Number(gapSessions)` to
// the session limit, so null — the value passed for a security with NO licensed candle history at
// all, 3,840 rows, the largest group in the table — compared as zero and landed in
// `vendor_gap_recent`, the one class that PRESERVES the average. A security with no history was
// treated as one that traded yesterday. Every shape below is "we do not know", and not one of them
// may read as recent.
{
  const BAD = [
    ['null', null], ['undefined', undefined], ['empty string', ''], ['zero', 0],
    ['negative', -3], ['fractional', 2.5], ['NaN', NaN], ['Infinity', Infinity],
    ['numeric string that is not an integer', '2.5'], ['non-numeric string', 'soon'],
    ['object', {}], ['array', []], ['boolean', true],
  ];
  const permissive = BAD.filter(([, v]) => classifyStaleness({
    hasCurrentBar: false, gapSessions: v, delistSignal: false, issuerFiling: true, baselineComplete: true,
  }) === 'vendor_gap_recent');
  ok('no unusable gap value is read as a recent vendor gap', permissive.length === 0,
    permissive.map(([n]) => n).join(', '));
  ok('…every one of them classifies as unknown_gap', BAD.every(([, v]) => classifyStaleness({
    hasCurrentBar: false, gapSessions: v, delistSignal: false, issuerFiling: true, baselineComplete: true,
  }) === 'unknown_gap'));
  ok('…and unknown_gap keeps nothing', BAD.every(([, v]) => {
    const r = run(START, [MISSING(v)])[0];
    return r.avgVol === null && r.volume === null && r.relVol === null && r.price === null;
  }));
  ok('isUsableGap accepts positive whole sessions, including a driver\'s numeric string',
    isUsableGap(1) && isUsableGap(400) && isUsableGap('4'));
  ok('…and rejects everything else',
    ![0, -1, 1.5, NaN, Infinity, null, undefined, '', '2.5', 'soon', true, false, {}, []]
      .some((v) => isUsableGap(v)));
  // ⚠️ A CONFIRMED REMOVAL STILL WINS OVER AN UNKNOWN GAP. Order matters: a delisted security whose
  // gap we cannot compute must read as delisted, not as unknown.
  ok('a confirmed removal outranks an unusable gap', classifyStaleness({
    hasCurrentBar: false, gapSessions: null, delistSignal: true, issuerFiling: false, baselineComplete: true,
  }) === 'delisted');
}

// ── 9. NO STALE PRICE, CHANGE OR TECHNICAL MAY BE PUBLISHED AS CURRENT ──────────────────────────
// ⚠️ THE LIVE DEFECT THIS CLOSES. On production, 2026-12-19: 238 securities with no bar on the latest
// completed session were publishing a change_pct, and IPXG — Form 25 filed 2026-12-02, last bar
// fourteen sessions earlier — was ranked in the New 52-Week Lows panel at $6.70, -7.2%. Both figures
// came from the upsert's `coalesce(excluded.price, screener_stocks.price)`, which rewrote the last
// known price as today's on every rebuild for as long as the security stayed missing.
{
  const noBar = Object.entries(STALENESS_POLICY).filter(([k]) => k !== 'current' && k !== 'incomplete_baseline');
  ok('no class without a current bar may publish a price',
    noBar.every(([, p]) => p.publishPrice === false),
    noBar.filter(([, p]) => p.publishPrice).map(([k]) => k).join(','));
  ok('…or a percentage change', noBar.every(([, p]) => p.publishChange === false));
  // The stored row carries a price, a change and an RSI. None may survive into the published row.
  const leaks = [];
  for (const staleness of Object.keys(STALENESS_POLICY)) {
    if (staleness === 'current' || staleness === 'incomplete_baseline') continue;
    const r = resolveSessionFacts({ session: {}, previous: START, staleness });
    if (r.price !== null || r.changePct !== null) leaks.push(staleness);
  }
  ok('a stored price cannot reach a published one by any path', leaks.length === 0, leaks.join(','));
  // ⚠️ AND THE 52-WEEK EXTREMES ARE THEMSELVES A RANKING (`price >= hi52`), so the technicals carried
  // forward for a security outside this run's candle chunk must NOT be carried for a dead one.
  const dead = run(START, [MISSING(1, { delistSignal: true })])[0];
  const gap = run(START, [MISSING(2)])[0];
  ok('a delisted security stops republishing its technicals',
    dead.carryTechnicals === false && dead.rsi14 === null);
  ok('…while a two-session vendor gap keeps them', gap.carryTechnicals === true && gap.rsi14 === 56);
  ok('…and neither publishes a price', dead.price === null && gap.price === null);
  ok('a current bar publishes this session\'s price and change, not the stored one',
    run(START, [CURRENT(1, 2, 3)])[0].price === 50 && run(START, [CURRENT(1, 2, 3)])[0].changePct === 2.5);
}

// ── 10. A REPLACED SYMBOL IS NOT A VENDOR GAP ───────────────────────────────────────────────────
// ⚠️ THE LARGEST ROOT CAUSE THAT HAD NO CLASS. 33 of the stale securities on 2026-12-19 have a CIK
// that files under a DIFFERENT ticker after their last bar: FULC continues as SLTE, TGL as TSGB,
// INDV as SUPN, ACH as ACCH. ACH is the one that proves the ordering matters — a four-session gap and
// a live issuer, so the vendor-gap rule had just granted it a preserved average for a symbol that no
// longer exists.
{
  const t = run(START, [{
    hasCurrentBar: false, gapSessions: 2, delistSignal: false, symbolChanged: true,
    issuerFiling: true, session: {},
  }]);
  ok('a replaced symbol inside the tolerated gap is NOT a vendor gap',
    t[0].staleness === 'symbol_changed', `got ${t[0].staleness}`);
  ok('…and keeps nothing: no average, no price, no technicals',
    t[0].avgVol === null && t[0].price === null && t[0].rsi14 === null);
  // ⚠️ A CONFIRMED REMOVAL STILL OUTRANKS IT. Both are definitive; the removal is the stronger claim.
  ok('a delisting outranks a symbol change', classifyStaleness({
    hasCurrentBar: false, gapSessions: 2, delistSignal: true, symbolChanged: true,
    issuerFiling: true, baselineComplete: true,
  }) === 'delisted');
  ok('…and a current bar outranks both', classifyStaleness({
    hasCurrentBar: true, gapSessions: 2, delistSignal: true, symbolChanged: true,
    issuerFiling: true, baselineComplete: true,
  }) === 'current');
}

// ── 11. CLEARING THE AVERAGE MUST NOT BLIND THE MONITOR ─────────────────────────────────────────
// ⚠️ THE CIRCULARITY THE BRIEF NAMES: the monitor finds stale securities by joining screener_stocks
// for `avg_vol >= 100000`, and this policy NULLS avg_vol for exactly the securities that are stale.
// Taken together those two facts would mean a security disappears from the alarm on the second run
// *because* the first run flagged it. The monitor therefore sources its candidate set from the candle
// table — every ticker with licensed history and no current bar — and joins screener_stocks only for
// display. This asserts the property the monitor depends on, so the two cannot drift apart.
{
  const t = run(START, [MISSING(40), MISSING(41), MISSING(42)]);
  ok('a suspended security has its average cleared on the first rebuild', t[0].avgVol === null);
  ok('…and still has no average on the third', t[2].avgVol === null);
  ok('…so a monitor keyed on avg_vol would lose it, and must not be',
    t[1].avgVol === null && t[2].staleness === 'suspended',
    'the candidate set comes from ticker_daily_candles, not screener_stocks.avg_vol');
}

// ── 12. THE ALARM MUST BE ABLE TO FIRE ──────────────────────────────────────────────────────────
// ⚠️ THE FIRST MONITOR HAD A THRESHOLD OF 25 AND A RESIDUAL OF 18, so it could not report today's
// problem as a problem. That is not a tuning mistake, it is what a count threshold does: it is set
// above the current value by construction. These assertions are about the SHAPE of the alarm.
{
  const shell = (n, over) => Array.from({ length: n }, (_, i) => ({
    ticker: `D${i}`, staleness: 'delisted', liquid: true, eligible: !!over, gapSessions: 9,
  }));
  // The real 2026-12-19 shape: hundreds explained, one tradeable security simply absent.
  const real = [
    ...shell(88, false),
    { ticker: 'OMH', staleness: 'inactive', liquid: true, eligible: true, gapSessions: 10 },
    { ticker: 'FULC', staleness: 'symbol_changed', liquid: true, eligible: true, gapSessions: 4 },
  ];
  const v = summariseStaleness(real);
  ok('one tradeable security with no current bar is an ALARM, with no budget to spend',
    v.ok === false && v.unresolvedEligible.length === 1 && v.unresolvedEligible[0] === 'OMH');
  ok('…and a count threshold would have waved the same data through',
    real.length > 25 && v.unresolvedLiquid <= STALE_LIQUID_BREAK_AT,
    `${real.length} stale, ${v.unresolvedLiquid} liquid unresolved, break at ${STALE_LIQUID_BREAK_AT}`);
  ok('a replaced symbol is explained, not alarmed', !v.unresolvedEligible.includes('FULC'));
  ok('an all-explained day is quiet', summariseStaleness(shell(300, false)).ok === true);
  // ⚠️ AND THE DELISTED SHELLS MUST NOT BE ABLE TO SET IT OFF, because they are the group that is
  // supposed to be large. 300 of them is a normal Tuesday.
  ok('…however many of them there are', summariseStaleness(shell(2000, false)).ok === true);
  // A security inside the tolerated gap is watched, not alarmed — alarming there would contradict
  // the policy that deliberately preserves its average.
  const gapOnly = summariseStaleness([{ ticker: 'X', staleness: 'vendor_gap_recent', liquid: true, eligible: true, gapSessions: 2 }]);
  ok('a security inside the tolerated gap is watched, not alarmed',
    gapOnly.ok === true && gapOnly.watching[0] === 'X');
  // ⚠️ "NOTHING FOUND" AND "NOTHING LOOKED AT" MUST NOT BE THE SAME HEARTBEAT. The rebuild only
  // classifies when it has a market snapshot; without one it skips the block entirely and the list
  // arrives empty. An empty list used to summarise to ok: true — so the ONE run where the licensed EOD
  // read failed, the run where the product is most likely to be serving yesterday's figures, would
  // have recorded a GREEN staleness clock. Same shape as a job reporting success for work it skipped,
  // which this codebase has been bitten by three times (13F, fundamentals, the rebuild's own upserts).
  const notRun = summariseStaleness([], { ran: false, reason: 'the licensed EOD read returned no session' });
  ok('a check that could not run is not reported as healthy', notRun.ok === false && notRun.ran === false);
  ok('…and its note says so rather than implying a clean market',
    /not checked/.test(notRun.note) && !/0 /.test(notRun.note), notRun.note);
  const cleanRun = summariseStaleness([], { ran: true });
  ok('…while a check that ran and found nothing IS healthy', cleanRun.ok === true && cleanRun.ran === true);
  ok('…and the two are distinguishable by the caller', notRun.ran !== cleanRun.ran);
  // The default must be the safe one for a caller that forgets the flag entirely.
  ok('an empty summary with no flag still reports that it ran', summariseStaleness([]).ran === true);

  // The market-wide break detector still has to work.
  const broke = summariseStaleness(Array.from({ length: STALE_LIQUID_BREAK_AT + 1 }, (_, i) => ({
    ticker: `V${i}`, staleness: 'vendor_gap_recent', liquid: true, eligible: false, gapSessions: 2,
  })));
  ok('a market-wide outage trips the break detector', broke.ok === false && broke.broken === true);
}

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  staleness policy holds across consecutive rebuilds\n');
process.exit(failures ? 1 : 0);
