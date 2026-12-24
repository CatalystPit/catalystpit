// Is any ACTIVELY TRADED security showing stale information? READ ONLY.
//
// ⚠️ THE QUERY IS NOT WRITTEN HERE. It comes from lib/market/stale-candles.mjs, the same builder the
// rebuild uses, because this script used to carry its own hand-written copy of it — and that is how a
// missing comma shipped in the production version while this one ran green against a real database
// every time. A reconstruction of a query tells you nothing about the query.
//
// ⚠️ THE ALARM ITSELF RUNS ON A SCHEDULE; this is the CLI view of it. /api/cron/screener classifies
// every security with no current bar as part of the rebuild and records the verdict as the
// `screener-staleness` heartbeat, which /api/health reads and serves. No new cron (vercel.json is at
// the Pro cap of 40), no new table, no vendor call.
//
// ⚠️ THE FIRST VERSION COULD NOT FIRE. It compared a residual of 18 against a threshold of 25. A count
// threshold set above today's value cannot report today's value as a problem, and the count it watched
// was dominated by delisted shells — a group that is SUPPOSED to be large. So there are two alarms and
// only one of them is a count:
//
//   1. eligible securities unresolved — THRESHOLD ZERO. A common stock that closed at a dollar or more
//      and averages 100k shares is one a reader can expect to find.
//   2. liquid securities unresolved — a market-wide BREAK detector at STALE_LIQUID_BREAK_AT, for a
//      vendor outage or a dead loader. Not a quality bar.
//
// ⚠️ AND LIQUIDITY IS JUDGED FROM THE SECURITY'S OWN BARS. screener_stocks.avg_vol is NULLED for
// exactly the securities this watches, so selecting candidates with avg_vol >= 100000 would lose each
// one on the run after the first run flagged it — the alarm silenced by the thing it watches.
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { buildStaleCandlesQuery, staleRowToSignals, candleArchiveCoverage, candleCoverageNote, missingReviewedSuccessors } from '../src/lib/market/stale-candles.mjs';
import {
  classifyStaleness, summariseStaleness, STALE_SESSION_LIMIT, STALE_LIQUID_BREAK_AT,
} from '../src/lib/market/volume-staleness.mjs';

const s = neon(process.env.DATABASE_URL);
const LIQUID = 100000;

// ⚠️ THE SAME COMPLETED-SESSION TEST THE PRODUCTION SCREENER USES, not max(date). A half-ingested
// session has a date and almost no rows; treating it as the latest would report the whole market as
// missing a bar, and a monitor whose first run cries wolf is a monitor nobody reads twice.
const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) and date <= '${lastCompletedSession()}'::date group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
const maxDate = counted[0]?.date;

// ⚠️ NO SESSION MEANS NOT CHECKED, NOT CLEAN. Exiting 0 here would be the falsely healthy heartbeat.
if (!latest) {
  const v = summariseStaleness([], { ran: false, reason: 'no completed licensed session' });
  console.log(`\n  verdict: ALARM — ${v.note}\n`);
  process.exit(1);
}

// The rebuild's own candidate derivation, from the same two sets: every ticker with a candle, minus
// every ticker the latest snapshot priced.
const allT = (await s.query('select distinct ticker from ticker_daily_candles')).map((r) => r.ticker);
const priced = new Set((await s.query(`
  select ticker from ticker_daily_candles where source = any(${SRC}) and date = '${latest}'::date`))
  .map((r) => r.ticker));
const coverage = candleArchiveCoverage(allT, priced);
const { candidates } = coverage;
console.log(candleCoverageNote(coverage, latest));

const rows = candidates.length
  ? await s.query(buildStaleCandlesQuery({ sessionDate: latest, candidates }))
  : [];

const classed = rows.map((r) => {
  const sig = staleRowToSignals(r);
  const liquid = (sig.avg30 ?? 0) >= LIQUID;
  return {
    ...r,
    liquid,
    eligible: liquid && r.asset_type === 'Stock' && (sig.lastClose ?? 0) >= 1,
    staleness: classifyStaleness({ hasCurrentBar: false, baselineComplete: true, ...sig }),
  };
});

const v = summariseStaleness(classed, { ran: true, missingSuccessors: missingReviewedSuccessors(latest, priced, classed, new Set(allT)) });

console.log(`\n  latest completed licensed session: ${latest}`
  + (maxDate !== latest ? `  (max(date) is ${maxDate} and does NOT clear quorum)` : '  (= max(date) today)'));
console.log(`  securities with licensed history and no bar on it: ${v.total}\n`);
for (const [k, n] of Object.entries(v.byClass).sort((a, b) => b[1] - a[1])) {
  const liq = classed.filter((r) => r.staleness === k && r.liquid).length;
  console.log(`    ${String(n).padStart(4)}  ${k.padEnd(20)} ${String(liq).padStart(4)} liquid`);
}

const show = (label, list) => {
  if (!list.length) return;
  console.log(`\n  ── ${label} (${list.length}) ──`);
  console.log(`  ${'sym'.padEnd(8)} ${'gap'.padStart(4)} ${'avg vol'.padStart(13)} ${'last close'.padStart(11)} ${'last bar'.padEnd(11)} company`);
  for (const r of list.sort((a, b) => Number(b.avg30) - Number(a.avg30))) {
    console.log(`  ${String(r.ticker).padEnd(8)} ${String(r.gap_sessions).padStart(4)}`
      + ` ${Math.round(Number(r.avg30 || 0)).toLocaleString().padStart(13)}`
      + ` ${Number(r.last_close || 0).toFixed(2).padStart(11)} ${String(r.last_bar).padEnd(11)}`
      + ` ${String(r.company || '').slice(0, 28)}`
      // ⚠️ A FOREIGN PRIVATE ISSUER FILES 6-K AND 20-F, NEITHER OF WHICH WE INGEST. Every removal test
      // reads eightk_filings, so for an issuer with no 8-K history they are BLIND rather than false.
      + (r.no_8k_history ? '  [no 8-K history — FPI, removal tests blind]' : '')
      // An unresolved listing deficiency is reported, never promoted to a delisting on its own.
      + (r.listing_deficiency && !r.delist_signal ? `  [3.01 ${r.item301_at}, deficiency unresolved]` : ''));
  }
};

show('TRADEABLE AND ABSENT — alarm, threshold zero',
  classed.filter((r) => v.unresolvedEligible.includes(r.ticker)));
show(`inside the tolerated ${STALE_SESSION_LIMIT}-session gap — watching, not alarming`,
  classed.filter((r) => v.watching.includes(r.ticker)));

const changed = classed.filter((r) => r.staleness === 'symbol_changed');
if (changed.length) {
  console.log(`\n  ── symbol replaced, trading on under another ticker (${changed.length}) ──`);
  for (const r of changed.sort((a, b) => Number(b.avg30) - Number(a.avg30)).slice(0, 12)) {
    console.log(`  ${String(r.ticker).padEnd(8)} -> ${String(r.successors).padEnd(10)} last bar ${r.last_bar}`);
  }
}

console.log(`\n  eligible unresolved ${v.unresolvedEligible.length} / alarm at 0`
  + ` · liquid unresolved ${v.unresolvedLiquid} / break detector at ${STALE_LIQUID_BREAK_AT}`);
console.log(`  verdict: ${v.ok ? 'ok' : 'ALARM'} — ${v.note}`);
console.log(`  (the scheduled copy of this check rides /api/cron/screener and records the`
  + ` 'screener-staleness' heartbeat, which /api/health reads)\n`);
// Both the existing active-security alarm and the archive coverage threshold remain strict.
// The health workflow reports their result separately from release/code checks.
process.exit(v.ok && coverage.ok ? 0 : 1);
