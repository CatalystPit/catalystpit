// A SYMBOL WAS REPLACED. WHAT MAY WE SAFELY DO ABOUT IT? READ ONLY — no writes, no ingestion.
//
// ⚠️ THE ONE THING THIS MUST NEVER PROPOSE IS MOVING PRICES BETWEEN SECURITIES. A shared CIK says the
// same ISSUER files for both symbols. It does not say the two symbols are the same SECURITY, and the
// counter-examples are not exotic:
//
//   LUCY / LUCYW      common and warrant, one CIK, two completely different price series
//   DGICA / DGICB     two share classes that trade at different prices on the same day
//   a reverse split   the successor's prices are on a re-based scale; the predecessor's are not
//   a merger exchange 0.4 shares of the acquirer per share — the series are not even commensurable
//
// Copying FULC's bars onto SLTE would publish a price history that no security ever traded at. So the
// recovery proposed here NEVER transfers a row. It asks the licensed vendor for the SUCCESSOR's OWN
// series, under the successor's own symbol, and ingests that — which is the same thing eod-append
// already does for every other ticker. The predecessor keeps its own history, ends where it ended, and
// publishes nothing current.
//
// What this script decides, per candidate, is only whether that is SAFE to do:
//
//   1. does the vendor know the successor symbol at all, and is it active?        getSecurity
//   2. does the vendor actually return bars for it, covering the gap?             getDailyBars
//   3. is the predecessor's exit corroborated by a corporate action?              our own filings
//   4. is the successor already being ingested (so there is nothing to recover)?  our own candles
//
// A candidate that fails 1 or 2 is not recoverable and must stay out of the rankings, which it already
// is. A candidate that passes is a queue entry, nothing more.
//
// Usage: node --env-file=.env.local scripts/investigate-successors.mjs [TICKER…]
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { buildStaleCandlesQuery, staleRowToSignals } from '../src/lib/market/stale-candles.mjs';
import { classifyStaleness } from '../src/lib/market/volume-staleness.mjs';
import { getSecurity, getDailyBars, tiingoConfigured } from '../src/lib/market/tiingo.mjs';

if (!tiingoConfigured()) { console.log('TIINGO_API_KEY not configured — vendor evidence unavailable'); process.exit(1); }
const s = neon(process.env.DATABASE_URL);
const ONLY = process.argv.slice(2).filter((a) => /^[A-Z.\-]{1,8}$/i.test(a)).map((a) => a.toUpperCase());

const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
const allT = (await s.query('select distinct ticker from ticker_daily_candles')).map((r) => r.ticker);
const priced = new Set((await s.query(`
  select ticker from ticker_daily_candles where source = any(${SRC}) and date = '${latest}'::date`))
  .map((r) => r.ticker));
const rows = await s.query(buildStaleCandlesQuery({ sessionDate: latest, candidates: allT.filter((t) => !priced.has(t)) }));

const changed = rows
  .map((r) => ({ ...r, staleness: classifyStaleness({ hasCurrentBar: false, baselineComplete: true, ...staleRowToSignals(r) }) }))
  .filter((r) => r.staleness === 'symbol_changed')
  .filter((r) => !ONLY.length || ONLY.includes(r.ticker));

console.log(`\n  latest completed session ${latest} · ${changed.length} replaced symbols to assess\n`);
console.log(`  ${'old'.padEnd(7)} ${'new'.padEnd(7)} ${'vendor knows new'.padEnd(34)} ${'bars in gap'.padEnd(14)} verdict`);

const dayAfter = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const queue = [];
const blocked = [];

for (const r of changed.sort((a, b) => Number(b.avg30 || 0) - Number(a.avg30 || 0))) {
  for (const succ of String(r.successors || '').split(' ').filter(Boolean)) {
    // 4. Already ingested? Then there is nothing to recover and nothing to propose.
    const [have] = await s.query(`
      select count(*)::int n, max(date)::text last from ticker_daily_candles
       where ticker = '${succ.replace(/'/g, "''")}' and source = any(${SRC})`);
    if (Number(have.n) > 0 && have.last >= latest) {
      console.log(`  ${r.ticker.padEnd(7)} ${succ.padEnd(7)} ${'—'.padEnd(34)} ${'—'.padEnd(14)} already current (${have.n} bars)`);
      continue;
    }

    // 1. Does the vendor know the successor, and where does its coverage end?
    const sec = await getSecurity(succ);
    const m = sec?.ok ? sec.security : null;
    const meta = m
      ? `${String(m.name || '—').slice(0, 20)} ${m.exchange || '—'} ends ${String(m.lastTradeDate || '—').slice(0, 10)}`
      : `unknown to vendor (${sec?.reason || 'no reason'})`;

    // 2. Does it actually return bars covering the predecessor's gap?
    const from = dayAfter(r.last_bar);
    const bars = m ? await getDailyBars(succ, { from, to: latest }) : null;
    const got = bars?.ok ? bars.bars.length : null;
    const barTxt = got == null ? 'no request' : got === 0 ? 'NONE' : `${got} bars`;

    // 3. Is the predecessor's exit corroborated by a corporate action of its own?
    const corroborated = r.delist_signal === true || r.listing_deficiency === true
      || !!r.item201_at || !!r.item501_at || !!r.form25_at;

    // ⚠️ DO THE TWO NAMES AGREE? A shared CIK is OUR resolution of a filing to a ticker, and that
    // resolution has been wrong before — a filing agent's habit is per issuer, so one bad mapping
    // affects every filing from that company. When the predecessor's company name and the successor's
    // vendor name have nothing in common, the PAIRING is in doubt even though the recovery itself is
    // still safe (it only ever fetches the successor's own series). Reported, not resolved.
    const norm = (x) => String(x || '').toUpperCase().replace(/[^A-Z]/g, '');
    const a = norm(r.company), b = norm(m?.name);
    const stem = (x) => x.slice(0, 5);
    const nameAgrees = !a || !b || stem(a) === stem(b) || a.includes(stem(b)) || b.includes(stem(a));

    let verdict;
    if (!m) verdict = 'BLOCKED — vendor does not know this symbol';
    else if (!got) verdict = 'BLOCKED — vendor returns no bars for it either';
    else if (!corroborated) verdict = 'HOLD — no corporate action corroborates the predecessor exit';
    else if (!nameAgrees) verdict = `REVIEW — names disagree (${String(r.company || '?').slice(0, 18)} vs ${String(m.name).slice(0, 18)})`;
    else verdict = `RECOVERABLE — ingest ${succ}'s OWN series from ${from}`;

    console.log(`  ${r.ticker.padEnd(7)} ${succ.padEnd(7)} ${meta.padEnd(34)} ${barTxt.padEnd(14)} ${verdict}`);
    (verdict.startsWith('RECOVERABLE') ? queue : blocked).push({ old: r.ticker, succ, from, got, meta, verdict });
  }
}

console.log(`\n  ── WHAT A RECOVERY WOULD DO, AND WHAT IT WOULD NOT ──`);
console.log(`  recoverable: ${queue.length}   blocked or held: ${blocked.length}`);
if (queue.length) {
  console.log('\n  Each of these is an eod-append queue entry for the SUCCESSOR SYMBOL, fetching that');
  console.log('  symbol\'s own vendor series. No row is copied from the predecessor, no price is scaled,');
  console.log('  and the predecessor keeps its own history and publishes nothing current:');
  for (const q of queue) console.log(`    ${q.succ.padEnd(7)} from ${q.from}  (${q.got} bars available; replaces nothing from ${q.old})`);
}
if (blocked.length) {
  console.log('\n  Blocked or held — these stay out of the rankings, which is already the case:');
  for (const q of blocked) console.log(`    ${q.old.padEnd(7)} -> ${q.succ.padEnd(7)} ${q.verdict}`);
}
console.log('\n  ⚠️ NOTHING HERE WRITES. The queue above is a proposal; appendQueue() is driven by tickers');
console.log('  that ALREADY have a bar, so a brand-new symbol never enters it — that is the gap, and');
console.log('  closing it is a change to eod-append, not to this script.\n');
