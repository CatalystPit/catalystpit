// PORTFOLIO ARITHMETIC. Pure: no database, no network, no prices of its own.
//
// Everything a portfolio page claims is a subtraction away from being wrong in a way the reader
// would act on, so the rules are stated here once and tested rather than spread through a
// component. The three that matter:
//
//  1. A TOTAL THAT OMITS A HOLDING IS NOT THE TOTAL. If any holding has no price, the sum of the
//     rest is a PARTIAL figure and must be labelled one. Quietly adding up the priced rows and
//     calling the result "Total value" understates a portfolio by however much the unpriced
//     holdings are worth, and the reader has no way to see it.
//
//  2. ABSENCE IS NOT ZERO. No price means no market value, no gain and no weight — null, rendered
//     as an em dash. A missing price is recoverable and visible; a zero is a claim that the holding
//     is worthless.
//
//  3. A PERCENTAGE NEEDS A DENOMINATOR THAT EXISTS. A holding with a zero cost basis (a gift, a
//     spin-off, a fully-written-down lot) has a gain in dollars and NO meaningful gain in percent.
//     Dividing anyway produces Infinity, which formats as "∞%" or, worse, as a number.
//
// Cost basis here is the average-cost method, which is what the user is asked to enter: one
// average purchase price per holding. It is NOT lot-level accounting, so it cannot and does not
// claim to compute realised gains or a tax basis — see mergePosition for what happens when the
// same ticker is added twice.

/** A finite number, or null. `Number('')` is 0 and `Number(null)` is 0, so this is not Number(). */
export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export const MAX_POSITIONS_PER_PORTFOLIO = 200;
export const MAX_PORTFOLIOS_FREE = 10;
export const MAX_PORTFOLIOS_PRO = MAX_PORTFOLIOS_FREE;
export const MAX_SHARES = 1e12;
export const MAX_PRICE = 1e9;

/**
 * Validate what a user typed into the add/edit form.
 *
 * ⚠️ REJECTED, NOT COERCED. `shares: 0` and `shares: -5` are not positions, and silently clamping
 * them to something plausible would store a holding the user did not describe. An average cost of
 * exactly 0 IS allowed — a gift or a spin-off really has one — and the percentage rules below are
 * what make that safe.
 *
 * @returns {{ ok: true, shares: number, avgCost: number } | { ok: false, error: string }}
 */
export function validatePosition({ shares, avgCost } = {}) {
  const s = num(shares);
  const c = num(avgCost);
  if (s === null) return { ok: false, error: 'Enter the number of shares.' };
  if (s <= 0) return { ok: false, error: 'Shares must be greater than zero. Short positions are not supported yet.' };
  if (s > MAX_SHARES) return { ok: false, error: 'That share count is implausibly large.' };
  if (c === null) return { ok: false, error: 'Enter your average cost per share.' };
  if (c < 0) return { ok: false, error: 'Average cost cannot be negative.' };
  if (c > MAX_PRICE) return { ok: false, error: 'That cost per share is implausibly large.' };
  return { ok: true, shares: s, avgCost: c };
}

/**
 * Adding a ticker that is already held: ONE position at the weighted average cost.
 *
 * ⚠️ WEIGHTED, NOT REPLACED AND NOT AVERAGED FLAT. Replacing the cost would throw away the first
 * purchase; averaging the two prices without weighting by size is only right when the lots are
 * equal, and is wrong by an amount that grows with how unequal they are. 10 at $100 plus 90 at $200
 * is $190, not $150.
 *
 * Exact to the precision of the inputs: (s1·c1 + s2·c2) / (s1 + s2).
 */
export function mergePosition(existing, added) {
  const s1 = num(existing?.shares) ?? 0;
  const c1 = num(existing?.avgCost) ?? 0;
  const s2 = num(added?.shares) ?? 0;
  const c2 = num(added?.avgCost) ?? 0;
  const shares = s1 + s2;
  if (shares <= 0) return { shares: 0, avgCost: 0 };
  return { shares, avgCost: (s1 * c1 + s2 * c2) / shares };
}

/**
 * One holding, valued.
 *
 * `price` is whatever the licensed pricing path produced for this ticker — null when it could not
 * price it. Everything derived from a null price is null, all the way up to the totals.
 *
 * @returns {{ ticker, shares, avgCost, costBasis, price, marketValue, unrealizedPL,
 *             unrealizedPct, priced: boolean }}
 */
export function valuePosition(position, price) {
  const shares = num(position?.shares) ?? 0;
  const avgCost = num(position?.avgCost) ?? 0;
  const p = num(price);
  const costBasis = shares * avgCost;
  const marketValue = p === null ? null : shares * p;
  const unrealizedPL = marketValue === null ? null : marketValue - costBasis;
  // ⚠️ A ZERO COST BASIS HAS NO PERCENTAGE. The dollar gain is still real and still shown.
  const unrealizedPct = (unrealizedPL === null || costBasis === 0) ? null : (unrealizedPL / costBasis) * 100;
  return {
    ticker: position?.ticker ?? null,
    shares,
    avgCost,
    costBasis,
    price: p,
    marketValue,
    unrealizedPL,
    unrealizedPct,
    priced: p !== null,
  };
}

/**
 * The portfolio, valued and totalled.
 *
 * ⚠️ `complete` IS THE LOAD-BEARING FIELD. It is true only when every holding could be priced.
 * When it is false, `marketValue`, `unrealizedPL` and `unrealizedPct` describe the priced subset
 * ONLY, `unpricedCount` says how many holdings are missing, and the UI is required to label the
 * figure as partial. `costBasis` is always complete, because it comes from what the user typed.
 *
 * ⚠️ WEIGHTS ARE OF THE PRICED SUBSET, and they still sum to 100%. There is no honest way to place
 * an unpriced holding in an allocation chart — its weight is unknown, not zero — so it is listed
 * without one and the chart says what share of the portfolio it is drawing.
 */
export function valuePortfolio(positions, priceByTicker = new Map()) {
  const get = (t) => (priceByTicker instanceof Map ? priceByTicker.get(t) : priceByTicker?.[t]);
  const rows = (Array.isArray(positions) ? positions : []).map((p) => valuePosition(p, get(p?.ticker)));

  const priced = rows.filter((r) => r.priced);
  const costBasis = rows.reduce((a, r) => a + r.costBasis, 0);
  const pricedCostBasis = priced.reduce((a, r) => a + r.costBasis, 0);
  const marketValue = priced.length ? priced.reduce((a, r) => a + r.marketValue, 0) : null;
  const unrealizedPL = marketValue === null ? null : marketValue - pricedCostBasis;
  const unrealizedPct = (unrealizedPL === null || pricedCostBasis === 0)
    ? null : (unrealizedPL / pricedCostBasis) * 100;

  const withWeights = rows.map((r) => ({
    ...r,
    weightPct: (r.marketValue === null || !marketValue) ? null : (r.marketValue / marketValue) * 100,
  }));

  return {
    rows: withWeights,
    totals: {
      positions: rows.length,
      costBasis,
      // The cost basis of the holdings the value figures actually cover, so a reader comparing
      // the two is comparing like with like.
      pricedCostBasis,
      marketValue,
      unrealizedPL,
      unrealizedPct,
      priced: priced.length,
      unpricedCount: rows.length - priced.length,
      complete: rows.length > 0 && priced.length === rows.length,
    },
  };
}

/**
 * Allocation by a grouping key — sector, or anything else a row carries.
 *
 * Unpriced holdings are excluded from the slices (no value, no slice) and reported separately, for
 * the same reason the totals are: a chart that silently drops a holding is a chart that lies about
 * concentration, which is the one thing an allocation view exists to show.
 */
export function allocationBy(rows, key = 'sector', { unknownLabel = 'Unclassified' } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const priced = list.filter((r) => r.marketValue !== null);
  const total = priced.reduce((a, r) => a + r.marketValue, 0);
  const by = new Map();
  for (const r of priced) {
    const k = (r?.[key] ?? '').toString().trim() || unknownLabel;
    by.set(k, (by.get(k) || 0) + r.marketValue);
  }
  const slices = [...by].map(([label, value]) => ({
    label, value, pct: total ? (value / total) * 100 : null,
  })).sort((a, b) => b.value - a.value);
  return {
    slices,
    total: total || null,
    coveredPositions: priced.length,
    omittedPositions: list.length - priced.length,
  };
}

/** `$1,234.56`, or an em dash. Never `$NaN`, never `$0.00` for an absent value. */
export function money(v, { digits = 2 } = {}) {
  const n = num(v);
  if (n === null) return '—';
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${n < 0 ? '-' : ''}$${abs}`;
}

/** `+12.4%` / `-3.0%` / `—`. A sign is always shown for a non-zero value. */
export function pct(v, { digits = 2 } = {}) {
  const n = num(v);
  if (n === null) return '—';
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

/** `+$1,200.00` / `-$340.00` / `—`. */
export function signedMoney(v, { digits = 2 } = {}) {
  const n = num(v);
  if (n === null) return '—';
  return `${n > 0 ? '+' : n < 0 ? '-' : ''}${money(Math.abs(n), { digits })}`;
}

export function portfolioLimitFor() {
  return MAX_PORTFOLIOS_FREE;
}

/**
 * The freshness sentence for a set of priced rows.
 *
 * ⚠️ THE WEAKEST SOURCE IN THE SET DECIDES THE LABEL, because a reader reads one label over one
 * table. A portfolio holding one real-time print and nine previous-session closes is not a
 * real-time portfolio, and saying so would be the most misleading thing on the page.
 */
export function freshnessLabel(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r?.priced);
  if (!list.length) return { level: 'none', label: 'No prices available' };
  const levels = new Set(list.map((r) => r.freshness || 'eod'));
  if (levels.has('eod')) {
    return { level: 'eod', label: 'Last completed session’s close' };
  }
  if (levels.has('delayed')) {
    const mins = list.map((r) => num(r.delayMinutes)).filter((m) => m !== null);
    const worst = mins.length ? Math.max(...mins) : null;
    return { level: 'delayed', label: worst ? `Delayed ${worst} minutes` : 'Delayed prices' };
  }
  return { level: 'realtime', label: 'Real-time prices' };
}


// Portfolio concentration and open-position gain/loss leaders. Only the priced subset has weights
// and P/L. No use of percentage returns as dollar contributions.
export function portfolioInsights(rows) {
  const list=Array.isArray(rows)?rows:[];
  const priced=list.filter(r=>Number.isFinite(r.marketValue)&&Number.isFinite(r.unrealizedPL));
  const weights=priced.filter(r=>Number.isFinite(r.weightPct)).sort((a,b)=>b.weightPct-a.weightPct);
  return {priced:priced.length,missing:list.length-priced.length,
    winners:priced.filter(r=>r.unrealizedPL>0).length,losers:priced.filter(r=>r.unrealizedPL<0).length,
    flat:priced.filter(r=>r.unrealizedPL===0).length,
    largest:weights[0]||null,topFive:weights.length?weights.slice(0,5).reduce((n,r)=>n+r.weightPct,0):null,
    gainers:priced.filter(r=>r.unrealizedPL>0).sort((a,b)=>b.unrealizedPL-a.unrealizedPL).slice(0,5),
    decliners:priced.filter(r=>r.unrealizedPL<0).sort((a,b)=>a.unrealizedPL-b.unrealizedPL).slice(0,5)};
}

// Hypothetical price-only history of CURRENT shares, not actual performance. Every holding plus
// SPY must have validated data. All lines have identical observed dates; no forward filling,
// dropping holdings, dividends, transactions, cost-basis normalization or claimed realized P/L.
export function portfolioBackcast(positions,histories,benchmark='SPY') {
  const empty=(reason,missing=[])=>({available:false,reason,missing,points:[]});
  if(!positions.length)return empty('No open positions');
  if(positions.some(p=>!p.ticker||!Number.isFinite(p.shares)||p.shares<=0)||new Set(positions.map(p=>p.ticker)).size!==positions.length)
    return empty('Invalid position quantities');
  const symbols=[...new Set([...positions.map(p=>p.ticker),benchmark])];
  const by=new Map(histories.map(h=>[h.symbol,h]));
  const missing=symbols.filter(t=>!by.get(t)?.available);
  if(missing.length)return empty('Verified daily history unavailable for one or more securities',missing);
  const maps=new Map(symbols.map(t=>[t,new Map(by.get(t).bars.map(b=>[b.time,b.close]))]));
  const dates=[...maps.get(benchmark).keys()].filter(d=>symbols.every(t=>Number.isFinite(maps.get(t).get(d))&&maps.get(t).get(d)>0)).sort();
  if(dates.length<2)return empty('Insufficient common completed trading sessions');
  const values=dates.map(time=>({time,value:valuePortfolio(positions,new Map(positions.map(p=>[p.ticker,maps.get(p.ticker).get(time)]))).totals.marketValue,
    benchmark:maps.get(benchmark).get(time)}));
  const first=values[0];
  if(!(first.value>0&&first.benchmark>0))return empty('Invalid initial valuation');
  const points=values.map(p=>({time:p.time,portfolio:(p.value/first.value-1)*100,benchmark:(p.benchmark/first.benchmark-1)*100}));
  if(points.some(p=>!Number.isFinite(p.portfolio)||!Number.isFinite(p.benchmark)))return empty('Invalid price history');
  const last=points.at(-1);
  return {available:true,points,from:dates[0],to:dates.at(-1),sessions:dates.length,portfolioChange:last.portfolio,benchmarkChange:last.benchmark,benchmark,risk:portfolioHistoryRisk(points)};
}


// Price-only, observed high-to-trough decline, not a risk forecast or actual account performance.
export function portfolioHistoryRisk(points){
  if(!Array.isArray(points)||points.length<2||points.some(p=>![p.portfolio,p.benchmark].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>-100)))return null;
  function drawdown(key){let peak=1,worst=0;for(const p of points){const level=1+p[key]/100;peak=Math.max(peak,level);worst=Math.min(worst,(level/peak-1)*100);}return worst;}
  return {portfolioDrawdown:drawdown('portfolio'),benchmarkDrawdown:drawdown('benchmark'),relativeReturn:points.at(-1).portfolio-points.at(-1).benchmark};
}
// Contributions recorded by the user only: no inferred historical transactions or income.
export function validateActivity(input,position=null,today=new Date().toISOString().slice(0,10)){
  const {kind,ticker,date,requestId}=input||{};
  if(!['buy','sale','dividend'].includes(kind)||typeof ticker!=='string'||!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(ticker)||typeof requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(requestId))return {ok:false,error:'Invalid transaction details'};
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||date>today)return {ok:false,error:'Enter a valid date, not in the future'};
  if(kind==='dividend'){const amount=num(input.amount);return amount!==null&&amount>0&&amount<=1e15?{ok:true,kind,ticker,date,requestId,amount}:{ok:false,error:'Enter the total cash dividend received'};}
  if(kind==='buy'){const v=validatePosition({shares:input.shares,avgCost:input.price});if(!v.ok||v.avgCost<=0)return {ok:false,error:'Enter positive shares and purchase price'};return {ok:true,kind,ticker,date,requestId,shares:v.shares,price:v.avgCost,amount:valuePosition({ticker,shares:v.shares,avgCost:v.avgCost},v.avgCost).marketValue};}
  if(!position||position.ticker!==ticker)return {ok:false,error:'Select a currently held position'};
  const v=validatePosition({shares:input.shares,avgCost:input.price});if(!v.ok||v.avgCost<=0||v.shares>position.shares)return {ok:false,error:'Enter a positive sale price and shares no greater than your holding'};
  const valued=valuePosition({ticker,shares:v.shares,avgCost:position.avgCost},v.avgCost);
  return {ok:true,kind,ticker,date,requestId,shares:v.shares,price:v.avgCost,amount:valued.marketValue,costBasis:valued.costBasis,realized:valued.unrealizedPL};
}
export function activitySummary(rows){
  const sales=(rows||[]).filter(r=>r.kind==='sale'&&Number.isFinite(r.realized));const dividends=(rows||[]).filter(r=>r.kind==='dividend'&&Number.isFinite(r.amount));
  return {buys:(rows||[]).filter(r=>r.kind==='buy').length,sales:sales.length,dividends:dividends.length,realized:sales.length?sales.reduce((t,r)=>t+r.realized,0):null,dividendCash:dividends.length?dividends.reduce((t,r)=>t+r.amount,0):null};
}
