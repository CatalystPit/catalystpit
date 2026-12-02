import { db } from '../db';
import { pickSessionDates } from '../market/session-quorum.mjs';
import { sql } from 'drizzle-orm';
import { TRADEABLE_ASSET_TYPES, RESOLVED_ASSET_TYPE_SQL, RESOLVED_ASSET_TYPE_JOIN } from '../heatmap/heatmap-universe.mjs';
import { marketPhase, previousTradingDay, OPEN_MINUTE } from '../market/market-session.mjs';
import { rankMovers } from './movers-universe.mjs';

// MARKET-WIDE TOP GAINERS / TOP LOSERS — one shared rebuild per 15 minutes, for the whole market.
//
// ⚠️ INDEPENDENT OF THE HEATMAP BY DESIGN. The heatmap's universe is the Top 500 by market cap and
// must not change; these lists rank every eligible US operating company. They share a refresh
// CADENCE and a session lifecycle, and nothing else — different universe, different key namespace,
// different upstream call.
//
// ── THE ECONOMICS, MEASURED ─────────────────────────────────────────────────
//
// `GET /iex` with no ticker list returns the ENTIRE market in ONE request: 42,590 rows, 12.08MB,
// ~1.5s. That is the whole upstream cost of a rebuild. Batching the eligible symbols 100 at a time
// would have cost ~56 requests for a worse answer, so this is not merely cheaper — it is the only
// call shape that makes a market-wide list affordable:
//
//     1 request per rebuild  ·  4 rebuilds/hour  ·  26 per trading day
//     ≈ 0.013% of the 30,000/hour budget, and FLAT in viewer count.

const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

// Namespaced away from production by any probe, exactly as the heatmap snapshot is — `.env.local`
// points at the same Upstash instance production uses.
const NS = String(process.env.CP_HEATMAP_KV_NAMESPACE || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
const PREFIX = NS ? `cp:mv:${NS}` : 'cp:mv';

export const SNAPSHOT_TTL_SEC = 15 * 60;
export const SNAPSHOT_KEEP_SEC = 26 * 60 * 60;   // survives the closed period so the board can freeze
export const REBUILD_LOCK_SEC = 60;              // a market-wide rebuild is slower than the heatmap's
export const snapshotKey = () => `${PREFIX}:rt`;
export const lockKey = () => `${PREFIX}:lock`;
export const kvNamespace = () => NS || null;

const kv = async (path, body) => {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const r = await fetch(`${KV_URL}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};

/**
 * The eligible universe and its baseline, in one query.
 *
 * ⚠️ MEMBERSHIP OF THIS MAP *IS* THE ELIGIBILITY RULE, and it is the existing one: the security
 * master's `asset_type` filtered by TRADEABLE_ASSET_TYPES ('Stock', 'ADRC'), which is where this
 * product already decides what is an operating company. ETFs, ETNs, ETVs, ETSs, funds, warrants,
 * rights, units, preferreds and structured products are excluded because they are not that type —
 * not because of anything about their symbol. There is no ticker-shape heuristic here.
 *
 * Requiring a close for the named session also removes delisted and dormant names for free: a
 * security that did not trade the previous session has no row.
 *
 * ⚠️ AND THE CLOSE IS OURS, SPLIT-ADJUSTED. See movers-universe.mjs for the measurements — the
 * vendor's own `prevClose` on this endpoint is NOT split-adjusted, and ranking on it puts a stock
 * that moved +1.23% at the top of the page at +10,377%.
 */
export async function baselineCloses(sessionDate) {
  const types = sql`${`{${TRADEABLE_ASSET_TYPES.join(',')}}`}::text[]`;
  const res = await db.execute(sql`
    select c.ticker, c.close::float8 as close
      from ticker_daily_candles c
      join screener_meta m on m.ticker = c.ticker
     where c.date = ${sessionDate}
       and coalesce(m.asset_type, '') = any(${types})
       and c.close > 0`);
  const out = new Map();
  for (const r of (res.rows ?? res)) out.set(String(r.ticker).toUpperCase(), Number(r.close));
  return out;
}

/** Names for display. Only fetched for the ~20 symbols that actually rank. */
async function namesFor(tickers) {
  if (!tickers.length) return new Map();
  const list = sql`${`{${tickers.join(',')}}`}::text[]`;
  const res = await db.execute(sql`
    select s.ticker, coalesce(s.company, i.name, m.name) as company
      from screener_stocks s
      left join security_identity i on i.ticker = s.ticker
      left join screener_meta     m on m.ticker = s.ticker
     where s.ticker = any(${list})`);
  const out = new Map();
  for (const r of (res.rows ?? res)) out.set(String(r.ticker).toUpperCase(), r.company || null);
  return out;
}

/** The instant this session opened, in ms — the cutoff that separates today's print from a relic. */
export function sessionOpenMs(sessionDate) {
  if (!sessionDate) return NaN;
  const noonUtc = Date.parse(`${sessionDate}T12:00:00Z`);
  if (!Number.isFinite(noonUtc)) return NaN;
  // ET's UTC offset ON THAT DATE, read from the real DST calendar rather than assumed: at 12:00
  // UTC the ET hour is 08 during EDT and 07 during EST, giving 4 and 5. A hardcoded offset is
  // wrong for half the year, and here that would mean an hour of the session treated as stale.
  const etHour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: '2-digit', hour12: false,
  }).formatToParts(new Date(noonUtc)).find((p) => p.type === 'hour')?.value);
  if (!Number.isFinite(etHour)) return NaN;
  const offsetHours = 12 - etHour;
  return Date.parse(`${sessionDate}T00:00:00Z`) + (OPEN_MINUTE / 60 + offsetHours) * 3600_000;
}

async function readSnapshot() {
  const r = await kv(`/get/${encodeURIComponent(snapshotKey())}`);
  const raw = r?.result;
  if (!raw) return null;
  try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
}

async function writeSnapshot(snap) {
  await kv(`/set/${encodeURIComponent(snapshotKey())}?EX=${SNAPSHOT_KEEP_SEC}`, snap);
  return snap;
}

async function acquireLock() {
  // `NX`, not `NX=true` — the latter is a 400 from the REST API, which reads as "someone else holds
  // it" and would mean no instance ever rebuilds. That exact typo shipped once on the heatmap lock.
  const r = await kv(`/set/${encodeURIComponent(lockKey())}/1?NX&EX=${REBUILD_LOCK_SEC}`);
  return r?.result === 'OK';
}

const ageMs = (snap, now) => (snap?.calculatedAt ? now - Date.parse(snap.calculatedAt) : null);

/**
 * THE COMPLETED-SESSION LIST — close-to-close, straight from stored candles.
 *
 * ⚠️ THIS IS WHAT A FREE READER GETS, AND IT COSTS ZERO TIINGO REQUESTS. It is also what everyone
 * gets once the official close has landed. Both ends are settled official closes, so it needs no
 * entitlement and no live feed; the entitled intraday list is a strictly separate path.
 */
/** How long a completed session's board may sit in KV. It is superseded by key, not by expiry. */
const EOD_KEEP_SEC = 26 * 60 * 60;
/**
 * The exchanges' continued-listing minimum bid price. Below it a quote is dominated by tick size,
 * so a percentage change stops describing a market move — see the note in the ranking query.
 */
export const MOVERS_MIN_PRICE = 1;

const eodKey = (sessionDate, limit) => `${PREFIX}:eod:${sessionDate}:${limit}`;

export async function completedSessionMovers({ limit = 10 } = {}) {
  // ⚠️ THE SESSION DATE IS THE CACHE KEY, NOT A TTL. This board describes one completed session and
  // does not change again, so a time-based expiry would either serve the previous session after the
  // nightly candle load or throw the cache away for nothing. Keyed by the session, a new load
  // produces a new key and the switch is immediate — no staleness window to reason about.
  /**
   * ⚠️ A SESSION IS A DATE A QUORUM OF THE MARKET TRADED ON, NOT MERELY THE NEWEST DATE PRESENT —
   * AND THIS FUNCTION EMPTIED THE WHOLE MOVERS FEATURE BY FORGETTING THAT.
   *
   * It read `max(date)` from ticker_daily_candles. Measured on production 2026-12-02: that date was
   * 2026-12-02 and it had exactly ONE row. UNIU is a 24/7 crypto tracker, so it prints a bar for
   * today while the equity market is shut — and because `latest` was that date, the ranking joined
   * one candle, failed the tradeable-asset-type filter, and returned universe_count 0.
   * /api/market-movers answered `gainers: 0, losers: 0, asOf: null` to every reader, /heatmap served
   * 197 words with no ticker links, and nothing was red: an empty board is a valid-looking response.
   *
   * It would recur every single day the moment any 24/7 instrument printed, which is daily.
   *
   * ⚠️ AND THE RULE WAS ALREADY WRITTEN DOWN. session-quorum.mjs exists precisely for this, and its
   * own comment says why it is shared: "the first version of that alarm reproduced this exact bug by
   * measuring the newest date its own way". This file measured it its own way too. Now it asks the
   * shared helper, exactly as screener-data.js's licensedEod() does.
   */
  const counts = await db.execute(sql`
    select date::text as date, count(*)::int as n from ticker_daily_candles
     group by date order by date desc limit 30`);
  const dates = pickSessionDates(
    (counts.rows ?? counts).map((r) => ({ date: r.date, n: Number(r.n) })),
    2,
  );
  const sessionDate = dates[0] ?? null;
  const priorDate = dates[1] ?? null;
  // No quorate pair means no comparison to make. Returning an empty board with null dates is the
  // honest answer, and it is what the caller already handles.
  if (!sessionDate || !priorDate) {
    return {
      gainers: [], losers: [], asOf: null, baselineDate: null, freshness: 'eod',
      universeCount: 0, snapshotAt: null, session: null,
    };
  }

  if (sessionDate) {
    const hit = await kv(`/get/${encodeURIComponent(eodKey(sessionDate, limit))}`);
    const raw = hit?.result;
    if (raw) {
      try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { /* fall through and rebuild */ }
    }
  }

  const types = sql`${`{${TRADEABLE_ASSET_TYPES.join(',')}}`}::text[]`;
  // ⚠️ RANKED IN SQL, NOT IN NODE. This used to select every eligible security — about 5,000 rows —
  // ship them all to the function, sort the whole array TWICE in JavaScript and slice twenty off the
  // ends. Measured on production that was 700-1100ms warm and 5.4s cold, on every anonymous request,
  // to produce twenty rows that had not changed since the previous evening. The ordering is the same
  // one the JS comparator applied: pct, with ticker ascending as the tiebreak.
  // ⚠️ THE TWO SESSION DATES ARE NOW PARAMETERS, NOT SUBQUERIES. That is the fix: the dates are
  // chosen by the shared quorum rule above and passed in, so no amount of odd data in the table can
  // make this query pick a one-row date as "the latest session".
  const res = await db.execute(sql`
    with ranked as (
      select c.ticker,
             c.close::float8 as price,
             p.close::float8 as prev_close,
             ((c.close - p.close) / p.close * 100)::float8 as pct
        from ticker_daily_candles c
        join ticker_daily_candles p on p.ticker = c.ticker and p.date = ${priorDate}::date
        /**
         * ⚠️ THE RESOLVED ASSET TYPE, NOT screener_meta'S COPY — AND THAT ALONE WAS COSTING THIS
         * BOARD 97% OF ITS UNIVERSE.
         *
         * This joined screener_meta and filtered on m.asset_type, which heatmap-universe.mjs
         * documents at length as "the OLDEST of three copies of this fact" and "protected from
         * correction": its upsert reads coalesce(excluded.asset_type, screener_meta.asset_type), so
         * a wrong or missing value from the retired-provider era can never be overwritten. Measured,
         * it disagrees with the two current copies on 6,000+ securities, including 5,288 where meta
         * is NULL and the venue says Stock.
         *
         * The heatmap was moved onto the coalesce last session; this board was not. Measured on
         * production after the session fix above but before this one: universeCount 209, against a
         * 14,005-ticker session — so the "biggest movers in the market" were the biggest movers
         * among 209 securities, and the top of the list was sub-penny stocks.
         *
         * Same SQL fragment, same join alias, same tradeable list the heatmap uses, so the two
         * boards cannot disagree about what counts as an operating company.
         */
        join screener_stocks s on s.ticker = c.ticker
        ${sql.raw(RESOLVED_ASSET_TYPE_JOIN)}
        left join screener_meta m on m.ticker = c.ticker
       where c.date = ${sessionDate}::date
         and coalesce(${sql.raw(RESOLVED_ASSET_TYPE_SQL)}, '') = any(${types})
         /**
          * ⚠️ A PERCENTAGE ON A SUB-PENNY PRICE CARRIES NO INFORMATION, and with the universe fixed
          * it took over the whole board. Measured on the 2026-12-01 session: the top gainer was
          * DLAPQ at $0.0001 reading +9,900% and the top loser FORW at $0.000001 reading -99.5%.
          * The tick size IS the price on those, so one tick is a 100x move — publishing it as "the
          * biggest movers in the market" would be misleading, not merely untidy.
          *
          * $1.00 is the exchanges' own continued-listing minimum bid price, which is why it is the
          * line rather than a number chosen to make the list look better: below it a security is in
          * listing-deficiency territory and its quote is dominated by tick size. Applied to BOTH
          * sessions, because a move FROM sub-penny is the same artefact as a move TO it.
          *
          * Measured cost and benefit: the universe goes 6,362 → 5,668 securities, and the top of
          * the board becomes OMH +162% at $11.22, GLAS +100% at $2.36, BIAF +79% at $2.65.
          */
         and c.close >= ${MOVERS_MIN_PRICE} and p.close >= ${MOVERS_MIN_PRICE}
    )
    select 'gain' as side, ticker, price, prev_close, pct,
           (select count(*)::int from ranked) as universe_count,
           ${sessionDate}::text as as_of, ${priorDate}::text as baseline_date
      from (select * from ranked order by pct desc, ticker asc limit ${limit}) g
    union all
    select 'lose', ticker, price, prev_close, pct,
           (select count(*)::int from ranked),
           ${sessionDate}::text, ${priorDate}::text
      from (select * from ranked order by pct asc, ticker asc limit ${limit}) l`);

  const all = res.rows ?? res;
  const asOf = all[0]?.as_of ?? null;
  const baselineDate = all[0]?.baseline_date ?? null;
  const shape = (r) => ({
    ticker: String(r.ticker).toUpperCase(), price: Number(r.price),
    prevClose: Number(r.prev_close), pct: Number(r.pct), baselineDate: r.baseline_date,
  });
  // SQL already applied the order; preserving row order here is what keeps it.
  const gainers = all.filter((r) => r.side === 'gain').map(shape).filter((r) => Number.isFinite(r.pct));
  const losers = all.filter((r) => r.side === 'lose').map(shape).filter((r) => Number.isFinite(r.pct));

  const names = await namesFor([...gainers, ...losers].map((r) => r.ticker));
  const dress = (r) => ({ ...r, company: names.get(r.ticker) ?? null });
  const payload = {
    gainers: gainers.map(dress), losers: losers.map(dress),
    asOf, baselineDate, freshness: 'eod', universeCount: Number(all[0]?.universe_count) || 0,
    snapshotAt: null, session: null,
  };

  // ⚠️ A CACHE WRITE MUST NEVER FAIL THE REQUEST. kv() already swallows, and the key is only written
  // when we know which session it describes.
  if (sessionDate) await kv(`/set/${encodeURIComponent(eodKey(sessionDate, limit))}?EX=${EOD_KEEP_SEC}`, payload);
  return payload;
}

/**
 * THE MARKET-WIDE INTRADAY LIST, for an entitled reader, from one shared snapshot.
 *
 * Mirrors the heatmap's lifecycle exactly — rebuild only between the bells, freeze after, hand over
 * to the completed session once the official closes land — because they are the same lifecycle,
 * not because they share any data.
 */
export async function marketMovers({ realtime = false, limit = 10, now = Date.now() } = {}) {
  const session = marketPhase(now);

  // Free, signed out, or vendor realtime disabled → the completed-session list. No Tiingo call.
  const { tiingoRealtimeEnabled } = await import('../market/tiingo.mjs');
  if (!realtime || !tiingoRealtimeEnabled()) {
    const eod = await completedSessionMovers({ limit });
    return { ...eod, session: { ...session, frozen: false, final: true } };
  }

  const serve = async (snap, frozen) => {
    const names = await namesFor([...(snap.gainers || []), ...(snap.losers || [])].map((r) => r.ticker));
    const dress = (r) => ({ ...r, company: names.get(r.ticker) ?? null });
    return {
      gainers: (snap.gainers || []).map(dress), losers: (snap.losers || []).map(dress),
      asOf: snap.sessionDate, baselineDate: snap.baselineDate,
      freshness: 'realtime', snapshotAt: snap.calculatedAt,
      universeCount: snap.counts?.ranked ?? null, counts: snap.counts ?? null,
      session: { ...session, frozen, final: false },
    };
  };

  const snap = await readSnapshot();
  const ofSession = snap && snap.sessionDate === session.sessionDate;

  // ⚠️ OUTSIDE THE BELLS, NOTHING UPSTREAM HAPPENS — evenings, overnight, weekends, holidays. The
  // final ranking of the session is served frozen; once the official closes land the completed
  // list takes over and is authoritative.
  if (session.phase !== 'regular') {
    if (ofSession) return serve(snap, true);
    const eod = await completedSessionMovers({ limit });
    return { ...eod, session: { ...session, frozen: false, final: true } };
  }

  if (ofSession && ageMs(snap, now) != null && ageMs(snap, now) <= SNAPSHOT_TTL_SEC * 1000) {
    return serve(snap, false);
  }

  // One rebuild across all instances; everyone else serves what is already there.
  if (!(await acquireLock())) {
    if (ofSession) return serve(snap, false);
    const eod = await completedSessionMovers({ limit });
    return { ...eod, session: { ...session, frozen: false, final: false } };
  }

  // ⚠️ THE BASELINE SESSION IS A CALENDAR FACT. The previous trading day walks the real exchange
  // calendar, so Monday looks back to Friday and the day after Thanksgiving looks back to Wednesday.
  const baselineDate = previousTradingDay(session.sessionDate, { inclusive: false });
  const [baselines, quotes] = await Promise.all([
    baselineCloses(baselineDate),
    (async () => {
      const { getAllTickersSnapshot } = await import('../market/tiingo.mjs');
      const res = await getAllTickersSnapshot();
      // `lastPrice`, never `price` — see the note on that field. `price` degrades to prevClose,
      // and an unadjusted prevClose over our split-adjusted close is a fabricated −99%.
      return res?.ok ? res.rows.map((r) => ({ ticker: r.symbol, tngoLast: r.lastPrice, timestamp: r.asOf })) : [];
    })(),
  ]);

  const ranked = rankMovers(quotes, baselines, {
    sessionOpenMs: sessionOpenMs(session.sessionDate), baselineDate, limit,
  });

  if (!ranked.counts.ranked) {
    // Nothing usable. Prefer the last good ranking, then the completed session — never a blank list.
    if (ofSession) return serve(snap, false);
    const eod = await completedSessionMovers({ limit });
    return { ...eod, session: { ...session, frozen: false, final: false } };
  }

  const fresh = {
    gainers: ranked.gainers, losers: ranked.losers, counts: ranked.counts,
    baselineDate, sessionDate: session.sessionDate,
    calculatedAt: new Date(now).toISOString(), kind: 'market-movers-1d',
  };
  await writeSnapshot(fresh);
  return serve(fresh, false);
}
