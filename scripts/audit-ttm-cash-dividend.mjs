import { neon } from '@neondatabase/serverless';
import { getDailyBars } from '../src/lib/market/tiingo.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
import { trailingCashDividend, trailingDividendWindow } from '../src/lib/ttm-cash-dividend.mjs';

const day = 86_400_000;
const prior = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') - n * day).toISOString().slice(0, 10);

async function audit(ticker, asOf) {
  const window = trailingDividendWindow(asOf);
  if (!window) throw new Error('invalid audit window ' + asOf);
  const from400 = prior(asOf, 400);
  const result = await getDailyBars(ticker, { from: from400, to: asOf });
  if (!result.ok) throw new Error(ticker + ' Tiingo daily bars unavailable: ' + (result.reason || 'unknown'));
  const exact = trailingCashDividend(result, asOf);
  if (exact == null) throw new Error(ticker + ' does not establish a complete exact TTM interval');
  const legacy = result.bars.reduce((sum, bar) => sum + (bar.divCash > 0 ? bar.divCash : 0), 0);
  return {
    ticker,
    asOf,
    exact,
    legacy400DayRawSum: +legacy.toFixed(6),
    overstatement: +(legacy - exact).toFixed(6),
    splitEvents: result.bars.filter(bar => bar.splitFactor !== 1)
      .map(bar => ({ date: bar.time, factor: bar.splitFactor })),
    dividendEventsInFetch: result.bars.filter(bar => bar.divCash > 0).length,
  };
}

if (!process.env.DATABASE_URL_READONLY) throw new Error('DATABASE_URL_READONLY required');
const sql = neon(process.env.DATABASE_URL_READONLY);
const [stored] = await sql.query(`
  select count(*)::int total_rows,
         count(*) filter (where annual_dividend is not null)::int stored_values,
         count(*) filter (where annual_dividend > 0)::int stored_positive,
         min(updated_at)::text first_refresh,
         max(updated_at)::text last_refresh
    from screener_meta`);

// AAPL is the current production-window check. WMT's fixed 2024 window proves
// a real 3-for-1 split is translated to the end-date share basis.
const samples = [
  await audit('AAPL', lastCompletedSession()),
  await audit('WMT', '2024-03-01'),
];
if (!samples[1].splitEvents.some(event => event.factor === 3)) {
  throw new Error('WMT live history did not contain the documented 3-for-1 split');
}
console.log('TTM_DIVIDEND_AUDIT ' + JSON.stringify({
  stored,
  samples,
  publication: 'none',
  conclusion: 'Every stored annual_dividend written by the 400-day implementation lacks exact-window provenance and must be recomputed or nulled before integration.',
}));
