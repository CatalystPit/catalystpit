import { auth } from '@clerk/nextjs/server';
import { db } from '../../../lib/db';
import { watchlist, watchlistLists, insiderTrades } from '../../../lib/schema';
import { isIngestableSymbol } from '../../../lib/ticker-symbol.mjs';
import { and, eq, desc, inArray, sql } from 'drizzle-orm';
import { resolveUserTier, WATCHLIST_LIMIT } from '../../../lib/entitlements';
import { validOwnedListId, validReorder } from '../../../lib/research/research-workspace.mjs';
import { ensureDefaultList } from '../../../lib/watchlists';
// ⚠️ THE PRICING TIERS LIVE IN ONE MODULE NOW, shared with the portfolio.
//
// withPrices, entitledQuotes, the shared quote cache and the fetch-on-miss bounds were all in this
// file, with the comments that explain why each tier exists. They moved VERBATIM to
// lib/market/priced-rows.js when /api/portfolio needed the same answer. Writing that tiering a
// second time inside the new route was the alternative, and the consequence of getting a second
// copy slightly wrong is not a duplication smell but a licensing breach: these three levels are
// the difference between a real-time print, a 15-minute delayed snapshot and a settled close.
import { withPrices } from '../../../lib/market/priced-rows';
import { withWorkspaceReference } from '../../../lib/market/workspace-reference';

export const runtime = 'nodejs';
export const maxDuration = 30;          // withPrices may fan out a bounded set of quote calls

// Ticker input guard for v1: NOT a "real symbol" check — just rejects junk so we
// don't persist garbage. Uppercase + trim, then require 1–10 chars of
// alphanumeric / dot / dash (covers BRK.B, BF-B, etc.).
// ⚠️ PER-USER, SO NEVER SHARED-CACHEABLE. This route returns one person's tickers and this was
// the only watchlist route that declared no Cache-Control at all — it inherited Vercel's default,
// "public, max-age=0, must-revalidate". The must-revalidate meant no intermediary actually served a
// stale copy to the wrong person, but "public" on an authenticated per-user answer states the
// opposite of the truth, and the other three watchlist routes all declare private. Declaring the
// constraint beats relying on every cache in the path revalidating correctly forever.
//
// The 500 paths also returned e.message, which is already logged server-side one line above each of
// them; the client gains nothing from the exception text and a DB error should not describe the
// schema to it.
const NO_STORE = { 'Cache-Control': 'private, no-store' };

// ⚠️ THE CANONICAL GATE, NOT A SHAPE TEST WRITTEN HERE.
//
// This was `/^[A-Z0-9.-]{1,10}$/`, which is shape-only and therefore admits the filing-form filler
// the rest of the product spent a week removing: 'NONE', 'NULL', 'N/A', 'TBD', '---', '...' and
// '1234' all pass it. A watchlist row is a ticker-facing surface — it becomes a /ticker link, a card
// and a What Changed subject — so storing one of those creates a membership that can never resolve.
//
// isIngestableSymbol is the same gate the ingest paths use, and it rejects exactly those while
// admitting every real security the watchlist can hold, dotted share classes included. Verified
// against all 16 tickers in production watchlists: every one passes.
function normalizeTicker(raw) {
  const ticker = String(raw ?? '').toUpperCase().trim();
  if (!ticker) return { ok: false, error: 'ticker is required' };
  if (!isIngestableSymbol(ticker)) return { ok: false, error: 'invalid ticker' };
  return { ok: true, ticker };
}

// The logged-in user's list, most-recent-first. user_id is ALWAYS the session
// user — never a caller-supplied value — so this is the only shape any of the
// handlers return to the client.
async function getList(userId, listId) {
  const where = listId ? and(eq(watchlist.userId, userId), eq(watchlist.listId, listId)) : eq(watchlist.userId, userId);
  return db
    .select({ ticker: watchlist.ticker, added_at: watchlist.addedAt })
    .from(watchlist)
    .where(where)
    .orderBy(sql`position asc nulls last`, desc(watchlist.addedAt));   // user drag-order first, then recency
}

async function resolveListId(userId, raw, def) {
  if (raw == null || raw === '') return def.id;
  const owned = await db.select({ id: watchlistLists.id }).from(watchlistLists).where(eq(watchlistLists.userId, userId));
  return validOwnedListId(raw, def.id, owned.map(r => r.id));
}
const missingList = () => Response.json({error:'List not found'}, {status:404, headers:NO_STORE});

// Attach the latest open-market Form 4 (P/S code + filing date) per ticker — one
// DISTINCT ON query for the whole list. { action, code, date } | null (no filings).
async function withLastForm4(list) {
  if (list.length === 0) return list;
  const tickers = list.map(r => r.ticker);
  const rows = await db
    .selectDistinctOn([insiderTrades.ticker], {
      ticker: insiderTrades.ticker,
      action: insiderTrades.action,
      code:   insiderTrades.transactionCode,
      date:   insiderTrades.filingDate,
    })
    .from(insiderTrades)
    .where(and(inArray(insiderTrades.ticker, tickers), inArray(insiderTrades.action, ['BUY', 'SELL'])))
    .orderBy(insiderTrades.ticker, desc(insiderTrades.filingDate));
  const by = new Map(rows.map(r => [r.ticker, { action: r.action, code: r.code, date: r.date }]));
  return list.map(r => ({ ...r, lastForm4: by.get(r.ticker) || null }));
}

// GET — return the session user's watchlist (empty array if none). With
// ?prices=1, each row is enriched with a static cached price (see withPrices)
// plus the latest Form 4 flag; the bare form stays cheap for the star button.
export async function GET(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

    const def = await ensureDefaultList(userId);
    const sp = new URL(request.url).searchParams;
    const listId = await resolveListId(userId, sp.get('listId'), def);
    if (listId === null) return missingList();
    const list = await getList(userId, listId);
    const wantPrices = sp.get('prices') === '1';
    const payload = wantPrices ? await withWorkspaceReference(await withLastForm4(await withPrices(list)),{snapshot:true}) : list;
    console.log(`[watchlist_api] GET user=${userId} count=${list.length}${wantPrices ? ' +prices' : ''}`);
    return Response.json(payload, { headers: NO_STORE });
  } catch (e) {
    console.log(`[watchlist_api] GET failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

// POST — add a ticker for the session user. Idempotent via the unique
// (user_id, ticker) index: a double-add is a clean no-op, not a 500.
export async function POST(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'invalid JSON body' }, { status: 400, headers: NO_STORE });
    }

    const v = normalizeTicker(body?.ticker);
    if (!v.ok) return Response.json({ error: v.error }, { status: 400, headers: NO_STORE });

    const def = await ensureDefaultList(userId);
    const listId = await resolveListId(userId, body?.listId, def);
    if (listId === null) return missingList();

    // Per-list ticker cap (per tier). Adding an already-present ticker is a no-op and never
    // blocked; only a NEW ticker that would exceed the cap is rejected.
    const current = await getList(userId, listId);
    const tier = await resolveUserTier();
    const limit = WATCHLIST_LIMIT[tier] ?? WATCHLIST_LIMIT.free;
    const already = current.some(r => r.ticker === v.ticker);
    if (!already && current.length >= limit) {
      return Response.json({ error: `List full. Your plan allows ${limit} tickers per list.`, limit }, { status: 403, headers: NO_STORE });
    }

    // New/moved tickers land at the TOP of the list (position = current min − 1).
    const [{ minpos }] = await db.select({ minpos: sql`coalesce(min(${watchlist.position}), 0)`.mapWith(Number) })
      .from(watchlist).where(and(eq(watchlist.userId, userId), eq(watchlist.listId, listId)));
    const topPos = (minpos ?? 0) - 1;
    // Upsert: a ticker lives in one list, so adding it here MOVES it to this list (v1 model).
    await db
      .insert(watchlist)
      .values({ userId, ticker: v.ticker, listId, position: topPos })
      .onConflictDoUpdate({ target: [watchlist.userId, watchlist.ticker], set: { listId, position: topPos } });

    const list = await getList(userId, listId);
    console.log(`[watchlist_api] POST user=${userId} ticker=${v.ticker} list=${listId} count=${list.length}`);
    return Response.json(list, { headers: NO_STORE });
  } catch (e) {
    console.log(`[watchlist_api] POST failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

// PATCH — reorder a list. Body { listId?, order: [ticker, ...] } sets position = index for each,
// so the user's drag order persists. Scoped to the session user; unknown tickers are ignored.
export async function PATCH(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });
    const body = await request.json().catch(() => ({}));
    const order = body?.order;
    const def = await ensureDefaultList(userId);
    const listId = await resolveListId(userId, body?.listId, def);
    if (listId === null) return missingList();
    if (!validReorder(order, await getList(userId, listId))) return Response.json({error:"List changed; reload before reordering"}, {status:409,headers:NO_STORE});
    if (order.length) {
      const cases = order.map((t, i) => sql`WHEN ${t} THEN ${i}`);
      await db.execute(sql`UPDATE watchlist SET position = CASE ticker ${sql.join(cases, sql` `)} ELSE position END
        WHERE user_id = ${userId} AND list_id = ${listId} AND ticker IN (${sql.join(order.map((t) => sql`${t}`), sql`, `)})`);
    }
    const list = await getList(userId, listId);
    return Response.json(list, { headers: NO_STORE });
  } catch (e) {
    console.log(`[watchlist_api] PATCH failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

// DELETE — remove a ticker, scoped to the session user's OWN rows. A watchlist
// remove is low-stakes and idempotent, so DELETE ALWAYS succeeds cleanly:
// removing an absent ticker — or a missing/empty/junk ticker — is a no-op that
// returns the (unchanged) list, never a 400. Accepts ticker from the JSON body
// or the ?ticker= query param.
export async function DELETE(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

    const sp = new URL(request.url).searchParams;
    let raw = sp.get('ticker');
    if (!raw) {
      try {
        const body = await request.json();
        raw = body?.ticker;
      } catch {
        // No/!JSON body and no query param → no-op delete below.
      }
    }

    const def = await ensureDefaultList(userId);
    const listId = await resolveListId(userId, sp.get('listId'), def);
    if (listId === null) return missingList();
    // Only run a delete when we have a well-formed ticker. Missing/empty/junk
    // input simply matches nothing — return the list unchanged.
    const v = normalizeTicker(raw);
    if (v.ok) {
      await db
        .delete(watchlist)
        .where(and(eq(watchlist.userId, userId), eq(watchlist.ticker, v.ticker), ...(sp.has("listId") ? [eq(watchlist.listId, listId)] : [])));
    }

    const list = await getList(userId, listId);
    console.log(`[watchlist_api] DELETE user=${userId} ticker=${v.ok ? v.ticker : '(none)'} count=${list.length}`);
    return Response.json(list, { headers: NO_STORE });
  } catch (e) {
    console.log(`[watchlist_api] DELETE failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

