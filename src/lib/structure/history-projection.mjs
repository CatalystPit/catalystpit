// The only SQL fragments allowed here are these two literal, internal projections.
export const HISTORY_PROJECTION = 'date::text as date, open, high, low, close, volume';
export const EVIDENCE_PROJECTION = 'date::text as date, high, low, close';

// Preserve the previous loader's date cutoff, coercion and finite-HLC rule exactly.
// Open and volume are not part of the consensus evidence family; the public loader
// still returns both. Do not expose projected bars as full OHLCV data.
export function normaliseHistory(rows, { cutoff = null, evidenceOnly = false } = {}) {
  return rows.filter((r) => !cutoff || String(r.date) <= cutoff).map((r) => ({
    date: String(r.date),
    ...(evidenceOnly ? {} : { open: Number(r.open) }),
    high: Number(r.high), low: Number(r.low), close: Number(r.close),
    ...(evidenceOnly ? {} : { volume: Number(r.volume) || 0 }),
  })).filter((b) => Number.isFinite(b.close) && Number.isFinite(b.high) && Number.isFinite(b.low));
}
