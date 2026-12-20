// WHICH SECURITIES ARE ON THE BOARD, and who leads it.
//
// A named index is sourced membership, never a market-cap ranking. The shared dated reference
// controls the heatmap and screener, and coverage is disclosed whenever data is missing.
// Pure: no database, no network.
import { isIndexUniverse } from "../index-membership.mjs";

/**
 * WHAT COUNTS AS A SECURITY ON A MARKET HEATMAP.
 *
 * A market heatmap is a picture of the equity market, so it is drawn from OPERATING COMPANIES. The
 * rule is `screener_meta.asset_type`, which is existing reference data from the vendor's
 * ticker-details endpoint — not a hand-maintained exclusion list, and not a judgement about any
 * individual ticker.
 *
 * Included:
 *   Stock  (5,181 with a market cap) — US common shares
 *   ADRC   (372)                     — depositary receipts: real operating companies, US-listed
 *
 * Excluded, each for a stated reason rather than by taste:
 *   FUND    (331) — a closed-end fund's "market cap" is the value of holdings ALREADY on this board.
 *                   Drawing both double-counts the same capital and inflates whichever sector the
 *                   fund is filed under.
 *   ETF (3), ETV (4) — same double-count, more so.
 *   WARRANT (5)   — a right to buy shares, not ownership of a company; "market capitalisation" is
 *                   not a meaningful size for it.
 *   UNIT    (8)   — a bundled SPAC instrument, for the same reason.
 *
 * MUTUAL-FUND SHARE CLASSES NEED NO RULE AT ALL. All 1,671 of them (the 5-letter symbols ending in
 * X) carry no market capitalisation, so `market_cap > 0` already excludes every one. Measured, not
 * assumed — and it is why there is no symbol-shape heuristic here.
 */
export const TRADEABLE_ASSET_TYPES = Object.freeze(['Stock', 'ADRC']);

export const EXCLUDED_ASSET_REASONS = Object.freeze({
  FUND: 'A fund holds securities already on this board; drawing both double-counts the same capital.',
  ETF: 'A fund holds securities already on this board; drawing both double-counts the same capital.',
  ETV: 'A fund holds securities already on this board; drawing both double-counts the same capital.',
  WARRANT: 'A warrant is a right to buy shares, not ownership sized by market capitalisation.',
  UNIT: 'A bundled instrument, not ownership sized by market capitalisation.',
});

export const isTradeableAssetType = (t) => TRADEABLE_ASSET_TYPES.includes(t);

/**
 * WHERE THE ASSET TYPE IS READ FROM, and why it is not `screener_meta.asset_type` alone.
 *
 * ⚠️ MEASURED IN PRODUCTION 2026-12-01, AND THE BOARD WAS DRAWING BONDS AS COMPANIES.
 *
 * `screener_meta.asset_type` is the OLDEST of three copies of this fact, and it is protected from
 * correction: the upsert that fills it reads `coalesce(excluded.asset_type, screener_meta.asset_type)`
 * — a guard added so a fetcher that cannot supply the field would not ERASE it, which also means a
 * wrong value from the retired provider era can never be overwritten. The two current copies are
 * `security_asset_type` (Nasdaq Trader's own symbol directory, with the security's name as evidence)
 * and `screener_stocks.asset_type` (rebuilt nightly from it). They agree with each other and
 * disagree with screener_meta on 6,000+ securities:
 *
 *   meta null → venue Stock    5,288 securities    meta Stock → venue NOTE    13
 *   meta null → venue ADRC       457               meta SP    → venue NOTE     9
 *   meta null → venue WARRANT    284               meta ETS   → venue ETF    105
 *   meta null → venue NOTE       136               meta ETF   → venue ETN     14
 *   meta null → venue PFD        115
 *   meta null → venue UNIT       124
 *   meta null → venue CEF         84
 *
 * The board's filter admitted `asset_type is null` by design — "excluded when we KNOW it is not an
 * operating company, admitted when we do not know" — so every one of those nulls was admitted, and
 * the venue's verdict of NOTE, PFD, WARRANT, UNIT, CEF or ETN was never consulted. OXSQH ("Oxford
 * Square Capital Corp. - 7.75% Notes due 2029") was on the board at a $2.67B notional, rendered as
 * sector "Other", beside Apple.
 *
 * Measured over the population the board actually draws:
 *
 *   filtering on screener_meta.asset_type   4,443 securities, 160 unclassified, 27.4% by weight
 *   filtering on the RESOLVED type          3,674 securities,  62 unclassified,  0.3% by weight
 *
 * Nothing was newly classified to get from 27.4% to 0.3%. The 769 securities that left were bonds,
 * warrants, units, preferreds, rights and funds — and they were carrying almost all of the missing
 * sector weight, because an instrument that is not a company has no sector to find.
 *
 * Unknown asset type is no longer sufficient for a size-ranked board. FNMFO (preferred stock)
 * entered Top 100 at a bogus $19.69T because there was no asset classification. Only affirmative
 * common stock/ADR classification qualifies outside an explicitly sourced index membership.
 *
 * Both the board's query and the health probe that alarms on it use these literals, so the alarm
 * cannot drift away from the population it protects — which is exactly how 113 unclassified
 * megacaps hid behind a green check for months. verify-heatmap-classification pins that they agree.
 */
export const RESOLVED_ASSET_TYPE_SQL = 'coalesce(s.asset_type, a.asset_type, m.asset_type)';

/** The join every reader of RESOLVED_ASSET_TYPE_SQL needs, aliased as `a`. */
export const RESOLVED_ASSET_TYPE_JOIN = 'left join security_asset_type a on a.ticker = s.ticker';

/** `Stock`/`ADRC`, as a Postgres text[] literal for raw templates. */
export const TRADEABLE_ASSET_TYPES_SQL =
  `ARRAY[${TRADEABLE_ASSET_TYPES.map((t) => `'${t}'`).join(',')}]::text[]`;

/**
 * The legacy size-ranked board admits only affirmatively classified common equity/ADR.
 *
 * One expression, used by the query that draws the board AND by the probe that alarms on it.
 */
export const HEATMAP_ELIGIBLE_SQL =
  `(${RESOLVED_ASSET_TYPE_SQL} = any(${TRADEABLE_ASSET_TYPES_SQL}))`;

// Only published benchmark membership is offered in the heatmap UI. The legacy size IDs are
// retained for old callers and bookmarks; they are not aliases for an index.
export const UNIVERSES = Object.freeze([
  {id:'sp500',label:'S&P 500',available:true,limit:503,description:'Dated S&P 500 constituents, grouped by company.'},
  {id:'nasdaq100',label:'Nasdaq-100',available:true,limit:101,description:'Dated Nasdaq-100 constituents, grouped by company.'},
  {id:'dow',label:'Dow Jones 30',available:true,limit:30,description:'Dated Dow Jones Industrial Average constituents.'},
  ...[100,150,300,500,1000,2000].map(limit=>({id:'top'+limit,label:'Top '+limit,available:false,legacy:true,limit,description:'Legacy size ranking; not an index.'})),
  {id:'all',label:'All eligible',available:false,legacy:true,limit:6000,description:'Legacy positively classified equity universe.'},
]);
export const DEFAULT_UNIVERSE = 'sp500';
export const universeById = id => UNIVERSES.find(u=>u.id===id)||null;
export const availableUniverses = () => UNIVERSES.filter(u=>u.available);
export function resolveUniverseId(id) { return universeById(id)?.id || DEFAULT_UNIVERSE; }
export function universeLimit(id) { return universeById(resolveUniverseId(id)).limit; }
export { isIndexUniverse };

export const SECTOR_OTHER = 'Other';
export const ALL_SECTORS = '__all__';

/**
 * The sector list for the filter control, built from what the rows actually carry.
 *
 * "Other" appears only when something is genuinely unclassified, and always last — it is a real
 * bucket a reader may want to inspect, not a hidden dumping ground.
 */
export function sectorOptions(rows) {
  const seen = new Set();
  let other = false;
  for (const r of rows || []) {
    if (r?.sector) seen.add(r.sector); else if (r?.ticker) other = true;
  }
  const named = [...seen].sort((a, b) => a.localeCompare(b));
  return other ? [...named, SECTOR_OTHER] : named;
}

/** Rows in one sector. `Other` selects everything with no sector; ALL_SECTORS selects everything. */
export function filterBySector(rows, sector) {
  if (!sector || sector === ALL_SECTORS) return [...(rows || [])];
  if (sector === SECTOR_OTHER) return (rows || []).filter((r) => !r?.sector);
  return (rows || []).filter((r) => r?.sector === sector);
}

/**
 * Top movers over the SELECTED window — never a separate, fixed one.
 *
 * If the board is showing 1Y, the leaders are 1Y leaders. That sounds obvious and is the single
 * easiest thing to get wrong, because daily gainers are what a "Top Gainers" list usually means.
 *
 * Rows with no return are EXCLUDED rather than sorted to the bottom: a security we could not measure
 * is not the day's smallest mover, and a leaderboard is a claim about ranking.
 */
export function topMovers(rows, { direction = 'up', limit = 10 } = {}) {
  const usable = (rows || []).filter((r) => r?.ticker && r.pct != null && Number.isFinite(Number(r.pct)));
  const sign = direction === 'down' ? 1 : -1;
  // Ties break on ticker so the same board twice gives the same list.
  usable.sort((a, b) => sign * (Number(a.pct) - Number(b.pct)) || String(a.ticker).localeCompare(String(b.ticker)));
  return usable.slice(0, Math.max(1, limit));
}

/**
 * Most active by the LAST COMPLETED SESSION's share volume.
 *
 * NOT timeframe-scoped, and labelled in the UI with the session date, because "most active" is a
 * property of a trading session rather than of a return window — a "1Y most active" would be a
 * number nobody asked for. It is real consolidated session volume from stored candles, not the
 * screener's `volume` column, which falls back to an average when a session figure is missing and
 * would quietly rank a name on the wrong quantity.
 *
 * Returns [] when no row carries a volume, so the UI can omit the panel instead of showing an empty
 * or fabricated list.
 */
export function mostActive(rows, { limit = 10 } = {}) {
  const usable = (rows || []).filter((r) => r?.ticker && Number.isFinite(Number(r.volume)) && Number(r.volume) > 0);
  usable.sort((a, b) => Number(b.volume) - Number(a.volume) || String(a.ticker).localeCompare(String(b.ticker)));
  return usable.slice(0, Math.max(1, limit));
}
