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

// ─── MARKET DATA SPEED ──────────────────────────────────────────────────────
//
// ⚠️ THIS SAID `tier === 'elite'`, AND THE APPROVED PRO ENTITLEMENT IS AD-FREE PLUS THE FASTEST
// AVAILABLE LICENSED PRICES. A paying Pro subscriber was therefore served delayed quotes on a plan
// sold as removing advertising only — the restriction was never part of what Pro is, and `elite` is a
// tier the product no longer sells.
//
// ⚠️ AND THIS DOES NOT HAND ANYONE LIVE DATA. It answers one question — "what is this tier ENTITLED
// to ask for?" — and entitlement is the smaller half of the decision. What a caller actually receives
// is `callerRealtimeAccess()` in entitlements.js, which takes this answer and then applies, in order:
//
//   the beta flag          a manually flagged tester gets Pro features on delayed data and is not
//                          counted against the provider's entitled-user terms;
//   market:tiingo:realtime_stop   the licensing stop order, which overrides every tier;
//   the provider's own refusal, which fails CLOSED to an absent price.
//
// Widening the tier here cannot bypass any of those, because none of them consults the tier. The
// comment this replaces — "payment does not confer live data rights" — was describing the licence
// check, which is still exactly where it was and still in force.
export const MARKET_DATA_DELAY_MIN = parseInt(process.env.MARKET_DATA_DELAY_MINUTES || '15', 10);

/**
 * What this tier may ask the licence for — never what it gets.
 *
 * @param {'free'|'pro'|'elite'|'member'} tier
 * @returns {'realtime'|'delayed'} 'realtime' means "eligible, subject to the licence".
 */
export function marketDataAccess(tier) { return isProTier(tier) ? 'realtime' : 'delayed'; }
export function isRealtime(tier) { return marketDataAccess(tier) === 'realtime'; }

