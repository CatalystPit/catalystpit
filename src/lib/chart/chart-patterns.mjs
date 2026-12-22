// Shared authority for the screener and chart discovery. Inputs must be validated daily OHLC.
// ── candlestick detection (last candle; engulfing needs the prior candle) ──
export function detectCandle(cur, prev) {
  if (!cur || cur.open == null || cur.close == null || cur.high == null || cur.low == null) return null;
  const range = cur.high - cur.low; if (!(range > 0)) return null;
  if (prev && prev.open != null) {
    const pBull = prev.close > prev.open, pBear = prev.close < prev.open;
    const cBull = cur.close > cur.open, cBear = cur.close < cur.open;
    if (cBull && pBear && cur.open <= prev.close && cur.close >= prev.open) return 'Engulfing';
    if (cBear && pBull && cur.open >= prev.close && cur.close <= prev.open) return 'Engulfing';
  }
  const body = Math.abs(cur.close - cur.open);
  const upper = cur.high - Math.max(cur.open, cur.close);
  const lower = Math.min(cur.open, cur.close) - cur.low;
  if (body <= range * 0.1) return 'Doji';
  if (body >= range * 0.9) return 'Marubozu';
  if (lower >= body * 2 && upper <= body * 0.6) return 'Hammer';
  if (upper >= body * 2 && lower <= body * 0.6) return 'Shooting Star';
  return null;
}

// least-squares fit over x = 0..n-1 → { slope, r2 }
function linReg(ys) {
  const n = ys.length; if (n < 2) return { slope: 0, r2: 0 };
  const xm = (n - 1) / 2, ym = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = i - xm, dy = ys[i] - ym; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return { slope: sxx ? sxy / sxx : 0, r2: (sxx && syy) ? (sxy * sxy) / (sxx * syy) : 0 };
}

// ── chart-pattern heuristic over the last ~40 sessions (conservative; tags only on clear signals) ──
export function detectPattern(arr) {
  const w = arr.slice(-40); if (w.length < 20) return null;
  const closes = w.map((a) => a.close), highs = w.map((a) => a.high), lows = w.map((a) => a.low);
  const last = closes[closes.length - 1]; if (!(last > 0)) return null;
  const { slope, r2 } = linReg(closes);
  const drift = (slope * closes.length) / last;   // total trend move over window, as % of price
  if (r2 >= 0.6) {                                 // clean linear channel
    if (drift > 0.05) return 'Channel Up';
    if (drift < -0.05) return 'Channel Down';
  }
  // Double top/bottom: matched extremes in each half, reversal off them
  const half = Math.floor(w.length / 2);
  const max1 = Math.max(...highs.slice(0, half)), max2 = Math.max(...highs.slice(half));
  const min1 = Math.min(...lows.slice(0, half)), min2 = Math.min(...lows.slice(half));
  const mid = lows.slice(Math.floor(w.length * 0.3), Math.floor(w.length * 0.7));
  const trough = mid.length ? Math.min(...mid) : last;
  if (Math.abs(max1 - max2) / Math.max(max1, max2) < 0.03 && trough < Math.max(max1, max2) * 0.93 && last < Math.max(max1, max2) * 0.98) return 'Double Top';
  if (Math.abs(min1 - min2) / Math.max(min1, min2) < 0.03 && last > Math.min(min1, min2) * 1.02) return 'Double Bottom';
  // Converging range → Triangle (lower highs + higher lows)
  const hi = linReg(highs), lo = linReg(lows);
  if (hi.slope < 0 && lo.slope > 0) return 'Triangle';
  return null;
}

