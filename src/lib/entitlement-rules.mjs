// FREE vs PRO RULES — pure, so they can be tested without Next or Clerk.
//
// ⚠️ SPLIT OUT FOR A REASON. entitlements.js imports Clerk, which cannot load outside the Next
// runtime, so every assertion about the EOD boundary or the interval gate would have needed a
// deployed request to run. The rules depend on nothing but the calendar and the timeframe registry;
// entitlements.js re-exports them, so callers are unchanged and there is still one source of truth.
import { lastCompletedSession, closeMinute, etInstant } from './market/market-session.mjs';
import { TIMEFRAMES } from './chart/chart-source.mjs';

// ─── FREE vs PRO: FRESHNESS AND CHART INTERVALS ─────────────────────────────
//
// Both rules live here, beside the tier resolution, because a second place that decides what a tier
// may see is how the two drift apart. Routes ask; they do not re-derive.

export const isProTier = (tier) => tier === 'pro' || tier === 'elite';

// Public HTML uses the last completed session. Authenticated feeds share one cutoff.
export function eodCutoffIso(tier, now = Date.now()) {
  if (tier === 'member') return null;
  const session = lastCompletedSession(now);
  return new Date(etInstant(session, closeMinute(session))).toISOString();
}

// The anonymous chart fallback lists daily and longer timeframes.
export const INTRADAY_INTERVALS = Object.freeze(
  TIMEFRAMES.filter((t) => t.kind === 'intraday').map((t) => t.id),
);
export const FREE_CHART_INTERVALS = Object.freeze(
  TIMEFRAMES.filter((t) => t.kind !== 'intraday').map((t) => t.id),
);
export const isIntradayInterval = (id) => INTRADAY_INTERVALS.includes(String(id));
export function chartIntervalAllowed(tier, id) {
  return ['free', 'pro', 'elite', 'member'].includes(tier) || !isIntradayInterval(id);
}

export const WATCHLIST_LIMIT = { free: 250, pro: 250, elite: 1000 };
export const WATCHLIST_LISTS_LIMIT = { free: 10, pro: 10, elite: 25 };

// Payment does not confer live data rights. Keep the pre-existing restricted elite path.
export const MARKET_DATA_DELAY_MIN = parseInt(process.env.MARKET_DATA_DELAY_MINUTES || '15', 10);
export function marketDataAccess(tier) { return tier === 'elite' ? 'realtime' : 'delayed'; }
export function isRealtime(tier) { return marketDataAccess(tier) === 'realtime'; }

