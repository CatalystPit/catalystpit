import { createHash, randomUUID } from 'node:crypto';
import { deliveryError, deliveryFailure, deliveryStage, confirmResend } from '../../../../lib/alerts/insider-delivery.mjs';
import { stagePage, drainQueue } from '../../../../lib/alerts/watchlist-queue.mjs';
import { db } from '../../../../lib/db';
import { insiderTrades, watchlist } from '../../../../lib/schema';
import { and, inArray, asc, sql } from 'drizzle-orm';
import { clerkClient } from '@clerk/nextjs/server';
import { recordJobRun } from '../../../../lib/job-heartbeat';
import { channelKey, alreadySent, insiderAccessionKey, ensureEvidenceAlertTables } from '../../../../lib/evidence-alerts';
import { SITE_URL } from '../../../../lib/seo';

export const runtime = 'nodejs';
export const maxDuration = 60;

// C2 — insider alerts. Emails each watcher when a NEW open-market Form 4 (P/S) is ingested
// for a ticker on their watchlist. Dedup via a KV watermark on inserted_at; first run just
// sets the watermark (no backlog blast). Send via Resend REST (no SDK). Graceful 503 until
// RESEND_API_KEY + ALERTS_FROM_EMAIL are set. Opt-out = remove the ticker from the watchlist.
const KV_TOKEN       = process.env.KV_REST_API_TOKEN;
const CRON_SECRET    = process.env.CRON_SECRET;
const RESEND_API_KEY = process.env.RESEND_API_KEY?.trim();
const FROM           = process.env.ALERTS_FROM_EMAIL?.trim();   // "CatalystPit Alerts <alerts@catalystpit.com>"
// The one canonical origin, not a second copy of it. This file emits absolute /ticker/ links into
// alert emails, and hardcoding the apex sent every recipient — and every crawler following a shared
// email — through a 307 to www, against the canonical host those pages declare.
const SITE           = SITE_URL;
const KV_BASE = process.env.KV_REST_API_URL || 'https://powerful-grouper-86116.upstash.io';
const LEGACY_KEY     = 'catalystpit:alerts:insider_watermark';
const MAX_FILINGS    = 800;   // safety cap per run
const MAX_EMAILS     = 300;   // safety cap per run

// A rollback must never read a JSON cursor as the legacy ISO timestamp.
const WATERMARK_KEY = LEGACY_KEY + ':v2';
const QUEUE = WATERMARK_KEY + ':pending';
const LOCK = WATERMARK_KEY + ':lock';

async function redis(...args) {
  if (!KV_TOKEN) throw Error('queue not configured');
  const r = await fetch(KV_BASE, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5000),
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw Error('queue unavailable');
  const data = await r.json();
  if (data.error || !Object.hasOwn(data, 'result')) throw Error('queue command failed');
  return data.result;
}

const eligible = () => and(inArray(insiderTrades.action, ['BUY', 'SELL']),
  sql`insider_trades.superseded_by IS NULL`);

async function load(cursor, now) {
  const rows = await db.select({
    id: insiderTrades.id, ticker: insiderTrades.ticker, accession: insiderTrades.accession,
    at: sql`${insiderTrades.insertedAt}::text`,
  }).from(insiderTrades).where(and(eligible(),
    sql`(${insiderTrades.insertedAt}, ${insiderTrades.id}) > (${cursor.at}::timestamptz, ${cursor.id}::integer)`,
    sql`${insiderTrades.insertedAt} <= ${now}::timestamptz`,
  )).orderBy(asc(insiderTrades.insertedAt), asc(insiderTrades.id)).limit(MAX_FILINGS);
  const tickers = [...new Set(rows.map(r => r.ticker))];
  const watchers = tickers.length ? await db.select({ userId: watchlist.userId, ticker: watchlist.ticker })
    .from(watchlist).where(inArray(watchlist.ticker, tickers)) : [];
  return { rows, watchers };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// One line per filing. Link to the evidence instead of attributing a joint filing's
// entire dollar amount to its first reporting owner.
async function deliver({ userId, ids }) {
  const rows = await deliveryStage('trade_read', () => db.selectDistinct({
    id: insiderTrades.id, ticker: insiderTrades.ticker, accession: insiderTrades.accession,
    date: insiderTrades.filingDate, action: insiderTrades.action,
  }).from(insiderTrades).innerJoin(watchlist, and(sql`${watchlist.userId} = ${userId}`,
    sql`${watchlist.ticker} = ${insiderTrades.ticker}`))
    .where(and(eligible(), inArray(insiderTrades.id, ids))).orderBy(asc(insiderTrades.id)));
  const filings = new Map();
  for (const row of rows) {
    const key = row.accession ? insiderAccessionKey(row.accession) : 'insider-row:' + row.id;
    if (!filings.has(key)) filings.set(key, { ...row, actions: new Set() });
    filings.get(key).actions.add(row.action);
  }
  const seen = await deliveryStage('ledger_read', () => alreadySent(userId, [...filings.keys()], 'email'));
  const pending = [...filings].filter(([key]) => !seen.has(key));
  if (!pending.length) return false;
  const client = await deliveryStage('identity_unavailable', () => clerkClient());
  let user;
  try { user = await client.users.getUser(userId); }
  catch (err) { if (err.status === 404) return false; throw deliveryError('identity_unavailable'); }
  const to = user.emailAddresses.find(e => e.id === user.primaryEmailAddressId)?.emailAddress;
  if (!to) throw deliveryError('recipient_email_missing');
  const lines = pending.map(([, f]) =>
    `<li><a href="${SITE}/ticker/${encodeURIComponent(f.ticker)}">${esc(f.ticker)}</a> · ${[...f.actions].join(' / ')} · ${esc(f.date ?? '')} · ${esc(f.accession || 'Form 4')}</li>`);
  const subject = 'New insider filings on your watchlist';
  const html = `<h2>Catalyst Pit</h2><p>${subject}</p><ul>${lines.join('')}</ul><p>To stop alerts for a ticker, remove it from your <a href="${SITE}/watchlist">watchlist</a>.</p>`;
  const key = createHash('sha256').update(JSON.stringify([userId, pending.map(([k]) => k)])).digest('hex');
  const res = await deliveryStage('provider_network', () => fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(7000),
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  }));
  await confirmResend(res);
  // One atomic receipt insert. A failed receipt retries the same provider key.
  const values = pending.map(([k, f]) => sql`(${userId}, ${channelKey('email', k)}, ${f.ticker}, 'insider', 'email')`);
  await deliveryStage('receipt_write', () => db.execute(sql`insert into evidence_alerts_sent (user_id, alert_key, ticker, family, channel)
    values ${sql.join(values, sql`, `)} on conflict (user_id, alert_key) do nothing`));
  return true;
}

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  if (!isVercelCron && (!CRON_SECRET || request.headers.get('authorization') !== `Bearer ${CRON_SECRET}`))
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const start = Date.now(), token = randomUUID();
  let locked = false;
  try {
    if (!RESEND_API_KEY || !FROM) throw deliveryError('email_config');
    locked = await redis('SET', LOCK, token, 'NX', 'EX', 90) === 'OK';
    if (!locked) return Response.json({ busy: true }, { status: 409 });
    await ensureEvidenceAlertTables();
    if (await redis('GET', WATERMARK_KEY) === null) {
      const legacy = await redis('GET', LEGACY_KEY);
      if (legacy !== null) await redis('SET', WATERMARK_KEY, legacy, 'NX');
    }
    const page = await stagePage({ redis, cursorKey: WATERMARK_KEY, queue: QUEUE, load,
      now: new Date(start - 60000).toISOString() });
    const result = await drainQueue({ redis, queue: QUEUE, limit: MAX_EMAILS, deliver,
      timeLeft: () => Date.now() - start < 40000 });
    await recordJobRun('insider-alerts', { ok: result.ok, seen: page.rows,
      note: `accepted ${result.sent}, failed ${result.failed}, pending ${result.pending}` +
        Object.entries(result.failureCodes).map(([code, n]) => ` · ${code}:${n}`).join('') });
    return Response.json({ ...page, ...result }, { status: result.ok ? 200 : 503 });
  } catch (err) {
    const { code } = deliveryFailure(err);
    await recordJobRun('insider-alerts', { ok: false, note: code === 'delivery_unknown' ? 'queue or delivery unavailable' : code });
    return Response.json({ ok: false }, { status: 503 });
  } finally {
    if (locked) await redis('EVAL', "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, LOCK, token).catch(() => {});
  }
}
