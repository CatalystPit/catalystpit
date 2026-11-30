// Records the heartbeat for a screener rebuild that has already run, labelled as manual.
//
// One-off: scripts/rebuild-screener.mjs now beats for itself, but the repair run that restored
// production's data on 2026-11-30 happened before it did, and leaving job:screener reading
// 2026-11-29 08:31 while screener_stocks carried 18,096 rows written minutes ago would have
// repeated — in the strict direction — exactly the defect that made the outage invisible.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/beat-manual-screener.mjs "<note>" <upserts>
import { recordJobRun } from '../src/lib/job-heartbeat.js';

const note = process.argv[2];
const seen = Number(process.argv[3]) || 0;
if (!note) { console.error('a note is required: it is the only thing that says who ran this'); process.exit(1); }
await recordJobRun('screener', { ok: seen > 0, seen, note });
console.log(`recorded: ok=${seen > 0} seen=${seen} note=${note}`);
