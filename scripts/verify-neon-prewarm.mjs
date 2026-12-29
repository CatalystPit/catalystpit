import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POPULAR_TICKERS } from '../src/lib/popular-tickers.mjs';
import { tickerWarmPlan, runTickerWarmPlan, WARM_BATCH } from '../src/lib/market/prewarm-plan.mjs';
import { GET as prewarmRoute } from '../src/app/api/cron/prewarm-tickers/route.js';

const at = (h, m = 0) => Date.UTC(2026, 11, 29, h, m);
const crons = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).crons;
assert.equal(crons.filter(x => x.path === '/api/cron/prewarm-tickers').length, 1);
assert.equal(crons.find(x => x.path === '/api/cron/prewarm-tickers').schedule, '*/15 13-20 * * 1-5');
assert.equal(crons.filter(x => x.path === '/api/cron/prewarm-tickers?history=1').length, 1);
assert.equal(crons.find(x => x.path === '/api/cron/prewarm-tickers?history=1').schedule, '0 */4 * * *');
assert.equal(new Set(POPULAR_TICKERS).size, POPULAR_TICKERS.length);
assert.ok(POPULAR_TICKERS.length <= 120, 'do not silently drop history coverage as universe grows');

const count = new Map();
let dailyNew = 0;
for (let h = 0; h < 24; h += 4) {
  const plan = tickerWarmPlan(POPULAR_TICKERS, at(h), true);
  assert.equal(plan.steps.length, WARM_BATCH);
  assert.ok(plan.steps.every(x => x.paths.length <= 4));
  assert.ok(plan.steps.every(x => x.paths.every(p => !p.path.includes('chart-intraday'))));
  for (const t of plan.history) count.set(t, (count.get(t) || 0) + 1);
  dailyNew += plan.steps.reduce((n, s) => n + s.paths.length, 0);
  const oldWindow = (Math.floor(at(h) / 900000) * 20) % POPULAR_TICKERS.length;
  assert.equal(plan.start, oldWindow);
  for (let i = 0; i < WARM_BATCH; i++) {
    assert.equal(plan.steps[i].ticker, POPULAR_TICKERS[(oldWindow + i) % POPULAR_TICKERS.length]);
  }
}
assert.equal(count.size, POPULAR_TICKERS.length);
assert.ok([...count.values()].every(n => n === 2), 'every ticker covered twice');
assert.equal(dailyNew, 6 * 40 + 2 * POPULAR_TICKERS.length);

let marketCalls = 0;
for (let h = 13; h <= 20; h++) for (let m = 0; m < 60; m += 15) {
  const plan = tickerWarmPlan(POPULAR_TICKERS, at(h, m), false);
  assert.equal(plan.history.length, 0);
  assert.ok(plan.steps.every(s => s.paths.length === 2 && s.paths.some(p => p.kind === 'ticker') && s.paths.some(p => p.kind === 'earnings')));
  marketCalls += plan.steps.reduce((n, s) => n + s.paths.length, 0);
}
assert.equal(marketCalls, 32 * 40);
const oldWeekly = (32 * 5 + 6 * 7) * 20 * 4;
const newWeekly = marketCalls * 5 + dailyNew * 7;
const oldChartCalls = oldWeekly / 4;
const newChartCalls = POPULAR_TICKERS.length * 2 * 7;
assert.ok(newWeekly < oldWeekly);
assert.ok(newChartCalls < oldChartCalls);
assert.deepEqual(tickerWarmPlan([], at(0), true), { start: 0, steps: [], history: [] });
const odd = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
assert.deepEqual([0, 4, 8].flatMap(h => tickerWarmPlan(odd, at(h), true).history), odd);

// Run the same shipped executor with mocked fetches; no database/vendor traffic or sleep.
const plan = tickerWarmPlan(POPULAR_TICKERS, at(0), true);
const target = plan.steps[0].paths.find(p => p.kind === 'history').ticker;
const target2 = plan.steps[1].paths.find(p => p.kind === 'history').ticker;
const target3 = plan.steps[2].paths.find(p => p.kind === 'history').ticker;
let active = 0, peak = 0, pauses = 0, seen = 0;
const observed = await runTickerWarmPlan('https://example.invalid', plan, {
  pause: async ms => { assert.equal(ms, 6000); pauses++; },
  fetchImpl: async (url, opts) => {
    assert.equal(opts.cache, 'no-store');
    assert.ok(opts.signal instanceof AbortSignal);
    assert.ok(!url.includes('chart-intraday'));
    active++; peak = Math.max(peak, active); seen++;
    await Promise.resolve(); active--;
    const u = new URL(url);
    if (u.pathname === '/api/chart-daily') {
      const ticker = u.searchParams.get('ticker');
      if (ticker === target) return Response.json({ticker, range: '3M', count: 0, error: 'data_unavailable'});
      if (ticker === target2) return Response.json({ticker, range: '3M', count: 20, meta: {providerStale: true}});
      if (ticker === target3) return Response.json({ticker: 'WRONG', range: '3M', count: 20});
      return Response.json({ticker, range: '3M', count: 20, meta: {providerStale: false}});
    }
    if (u.pathname === '/api/ticker' && u.searchParams.get('symbol') === plan.steps[0].ticker) throw Error('network');
    if (u.pathname === '/api/earnings' && u.searchParams.get('ticker') === plan.steps[1].ticker) return new Response('', {status: 503});
    return Response.json({ok: true});
  },
});
assert.equal(peak, 4);
assert.equal(pauses, 19);
assert.equal(seen, observed.requests);
assert.equal(observed.warmed, 18);
assert.equal(observed.historyWarmed, plan.history.length - 3);
assert.equal(observed.failures.length, 5);
assert.equal((await prewarmRoute(new Request('https://example.invalid/api/cron/prewarm-tickers'))).status, 401);
assert.equal((await prewarmRoute(new Request('https://example.invalid/api/cron/prewarm-tickers', {headers: {authorization: 'Bearer undefined'}}))).status, 401);

// Execute the actual authorized route for each scheduled URL with a fixed clock and mocked
// external requests. No real Vercel, KV, Tiingo, SEC, or Postgres access occurs in this fixture.
const originals = { fetch: globalThis.fetch, timeout: globalThis.setTimeout, now: Date.now, log: console.log };
try {
  Date.now = () => at(16);
  globalThis.setTimeout = callback => { callback(); return 0; };
  console.log = () => {};
  globalThis.fetch = async url => {
    const u = new URL(url);
    assert.equal(u.origin, 'https://example.invalid');
    if (u.pathname === '/api/chart-daily') {
      return Response.json({ticker: u.searchParams.get('ticker'), range: '3M', count: 60});
    }
    assert.ok(['/api/ticker', '/api/earnings'].includes(u.pathname));
    return Response.json({ok: true});
  };
  const headers = {'x-vercel-cron': '1'};
  const market = await (await prewarmRoute(new Request('https://example.invalid/api/cron/prewarm-tickers', {headers}))).json();
  assert.equal(market.historyBatch, 0);
  assert.equal(market.requests, 40);
  assert.equal(market.warmed, 20);
  const history = await (await prewarmRoute(new Request('https://example.invalid/api/cron/prewarm-tickers?history=1', {headers}))).json();
  assert.equal(history.historyBatch, tickerWarmPlan(POPULAR_TICKERS, at(16), true).history.length);
  assert.equal(history.historyWarmed, history.historyBatch);
  assert.equal(history.requests, 40 + history.historyBatch);
  assert.equal(history.warmed, 20);
} finally {
  globalThis.fetch = originals.fetch;
  globalThis.setTimeout = originals.timeout;
  Date.now = originals.now;
  console.log = originals.log;
}
console.log(`PASS: ${POPULAR_TICKERS.length} symbols twice/day; ${oldWeekly} -> ${newWeekly} weekly scheduled rotating warm requests; daily-chart ${oldChartCalls} -> ${newChartCalls}; no extra cron or network test calls.`);
