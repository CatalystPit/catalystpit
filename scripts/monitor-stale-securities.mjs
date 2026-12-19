// Is any ACTIVELY TRADED security showing stale information? READ ONLY.
//
// ⚠️ THIS IS THE CLI VIEW OF A CHECK THAT NOW RUNS ON A SCHEDULE. The alarm itself rides
// /api/cron/screener — the rebuild classifies every security with no current bar anyway — and records
// its verdict as the `screener-staleness` heartbeat, which /api/health reads and serves. No new cron
// (vercel.json is at the Pro cap of 40), no new table, no vendor call. This script exists to answer
// the same question by hand, and it imports the thresholds rather than restating them so the two can
// never drift apart.
//
// ⚠️ THE FIRST VERSION OF THIS COULD NOT FIRE. It compared a residual of 18 against a threshold of 25.
// A count threshold set above today's value cannot report today's value as a problem, and the count it
// watched was dominated by delisted shells — 263 of them — which is a group that is SUPPOSED to be
// large. So there are two alarms now and only one of them is a count:
//
//   1. eligible securities unresolved — THRESHOLD ZERO. A common stock that closed at a dollar or more
//      and averages 100k shares is one a reader can expect to find.
//   2. liquid securities unresolved — a market-wide BREAK detector at STALE_LIQUID_BREAK_AT, for a
//      vendor outage or a dead loader. Not a quality bar.
//
// ⚠️ AND LIQUIDITY IS JUDGED FROM THE SECURITY'S OWN BARS. screener_stocks.avg_vol is NULLED for
// exactly the securities this watches, so selecting candidates with `avg_vol >= 100000` would lose
// each one on the run after the first run flagged it — the alarm silenced by the thing it watches.
// The candidate set comes from ticker_daily_candles and nothing in the publishing policy can clear it.
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../src/lib/licensing/providers.mjs';
import {
  classifyStaleness, summariseStaleness, STALE_SESSION_LIMIT, STALE_LIQUID_BREAK_AT,
} from '../src/lib/market/volume-staleness.mjs';

const s = neon(process.env.DATABASE_URL);
const SRC = LICENSED_CANDLE_SOURCES_SQL;
const LIQUID = 100000;

// ⚠️ THE SAME COMPLETED-SESSION TEST THE PRODUCTION SCREENER USES, not max(date). A half-ingested
// session has a date and almost no rows; treating it as the latest would report the whole market as
// missing a bar, and a monitor whose first run cries wolf is a monitor nobody reads twice.
const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
if (!latest) { console.log('no licensed sessions'); process.exit(0); }
const maxDate = counted[0]?.date;

const rows = await s.query(`
  with sessions as (
    select date, (row_number() over (order by date desc)) - 1 as gap
      from (select date from ticker_daily_candles
             where source = any(${SRC}) and date <= '${latest}'::date
             group by date order by date desc limit 400) d),
  last_bar as (
    select ticker, max(date) d from ticker_daily_candles
     where source = any(${SRC}) group by ticker
    having max(date) < '${latest}'::date),
  -- The security's own last close and own 30-session average: the liquidity test that no publishing
  -- policy can clear. screener_stocks is joined only for the display columns.
  own as (
    select l.ticker, b.last_close, b.avg30
      from last_bar l
      cross join lateral (
        select max(close) filter (where date = l.d) as last_close, avg(volume)::float8 as avg30
          from (select date, close, volume from ticker_daily_candles
                 where ticker = l.ticker and source = any(${SRC})
                 order by date desc limit 30) r) b),
  cik_now as (
    select distinct on (e.ticker) e.ticker, e.cik from eightk_filings e
     join last_bar l on l.ticker = e.ticker order by e.ticker, e.filed_at desc),
  f25 as (select e.ticker, min(e.filed_at)::date d, max(e.cik) cik from eightk_filings e
           join last_bar l on l.ticker = e.ticker where e.items in ('25','25-NSE') group by e.ticker),
  i301 as (select e.ticker, min(e.filed_at)::date d, max(e.cik) cik from eightk_filings e
            join last_bar l on l.ticker = e.ticker
            where ',' || e.items || ',' like '%,3.01,%' group by e.ticker),
  i201 as (select e.ticker, min(e.filed_at)::date d, max(e.cik) cik from eightk_filings e
            join last_bar l on l.ticker = e.ticker
            where ',' || e.items || ',' like '%,2.01,%' group by e.ticker),
  i501 as (select e.ticker, min(e.filed_at)::date d from eightk_filings e
            join last_bar l on l.ticker = e.ticker
            where ',' || e.items || ',' like '%,5.01,%' group by e.ticker),
  -- ⚠️ HAS THIS SYMBOL BEEN REPLACED? The same CIK filing under a DIFFERENT ticker after this
  -- ticker's last bar is a symbol change (FULC->SLTE, TGL->TSGB, INDV->SUPN). The guard refuses a
  -- prefix relationship or a shared four-character stem, because one CIK also covers the warrants and
  -- the preferreds (LUCY/LUCYW, DGICA/DGICB) and a warrant's 8-K must not retire the common.
  succ as (
    select distinct cn.ticker from cik_now cn
      join last_bar l on l.ticker = cn.ticker
      join eightk_filings e2 on e2.cik = cn.cik and e2.ticker <> cn.ticker
     where e2.filed_at::date > l.d
       and not (length(cn.ticker) >= 3 and e2.ticker like cn.ticker || '%')
       and not (length(e2.ticker) >= 3 and cn.ticker like e2.ticker || '%')
       and not (length(cn.ticker) >= 4 and length(e2.ticker) >= 4
                and left(cn.ticker, 4) = left(e2.ticker, 4))),
  f8k as (select e.ticker from eightk_filings e join last_bar l on l.ticker = e.ticker
           where e.filed_at > now() - interval '120 days' group by e.ticker),
  f4 as (select i.ticker from insider_trades i join last_bar l on l.ticker = i.ticker
          where i.filing_date > current_date - 120 group by i.ticker)
  select l.ticker, l.d::text as last_bar, coalesce(sg.gap, 999)::int as gap_sessions,
         own.last_close, own.avg30, ss.company, ss.asset_type,
         -- Dated, security-specific evidence of removal. See audit-stale-candles.mjs for why an
         -- undated LIKE over the item codes is not a delisting test.
         (
              (f25.d is not null and (cn.cik is null or f25.cik is null or f25.cik = cn.cik)
               and l.d <= f25.d + 20)
           or (i201.d is not null and (i301.d is not null or i501.d is not null or f25.d is not null)
               and (cn.cik is null or i201.cik is null or i201.cik = cn.cik)
               and l.d <= i201.d + 20)
           or (i301.d is not null and (cn.cik is null or i301.cik is null or i301.cik = cn.cik)
               and l.d <= i301.d + 20)
         ) as delist_signal,
         (sc.ticker is not null) as symbol_changed,
         (cn.ticker is null) as no_8k_history,
         (f8k.ticker is not null or f4.ticker is not null) as issuer_filing
    from last_bar l
    left join succ sc on sc.ticker = l.ticker
    left join own on own.ticker = l.ticker
    left join sessions sg on sg.date = l.d
    left join screener_stocks ss on ss.ticker = l.ticker
    left join cik_now cn on cn.ticker = l.ticker
    left join f25 on f25.ticker = l.ticker
    left join i301 on i301.ticker = l.ticker
    left join i201 on i201.ticker = l.ticker
    left join i501 on i501.ticker = l.ticker
    left join f8k on f8k.ticker = l.ticker
    left join f4 on f4.ticker = l.ticker`);

const classed = rows.map((r) => {
  const liquid = Number(r.avg30 || 0) >= LIQUID;
  return {
    ...r,
    liquid,
    eligible: liquid && r.asset_type === 'Stock' && Number(r.last_close || 0) >= 1,
    staleness: classifyStaleness({
      hasCurrentBar: false,
      gapSessions: Number(r.gap_sessions),
      delistSignal: r.delist_signal === true,
      symbolChanged: r.symbol_changed === true,
      issuerFiling: r.issuer_filing === true,
      baselineComplete: true,
    }),
  };
});

const v = summariseStaleness(classed);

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
      + ` ${String(r.company || '').slice(0, 30)}`
      // ⚠️ A FOREIGN PRIVATE ISSUER FILES 6-K AND 20-F, NEITHER OF WHICH WE INGEST. Every removal
      // test here — Form 25, item 3.01, item 2.01, the successor-symbol trace — reads eightk_filings,
      // so for an issuer with no 8-K history at all they are not false, they are BLIND. Saying so is
      // the difference between 'we could not explain this' and 'this is an ingestion failure'.
      + (r.no_8k_history ? '  [no 8-K history — FPI, removal tests blind]' : ''));
  }
};

show('TRADEABLE AND ABSENT — alarm, threshold zero',
  classed.filter((r) => v.unresolvedEligible.includes(r.ticker)));
show(`inside the tolerated ${STALE_SESSION_LIMIT}-session gap — watching, not alarming`,
  classed.filter((r) => v.watching.includes(r.ticker)));

console.log(`\n  eligible unresolved ${v.unresolvedEligible.length} / alarm at 0`
  + ` · liquid unresolved ${v.unresolvedLiquid} / break detector at ${STALE_LIQUID_BREAK_AT}`);
console.log(`  verdict: ${v.ok ? 'ok' : 'ALARM'} — ${v.note}`);
console.log(`  (the scheduled copy of this check rides /api/cron/screener and records the`
  + ` 'screener-staleness' heartbeat, which /api/health reads)\n`);
process.exit(v.ok ? 0 : 1);
