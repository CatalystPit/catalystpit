import { sql, eq, and, inArray, desc, gt, asc } from 'drizzle-orm';
import { db } from './db';
import { alerts, screenerStocks, eightkFilings, pitNotifications } from './schema';
import { getQuotes } from './market-data';
import { ensureNotifTables } from './notifications';
import { buildConds } from './screener-filters';
import { CUSTOM_ALERT_TYPES, CUSTOM_KEYS, EVIDENCE_FAMILY, validThreshold, armedSince, evaluateCustomAlert } from './alerts/custom-alert-rules.mjs';
import { loadCustomAlertData } from './alerts/custom-alert-data';
import { userError } from './user-error.mjs';

// ─────────────────────────────────────────────────────────────────────────────
//  Centralized alert engine. Rules live in `alerts` (per user); a cron calls
//  evaluateAlerts() which checks each active rule against current data and fires
//  an in-app notification (the existing bell) when triggered. One-shot by default
//  (active→false on fire) so it never spams; the user re-arms from the panel.
//  Adding a new alert type = add it to ALERT_TYPES + a case in `evalOne`.
// ─────────────────────────────────────────────────────────────────────────────

// UI metadata (also used to validate types on create). needsThreshold=false → event alert.
//
// ⚠️ `creatable: false` MEANS THE FEED CANNOT FIRE IT. Relative volume and absolute volume both
// need consolidated live volume, which this market-data entitlement does not carry. A rule of
// either kind could be created and would then sit there forever without triggering — and an alert
// that silently never fires is worse than one that was never offered, because the trader believes
// they are covered and stops watching. The keys stay in this table so any rule already stored
// still resolves its label and can still be listed and deleted; they are simply no longer OFFERED
// and can no longer be created. Flip `creatable` when a volume-capable feed is licensed. Do not
// make them "work" by deriving a ratio from EOD bars — that is a fabricated RVOL.
export const ALERT_TYPES = [
  { key: 'price_above',  label: 'Price above',     unit: '$', needsThreshold: true,  creatable: true },
  { key: 'price_below',  label: 'Price below',     unit: '$', needsThreshold: true,  creatable: true },
  { key: 'change_above', label: 'Change % above',  unit: '%', needsThreshold: true,  creatable: true },
  { key: 'change_below', label: 'Change % below',  unit: '%', needsThreshold: true,  creatable: true },
  { key: 'rvol_above',   label: 'Rel Vol above',   unit: '×', needsThreshold: true,  creatable: false,
    unavailable: 'Needs consolidated live volume' },
  { key: 'volume_above', label: 'Volume above',    unit: '',  needsThreshold: true,  creatable: false,
    unavailable: 'Needs consolidated live volume' },
  { key: 'news',         label: 'Fresh news (8-K)', unit: '',  needsThreshold: false, creatable: true },
  { key: 'halt',         label: 'Trading halt',    unit: '',  needsThreshold: false, creatable: true },
  ...CUSTOM_ALERT_TYPES,
];

// What a user may create TODAY. This is what /api/alerts serves as `types`, so the picker cannot
// offer a rule the engine cannot fire. Existing stored rules of any type still evaluate.
export const CREATABLE_ALERT_TYPES = ALERT_TYPES.filter((t) => t.creatable !== false);

const TYPE_KEYS = new Set(ALERT_TYPES.map((t) => t.key));
const CREATABLE_KEYS = new Set(CREATABLE_ALERT_TYPES.map((t) => t.key));

let _ensured = false;
export async function ensureAlertTables() {
  if (_ensured) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS alerts (
    id SERIAL PRIMARY KEY, user_id TEXT NOT NULL, symbol TEXT, type TEXT NOT NULL,
    threshold DOUBLE PRECISION, note TEXT, active BOOLEAN NOT NULL DEFAULT TRUE,
    last_triggered_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts (user_id)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_alerts_active ON alerts (active)`);
  await db.execute(sql`ALTER TABLE alerts ADD COLUMN IF NOT EXISTS config TEXT`);
  _ensured = true;
}

const TICKER_RE = /^[A-Z]{1,6}$/;

export async function createAlert(userId, { symbol, type, threshold, note }) {
  await ensureAlertTables();
  const sym = String(symbol || '').toUpperCase().trim();
  if (!TICKER_RE.test(sym)) throw userError('valid symbol required');
  if (!TYPE_KEYS.has(type)) throw userError('unknown alert type');
  // Enforced here, not only in the picker: a stale client or a direct POST must not be able to
  // store a rule the engine can never fire.
  if (!CREATABLE_KEYS.has(type)) {
    const meta = ALERT_TYPES.find((t) => t.key === type);
    throw userError(`${meta?.label || type} alerts are unavailable — ${meta?.unavailable || 'not supported by the current data feed'}`);
  }
  const meta = ALERT_TYPES.find((t) => t.key === type);
  const thr = meta.needsThreshold ? validThreshold(type,threshold) : null;
  if (meta.needsThreshold && thr===null) throw userError('threshold required');
  const current=await listAlerts(userId);if(current.length>=200)throw userError('Limit of 200 alert rules reached');
  await db.insert(alerts).values({ userId, symbol: sym, type, threshold: thr, note: note ? String(note).slice(0, 140) : null, config: JSON.stringify({armedAt:new Date().toISOString()}) });
  return listAlerts(userId);
}

export async function listAlerts(userId) {
  await ensureAlertTables();
  return db.select().from(alerts).where(eq(alerts.userId, userId)).orderBy(desc(alerts.createdAt)).limit(200);
}
export async function deleteAlert(userId, id) {
  await ensureAlertTables();
  await db.delete(alerts).where(and(eq(alerts.userId, userId), eq(alerts.id, id)));
  return listAlerts(userId);
}
export async function setAlertActive(userId, id, active) {
  await ensureAlertTables();
  // Preserve saved-scan config. Changing the arm token invalidates any concurrently evaluated rule.
  await db.execute(sql`update alerts set active=${!!active}, last_triggered_at=case when ${!!active} then null else last_triggered_at end,
    config=case when type='scan_new' then config else ${JSON.stringify({armedAt:new Date().toISOString()})} end
    where user_id=${userId} and id=${id}`);
  return listAlerts(userId);
}

// Run a saved-scan's filters against the screener universe → full membership. A sample cannot identify new entrants.
async function runScanTickers(filters) {
  const conds = buildConds(filters || {});
  let q = db.select({ t: screenerStocks.ticker }).from(screenerStocks);
  if (conds.length) q = q.where(and(...conds));
  const rows = await q.orderBy(asc(screenerStocks.ticker));
  return rows.map((r) => r.t).filter(Boolean);
}

// "Alert when matched" — watch a saved Custom Scanner scan and notify on NEW entrants. Seeds `seen`
// with the current matches so it only fires on future additions.
export async function createScanAlert(userId, { name, filters }) {
  await ensureAlertTables();
  const nm = String(name || 'Scan').slice(0, 60);
  const seen = await runScanTickers(filters);
  await db.insert(alerts).values({ userId, type: 'scan_new', note: nm, config: JSON.stringify({ filters: filters || {}, seen, complete: true }) });
  return listAlerts(userId);
}

// ── KV (for the cached halt feed) ──
const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
async function kvGet(k) {
  if (!KV_URL || !KV_TOKEN) return null;
  try { const r = await fetch(`${KV_URL}/get/${encodeURIComponent(k)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` }, cache: 'no-store' }); if (!r.ok) return null; const { result } = await r.json(); return result ? JSON.parse(result) : null; } catch { return null; }
}

const fmtNum = (n) => (n == null ? '' : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)}K` : `${n}`);

// Return a trigger message if the rule fires now, else null.
function evalOne(a, ctx) {
  if(CUSTOM_KEYS.has(a.type))return evaluateCustomAlert(a,ctx);
  const q = ctx.quotes[a.symbol] || null;
  const settled=ctx.technical?.[a.symbol];
  const change=q?.changePct??settled?.changePct;
  const basis=q?.changePct==null&&settled?.changePct!=null?' · completed session '+settled.date:'';
  switch (a.type) {
    case 'price_above':  return q?.price != null && q.price >= a.threshold ? `${a.symbol} crossed above $${a.threshold} (now $${q.price.toFixed(2)})` : null;
    case 'price_below':  return q?.price != null && q.price <= a.threshold ? `${a.symbol} fell below $${a.threshold} (now $${q.price.toFixed(2)})` : null;
    case 'change_above': return change != null && change >= a.threshold ? `${a.symbol} change ${change.toFixed(1)}% (≥ ${a.threshold}%)${basis}` : null;
    case 'change_below': return change != null && change <= a.threshold ? `${a.symbol} change ${change.toFixed(1)}% (≤ ${a.threshold}%)${basis}` : null;
    case 'volume_above': return q?.volume != null && q.volume >= a.threshold ? `${a.symbol} volume ${fmtNum(q.volume)} (≥ ${fmtNum(a.threshold)})` : null;
    case 'rvol_above': { const rv = ctx.rvol[a.symbol]; return rv != null && rv >= a.threshold ? `${a.symbol} rel-volume ${rv.toFixed(1)}× (≥ ${a.threshold}×)` : null; }
    case 'halt':       return ctx.halted.has(a.symbol) ? `${a.symbol} is HALTED` : null;
    case 'news': { const t = ctx.news[a.symbol]; return (t && new Date(t) > new Date(armedSince(a))) ? `${a.symbol} filed a new 8-K` : null; }
    default: return null;
  }
}

// ⚠️ DISARM ONLY WHAT WAS ACTUALLY DELIVERED.
//
// This swallowed the insert failure and then disarmed the rule anyway. So on a failed write the
// user's one-shot alert was CONSUMED — `active` went false, `last_triggered_at` was stamped, the
// panel showed "TRIGGERED · re-arm" — and they were never told. They believe they are covered, the
// rule is off, and nothing anywhere says the notification was lost. This file's own ALERT_TYPES
// comment states the principle: "an alert that silently never fires is worse than one that was
// never offered, because the trader believes they are covered and stops watching."
//
// Staying armed cannot double-notify: the only path that skips the disarm is the one where no
// notification was written. The next pass re-evaluates and delivers if the condition still holds.
// This is the same rule the insider mailer already follows — it claims a filing only on a
// SUCCESSFUL send, "because claiming a failed email would silence the bell for a filing nobody was
// ever told about."
async function fire(a, message, next = null) {
  await ensureNotifTables();
  // Claim the exact state we evaluated and insert its notification in one statement.
  // A failed insert rolls back the claim, and a concurrent winner leaves no row to notify.
  const result = await db.execute(sql`
    with claimed as (
      update alerts set active = ${next !== null}, last_triggered_at = now(),
        config = coalesce(${next}::text, config)
      where id = ${a.id} and active and config is not distinct from ${a.config}
      returning user_id
    )
    insert into pit_notifications (user_id, actor_user_id, actor_name, type, excerpt)
    select user_id, 'system', 'Pit Alerts', 'alert', ${message} from claimed returning id`);
  return (result.rows ?? result).length > 0;
}

// The existing 15-minute evidence worker shares its already-resolved canonical events with these
// custom one-shot rules. The five-minute price engine does not repeat the expensive evidence query.
export async function activeCustomEvidenceRules(){
  await ensureAlertTables();
  return db.select().from(alerts).where(and(eq(alerts.active,true),inArray(alerts.type,Object.keys(EVIDENCE_FAMILY)))).orderBy(asc(alerts.id)).limit(5000);
}
export async function fireCustomEvidenceRule(rule,events,now){
  const message=evaluateCustomAlert(rule,{now,evidence:{[rule.symbol]:events}});
  return message?fire(rule,message):false;
}
export async function evaluateAlerts() {
  await ensureAlertTables();
  let after = 0, checked = 0, fired = 0, failed = 0;
  for (;;) {
    const rows = await db.select().from(alerts).where(and(eq(alerts.active, true), gt(alerts.id, after)))
      .orderBy(asc(alerts.id)).limit(2000);
    if (!rows.length) break;
    const batch = await evaluatePage(rows);
    checked += rows.length;
    fired += batch.fired;
    failed += batch.failed;
    if (rows.length < 2000) break;
    after = rows.at(-1).id;
  }
  return { checked, fired, failed };
}

async function evaluatePage(rows) {
  const quoteSyms = new Set(), rvolSyms = new Set(), newsSyms = new Set();
  let needHalt = false;
  for (const a of rows) {
    if (['price_above', 'price_below', 'change_above', 'change_below', 'volume_above'].includes(a.type)) quoteSyms.add(a.symbol);
    else if (a.type === 'rvol_above') rvolSyms.add(a.symbol);
    else if (a.type === 'news') newsSyms.add(a.symbol);
    else if (a.type === 'halt') needHalt = true;
  }

  const [quotes, rvol, halted, news] = await Promise.all([
    quoteSyms.size ? getQuotes([...quoteSyms], { realtime: false }).catch(() => ({})) : {},
    (async () => {
      if (!rvolSyms.size) return {};
      try { const rs = await db.select({ t: screenerStocks.ticker, rv: screenerStocks.relVol }).from(screenerStocks).where(inArray(screenerStocks.ticker, [...rvolSyms])); return Object.fromEntries(rs.map((r) => [r.t, r.rv])); } catch { return {}; }
    })(),
    (async () => {
      if (!needHalt) return new Set();
      try { const h = await kvGet('halts:v1'); return new Set((h?.halts || []).filter((x) => !x.resumed).map((x) => x.symbol)); } catch { return new Set(); }
    })(),
    (async () => {
      if (!newsSyms.size) return {};
      try { const rs = await db.select({ t: eightkFilings.ticker, last: sql`max(${eightkFilings.filedAt})` }).from(eightkFilings).where(inArray(eightkFilings.ticker, [...newsSyms])).groupBy(eightkFilings.ticker); return Object.fromEntries(rs.map((r) => [r.t, r.last])); } catch { return {}; }
    })(),
  ]);

  const custom=rows.some(a=>CUSTOM_KEYS.has(a.type)&&!Object.hasOwn(EVIDENCE_FAMILY,a.type)||['change_above','change_below'].includes(a.type))?await loadCustomAlertData(rows):{failed:0};
  const ctx = { quotes, rvol, halted, news, ...custom };
  let fired = 0, failed = custom.failed;
  for (const a of rows) {
    if (a.type === 'scan_new'||Object.hasOwn(EVIDENCE_FAMILY,a.type)) continue;   // handled below (needs the screener query + seen diff)
    let msg = null;
    try { msg = evalOne(a, ctx); } catch { msg = null; }
    // The counter is DELIVERIES, not triggers — the heartbeat note reports it as alerts sent.
    try { if (msg && await fire(a, msg)) fired++; } catch { failed++; }
  }

  // scan_new — repeatable: fire on NEW tickers entering a saved scan, refresh `seen`, stay armed.
  for (const a of rows) {
    if (a.type !== 'scan_new') continue;
    try {
      const cfg = a.config ? JSON.parse(a.config) : { filters: {}, seen: [] };
      const current = await runScanTickers(cfg.filters);
      const seen = new Set(cfg.seen || []);
      // Old 200-row samples and failed/empty baselines cannot prove any new matches.
      const incomplete = !cfg.complete && (seen.size === 0 || seen.size === 200);
      const fresh = incomplete ? [] : current.filter(t => !seen.has(t));
      const next = JSON.stringify({ filters: cfg.filters, seen: current, complete: true });
      if (fresh.length) {
        const msg = `${fresh.length} new in "${a.note || 'scan'}": ${fresh.slice(0, 6).join(', ')}${fresh.length > 6 ? '…' : ''}`;
        if (await fire(a, msg, next)) fired++;
      } else if (!cfg.complete || current.length !== seen.size) {
        await db.update(alerts).set({ config: next }).where(and(eq(alerts.id, a.id),
          eq(alerts.active, true), sql`${alerts.config} is not distinct from ${a.config}`));
      }
    } catch { failed++; }
  }
  return { fired, failed };
}

