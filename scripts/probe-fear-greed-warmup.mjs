// How much history must the panel window read to reproduce the canonical answer EXACTLY?
//
// ⚠️ THIS EXISTS BECAUSE MY FIRST GUESS WAS WRONG AND SHIPPED-QUALITY WRONG. Bounding the window
// input at sinceDays + 420 calendar days changed 251 of 1,033 rows, each by exactly one ticker. The
// reason is a unit mismatch that reads as obviously correct until it is measured: the window frame
// counts ROWS (HIGH_LOW_LOOKBACK = 252 of them) while a calendar bound removes DAYS, and a ticker
// whose history has gaps holds fewer than 252 rows in 420 days. So the safe bound cannot be derived
// from 252 / (252 sessions per year); it has to be found against real data.
//
// Compares a bounded tail computation against fear_greed_panel_daily, which holds the output of the
// unbounded query exactly as production publishes it.
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const TAIL = Number((process.argv.find((a) => a.startsWith('--tail=')) || '').slice(7) || 15);
const CANDIDATES = ((process.argv.find((a) => a.startsWith('--days=')) || '').slice(7)
  || '420,550,730,1095,1460').split(',').map(Number).filter(Number.isFinite);
if (!CANDIDATES.length) throw new Error('--days gave no finite values');

// The panel CTE and window frames verbatim from lib/fear-greed/data.mjs. Only the input bound and
// the output range differ, which is the whole point of the probe.
const PANEL_MIN_SESSIONS = 756, PANEL_MAX_STALE_DAYS = 7, HIGH_LOW_LOOKBACK = 252, BREADTH_MA = 50;

async function boundedTail(warmupDays, tailDates) {
  const t = Date.now();
  const res = await sql`
    with panel as (
      select ticker from ticker_daily_candles
       where close > 0
       group by ticker
      having count(*) >= ${PANEL_MIN_SESSIONS}
         and max(date) >= (current_date - make_interval(days => ${PANEL_MAX_STALE_DAYS}))),
    w as (
      select c.ticker, c.date, c.close,
             avg(c.close) over (partition by c.ticker order by c.date
                                rows between ${BREADTH_MA - 1} preceding and current row) sma,
             count(*)     over (partition by c.ticker order by c.date
                                rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) n,
             max(c.close) over (partition by c.ticker order by c.date
                                rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) hi,
             min(c.close) over (partition by c.ticker order by c.date
                                rows between ${HIGH_LOW_LOOKBACK - 1} preceding and current row) lo
        from ticker_daily_candles c
        join panel p on p.ticker = c.ticker
       where c.close > 0
         and c.date >= (current_date - make_interval(days => ${warmupDays})))
    select date::text as date,
           count(*)::int as eligible,
           avg(case when close > sma then 1.0 else 0.0 end)::float8 as breadth,
           ((count(*) filter (where close >= hi) - count(*) filter (where close <= lo))::float8
             / nullif(count(*), 0)) as strength
      from w
     where n >= ${HIGH_LOW_LOOKBACK}
       and date = any(${`{${tailDates.join(',')}}`}::date[])
     group by date
     order by date`;
  return { ms: Date.now() - t, rows: (res.rows ?? res) };
}

const canon = await sql`
  select date::text as date, eligible, breadth, strength
    from fear_greed_panel_daily order by date desc limit ${TAIL}`;
const tailDates = canon.map((r) => r.date).sort();
console.log(`oracle tail: ${tailDates.length} sessions, ${tailDates[0]} .. ${tailDates[tailDates.length - 1]}`);
const byDate = new Map(canon.map((r) => [r.date, r]));

console.log('\n  warmup   runtime   rows   mismatched   worst Δeligible');
console.log('  ' + '-'.repeat(58));
for (const days of CANDIDATES) {
  const { ms, rows } = await boundedTail(days, tailDates);
  let bad = 0, worst = 0;
  for (const r of rows) {
    const c = byDate.get(String(r.date));
    if (!c) { bad++; continue; }
    const dE = Math.abs(Number(c.eligible) - Number(r.eligible));
    if (dE > 0 || Math.abs(Number(c.breadth) - Number(r.breadth)) > 1e-12
      || Math.abs(Number(c.strength) - Number(r.strength)) > 1e-12) bad++;
    if (dE > worst) worst = dE;
  }
  const missing = tailDates.length - rows.length;
  console.log(`  ${String(days).padStart(5)}d ${String(ms).padStart(8)}ms ${String(rows.length).padStart(6)}`
    + `   ${String(bad + missing).padStart(10)}   ${String(worst).padStart(14)}`
    + (bad + missing === 0 ? '   ← exact' : ''));
}
console.log('\n  "mismatched" counts a differing value OR a session the bound failed to produce.');
