// Market Structure — the database half. Read-only.
//
// One query for the adjusted daily history, one for the continuity verdict. Everything else is the
// pure engine. ticker_daily_candles already stores Tiingo's adjusted series, so splits and dividends
// are handled at ingest and no level here needs correcting for them.
//
// What adjustment cannot fix is a series that stops describing the same security — a retired symbol
// reassigned, or a reverse split the vendor never applied. price-continuity.mjs detects those; a
// support level built across one is a level from two different companies, so an unusable series
// produces no structure at all rather than confident nonsense.

import { sql } from 'drizzle-orm';
import { db } from '../db';
import { marketStructure } from './engine.mjs';
import { structureFamily } from '../consensus/structure-family.mjs';
import { HISTORY_PROJECTION, EVIDENCE_PROJECTION, normaliseHistory } from './history-projection.mjs';

import { createPendingRead } from './pending-read.mjs';

const pendingHistory = createPendingRead();
const pendingQuality = createPendingRead();

const rows = (res) => res?.rows ?? res ?? [];

/** How much daily history the engine is given. Monthly structure needs years, not months. */
export const HISTORY_DAYS = 365 * 12;

// Full history remains the public/research loader. Only the private consensus adapter
// uses the narrower projection; no sessions or price inputs are removed.
async function readDailyHistory(ticker, { asOf = null, days = HISTORY_DAYS, ctx = null, evidenceOnly = false } = {}) {
  const symbol = String(ticker || '').toUpperCase();
  const cutoff = asOf ? String(asOf).slice(0, 10) : null;
  const pre = ctx?.rows('price.candles', symbol);
  const projection = evidenceOnly ? EVIDENCE_PROJECTION : HISTORY_PROJECTION;
  const res = pre ?? await pendingHistory(JSON.stringify([symbol, cutoff, days, evidenceOnly]), () => db.execute(sql`
    select ${sql.raw(projection)}
      from ticker_daily_candles
     where ticker = ${symbol}
       and date >= (current_date - make_interval(days => ${days}))
       ${cutoff ? sql`and date <= ${cutoff}` : sql``}
     order by date asc`));
  return normaliseHistory(rows(res), { cutoff, evidenceOnly });
}

export async function loadDailyHistory(ticker, options = {}) {
  return readDailyHistory(ticker, { ...options, evidenceOnly: false });
}

export async function loadPriceQuality(ticker, { ctx = null } = {}) {
  const symbol = String(ticker || '').toUpperCase();
  try {
    const pre = ctx?.rows('price.quality', symbol);
    const res = pre ?? await pendingQuality(symbol, () => db.execute(sql`
      select coalesce(usable, true) as usable, reason, last_break::text as last_break, break_count
        from ticker_price_quality where ticker = ${symbol}`));
    const r = rows(res)[0];
    // Unscanned tickers are treated as usable, which is what every other surface does.
    return r ? { usable: r.usable !== false, reason: r.reason, lastBreak: r.last_break, breakCount: Number(r.break_count || 0) } : null;
  } catch { return null; }
}

/** The engine, against real stored candles. Two queries, run in parallel. */
export async function tickerStructure(ticker, { asOf = null, ctx = null } = {}) {
  const [bars, quality] = await Promise.all([
    loadDailyHistory(ticker, { asOf, ctx }),
    loadPriceQuality(ticker, { ctx }),
  ]);
  const structure = marketStructure(bars, { asOf, priceQuality: quality });
  return { ticker: String(ticker).toUpperCase(), bars: bars.length, priceQuality: quality, ...structure };
}

// Consensus uses only the daily/weekly trend, pivot and price facts; its pure family
// adapter never exposes the engine's intermediate/current-bar OHLCV objects.
// Do not use this for the full structure endpoint or raw historical research.
export async function tickerStructureEvidence(ticker, { ctx = null } = {}) {
  const [bars, quality] = await Promise.all([
    readDailyHistory(ticker, { ctx, evidenceOnly: true }),
    loadPriceQuality(ticker, { ctx }),
  ]);
  return structureFamily(marketStructure(bars, { priceQuality: quality }));
}
