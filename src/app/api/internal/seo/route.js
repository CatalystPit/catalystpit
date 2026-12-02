import { auth, clerkClient } from '@clerk/nextjs/server';
import { sql } from 'drizzle-orm';
import { db } from '../../../../lib/db';
import { INDEXABLE_ROUTES, SITE_URL } from '../../../../lib/seo';
import { indexableSymbols, knownSymbols, tickerLastModified } from '../../../../lib/ticker-resolve.server.mjs';
import { INDEXNOW_KEY, INDEXNOW_HOST, keyLocation } from '../../../../lib/seo/indexnow.mjs';
import { MIN_CORROBORATING_FILERS, INDEX_DATASETS } from '../../../../lib/ticker-seo-view.mjs';
import { AI_SEARCH_QUESTIONS } from '../../../../lib/seo/ai-questions.mjs';

export const runtime = 'nodejs';
export const maxDuration = 60;

// THE ORGANIC-SEARCH BASELINE, FOR THE OWNER ONLY.
//
// ⚠️ IT IS HALF A DASHBOARD, AND IT SAYS SO IN ITS OWN PAYLOAD. Organic performance has a supply
// side — what we publish and what a crawler can read — and a demand side — what we were shown for
// and who clicked. This environment can measure the first completely and the second not at all:
// there is no Search Console credential, no Bing property and no AdSense API credential. The brief's
// instruction for exactly this case is to establish the baseline from data that exists and
// explicitly identify what is unavailable, so every demand-side figure here is an `unavailable`
// carrying the precise access blocker rather than a zero.
//
// ⚠️ AND IT NEVER CREDITS SEO FOR A CONVERSION. /api/internal/conversion deliberately stores no
// referrer, no IP and no user agent — "a funnel needs a step, a surface and a time, and anything
// else would be tracking rather than measurement". That decision is right and it has a consequence
// this endpoint must state rather than paper over: organic-attributed registrations and Pro
// conversions CANNOT be computed from what we store. Reporting total conversions beside organic
// traffic and letting a reader infer the link is the thing the brief forbids.
const CRON_SECRET = process.env.CRON_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const NO_STORE = { 'Cache-Control': 'private, no-store' };

const unavailable = (reason) => ({ available: false, reason });
const value = (v, note = null) => ({ available: true, value: v, note });

async function isAdmin() {
  try {
    const { userId } = await auth();
    if (!userId || !ADMIN_EMAIL) return false;
    const c = await clerkClient();
    const u = await c.users.getUser(userId);
    return (u?.emailAddresses || []).some((e) => e.emailAddress?.toLowerCase() === ADMIN_EMAIL.toLowerCase());
  } catch { return false; }
}

/** The access blockers, named precisely enough to be acted on. */
const BLOCKERS = {
  gsc: 'no Google Search Console API credential in this environment. The domain IS verified (a '
    + 'google-site-verification DNS TXT record is live), but a verified property is not programmatic '
    + 'access: the Search Console API needs a Google Cloud service account added as a user on the '
    + 'property, and its JSON key as an env var. Impressions, clicks, CTR, queries, landing pages and '
    + 'index coverage all come from there and are unavailable until it exists.',
  bing: 'no Bing Webmaster Tools property. Nothing is registered, so there is no API key to read '
    + 'and no Bing-side impression or index data. IndexNow submissions work WITHOUT a property '
    + '(see the indexnow block) but do not substitute for one.',
  adsense: 'no AdSense Management API credential. Earnings are visible in the AdSense dashboard '
    + 'only; reading them programmatically needs an OAuth client and a refresh token for the account '
    + 'that owns the ad units.',
  attribution: 'organic attribution is not computable from what we store, by design. '
    + '/api/internal/conversion records a step, a surface and a time and deliberately no referrer, '
    + 'IP or user agent. Separating organic from direct and social requires either a referrer on '
    + 'those rows or Search Console click data, and crediting SEO without one would be a guess.',
  aiCitations: 'AI citations cannot be observed from this environment. Testing whether Catalyst Pit '
    + 'is cited requires issuing the questions to ChatGPT Search, Perplexity, Google AI Overviews and '
    + 'Claude and reading the answers. The question set is maintained below; no citation is reported '
    + 'because none has been observed.',
};

export async function GET(request) {
  const bearer = !!CRON_SECRET && request.headers.get('authorization') === `Bearer ${CRON_SECRET}`;
  if (!(bearer || await isAdmin())) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });
  }

  // ── THE SUPPLY SIDE: fully measurable, and ours ─────────────────────────
  let indexable = null, known = null, lastMod = null, supplyError = null;
  try {
    [indexable, known, lastMod] = await Promise.all([
      indexableSymbols(), knownSymbols(), tickerLastModified(),
    ]);
  } catch (e) { supplyError = String(e?.message || e).slice(0, 160); }

  const indexableSet = new Set(indexable || []);
  const freshWindow = (days) => {
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    let n = 0;
    for (const [t, d] of (lastMod || new Map())) if (indexableSet.has(t) && d >= cutoff) n += 1;
    return n;
  };

  // IndexNow's own record — the one demand-side-adjacent signal that needs no credential.
  let indexnow = unavailable('no heartbeat yet');
  try {
    const r = await db.execute(sql`
      select last_success_at, last_polled_at, consecutive_failures, note, events_seen
        from feed_state where feed_key = 'job:indexnow'`);
    const row = (r.rows ?? r)[0];
    if (row) {
      indexnow = value({
        lastSuccessAt: row.last_success_at, lastPolledAt: row.last_polled_at,
        consecutiveFailures: Number(row.consecutive_failures ?? 0),
        lastSubmitted: Number(row.events_seen ?? 0), note: row.note,
      });
    }
  } catch (e) { indexnow = unavailable(`feed_state unreadable: ${String(e?.message || e).slice(0, 80)}`); }

  return Response.json({
    ok: true,
    at: new Date().toISOString(),
    site: SITE_URL,
    basis: {
      supply: 'What we publish and what a crawler can read. Measured directly from our own data on '
        + 'every request — no credential needed, nothing estimated.',
      demand: 'What we were shown for and who clicked. NOT measurable in this environment; each '
        + 'figure below carries its exact access blocker instead of a zero.',
    },

    // ── INDEXABLE SURFACE ─────────────────────────────────────────────────
    surface: supplyError ? unavailable(supplyError) : value({
      indexableRooms: INDEXABLE_ROUTES.length,
      rooms: INDEXABLE_ROUTES.map((r) => r.path),
      // ⚠️ THE TWO NUMBERS THAT MATTER TOGETHER. `known` is every symbol we can demonstrate exists;
      // `indexable` is every symbol with research on it. The gap is what we deliberately do not
      // advertise, and it was ~8,000 URLs we used to.
      tickersKnown: (known || []).length,
      tickersIndexable: indexableSet.size,
      tickersNoindex: Math.max(0, (known || []).length - indexableSet.size),
      indexableTotal: INDEXABLE_ROUTES.length + indexableSet.size,
      rule: {
        description: 'a company name, AND one of ' + INDEX_DATASETS.join('/')
          + `, OR institutional ownership corroborated by >= ${MIN_CORROBORATING_FILERS} filers`,
        minCorroboratingFilers: MIN_CORROBORATING_FILERS,
      },
      // How much of the indexable corpus actually changed recently — the population IndexNow draws
      // from, and a fair proxy for how much of the site is genuinely live research.
      changedLast2Days: freshWindow(2),
      changedLast7Days: freshWindow(7),
      changedLast30Days: freshWindow(30),
    }),

    // ── INDEXED: the one supply-side question only Google can answer ───────
    indexed: unavailable(BLOCKERS.gsc),

    // ── DISCOVERY ─────────────────────────────────────────────────────────
    discovery: {
      sitemap: value(`${SITE_URL}/sitemap.xml`),
      robots: value(`${SITE_URL}/robots.txt`),
      indexnow: {
        configured: true,
        host: INDEXNOW_HOST,
        keyLocation: keyLocation(),
        // The key is public by design — it is how Bing verifies the submitter owns the host.
        key: INDEXNOW_KEY,
        lastRun: indexnow,
      },
      bing: unavailable(BLOCKERS.bing),
    },

    // ── DEMAND: every one of these is blocked, and says why ───────────────
    demand: {
      impressions: unavailable(BLOCKERS.gsc),
      clicks: unavailable(BLOCKERS.gsc),
      ctr: unavailable(BLOCKERS.gsc),
      topQueries: unavailable(BLOCKERS.gsc),
      topLandingPages: unavailable(BLOCKERS.gsc),
      brandedVsNonbranded: unavailable(BLOCKERS.gsc),
      indexingErrors: unavailable(BLOCKERS.gsc),
      bingVisibility: unavailable(BLOCKERS.bing),
      adsenseRevenue: unavailable(BLOCKERS.adsense),
      organicLandingEngagement: unavailable(BLOCKERS.attribution),
      organicRegistrations: unavailable(BLOCKERS.attribution),
      organicProConversions: unavailable(BLOCKERS.attribution),
    },

    // ── AI SEARCH ─────────────────────────────────────────────────────────
    aiSearch: {
      questions: AI_SEARCH_QUESTIONS,
      // ⚠️ NEVER REPORT A CITATION THAT WAS NOT OBSERVED. This is an empty list and must stay empty
      // until somebody actually asks these questions on each platform and records the answer.
      citationsObserved: [],
      status: unavailable(BLOCKERS.aiCitations),
    },
  }, { headers: NO_STORE });
}
