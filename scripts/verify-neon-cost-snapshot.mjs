import assert from 'node:assert/strict';
import { snapshotFromRows, compareSnapshots, SNAPSHOT_SQL } from './lib/neon-cost-snapshot.mjs';
const row = (overrides = {}) => ({ stats_reset: '2026-12-19T00:00:00Z', dealloc: '3',
  captured_at: '2026-12-29T00:00:00Z', database_name: 'neondb', database_id: '123', all_stats_visible: true,
  queryid: '-1111111111111111111', userid: '111', toplevel: true,
  query_sample: 'select * from fund_holdings_breadth where ticker = $1 /*private comment*/',
  calls: '100', rows: '100000', shared_blks_read: '9007199254740993', temp_blks_written: '10', exec_ms: '900', ...overrides });
const before = snapshotFromRows([row()]);
const after = snapshotFromRows([row({ captured_at: '2026-12-29T12:00:00Z', calls: '150', rows: '200000',
  shared_blks_read: '9007199254741993', temp_blks_written: '12', exec_ms: '1500' }),
  row({ captured_at: '2026-12-29T12:00:00Z', queryid: '2', query_sample: 'select * from primary_events', calls: '4', rows: '3', shared_blks_read: '2', temp_blks_written: '0', exec_ms: '2' })]);
assert.equal(before.statements[0].family, 'fund_holdings_breadth');
assert.ok(!JSON.stringify(before).includes('private comment'));
assert.ok(!JSON.stringify(before).includes('select *'));
const delta = compareSnapshots(before, after);
assert.equal(delta.hours, 12);
assert.equal(delta.partial, false);
assert.deepEqual(delta.totals, { calls: '54', rows: '100003', shared_blks_read: '1002', temp_blks_written: '2', exec_ms: 602 });
assert.equal(delta.top.rows[0].queryid, before.statements[0].queryid);
assert.equal(delta.top.exec_ms[1].family, 'primary_events');
assert.throws(() => compareSnapshots(after, before), /chronological/);
assert.throws(() => compareSnapshots(before, {...after, database_id: '124'}), /same database/);
assert.throws(() => compareSnapshots(before, {...after, stats_reset: 'changed'}), /reset/);
assert.throws(() => compareSnapshots(before, {...after, dealloc: '2'}), /metadata reset/);
assert.equal(compareSnapshots(before, {...after, dealloc: '4'}).partial, true);
assert.equal(compareSnapshots(before, {...after, all_stats_visible: false}).masked, true);
assert.equal(compareSnapshots(before, {...after, statements: after.statements.slice(1)}).lost, 1);
assert.equal(compareSnapshots(before, {...after, statements: [{...after.statements[0], calls: '1'}]}).reset, 1);
assert.throws(() => snapshotFromRows([]), /metadata/);
assert.throws(() => snapshotFromRows([row({rows: -1})]), /counter/);
assert.equal(snapshotFromRows([row({queryid: null})]).statements.length, 0);
assert.match(SNAPSHOT_SQL.trimStart(), /^SELECT/);
assert.doesNotMatch(SNAPSHOT_SQL, /pg_stat_statements_reset|EXPLAIN|\b(?:DELETE|UPDATE|INSERT|ALTER|CREATE|DROP)\b/i);
console.log('PASS: safe read-only snapshots; exact counter deltas, per-query ranking, reset/eviction detection, no raw query text.');
