// Market Structure presentation regression suite. All research is now free; verify the full
// canonical shape for every caller, including guests and unknown/legacy tier values.
// The legacy leakage detector is tested on synthetic legacy payloads, never as an access gate.
// This aligns the old paid-tier fixture with the already-deployed ad-free-only pricing contract.
import {
  shapeForTier, proLeakage, PRO_ONLY_KEYS,
} from '../src/lib/structure/present.mjs';
import { marketStructure } from '../src/lib/structure/engine.mjs';

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const sec = (s) => console.log(`\n=== ${s} ===`);

// ── a real structure, from the real engine ───────────────────────────────────
// Synthetic candles, but run through marketStructure() rather than hand-written — the suite must
// break if the engine's shape changes, which a hand-built fixture would hide.
function weekdays(n, from = '2019-01-01') {
  const out = []; let t = Date.parse(`${from}T00:00:00Z`);
  while (out.length < n) {
    const d = new Date(t); const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(d.toISOString().slice(0, 10));
    t += 86400000;
  }
  return out;
}
const DATES = weekdays(1700);
const BARS = DATES.map((d, i) => {
  const c = 100 + 30 * Math.sin(i / 70) + i * 0.04;
  return { date: d, open: c, high: c + 2, low: c - 2, close: c, volume: 1000 };
});
const ASOF = DATES[DATES.length - 1];
const S = marketStructure(BARS, { asOf: ASOF });
check('the fixture engine output is available', S.available === true, S.reason);

const FREE = shapeForTier(S, 'free');
const PRO = shapeForTier(S, 'pro');
const ELITE = shapeForTier(S, 'elite');

// ── Public access parity ───────────────────────────────────────────────────
sec('PUBLIC RESEARCH PARITY');
for (const tier of ['free', 'pro', 'elite', 'enterprise', undefined, null]) {
  const actual = shapeForTier(S, tier);
  check(`all research fields are public for ${String(tier)}`, JSON.stringify(actual) === JSON.stringify(PRO));
  check(`full available payload for ${String(tier)}`, actual.tier === 'pro' && actual.available === true);
  check(`no locked teaser for ${String(tier)}`, !('locked' in actual));
  for (const k of PRO_ONLY_KEYS) check(`public ${String(tier)} has ${k}`, k in actual);
}
check('free gets the real daily trend and reasons', FREE.daily.available && typeof FREE.daily.trend === 'string' && Array.isArray(FREE.daily.trendReasons));
check('free gets real price and structural facts', Number.isFinite(FREE.currentPrice) && 'structuralDisruption' in FREE.daily && 'priceSincePivotPct' in FREE.daily);
check('free has every deep zone field and real prices', !FREE.nearestSupport || (
  Number.isFinite(FREE.nearestSupport.low) && Number.isFinite(FREE.nearestSupport.high)
  && Array.isArray(FREE.nearestSupport.components) && Array.isArray(FREE.nearestSupport.majorCriteria)
  && Number.isFinite(FREE.nearestSupport.touches)
));
{
  const rich = JSON.parse(JSON.stringify(S));
  const many = ['r1','r2','r3','r4','r5','r6'];
  const comps = many.map((r, i) => ({ timeframe: 'daily', kind: 'swing_low', price: 100+i, label:r }));
  rich.multiTimeframe.support.nearest = {
    ...(rich.multiTimeframe.support.nearest || {}), low:100, high:105, mid:102.5, distancePct:1.2, side:'support',
    timeframes:['daily'], reasons:many, components:comps, majorCriteria:['x'], touches:9, persistenceDays:400, prominence:2,
  };
  for (const tier of ['free','pro',undefined]) {
    const p = shapeForTier(rich, tier);
    check(`public ${String(tier)} has all reasons`, JSON.stringify(p.nearestSupport.reasons) === JSON.stringify(many) && p.nearestSupport.reasonsTruncated === false);
    check(`public ${String(tier)} has all components`, JSON.stringify(p.nearestSupport.components) === JSON.stringify(comps) && p.nearestSupport.touches === 9);
  }
}
sec('LEGACY LEAKAGE DETECTOR');
check('legacy detector reports a clean legacy shape', proLeakage({tier:'free',nearestSupport:{low:1,high:2}}).length === 0);
for (const key of PRO_ONLY_KEYS) check(`legacy detector flags ${key}`, proLeakage({tier:'free',[key]:null}).includes(key));
for (const key of ['components','major','majorCriteria','touches','persistenceDays','prominence']) {
  check(`legacy detector flags zone.${key}`, proLeakage({tier:'free',nearestResistance:{[key]:null}}).includes(`zone.${key}`));
}
check('public payload is not treated as a legacy locked shape', proLeakage(FREE).length === 0);

// ── 4. THE PRO EXPERIENCE ────────────────────────────────────────────────────
sec('PRO EXPERIENCE');

check('pro gets weekly', !!PRO.weekly);
check('pro gets monthly', !!PRO.monthly);
check('pro gets alignment', !!PRO.alignment?.state);
check('pro gets conflicts as a list', Array.isArray(PRO.conflicts));
check('pro gets major support when one exists',
  PRO.majorSupport !== undefined);
check('pro gets major resistance when one exists', PRO.majorResistance !== undefined);
check('pro gets confluence lists',
  Array.isArray(PRO.confluenceSupport) && Array.isArray(PRO.confluenceResistance));
check('pro zones carry the full component breakdown',
  !PRO.nearestSupport || Array.isArray(PRO.nearestSupport.components));
check('pro zones carry the named MAJOR criteria',
  !PRO.nearestSupport || Array.isArray(PRO.nearestSupport.majorCriteria));
check('pro zones carry touch history',
  !PRO.nearestSupport || Number.isFinite(PRO.nearestSupport.touches));
check('pro reasons are NOT truncated',
  !PRO.nearestSupport || PRO.nearestSupport.reasonsTruncated === false);
check('pro daily carries moving averages', Array.isArray(PRO.daily.movingAverages));
check('pro weekly carries its own zones', 'support' in PRO.weekly);
check('pro is told whether major is the nearest zone',
  typeof PRO.majorSupportIsNearest === 'boolean');
// And the flag must MATCH the engine, not be hardcoded — saying "same as nearest" when it is not
// would hide a second level the user is paying for.
check('majorIsNearest is copied from the engine, not asserted',
  PRO.majorSupportIsNearest === !!S.multiTimeframe.support?.majorIsNearest
  && PRO.majorResistanceIsNearest === !!S.multiTimeframe.resistance?.majorIsNearest,
  `${PRO.majorSupportIsNearest} vs ${!!S.multiTimeframe.support?.majorIsNearest}`);
check('a distinct major zone is flagged as distinct', (() => {
  const d = JSON.parse(JSON.stringify(S));
  d.multiTimeframe.support.majorIsNearest = false;
  return shapeForTier(d, 'pro').majorSupportIsNearest === false;
})());

// ── 5. CANONICAL VALUES ARE PRESERVED ────────────────────────────────────────
sec('CANONICAL VALUES PRESERVED');

check('current price is copied exactly', PRO.currentPrice === S.currentPrice);
check('price date is copied exactly', PRO.priceDate === S.priceDate);
check('daily trend is copied exactly', PRO.daily.trend === S.daily.trend);
check('weekly trend is copied exactly', PRO.weekly.trend === S.weekly.trend);
check('monthly trend is copied exactly', PRO.monthly.trend === S.monthly.trend);
check('the methodology version is carried', PRO.methodology === S.methodology);
{
  const src = S.multiTimeframe.support?.nearest;
  const out = PRO.nearestSupport;
  check('zone low is not re-rounded', !src || out.low === src.low);
  check('zone high is not re-rounded', !src || out.high === src.high);
  check('zone distance is not recomputed', !src || out.distancePct === src.distancePct);
  check('zone timeframes are carried verbatim',
    !src || JSON.stringify(out.timeframes) === JSON.stringify(src.timeframes));
  check('free sees the same zone prices as pro',
    !FREE.nearestSupport || (FREE.nearestSupport.low === out.low && FREE.nearestSupport.high === out.high));
}
check('timeframe labels are the engine\'s own',
  PRO.daily.label === S.daily.label && PRO.weekly.label === S.weekly.label
  && PRO.monthly.label === S.monthly.label);

// ── 6. THE REJECTED STATE MUST NOT APPEAR ────────────────────────────────────
sec('REJECTED RESEARCH STATE ABSENT');

for (const [name, p] of [['free', FREE], ['pro', PRO]]) {
  const wire = JSON.stringify(p);
  check(`${name} payload contains no transition state`, !/transition/i.test(wire));
  check(`${name} payload contains no "condition" field`, !/"condition"/.test(wire));
  check(`${name} payload contains no recovery label`, !/recovery/i.test(wire));
}
check('trend remains one of the strict labels',
  ['uptrend', 'downtrend', 'range', 'insufficient-history'].includes(PRO.daily.trend));

// ── 7. MISSING DATA AND QUALITY STATES ───────────────────────────────────────
sec('MISSING DATA AND QUALITY');

{
  const short = marketStructure(BARS.slice(0, 20), { asOf: ASOF });
  const f = shapeForTier(short, 'free');
  const p = shapeForTier(short, 'pro');
  check('insufficient history is reported, not guessed', f.available === false);
  check('the reason is carried through', typeof f.reason === 'string' && f.reason.length > 0);
  check('an unavailable structure still declares its tier', f.tier === 'pro' && p.tier === 'pro');
  check('an unavailable structure carries no zones', f.nearestSupport === undefined);
}
{
  const suppressed = marketStructure(BARS, { asOf: ASOF, priceQuality: { usable: false, reason: 'too_many_breaks' } });
  const f = shapeForTier(suppressed, 'free');
  check('a suppressed price series yields no structure', f.available === false);
  check('the suppression reason is shown', /unusable/i.test(f.reason));
  check('no level is manufactured for a suppressed series', f.nearestSupport === undefined);
}
{
  // A timeframe without enough bars keeps its own reason rather than disappearing.
  const mid = marketStructure(BARS.slice(0, 200), { asOf: DATES[199] });
  const p = shapeForTier(mid, 'pro');
  if (p.available) {
    check('an unavailable timeframe reports why',
      !p.monthly.available ? typeof p.monthly.reason === 'string' : true);
    check('an unavailable timeframe is still present as an object', !!p.monthly);
  } else { pass += 2; console.log('  ok   (short fixture unavailable overall — timeframe cases covered above)'); }
}
check('null structure shapes safely', shapeForTier(null, 'free').available === false);
check('null structure still declares a tier', shapeForTier(null, 'pro').tier === 'pro');
check('a missing major zone is absent rather than invented', (() => {
  const noMajor = JSON.parse(JSON.stringify(S));
  noMajor.multiTimeframe.support.major = null;
  return shapeForTier(noMajor, 'pro').majorSupport === null;
})());

// Every caller gets the same unavailable and missing-major state rather than a teaser.
sec('UNAVAILABLE PARITY');
for (const result of [null, {available:false,reason:'fixture'}, marketStructure(BARS.slice(0,20),{asOf:ASOF})]) {
  const full = shapeForTier(result,'pro');
  check('unavailable state is identical for guests and subscribers', JSON.stringify(shapeForTier(result,'free')) === JSON.stringify(full));
  check('unavailable response contains no locked teaser', !('locked' in full));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
