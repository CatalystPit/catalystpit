// A prewarm is optional background work; the public APIs still own all data and freshness rules.
// Reuse the existing 4-hour cron for completed-session history instead of querying Postgres every
// 15 minutes. The signed-out cron cannot warm /api/chart-intraday (it requires a user session).
// Do not relax that entitlement gate or add a paid cache, cron, or database branch to fix it.
export const WARM_BATCH = 20;
const SLOT_MS = 15 * 60 * 1000;
const HISTORY_BUCKETS = 3; // six 4-hour ticks/day: every ticker is attempted twice per UTC day
const MAX_HISTORY_PER_STEP = 2;

export function tickerWarmPlan(tickers, now, includeHistory = false) {
  if (!tickers.length) return { start: 0, steps: [], history: [] };
  const start = (Math.floor(now / SLOT_MS) * WARM_BATCH) % tickers.length;
  const symbols = Array.from({ length: Math.min(WARM_BATCH, tickers.length) },
    (_, i) => tickers[(start + i) % tickers.length]);
  const bucket = Math.floor(new Date(now).getUTCHours() / 4) % HISTORY_BUCKETS;
  const lo = Math.floor(bucket * tickers.length / HISTORY_BUCKETS);
  const hi = Math.floor((bucket + 1) * tickers.length / HISTORY_BUCKETS);
  const history = includeHistory ? tickers.slice(lo, hi) : [];
  // Keep the original 4-call/step concurrency ceiling, including two public cache warmups.
  // The release fixture checks capacity against the actual configured ticker list.
  if (history.length > WARM_BATCH * MAX_HISTORY_PER_STEP) {
    throw new Error('history prewarm universe exceeds 120 ticker capacity');
  }
  const steps = Array.from({ length: Math.max(symbols.length, Math.ceil(history.length / MAX_HISTORY_PER_STEP)) }, (_, i) => {
    const ticker = symbols[i];
    const paths = ticker ? [
      { kind: 'ticker', ticker, path: `/api/ticker?symbol=${encodeURIComponent(ticker)}` },
      { kind: 'earnings', ticker, path: `/api/earnings?ticker=${encodeURIComponent(ticker)}` },
    ] : [];
    for (const s of history.slice(i * MAX_HISTORY_PER_STEP, (i + 1) * MAX_HISTORY_PER_STEP)) {
      paths.push({ kind: 'history', ticker: s, path: `/api/chart-daily?ticker=${encodeURIComponent(s)}&range=3M` });
    }
    return { ticker, paths };
  });
  return { start, steps, history };
}

// Actual production execution is injectable so the fixture tests this code, not a second copy.
// A single failed request must not stop the other tickers or change the public response paths.
export async function runTickerWarmPlan(base, plan, {
  fetchImpl = fetch, pause = (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  gapMs = 6000, timeoutMs = 8000,
} = {}) {
  let warmed = 0, historyWarmed = 0, requests = 0;
  const failures = [];
  for (let i = 0; i < plan.steps.length; i++) {
    const { ticker, paths } = plan.steps[i];
    requests += paths.length;
    const results = await Promise.all(paths.map(async task => {
      try {
        const r = await fetchImpl(`${base}${task.path}`, {
          cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
        });
        if (!r.ok) return { ...task, ok: false, status: r.status };
        // chart-daily returns a well-formed 200 even for unavailable history. Do not count that
        // as a successful warm. No chart response is stored or served by this scheduler.
        if (task.kind === 'history') {
          const body = await r.json();
          if (body?.ticker !== task.ticker || body?.range !== '3M' || body?.error ||
              !Number.isInteger(body?.count) || body.count <= 0 || body?.meta?.providerStale) {
            return { ...task, ok: false, status: 'history-unavailable' };
          }
        }
        return { ...task, ok: true };
      } catch { return { ...task, ok: false, status: 'request-failed' }; }
    }));
    if (ticker && results.filter(r => r.kind !== 'history').every(r => r.ok)) warmed++;
    historyWarmed += results.filter(r => r.kind === 'history' && r.ok).length;
    failures.push(...results.filter(r => !r.ok).map(({kind, ticker, status}) => ({kind, ticker, status})));
    if (i + 1 < plan.steps.length) await pause(gapMs);
  }
  return { warmed, historyWarmed, requests, failures };
}
