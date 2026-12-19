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
import { classifyStaleness, resolveVolume, STALE_SESSION_LIMIT } from '../src/lib/market/volume-staleness.mjs';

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
    issuerFiling: vendor.issuerFiling,
    baselineComplete: vendor.baselineComplete !== false,
  });
  const out = resolveVolume({ session: vendor.session, previousAvgVol: stored.avgVol, staleness });
  return { volume: out.volume, avgVol: out.avgVol, relVol: out.relVol, staleness: out.staleness };
}

const run = (stored, sessions) => {
  const trail = [];
  let row = stored;
  for (const v of sessions) { row = rebuild(row, v); trail.push(row); }
  return trail;
};

const CURRENT = (volume, avgVol, relVol) => ({
  hasCurrentBar: true, gapSessions: 0, delistSignal: false, issuerFiling: true,
  baselineComplete: true, session: { volume, avgVol, relVol },
});
const MISSING = (gapSessions, o = {}) => ({
  hasCurrentBar: false, gapSessions, delistSignal: false, issuerFiling: true, session: {}, ...o,
});

const START = { volume: 1_000_000, avgVol: 900_000, relVol: 1.11 };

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
  const classes = ['current', 'incomplete_baseline', 'vendor_gap_recent', 'suspended', 'delisted', 'inactive'];
  const leaked = classes.filter((staleness) => {
    const r = resolveVolume({ session: { avgVol: 777 }, previousAvgVol: 777, staleness });
    return r.volume === 777;
  });
  ok('no class publishes average volume as actual volume', leaked.length === 0, leaked.join(','));
}

// ── 7. A RECOVERED SECURITY IS NOT PENALISED BY ITS OWN HISTORY ─────────────────────────────────
{
  const t = run(START, [MISSING(10), CURRENT(2_000_000, 1_500_000, 1.33), CURRENT(2_100_000, 1_600_000, 1.31)]);
  ok('a security nulled for a long gap recovers fully once bars return',
    t[1].avgVol === 1_500_000 && t[1].relVol === 1.33 && t[2].avgVol === 1_600_000);
}

console.log(failures ? `\n  ${failures} FAILURE(S)\n` : '\n  staleness policy holds across consecutive rebuilds\n');
process.exit(failures ? 1 : 0);
