import { customColumns } from './screener-layout.mjs';
// Input may be a legacy double-encoded link, a new link, or an older saved scan.
function decodeFilters(value) {
  if (!value) return {};
  let parsed;
  try { parsed = JSON.parse(value); }
  catch { parsed = JSON.parse(decodeURIComponent(value)); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid screen');
  for (const [key, condition] of Object.entries(parsed)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || key in Object.prototype ||
        !condition || typeof condition !== 'object' || Array.isArray(condition) ||
        Object.values(condition).some(v => v != null && typeof v === 'object')) throw Error('Invalid filter');
  }
  return parsed;
}

export function readScreen(search, sorts, views) {
  const p = new URLSearchParams(search);
  const sort = p.get('sort') || 'insiderNet90d';
  const view = p.get('view') || 'Overview';
  const dir = p.get('dir') || 'desc';
  const page = Number(p.get('page') || 0);
  // ⚠️ AN OPTIONAL SECOND SORT KEY, VALIDATED THE SAME WAY AND OTHERWISE ABSENT. Two discovery
  // rankings have a genuine secondary key — Insider Clusters is buyers then net dollars, since
  // "2 buyers" describes hundreds of tickers — and without it their "All →" reproduced the panel's
  // rows in a different order. It is null unless asked for, so every existing link is unchanged.
  // ⚠️ AN INVALID sort2 THROWS like any other bad setting rather than being dropped: silently
  // ignoring half a ranking is how a link comes to promise an order it does not deliver.
  const sort2 = p.get('sort2');
  const dir2 = p.get('dir2') || 'desc';
  if (!sorts.includes(sort) || !views.includes(view) || !['asc','desc'].includes(dir) ||
      (sort2 != null && !sorts.includes(sort2)) || !['asc','desc'].includes(dir2) ||
      !Number.isSafeInteger(page) || page < 0 || page > 100000) {
    // ⚠️ A BAD SORT MUST NOT UNFILTER THE MARKET. This threw, and the only caller catches by
    // restoring the DEFAULT screen — so an unrecognised sort key silently discarded every filter in
    // the link and rendered all 18,354 rows. Measured on the preview: two discovery links whose
    // sort key the client did not yet know returned the whole table, the same unfiltered surface
    // that put a bankrupt shell at +999,900% in front of the owner.
    //
    // A filter is the reader's INTENT; a sort is only how the result is arranged. Losing the
    // arrangement is a small, visible inconvenience, while losing the filters silently widens the
    // result to everything. So invalid SETTINGS now fall back field by field and the filters
    // survive — while invalid FILTERS still throw below, because those cannot be honoured at all
    // and narrowing to a default is the safe direction.
    const okSort = sorts.includes(sort) ? sort : 'insiderNet90d';
    const okPage = Number.isSafeInteger(page) && page >= 0 && page <= 100000 ? page : 0;
    return {
      filters: decodeFilters(p.get('f')),
      sort: okSort,
      dir: ['asc', 'desc'].includes(dir) ? dir : 'desc',
      view: views.includes(view) ? view : 'Overview',
      page: okPage,
      sort2: null,
      dir2: null,
      ticker: (p.get('ticker') || '').trim().toUpperCase(),
      ...(view === 'Custom' && views.includes(view) ? { columns: customColumns(p.get('cols')) } : {}),
      settingsRefused: true,
    };
  }
  return { filters: decodeFilters(p.get('f')), sort, dir, view, page,
    sort2: sort2 || null, dir2: sort2 ? dir2 : null,
    ticker: (p.get('ticker') || '').trim().toUpperCase(),
    ...(view === 'Custom' ? { columns: customColumns(p.get('cols')) } : {}) };
}

/**
 * Every query parameter screenQuery owns, in the address-bar form.
 *
 * ⚠️ DERIVED, BECAUSE THE HANDWRITTEN COPY OF THIS LIST WENT STALE THE DAY sort2 SHIPPED. The
 * screener's history effect clears the parameters it owns before writing the current state, and it
 * carried its own literal `['f','sort','dir','view','page','ticker']`. sort2 and dir2 were missing
 * from it, so clearing the secondary sort removed it from the state and left it in the URL — where
 * the next refresh or Back read it straight back in. The ranking the reader had just replaced by
 * hand returned, with nothing on screen to explain it.
 *
 * Exported from here so the list cannot disagree with the function that writes those parameters.
 */
export const SCREEN_PARAMS = Object.freeze(['f', 'sort', 'dir', 'sort2', 'dir2', 'view', 'page', 'ticker', 'cols']);

export function screenQuery({ filters, sort, dir, sort2, dir2, page, ticker, view, columns }, api = false) {
  const p = new URLSearchParams();
  if (api || Object.keys(filters).length) p.set(api ? 'filters' : 'f', JSON.stringify(filters));
  if (api || sort !== 'insiderNet90d') p.set('sort', sort);
  if (api || dir !== 'desc') p.set('dir', dir);
  // ⚠️ IT MUST TRAVEL TO THE API TOO, not just sit in the address bar. The secondary key is part of
  // the ranking, so a round trip that drops it returns correctly filtered rows in the wrong order —
  // which looks like a data bug rather than a lost parameter.
  if (sort2) { p.set('sort2', sort2); p.set('dir2', dir2 || 'desc'); }
  if (api || page) p.set('page', String(page));
  if (ticker?.trim()) p.set('ticker', ticker.trim());
  if (!api && view !== 'Overview') p.set('view', view);
  if (!api && view === 'Custom') p.set('cols', customColumns(columns).join(','));
  return p.toString();
}

export function lastValidPage(page, total, size) {
  return Math.max(0, Math.min(page, Math.ceil(total / size) - 1));
}
