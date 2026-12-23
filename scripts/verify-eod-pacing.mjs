import assert from 'node:assert/strict';
import { AppendBudgetEnded, pacedAppendRequest, runAppendWorkers } from '../src/lib/market/eod-pacing.mjs';

const starts = [];
let now = 0;
let active = 0;
let maximum = 0;
const pending = [];
const request = pacedAppendRequest(async (ticker) => {
  starts.push({ ticker, at: now });
  maximum = Math.max(maximum, ++active);
  await new Promise((resolve) => pending.push(resolve));
  active--;
}, { paceMs: 150, deadline: 10_000, clock: () => now, sleep: async (ms) => { now += ms; } });
const tick = () => new Promise((resolve) => setImmediate(resolve));
const done = [];
const pass = runAppendWorkers(['A', 'B', 'C', 'D', 'E', 'F'], async (ticker) => {
  await request(ticker);
  // A share-class or split retry shares the exact same rate limiter.
  if (ticker === 'A') await request('A-retry');
  done.push(ticker);
}, { deadline: 10_000, clock: () => now });
await tick();
assert.equal(starts.length, 3, 'three requests overlap rather than waiting for each other');
assert.equal(maximum, 3, 'the worker cap also bounds in-flight work');
for (let turns = 0; turns < 20 && done.length < 6; turns++) {
  for (const release of pending.splice(0)) release();
  await tick();
}
await pass;
assert.deepEqual([...done].sort(), ['A', 'B', 'C', 'D', 'E', 'F']);
assert.equal(starts.length, 7);
assert.ok(starts.every((r, i) => i === 0 || r.at - starts[i - 1].at >= 150), 'all starts, including retries, respect quota pacing');
assert.equal(active, 0, 'all admitted requests finish before reporting');

let clock = 0;
const admitted = [];
const complete = [];
const limited = pacedAppendRequest(async (ticker) => { admitted.push(ticker); }, {
  paceMs: 150, deadline: 200, clock: () => clock, sleep: async (ms) => { clock += ms; },
});
await runAppendWorkers(['X', 'Y', 'Z', 'W'], async (ticker) => {
  await limited(ticker);
  if (ticker === 'X') await limited('X-retry');
  complete.push(ticker);
}, { deadline: 200, clock: () => clock });
assert.deepEqual(admitted, ['X', 'Y']);
assert.deepEqual(complete, ['Y'], 'a ticker awaiting a budget-limited retry is not counted complete');
await assert.rejects(limited('late'), AppendBudgetEnded);
assert.deepEqual(admitted, ['X', 'Y'], 'no request starts beyond the budget');

let failed = 0;
const recover = pacedAppendRequest(async (ticker) => {
  if (ticker === 'bad') { failed++; throw new Error('vendor failure'); }
  return ticker;
}, { paceMs: 0, deadline: 100, clock: () => 0 });
await assert.rejects(recover('bad'), /vendor failure/);
assert.equal(await recover('good'), 'good');
assert.equal(failed, 1, 'vendor failure does not poison the next request');
console.log('PASS: bounded parallel append, shared request pacing, budget deferral and failure recovery');
