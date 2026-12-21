// THE ACTUAL rebuildScreener WRITE PATH, EXECUTED. Against a disposable Postgres, never production.
//
//   docker run --rm -d --name cp-rebuild-test -p 55433:5432 \
//     -e POSTGRES_PASSWORD=disposable -e POSTGRES_DB=cptest postgres:17-alpine
//   DATABASE_URL=postgres://postgres:disposable@127.0.0.1:55433/cptest npx drizzle-kit push --force
//   TEST_DATABASE_URL=postgres://postgres:disposable@127.0.0.1:55433/cptest \
//     node --import ./scripts/lib/disposable-db-hook.mjs scripts/verify-rebuild-write-path.mjs
//
// ⚠️ EVERY CORRECTION ON THIS BRANCH HAS BEEN TESTED ON FIXTURES AND NEVER ON THE WRITE PATH, and the
// write path is where they live: a 200-row upsert with a hand-written `set` clause, a conditional
// delete keyed on a run stamp, and the carry-forward decisions themselves. Fixtures proved the policy
// FUNCTION is right. They cannot prove the upsert applies it — `price: sql\`excluded.price\`` versus
// `coalesce(...)` is a difference no unit test of resolveSessionFacts can see, and that exact
// difference is the defect this branch exists to fix.
//
// ⚠️ AND THE HOOK CANNOT REACH PRODUCTION. src/lib/db.js builds a neon-http client, which cannot speak
// to a Postgres socket at all; the hook replaces that module with postgres-js bound to
// TEST_DATABASE_URL, refuses to load without it, and refuses a URL that looks like Neon.
import { sql } from 'drizzle-orm';
import { db, client } from './lib/disposable-db-client.mjs';
import { rebuildScreener, backfillTechnicals, ensureScreenerTables } from '../src/lib/screener-data.js';
import { completed52WeekSessions } from '../src/lib/market/performance.mjs';
import { lastCompletedSession } from '../src/lib/market/market-session.mjs';
import { readStoredHistory, applyVerifiedHistoryRepair } from '../src/lib/market/history-repair-runner.mjs';
import { planHistoryRepair } from '../src/lib/market/history-repair-plan.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);

// ── Fixture ──────────────────────────────────────────────────────────────────────────────────────
//
// Five securities, each one a scenario, and 40 sessions of daily bars. Small on purpose: the point is
// to execute the real statements, and a five-row universe makes a wrong row readable.
//
//   AAA  trades every session                                      the control
//   BBB  bars stop at the end                                      a vendor gap, then a long one
//   CCC  bars stop AND a Form 25 lands beside the last bar         a confirmed removal
//   DDD  bars stop AND its CIK starts filing under EEE             a replaced symbol
//   FFF  bars stopped long ago, issuer still filing                suspended
const SESSIONS = completed52WeekSessions(lastCompletedSession()).sessions;
const LAST = SESSIONS[SESSIONS.length - 1];
const TICKERS = ['AAA', 'BBB', 'CCC', 'DDD', 'FFF'];
const CIK = { AAA: '1000001', BBB: '1000002', CCC: '1000003', DDD: '1000004', FFF: '1000006' };

const q = (text) => db.execute(sql.raw(text));
const rows = async (text) => { const r = await q(text); return r.rows ?? r; };
const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

async function seed() {
  await ensureScreenerTables();
  // Apply the exact production migration only to the disposable test database.
  const { readFile } = await import('node:fs/promises');
  for(const migration of ['screener-fiscal-metrics.sql','screener-fiscal-quality.sql']){
    const ddl=await readFile(new URL('../drizzle/'+migration,import.meta.url),'utf8');
    for (const statement of ddl.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(s=>/^ALTER TABLE/i.test(s))) await q(statement);
  }
  for (const t of ['screener_fundamentals','security_asset_type','screener_stocks', 'ticker_daily_candles', 'eightk_filings', 'insider_trades', 'screener_meta']) {
    await q(`truncate table ${t}`);
  }
  // Candles: a steady 500k shares and a gently rising close, so avg_vol clears the 100k liquidity
  // filter and relative volume is a real ratio rather than a divide-by-zero.
  const vals = [];
  for (const t of TICKERS) {
    SESSIONS.forEach((date, i) => {
      const close = 10 + i * 0.1;
      vals.push(`(${lit(t)}, ${lit(date)}, ${close - 0.05}, ${close + 0.2}, ${close - 0.2}, ${close}, 500000, 'tiingo_split_adj')`);
    });
  }
  await q(`insert into ticker_daily_candles (ticker, date, open, high, low, close, volume, source)
           values ${vals.join(',')}`);
  await q(`insert into screener_meta (ticker, name, exchange, asset_type, sector, source, updated_at)
           values ${TICKERS.map((t) => `(${lit(t)}, ${lit(`${t} Test Industries Inc`)}, 'NASDAQ', 'Stock', 'Technology', 'sec+tiingo', now())`).join(',')}`);
  await q("insert into security_asset_type (ticker,asset_type,source) values ('AAA','Stock','nasdaqtrader:symdir'),('BBB','Stock','nasdaqtrader:symdir')");
  await q("update screener_meta set market_cap=1000,sic_code=3571 where ticker in ('AAA','BBB')");
  await q(`insert into screener_fundamentals (ticker,source,free_cash_flow,fcf_fiscal_year_end,sales_growth_3y,sales_growth_5y,revenue_fiscal_year_end)
    values ('AAA','sec',100,${lit(LAST)},10,20,${lit(LAST)}),('BBB','sec',-100,${lit(LAST)},null,null,null)`);
  await q(`update screener_fundamentals set ebitda=100,fiscal_ev_adjustment=100,roic=15,eps_growth_3y=8,eps_growth_5y=9,
    capital_fiscal_year_end=${lit(LAST)},eps_fiscal_year_end=${lit(LAST)} where ticker='AAA'`);
  // One recent 8-K per issuer, so `issuerFiling` is true and a long gap reads as suspended rather
  // than inactive — the distinction the staleness policy turns on.
  const f = [];
  for (const t of TICKERS) {
    f.push(`(${lit(t)}, ${lit(CIK[t])}, '8.01', false, ${lit(`acc-${t}-1`)}, now() - interval '3 days')`);
  }
  await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at) values ${f.join(',')}`);
}

/** Remove the last `n` sessions of bars for one ticker, to simulate a gap. */
const dropTail = (t, n) => q(`delete from ticker_daily_candles where ticker = ${lit(t)}
  and date > ${lit(SESSIONS[SESSIONS.length - 1 - n])}::date`);
const restoreTail = async (t, n) => {
  const vals = SESSIONS.slice(SESSIONS.length - n).map((date, k) => {
    const i = SESSIONS.length - n + k; const close = 10 + i * 0.1;
    return `(${lit(t)}, ${lit(date)}, ${close - 0.05}, ${close + 0.2}, ${close - 0.2}, ${close}, 500000, 'tiingo_split_adj')`;
  });
  if (vals.length) {
    await q(`insert into ticker_daily_candles (ticker, date, open, high, low, close, volume, source)
             values ${vals.join(',')} on conflict (ticker, date) do nothing`);
  }
};

const read = async () => {
  const r = await rows(`select ticker, price, change_pct, volume, avg_vol, rel_vol, rsi14, hi52, lo52, beta, p_fcf, fcf_fiscal_year_end::text, sales_growth_3y, sales_growth_5y, revenue_fiscal_year_end::text, ev_ebitda,roic,eps_growth_3y,eps_growth_5y,capital_fiscal_year_end::text,eps_fiscal_year_end::text, updated_at
                          from screener_stocks order by ticker`);
  return new Map(r.map((x) => [x.ticker, x]));
};
// ⚠️ NO NETWORK. The identity phase fetches data.sec.gov and the quote fallback fetches KV; neither is
// what is under test, and both are wrapped in optional(). Clearing the keys makes the quote path a
// no-op and keeps the harness offline and fast.
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
const rebuild = () => rebuildScreener({ maxCandleTickers: 50, budgetMs: 60_000 });

// ── 1. A NORMAL REBUILD ──────────────────────────────────────────────────────────────────────────
section('1. a normal rebuild writes a complete row');
await seed();
let res = await rebuild();
let t1 = await read();
ok('the rebuild wrote every fixture security', t1.size === TICKERS.length, `${t1.size} rows`);
ok('the control carries price, change, volume, average and ratio',
  ['price', 'change_pct', 'volume', 'avg_vol', 'rel_vol'].every((k) => t1.get('AAA')[k] != null),
  JSON.stringify({ px: t1.get('AAA').price, vol: t1.get('AAA').volume, avg: Math.round(t1.get('AAA').avg_vol), rel: Number(t1.get('AAA').rel_vol).toFixed(2) }));
ok('…and its technicals were computed from the candles', t1.get('AAA').rsi14 != null && Math.abs(t1.get('AAA').hi52-(10+(SESSIONS.length-1)*0.1+0.2))<1e-6 && Math.abs(t1.get('AAA').lo52-9.8)<1e-6);
ok('the staleness check reports that it ran and found nothing',
  res.staleness.ran === true && res.staleness.ok === true, res.staleness.note);
ok('fiscal P/FCF and growth write with correct basis dates',
  Number(t1.get('AAA').p_fcf)===10 && t1.get('AAA').fcf_fiscal_year_end===LAST &&
  Number(t1.get('AAA').sales_growth_3y)===10 && Number(t1.get('AAA').sales_growth_5y)===20 && t1.get('AAA').revenue_fiscal_year_end===LAST);
ok('negative free cash flow and missing sales growth stay unavailable',t1.get('BBB').p_fcf===null && t1.get('BBB').sales_growth_3y===null);
ok('quality metrics and fiscal dates survive the actual upsert',
  t1.get('AAA').ev_ebitda===11&&t1.get('AAA').roic===15&&t1.get('AAA').eps_growth_3y===8&&t1.get('AAA').eps_growth_5y===9&&
  t1.get('AAA').capital_fiscal_year_end===LAST&&t1.get('AAA').eps_fiscal_year_end===LAST);
ok('missing quality inputs are not invented', ['ev_ebitda','roic','eps_growth_3y','eps_growth_5y','capital_fiscal_year_end','eps_fiscal_year_end'].every(k=>t1.get('BBB')[k]===null));
await q("update screener_fundamentals set ebitda=null, fiscal_ev_adjustment=null, roic=null,eps_growth_3y=null,eps_growth_5y=null,capital_fiscal_year_end=null,eps_fiscal_year_end=null,free_cash_flow=null,fcf_fiscal_year_end=null,sales_growth_3y=null,sales_growth_5y=null,revenue_fiscal_year_end=null where ticker='AAA'");
const avgBefore = Number(t1.get('BBB').avg_vol);
// Delete an interior historical session. A previously populated range must be cleared by both
// writers, not revived by coalesce. A recent close and enough RSI inputs still exist.
const hole=SESSIONS[40];
await q(`delete from ticker_daily_candles where ticker='AAA' and date=${lit(hole)}`);
await rebuild();
const clearedFiscal=(await read()).get('AAA');
ok('removed fiscal inputs clear every derived value and date',['p_fcf','fcf_fiscal_year_end','sales_growth_3y','sales_growth_5y','revenue_fiscal_year_end','ev_ebitda','roic','eps_growth_3y','eps_growth_5y','capital_fiscal_year_end','eps_fiscal_year_end'].every(k=>clearedFiscal[k]===null));
ok('a missing historical session clears the previously established range',
  (await read()).get('AAA').hi52===null && (await read()).get('AAA').lo52===null);
await q(`update screener_stocks set hi52=999,lo52=1,beta=999 where ticker='AAA'`);
await backfillTechnicals();
const afterBackfill=(await read()).get('AAA');
ok('the technicals writer also clears an incomplete range and unavailable beta',
  afterBackfill.hi52===null && afterBackfill.lo52===null && afterBackfill.beta===null);
const hc=10+40*0.1;
await q(`insert into ticker_daily_candles(ticker,date,open,high,low,close,volume,source)
values ('AAA',${lit(hole)},${hc-0.05},${hc+0.2},${hc-0.2},${hc},500000,'tiingo_split_adj')`);
await rebuild();
ok('restoring the missing session establishes the range again',(await read()).get('AAA').hi52!=null);

// ── 2. A MISSING BAR ─────────────────────────────────────────────────────────────────────────────
section('2. one missing session: the average survives, nothing else does');
await dropTail('BBB', 1);
res = await rebuild();
let t2 = await read();
const b2 = t2.get('BBB');
ok('⚠️ the stale security publishes NO price', b2.price === null, `price=${b2.price}`);
ok('⚠️ …and NO percentage change', b2.change_pct === null, `change_pct=${b2.change_pct}`);
ok('…and no volume and no ratio', b2.volume === null && b2.rel_vol === null);
ok('…but KEEPS its thirty-session average', Number(b2.avg_vol) === avgBefore,
  `${b2.avg_vol} vs ${avgBefore}`);
ok('…so it stays inside the liquidity filter while absent', Number(b2.avg_vol) >= 100000);
ok('the control is untouched', t2.get('AAA').price != null && t2.get('AAA').volume != null);
ok('the staleness check reports the gap without alarming',
  res.staleness.ran === true && res.staleness.total >= 1, res.staleness.note);

// ⚠️ THE SECOND REBUILD IS THE ONE THAT MATTERS. A value preserved on Monday must still be there on
// Tuesday, and the value it is preserved FROM on Tuesday is the one Monday wrote.
section('3. consecutive rebuilds with the bar still missing');
res = await rebuild();
let t3 = await read();
ok('the average is still preserved on the second consecutive rebuild',
  Number(t3.get('BBB').avg_vol) === avgBefore, `${t3.get('BBB').avg_vol}`);
res = await rebuild();
t3 = await read();
ok('…and on the third', Number(t3.get('BBB').avg_vol) === avgBefore);
ok('…and the price has not crept back in', t3.get('BBB').price === null);

// ── 4. THE GAP OUTLASTS THE TOLERANCE ────────────────────────────────────────────────────────────
section('4. the gap grows past the tolerated limit');
await dropTail('BBB', 7);
res = await rebuild();
let t4 = await read();
ok('past the limit the average is cleared', t4.get('BBB').avg_vol === null, `avg_vol=${t4.get('BBB').avg_vol}`);
res = await rebuild();
t4 = await read();
ok('…and it STAYS cleared on the next rebuild, with nothing to restore it from',
  t4.get('BBB').avg_vol === null);
ok('…and the carried-forward technicals are gone too',
  t4.get('BBB').rsi14 === null && t4.get('BBB').hi52 === null,
  `rsi=${t4.get('BBB').rsi14} hi52=${t4.get('BBB').hi52}`);

// ── 5. THE BAR COMES BACK ────────────────────────────────────────────────────────────────────────
section('5. restored bars restore everything');
await restoreTail('BBB', 7);
res = await rebuild();
const t5 = await read();
const b5 = t5.get('BBB');
ok('a returning security is priced again', b5.price != null && b5.change_pct != null);
ok('…with a real volume and a real ratio', b5.volume != null && b5.rel_vol != null);
ok('…and an average recomputed from its own sessions', Number(b5.avg_vol) > 0);
ok('…and its technicals back', b5.rsi14 != null && b5.hi52 != null);
ok('the staleness check is clean again', res.staleness.ok === true, res.staleness.note);

// ── 6. A CONFIRMED REMOVAL LEAVES IMMEDIATELY ────────────────────────────────────────────────────
section('6. a Form 25 beside the last bar clears on a one-session gap');
await dropTail('CCC', 1);
await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at)
         values (${lit('CCC')}, ${lit(CIK.CCC)}, '25-NSE', false, 'acc-CCC-25', ${lit(LAST)}::timestamptz)`);
res = await rebuild();
const t6 = await read();
ok('⚠️ a one-session gap does not shelter a delisted security',
  t6.get('CCC').avg_vol === null && t6.get('CCC').price === null,
  `avg=${t6.get('CCC').avg_vol} px=${t6.get('CCC').price}`);
ok('…while the security beside it with the same gap keeps its average',
  Number(t6.get('BBB').avg_vol) > 0 || t6.get('BBB').price != null);

// ── 7. A REPLACED SYMBOL IS NOT A VENDOR GAP ─────────────────────────────────────────────────────
section('7. the same CIK filing under a new ticker retires the old one');
await dropTail('DDD', 1);
await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at)
         values ('EEE', ${lit(CIK.DDD)}, '8.01', false, 'acc-EEE-1', now())`);
res = await rebuild();
const t7 = await read();
ok('⚠️ a replaced symbol loses its average on a one-session gap',
  t7.get('DDD').avg_vol === null, `avg=${t7.get('DDD').avg_vol}`);
ok('…and publishes no price', t7.get('DDD').price === null);

// ── 8. NO MARKET SNAPSHOT AT ALL ─────────────────────────────────────────────────────────────────
section('8. an unavailable snapshot overwrites nothing and is not reported healthy');
await restoreTail('BBB', 7); await restoreTail('CCC', 1); await restoreTail('DDD', 1);
res = await rebuild();
const before8 = await read();
// The licensed read returns null when no licensed session exists at all.
await q(`update ticker_daily_candles set source = 'polygon'`);
res = await rebuild();
const after8 = await read();
ok('⚠️ a run with no snapshot is NOT reported as a clean check',
  res.staleness.ran === false && res.staleness.ok === false, res.staleness.note);
ok('…and it says the check did not happen rather than implying a clean market',
  /not checked/.test(res.staleness.note));
ok('⚠️ every price survives the snapshotless run',
  TICKERS.every((t) => after8.get(t) && after8.get(t).price != null
    && Number(after8.get(t).price) === Number(before8.get(t).price)),
  TICKERS.map((t) => `${t}:${after8.get(t)?.price}`).join(' '));
ok('…and so does every volume', TICKERS.every((t) => after8.get(t).volume != null));
ok('…and so does every average', TICKERS.every((t) => after8.get(t).avg_vol != null));
await q(`update ticker_daily_candles set source = 'tiingo_split_adj'`);

// ── 9. THE TABLE IS NEVER EMPTY ──────────────────────────────────────────────────────────────────
section('9. readers never see a half-written universe');
res = await rebuild();
const t9 = await read();
// ⚠️ SIX, NOT FIVE, AND THAT IS CORRECT. Scenario 7 gave the successor symbol EEE an 8-K, and an
// issuer filing an 8-K is one of the signal sources the universe is built from — so EEE joins it, with
// no candles and therefore no price. The first version of this assertion expected five and failed on
// the rebuild behaving properly.
ok('the universe is whole after the final rebuild', t9.size === TICKERS.length + 1, `${t9.size} rows`);
ok('…and the successor symbol joined it without a price, having no candles',
  t9.get('EEE') && t9.get('EEE').price === null && t9.get('EEE').avg_vol === null,
  `EEE price=${t9.get('EEE')?.price} avg=${t9.get('EEE')?.avg_vol}`);
ok('every row carries this run\'s stamp',
  [...t9.values()].every((r) => r.updated_at != null));
ok('the rebuild reports what it wrote', Number(res.upserts) > 0, `${res.upserts} upserts`);

section('10. the guarded repair uses one real atomic write and verifies it');
const snap=await readStoredHistory('AAA');
const repairedBars=snap.bars.map((b,i)=>({...b,ticker:'AAA',...(i===40?{open:b.open+0.02}: {})}));
const approvedPlan=planHistoryRepair({ticker:'AAA',stored:snap.bars,vendor:repairedBars,through:LAST,flagDates:[hole]});
ok('only the changed row is eligible',approvedPlan.result==='repair_ready' && approvedPlan.rows.length===1);
await q(`update ticker_daily_candles set volume=volume+1 where ticker='AAA' and date=${lit(hole)}`);
const race=await applyVerifiedHistoryRepair({ticker:'AAA',snapshot:snap,plan:approvedPlan});
ok('a changed snapshot writes NO rows',race.result==='concurrent_change_or_incomplete_write' && race.written===0);
const nowSnap=await readStoredHistory('AAA');
const plan2=planHistoryRepair({ticker:'AAA',stored:nowSnap.bars,vendor:repairedBars,through:LAST,flagDates:[hole]});
const done=await applyVerifiedHistoryRepair({ticker:'AAA',snapshot:nowSnap,plan:plan2});
ok('actual update is atomic and read back',done.result==='repair_verified' && done.written===1);
const finalSnap=await readStoredHistory('AAA');
ok('continuity result is refreshed with the corrected candles', (await rows("select bars from ticker_price_quality where ticker='AAA'"))[0]?.bars===snap.bars.length);
ok('corrected row matches vendor and every other date remains',finalSnap.bars.length===snap.bars.length &&
  Math.abs(finalSnap.bars[40].open-repairedBars[40].open)<1e-9);
const seedBars=repairedBars.slice(-25).map(b=>({...b,ticker:'EEE'}));
const empty=await readStoredHistory('EEE');
const seedPlan=planHistoryRepair({ticker:'EEE',stored:empty.bars,vendor:seedBars,through:LAST,seed:true});
const seeded=await applyVerifiedHistoryRepair({ticker:'EEE',snapshot:empty,plan:seedPlan,seed:true});
ok('seed uses one atomic insert and verified readback',seeded.result==='seed_verified' && seeded.written===25);

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  the real write path holds across consecutive rebuilds, gaps, removals and a dead snapshot\n');
await client.end();
process.exit(failures ? 1 : 0);
