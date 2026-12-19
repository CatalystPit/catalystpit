export const GRID_SIZE = 12;
export function chartSymbols(input) {
  const items = String(input || '').toUpperCase().split(',');
  if (items.length > GRID_SIZE || items.some(s => !/^[A-Z][A-Z0-9.\-]{0,14}$/.test(s))) return [];
  return [...new Set(items)];
}

// Newest dates are read first in Postgres. Draw from oldest to newest.
export function priceLine(bars) {
  const points = bars.filter(b => b.close > 0 && Number.isFinite(b.close)).slice().reverse();
  if (points.length < 2) return null;
  const prices = points.map(b => b.close);
  const low = Math.min(...prices), high = Math.max(...prices);
  const path = prices.map((n,i) => {
    const x = 2 + i * 276 / (prices.length - 1);
    const y = high === low ? 45 : 82 - 74 * (n - low) / (high - low);
    return x.toFixed(2) + ',' + y.toFixed(2);
  }).join(' ');
  return { path, from:points[0], to:points.at(-1), count:points.length,
    change:100 * (prices.at(-1) / prices[0] - 1) };
}
