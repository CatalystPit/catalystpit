// Manual, read-only snapshots: no scheduled job, DDL, statistics reset, EXPLAIN ANALYZE or new
// infrastructure. Run with the existing environment, never paste a database URL into a command.
//   node --env-file=.env.local scripts/neon-cost-audit.mjs --capture before.json
//   node --env-file=.env.local scripts/neon-cost-audit.mjs --capture after.json
//   node scripts/neon-cost-audit.mjs --compare before.json after.json
import { readFileSync, writeFileSync } from 'node:fs';
import { SNAPSHOT_SQL, snapshotFromRows, compareSnapshots } from './lib/neon-cost-snapshot.mjs';

const [mode, a, b] = process.argv.slice(2);
try {
  if (mode === '--capture' && a && !b) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is unavailable; no query was run');
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql.query(SNAPSHOT_SQL);
    const snapshot = snapshotFromRows(rows);
    writeFileSync(a, JSON.stringify(snapshot, null, 2), { flag: 'wx', mode: 0o600 });
    console.log(`Captured ${snapshot.statements.length} statement statistics at ${snapshot.captured_at}. No query text saved.`);
    if (!snapshot.all_stats_visible) console.log('WARNING: role may not see the whole workload; do not treat this snapshot as complete.');
  } else if (mode === '--compare' && a && b) {
    const data = compareSnapshots(JSON.parse(readFileSync(a, 'utf8')), JSON.parse(readFileSync(b, 'utf8')));
    console.log(JSON.stringify(data, null, 2));
    console.log('Rows returned and shared/temp blocks are attribution proxies, not Neon billable bytes or CU-hours.');
    if (data.partial) console.log('WARNING: statistics visibility, eviction or reset limitation detected; delta is incomplete.');
  } else {
    console.log('Usage: --capture path.json | --compare before.json after.json');
    process.exitCode = 2;
  }
} catch (e) {
  // Provider error details can contain connection information. Do not print a provider message
  // when a capture cannot run; comparison errors contain only our local input validation.
  console.error(mode === '--capture' ? 'Read-only capture failed. Check database access, pg_stat_statements, and output path.' : e.message);
  process.exitCode = 1;
}
