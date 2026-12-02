import { auth } from '@clerk/nextjs/server';
import { sql } from 'drizzle-orm';
import { db } from '../../../../lib/db';
import { isConversionEvent, isUpsellSurface, CONVERSION_EVENTS, UPSELL_SURFACES } from '../../../../lib/pro-benefits.mjs';
import { classifyConversionSource } from '../../../../lib/conversion-source.mjs';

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
  // ── ⚠️ WHO RECORDED IT, BECAUSE THE TABLE COULD NOT SAY ───────────────────────────────────────
  //
  // Measured on production: 38 rows, every one of them event `upsell_view`, surface `ticker`,
  // user_id null, tier null. They differed in nothing but their timestamps, and the timestamps had
  // the shape of automation — ten rows at ten-second spacing inside one minute, eight more at
  // almost exactly five-minute intervals. Twenty were known to have been written by a harness and
  // there was no column that could say WHICH twenty.
  //
  // ⚠️ DEFAULT 'unclassified', NOT 'web'. Every existing row is adopted into the state that means
  // "its provenance is genuinely unknown", and the report counts it separately rather than adding
  // it to the funnel. Backfilling them to 'web' would have invented an answer; deleting them would
  // have destroyed the evidence AND guessed which to destroy. Nothing is deleted here.
  await db.execute(sql`
    alter table conversion_events add column if not exists source text not null default 'unclassified'`);
  await db.execute(sql`
    create index if not exists idx_conversion_events_source on conversion_events (source, event)`);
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

    // ⚠️ CLASSIFIED, NOT REFUSED. A crawler that executes JavaScript and renders an upsell prompt
    // has viewed nothing, and on a site whose own measurement scripts drive crawler traffic
    // deliberately this is not a rare case — but rejecting the write would throw the observation
    // away, and "how much of our funnel is machines" is itself worth knowing. So it is recorded
    // with a label and the report excludes it. See lib/conversion-source.mjs.
    //
    // ⚠️ A SIGNED-IN USER IS STILL CLASSIFIED BY USER AGENT, not trusted because of the session. A
    // headless browser can hold a session; the question here is whether a person looked at the
    // prompt, and the agent string is the only evidence available either way.
    const source = classifyConversionSource(request.headers.get('user-agent'));
    await ensureTable();
    await db.execute(sql`
      insert into conversion_events (event, surface, user_id, tier, source)
      values (${event}, ${surface}, ${userId}, ${tier}, ${source})`);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    // Logged, never surfaced, never fatal — see the note above.
    console.log(`[conversion] not recorded: ${e.message}`);
    return Response.json({ ok: false }, { headers: NO_STORE });
  }
}
