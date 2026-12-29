import { POPULAR_TICKERS } from '../../../../lib/popular-tickers.mjs';
import { tickerWarmPlan, runTickerWarmPlan } from '../../../../lib/market/prewarm-plan.mjs';

export const runtime = 'nodejs';
export const maxDuration = 300;
const CRON_SECRET = process.env.CRON_SECRET;

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  if (!isVercelCron && (!CRON_SECRET || request.headers.get('authorization') !== `Bearer ${CRON_SECRET}`)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const t0 = Date.now();
  // The pre-existing 4-hour job opts into completed-session history; the 15-minute market job
  // still warms profiles/earnings using the same rotating ticker window. Chart access, EOD append,
  // licensed provider policy, and all public routes remain untouched.
  const plan = tickerWarmPlan(POPULAR_TICKERS, t0, url.searchParams.get('history') === '1');
  const result = await runTickerWarmPlan(url.origin, plan);
  const seconds = Math.round((Date.now() - t0) / 1000);
  const summary = {
    ...result, batch: plan.steps.filter(step => step.ticker).length,
    historyBatch: plan.history.length, total: POPULAR_TICKERS.length, windowStart: plan.start, seconds,
  };
  console.log(`[prewarm-tickers] ${JSON.stringify(summary)}`);
  return Response.json(summary);
}

