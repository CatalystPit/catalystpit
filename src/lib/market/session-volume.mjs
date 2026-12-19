// Latest session is included in the denominator, as in the original daily screen.
// Missing observations cannot be interpreted as shares traded. A real zero is valid.
export function sessionVolume({ volume, observations, known, average, minimum }) {
  const current = volume == null ? null : Number(volume);
  const actual = Number.isFinite(current) && current >= 0 ? current : null;
  const n = Number(observations);
  const baseline = Number(average);
  const valid = actual !== null && Number.isInteger(n) && n >= 2 && n <= 30 &&
    Number(known) === n && minimum != null && Number(minimum) >= 0 &&
    Number.isFinite(baseline) && baseline > 0;
  return { volume: actual, avgVol: valid ? baseline : null, relVol: valid ? actual / baseline : null };
}
