import { auth, clerkClient } from '@clerk/nextjs/server';
import { sql } from 'drizzle-orm';
import { db } from '../../../../lib/db';
import { revenueSummary, unavailable, value, TIINGO_MONTHLY_USD, PRO_PRICE_USD } from '../../../../lib/billing/revenue.mjs';
import { listSubscriptions, countSubscriptionEvents, stripeBlocker, stripeMode } from '../../../../lib/billing/stripe-read.mjs';
import { CONVERSION_EVENTS, UPSELL_SURFACES } from '../../../../lib/pro-benefits.mjs';

export const runtime = 'nodejs';
export const maxDuration = 30;

// THE REVENUE VIEW, FOR THE OWNER ONLY.
//
// /api/internal/metrics already counts what our WEBHOOK processed. This answers the different and
// more important question — what Stripe actually holds — and puts the two side by side, because the
// gap between them is a defect that is invisible from either one alone.
//
// ⚠️ EVERY FIGURE CARRIES ITS SOURCE, and the two sources are not interchangeable. Stripe is
// authoritative for money; conversion_events is client-recorded intent and can never increment a
// paid count. See lib/billing/revenue.mjs for the four rules.
//
// ⚠️ OWNER-ONLY, WITH THE SAME DOOR /api/internal/metrics USES. Subscriber counts and MRR tell a
// competitor the size of the business; they belong behind the Stripe dashboard's lock, not on the
// public health document. The secret is read from a header, never a query string, because a ?key=
// lands in Vercel's request logs and in any referrer.
const CRON_SECRET = process.env.CRON_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function isAdmin() {
  try {
    const { userId } = await auth();
    if (!userId || !ADMIN_EMAIL) return false;
    const c = await clerkClient();
    const u = await c.users.getUser(userId);
    return (u?.emailAddresses || []).some((e) => e.emailAddress?.toLowerCase() === ADMIN_EMAIL.toLowerCase());
  } catch { return false; }
}

/**
 * ⚠️ WHY ADSENSE IS A STATED BLOCKER RATHER THAN A NUMBER.
 *
 * AdSense earnings are only available through the AdSense Management API, which needs an OAuth
 * client and a refresh token for the account that owns the ad units. Neither exists in this
 * project's environment — there is no AdSense credential of any kind — so there is nothing to read
 * and no amount of code here changes that. The brief asks for "AdSense earnings where available",
 * and the honest answer is to name exactly what is missing so it can be obtained, rather than to
 * render a plausible 0 beside real Stripe figures.
 */
const ADSENSE_BLOCKER =
  'no AdSense Management API credential in this environment (needs an OAuth client + refresh token '
  + 'for the AdSense account; earnings are in the AdSense dashboard meanwhile)';

/** Counts of the three client-recorded funnel steps over the window. */
async function readConversionFunnel(days) {
  const r = await db.execute(sql`
    select event, count(*)::int as n
      from conversion_events
     where created_at > now() - make_interval(days => ${days})
     group by event`);
  const rows = r.rows ?? r;
  const by = new Map(rows.map((x) => [x.event, Number(x.n)]));
  return {
    views: by.get('upsell_view') ?? 0,
    clicks: by.get('upsell_click') ?? 0,
    checkouts: by.get('checkout_start') ?? 0,
  };
}

/** Per-surface breakdown, so a prompt nobody sees is distinguishable from one nobody clicks. */
async function readBySurface(days) {
  const r = await db.execute(sql`
    select surface, event, count(*)::int as n
      from conversion_events
     where created_at > now() - make_interval(days => ${days})
     group by surface, event`);
  const rows = r.rows ?? r;
  const out = {};
  for (const s of UPSELL_SURFACES) out[s] = { upsell_view: 0, upsell_click: 0, checkout_start: 0 };
  for (const x of rows) {
    if (!out[x.surface]) out[x.surface] = { upsell_view: 0, upsell_click: 0, checkout_start: 0 };
    out[x.surface][x.event] = Number(x.n);
  }
  return out;
}

export async function GET(request) {
  const bearer = !!CRON_SECRET && request.headers.get('authorization') === `Bearer ${CRON_SECRET}`;
  if (!(bearer || await isAdmin())) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });
  }

  const days = Math.min(365, Math.max(1, parseInt(new URL(request.url).searchParams.get('days') || '30', 10) || 30));

  // ── STRIPE: the authoritative side ──────────────────────────────────────
  const blocker = stripeBlocker();
  const subs = blocker ? { available: false, reason: blocker, value: null } : await listSubscriptions();
  const events = blocker ? { available: false, reason: blocker, value: null } : await countSubscriptionEvents({ days });

  // ── OUR OWN TABLES: the cross-check and the funnel ──────────────────────
  let funnelCounts = { views: 0, clicks: 0, checkouts: 0 };
  let bySurface = {}, funnelError = null;
  try {
    [funnelCounts, bySurface] = await Promise.all([readConversionFunnel(days), readBySurface(days)]);
  } catch (e) {
    funnelError = /conversion_events/.test(String(e?.message)) ? 'conversion_events table missing' : 'query failed';
  }

  let webhookRecorded = unavailable('not read');
  let webhookTotal = null;
  try {
    const r = await db.execute(sql`
      select count(*)::int as n,
             count(*) filter (where type = 'customer.subscription.created')::int as created,
             count(*) filter (where type = 'customer.subscription.deleted')::int as deleted,
             max(event_at) as last_at
        from billing_events
       where event_at > now() - make_interval(days => ${days})`);
    const row = (r.rows ?? r)[0] ?? {};
    webhookTotal = { all: Number(row.n ?? 0), created: Number(row.created ?? 0), deleted: Number(row.deleted ?? 0), lastAt: row.last_at ?? null };
    webhookRecorded = value(webhookTotal.all);
  } catch (e) {
    webhookRecorded = unavailable(/billing_events/.test(String(e?.message)) ? 'billing_events table missing' : 'query failed');
  }

  const summary = revenueSummary({
    subscriptions: subs,
    newSubs: events.available ? value(events.value.created) : unavailable(events.reason),
    cancellations: events.available ? value(events.value.deleted) : unavailable(events.reason),
    adsense: unavailable(ADSENSE_BLOCKER),
    funnelCounts,
    webhookRecorded,
    windowDays: days,
  });

  /**
   * ⚠️ THE GAP IS COMPUTED, NOT LEFT FOR THE READER TO SPOT. Stripe says N subscriptions were
   * created in the window; our webhook log says M. When those differ, customers have paid and our
   * side did not entitle them — the single most expensive failure this product can have, and it is
   * invisible in Stripe's dashboard and invisible in our table, because each looks internally
   * consistent.
   */
  const reconciliation = (events.available && webhookTotal)
    ? {
      stripeCreated: events.value.created,
      webhookCreated: webhookTotal.created,
      missing: Math.max(0, events.value.created - webhookTotal.created),
      ok: events.value.created === webhookTotal.created,
      note: events.value.created === webhookTotal.created
        ? 'every subscription Stripe created in this window was processed by our webhook'
        : 'Stripe created subscriptions our webhook did not record — those customers may not be entitled',
    }
    : { ok: null, note: `cannot reconcile: ${events.available ? 'our billing_events could not be read' : events.reason}` };

  return Response.json({
    ok: true,
    at: new Date().toISOString(),
    windowDays: days,
    basis: {
      money: 'Stripe is authoritative for subscriptions and revenue. MRR is computed from live subscription prices, normalised to a monthly figure.',
      intent: 'Upgrade views, clicks and checkout starts are recorded client-side in conversion_events. They measure intent and NEVER count as paying customers.',
      target: `The first commercial target is the $${TIINGO_MONTHLY_USD}/month Tiingo subscription. Pro is $${PRO_PRICE_USD}/month.`,
    },
    stripe: {
      configured: !blocker,
      blocker: blocker ?? null,
      // ⚠️ MODE IS PART OF THE ANSWER. Test-mode subscribers are not customers, and a dashboard that
      // does not say which key it read can show a healthy business made entirely of test data.
      mode: stripeMode(),
      truncated: subs.truncated ?? false,
      eventHorizonDays: events.available ? events.value.days : null,
      eventWindowTruncated: events.available ? events.value.truncatedWindow : null,
    },
    summary,
    reconciliation,
    funnel: { ...summary.funnel, bySurface, error: funnelError, recognisedEvents: CONVERSION_EVENTS },
    webhook: webhookTotal,
  }, { headers: NO_STORE });
}
