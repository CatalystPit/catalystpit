// The list is the board's exact selected membership, including names too small to draw.
// Nulls never rank as zero. Sorting copies the rows, never mutates the heatmap snapshot.
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
export const CONSTITUENT_SORTS = ['cap', 'gainers', 'losers', 'ticker'];
export function sortConstituents(rows, order = 'cap') {
  const key = order === 'cap' ? 'marketCap' : 'pct';
  return [...(rows || [])].filter(r => r?.ticker).sort((a,b) => {
    const tickers = a.ticker.localeCompare(b.ticker);
    if (order === 'ticker') return tickers;
    const av = number(a[key]), bv = number(b[key]);
    if (av === null || bv === null) return av === bv ? tickers : av === null ? 1 : -1;
    return (order === 'losers' ? av-bv : bv-av) || tickers;
  });
}
