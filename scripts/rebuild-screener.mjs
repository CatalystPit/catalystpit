// Runs the production screener rebuild from this machine, printing the phase profile.
//
// ⚠️ THIS EXISTS BECAUSE THE OUTAGE COULD NOT BE DIAGNOSED FROM THE RECORD. On 2026-11-30 the
// 08:30 firing wrote no row and left no beat, which looks identical to a cron that never fired.
// The only way to tell a 300-second kill from a missed invocation is to measure what the rebuild
// actually costs, phase by phase, against the real database — and the same profile then ships in
// the heartbeat note so the next occurrence needs no local experiment.
//
// It writes to whatever DATABASE_URL points at, exactly as the cron does. Nothing is stubbed.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/rebuild-screener.mjs
//
// Local wall times are NOT Vercel's: every round trip carries this machine's latency to Neon on
// top of the server-side cost, so a phase measured here is an upper bound on the same phase in the
// region. That asymmetry is the useful direction — a phase that fits the budget from a home
// connection certainly fits it in us-east.
// ⚠️ AND IT RECORDS ITS OWN HEARTBEAT, LABELLED AS MANUAL. This is the other half of the
// 2026-11-30 outage: a manual rebuild on the 29th wrote all 18,056 rows at 15:04 and recorded
// nothing, so job:screener went on reading 08:31 and /api/health described a freshness the data did
// not have — in the lenient direction that time, but the same defect. A run that writes the whole
// universe is a run that happened. What must never happen is a beat claiming the CRON succeeded, so
// the note says who ran it.
import { rebuildScreener } from '../src/lib/screener-data.js';
import { recordJobRun } from '../src/lib/job-heartbeat.js';

const t0 = Date.now();
try {
  const res = await rebuildScreener();
  const phases = Object.entries(res.phase || {}).filter(([, v]) => v >= 500)
    .map(([k, v]) => `${k} ${Math.round(v / 1000)}s`).join(' ');
  await recordJobRun('screener', {
    ok: Number(res.upserts) > 0,
    seen: Number(res.upserts) || 0,
    note: `manual rebuild · ${res.universe} tickers · ${res.upserts} upserts · ${res.pruned} pruned`
      + (phases ? ` · ${phases}` : '')
      + (res.skipped?.length ? ` · skipped ${res.skipped.join(',')}` : '')
      + ` · ${Math.round((res.ms ?? 0) / 1000)}s`,
  }).catch((e) => console.error(`heartbeat not recorded: ${e.message}`));
  const { phase, skipped, snapshot, ...rest } = res;
  console.log('\nRESULT   ', JSON.stringify(rest));
  console.log('PHASES   ', Object.entries(phase || {}).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}s`).join('  '));
  const sum = Object.values(phase || {}).reduce((a, b) => a + b, 0);
  console.log('ACCOUNTED', `${(sum / 1000).toFixed(1)}s of ${((res.ms || 0) / 1000).toFixed(1)}s reported, ${((Date.now() - t0) / 1000).toFixed(1)}s wall`);
  console.log('SKIPPED  ', skipped?.length ? skipped.join(', ') : '(none)');
  process.exitCode = Number(res.upserts) > 0 ? 0 : 1;
} catch (e) {
  console.error(`\nFAILED after ${((Date.now() - t0) / 1000).toFixed(1)}s: ${e.message}`);
  console.error(e.stack?.split('\n').slice(1, 6).join('\n'));
  process.exitCode = 1;
}
