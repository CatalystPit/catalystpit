// PRICING A LIST OF TICKERS FOR ONE READER, at exactly what that reader is entitled to see.
//
// ⚠️ LIFTED OUT OF app/api/watchlist/route.js SO THE PORTFOLIO CANNOT GROW A SECOND COPY OF IT.
// Every comment below is from that route and still describes this code; what changed is that two
// surfaces now share one implementation. The alternative was writing the entitlement tiering a
// second time inside a new route, which is the exact drift lib/entitlements exists to prevent —
// and the consequence of getting it wrong is not a cosmetic bug but a licensing breach, because
// the three tiers here are the difference between a real-time print, a 15-minute delayed snapshot
// and a settled close.
//
// The input is any array of rows carrying a `ticker`. The output is the same rows with
// `price`, `changePct`, `changeBasis`, `freshness` and `delayMinutes` attached by rowPrice().

import { db } from '../db';
import { tickerDailyCandles } from '../schema';
import { desc, inArray, sql } from 'drizzle-orm';
import { callerRealtimeAccess } from '../entitlements';
// ⚠️ THE SAME DELAYED STORE /api/quotes SERVES FREE READERS, not a second copy of the idea. Its
// snapshot has already passed servableToFree()'s 15-minute floor, so a non-entitled row cannot
// receive a current price through this path even if the collector misbehaved.
import { readDelayed, delayedQuotesFor } from './delayed-store.mjs';
import { maybeN } from '../num.mjs';
import { rowPrice } from './row-price.mjs';


const KV_URL       = process.env.KV_REST_API_URL;
const KV_TOKEN     = process.env.KV_REST_API_TOKEN;

// Shared quote cache — SAME key + TTL + value shape as /api/ticker, so the ticker
// page and the watchlist read/write one cache (warming either warms both).
const QUOTE_TTL    = 300;                                   // seconds — matches /api/ticker quote TTL
// ⚠️ v2 BECAUSE THE v1 ENTRIES HOLD THE BUG'S OUTPUT. Every cached quote written before this change
// carries dp: 0 — the close-against-itself figure — and 0 is a FINITE number, so the merge below
// would keep preferring it over the real session return for the whole five-minute TTL. Bumping the
// key makes those entries unreachable instead of waiting them out, which is the difference between
// "fixed" and "fixed in a few minutes, for some readers".
const quoteKey     = (sym) => `catalystpit:ticker:${sym}:quote:v2`;

// Fetch-on-miss bounds. Each miss = ONE Finnhub /quote call, write-through to the
// cache on success → a ticker only triggers a live fetch once per TTL window, so
// steady state is all cache hits. Per request we fetch at most MAX_FETCH misses
// (in list order, so the homepage's visible ~6 fill first) at FETCH_CONCURRENCY
// in flight — a hard ceiling well under Finnhub's 60/min. Any overflow falls back
// to the stored daily close and warms on a later load.
const FETCH_CONCURRENCY = 5;
const MAX_FETCH         = 20;
const QUOTE_TIMEOUT_MS  = 6000;
// ─── shared quote cache (Upstash REST) — mirrors src/app/api/ticker/route.js ──
async function kvGet(key) {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const r = await fetch(`${KV_URL}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${KV_TOKEN}` },
    });
    if (!r.ok) return null;
    const d = await r.json();
    return d.result ?? null;
  } catch { return null; }
}
async function kvSet(key, value, ttlSec) {
  if (!KV_URL || !KV_TOKEN) return;
  try {
    await fetch(`${KV_URL}/set/${encodeURIComponent(key)}?ex=${ttlSec}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'text/plain' },
      body: value,
    });
  } catch { /* cache-write failure is non-fatal */ }
}

// A usable quote = has a positive last price (Finnhub returns c=0 for unknown symbols).
const validQuote = (q) => q != null && q.c != null && q.c !== 0;

// Read the shared quote cache. Returns the full {c,d,dp,...} object | null on miss.
async function readCachedQuote(sym) {
  const hit = await kvGet(quoteKey(sym));
  if (hit == null) return null;
  try { const q = JSON.parse(hit); return validQuote(q) ? q : null; } catch { return null; }
}

// A LICENSED quote on a cache MISS, then write-through to the SHARED cache (same key/shape
// /api/ticker uses) so it's warm next time and both surfaces agree.
// Returns the quote | null (fetch failed, or empty/invalid → caller shows "—").
//
// ⚠️ THIS WAS A LIVE FINNHUB CALL, AND THE SHARED CACHE IS WHY IT MATTERED TWICE. A watchlist miss
// fetched an unlicensed quote and then wrote it into the very key the ticker page reads, so one
// surface's cache miss served unlicensed prices to the other. Both now read the same licensed
// provider through getQuotes(), and the shared key finally lives up to its comment.
//
// ⚠️ AND THERE IS NO SECOND PROVIDER BEHIND IT. getQuotes() returns {} when Tiingo cannot answer; this
// returns null, and the caller already has a durable last-close fallback from our own candles followed
// by an em dash. That chain is entirely licensed, end to end.
async function fetchAndCacheQuote(sym) {
  try {
    const { getQuotes } = await import('../market-data');
    // realtime:false — this cache is shared between viewers, so it must never hold an entitled print.
    const got = await getQuotes([sym], { realtime: false });
    const g = got?.[sym];
    if (!g || !Number.isFinite(Number(g.price))) return null;
    const c = Number(g.price);
    const pc = Number.isFinite(Number(g.prevClose)) ? Number(g.prevClose) : null;
    const quote = {
      c,
      d:  pc != null ? +(c - pc).toFixed(4) : null,
      // ⚠️ NO RECOMPUTING (c - pc) / pc HERE. With realtime:false, `c` IS `pc` — the settled close —
      // so that arithmetic is zero by construction, which is why every watchlist row read 0.00%.
      // getQuotes now returns null for a non-live quote and the real last-session return is attached
      // in withPrices() from the licensed candles. Null here means "not known yet", never "flat".
      dp: Number.isFinite(Number(g.changePct)) ? Number(g.changePct) : null,
      h:  Number.isFinite(Number(g.high)) ? Number(g.high) : null,
      l:  Number.isFinite(Number(g.low)) ? Number(g.low) : null,
      o:  Number.isFinite(Number(g.open)) ? Number(g.open) : null,
      pc,
    };
    if (!validQuote(quote)) return null;                     // empty/invalid → no cache write
    await kvSet(quoteKey(sym), JSON.stringify(quote), QUOTE_TTL);
    return quote;
  } catch { return null; }
}

// Attach a price + change% to each row. Cache HIT → use it (fast path). Cache
// MISS → actively fetch /quote (bounded set, throttled), write-through, return the
// real price. Only "—" if a fetch attempt came back empty/invalid (then we still
// try the durable daily-close fallback before giving up). No live polling —
// quotes are cached for QUOTE_TTL, so this is a one-time warm per ticker, not a poll.
// ── ⚠️ WHAT A WATCHLIST ROW IS ENTITLED TO, AND WHY THIS ROUTE ASKED FOR THE WRONG THING ─────────
//
// Every row on this surface was priced with `getQuotes(..., { realtime: false })`. That is correct
// for a SHARED cache and wrong as the answer to "what may this reader see": a $9.99 Pro subscriber
// and a signed-out visitor were served the identical settled close, because the route never asked
// who was calling. /api/quotes had resolved this correctly for months — the watchlist simply did
// not consult it.
//
// Three levels, resolved SERVER-SIDE from the Clerk session, failing closed:
//
//   entitled real-time  → the provider, directly. Fresh prints, per entitled user.
//   signed-in, not      → the shared 15-minute delayed snapshot: TODAY's market, legitimately late.
//   nothing available   → the last completed session's close and its own real return.
//
// ⚠️ THE REAL-TIME PATH TOUCHES NO SHARED CACHE, IN EITHER DIRECTION. A licensed real-time print is
// entitled per user, and writing one into `catalystpit:ticker:<sym>:quote:v2` — a key an unentitled
// reader's request looks in — would hand Pro data to Free readers for the whole TTL. That is the
// exact shape of the leak this file already documents about the unlicensed Finnhub write-through,
// so the entitled branch reads and writes nothing shared.
async function entitledQuotes(tickers, realtime) {
  const out = new Map();                       // ticker -> { price, changePct, freshness }
  if (realtime) {
    const { getQuotes } = await import('../market-data');
    // One batch. No cache read, no cache write — see above.
    const got = await getQuotes(tickers, { realtime: true }).catch(() => ({}));
    for (const t of tickers) {
      const q = got?.[t];
      const price = maybeN(q?.price);
      if (price == null) continue;
      // ⚠️ freshness IS THE PROVIDER'S VERDICT, NOT OURS. getQuotes stamps 'realtime' only when the
      // vendor was carrying a live print AND we are licensed to redistribute it. Being entitled and
      // receiving it are different facts; the row reports the second.
      // ⚠️ prevClose, asOf AND changeBasis TRAVEL WITH THE PRICE. Projecting them away left rowPrice
      // unable to tell a settled return from an intraday one, or to check that a stored session
      // actually describes this price — which is how a stale session's percentage reached a row.
      out.set(t, {
        price, changePct: maybeN(q?.changePct), freshness: q?.freshness ?? null,
        prevClose: maybeN(q?.prevClose), asOf: q?.asOf ?? null, changeBasis: q?.changeBasis ?? null,
      });
    }
    return out;
  }
  const snap = await readDelayed().catch(() => null);
  if (!snap) return out;
  const delayed = delayedQuotesFor(tickers, snap);
  for (const t of tickers) {
    const q = delayed?.[t];
    const price = maybeN(q?.price);
    if (price == null) continue;
    out.set(t, {
      price, changePct: maybeN(q?.changePct), freshness: q?.freshness ?? 'delayed',
      delayMinutes: maybeN(q?.delayMinutes),
      // The delayed snapshot's percentage is price-against-previous-close on a 15-minute-old
      // intraday print: a live move, not a settled session.
      prevClose: maybeN(q?.prevClose), asOf: q?.asOf ?? null, changeBasis: 'intraday',
    });
  }
  return out;
}

async function withPrices(list) {
  if (list.length === 0) return [];
  const tickers = list.map(r => r.ticker);

  // 0) THE READER'S ENTITLEMENT, before any store is read. A Clerk failure resolves to not-entitled,
  //    which is the safe direction for a licensing decision.
  const { realtime } = await callerRealtimeAccess();
  const entitled = await entitledQuotes(tickers, realtime);

  // 1) shared-cache read for all tickers (parallel, cheap).
  //    Only for symbols the entitled source could not answer — a row already priced from the
  //    reader's own entitlement must not be overwritten by, or cost a lookup in, a shared store.
  const needQuote = tickers.filter((t) => !entitled.has(t));
  const cached = await Promise.all(needQuote.map(readCachedQuote));
  const quoteBy = new Map();
  const misses = [];
  needQuote.forEach((t, i) => { cached[i] ? quoteBy.set(t, cached[i]) : misses.push(t); });

  // 2) fetch-on-miss: bounded count, FETCH_CONCURRENCY in flight, write-through.
  //    List order means the homepage's visible ~6 are fetched first.
  const toFetch = misses.slice(0, MAX_FETCH);
  let fetched = 0;
  for (let i = 0; i < toFetch.length; i += FETCH_CONCURRENCY) {
    const chunk = toFetch.slice(i, i + FETCH_CONCURRENCY);
    const got = await Promise.all(chunk.map(fetchAndCacheQuote));
    got.forEach((q, j) => { if (q) { quoteBy.set(chunk[j], q); fetched++; } });
  }

  // 3) daily-close fallback for anything still without a quote (fetch failed, or
  //    beyond MAX_FETCH this load) — durable last close, price only.
  const needClose = tickers.filter(t => !quoteBy.has(t) && !entitled.has(t));
  const closeBy = new Map();
  if (needClose.length) {
    const rows = await db
      .selectDistinctOn([tickerDailyCandles.ticker], {
        ticker: tickerDailyCandles.ticker,
        close:  tickerDailyCandles.close,
      })
      .from(tickerDailyCandles)
      .where(inArray(tickerDailyCandles.ticker, needClose))
      .orderBy(tickerDailyCandles.ticker, desc(tickerDailyCandles.date));
    for (const r of rows) closeBy.set(r.ticker, r.close);
  }
  // ⚠️ THE COUNTS NOW DESCRIBE THE TIERED PATH. `tickers.length - misses.length` claimed a cache hit
  // for every row the entitled source had already answered, which would have read as a healthy cache
  // on a Pro request that never consulted one.
  console.log(`[watchlist_api] prices: ${tickers.length} total · ${realtime ? 'realtime' : 'delayed'} ${entitled.size} entitled · ${needQuote.length - misses.length} cache-hit · ${fetched} fetched · ${needClose.length} close-fallback`);

  // ⚠️ THE LAST COMPLETED SESSION'S REAL RETURN for every row whose quote is a settled close, which
  // with realtime:false is all of them. One query for the whole list, off the same licensed candles
  // the close fallback above already reads — no extra provider and no per-row lookup.
  const { lastSessionChange } = await import('./eod-change.mjs');
  const eod = await lastSessionChange(tickers);

  // ⚠️ THE RULE ITSELF LIVES IN row-price.mjs, AS A PURE FUNCTION. It was inline here, and inline the
  // only available test was a regex over this file — which is how the same 0.00% defect shipped
  // three times. See that module's header for the rule and for why zero is preserved.
  return list.map(r => ({
    ...r,
    ...rowPrice({
      entitled: entitled.get(r.ticker) || null,
      cached: quoteBy.get(r.ticker) || null,
      close: closeBy.get(r.ticker) ?? null,
      session: eod.get(r.ticker) || null,
    }),
  }));
}


export { withPrices };
