// Bound the panel window by ROWS PER TICKER instead of by calendar date.
//
// ⚠️ WHY THE CALENDAR BOUND CANNOT WORK, MEASURED. probe-fear-greed-warmup compared bounded output
// against the stored canonical rows at three depths:
//
//   420d   20,099ms   15/15 sessions wrong, worst Δeligible 13
//   730d   70,614ms   15/15 wrong, worst Δ 4
//  1095d  134,959ms   15/15 wrong, worst Δ 1
//
// It converges and never arrives. The frame is `rows between 251 preceding`, so a ticker's 252-row
// window reaches back as far as that ticker's own history is sparse — for some securities, years.
// No number of calendar days is correct for every ticker simultaneously.
//
// ROWS is the unit the frame actually uses, so bounding in rows is exact rather than approximate:
// take each ticker's most recent (252 + tail) sessions via the (ticker, date) index and the frame
// sees precisely the rows it would have seen unbounded.
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const TAIL = Number((process.argv.find((a) => a.startsWith('--tail=')) || '').slice(7) || 15);
const PANEL_MIN_SESSIONS = 756, PANEL_MAX_STALE_DAYS = 7, HIGH_LOW_LOOKBACK = 252, BREADTH_MA = 50;

// ⚠️ 252 + tail, NOT 252. The oldest session in the tail still needs 251 rows beneath it, so the
// per-ticker slice has to carry the tail itself on top of one full frame.
const perTicker = HIGH_LOW_LOOKBACK + TAIL;

const t = Date.now();
const res = await sql`
  with panel as (
    select ticker from ticker_daily_candles
     where close > 0
     group by ticker
    having count(*) >= ${PANEL_MIN_SESSIONS}
       and max(date) >= (current_date - make_interval(days => ${PANEL_MAX_STALE_DAYS}))),
  recent as (
    -- One index range-scan per panel ticker, newest first, stopping at the frame depth. This is
    -- what replaces scanning 9.47M rows and windowing all of them.
    select p.ticker, c.date, c.close
      from panel p
      cross join lateral (
        select c2.date, c2.close
          from ticker_daily_candles c2
         where c2.ticker = p.ticker and c2.close > 0
         order by c2.date desc
         limit ${perTicker}
      ) c),
  w as (
    select ticker, date, close,
           avg(close) over (partition by ticker order by date
                            rows between ${BREADTH_MA - 1} preceding and current row) sma,
           count(*)   over (partition by ticker order by date
                            rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) n,
           max(close) over (partition by ticker order by date
                            rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) hi,
           min(close) over (partition by ticker order by date
                            rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) lo
      from recent)
  select date::text as date,
         count(*)::int as eligible,
         avg(case when close > sma then 1.0 else 0.0 end)::float8 as breadth,
         ((count(*) filter (where close >= hi) - count(*) filter (where close <= lo))::float8
           / nullif(count(*), 0)) as strength
    from w
   where n >= ${HIGH_LOW_LOOKBACK}
   group by date
   order by date desc
   limit ${TAIL}`;
const ms = Date.now() - t;
const rowsOut = (res.rows ?? res);

const canon = await sql`
  select date::text as date, eligible, breadth, strength
    from fear_greed_panel_daily order by date desc limit ${TAIL}`;
const byDate = new Map(canon.map((r) => [r.date, r]));

let bad = 0, worst = 0; const ex = [];
for (const r of rowsOut) {
  const c = byDate.get(String(r.date));
  if (!c) { bad++; if (ex.length < 3) ex.push(`${r.date} not in oracle`); continue; }
  const dE = Math.abs(Number(c.eligible) - Number(r.eligible));
  const dB = Math.abs(Number(c.breadth) - Number(r.breadth));
  const dS = Math.abs(Number(c.strength) - Number(r.strength));
  if (dE > 0 || dB > 1e-12 || dS > 1e-12) {
    bad++;
    if (ex.length < 3) ex.push(`${r.date} eligible ${c.eligible}->${r.eligible} breadth Δ${dB.toExponential(2)}`);
  }
  if (dE > worst) worst = dE;
}

console.log(`per-ticker slice : ${perTicker} rows (HIGH_LOW_LOOKBACK ${HIGH_LOW_LOOKBACK} + tail ${TAIL})`);
console.log(`runtime          : ${ms.toLocaleString()}ms   (unbounded baseline 285,999ms)`);
console.log(`speedup          : ${(285999 / ms).toFixed(1)}x`);
console.log(`sessions returned: ${rowsOut.length} of ${TAIL} requested`);
console.log(`mismatched       : ${bad}`);
console.log(`worst Δeligible  : ${worst}`);
if (ex.length) console.log('examples         : ' + ex.join(' | '));
console.log('');
console.log(bad === 0 && rowsOut.length === TAIL
  ? '  ✅ EXACT against the canonical rows'
  : '  ❌ not exact');
process.exit(bad === 0 && rowsOut.length === TAIL ? 0 : 1);
