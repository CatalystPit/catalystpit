// Billing changes advertising only. Research and account limits are shared.
export { AD_FREE_PRICE_USD as PRO_PRICE_USD } from './billing/ad-free.mjs';
import { MAX_PORTFOLIOS_FREE } from './portfolio/portfolio-math.mjs';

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
];

/**
 * The benefits that are true right now AND offered, in the order they are worth reading.
 *
 * Two independent gates, which must not be collapsed into one: `holds()` is a fact about the
 * product (does Pro actually differ from free here), `withheld` is a decision about the pitch (do
 * we sell it). A false `holds()` means the claim would be untrue; a set `withheld` means the claim
 * is true and we have chosen not to make it. Collapsing them would either put a lie on the card or
 * destroy the record that the benefit exists.
 */
export function proBenefits() {
  return CANDIDATES.filter((b) => {
    if (b.withheld) return false;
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
    // null when the benefit is offered; a sentence saying why not when it is not. A candidate with
    // holds === true and a withheld reason is a real entitlement we have chosen not to advertise —
    // which is a different thing from a claim that is false, and the audit must be able to tell them
    // apart.
    withheld: b.withheld ?? null,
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
  'Intraday charts with a free account, subject to data delays',
  `Watchlists, alerts and up to ${MAX_PORTFOLIOS_FREE} portfolios`,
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
