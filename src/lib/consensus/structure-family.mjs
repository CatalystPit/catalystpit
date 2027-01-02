// Pure adapter from market structure to the consensus evidence family.
// This is deliberately the only consumer of the HLC-only evidence read.
import { familyValue } from './consensus-v1.mjs';

export function structureFamily(s) {
  if (!s || !s.available || !s.daily?.available) {
    return familyValue({ family: 'structure', evidenceCount: 0 });
  }

  const STATE = { uptrend: 'higher-highs-and-lows', downtrend: 'lower-highs-and-lows', range: 'no-clear-sequence' };
  const state = STATE[s.daily.trend] || 'no-clear-sequence';
  if (!STATE[s.daily.trend]) {
    // insufficient-history and anything unrecognised are INACTIVE, never silently "no clear
    // sequence" — an engine that could not read the series has not said the series is neutral.
    if (s.daily.trend !== 'range') return familyValue({ family: 'structure', evidenceCount: 0 });
  }

  const reasons = [];
  for (const r of (s.daily.trendReasons || []).slice(0, 2)) reasons.push(`Daily: ${r}`);
  if (s.weekly?.available && s.weekly.trend) {
    reasons.push(`Weekly structure reads ${String(s.weekly.trend).replace(/-/g, ' ')}`);
  }
  if (s.daily.structuralDisruption?.note) reasons.push(s.daily.structuralDisruption.note);
  if (Number.isFinite(s.daily.priceSincePivotPct) && s.daily.trendAsOfPivot) {
    reasons.push(`${s.daily.priceSincePivotPct >= 0 ? '+' : ''}${s.daily.priceSincePivotPct}% since the `
      + `${s.daily.trendAsOfPivot} pivot this structure was confirmed on`);
  }

  return familyValue({
    family: 'structure',
    direction: state === 'higher-highs-and-lows' ? 1 : state === 'lower-highs-and-lows' ? -1 : 0,
    strength: 1, freshness: 1,
    // Quality is high because this is computed from our own point-in-time engine over price data we
    // hold, not inferred from a third party.
    quality: 0.95,
    evidenceCount: Number(s.daily.swings?.count) || 0,
    state,
    trend: s.weekly?.available ? `weekly-${s.weekly.trend}` : null,
    reasons,
    refs: [],
    dates: { confirmedOn: s.daily.trendAsOfPivot ?? null, priceDate: s.priceDate ?? null },
  });
}
