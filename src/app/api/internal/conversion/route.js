import { auth } from '@clerk/nextjs/server';
import { sql } from 'drizzle-orm';
import { db } from '../../../../lib/db';
import { isConversionEvent, isUpsellSurface, CONVERSION_EVENTS, UPSELL_SURFACES } from '../../../../lib/pro-benefits.mjs';

export const runtime = 'nodejs';
export const maxDuration = 10;

// THE TOP OF THE FUNNEL, COUNTED.
//
// Stripe already records what happens at the bottom: billing_events holds the webhook's own view of
// a completed subscription. What nothing recorded was everything before it — how many readers saw an
// upgrade prompt, how many clicked it, how many reached Stripe — so "conversion" could only ever be
// measured as a ratio against signups, and a prompt that converted nobody was indistinguishable
// from a prompt nobody was shown.
//
// ⚠️ WHAT IS NOT RECORDED IS AS DELIBERATE AS WHAT IS. No IP address, no user agent, no referrer,
// no ticker, no session id — a funnel needs a step, a surface and a time, and anything else here
// would be tracking rather than measurement. The Clerk user id is stored only when the reader is
// signed in, because attributing a checkout to an account is the entire point of counting one; a
// signed-out view is counted with a null owner.
//
// ⚠️ AND IT NEVER FAILS THE THING IT MEASURES. A click handler awaits this; if the insert throws,
// the response is still 200 and the upgrade still proceeds. An analytics write that can block a
// purchase is worse than no analytics.

const NO_STORE = { 'Cache-Control': 'private, no-store' };
let ensured = false;

async function ensureTable() {
  if (ensured) return;
  await db.execute(sql`
    create table if not exists conversion_events (
      id         bigserial primary key,
      event      text not null,
      surface    text not null,
      user_id    text,
      tier       text,
      created_at timestamptz not null default now()
    )`);
  await db.execute(sql`
    create index if not exists idx_conversion_events_at on conversion_events (created_at desc)`);
  await db.execute(sql`
    create index if not exists idx_conversion_events_event on conversion_events (event, surface)`);
  ensured = true;
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const event = String(body?.event || '');
    const surface = String(body?.surface || '');
    // ⚠️ AN ALLOW-LIST, NOT A LENGTH CHECK. These two columns are grouped by in every report, so a
    // free-text value from a browser would quietly fragment the funnel into unqueryable variants —
    // and anything that is not one of the known steps is a bug or a probe, not a measurement.
    if (!isConversionEvent(event) || !isUpsellSurface(surface)) {
      return Response.json({ error: 'unknown_event', events: CONVERSION_EVENTS, surfaces: UPSELL_SURFACES },
        { status: 400, headers: NO_STORE });
    }
    let userId = null;
    let tier = null;
    try {
      const a = await auth();
      userId = a?.userId ?? null;
      if (userId) {
        const { resolveUserTier } = await import('../../../../lib/entitlements');
        tier = await resolveUserTier(userId).catch(() => null);
      }
    } catch { /* signed out, or Clerk unreachable: the event is still worth counting */ }

    await ensureTable();
    await db.execute(sql`
      insert into conversion_events (event, surface, user_id, tier)
      values (${event}, ${surface}, ${userId}, ${tier})`);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    // Logged, never surfaced, never fatal — see the note above.
    console.log(`[conversion] not recorded: ${e.message}`);
    return Response.json({ ok: false }, { headers: NO_STORE });
  }
}
