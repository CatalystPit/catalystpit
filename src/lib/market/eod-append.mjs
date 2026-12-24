// THE DAILY EOD APPEND, AS A JOB RATHER THAN AS A CHORE SOMEBODY REMEMBERS.
//
// ⚠️ WHAT WENT WRONG, MEASURED. ticker_daily_candles held 14,157 tickers for the 2026-11-27 session
// and then 186 for 2026-11-30 and 15 for 2026-12-01. Nothing had broken: there was simply no
// scheduled writer. When Polygon's grouped-daily endpoint was retired for licensing, screener-data.js
// stopped WRITING the candle table and started READING it — and the replacement writer shipped as
// scripts/append-licensed-eod.mjs, a script run by hand. The 186 and 15 are visitors opening
// /api/ticker and /api/chart-daily, which append one ticker each as a side effect.
//
// Everything downstream degraded quietly, because every reader is gated on a session QUORUM and so
// correctly refuses a 186-row day: the heatmap held the old board (its gate alarmed 13 times in a
// row), market-breadth reported the old session, and the Screener priced all 18,098 rows off the last
// quorate date. No figure was wrong — all of them were two sessions old while looking current.
//
// So this is the script's loop, extracted so a cron can own it. The script stays as the operator's
// catch-up tool; both now call this.
//
// ── THE THREE RULES THIS FILE EXISTS TO HOLD ───────────────────────────────
//
// ⚠️ 1. NEVER ASK FOR A SESSION THAT HAS NOT CLOSED. The script passed `to: TODAY`, which is correct
// when a person runs it after the close and WRONG for a cron that fires at 14:00 UTC: Tiingo's daily
// endpoint answers with a forming bar for the current day, whose close is a last print and whose
// volume is partial. Writing that beside true EOD bars would put two conventions in one table under
// one source name — the shape of a fabricated price. `to` is therefore lastCompletedSession(), never
// today, and a bar dated after it is dropped even if the vendor sends one.
//
// ⚠️ 2. A BUDGET, BECAUSE A CRON HAS A CEILING. Vercel kills the invocation at maxDuration and
// anything in flight is lost. The pass stops itself at `budgetMs` and reports what is still behind,
// which is resumable rather than partial: the queue is "tickers whose last bar is older than the
// last completed session", so the next invocation starts where this one stopped. Ordering is by
// market cap, so a short run has still extended the names people actually open.
//
// ⚠️ 3. A PASS THAT APPENDED NOTHING IS NOT A SUCCESSFUL PASS. `ok` is false when the universe is
// still behind and nothing was extended and nothing was already current, because that is exactly the
// state this whole file exists to make visible. A genuinely-current universe returns ok with
// `done: true`, and a weekend or holiday returns ok with `noSession: true`.

import { sql } from 'drizzle-orm';
import { db } from '../db.js';
import { tickerDailyCandles } from '../schema.js';
import { getDailyBars, getSecurity } from './tiingo.mjs';
import { tiingoDailyToCanonical, assertCanonicalCandles } from './candles.mjs';
import { LICENSED_CANDLE_SOURCES } from '../licensing/providers.mjs';
import { CORPORATE_ACTIONS } from '../corporate-actions.mjs';
import { lastCompletedSession } from './market-session.mjs';
import { AppendBudgetEnded, pacedAppendRequest, runAppendWorkers } from './eod-pacing.mjs';
import {
  SEED_BATCH, SEED_FRESHNESS_DAYS, SEED_LOOKBACK_DAYS, SEED_BACKOFF_DAYS, backoffFor,
  classifySeedFailure, classifySeedPass, SEED_REFUSALS, SEED_FAILURES, seedNote, SEED_PRIORITY_SQL,
} from './seed-policy.mjs';

/** The source every row written here carries. Reads across the product are gated on this list. */
export const APPEND_SOURCE = LICENSED_CANDLE_SOURCES[0];

/**
 * Tiingo allows 30,000 requests/hour — 8.3/second. The pace is held under that with room to spare,
 * because this job shares that budget with every other Tiingo caller in the product.
 */
export const DEFAULT_PACE_MS = 150;

/** SPY: the most liquid symbol we carry. If it has no bar for a session, neither does the market. */
export const PROBE_TICKER = 'SPY';

/** Rows per insert. Matches the backfill and the rest of the pipeline. */
const CHUNK = 500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dayAfter = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * The tickers whose licensed history stops before `through`, freshest-behind first.
 *
 * ⚠️ THE CANDIDATE SET IS TICKERS THAT ALREADY HAVE LICENSED HISTORY. This job extends a series; it
 * does not decide which securities deserve one. A ticker Tiingo does not cover is not conjured into
 * the table by asking for it again.
 *
 * ⚠️ ORDERED BY HOW FAR BEHIND, THEN BY MARKET CAP — AND THE FIRST CLAUSE IS THE IMPORTANT ONE.
 *
 * Market cap alone was the original order, and after a full catch-up the queue is no longer a list
 * of work: it is the set of tickers Tiingo has stopped covering, which never leaves it because they
 * will never get another bar. Ordered by cap, a budget-limited pass spends its whole budget
 * re-asking about the largest of those dead names and may never reach a live ticker that is one
 * session behind.
 *
 * `max(c.date) desc` puts the genuinely-stale first — a name that missed last night sorts above one
 * delisted in 2019 — so the real work is always done first and the dead tail is only reached with
 * spare budget. It needs no new state to do it, which is why it is an ORDER BY and not a column.
 */
export async function appendQueue({ through, limit = 0 }) {
  const r = await db.execute(sql`
    select c.ticker, max(c.date)::text as last_bar
      from ticker_daily_candles c
     where c.source = ${APPEND_SOURCE}
     group by c.ticker
    having max(c.date)::text < ${through}
     order by max(c.date) desc,
              coalesce((select s.market_cap from screener_stocks s where s.ticker = c.ticker), -1) desc,
              c.ticker
     ${limit ? sql`limit ${limit}` : sql``}`);
  return (r.rows ?? r).map((x) => ({ ticker: x.ticker, lastBar: x.last_bar }));
}

/**
 * ONE-REQUEST SESSION PROBE — DIAGNOSTIC ONLY. IT MUST NOT CANCEL A PASS.
 *
 * ⚠️ IT DID CANCEL ONE, AND THE FIRST FIRING IN PRODUCTION CAUGHT IT. The cron ran at 02:25:26 and
 * recorded `no new session after 2026-12-01` while roughly 1,650 tickers were still behind that very
 * session. The reason is the ordering: the probe asks SPY, SPY is the first thing any pass extends,
 * so from the SECOND pass onwards the probe always answers "nothing new" — and the remaining 12,700
 * tickers would have been abandoned until the next real session, every time. A budget-truncated run
 * was therefore not resumable at all, which is the opposite of what this file's rule 2 claims.
 * It only went unnoticed because a manual catch-up happened to be running in parallel.
 *
 * ⚠️ AND IT WAS ALREADY REDUNDANT. The script needed it because its queue compared against TODAY,
 * so on a Sunday the whole universe looked behind. This module compares against
 * `lastCompletedSession()`, so a ticker current through Friday is simply not in the queue and a
 * weekend produces an EMPTY QUEUE on its own. "Nothing to do" is now a fact about the queue rather
 * than a guess from one symbol, and an empty queue is the only correct reason to skip.
 *
 * So the probe survives as a note on the pass — whether the market actually produced a session is
 * worth recording — and has no power over whether the work happens.
 */
export async function probeSession({ through, dailyBars = getDailyBars }) {
  const r = await db.execute(sql`
    select max(date)::text as last_bar from ticker_daily_candles
     where source = ${APPEND_SOURCE} and ticker = ${PROBE_TICKER}`);
  const last = (r.rows ?? r)[0]?.last_bar;
  if (!last) return { conclusive: false, reason: 'no probe history' };
  const res = await dailyBars(PROBE_TICKER, { from: dayAfter(last), to: through });
  if (!res?.ok) return { conclusive: false, reason: res?.reason || 'probe failed' };
  if (!res.bars.length) return { conclusive: true, newSession: false, probeLast: last };
  return { conclusive: true, newSession: true, probeLast: last };
}

/**
 * Extend one ticker's licensed history up to `through`.
 *
 * ⚠️ A SHARE CLASS IS NOT A MISSING SECURITY, IT IS A DIFFERENT SPELLING. Tiingo uses a DASH where
 * our canonical symbol uses a dot (BF-B vs BF.B), so without the retry a punctuation mark reads as
 * "no coverage" and real history is retired for real companies. Rows are stored under OUR symbol,
 * because every join in the product keys on that.
 */
export async function extendTicker({ ticker, lastBar, through, write = true, dailyBars = getDailyBars }) {
  const from = dayAfter(lastBar);
  let res = await dailyBars(ticker, { from, to: through });
  if ((!res.ok || !res.bars.length) && ticker.includes('.')) {
    const retry = await dailyBars(ticker.replace(/\./g, '-'), { from, to: through });
    if (retry.ok && retry.bars.length) res = retry;
  }
  // A FAILED CALL IS NOT AN UP-TO-DATE TICKER. Kept apart deliberately: an earlier version of this
  // loop folded both into one counter and reported a clean no-op over 25 unchecked tickers.
  if (!res.ok) return { outcome: 'failed', reason: res.reason || 'no reason given', rows: 0 };
  if (!res.bars.length) return { outcome: 'current', rows: 0 };

  // ⚠️ RULE 1, ENFORCED ON THE RESPONSE AND NOT ONLY ON THE REQUEST. `endDate` is the vendor's
  // promise; this is ours. A forming bar for an open session — or a bar dated past the last close
  // for any other reason — is dropped here rather than written and corrected afterwards.
  const bars = res.bars.filter((b) => String(b.time).slice(0, 10) <= through);
  if (!bars.length) return { outcome: 'current', rows: 0 };

  // ── ⚠️ A SPLIT INVALIDATES EVERY ROW BEFORE IT, AND APPENDING CANNOT FIX THAT ──
  //
  // This function asks for `from = dayAfter(lastBar)`, which is right for an ordinary session and
  // WRONG for a split. ticker_daily_candles is SPLIT_ADJUSTED by contract; a split re-bases the
  // whole series, so the new bar lands correctly on the new basis while every stored row stays on
  // the old one. candles.mjs named this as an open follow-up — "when a split occurs, every
  // previously-written row for that ticker becomes stale until refetched" — and on 2026-12-18 three
  // reverse splits made it visible on the homepage:
  //
  //   RUBI 1-for-84.9  0.0230 -> 1.90   published as +8,160.87%
  //   AZI  1-for-50    0.0815 -> 4.02   published as +4,832.52%
  //   ZNB  1-for-8     0.1416 -> 1.26   published as   +789.83%
  //
  // change_pct was only the visible symptom: hi52, lo52, rsi14 and rel_vol are all computed across
  // the unrestated boundary, so RUBI also published a 52-week high of 2812.5 against a 1.90 close.
  //
  // ⚠️ THE VENDOR RESTATES; THIS WRITES. Tiingo returns the full series already adjusted onto the
  // new basis, so nothing here multiplies a price by a factor it inferred. A ratio test would have
  // been the wrong instrument — a >=4x step finds 297 tickers in 20 sessions and most are sub-penny
  // names oscillating against the vendor's price floor, which splits do not do. splitFactor is
  // provenance; a ratio is a guess. See price-semantics.mjs on exactly this distinction.
  const splitBar = bars.find((b) => {
    const sf = Number(b.splitFactor);
    return Number.isFinite(sf) && sf > 0 && sf !== 1;
  });
  let effective = bars;
  if (splitBar) {
    const full = await dailyBars(ticker, { from: '1990-01-01', to: through });
    if (full.ok && full.bars?.length) {
      effective = full.bars.filter((b) => String(b.time).slice(0, 10) <= through);
      console.log(`[eod-append] ${ticker} split on ${String(splitBar.time).slice(0, 10)}`
        + ` (splitFactor ${splitBar.splitFactor}) — re-basing ${effective.length} stored rows`);
    } else {
      // ⚠️ A FAILED REFETCH MUST NOT LEAVE A HALF-RESTATED SERIES. Writing just the new bar would
      // publish the discontinuity this branch exists to prevent, so the whole ticker is skipped and
      // reported: stale-but-consistent history beats a 8,160% move on the homepage.
      return { outcome: 'failed', reason: `split re-base refetch failed: ${full.reason || 'no bars'}`, rows: 0 };
    }
  }

  const rows = tiingoDailyToCanonical(effective.map((b) => ({ ...b, date: b.time })), { ticker });
  if (!rows.length) return { outcome: 'nobars', rows: 0 };

  // ⚠️ THE SAME WRITE CONTRACT THE REST OF THE TABLE IS HELD TO — it throws rather than returning.
  // A malformed bar here reaches charts, the Screener, breadth, the heatmap, movers and Fear & Greed.
  assertCanonicalCandles(rows, { ticker });
  if (!rows.every((r) => LICENSED_CANDLE_SOURCES.includes(r.source))) {
    throw new Error(`conversion produced an unlicensed source: ${[...new Set(rows.map((r) => r.source))].join(',')}`);
  }
  if (!write) return { outcome: 'extended', rows: rows.length, dates: rows.map((r) => r.date) };

  // ⚠️ UPSERT, NEVER DELETE. ON CONFLICT (ticker, date) DO UPDATE, so a re-run is idempotent and a
  // budget-truncated run is resumable: there is never a window in which a ticker has no history.
  //
  // ⚠️ DO UPDATE RATHER THAN DO NOTHING, which is the opposite choice from daily-series.mjs and is
  // deliberate. That path fills gaps in a chart's history and must not disturb a stored bar; this
  // one owns the session of record, so a corrected or re-stated bar from the vendor has to land.
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db.insert(tickerDailyCandles)
      .values(rows.slice(i, i + CHUNK).map((r) => ({
        ticker, date: r.date, open: r.open, high: r.high, low: r.low,
        close: r.close, volume: r.volume, source: r.source,
      })))
      .onConflictDoUpdate({
        target: [tickerDailyCandles.ticker, tickerDailyCandles.date],
        set: {
          open: sql`excluded.open`, high: sql`excluded.high`, low: sql`excluded.low`,
          close: sql`excluded.close`, volume: sql`excluded.volume`, source: sql`excluded.source`,
        },
      });
  }
  return { outcome: 'extended', rows: rows.length };
}

// ── SEEDING: A SYMBOL THAT HAS NEVER HAD A BAR ──────────────────────────────────────────────────
//
// ⚠️ appendQueue CANNOT REACH A NEW SYMBOL, BY CONSTRUCTION. Its queue is "tickers whose last bar is
// older than the last completed session", derived from ticker_daily_candles — so a ticker with NO
// bars has no last bar, never appears, and is never extended. Measured on 2026-12-19: FULC continues
// as SLTE, TGL as TSGB, MSGS as MSGK, LRHC as SRTM, and all four successor symbols were in
// screener_stocks, filing 8-Ks, with zero candles and therefore no price at all. Nothing was broken
// and nothing would ever have fixed it.
//
// ⚠️ AND THE ONE THING THIS MUST NEVER DO IS MOVE PRICES BETWEEN SECURITIES. A shared CIK says the
// same ISSUER files for both symbols. It does not say they are the same SECURITY:
//
//   LUCY / LUCYW        common and warrant under one CIK, two unrelated price series
//   DGICA / DGICB       two classes trading at different prices on the same day
//   a reverse split     the successor's prices are on a re-based scale and the predecessor's are not
//   a merger exchange   0.4 acquirer shares per share — the series are not commensurable at all
//
// Copying FULC's bars onto SLTE would publish a history no security ever traded at. So seeding never
// reads the predecessor. It fetches the SUCCESSOR'S OWN series, under its own symbol, from the same
// licensed endpoint every other ticker is extended from — and if the vendor does not have it, the
// symbol simply stays absent, which is the correct outcome and already the current one.

// The seeding POLICY — the backoff table, the failure classifier and the outcome rule — lives in
// market/seed-policy.mjs, which has no I/O and can be unit tested without a connection string. This
// file is the part that talks to the vendor and the database.
export {
  SEED_BATCH, SEED_FRESHNESS_DAYS, SEED_LOOKBACK_DAYS, SEED_BACKOFF_DAYS,
  classifySeedFailure, classifySeedPass, SEED_REFUSALS, SEED_FAILURES, seedNote,
} from './seed-policy.mjs';

/** feed_state key for one symbol's seeding attempts. */
export const seedKey = (ticker) => `seed:${String(ticker || '').trim().toUpperCase()}`;


/** Record one attempt so the candidate yields its place in the queue. */
export async function recordSeedAttempt(ticker, { outcome, reason = null, rows = 0 }) {
  const ok = outcome === 'seeded';
  const days = backoffFor(outcome);
  try {
    await db.execute(sql`
      insert into feed_state (feed_key, last_polled_at, last_success_at, last_status,
        consecutive_failures, events_seen, note, quota_used)
      values (${seedKey(ticker)}, now(), ${ok ? sql`now()` : sql`null`}, ${ok ? 200 : 503},
        ${ok ? 0 : 1}, ${Number(rows) || 0},
        ${String(`${outcome}${reason ? `: ${reason}` : ''}`).slice(0, 200)},
        ${days})
      on conflict (feed_key) do update set
        last_polled_at = now(),
        last_success_at = case when ${ok} then now() else feed_state.last_success_at end,
        last_status = excluded.last_status,
        consecutive_failures = case when ${ok} then 0 else feed_state.consecutive_failures + 1 end,
        events_seen = feed_state.events_seen + ${Number(rows) || 0},
        note = excluded.note,
        -- ⚠️ quota_used CARRIES THE BACKOFF IN DAYS, and the queue derives the eligible time from it
        -- as last_polled_at + that many days. The column is an integer, holds an integer, and means
        -- nothing for a seed key — where an API quota counter has no sense. The first attempt at this
        -- put a timestamp in last_modified, which is TEXT because it holds HTTP Last-Modified headers,
        -- and the comparison died on "operator does not exist: text <= timestamp with time zone".
        -- A free column is not the same as a correctly typed one.
        quota_used = excluded.quota_used`);
  } catch (e) {
    // ⚠️ A LOST ATTEMPT RECORD RE-STARVES THE QUEUE, so this is logged loudly rather than swallowed
    // in silence like a heartbeat. It does not throw: the seed itself succeeded or failed on its own
    // terms and that outcome is still the honest one to report.
    console.log(`[eod-append] seed attempt for ${ticker} NOT recorded: ${e.message}`);
  }
}

/**
 * Symbols we have a reason to track that have never had a licensed bar, least-recently-tried first.
 *
 * ⚠️ IT IS NOT "EVERY TICKER THE VENDOR KNOWS". The candidate must already appear in our own tables —
 * an issuer filing 8-Ks, or a row the screener universe built from one of its signal sources — so this
 * can only ever fill a hole we already have, never discover new securities to pay for.
 *
 * ⚠️ THE ORDER IS THE FAIRNESS GUARANTEE, so it is worth stating exactly:
 *
 *   1. candidates still inside their backoff window are EXCLUDED, not merely sorted down. A dead
 *      symbol must not occupy a slot at all.
 *   2. never-attempted candidates come first, and among them the ones whose issuer filed most
 *      recently — a symbol whose 8-K landed yesterday is far more likely to be a live new listing
 *      than one that has sat unfiled for months. This is the only place priority applies, and it
 *      applies to a set that shrinks with every pass.
 *   3. then by least-recently-attempted.
 *
 * Because every attempt writes last_polled_at, a candidate that is served moves behind every
 * candidate that was not. No candidate can be overtaken twice without being served once.
 */
export async function seedQueue({ limit = SEED_BATCH, now = null } = {}) {
  const clock = now ? sql`${now}::timestamptz` : sql`now()`;
  const successors = CORPORATE_ACTIONS.filter(a => a.name && a.formerTicker &&
    a.effectiveDate <= lastCompletedSession());
  const reviewed = sql.join(successors.map(a => sql`select ${a.ticker}::text, ${a.effectiveDate}::timestamptz, 100
    where exists (select 1 from ticker_daily_candles where ticker = ${a.formerTicker})`), sql` union all `);
  const r = await db.execute(sql`
    with known as (
      select e.ticker, max(e.filed_at) as filed, 0 as priority
        from eightk_filings e where e.filed_at > now() - interval '120 days' group by e.ticker
      union all
      select s.ticker, null::timestamptz, ${sql.raw(SEED_PRIORITY_SQL)} from screener_stocks s
      ${successors.length ? sql`union all ${reviewed}` : sql``}
    ),
    candidate as (
      select k.ticker, max(k.filed) as filed, max(k.priority) as priority from known k
       where k.ticker ~ '^[A-Z]{1,5}(\.[A-Z])?$'
         and not exists (select 1 from ticker_daily_candles c where c.ticker = k.ticker)
       group by k.ticker
    )
    select c.ticker, f.last_polled_at,
           f.last_polled_at + make_interval(days => coalesce(f.quota_used, 1)) as next_eligible_at,
           coalesce(f.consecutive_failures, 0)::int as misses, f.note
      from candidate c
      left join feed_state f on f.feed_key = 'seed:' || c.ticker
     where f.feed_key is null
        or f.last_polled_at is null
        or f.last_polled_at + make_interval(days => coalesce(f.quota_used, 1)) <= ${clock}
     order by f.last_polled_at asc nulls first, c.priority desc, c.filed desc nulls last, c.ticker
     limit ${limit}`);
  return (r.rows ?? r).map((x) => x.ticker);
}

/**
 * Seed one symbol's own licensed history.
 *
 * Two vendor checks, both of which must pass before a single row is written:
 *   1. the vendor knows the symbol AND its coverage reaches the current session — a retired symbol
 *      answers with an old lastTradeDate, which is how ACH's successor ACCH was caught as unknown;
 *   2. the vendor actually returns bars for it.
 */
export async function seedTicker({ ticker, through, write = true, lookbackDays = SEED_LOOKBACK_DAYS }) {
  // ⚠️ requests IS COUNTED HERE, NOT INFERRED BY THE CALLER. The pass used to add
  // `1 + (refusal ? 0 : 1)`, which guessed from the outcome and therefore missed the share-class
  // retry entirely — a dotted symbol costs three requests, not two, and the budget reporting said two.
  let requests = 0;
  const meta = await getSecurity(ticker);
  requests += 1;
  if (!meta?.ok || !meta.security) {
    // ⚠️ THE FIVE NON-404 REASONS ARE NOT "NO SUCH SYMBOL". See classifySeedFailure.
    const outcome = classifySeedFailure(meta?.reason, meta?.status);
    const where = meta?.status ? ` (HTTP ${meta.status})` : '';
    return { outcome, reason: `${meta?.reason || 'no vendor record'}${where}`, rows: 0, requests, status: meta?.status ?? null };
  }
  const last = String(meta.security.lastTradeDate || '').slice(0, 10);
  // ⚠️ A RECORD WITH NO LAST TRADE DATE IS NOT A CONFIRMED UNKNOWN EITHER. The vendor answered, but
  // not the question asked, so this is a vendor-side gap and retries tomorrow rather than in a month.
  if (!last) return { outcome: 'vendor_error', reason: 'vendor record has no last trade date', rows: 0, requests };
  const staleDays = Math.round((new Date(`${through}T00:00:00Z`) - new Date(`${last}T00:00:00Z`)) / 86400000);
  if (!(staleDays <= SEED_FRESHNESS_DAYS)) {
    return { outcome: 'retired', reason: `vendor coverage ends ${last}, ${staleDays} days before ${through}`, rows: 0, requests };
  }

  const from = new Date(`${through}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - lookbackDays);
  const start = from.toISOString().slice(0, 10);
  let res = await getDailyBars(ticker, { from: start, to: through });
  requests += 1;
  // Same share-class spelling retry extendTicker does: a dot here is a dash at the vendor.
  if ((!res.ok || !res.bars.length) && ticker.includes('.')) {
    const retry = await getDailyBars(ticker.replace(/\./g, '-'), { from: start, to: through });
    requests += 1;
    if (retry.ok && retry.bars.length) res = retry;
  }
  if (!res.ok) {
    const outcome = classifySeedFailure(res.reason, res.status);
    const where = res.status ? ` (HTTP ${res.status})` : '';
    return { outcome, reason: `${res.reason || 'no reason given'}${where}`, rows: 0, requests, status: res.status ?? null };
  }

  // Rule 1 again, on the response: never store a bar for a session that has not closed.
  const bars = res.bars.filter((b) => String(b.time).slice(0, 10) <= through);
  if (!bars.length) return { outcome: 'nobars', reason: `vendor returned nothing for ${start}..${through}`, rows: 0, requests };

  // ⚠️ NO SPLIT RE-BASE BRANCH IS NEEDED HERE, and that is worth stating rather than leaving to be
  // noticed. extendTicker has to refetch a whole series when a split appears, because it is appending
  // new bars onto stored ones written on the old basis. A seed has no stored rows to be inconsistent
  // with: the vendor returns the entire series already adjusted onto one basis, and that is what lands.
  const rows = tiingoDailyToCanonical(bars.map((b) => ({ ...b, date: b.time })), { ticker });
  if (!rows.length) return { outcome: 'nobars', reason: 'no canonical rows', rows: 0, requests };
  assertCanonicalCandles(rows, { ticker });

  if (write) {
    // ⚠️ ONE STATEMENT, BECAUSE A HALF-SEEDED TICKER CANNOT BE DETECTED AND CANNOT BE REPAIRED.
    //
    // This wrote in batches of 500. An invocation killed between two batches leaves the symbol with
    // part of its history — and the moment it has ANY candles it stops being a seed candidate and
    // starts being an append candidate, so appendQueue extends it forward from the truncated series
    // and nothing ever fills the hole behind. The 52-week extremes, the moving averages and every
    // performance figure would then be computed over a window with a silent gap in it, for ever.
    //
    // A single INSERT is atomic under autocommit: it commits whole or not at all, so a kill mid-write
    // leaves the symbol with NO candles and therefore still in the queue, which is recoverable. Two
    // years is ~505 rows and the hard cap below is 4,000; a statement that size is unremarkable for
    // Postgres, and refusing beyond it is better than quietly going back to batches.
    if (rows.length > 4000) {
      return { outcome: 'vendor_error', reason: `${rows.length} rows exceeds the single-statement cap`, rows: 0, requests };
    }
    await db.insert(tickerDailyCandles).values(rows.map((r) => ({
      ticker, date: r.date, open: r.open, high: r.high, low: r.low,
      close: r.close, volume: r.volume, source: r.source,
    }))).onConflictDoNothing();

    // ⚠️ AND THE WRITE IS READ BACK. The statement is atomic, but "atomic" is a claim about the
    // driver and the server, and this is the one place where being wrong about it is unrecoverable.
    const got = await db.execute(sql`
      select count(*)::int as n from ticker_daily_candles
       where ticker = ${ticker} and source = ${APPEND_SOURCE}`);
    const [chk] = got.rows ?? got;
    if (Number(chk?.n) !== rows.length) {
      return { outcome: 'vendor_error', reason: `wrote ${chk?.n} of ${rows.length} rows — partial history`, rows: Number(chk?.n) || 0, requests };
    }
  }
  return { outcome: 'seeded', rows: rows.length, requests, first: rows[0].date, last: rows[rows.length - 1].date };
}

/**
 * One bounded seeding pass. Shares the append cron's invocation and its budget.
 *
 * ⚠️ FIVE OUTCOMES, NOT TWO, because "it did not work" covers cases that need opposite responses:
 *
 *   idle         nothing was eligible. Most days. Healthy.
 *   seeded       at least one symbol gained its history. Healthy.
 *   refused      every attempt was the vendor correctly saying no — unknown or retired symbols.
 *                Healthy, and the backoff means those symbols now cost nothing for a month.
 *   partial      some refusals and some transport failures. Healthy; the failures retry tomorrow.
 *   vendor_down  EVERY attempt was a transport failure and none was a refusal. NOT healthy: that is
 *                the feed being unreachable, and the previous version reported ok: true for it.
 */
export async function seedNewTickers({
  now = Date.now(), budgetMs = 60_000, paceMs = DEFAULT_PACE_MS, limit = SEED_BATCH, write = true,
} = {}) {
  const t0 = Date.now();
  const elapsed = () => Date.now() - t0;
  const through = lastCompletedSession(now);
  const todo = await seedQueue({ limit });
  // ⚠️ "ELIGIBLE NOW" AND "WAITING" ARE DIFFERENT EMPTINESSES. An empty queue with no candidates at all
  // is idle; an empty queue because every candidate is inside its backoff window is DEFERRED, and
  // reporting the second as the first hides the fact that 3,980 symbols are waiting their turn.
  const [{ waiting } = { waiting: 0 }] = await (async () => {
    const r = await db.execute(sql`
      select count(*)::int as waiting from (
        select k.ticker from (
          select e.ticker from eightk_filings e where e.filed_at > now() - interval '120 days'
          union select s.ticker from screener_stocks s) k
         where k.ticker ~ '^[A-Z]{1,5}(\.[A-Z])?$'
           and not exists (select 1 from ticker_daily_candles c where c.ticker = k.ticker)) q`);
    return r.rows ?? r;
  })();

  const out = {
    through, queued: todo.length, waiting: Number(waiting) || 0, examined: 0, seeded: 0, rowsWritten: 0,
    unknown: 0, retired: 0, nobars: 0, entitlement: 0, vendor_error: 0, unconfigured: 0,
    requests: 0, attempted: [], problems: [],
  };
  for (const ticker of todo) {
    // ⚠️ THE BUDGET STOPS THE PASS, NOT THE QUEUE. Whatever was not reached keeps its place, because
    // nothing was recorded for it — the same property that makes progression fair.
    if (elapsed() > budgetMs) { out.budgetExhausted = true; break; }
    out.examined += 1;
    out.attempted.push(ticker);
    let r;
    try {
      r = await seedTicker({ ticker, through, write });
    } catch (e) {
      // A THROW IS OURS, NOT THE VENDOR'S VERDICT ON THE SYMBOL. One day, like any other failure.
      r = { outcome: 'vendor_error', reason: String(e?.message || e).slice(0, 90), rows: 0, requests: 1 };
    }
    // ⚠️ THE REQUESTS seedTicker ACTUALLY MADE. This was `1 + (refusal ? 0 : 1)` — a guess from the
    // outcome, which missed the share-class retry, so a dotted symbol cost three requests and was
    // reported as two. Vendor budget reporting that undercounts is worse than none.
    out.requests += Number(r.requests) || 0;
    if (r.outcome === 'seeded') { out.seeded += 1; out.rowsWritten += r.rows; }
    else { out[r.outcome] = (out[r.outcome] || 0) + 1; out.problems.push(`${ticker}: ${r.outcome} (${r.reason})`); }
    // ⚠️ RECORDED WHATEVER HAPPENED, INCLUDING AFTER A THROW. An attempt that is not recorded is an
    // attempt that will be made again tomorrow, ahead of everything behind it — which is the bug.
    if (write) await recordSeedAttempt(ticker, r);
    await sleep(paceMs);
  }

  // ⚠️ A REFUSAL IS THE VENDOR ANSWERING ABOUT THE SYMBOL; A FAILURE IS THE VENDOR NOT ANSWERING AT
  // ALL. Twenty-five 404s mean twenty-five symbols do not exist, which is healthy and now silent for
  // a month. Twenty-five timeouts, 403s or a missing key mean we learned nothing, and the previous
  // version reported both as `refused` with ok: true.
  // ⚠️ THE VERDICT COMES FROM THE SHARED CLASSIFIER, not from a copy of the rule written here. The
  // suite asserts the same function, so the two cannot agree with each other while drifting from it.
  return { ...out, ...classifySeedPass(out), ms: elapsed() };
}

/**
 * Run one bounded pass.
 *
 * @returns {{ok:boolean, done:boolean, noSession?:boolean, through:string, examined:number,
 *   extended:number, current:number, nobars:number, failed:number, rowsWritten:number,
 *   remaining:number, ms:number, problems:string[]}}
 */
export async function appendLicensedEod({
  now = Date.now(),
  budgetMs = 240_000,
  paceMs = DEFAULT_PACE_MS,
  limit = 0,
  probe = true,
  write = true,
} = {}) {
  const t0 = Date.now();
  const elapsed = () => Date.now() - t0;
  // RULE 1: the newest session we are allowed to ask for.
  const through = lastCompletedSession(now);

  const todo = await appendQueue({ through, limit });
  const base = {
    through, examined: 0, extended: 0, current: 0, nobars: 0, failed: 0,
    rowsWritten: 0, remaining: todo.length, problems: [],
  };
  if (!todo.length) return { ...base, ok: true, done: true, ms: elapsed() };

  // Three bounded workers overlap the existing request and write latency, not the vendor quota.
  // The shared limiter paces every start, including share-class retries and split re-fetches.
  // A retry not admitted before the deadline leaves its ticker in the queue for the next pass.
  const deadline = t0 + budgetMs;
  const dailyBars = pacedAppendRequest(getDailyBars, {
    paceMs: Math.max(DEFAULT_PACE_MS, Number(paceMs) || DEFAULT_PACE_MS), deadline,
  });

  // ⚠️ RECORDED, NEVER OBEYED. See probeSession: using this to skip abandoned every ticker the
  // previous pass had not reached, because SPY is always the first thing extended.
  if (probe) {
    try {
      const p = await probeSession({ through, dailyBars });
      if (p.conclusive && !p.newSession) base.marketQuiet = true;
      if (!p.conclusive) base.problems.push(`probe inconclusive (${p.reason})`);
    } catch (error) { if (!(error instanceof AppendBudgetEnded)) throw error; }
  }

  await runAppendWorkers(todo, async (t) => {
    try {
      const r = await extendTicker({ ticker: t.ticker, lastBar: t.lastBar, through, write, dailyBars });
      base.examined += 1;
      if (r.outcome === 'extended') { base.extended += 1; base.rowsWritten += r.rows; }
      else if (r.outcome === 'current') base.current += 1;
      else if (r.outcome === 'nobars') base.nobars += 1;
      else { base.failed += 1; base.problems.push(`${t.ticker}: request failed (${r.reason})`); }
    } catch (e) {
      if (e instanceof AppendBudgetEnded) throw e;
      base.examined += 1;
      base.failed += 1;
      base.problems.push(`${t.ticker}: ${String(e?.message || e).slice(0, 90)}`);
    }
  }, { deadline });

  base.remaining = todo.length - base.examined;
  const done = base.remaining === 0;
  // RULE 3: a pass that appended nothing while the universe is still behind is a failure, not a no-op.
  const ok = done || base.extended > 0 || base.current > 0;
  return { ...base, ok, done, ms: elapsed() };
}

/**
 * One line for the heartbeat note: what the pass did, and whether the universe is now current.
 *
 * ⚠️ "NOTHING TO DO" IS A STATEMENT ABOUT THE QUEUE, NOT ABOUT SPY. The earlier version led with
 * `no new session after X` whenever the probe was quiet, and that note was recorded in production
 * while 1,650 tickers were behind — a heartbeat saying the work was unnecessary when it had simply
 * been skipped. An empty queue is the only thing that means nothing was needed, so it is the only
 * thing that says so; a quiet market is appended as context to whatever the pass actually did.
 */
export function appendNote(r) {
  if (r.done && !r.examined) {
    return `current through ${r.through}` + (r.marketQuiet ? ' · no new session' : '');
  }
  const parts = [
    `through ${r.through}`,
    `extended ${r.extended}`,
    `current ${r.current}`,
    `${r.rowsWritten} rows`,
  ];
  if (r.failed) parts.push(`failed ${r.failed}`);
  if (r.remaining) parts.push(`${r.remaining} still behind`);
  if (r.marketQuiet) parts.push('market quiet');
  parts.push(`${Math.round(r.ms / 1000)}s`);
  return parts.join(' · ');
}

