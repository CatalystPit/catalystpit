// WHY DOES THIS SECURITY HAVE NO CURRENT BAR? Direct vendor evidence. READ ONLY — no writes.
//
// ⚠️ "IT IS STILL FILING WITH THE SEC" IS NOT A DIAGNOSIS. A company can file an 8-K the same week
// the exchange suspends its stock, and a company can be acquired and keep filing for a month. Recent
// filing activity says the ISSUER is alive; it says nothing about whether the SECURITY traded or
// whether the vendor has the bar. So this asks the vendor directly:
//
//   getSecurity        — the vendor's own symbol record: name, exchange, start and END date
//   getDailyBars       — does the licensed feed actually have bars in the gap we are missing?
//   getCorporateActions — a split or a distribution in the window, which re-bases the whole series
//
// and compares all three against our stored history and our own filing tables.
//
// Usage: node --env-file=.env.local scripts/diagnose-missing-bars.mjs FULC TGL OMH
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { getSecurity, getDailyBars, getCorporateActions, tiingoConfigured } from '../src/lib/market/tiingo.mjs';

const TICKERS = process.argv.slice(2).filter((a) => /^[A-Z.\-]{1,8}$/i.test(a)).map((a) => a.toUpperCase());
if (!TICKERS.length) { console.log('usage: diagnose-missing-bars.mjs TICKER [TICKER…]'); process.exit(1); }
if (!tiingoConfigured()) { console.log('TIINGO_API_KEY not configured — vendor evidence unavailable'); process.exit(1); }

const s = neon(process.env.DATABASE_URL);
const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
const dayAfter = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

for (const ticker of TICKERS) {
  console.log(`\n══ ${ticker} ════════════════════════════════════════════════════════`);

  const [stored] = await s.query(`
    select max(date)::text as last_bar, count(*)::int as bars,
           max(close) filter (where date = (select max(date) from ticker_daily_candles
                                             where ticker = '${ticker}' and source = any(${SRC}))) as last_close
      from ticker_daily_candles where ticker = '${ticker}' and source = any(${SRC})`);
  console.log(`  stored     : ${stored.bars} licensed bars, last ${stored.last_bar || '—'}`
    + (stored.last_close != null ? ` at ${Number(stored.last_close).toFixed(2)}` : ''));
  console.log(`  latest completed session: ${latest}`);

  // ⚠️ ALL SOURCES, NOT JUST THE LICENSED ONE. A ticker present under `polygon` and absent under
  // `tiingo_split_adj` is a licensing boundary, not an outage, and the two look identical from a
  // query that filters on source.
  const bySource = await s.query(`
    select source, count(*)::int n, max(date)::text last from ticker_daily_candles
     where ticker = '${ticker}' group by source order by n desc`);
  for (const r of bySource) console.log(`  by source  : ${String(r.source).padEnd(18)} ${String(r.n).padStart(6)} bars, last ${r.last}`);

  // ── Vendor symbol record ───────────────────────────────────────────────────────────────────────
  const sec = await getSecurity(ticker);
  if (!sec?.ok) {
    console.log(`  VENDOR META: unavailable (${sec?.reason || 'no reason'})`);
  } else {
    const m = sec.security;
    console.log(`  VENDOR META: ${m.name || '—'} · ${m.exchange || '—'}`
      + ` · first trade ${String(m.firstTradeDate || '—').slice(0, 10)}`
      + ` · LAST TRADE ${String(m.lastTradeDate || '—').slice(0, 10)}`);
    // ⚠️ THE VENDOR'S endDate IS THE ANSWER WHEN IT IS BEHIND THE MARKET. A feed that stops at a date
    // is a feed that stopped; our ingest cannot write a bar the vendor does not have.
    const end = String(m.lastTradeDate || '').slice(0, 10);
    if (end && end < latest) console.log(`  ⇒ the vendor's own coverage ENDS ${end}, ${latest} is unavailable from it`);
  }

  // ── Does the feed have the bars we are missing? ────────────────────────────────────────────────
  const from = stored.last_bar ? dayAfter(stored.last_bar) : latest;
  const bars = await getDailyBars(ticker, { from, to: latest });
  if (!bars?.ok) {
    console.log(`  VENDOR BARS: request failed (${bars?.reason || 'no reason'}) for ${from}..${latest}`);
  } else if (!bars.bars.length) {
    console.log(`  VENDOR BARS: NONE for ${from}..${latest} — the feed has nothing to ingest`);
  } else {
    console.log(`  VENDOR BARS: ${bars.bars.length} bars for ${from}..${latest}`
      + ` — ${bars.bars.map((b) => `${String(b.time).slice(0, 10)}@${b.close}`).slice(0, 6).join(' ')}`);
    console.log('  ⇒ THE VENDOR HAS THEM AND WE DO NOT: this is an ingestion failure, not coverage');
  }

  // ── A split re-bases the series, and extendTicker refuses to append across one ─────────────────
  const ca = await getCorporateActions(ticker, { from: stored.last_bar || latest, to: latest });
  if (ca?.ok && (ca.splits.length || ca.dividends.length)) {
    const parts = [
      ...ca.splits.map((a) => `${a.exDate} SPLIT x${a.factor}`),
      ...ca.dividends.map((a) => `${a.exDate} div ${a.amount}`),
    ];
    console.log(`  CORP ACTIONS: ${parts.join(' | ')}`);
    if (ca.splits.length) console.log('  ⇒ a split re-bases the whole series; extendTicker refuses to append across one unless the full refetch succeeds');
  } else if (ca?.ok) {
    console.log('  CORP ACTIONS: none in the gap window');
  } else {
    console.log(`  CORP ACTIONS: unavailable (${ca?.reason || 'no reason'})`);
  }

  // ── Our own record of the issuer, and of the symbol ────────────────────────────────────────────
  const filings = await s.query(`
    select items, filed_at::date::text filed, cik from eightk_filings
     where ticker = '${ticker}' order by filed_at desc limit 6`);
  console.log(`  OUR 8-K    : ${filings.length ? filings.map((f) => `${f.filed} [${f.items}]`).join(' | ') : 'none'}`);
  const f4 = await s.query(`
    select max(filing_date)::text last, count(*)::int n from insider_trades where ticker = '${ticker}'`);
  console.log(`  OUR FORM 4 : ${f4[0].n} rows, last ${f4[0].last || '—'}`);
  // ⚠️ A SYMBOL CHANGE IS A DIFFERENT SECURITY WEARING THE SAME NAME. Two CIKs behind one ticker, or a
  // company name that no longer matches, is the signature.
  const ciks = await s.query(`select distinct cik, company from eightk_filings where ticker = '${ticker}'`);
  if (ciks.length > 1) console.log(`  ⚠️ SYMBOL REUSE: ${ciks.length} CIKs filed under this ticker — ${ciks.map((c) => `${c.cik} ${c.company}`).join(' | ')}`);
  const [names] = await s.query(`
    select ss.company as screener_name, sm.name as meta_name from screener_stocks ss
     left join screener_meta sm on sm.ticker = ss.ticker where ss.ticker = '${ticker}'`);
  if (names && names.screener_name !== names.meta_name) {
    console.log(`  ⚠️ NAME DRIFT: screener "${names.screener_name}" vs meta "${names.meta_name}"`);
  }
}
console.log();
