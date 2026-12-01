// WHAT $9.99 A MONTH ACTUALLY BUYS — derived from the entitlement rules, not written by hand.
//
// ⚠️ THIS FILE EXISTS BECAUSE A BENEFIT LIST IS THE EASIEST THING IN A PRODUCT TO MAKE FALSE.
// Nothing has to be edited for it to go wrong: a limit is raised for free readers and the upgrade
// page goes on advertising the lifted restriction as a reason to pay. That happened here. On
// 2026-11-22, 95165b35 ("Make first-party research and member alerts free") raised the free
// watchlist from 15 names and 1 list to 250 and 10 — the same ceilings Pro has — and the comments
// beside those constants still called multiple lists "a Pro perk" nine days later. Anything built
// from that line would have charged for something every free account already had.
//
// So each entry below carries a `holds()` predicate that reads the live rule. A benefit whose
// predicate is false is NOT SHOWN, however good it sounds, and verify-pro-benefits asserts that
// every surviving claim corresponds to a real difference between the tiers.
//
// Pure: no database, no network, no Clerk.

import {
  WATCHLIST_LIMIT, WATCHLIST_LISTS_LIMIT, INTRADAY_INTERVALS, FREE_CHART_INTERVALS,
  marketDataAccess,
} from './entitlement-rules.mjs';
import { MAX_PORTFOLIOS_FREE, MAX_PORTFOLIOS_PRO } from './portfolio/portfolio-math.mjs';

/** The price, from the one module that reconciles against the live Stripe price. */
export { AD_FREE_PRICE_USD as PRO_PRICE_USD } from './billing/ad-free.mjs';

/**
 * Candidate benefits, each with the rule that decides whether it is real.
 *
 * `detail` is written to be checkable by a reader against what they can see: "every interval from
 * one minute to four hours" is a claim they can test, where "advanced charting" is not.
 *
 * ⚠️ NOTHING HERE PROMISES A SPEED WE MAY NOT BE ABLE TO DELIVER. Real-time is phrased as what the
 * licence allows, because callerRealtimeAccess can and does fall back to delayed when Tiingo's
 * stop order is in force — a subscriber is never told they bought a guarantee of live prints.
 */
const CANDIDATES = [
  {
    id: 'ad-free',
    label: 'No advertising, anywhere',
    detail: 'Every page, with no ad units and no ad scripts loaded.',
    // The one benefit that is a product decision rather than a data entitlement, and the one the
    // plan is named after. Always true while the membership exists.
    holds: () => true,
    provenance: 'the ad gate in lib/ads + AdSense placement',
  },
  {
    id: 'intraday-charts',
    label: 'Intraday charts',
    detail: () => `Every interval from ${INTRADAY_INTERVALS[0] ?? '1m'} to `
      + `${INTRADAY_INTERVALS[INTRADAY_INTERVALS.length - 1] ?? '4h'}. `
      + `Free accounts chart ${FREE_CHART_INTERVALS.length} daily-and-longer intervals.`,
    holds: () => INTRADAY_INTERVALS.length > 0,
    provenance: 'chartIntervalAllowed / FREE_CHART_INTERVALS in entitlement-rules.mjs',
  },
  {
    id: 'realtime-prices',
    label: 'Real-time prices where our licence allows',
    detail: 'Prices arrive as live prints rather than on the 15-minute delay, whenever our market-data '
      + 'licence permits redistribution at that moment. When it does not, a Pro page says which it is '
      + 'getting rather than implying the faster one.',
    holds: () => marketDataAccess('pro') === 'realtime' && marketDataAccess('free') !== 'realtime',
    provenance: 'marketDataAccess + callerRealtimeAccess (which also checks the licensing stop order)',
  },
  {
    id: 'portfolios',
    label: `Up to ${MAX_PORTFOLIOS_PRO} portfolios`,
    detail: () => `Free accounts keep ${MAX_PORTFOLIOS_FREE === 1 ? 'one portfolio' : `${MAX_PORTFOLIOS_FREE} portfolios`}`
      + ' with every holding, every figure and the same research links.',
    holds: () => MAX_PORTFOLIOS_PRO > MAX_PORTFOLIOS_FREE,
    provenance: 'portfolioLimitFor in portfolio-math.mjs',
  },
  {
    id: 'watchlist-size',
    label: 'A larger watchlist',
    detail: () => `Up to ${WATCHLIST_LIMIT.pro} names across ${WATCHLIST_LISTS_LIMIT.pro} lists.`,
    // ⚠️ FALSE TODAY, AND KEPT HERE RATHER THAN DELETED. Free and Pro both hold 250 names in 10
    // lists, so this is not a reason to pay and is not shown. It stays in the list with its rule
    // attached because if the caps ever diverge again this becomes true automatically — and
    // because a deleted entry is an entry nobody can see was considered.
    holds: () => WATCHLIST_LIMIT.pro > WATCHLIST_LIMIT.free
      || WATCHLIST_LISTS_LIMIT.pro > WATCHLIST_LISTS_LIMIT.free,
    provenance: 'WATCHLIST_LIMIT / WATCHLIST_LISTS_LIMIT in entitlement-rules.mjs',
  },
];

/** The benefits that are true right now, in the order they are worth reading. */
export function proBenefits() {
  return CANDIDATES.filter((b) => {
    try { return b.holds() === true; } catch { return false; }
  }).map((b) => ({
    id: b.id,
    label: typeof b.label === 'function' ? b.label() : b.label,
    detail: typeof b.detail === 'function' ? b.detail() : b.detail,
    provenance: b.provenance,
  }));
}

/** Every candidate with its verdict — for the suite, and for anyone auditing the claims. */
export function allBenefitCandidates() {
  return CANDIDATES.map((b) => ({
    id: b.id,
    holds: (() => { try { return b.holds() === true; } catch { return false; } })(),
    provenance: b.provenance,
  }));
}

/**
 * What is FREE, stated as plainly as what is paid.
 *
 * ⚠️ AN UPGRADE SURFACE THAT DOES NOT SAY THIS IS MISLEADING BY OMISSION. Catalyst Pit's
 * first-party research — the evidence board, the cross-source scans, the screener, insider and
 * institutional filings, the 8-K wire — is free, and a reader who thinks it is behind the paywall
 * is being pushed toward a purchase by a false impression of what they already have.
 */
export const FREE_ALWAYS = Object.freeze([
  'The full evidence board and every cross-source scan',
  'The screener, with every filter',
  'Insider, congressional, institutional and SEC filing research',
  'Daily and longer charts, with every indicator and drawing tool',
  'Watchlists, alerts and one portfolio',
]);

/**
 * Where an upgrade prompt may appear.
 *
 * ⚠️ A SURFACE ID IS REQUIRED, because "measure upgrade clicks" is meaningless without knowing
 * which page produced them — and because an id is what lets a surface be removed if it converts
 * nobody. Anything not on this list is not instrumented and must not render a prompt.
 */
export const UPSELL_SURFACES = Object.freeze([
  'ticker',       // a ticker page: the highest-intent research surface we have
  'chart',        // an intraday interval a free account cannot draw
  'consensus',    // the evidence board
  'screener',     // the discovery surface
  'portfolio',    // a second portfolio
  'account',      // the billing card
]);

export const isUpsellSurface = (s) => UPSELL_SURFACES.includes(String(s));

/** The funnel steps worth counting, in order. */
export const CONVERSION_EVENTS = Object.freeze(['upsell_view', 'upsell_click', 'checkout_start']);
export const isConversionEvent = (e) => CONVERSION_EVENTS.includes(String(e));
