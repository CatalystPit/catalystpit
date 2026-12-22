// PORTFOLIO ARITHMETIC: the four ways a portfolio page lies without anyone noticing.
//
//   1. It sums the holdings it could price and calls that "Total value".
//   2. It turns a missing price into $0.00, so a holding appears worthless.
//   3. It divides by a zero cost basis and prints Infinity, or a number.
//   4. It averages two purchase prices without weighting them by size.
//
// Every assertion here is about a figure a reader would act on. The money and percentage formatters
// are included because "$NaN" and "+0.00%" are the visible end of defects 2 and 3.
//
//   node scripts/verify-portfolio-math.mjs
//   node scripts/verify-portfolio-math.mjs --mutate=<hook>
import {
  num, validatePosition, mergePosition, valuePosition, valuePortfolio, allocationBy,
  money, pct, signedMoney, portfolioLimitFor, freshnessLabel,
  MAX_PORTFOLIOS_FREE, MAX_PORTFOLIOS_PRO,
} from '../src/lib/portfolio/portfolio-math.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
const near = (a, b, eps = 1e-6) => typeof a === 'number' && Math.abs(a - b) < eps;

console.log('— 1. one holding —');
{
  const v = valuePosition({ ticker: 'AAPL', shares: 10, avgCost: 150 }, 200);
  ok('cost basis is shares x average cost', near(v.costBasis, 1500));
  ok('market value is shares x price', near(v.marketValue, 2000));
  ok('unrealised gain is the difference', near(v.unrealizedPL, 500));
  ok('and as a percentage of what was paid', near(v.unrealizedPct, 100 / 3), String(v.unrealizedPct));
  const loss = valuePosition({ ticker: 'X', shares: 4, avgCost: 50 }, 25);
  ok('a loss is negative in dollars', near(loss.unrealizedPL, -100));
  ok('…and in percent', near(loss.unrealizedPct, -50));
  const frac = valuePosition({ ticker: 'F', shares: 0.5, avgCost: 10 }, 12);
  ok('fractional shares work', near(frac.costBasis, 5) && near(frac.marketValue, 6));
}

console.log('— 2. a missing price is missing, not zero —');
{
  const v = valuePosition({ ticker: 'NOPX', shares: 10, avgCost: 150 }, null);
  ok('market value is null', v.marketValue === (mut('zeroprice') ? 0 : null));
  ok('the gain is null, not minus the whole basis', v.unrealizedPL === null);
  ok('the percentage is null', v.unrealizedPct === null);
  ok('the holding reports itself unpriced', v.priced === false);
  ok('the cost basis survives — it came from the user', near(v.costBasis, 1500));
  for (const bad of ['', 'n/a', undefined, NaN, 'abc']) {
    ok(`a price of ${JSON.stringify(bad)} is treated as absent`, valuePosition({ shares: 1, avgCost: 1 }, bad).marketValue === null);
  }
  ok('a price of 0 is a real price, not an absence', valuePosition({ shares: 2, avgCost: 1 }, 0).marketValue === 0);
}

console.log('— 3. a total that omits a holding says so —');
{
  const positions = [
    { ticker: 'AAPL', shares: 10, avgCost: 100 },
    { ticker: 'MSFT', shares: 5, avgCost: 200 },
    { ticker: 'DARK', shares: 100, avgCost: 3 },
  ];
  const priced = new Map([['AAPL', 200], ['MSFT', 300]]);
  const { rows, totals } = valuePortfolio(positions, priced);
  ok('the cost basis is complete — every number came from the user', near(totals.costBasis, 1000 + 1000 + 300));
  ok('the value covers only the priced holdings', near(totals.marketValue, 2000 + 1500));
  ok('the portfolio reports itself INCOMPLETE',
    totals.complete === (mut('silentpartial') ? true : false));
  ok('…and says how many holdings are missing', totals.unpricedCount === 1);
  ok('…and how many it covered', totals.priced === 2);
  // ⚠️ THE GAIN IS AGAINST THE BASIS OF THE SAME HOLDINGS. Comparing a priced-subset value to the
  // FULL cost basis is the subtlest form of this bug: it reports a loss of exactly the unpriced
  // holding's cost. Here that would be -$300 instead of +$1,500.
  ok('the gain compares value to the basis of the rows it covers', near(totals.unrealizedPL, 1500),
    String(totals.unrealizedPL));
  ok('the covered basis is published so the two can be compared', near(totals.pricedCostBasis, 2000));
  ok('the percentage uses the covered basis', near(totals.unrealizedPct, 75));

  const all = valuePortfolio(positions, new Map([['AAPL', 200], ['MSFT', 300], ['DARK', 4]]));
  ok('a fully priced portfolio reports itself complete', all.totals.complete === true);
  ok('…and its gain uses the whole basis',
    near(all.totals.unrealizedPL, (2000 + 1500 + 400) - 2300));
  const none = valuePortfolio(positions, new Map());
  ok('a portfolio with no prices has a null value, not 0', none.totals.marketValue === null);
  ok('…and is not described as complete', none.totals.complete === false);
  ok('an empty portfolio is not complete either', valuePortfolio([], new Map()).totals.complete === false);
  ok('an empty portfolio has a zero basis and a null value',
    valuePortfolio([]).totals.costBasis === 0 && valuePortfolio([]).totals.marketValue === null);
  ok('rubbish input does not throw', valuePortfolio(null).totals.positions === 0);
}

console.log('— 4. a percentage needs a denominator that exists —');
{
  const gift = valuePosition({ ticker: 'GIFT', shares: 10, avgCost: 0 }, 50);
  ok('a zero-cost holding has a dollar gain', near(gift.unrealizedPL, 500));
  ok('…and NO percentage', gift.unrealizedPct === (mut('divzero') ? Infinity : null));
  ok('…which is not Infinity and not NaN',
    gift.unrealizedPct === null || Number.isFinite(gift.unrealizedPct));
  const pf = valuePortfolio([{ ticker: 'GIFT', shares: 10, avgCost: 0 }], new Map([['GIFT', 50]]));
  ok('a portfolio whose whole basis is zero has no percentage', pf.totals.unrealizedPct === null);
  ok('…but still has a dollar gain', near(pf.totals.unrealizedPL, 500));
}

console.log('— 5. weights —');
{
  const { rows } = valuePortfolio([
    { ticker: 'A', shares: 1, avgCost: 1 },
    { ticker: 'B', shares: 1, avgCost: 1 },
    { ticker: 'C', shares: 1, avgCost: 1 },
  ], new Map([['A', 50], ['B', 30], ['C', 20]]));
  ok('weights are share of market value', near(rows[0].weightPct, 50) && near(rows[1].weightPct, 30));
  ok('weights sum to 100', near(rows.reduce((a, r) => a + r.weightPct, 0), 100));
  const mixed = valuePortfolio([
    { ticker: 'A', shares: 1, avgCost: 1 },
    { ticker: 'Z', shares: 1, avgCost: 1 },
  ], new Map([['A', 10]]));
  ok('an unpriced holding has NO weight', mixed.rows[1].weightPct === null);
  ok('…and the priced ones still sum to 100 among themselves', near(mixed.rows[0].weightPct, 100));
}

console.log('— 6. allocation —');
{
  const rows = [
    { ticker: 'A', marketValue: 600, sector: 'Technology' },
    { ticker: 'B', marketValue: 300, sector: 'Technology' },
    { ticker: 'C', marketValue: 100, sector: 'Energy' },
    { ticker: 'D', marketValue: null, sector: 'Energy' },
    { ticker: 'E', marketValue: 100, sector: '' },
  ];
  const a = allocationBy(rows, 'sector');
  ok('slices are grouped and summed', a.slices[0].label === 'Technology' && near(a.slices[0].value, 900));
  ok('slices are ordered largest first', a.slices[0].value >= a.slices[1].value);
  ok('a blank group is labelled, not dropped', a.slices.some((s) => s.label === 'Unclassified'));
  ok('percentages are of the drawn total', near(a.slices[0].pct, 81.818181, 1e-4), String(a.slices[0].pct));
  ok('an unpriced holding is omitted from the slices', near(a.total, 1100));
  ok('…and reported as omitted', a.omittedPositions === 1 && a.coveredPositions === 4);
  ok('an empty set has a null total rather than 0', allocationBy([]).total === null);
}

console.log('— 7. two lots of one ticker merge at a WEIGHTED average —');
{
  const m = mergePosition({ shares: 10, avgCost: 100 }, { shares: 90, avgCost: 200 });
  ok('shares add', near(m.shares, 100));
  ok('the cost is weighted by size, not averaged flat',
    near(m.avgCost, mut('flatmerge') ? 150 : 190), String(m.avgCost));
  const equal = mergePosition({ shares: 5, avgCost: 10 }, { shares: 5, avgCost: 20 });
  ok('equal lots average to the midpoint', near(equal.avgCost, 15));
  ok('adding to nothing is the new lot', near(mergePosition(null, { shares: 3, avgCost: 7 }).avgCost, 7));
  ok('the merged basis equals the sum of the two bases',
    near(m.shares * m.avgCost, 10 * 100 + 90 * 200));
}

console.log('— 8. what a user may type —');
{
  ok('a normal position is accepted', validatePosition({ shares: '10', avgCost: '150.25' }).ok === true);
  ok('commas and a dollar sign are tolerated', validatePosition({ shares: '1,000', avgCost: '$12.50' }).shares === 1000);
  for (const bad of [0, -1, '-5']) {
    const r = validatePosition({ shares: bad, avgCost: 10 });
    ok(`shares ${JSON.stringify(bad)} is rejected, not clamped`, r.ok === (mut('clampshares') ? true : false));
    if (!mut('clampshares')) ok(`…with a reason a user can act on`, /greater than zero/i.test(r.error));
  }
  ok('a missing share count is rejected', validatePosition({ avgCost: 10 }).ok === false);
  ok('a missing cost is rejected', validatePosition({ shares: 10 }).ok === false);
  ok('a negative cost is rejected', validatePosition({ shares: 10, avgCost: -1 }).ok === false);
  ok('a ZERO cost is allowed — a gift or a spin-off has one',
    validatePosition({ shares: 10, avgCost: 0 }).ok === true);
  ok('an implausible share count is rejected', validatePosition({ shares: 1e15, avgCost: 1 }).ok === false);
  ok('rubbish is rejected', validatePosition({ shares: 'abc', avgCost: 'xyz' }).ok === false);
  ok('nothing at all is rejected', validatePosition().ok === false);
}

console.log('— 9. formatting is where absence becomes visible —');
{
  ok('money formats', money(1234.5) === '$1,234.50');
  ok('a negative is signed before the symbol', money(-99) === '-$99.00');
  ok('absent money is an em dash, never $0.00', money(null) === '—' && money(undefined) === '—' && money(NaN) === '—');
  ok('zero money is zero', money(0) === '$0.00');
  ok('a percentage carries its sign', pct(12.345) === '+12.35%' && pct(-1) === '-1.00%');
  ok('absent percentage is an em dash', pct(null) === '—');
  ok('zero percent has no sign', pct(0) === '0.00%');
  ok('signed money', signedMoney(500) === '+$500.00' && signedMoney(-500) === '-$500.00');
  ok('absent signed money is an em dash', signedMoney(null) === '—');
  ok('no formatter ever emits NaN or Infinity',
    ![money(Infinity), pct(Infinity), signedMoney(-Infinity), money('x')].some((s) => /NaN|Infinity/.test(s)));
}

console.log('— 10. the tier gate, and the freshness sentence —');
{
  ok('a free reader gets a real portfolio', portfolioLimitFor('free') === MAX_PORTFOLIOS_FREE && MAX_PORTFOLIOS_FREE >= 1);
  ok('Pro has the same portfolio capacity as free (ad-free only)', portfolioLimitFor('pro') === MAX_PORTFOLIOS_PRO && MAX_PORTFOLIOS_PRO === MAX_PORTFOLIOS_FREE);
  ok('elite is at least Pro', portfolioLimitFor('elite') >= MAX_PORTFOLIOS_PRO);
  ok('an unknown tier is treated as free', portfolioLimitFor(undefined) === MAX_PORTFOLIOS_FREE);

  // ⚠️ THE WEAKEST SOURCE DECIDES THE LABEL. One real-time print among nine settled closes is not
  // a real-time portfolio, and one label sits over one table.
  const mixed = [{ priced: true, freshness: 'realtime' }, { priced: true, freshness: 'eod' }];
  ok('a mixed set is labelled by its weakest row',
    freshnessLabel(mixed).level === (mut('bestfreshness') ? 'realtime' : 'eod'));
  ok('all real-time says real-time',
    freshnessLabel([{ priced: true, freshness: 'realtime' }]).level === 'realtime');
  ok('delayed reports the worst delay',
    freshnessLabel([{ priced: true, freshness: 'delayed', delayMinutes: 15 },
      { priced: true, freshness: 'delayed', delayMinutes: 20 }]).label === 'Delayed 20 minutes');
  ok('nothing priced says so', freshnessLabel([{ priced: false }]).level === 'none');
  ok('an unknown freshness is treated as settled, not live',
    freshnessLabel([{ priced: true, freshness: null }]).level === 'eod');
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);

