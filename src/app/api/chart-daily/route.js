import { db } from '../../../lib/db';
import { tickerDailyCandles } from '../../../lib/schema';
import { and, eq, gte, lte, asc, inArray, sql } from 'drizzle-orm';
import { fetchTiingoDaily } from '../../../lib/congress-ingest.mjs';
import { apiRateLimit } from '../../../lib/api-guard.mjs';
import { tiingoDailyToCanonical, assertCanonicalCandles, validatedChartDailyRows } from '../../../lib/market/candles.mjs';
import { isStale, claimRefreshAttempt, coalesce } from '../../../lib/market/refresh-policy.mjs';
import { LICENSED_CANDLE_SOURCES } from '../../../lib/licensing/providers.mjs';
import { lastCompletedSession } from '../../../lib/market/market-session.mjs';
import { chartContinuity } from '../../../lib/price-continuity.mjs';

export const runtime = 'nodejs';
export const maxDuration = 30;

const TIINGO_API_KEY = process.env.TIINGO_API_KEY;

// Daily-range timeframes served by this route (intraday 1D/5D live in /api/chart-intraday).
const RANGES = new Set(['1M', '3M', '6M', 'YTD', '1Y', '5Y', 'all']);
const DEFAULT_RANGE = '3M';

// Same ticker format gate as /api/ticker — uppercase, leading letter, alnum + . -, ≤10.
const TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;

const DAY = 86_400_000;
const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);          // UTC YYYY-MM-DD
const nextDay = (d) => isoDate(Date.parse(d) + DAY);
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / DAY;

// Earliest boundary for "all" — set well before any Tiingo equity coverage (~1960s) so
// "all" returns the ticker's true full history (e.g. AAPL from its 1980 inception). Tiingo
// clamps to actual inception anyway, so a low floor is safe (no IPO lookup needed).
const ALL_FLOOR = '1960-01-01';

// Boundary tolerance (calendar days): a cache whose earliest stored row is within
// this many days of the requested start is treated as already covering the head —
// prevents weekend/holiday boundaries from triggering a needless re-fetch, while a
// genuinely wider range (e.g. 1M→5Y, ~tens-to-thousands of days) still backfills.
const HEAD_TOL = 7;

function startDateFor(range, now) {
  switch (range) {
    case '1M':  return isoDate(now - 30 * DAY);
    case '3M':  return isoDate(now - 90 * DAY);
    case '6M':  return isoDate(now - 180 * DAY);
    case 'YTD': return `${new Date(now).getUTCFullYear()}-01-01`;
    case '1Y':  return isoDate(now - 365 * DAY);
    case '5Y':  return isoDate(now - 1825 * DAY);
    case 'all': return ALL_FLOOR;
    default:    return isoDate(now - 90 * DAY);
  }
}

export async function GET(request) {
  const _rl = await apiRateLimit(request, 'chart', 'provider');
  if (_rl) return _rl;

  let ticker = '', range = DEFAULT_RANGE;
  try {
    const params = new URL(request.url).searchParams;
    ticker = (params.get('ticker') || '').toUpperCase().trim();
    range  = params.get('range') || DEFAULT_RANGE;
    if (!RANGES.has(range)) range = DEFAULT_RANGE;     // invalid/missing → default 3M

    if (!TICKER_RE.test(ticker)) {
      return Response.json({ ticker, range, count: 0, candles: [], error: 'invalid_ticker', meta: { cached: 0, fetched: 0 } });
    }

    const now = Date.now();
    const startDate = startDateFor(range, now);
    // Daily candles are completed-session history for every entitlement tier. Intraday
    // forming bars belong exclusively to the entitlement-checked intraday endpoint.
    const endDate = lastCompletedSession(now);

    // Ticker's global stored coverage drives the fetch decision (cheap, Postgres-only).
    const [cov] = await db
      .select({ minD: sql`min(${tickerDailyCandles.date})`, maxD: sql`max(${tickerDailyCandles.date})` })
      .from(tickerDailyCandles)
      .where(and(eq(tickerDailyCandles.ticker, ticker),
        inArray(tickerDailyCandles.source, LICENSED_CANDLE_SOURCES),
        lte(tickerDailyCandles.date, endDate)));
    const minStored = cov?.minD ? String(cov.minD).slice(0, 10) : null;
    const maxStored = cov?.maxD ? String(cov.maxD).slice(0, 10) : null;

    // Decide the single Tiingo span to fetch (if any):
    //  - cold (nothing stored)            → whole requested range
    //  - head missing (range starts well before earliest stored) → whole range (covers head+tail)
    //  - tail missing (newer days)        → just latest_stored+1 … end
    //  - fully covered                    → no fetch
    // TAIL FRESHNESS IS MEASURED AGAINST THE LAST PUBLISHED SESSION, NOT THE CALENDAR DATE.
    //
    // This previously compared against today, so it was true during every session and all weekend:
    // every visitor triggered an upstream fetch for a window that could not contain a bar yet. The
    // cache existed and was bypassed. See market/refresh-policy.mjs.
    const tail = isStale(maxStored, now);
    let fetchFrom = null;
    if (!minStored) {
      fetchFrom = startDate;
    } else {
      const needHead = startDate < minStored && daysBetween(startDate, minStored) > HEAD_TOL;
      if (needHead) fetchFrom = startDate;
      else if (tail.stale) fetchFrom = nextDay(maxStored);
    }

    let fetched = 0;
    let tiingoFailed = false;
    let upstream = false;
    if (fetchFrom && fetchFrom <= endDate) {
      // A gap we cannot close — a holiday, a delisted symbol — would otherwise re-request forever,
      // so an ATTEMPT is claimed, not just a success. Simultaneous callers share one flight.
      const key = `chart-daily:${ticker}:${fetchFrom}`;
      let ok = true;
      let data = [];                    // within cooldown: serve what we already hold
      if (await claimRefreshAttempt(key)) {
        upstream = true;
        ({ ok, data } = await coalesce(key, () =>
          fetchTiingoDaily(ticker, fetchFrom, endDate, TIINGO_API_KEY)));
      }
      if (!ok || !Array.isArray(data)) {
        tiingoFailed = true;
        console.log(`[chart_daily] ${ticker} tiingo fetch failed for ${fetchFrom}..${endDate}`);
      } else {
        // CANONICAL SPLIT-ADJUSTED, derived from RAW + splitFactor.
        //
        // This used to store Tiingo's adj* fields, which are TOTAL RETURN — splits and dividends
        // both removed. That is a different quantity from the one every reader of this table
        // assumes, and it is what produced the fabricated boundary gaps (KO 10.15%, PG 8.94%) and
        // put the reaction benchmark on a different basis from the stocks measured against it.
        //
        // The conversion and the guard live in market/candles.mjs so there is exactly one semantic
        // contract for this table and no second copy of the adjustment to drift.
        const rows = assertCanonicalCandles(
          tiingoDailyToCanonical(data.filter(row => String(row?.date || '').slice(0, 10) <= endDate),
            { ticker, today: endDate }), { ticker });
        // Chunk inserts: 8 columns/row vs Postgres' 65535 bind-param cap ⇒ ≤8191 rows/statement.
        // 1000 keeps a wide margin and handles full histories (e.g. AAPL 'all' ≈ 11k rows).
        const CHUNK = 1000;
        for (let i = 0; i < rows.length; i += CHUNK) {
          const ins = await db.insert(tickerDailyCandles)
            .values(rows.slice(i, i + CHUNK))
            .onConflictDoUpdate({
              target: [tickerDailyCandles.ticker, tickerDailyCandles.date],
              // A licensed refresh may replace an unlicensed legacy row. Already
              // licensed history is left untouched (corporate-action writer owns it).
              set: { open: sql`excluded.open`, high: sql`excluded.high`, low: sql`excluded.low`,
                close: sql`excluded.close`, volume: sql`excluded.volume`, source: sql`excluded.source` },
              setWhere: sql`not (${inArray(tickerDailyCandles.source, LICENSED_CANDLE_SOURCES)})`,
            })
            .returning({ date: tickerDailyCandles.date });
          fetched += ins.length;
        }
      }
    }

    // Re-query the full requested range (now backfilled) — this is the response series.
    const storedRows = await db
      .select({
        date: tickerDailyCandles.date, open: tickerDailyCandles.open, high: tickerDailyCandles.high,
        low: tickerDailyCandles.low, close: tickerDailyCandles.close, volume: tickerDailyCandles.volume,
        source: tickerDailyCandles.source, ticker: tickerDailyCandles.ticker,
      })
      .from(tickerDailyCandles)
      .where(and(
        eq(tickerDailyCandles.ticker, ticker),
        inArray(tickerDailyCandles.source, LICENSED_CANDLE_SOURCES),
        gte(tickerDailyCandles.date, startDate),
        lte(tickerDailyCandles.date, endDate),
      ))
      .orderBy(asc(tickerDailyCandles.date));

    // The writer validates new bars, but a historical bad row can predate that guard.
    // Refuse malformed OHLC using the same authoritative validator; report the gap.
    const { bars: finalRows, rejected } = validatedChartDailyRows(storedRows, { ticker, endDate });
    // A refusal or missing licensed history is not a successful empty series.
    if (!finalRows.length) {
      return Response.json({ ticker, range, count: 0, candles: [], error: 'data_unavailable', meta: { cached: 0, fetched: 0, providerStale: tiingoFailed || rejected > 0, rejected } });
    }

    const cachedCount = Math.max(0, finalRows.length - fetched);

    // REPORT WHAT IS KNOWABLE, AND NOTHING ELSE.
    //
    // A long interval (1W/1M/3M/1Y) asks for `all`. When the head backfill cannot run — an expired
    // key, a rate limit, an outage — the route serves whatever the cache already held, and a
    // forty-year monthly chart can render three years without a word. Measured in production:
    // 13,360 of 13,368 cached tickers hold under five years.
    //
    // WHAT WE CANNOT KNOW is whether that shorter series is short. `all` is requested from an
    // artificial 1960 floor, so comparing what we served against it marks EVERY security as
    // truncated — Apple's history starts at its 1980 IPO and is complete. An earlier version of this
    // did exactly that and would have printed "provider limit" on a correct forty-six-year chart.
    //
    // WHAT WE DO KNOW is that the refresh failed. That is a fact about the provider, it is true
    // whenever it happens, and it is the thing worth telling a reader looking at a long interval:
    // this series was not refreshed, so treat its start date as a floor rather than an inception.
    const servedStart = finalRows.length ? String(finalRows[0].date).slice(0, 10) : null;

    console.log(`[chart_daily] ${ticker} range=${range} candles=${finalRows.length} cached=${cachedCount} fetched=${fetched}${tiingoFailed ? ` (provider refresh failed; served cache from ${servedStart})` : ''}`);
    return Response.json({
      ticker, range, count: finalRows.length, candles: finalRows,
      meta: {
        cached: cachedCount,
        upstream,
        tailReason: tail.reason,
        fetched,
        earliest: servedStart,
        requestedFrom: startDate,
        // The provider could not be reached or refused us, so this series is whatever was already
        // stored. Never a claim about how much history the security actually has.
        providerStale: tiingoFailed === true || rejected > 0,
        rejected,
        priceContinuity: chartContinuity(finalRows),
        source: 'tiingo',
      },
    });
  } catch (e) {
    // Never 503/500 for the chart — log and return an empty-but-valid payload.
    console.log(`[chart_daily] ${ticker} failed: ${e.message}`);
    return Response.json({ ticker, range, count: 0, candles: [], error: 'data_unavailable', meta: { cached: 0, fetched: 0 } });
  }
}

