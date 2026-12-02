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
import { db } from '../db';
import { tickerDailyCandles } from '../schema';
import { getDailyBars } from './tiingo.mjs';
import { tiingoDailyToCanonical, assertCanonicalCandles } from './candles.mjs';
import { LICENSED_CANDLE_SOURCES } from '../licensing/providers.mjs';
import { lastCompletedSession } from './market-session.mjs';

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
 * The tickers whose licensed history stops before `through`, most valuable first.
 *
 * ⚠️ THE CANDIDATE SET IS TICKERS THAT ALREADY HAVE LICENSED HISTORY. This job extends a series; it
 * does not decide which securities deserve one. A ticker Tiingo does not cover is not conjured into
 * the table by asking for it again.
 */
export async function appendQueue({ through, limit = 0 }) {
  const r = await db.execute(sql`
    select c.ticker, max(c.date)::text as last_bar
      from ticker_daily_candles c
     where c.source = ${APPEND_SOURCE}
     group by c.ticker
    having max(c.date)::text < ${through}
     order by coalesce((select s.market_cap from screener_stocks s where s.ticker = c.ticker), -1) desc,
              c.ticker
     ${limit ? sql`limit ${limit}` : sql``}`);
  return (r.rows ?? r).map((x) => ({ ticker: x.ticker, lastBar: x.last_bar }));
}

/**
 * ONE-REQUEST SESSION PROBE.
 *
 * The queue asks "is this ticker's last bar older than the last completed session", which stays true
 * for the whole universe through a holiday — so without this a run would walk 14,000 tickers and
 * append nothing. Rather than carry an exchange holiday calendar (which must be maintained, and is
 * wrong the first time the NYSE closes unexpectedly), ask the market.
 *
 * ⚠️ AN INCONCLUSIVE PROBE IS NOT A "NO SESSION" ANSWER. A vendor blip must not silently cancel a
 * night's maintenance, so a failed request falls through to the full pass and each ticker then
 * reports its own outcome.
 */
export async function probeSession({ through }) {
  const r = await db.execute(sql`
    select max(date)::text as last_bar from ticker_daily_candles
     where source = ${APPEND_SOURCE} and ticker = ${PROBE_TICKER}`);
  const last = (r.rows ?? r)[0]?.last_bar;
  if (!last) return { conclusive: false, reason: 'no probe history' };
  const res = await getDailyBars(PROBE_TICKER, { from: dayAfter(last), to: through });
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
export async function extendTicker({ ticker, lastBar, through, write = true }) {
  const from = dayAfter(lastBar);
  let res = await getDailyBars(ticker, { from, to: through });
  if ((!res.ok || !res.bars.length) && ticker.includes('.')) {
    const retry = await getDailyBars(ticker.replace(/\./g, '-'), { from, to: through });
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

  const rows = tiingoDailyToCanonical(bars.map((b) => ({ ...b, date: b.time })), { ticker });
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

  if (probe) {
    const p = await probeSession({ through });
    if (p.conclusive && !p.newSession) {
      return { ...base, ok: true, done: true, noSession: true, remaining: 0, ms: elapsed() };
    }
    if (!p.conclusive) base.problems.push(`probe inconclusive (${p.reason}) — ran the full pass anyway`);
  }

  for (const t of todo) {
    // ⚠️ CHECKED BEFORE THE REQUEST, NOT AFTER. Stopping after the call that overran means the
    // invocation is killed mid-insert; stopping before it means the pass always returns its counts.
    if (elapsed() > budgetMs) break;
    base.examined += 1;
    try {
      const r = await extendTicker({ ticker: t.ticker, lastBar: t.lastBar, through, write });
      if (r.outcome === 'extended') { base.extended += 1; base.rowsWritten += r.rows; }
      else if (r.outcome === 'current') base.current += 1;
      else if (r.outcome === 'nobars') base.nobars += 1;
      else { base.failed += 1; base.problems.push(`${t.ticker}: request failed (${r.reason})`); }
    } catch (e) {
      base.failed += 1;
      base.problems.push(`${t.ticker}: ${String(e?.message || e).slice(0, 90)}`);
    }
    await sleep(paceMs);
  }

  base.remaining = todo.length - base.examined;
  const done = base.remaining === 0;
  // RULE 3: a pass that appended nothing while the universe is still behind is a failure, not a no-op.
  const ok = done || base.extended > 0 || base.current > 0;
  return { ...base, ok, done, ms: elapsed() };
}

/** One line for the heartbeat note: what the pass did, and whether the universe is now current. */
export function appendNote(r) {
  if (r.noSession) return `no new session after ${r.through}`;
  if (r.done && !r.examined) return `current through ${r.through}`;
  const parts = [
    `through ${r.through}`,
    `extended ${r.extended}`,
    `current ${r.current}`,
    `${r.rowsWritten} rows`,
  ];
  if (r.failed) parts.push(`failed ${r.failed}`);
  if (r.remaining) parts.push(`${r.remaining} still behind`);
  parts.push(`${Math.round(r.ms / 1000)}s`);
  return parts.join(' · ');
}
