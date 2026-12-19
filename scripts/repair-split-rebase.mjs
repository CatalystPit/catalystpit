// SPLIT RE-BASE — restate stored history for tickers whose split was never applied backwards.
//
// ── THE DEFECT ──────────────────────────────────────────────────────────────
//
// ticker_daily_candles is SPLIT_ADJUSTED by contract and every row is stamped 'tiingo_split_adj'.
// That stamp became a claim the data did not satisfy. eod-append's extendTicker fetches only
// `from = dayAfter(lastBar)`, so when a split occurs the new post-split bar is written correctly and
// the stored history is never refetched — it stays on the pre-split basis forever. candles.mjs names
// this exactly: "when a split occurs, every previously-written row for that ticker becomes stale
// until refetched … It is a real follow-up (a split-triggered re-base)".
//
// Measured on production 2026-12-19, three reverse splits effective 2026-12-18:
//
//   RUBI  1-for-84.9   Dec 17 close 0.0230 -> Dec 18 close 1.90   screener published +8,160.87%
//   AZI   1-for-50     Dec 17 close 0.0815 -> Dec 18 close 4.02   screener published +4,832.52%
//   ZNB   1-for-8      Dec 17 close 0.1416 -> Dec 18 close 1.26   screener published   +789.83%
//
// change_pct is only the visible symptom. hi52, lo52, rsi14 and rel_vol are all computed across the
// unrestated boundary, so RUBI published a 52-week high of 2812.5 against a 1.90 close.
//
// ── ⚠️ PROVENANCE DECIDES, A PRICE RATIO ONLY NOMINATES ─────────────────────
//
// A >=4x consecutive-close step finds 297 tickers in 20 sessions and most are NOT splits:
//   · sub-penny names oscillating 0.0001 <-> 0.000001 for days (HCMC, EMED, DRNK) — the vendor's
//     price floor, not a corporate action; splits do not reverse themselves
//   · EVOH flipping 92 <-> 22.04 back and forth across four sessions
//   · ZWZZT, a NASDAQ test symbol
// Re-basing any of those on a ratio would corrupt correct data. price-semantics.mjs already records
// this lesson beside its seam detector: "An earlier version of this function tried to identify seams
// statistically … PROVENANCE IS REQUIRED, AND THAT IS THE WHOLE POINT."
//
// So the ratio screen NOMINATES candidates and Tiingo's own splitFactor DECIDES. RUBI's Dec 18 bar
// carries splitFactor 0.011778563, and 1/0.011778563 = 84.9 exactly.
//
// ── THE REPAIR ──────────────────────────────────────────────────────────────
//
// Refetch the ticker's FULL history from Tiingo and upsert it. Tiingo returns the series already
// adjusted onto the new basis, so nothing here multiplies a price by a factor it inferred — the
// vendor restates, this writes. extendTicker already uses ON CONFLICT DO UPDATE, so the rows land.
//
// Usage:
//   node --env-file=.env.local --import ./scripts/real-db-register.mjs scripts/repair-split-rebase.mjs            # report only
//   node ... scripts/repair-split-rebase.mjs --apply                                                              # write
//   node ... scripts/repair-split-rebase.mjs --tickers=RUBI,AZI,ZNB --apply
import { db } from '../src/lib/db.js';
import { sql } from 'drizzle-orm';
import { getDailyBars } from '../src/lib/market/tiingo.mjs';
import { tiingoDailyToCanonical, assertCanonicalCandles } from '../src/lib/market/candles.mjs';
import { LICENSED_CANDLE_SOURCES } from '../src/lib/licensing/providers.mjs';

const APPLY = process.argv.includes('--apply');
const ONLY = ((process.argv.find((a) => a.startsWith('--tickers=')) || '').slice(10) || '')
  .split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const WINDOW_DAYS = Number((process.argv.find((a) => a.startsWith('--days=')) || '').slice(7) || 25);
const PACE_MS = 150;                       // the same pace eod-append uses against this vendor
const rows = (res) => (Array.isArray(res) ? res : (res?.rows ?? []));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 1. NOMINATE ─────────────────────────────────────────────────────────────
async function candidates() {
  if (ONLY.length) return ONLY;
  const res = await db.execute(sql`
    with w as (
      select ticker, date, close, lag(close) over (partition by ticker order by date) prev
        from ticker_daily_candles
       -- make_interval, not current_date - $1: a bound integer there resolves to
       -- "operator does not exist: date >= integer" rather than to a date.
       where date >= (current_date - make_interval(days => ${WINDOW_DAYS})) and close > 0)
    select distinct ticker
      from w
     where prev > 0 and (close / prev >= 4 or prev / close >= 4)`);
  return rows(res).map((r) => String(r.ticker));
}

// ── 2. DECIDE, FROM THE VENDOR ──────────────────────────────────────────────
async function splitOf(ticker) {
  const from = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const res = await getDailyBars(ticker, { from, to });
  if (!res.ok) return { ok: false, reason: res.reason || 'fetch failed' };
  const splits = (res.bars || []).filter((b) => {
    const sf = Number(b.splitFactor);
    return Number.isFinite(sf) && sf > 0 && sf !== 1;
  });
  return { ok: true, splits: splits.map((b) => ({ date: String(b.time).slice(0, 10), sf: Number(b.splitFactor) })) };
}

// ── 3. RESTATE, FROM THE VENDOR ─────────────────────────────────────────────
async function rebase(ticker) {
  // The whole series. Tiingo returns it on the CURRENT basis, which is the point — no local
  // arithmetic, no inferred factor, no chance of this script inventing a price.
  const res = await getDailyBars(ticker, { from: '1990-01-01', to: new Date().toISOString().slice(0, 10) });
  if (!res.ok || !res.bars?.length) return { ok: false, reason: res.reason || 'no bars' };

  const canonical = tiingoDailyToCanonical(res.bars.map((b) => ({ ...b, date: b.time })), { ticker });
  if (!canonical.length) return { ok: false, reason: 'conversion produced nothing' };

  // ⚠️ THE SAME WRITE CONTRACT THE APPEND PATH IS HELD TO. A repair that bypasses the guard that
  // protects the table is not a repair.
  assertCanonicalCandles(canonical, { ticker });
  if (!canonical.every((r) => LICENSED_CANDLE_SOURCES.includes(r.source))) {
    return { ok: false, reason: 'unlicensed source in conversion' };
  }
  if (!APPLY) return { ok: true, wouldWrite: canonical.length };

  let written = 0;
  const CHUNK = 500;
  for (let i = 0; i < canonical.length; i += CHUNK) {
    const part = canonical.slice(i, i + CHUNK);
    const payload = JSON.stringify(part.map((r) => ({
      d: r.date, o: r.open, h: r.high, l: r.low, c: r.close, v: r.volume, s: r.source,
    })));
    const out = await db.execute(sql`
      insert into ticker_daily_candles (ticker, date, open, high, low, close, volume, source)
      select ${ticker}, (e->>'d')::date, (e->>'o')::float8, (e->>'h')::float8, (e->>'l')::float8,
             (e->>'c')::float8, (e->>'v')::float8, e->>'s'
        from jsonb_array_elements(${payload}::jsonb) e
      on conflict (ticker, date) do update
         set open = excluded.open, high = excluded.high, low = excluded.low,
             close = excluded.close, volume = excluded.volume, source = excluded.source
       where ticker_daily_candles.close is distinct from excluded.close
          or ticker_daily_candles.open  is distinct from excluded.open
          or ticker_daily_candles.high  is distinct from excluded.high
          or ticker_daily_candles.low   is distinct from excluded.low
          or ticker_daily_candles.volume is distinct from excluded.volume
      returning 1`);
    written += rows(out).length;
  }
  return { ok: true, written, total: canonical.length };
}

// ── run ─────────────────────────────────────────────────────────────────────
const list = await candidates();
console.log(`candidates (>=4x step in ${WINDOW_DAYS}d${ONLY.length ? ', explicit' : ''}): ${list.length}`);
console.log(APPLY ? 'MODE: APPLY — rows will be rewritten\n' : 'MODE: report only (pass --apply to write)\n');

const confirmed = [];
let noSplit = 0, failed = 0;
for (const t of list) {
  const d = await splitOf(t);
  await sleep(PACE_MS);
  if (!d.ok) { failed++; console.log(`  ${t.padEnd(8)} FETCH FAILED — ${d.reason}`); continue; }
  if (!d.splits.length) { noSplit++; continue; }
  const detail = d.splits.map((s) => `${s.date} sf=${s.sf} (1-for-${(1 / s.sf).toFixed(4).replace(/\.?0+$/, '')})`).join('; ');
  console.log(`  ${t.padEnd(8)} SPLIT CONFIRMED — ${detail}`);
  confirmed.push(t);
}

console.log(`\nvendor says: ${confirmed.length} split(s), ${noSplit} no split, ${failed} unreadable`);
if (!confirmed.length) process.exit(0);

console.log('\nre-basing confirmed tickers from the vendor:');
let ok = 0, bad = 0;
for (const t of confirmed) {
  const r = await rebase(t);
  await sleep(PACE_MS);
  if (!r.ok) { bad++; console.log(`  ${t.padEnd(8)} FAILED — ${r.reason}`); continue; }
  ok++;
  console.log(APPLY
    ? `  ${t.padEnd(8)} rewrote ${r.written} of ${r.total} rows`
    : `  ${t.padEnd(8)} would rewrite up to ${r.wouldWrite} rows`);
}
console.log(`\n${ok} re-based, ${bad} failed.`);
if (APPLY) console.log('⚠️ screener_stocks is rebuilt nightly from these candles — change_pct, hi52, lo52,\n   rsi14 and rel_vol correct themselves on its next run. Force it sooner if needed.');
