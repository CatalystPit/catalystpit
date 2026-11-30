// WHAT /api/consensus-board SENDS TO A BROWSER, versus what the build put in the row.
//
// ⚠️ MEASURED BEFORE ANY OF THIS WAS WRITTEN. The response was 2,624,773 uncompressed bytes for
// 178 rows — 14.3 KB a row — of which:
//
//   canonical            750 KB   30.1%   read by /consensus
//   _significant         426 KB   17.1%   read by the homepage teaser, by nothing on /consensus
//   _consensusFamilies   361 KB   14.5%   read by NOBODY at render time — a build input
//   market               291 KB   11.7%   read by /consensus
//   families             212 KB    8.5%   read by both
//   driver                86 KB    3.5%   read by the homepage teaser only
//   setup / reading       147 KB    5.9%   read by both
//   evidence_layer        64 KB    2.6%   read by NOBODY at render time
//   reaction/join_layer   31 KB    1.2%   read by NOBODY at render time
//   consensusV1           24 KB    0.9%   read by NOBODY at render time
//
// And the worst of it was not a field at all. The homepage module fetched the ENTIRE board and ran
// `.slice(0, 3)` on it: 2.6 MB downloaded, decompressed and JSON.parsed on every visit to the front
// page of the site, to render three rows that app/page.jsx had already server-rendered. Brotli hides
// the transfer cost — 202 KB on the wire — but nothing hides the parse, the allocation, or what
// holding 2.6 MB of objects does to a mid-range phone.
//
// ── WHY PROJECTION RATHER THAN A SMALLER BUILD ─────────────────────────────
//
// The stored board keeps every field. `_consensusFamilies` and `_significant` are INPUTS to
// whyThisIsHere (setup-board.js), readPublishedBoard() feeds the cross-source scan views, and
// home-server.mjs server-renders from the same blob. Shrinking what is BUILT would take those down.
// What is served to a browser is a different question from what is computed, and this module is the
// only place that answers it.
//
// ⚠️ NO FIELD IS DROPPED ON A GUESS. Every entry below is a field some client's source actually
// reads, and verify-consensus-payload.mjs re-derives the read set from the component sources on
// every run — so a new `row.somethingNew` in SetupCard fails the suite rather than silently
// arriving as undefined in production.

/** The whole stored row. The shape every consumer got before projection existed. */
export const FULL_VIEW = 'full';

/**
 * Per-view row field sets.
 *
 * `board` — /consensus via ConsensusClient → SetupCard, plus the client-side filter and sort.
 *   SetupCard reads: canonical, degraded, failedFamilies, families, highSignificance, market,
 *   reading, setup, ticker, why. ConsensusClient sorts on canonical.coverage.active and
 *   canonical.confidence. filterSetups (setup.mjs) reads highSignificance and setup.
 *
 * `teaser` — the homepage module. reasonFor() reads highSignificance, setup, _significant and
 *   driver.headline; sourceSummary() reads families; setupLabel/setupColor read setup.
 *
 * ⚠️ TWO FIELDS BOTH SURFACES REFERENCE ARE NOT HERE, because the rows do not carry them. `state`
 * is read as `STATE_UI[r?.state]` in both components and is absent from all 178 published rows —
 * both call sites already prefer `setup.label` / `setup.setup` and only reach the state map as a
 * fallback, so this projection changes nothing about them; adding the key would merely dress a
 * known gap as a dependency. `normalised` appears in ConsensusTeaser only inside the comment
 * recording its removal in V3.8. Which is why the suite behind this file strips comments before it
 * derives the read set: an assertion that matches its own prose passes while the claim goes false.
 */
export const ROW_FIELDS = {
  board: ['ticker', 'canonical', 'setup', 'families', 'market', 'reading',
    'highSignificance', 'why', 'degraded', 'failedFamilies'],
  teaser: ['ticker', 'setup', 'families', 'highSignificance', '_significant', 'driver'],
};

/** Views whose rows carry less than the stored row. `full` is not one of them. */
export const VIEWS = Object.keys(ROW_FIELDS);

export const DEFAULT_VIEW = FULL_VIEW;
export const MAX_LIMIT = 500;

/**
 * Read `?view=` and `?limit=` with the paranoid default.
 *
 * ⚠️ THE DEFAULT IS `full`, DELIBERATELY, AND IT IS NOT AN OVERSIGHT. A projection that defaults
 * to a narrow shape silently breaks any consumer not enumerated above — including one added next
 * month by someone who never reads this file. Each client asks for the view it can prove it needs;
 * anything that does not ask gets exactly what it got before this module existed.
 *
 * An unrecognised view is `full` for the same reason: a typo must cost bytes, never fields.
 */
export function parseBoardQuery(searchParams) {
  const get = (k) => (typeof searchParams?.get === 'function' ? searchParams.get(k) : searchParams?.[k]);
  const raw = get('view');
  const view = VIEWS.includes(raw) ? raw : FULL_VIEW;
  const n = Number.parseInt(get('limit') ?? '', 10);
  const limit = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LIMIT) : null;
  return { view, limit };
}

/** One row, reduced to a view's fields. Absent fields stay absent rather than becoming null. */
export function projectRow(row, view) {
  const fields = ROW_FIELDS[view];
  if (!fields || !row || typeof row !== 'object') return row;
  const out = {};
  for (const k of fields) if (k in row) out[k] = row[k];
  return out;
}

/**
 * Project and optionally truncate a board's rows.
 *
 * ⚠️ A TRUNCATED BOARD MUST NEVER READ AS THE WHOLE BOARD. `total` and `truncated` travel with the
 * rows, because "three rows" and "the three strongest of 178" are different claims and the second
 * is the true one. The teaser renders a link to the full board off exactly this.
 */
export function projectBoard(rows, { view = DEFAULT_VIEW, limit = null } = {}) {
  const all = Array.isArray(rows) ? rows : [];
  const sliced = limit == null ? all : all.slice(0, limit);
  return {
    rows: view === FULL_VIEW ? sliced : sliced.map((r) => projectRow(r, view)),
    total: all.length,
    truncated: sliced.length < all.length,
    view,
  };
}
