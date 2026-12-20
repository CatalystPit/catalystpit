// Explain stored screener values against the requested filters. No extra market-data calls.
// Keep the supported types narrow: these keys use plain bool/enum/inclusive range predicates
// in buildConds. Other filter types must not be represented as if they were verified here.
const FIELDS = {
  assetType: { label: 'Asset type', type: 'enum' },
  insiderBuy90d: { label: 'Reported insider purchase (90 days)', type: 'bool', source: 'SEC Form 4 disclosures', link: 'insiders' },
  insiderBuyers90d: { label: 'Reported buyer names (90 days)', type: 'range', source: 'SEC Form 4 disclosures', link: 'insiders' },
  congressBuy90d: { label: 'Reported congressional purchase (90 days)', type: 'bool', source: 'Congressional disclosures', link: 'politicians' },
  fundNetQoq: { label: 'Net accumulating funds', type: 'range', source: 'SEC 13F · comparable filers, latest two quarters', link: 'institutions' },
  hasMaterial8k: { label: 'Material 8-K (7 days)', type: 'bool', source: 'SEC 8-K filings', link: 'scan' },
  relVol: { label: 'Relative volume', type: 'range', unit: '×', source: 'Completed-session volume / stored average volume', link: 'ticker' },
  rsi14: { label: '14-period RSI', type: 'range', source: 'Daily closing-price history', link: 'ticker' },
  price: { label: 'Screening price', type: 'range', unit: '$', source: 'Stored closing-price basis', link: 'ticker' },
  avgVol: { label: 'Average volume', type: 'range', source: 'Daily volume history', link: 'ticker' },
  perf3m: { label: '3-month performance', type: 'range', unit: '%', source: 'Daily closing-price history', link: 'ticker' },
};

const number = (v) => typeof v === 'number' && Number.isFinite(v);
const bound = (v) => (number(v) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))) ? Number(v) : null;
const fmt = (v, unit) => unit === '$' ? '$' + v : String(v) + (unit || '');
const sourceHref = (link, ticker) => {
  const href = '/ticker/' + encodeURIComponent(ticker);
  return link === 'insiders' ? href + '/insiders' : link === 'ticker' ? href : link ? '/' + link : null;
};

// Conditions come from current filter state, never a second definition of a named preset.
export function evidenceCriteria(filters = {}, dropped = []) {
  const excluded = new Set(dropped);
  return Object.entries(filters).flatMap(([key, condition]) => {
    if (!Object.hasOwn(FIELDS, key) || excluded.has(key) || !condition || typeof condition !== 'object') return [];
    const field = FIELDS[key];
    if (field.type === 'bool' && typeof condition.eq === 'boolean') return [{ key, ...field, eq: condition.eq }];
    if (field.type === 'enum' && typeof condition.eq === 'string' && condition.eq) return [{ key, ...field, eq: condition.eq }];
    if (field.type === 'range') {
      const min = bound(condition.min), max = bound(condition.max);
      // Do not explain a malformed bound as though it were not requested.
      if ((condition.min != null && condition.min !== '' && min == null) ||
          (condition.max != null && condition.max !== '' && max == null)) return [];
      if (min != null || max != null) return [{ key, ...field, min, max }];
    }
    return [];
  });
}

export function rowEvidence(row, criteria) {
  return criteria.map(({ key, label, type, unit, source, link, eq, min, max }) => {
    const value = row[key];
    const known = type === 'range' ? number(value) : type === 'bool' ? typeof value === 'boolean' : typeof value === 'string' && value !== '';
    const required = type === 'range'
      ? [min != null ? '≥ ' + fmt(min, unit) : null, max != null ? '≤ ' + fmt(max, unit) : null].filter(Boolean).join(' and ')
      : type === 'bool' ? (eq ? 'Yes' : 'No') : eq;
    const matches = known && (type === 'range'
      ? (min == null || value >= min) && (max == null || value <= max)
      : value === eq);
    return {
      key, label, required, source, href: sourceHref(link, row.ticker),
      actual: !known ? 'Unavailable' : type === 'bool' ? (value ? 'Yes' : 'No') : fmt(value, unit),
      status: !known ? 'unknown' : matches ? 'match' : 'mismatch',
    };
  });
}
