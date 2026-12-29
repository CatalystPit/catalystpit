import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { primaryMaintenanceReason, runPrimaryMaintenance } from '../src/lib/wire-maintenance-policy.mjs';

const input = (minute, changes = {}) => ({ startedAt: Date.UTC(2026, 11, 29, 18, minute),
  sweep: { written: 0, folded: 0, projected: { sec: 0 } }, enrichment: { runs: 0 }, ...changes });
const calls = [];
const fns = { parkExhausted: async () => { calls.push('park'); return 1; },
  adoptClusterWording: async () => { calls.push('adopt'); return 2; },
  applyTrustedFloor: async () => { calls.push('floor'); return 3; } };

assert.equal(primaryMaintenanceReason(input(1)), 'quiet');
assert.deepEqual(await runPrimaryMaintenance(input(1), fns), {parked: 0, adopted: 0, floored: 0, skipped: true, reason: 'quiet'});
assert.deepEqual(calls, []);
assert.equal(primaryMaintenanceReason(input(5)), 'recovery');
assert.deepEqual(await runPrimaryMaintenance(input(5), fns), {parked: 1, adopted: 2, floored: 3, skipped: false, reason: 'recovery'});
assert.deepEqual(calls, ['park', 'adopt', 'floor']);
for (const override of [{written: 1}, {folded: 1}, {projected: {sec: 1}}]) {
  const x = input(1); Object.assign(x.sweep, override);
  assert.equal(primaryMaintenanceReason(x), 'new-work');
  calls.length = 0;
  assert.equal((await runPrimaryMaintenance(x, fns)).skipped, false);
  assert.deepEqual(calls, ['park', 'adopt', 'floor']);
}
assert.equal(primaryMaintenanceReason(input(1, { enrichment: { runs: 1 } })), 'new-work');
assert.equal(primaryMaintenanceReason(input(1, { sweep: undefined })), 'unknown');
assert.equal(primaryMaintenanceReason(input(1, { startedAt: NaN })), 'unknown');
assert.equal(primaryMaintenanceReason(input(1, { sweep: { written: -1, folded: 0, projected: {sec: 0} } })), 'unknown');
await assert.rejects(() => runPrimaryMaintenance(input(5), { ...fns, parkExhausted: async () => { throw Error('db'); } }), /db/);

let quiet = 0, recovery = 0;
for (let min = 0; min < 60; min++) {
  if (primaryMaintenanceReason(input(min)) === 'quiet') quiet++;
  else recovery++;
}
assert.equal(quiet, 48); assert.equal(recovery, 12);
const crons = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).crons;
assert.equal(crons.find(c => c.path === '/api/cron/primary-sources').schedule, '* * * * *');
assert.equal(crons.find(c => c.path === '/api/cron/news-enrich').schedule, '* * * * *');
assert.ok(!crons.some(c => c.path === '/api/cron/enrich-options'), 'retired, no-op options route no longer scheduled');
console.log('PASS: both news workers keep cadence; fresh/projected work runs maintenance immediately; quiet fresh sweep retains 5-minute recovery; 48/60 quiet passes skipped.');
