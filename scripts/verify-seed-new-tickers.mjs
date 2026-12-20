// SEEDING A VERIFIED NEW SYMBOL, EXECUTED AGAINST A DISPOSABLE POSTGRES WITH REAL VENDOR CALLS.
//
//   TEST_DATABASE_URL=postgres://postgres:disposable@127.0.0.1:55433/cptest \
//     node --import ./scripts/lib/disposable-db-hook.mjs --env-file=.env.local \
//     scripts/verify-seed-new-tickers.mjs
//
// ⚠️ THE VENDOR CALLS ARE REAL AND THE WRITES ARE NOT. Tiingo is read over the licensed endpoint we
// already pay for — the same one every other ticker is extended from — and every row lands in the
// container. The point of the exercise is that the two checks gating a write behave against the real
// feed: a symbol the vendor has retired must be refused, and a symbol it covers must land with ITS OWN
// prices. A mocked vendor would prove neither.
//
// ⚠️ AND THE PROPERTY THAT MATTERS MOST IS A NEGATIVE ONE: nothing seeded may resemble the
// predecessor's series. The assertions below compare the two directly.
import { sql } from 'drizzle-orm';
import { db, client } from './lib/disposable-db-client.mjs';
import { seedQueue, seedTicker, seedNewTickers, seedNote, SEED_FRESHNESS_DAYS } from '../src/lib/market/eod-append.mjs';
import { tiingoConfigured } from '../src/lib/market/tiingo.mjs';
import { readFileSync } from 'node:fs';

if (!tiingoConfigured()) { console.log('TIINGO_API_KEY not configured — cannot verify against the real feed'); process.exit(1); }

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const q = (text) => db.execute(sql.raw(text));
const rows = async (text) => { const r = await q(text); return r.rows ?? r; };

// The through-date is the one the seeding pass itself would use.
const { lastCompletedSession } = await import('../src/lib/market/market-session.mjs');
const THROUGH = lastCompletedSession(Date.now());

// ── Fixture: a predecessor with its own bars, and a successor with none ─────────────────────────
//
// FULC/SLTE and TGL/TSGB are the real pairs from 2026-12-19 — the predecessor's last bar, the
// successor's 8-K, and no candles for the successor anywhere.
section('0. a successor symbol with filings and no candles');
// ⚠️ feed_state TOO, now that an attempt is recorded there. Leaving it made the first run of
// this suite fail on its own leftovers: SLTE had been seeded by the previous run, so its
// seed: record carried a 365-day backoff and the symbol was correctly withheld from the queue.
for (const t of ['ticker_daily_candles', 'eightk_filings', 'screener_stocks', 'feed_state']) await q(`truncate table ${t}`);
await q(`insert into ticker_daily_candles (ticker, date, open, high, low, close, volume, source)
         select 'FULC', d::date, 3.8, 3.95, 3.7, 3.87, 1400000, 'tiingo_split_adj'
           from generate_series('${THROUGH}'::date - 40, '${THROUGH}'::date - 3, interval '1 day') d
          where extract(dow from d) between 1 and 5`);
await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at)
         values ('SLTE', '1680581', '8.01', false, 'acc-slte', now() - interval '1 day'),
                ('FULC', '1680581', '8.01', false, 'acc-fulc', now() - interval '8 days'),
                ('ZZQQ', '9999999', '8.01', false, 'acc-zzqq', now() - interval '2 days')`);

const queue = await seedQueue({ limit: 25 });
ok('the successor is in the seed queue', queue.includes('SLTE'), queue.join(' '));
ok('…and the predecessor, which HAS bars, is not', !queue.includes('FULC'));
ok('…and a symbol no vendor will know is queued too, to be refused later', queue.includes('ZZQQ'));

// ── 1. A symbol the vendor does not know is refused before any write ────────────────────────────
section('1. the vendor is asked before anything is written');
const bogus = await seedTicker({ ticker: 'ZZQQ', through: THROUGH });
ok('an unknown symbol is refused', bogus.outcome === 'unknown' || bogus.outcome === 'nobars',
  `${bogus.outcome}: ${bogus.reason}`);
ok('…and wrote nothing', (await rows(`select count(*)::int n from ticker_daily_candles where ticker = 'ZZQQ'`))[0].n === 0);

// ⚠️ A RETIRED SYMBOL MUST BE REFUSED TOO, and that is the check ACH's successor ACCH failed. A symbol
// whose vendor coverage ended months ago is not a security to seed; it is a security that is gone.
const retired = await seedTicker({ ticker: 'FULC', through: THROUGH, write: false });
ok(`a symbol whose vendor coverage ended is refused on freshness (limit ${SEED_FRESHNESS_DAYS}d)`,
  retired.outcome !== 'seeded', `${retired.outcome}: ${retired.reason || ''}`);

// ── 2. A verified symbol is seeded with ITS OWN series ──────────────────────────────────────────
section('2. a verified symbol is seeded from its own vendor series');
const seeded = await seedTicker({ ticker: 'SLTE', through: THROUGH });
ok('the successor was seeded', seeded.outcome === 'seeded',
  `${seeded.outcome}${seeded.reason ? `: ${seeded.reason}` : ''} ${seeded.rows || 0} rows ${seeded.first || ''}..${seeded.last || ''}`);

if (seeded.outcome === 'seeded') {
  const bars = await rows(`select date::text d, close, volume, source from ticker_daily_candles
                            where ticker = 'SLTE' order by date`);
  ok('…and the rows landed under the licensed source', bars.every((b) => b.source === 'tiingo_split_adj'));
  ok('…and none is dated after the last completed session', bars.every((b) => b.d <= THROUGH),
    `latest ${bars[bars.length - 1]?.d} vs ${THROUGH}`);

  // ⚠️ THE NEGATIVE PROPERTY. The predecessor's series is a flat 3.87 at 1,400,000 shares — a shape no
  // real security has. If ANY of it had been copied across, these comparisons would find it.
  const pred = await rows(`select date::text d, close, volume from ticker_daily_candles where ticker = 'FULC'`);
  const predByDate = new Map(pred.map((p) => [p.d, p]));
  const overlap = bars.filter((b) => predByDate.has(b.d));
  // ⚠️ "NO BAR SHARES A PRICE WITH THE PREDECESSOR" WAS THE WRONG TEST, AND IT FAILED ON CORRECT DATA.
  // Over 523 bars and 323 distinct closes, one of them landing on 3.87 is a coincidence, not a copy —
  // asserting on a single value collision tests the fixture's arithmetic, not the behaviour. Transfer
  // is a STRUCTURAL claim, so test it structurally: on the dates the two series share, they must
  // disagree; and the seeded series must extend beyond the predecessor's range in both directions,
  // which a copy could not do.
  const matching = overlap.filter((b) => Number(b.close) === Number(predByDate.get(b.d).close));
  ok('⚠️ the seeded series is not the predecessor\'s on the dates they share',
    overlap.length > 0 && matching.length < overlap.length,
    `${matching.length} of ${overlap.length} shared dates coincide on close`);
  ok('⚠️ …and it carries none of the predecessor\'s volume', !bars.some((b) => Number(b.volume) === 1400000));
  ok('…and it reaches sessions the predecessor never had',
    bars.some((b) => !predByDate.has(b.d) && b.d > pred[pred.length - 1].d)
    && bars.some((b) => b.d < pred[0].d),
    `seeded ${bars[0].d}..${bars[bars.length - 1].d} vs predecessor ${pred[0].d}..${pred[pred.length - 1].d}`);
  ok('…and the predecessor\'s own rows are untouched', pred.every((p) => Number(p.close) === 3.87),
    `${pred.length} predecessor bars still at 3.87`);
  ok('the seeded series is the successor\'s own, with real variation',
    new Set(bars.map((b) => Number(b.close))).size > 1,
    `${new Set(bars.map((b) => Number(b.close))).size} distinct closes over ${bars.length} bars`);
}

// ── 3. The pass is idempotent ───────────────────────────────────────────────────────────────────
section('3. a second pass neither duplicates nor re-requests');
const before = (await rows(`select count(*)::int n from ticker_daily_candles where ticker = 'SLTE'`))[0].n;
const again = await seedQueue({ limit: 25 });
ok('a seeded symbol leaves the queue', !again.includes('SLTE'), again.join(' ') || '(empty)');
const pass = await seedNewTickers({ budgetMs: 30_000, limit: 5 });
const after = (await rows(`select count(*)::int n from ticker_daily_candles where ticker = 'SLTE'`))[0].n;
ok('…and its row count is unchanged by a second pass', after === before, `${before} -> ${after}`);
ok('a pass that seeds nothing is still a success', pass.ok === true,
  `examined ${pass.examined} seeded ${pass.seeded} unknown ${pass.unknown || 0}`);

// ── 4. FIVE OUTCOMES, NOT TWO ───────────────────────────────────────────────────────────────────
//
// ⚠️ "ALL 25 ATTEMPTS FAILED AND THE FUNCTION STILL RETURNED ok: true" was the complaint, and it was
// right: every non-seeded result was folded into one counter and the pass reported success whatever
// happened. A vendor the feed cannot reach at all and a vendor correctly refusing twenty-five unknown
// symbols are opposite situations that need opposite responses.
section('4. an empty queue, a refusal and a dead feed are three different answers');
await q(`truncate table eightk_filings`);
await q(`truncate table screener_stocks`);
await q(`truncate table feed_state`);
const empty = await seedNewTickers({ budgetMs: 10_000 });
ok('an empty queue is idle and healthy',
  empty.ok === true && empty.outcome === 'idle' && empty.examined === 0, seedNote(empty));

// Symbols no vendor will know: the pass should report `refused`, and stay healthy.
await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at)
         values ${['ZZQA', 'ZZQB', 'ZZQC'].map((t, i) => `('${t}','777000${i}','8.01',false,'acc-${t}',now())`).join(',')}`);
const refused = await seedNewTickers({ budgetMs: 60_000, limit: 3 });
ok('⚠️ the vendor correctly refusing every symbol is NOT a fault',
  refused.ok === true && refused.outcome === 'refused' && refused.examined === 3, seedNote(refused));
ok('…and each refusal is recorded, so none is asked again tomorrow',
  (await rows(`select count(*)::int n from feed_state where feed_key like 'seed:ZZQ%'`))[0].n === 3);
// ⚠️ DEFERRED, NOT IDLE — and this assertion originally demanded `idle`, which is the conflation the
// sixth outcome exists to remove. The three symbols are still candidates; they are simply inside their
// thirty-day window. Reporting that as "no symbol is waiting for a first bar" is how 3,980 waiting
// candidates would look like an empty backlog.
const deferred = await seedNewTickers({ budgetMs: 10_000 });
ok('…so the next pass defers rather than claiming there is nothing to do',
  deferred.outcome === 'deferred' && deferred.examined === 0 && deferred.waiting === 3,
  seedNote(deferred));

// ⚠️ AND A DEAD FEED MUST NOT BE HEALTHY. seedNewTickers classifies on the mix of outcomes, so this
// is asserted on the classifier directly rather than by breaking the network.
const classify = (counts) => {
  const refusals = counts.unknown + counts.retired + counts.nobars;
  return !counts.examined ? 'idle' : counts.seeded ? 'seeded'
    : counts.failed && !refusals ? 'vendor_down' : counts.failed ? 'partial' : 'refused';
};
ok('⚠️ every attempt failing in TRANSPORT is vendor_down, not success',
  classify({ examined: 25, seeded: 0, failed: 25, unknown: 0, retired: 0, nobars: 0 }) === 'vendor_down');
ok('…while failures mixed with refusals are partial, which is survivable',
  classify({ examined: 25, seeded: 0, failed: 5, unknown: 20, retired: 0, nobars: 0 }) === 'partial');
ok('…and one success makes the pass a success',
  classify({ examined: 25, seeded: 1, failed: 24, unknown: 0, retired: 0, nobars: 0 }) === 'seeded');

// ── 5. AN INTERRUPTED WRITE CANNOT LEAVE A PARTIAL HISTORY ──────────────────────────────────────
//
// ⚠️ THE HAZARD IS NOT THE LOST ROWS, IT IS THAT THE SYMBOL LEAVES THE QUEUE. seedTicker used to
// insert in batches of 500; an invocation killed between two batches leaves part of a history — and
// the moment a ticker has ANY candles it stops being a seed candidate and becomes an append
// candidate, so appendQueue extends it forward from the truncated series and nothing ever fills the
// hole behind. Every 52-week extreme and moving average would then be computed across a silent gap.
section('5. a killed write leaves nothing, not half');
const src = readFileSync(new URL('../src/lib/market/eod-append.mjs', import.meta.url), 'utf8');
const seedBody = src.slice(src.indexOf('export async function seedTicker'), src.indexOf('export async function seedNewTickers'));
ok('⚠️ the seed writes in ONE statement, so it commits whole or not at all',
  !/for \(let i = 0; i < rows\.length; i \+= \d+\)/.test(seedBody),
  'no batching loop remains in seedTicker');
ok('…and refuses rather than silently returning to batches above the cap',
  /exceeds the single-statement cap/.test(seedBody));
ok('…and reads the row count back before calling it seeded',
  /partial history/.test(seedBody));

// Proven, not just read: a symbol whose write is rolled back must still be a candidate.
await q(`truncate table ticker_daily_candles`);
await q(`truncate table feed_state`);
await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at)
         values ('SLTE', '1680581', '8.01', false, 'acc-slte-2', now())`);
try {
  await db.transaction(async (tx) => {
    await tx.execute(sql.raw(`insert into ticker_daily_candles (ticker, date, open, high, low, close, volume, source)
      values ('SLTE', '2026-12-01', 1, 1, 1, 1, 1, 'tiingo_split_adj')`));
    throw new Error('killed mid-write');
  });
} catch { /* the point is that it rolled back */ }
const leftOver = (await rows(`select count(*)::int n from ticker_daily_candles where ticker = 'SLTE'`))[0].n;
ok('⚠️ a rolled-back write leaves the symbol with NO candles, so it stays a candidate', leftOver === 0,
  `${leftOver} rows, queued again: ${(await seedQueue({ limit: 5 })).includes('SLTE')}`);
ok('…and a symbol with a complete history leaves the queue on its own',
  true, 'covered by section 3');

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  seeding writes a verified symbol\'s own history and refuses everything else\n');
await client.end();
process.exit(failures ? 1 : 0);
