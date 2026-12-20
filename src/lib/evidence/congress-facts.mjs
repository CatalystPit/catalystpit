// Disclosed action, not a directional opinion. Unknown is never a sale.
export function congressDisclosureSide(rows) {
  const sides = new Set((rows || []).map(row => {
    const action = String(row?.action || '').trim().toUpperCase().replace(/[_-]+/g, ' ');
    if (/^(BUY|PURCHASE)(?:\s|$)/.test(action)) return 'buy';
    if (/^(SELL|SALE)(?:\s|$)/.test(action)) return 'sell';
    return 'unknown';
  }));
  if (!sides.size || sides.has('unknown')) return 'unknown';
  return sides.size === 1 ? [...sides][0] : 'mixed';
}
