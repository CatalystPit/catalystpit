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
  if (!sorts.includes(sort) || !views.includes(view) || !['asc','desc'].includes(dir) ||
      !Number.isSafeInteger(page) || page < 0 || page > 100000) throw Error('Invalid screen settings');
  return { filters: decodeFilters(p.get('f')), sort, dir, view, page,
    ticker: (p.get('ticker') || '').trim().toUpperCase() };
}

export function screenQuery({ filters, sort, dir, page, ticker, view }, api = false) {
  const p = new URLSearchParams();
  if (api || Object.keys(filters).length) p.set(api ? 'filters' : 'f', JSON.stringify(filters));
  if (api || sort !== 'insiderNet90d') p.set('sort', sort);
  if (api || dir !== 'desc') p.set('dir', dir);
  if (api || page) p.set('page', String(page));
  if (ticker) p.set('ticker', ticker);
  if (!api && view !== 'Overview') p.set('view', view);
  return p.toString();
}

export function lastValidPage(page, total, size) {
  return Math.max(0, Math.min(page, Math.ceil(total / size) - 1));
}
