import { deliveryFailure } from './insider-delivery.mjs';

// A job contains only user and trade IDs. Reload the watchlist and amendments before delivery.
export function emailJobs(rows, watchers) {
  const byTicker = new Map();
  for (const { userId, ticker } of watchers) {
    if (!byTicker.has(ticker)) byTicker.set(ticker, new Set());
    byTicker.get(ticker).add(userId);
  }
  const users = new Map();
  for (const row of rows) for (const uid of byTicker.get(row.ticker) || []) {
    if (!users.has(uid)) users.set(uid, new Map());
    const groups = users.get(uid);
    const key = row.accession || 'row:' + row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row.id);
  }
  const jobs = [];
  for (const [userId, groups] of users) {
    const all = [...groups.values()];
    for (let i = 0; i < all.length; i += 30) {
      jobs.push(JSON.stringify({ userId, ids: all.slice(i, i + 30).flat() }));
    }
  }
  return jobs;
}

// Read old ISO watermarks without losing the time precision of subsequent PostgreSQL cursors.
export function cursorOf(raw) {
  if (raw === null) return null;
  const c = raw.startsWith('{') ? JSON.parse(raw) : { at: raw, id: 2147483647 };
  if (!Number.isFinite(Date.parse(c.at)) || !Number.isSafeInteger(c.id)) throw Error('invalid cursor');
  return c;
}

export async function stagePage({ redis, cursorKey, queue, load, now }) {
  const raw = await redis('GET', cursorKey);
  const cursor = cursorOf(raw);
  const { rows, watchers } = cursor ? await load(cursor, now) : { rows: [], watchers: [] };
  const jobs = emailJobs(rows, watchers);
  // A partial enqueue is safe to replay. The old cursor survives any failed ZADD.
  for (let i = 0; i < jobs.length; i += 100) {
    await redis('ZADD', queue, 'NX', ...jobs.slice(i, i + 100).flatMap(job => [Date.now(), job]));
  }
  const last = rows.at(-1);
  // Do not advance a quiet cursor past a transaction still committing in the database.
  if (!cursor || last) {
    const next = last ? JSON.stringify({ at: last.at, id: last.id }) : now;
    if (await redis('SET', cursorKey, next) !== 'OK') throw Error('cursor write failed');
  }
  return { initialized: !cursor, rows: rows.length, queued: jobs.length };
}

export async function drainQueue({ redis, queue, limit, deliver, timeLeft }) {
  const jobs = await redis('ZRANGE', queue, 0, limit - 1);
  let sent = 0, failed = 0, skipped = 0;
  const failureCodes = {};
  for (const job of jobs) {
    if (!timeLeft()) break;
    try {
      if (await deliver(JSON.parse(job))) sent++;
      else skipped++;
      await redis('ZREM', queue, job);
    } catch (err) {
      failed++;
      const { code, stop } = deliveryFailure(err);
      failureCodes[code] = (failureCodes[code] || 0) + 1;
      // Retry behind other recipients, including when the first 300 addresses all fail.
      await redis('ZADD', queue, 'XX', Date.now(), job);
      // Shared provider or database outage: preserve all pending jobs and stop
      // wasting identical attempts. The existing cron will retry next run.
      if (stop) break;
    }
  }
  return { sent, failed, skipped, pending: await redis('ZCARD', queue), ok: failed === 0, failureCodes };
}
