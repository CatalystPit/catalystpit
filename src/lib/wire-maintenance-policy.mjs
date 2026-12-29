// Fresh ingest and the independent one-minute backlog worker both used to run the same three
// maintenance UPDATEs after every invocation, even when the fresh sweep captured nothing.
// Keep immediate maintenance after new work, plus a five-minute quiet-sweep recovery pass if the
// backlog worker is unavailable. The backlog worker's own one-minute cadence is unchanged.
export function primaryMaintenanceReason({ sweep, enrichment, startedAt }) {
  const amounts = [sweep?.written, sweep?.folded, sweep?.projected?.sec, enrichment?.runs];
  // Unknown telemetry is not evidence of inactivity. Fail open as before.
  if (!Number.isFinite(startedAt) || amounts.some(n => !Number.isSafeInteger(n) || n < 0)) return 'unknown';
  if (amounts.some(n => n > 0)) return 'new-work';
  if (Math.floor(startedAt / 60_000) % 5 === 0) return 'recovery';
  return 'quiet';
}

export async function runPrimaryMaintenance(input, { parkExhausted, adoptClusterWording, applyTrustedFloor }) {
  const reason = primaryMaintenanceReason(input);
  if (reason === 'quiet') return { parked: 0, adopted: 0, floored: 0, skipped: true, reason };
  // Preserve the existing execution order and error propagation. In particular, do not swallow a
  // failed canonicalization or defer a just-arrived trusted headline until a future batch.
  const parked = await parkExhausted();
  const adopted = await adoptClusterWording();
  const floored = await applyTrustedFloor();
  return { parked, adopted, floored, skipped: false, reason };
}
