// Read-only query attribution. Postgres returned rows and block reads are workload indicators,
// NOT measured network bytes or Neon-billed compute; compare with the usage console separately.
export const SNAPSHOT_SQL = `
  SELECT info.stats_reset::text AS stats_reset, info.dealloc::text AS dealloc,
         statement_timestamp()::text AS captured_at, current_database() AS database_name,
         (SELECT oid::text FROM pg_database WHERE datname = current_database()) AS database_id,
         pg_has_role(current_user, 'pg_read_all_stats', 'USAGE') AS all_stats_visible,
         s.queryid::text AS queryid, s.userid::text AS userid, s.toplevel,
         left(s.query, 1000) AS query_sample, s.calls::text AS calls,
         s.rows::text AS rows, s.total_exec_time::text AS exec_ms,
         s.shared_blks_read::text AS shared_blks_read,
         s.temp_blks_written::text AS temp_blks_written
    FROM pg_stat_statements_info info
    LEFT JOIN pg_stat_statements s ON s.dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
      AND s.queryid IS NOT NULL`;

const counters = ['calls', 'rows', 'shared_blks_read', 'temp_blks_written'];
const relations = ['fund_holdings_breadth_state', 'fund_holdings_breadth', 'fund_holdings',
  'fund_filings', 'ticker_daily_candles', 'primary_events', 'feed_state', 'insider_trades',
  'congress_trades', 'congressional_trades', 'screener', 'watchlist', 'portfolio', 'consensus'];
function family(sample) {
  const lower = String(sample ?? '').toLowerCase();
  const found = relations.filter(t => new RegExp(`\\b${t}\\b`).test(lower));
  return found.length ? found.join('+') : 'other';
}
function intCounter(value) {
  const str = String(value);
  if (!/^\d+$/.test(str)) throw new Error('Invalid statement counter');
  return BigInt(str).toString();
}
function millis(value) {
  const n = Number(value);
  if (value == null || !Number.isFinite(n) || n < 0) throw new Error('Invalid execution time');
  return n;
}
export function snapshotFromRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('No pg_stat_statements metadata returned');
  const meta = rows[0];
  if (!meta.stats_reset || !Number.isFinite(Date.parse(meta.captured_at)) || !meta.database_id) {
    throw new Error('Missing query-statistics reset/capture metadata');
  }
  const statements = rows.filter(r => r.queryid != null).map(r => ({
    id: `${r.userid}:${r.queryid}:${r.toplevel === true || r.toplevel === 'true' ? 1 : 0}`,
    queryid: String(r.queryid), family: family(r.query_sample),
    ...Object.fromEntries(counters.map(k => [k, intCounter(r[k])])), exec_ms: millis(r.exec_ms),
  }));
  // Do not retain query_sample or credentials in the file: IDs + relation families give a safe
  // initial attribution; only an authorized operator needs the full normalized SQL later.
  return { version: 1, captured_at: meta.captured_at, stats_reset: meta.stats_reset,
    database_id: String(meta.database_id), database_name: meta.database_name,
    all_stats_visible: meta.all_stats_visible === true || meta.all_stats_visible === 'true',
    dealloc: intCounter(meta.dealloc), statements };
}

export function compareSnapshots(before, after) {
  if (before.version !== 1 || after.version !== 1 || before.database_id !== after.database_id ||
      before.database_name !== after.database_name) throw new Error('Snapshots are not from the same database');
  if (before.stats_reset !== after.stats_reset) throw new Error('Statement statistics reset: capture a new baseline');
  const hours = (Date.parse(after.captured_at) - Date.parse(before.captured_at)) / 3_600_000;
  if (!Number.isFinite(hours) || hours <= 0) throw new Error('Snapshots must be chronological');
  if (BigInt(after.dealloc) < BigInt(before.dealloc)) throw new Error('Statement metadata reset');
  const prior = new Map(before.statements.map(s => [s.id, s]));
  const current = new Set(after.statements.map(s => s.id));
  const lost = before.statements.filter(s => !current.has(s.id)).length;
  const delta = [];
  let reset = 0;
  for (const s of after.statements) {
    const old = prior.get(s.id);
    const d = Object.fromEntries(counters.map(k => [k, BigInt(s[k]) - BigInt(old?.[k] ?? 0)]));
    const exec = s.exec_ms - (old?.exec_ms ?? 0);
    if (exec < 0 || Object.values(d).some(n => n < 0n)) { reset++; continue; }
    delta.push({ id: s.id, queryid: s.queryid, family: s.family, exec_ms: exec,
      ...Object.fromEntries(counters.map(k => [k, d[k].toString()])) });
  }
  const by = k => [...delta].sort((a, b) => k === 'exec_ms' ? b[k] - a[k]
    : BigInt(b[k]) > BigInt(a[k]) ? 1 : BigInt(b[k]) < BigInt(a[k]) ? -1 : 0).slice(0, 15);
  const evictions = BigInt(after.dealloc) - BigInt(before.dealloc);
  const masked = !before.all_stats_visible || !after.all_stats_visible;
  return { hours, partial: masked || evictions > 0n || lost > 0 || reset > 0, masked, lost, reset,
    evictions: evictions.toString(),
    totals: { ...Object.fromEntries(counters.map(k => [k, delta.reduce((s, d) => s + BigInt(d[k]), 0n).toString()])),
      exec_ms: delta.reduce((s, d) => s + d.exec_ms, 0) },
    top: Object.fromEntries([...counters, 'exec_ms'].map(k => [k, by(k)])) };
}
