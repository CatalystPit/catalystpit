// Shared 30-date input to pickSessionDates. Use the native date index to count the recent
// archive; the quorum receives exactly the same date/count pairs as the full-archive query.
// A sparse or newly seeded database MUST retain the historical scan instead of losing older dates.
import { LICENSED_CANDLE_SOURCES_SQL } from '../licensing/providers.mjs';

export const SESSION_COUNT_DATES = 30;
export const SESSION_COUNT_RECENT_DAYS = 90;

export function buildRecentSessionCountsQuery({ licensedOnly = false } = {}) {
  // Only the fixed, licensed provider predicate is emitted. No request values enter the SQL.
  const source = licensedOnly ? `AND c.source = any(${LICENSED_CANDLE_SOURCES_SQL})` : '';
  return `WITH recent AS MATERIALIZED (
    SELECT c.date::text AS date, count(*)::int AS n FROM ticker_daily_candles c
     WHERE c.date >= current_date - ${SESSION_COUNT_RECENT_DAYS} ${source}
     GROUP BY c.date ORDER BY date DESC LIMIT ${SESSION_COUNT_DATES}
  ), fallback AS MATERIALIZED (
    -- The old ORDER BY is on the text date, not the native date. Very ancient/BC dates
    -- can violate chronological text ordering, so use its exact full scan if present.
    -- The minimum is an indexed single-row seek. No application cache or stale session.
    SELECT (SELECT count(*) FROM recent) < ${SESSION_COUNT_DATES}
      OR COALESCE((SELECT date < DATE '1000-01-01' FROM ticker_daily_candles
                    ORDER BY date ASC LIMIT 1), false) AS needed
  )
  SELECT * FROM recent WHERE NOT (SELECT needed FROM fallback)
  UNION ALL
  SELECT * FROM (
    SELECT c.date::text AS date, count(*)::int AS n FROM ticker_daily_candles c
     WHERE (SELECT needed FROM fallback) ${source}
     GROUP BY c.date ORDER BY date DESC LIMIT ${SESSION_COUNT_DATES}
  ) full_archive
  ORDER BY date DESC`;
}
