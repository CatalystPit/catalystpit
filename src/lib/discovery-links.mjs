// WHERE EACH DISCOVERY PANEL'S "All →" GOES, AND WHY IT CARRIES FILTERS.
//
// ⚠️ THIS FILE EXISTS BECAUSE THE LINKS SHIPPED WITHOUT THE PANEL'S CONDITIONS.
//
// Top Gainers linked to `/screener?sort=changePct&dir=desc` — a sort with NO filters. The panel
// ranks a deliberately narrow universe (common stock, $1+, 100,000+ average shares); the link
// opened all 18,354 rows in screener_stocks. Measured consequence: TMPOQ at the top at +999,900%,
// a bankrupt shell whose close went 0.000001 -> 0.01 on 1,789 shares. Verified against Tiingo: the
// stored prices match source exactly and splitFactor is 1, so the percentage is FAITHFUL — it is
// simply sub-penny floor quantisation, and TMPOQ is excluded from every published surface by
// avg_vol (1,097) and asset_type (null). The panel never showed it. Only the link did.
//
// ⚠️ screener-presets.mjs ALREADY RECORDS THIS EXACT FAILURE, one surface over: "the criteria
// sentence promised 'averaging at least 100,000 shares a day' ... and the link beside it opened a
// screen with neither. The page stated conditions it did not hand over." Same defect, same site,
// found again two surfaces later. The conditions must travel IN the link.
//
// So every entry below carries the panel's full predicate, and `verify-discovery-links.mjs` runs
// each one against the database and asserts the screener returns the panel's own rows.
//
// ⚠️ TWO SORTS THE SCREENER CANNOT EXPRESS, STATED RATHER THAN FAKED. SORTS in screener-filters.js
// whitelists fourteen columns; insiderBuyers90d and fundNetQoq are not among them. So
// insiderClusters and institutionalAccumulation FILTER identically and sort by the best available
// key — the panel's own secondary key for clusters (insiderNet90d), marketCap for accumulation.
// Same result set, different order within it. `orderExact: false` marks them, the verifier asserts
// set-equality rather than sequence for those two, and nothing claims an ordering it does not have.

/**
 * The eligibility universe, which is the `base` CTE of loadDiscovery() expressed as screener
 * filters:  asset_type = 'Stock' and price >= 1 and avg_vol >= 100000.
 * ⚠️ IT IS SPREAD INTO EVERY ENTRY. A category that omits it is a category whose link opens a
 * different market from the table above it.
 */
export const DISCOVERY_BASE = Object.freeze({
  assetType: { eq: 'Stock' },
  price: { min: 1 },
  avgVol: { min: 100000 },
});

/**
 * category -> the destination its "All →" opens.
 *
 * `filters` reproduces the branch's WHERE clause, `sort`/`dir` its ORDER BY. Where a branch's
 * ordering is not a whitelisted sort column, `orderExact: false` says so.
 */
export const DISCOVERY_LINKS = Object.freeze({
  // ── PRICE AND VOLUME ──────────────────────────────────────────────────────────────────────────
  // base where change_pct is not null order by change_pct desc
  gainers: { filters: { ...DISCOVERY_BASE }, sort: 'changePct', dir: 'desc' },
  losers: { filters: { ...DISCOVERY_BASE }, sort: 'changePct', dir: 'asc' },
  mostActive: { filters: { ...DISCOVERY_BASE }, sort: 'volume', dir: 'desc' },

  // base where rel_vol >= 2 order by rel_vol desc
  unusualVolume: { filters: { ...DISCOVERY_BASE, relVol: { min: 2 } }, sort: 'relVol', dir: 'desc' },

  // ⚠️ AT THE HIGH, NOT NEAR IT. The old link went to /research/screens/near-52-week-high, which is
  // a different question — and that route does not exist, so it was also a 404. The panel's test is
  // `price >= hi52`; the registry's near-type filter resolves pct to `price >= hi52 * (1 - pct)`, so
  // pct: 0 IS that test exactly, not an approximation of it.
  high52: { filters: { ...DISCOVERY_BASE, near52wHigh: { pct: 0 } }, sort: 'changePct', dir: 'desc' },
  // Was pointed at Top Losers' link — same sort, no predicate, so it opened a different table.
  low52: { filters: { ...DISCOVERY_BASE, near52wLow: { pct: 0 } }, sort: 'changePct', dir: 'asc' },

  // base where rsi14 >= 70 order by rsi14 desc
  overbought: { filters: { ...DISCOVERY_BASE, rsi14: { min: 70 } }, sort: 'rsi14', dir: 'desc' },
  // ⚠️ min 0.01 REPRODUCES THE PANEL'S `rsi14 > 0`, WHICH A BARE max: 30 WOULD NOT. A reading of
  // exactly 0 means fourteen flat sessions, not an oversold stock. Measured on the eligible
  // universe: 1 row sits at exactly 0 and 0 rows fall in (0, 0.01), so the bound is exact here, not
  // merely close. The published Oversold screen excludes 0 for the same reason.
  oversold: { filters: { ...DISCOVERY_BASE, rsi14: { min: 0.01, max: 30 } }, sort: 'rsi14', dir: 'asc' },

  // ── OWNERSHIP ─────────────────────────────────────────────────────────────────────────────────
  // base where insider_buy_90d is true and insider_net_90d is not null order by insider_net_90d desc
  insiderBuying: {
    filters: { ...DISCOVERY_BASE, insiderBuy90d: { eq: true } },
    sort: 'insiderNet90d',
    dir: 'desc',
  },
  // ⚠️ NOT /insiders/cluster-buys, AND NOT /insiders/ceo-cfo-buying EITHER. The old link went to
  // CEO & CFO purchases, a different question. The obvious correction — the cluster-buys room — is
  // ALSO wrong: that page is "three or more insiders ... in the last 30 days" while this panel is
  // two or more over 90. Linking it would swap the criteria and the timeframe at once.
  // ⚠️ NOW EXACT. The panel sorts by insider_buyers_90d then insider_net_90d; insiderBuyers90d was
  // not a whitelisted sort column, so this carried orderExact:false and matched only as a set.
  // SORT_MAP now carries it (still Pro-gated by PRO_AGGREGATE_FIELDS), so the destination reproduces
  // the panel's ranking — primary key and all.
  // ⚠️ TWO KEYS, BECAUSE "2 BUYERS" DESCRIBES HUNDREDS OF TICKERS AND THE TIE IS THE QUESTION.
  insiderClusters: {
    filters: { ...DISCOVERY_BASE, insiderBuy90d: { eq: true }, insiderBuyers90d: { min: 2 } },
    sort: 'insiderBuyers90d',
    dir: 'desc',
    sort2: 'insiderNet90d',
    dir2: 'desc',
  },
  // base where congress_buy_90d is true order by market_cap desc
  congressBuying: {
    filters: { ...DISCOVERY_BASE, congressBuy90d: { eq: true } },
    sort: 'marketCap',
    dir: 'desc',
  },
  // base where fund_net_qoq >= 2 order by fund_net_qoq desc, market_cap desc
  // ⚠️ NOW EXACT, for the same reason as insiderClusters: fundNetQoq is a sort column now, and
  // marketCap is the panel's declared secondary key rather than an incidental tiebreak.
  institutionalAccumulation: {
    filters: { ...DISCOVERY_BASE, fundNetQoq: { min: 2 } },
    sort: 'fundNetQoq',
    dir: 'desc',
    sort2: 'marketCap',
    dir2: 'desc',
  },

  // ⚠️ NOT /consensus. The panel is three conditions on the screener snapshot — insider buying, at
  // least one net accumulating fund, and a material 8-K — ranked by 90-day insider net. The Pit
  // Consensus board is a different surface with its own publication criteria (a canonical setup, a
  // confidence floor, an editorial state machine), so it answers a different question and returned
  // only 2 of the panel's 10 names when measured. These filters are the panel's own.
  multipleCatalysts: {
    filters: {
      ...DISCOVERY_BASE,
      insiderBuy90d: { eq: true },
      fundNetQoq: { min: 1 },
      hasMaterial8k: { eq: true },
    },
    sort: 'insiderNet90d',
    dir: 'desc',
  },
});

/**
 * The screener URL for a discovery category, in the form ScreenerClient parses on mount:
 * `f` is URI-encoded JSON, `sort` and `dir` are the whitelisted keys.
 * ⚠️ BUILT THE SAME WAY AS screenHref SO THE TWO SURFACES CANNOT DRIFT.
 */
export function discoveryHref(category) {
  const entry = DISCOVERY_LINKS[category];
  if (!entry) return '/screener';
  const p = new URLSearchParams();
  p.set('f', encodeURIComponent(JSON.stringify(entry.filters)));
  p.set('sort', entry.sort);
  p.set('dir', entry.dir);
  // Only two categories declare a second key; the parameter is absent for the rest rather than
  // being sent empty, so the link stays the shortest thing that reproduces the panel.
  if (entry.sort2) { p.set('sort2', entry.sort2); p.set('dir2', entry.dir2 || 'desc'); }
  return `/screener?${p.toString()}`;
}

/**
 * Destinations that are NOT the screener, kept here so every panel's target is declared in one
 * place and the verifier can assert each one resolves.
 * ⚠️ EACH IS A ROOM WHOSE QUESTION MATCHES THE PANEL'S, not merely a plausible neighbour.
 */
export const DISCOVERY_ROOMS = Object.freeze({
  // ⚠️ ITEM 2.02, NOT ALL FILINGS. The panel reads `eightk_filings where items like '%2.02%'`; the
  // old link went to /filings, which is every 8-K item and a far larger set. /filings/material-8k
  // takes no item parameter, so this points at the Item 2.02 room added beside it.
  earnings: '/filings/earnings-8k',
  dividends: '/dividends',
});
