// DOES EVERY WAITING SYMBOL EVENTUALLY GET A TURN? Disposable Postgres, no vendor calls.
//
//   TEST_DATABASE_URL=postgres://postgres:disposable@127.0.0.1:55433/cptest \
//     node --import ./scripts/lib/disposable-db-hook.mjs scripts/verify-seed-queue-fairness.mjs
//
// ⚠️ THE BUG THIS REPRODUCES FIRST. seedQueue was `order by k.ticker limit 25` with nothing recording
// that a candidate had been tried, so every pass re-read the same twenty-five alphabetically first
// rows. Over three consecutive runs with twenty-five unsuccessful candidates ahead of them: 75
// attempts, 25 distinct symbols, SLTE and TSGB never attempted once — and the two symbols the whole
// feature exists for are precisely the ones that never got a turn, because a successor ticker is a
// random draw from the alphabet. The same twenty-five dead symbols were also re-requested from the
// vendor on every pass, for ever.
//
// ⚠️ NO VENDOR CALLS HERE, DELIBERATELY. The question is whether the QUEUE progresses, and that is a
// property of the ordering and the attempt record alone. seedTicker is stubbed with a fixed verdict
// per symbol so a run is deterministic and free; the real vendor behaviour is covered by
// verify-seed-new-tickers.mjs, which does call it.
import { sql } from 'drizzle-orm';
import { db, client } from './lib/disposable-db-client.mjs';
import {
  seedQueue, recordSeedAttempt, seedKey, seedNote, SEED_BACKOFF_DAYS, SEED_BATCH,
} from '../src/lib/market/eod-append.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);
const q = (text) => db.execute(sql.raw(text));
const rows = async (text) => { const r = await q(text); return r.rows ?? r; };

// ── Fixture: 30 dead symbols alphabetically ahead of two live ones ──────────────────────────────
//
// AAAA..ADDD sort before SLTE and TSGB, which is the shape ChatGPT simulated. Thirty, not
// twenty-five, so the dead set alone overflows one batch.
const DEAD = [];
for (const a of ['A', 'B', 'C']) for (const b of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) DEAD.push(`AA${a}${b}`);
const LIVE = ['SLTE', 'TSGB'];
const ALL = [...DEAD, ...LIVE];
ok('the fixture has more dead candidates than one batch holds', DEAD.length > SEED_BATCH,
  `${DEAD.length} dead vs batch ${SEED_BATCH}`);
ok('…and the live symbols sort after every one of them',
  LIVE.every((l) => DEAD.every((d) => d < l)), `${DEAD[DEAD.length - 1]} < ${LIVE[0]}`);

async function reset() {
  for (const t of ['ticker_daily_candles', 'eightk_filings', 'screener_stocks', 'feed_state']) {
    await q(`truncate table ${t}`);
  }
  // Every candidate is an issuer filing 8-Ks with no candles — the real shape of a successor symbol.
  const vals = ALL.map((t, i) => `('${t}', '${9000000 + i}', '8.01', false, 'acc-${t}', now() - interval '${i % 30} days')`);
  await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at) values ${vals.join(',')}`);
}

/** One pass, with seedTicker stubbed: every symbol refuses except the live ones. */
async function pass({ verdict = () => ({ outcome: 'unknown', reason: 'stub', rows: 0 }), limit = SEED_BATCH } = {}) {
  const todo = await seedQueue({ limit });
  for (const ticker of todo) await recordSeedAttempt(ticker, verdict(ticker));
  return todo;
}

// ── 1. THE OLD ORDERING, REPRODUCED ─────────────────────────────────────────────────────────────
section('1. the starvation this fixes, reproduced against the same fixture');
await reset();
const oldQueue = async (limit) => (await rows(`
  with known as (
    select distinct e.ticker from eightk_filings e where e.filed_at > now() - interval '120 days'
    union select distinct s.ticker from screener_stocks s),
  have as (select distinct ticker from ticker_daily_candles)
  select k.ticker from known k
   where k.ticker ~ '^[A-Z]{1,5}(\\.[A-Z])?$'
     and not exists (select 1 from have h where h.ticker = k.ticker)
   order by k.ticker limit ${limit}`)).map((r) => r.ticker);
const oldSeen = new Set();
for (let run = 0; run < 3; run++) for (const t of await oldQueue(SEED_BATCH)) oldSeen.add(t);
ok('⚠️ the old ordering attempts the same symbols on all three runs', oldSeen.size === SEED_BATCH,
  `75 attempts, ${oldSeen.size} distinct symbols`);
ok('⚠️ …and never reaches either live symbol', LIVE.every((l) => !oldSeen.has(l)),
  `SLTE attempted: ${oldSeen.has('SLTE')} · TSGB attempted: ${oldSeen.has('TSGB')}`);

// ── 2. THE FIXED ORDERING ───────────────────────────────────────────────────────────────────────
section('2. every candidate is reached, and the live symbols are not last');
await reset();
const seen = new Set();
const runs = [];
for (let run = 0; run < 3; run++) {
  const got = await pass();
  runs.push(got);
  got.forEach((t) => seen.add(t));
}
ok('three runs attempt three distinct batches',
  runs[0].every((t) => !runs[1].includes(t)) && runs[1].every((t) => !runs[2].includes(t)),
  `${runs.map((r) => r.length).join('+')} attempts, ${seen.size} distinct`);
ok('⚠️ …and every candidate in the fixture has now been attempted', seen.size === ALL.length,
  `${seen.size} of ${ALL.length}`);
ok('⚠️ …including both live symbols', LIVE.every((l) => seen.has(l)),
  `SLTE on run ${runs.findIndex((r) => r.includes('SLTE')) + 1}, TSGB on run ${runs.findIndex((r) => r.includes('TSGB')) + 1}`);

// ⚠️ AND IT MUST STILL BE TRUE WHEN THE CANDIDATE SET IS MUCH LARGER THAN THE BATCH. Three runs over
// 32 candidates could pass by luck; this is the same property over ten batches.
section('3. the same property over a candidate set ten batches deep');
await reset();
// ⚠️ LETTERS ONLY. The first version of this fixture generated Z000..Z249, and the queue's own symbol
// shape test is `^[A-Z]{1,5}(\.[A-Z])?$` — so every one of the 250 was correctly excluded and the
// assertion reported the queue failing to reach candidates that were never candidates.
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const many = [];
for (let i = 0; many.length < SEED_BATCH * 10; i++) {
  many.push(`Z${AZ[Math.floor(i / 26 / 26) % 26]}${AZ[Math.floor(i / 26) % 26]}${AZ[i % 26]}`);
}
await q(`insert into eightk_filings (ticker, cik, items, material, accession, filed_at) values ${
  many.map((t, i) => `('${t}', '${8000000 + i}', '8.01', false, 'acc2-${t}', now() - interval '1 day')`).join(',')}`);
const deepSeen = new Set();
let run = 0;
while (deepSeen.size < many.length + ALL.length && run < 20) {
  for (const t of await pass()) deepSeen.add(t);
  run += 1;
}
ok('every candidate is reached within the expected number of passes',
  deepSeen.size === many.length + ALL.length,
  `${deepSeen.size} of ${many.length + ALL.length} in ${run} passes`);
ok('…and no pass repeats a symbol an earlier pass already attempted',
  run <= Math.ceil((many.length + ALL.length) / SEED_BATCH) + 1,
  `${run} passes for ${Math.ceil((many.length + ALL.length) / SEED_BATCH)} batches`);

// ── 4. BACKOFF: A DEAD SYMBOL STOPS COSTING REQUESTS ────────────────────────────────────────────
section('4. a refused symbol is not asked about again tomorrow');
await reset();
// ⚠️ COMPARE AGAINST WHAT WAS ACTUALLY ATTEMPTED, not against the alphabetical first 25. The queue
// deliberately does NOT order alphabetically any more, so `DEAD.slice(0, 25)` is a set the pass never
// touched — the first version of this assertion was testing the old ordering's output against the new
// ordering's behaviour and failing on correct code.
const tried = await pass();                     // everything refused as 'unknown'
const nextDay = new Date(Date.now() + 86400000 * 2).toISOString();
const soon = await seedQueue({ limit: 100, now: nextDay });
ok(`an 'unknown' symbol waits ${SEED_BACKOFF_DAYS.unknown} days, so two days later none is re-queued`,
  tried.every((t) => !soon.includes(t)),
  `${tried.length} attempted · ${soon.length} eligible two days on (the never-attempted remainder)`);
const later = new Date(Date.now() + 86400000 * (SEED_BACKOFF_DAYS.unknown + 1)).toISOString();
const back = await seedQueue({ limit: 100, now: later });
ok('…and is eligible again once the window passes, never written off for ever',
  tried.every((t) => back.includes(t)),
  `${back.length} eligible after ${SEED_BACKOFF_DAYS.unknown + 1} days`);
// ⚠️ A TRANSPORT FAILURE IS NOT A REFUSAL AND MUST COME BACK TOMORROW.
await reset();
await pass({ verdict: () => ({ outcome: 'failed', reason: 'timeout', rows: 0 }) });
const tomorrow = new Date(Date.now() + 86400000 * 1.5).toISOString();
const retried = await seedQueue({ limit: 100, now: tomorrow });
ok(`a 'failed' symbol waits only ${SEED_BACKOFF_DAYS.failed} day and is retried`, retried.length > 0,
  `${retried.length} eligible the next day`);

// ── 5. PRIORITY WITHOUT STARVATION ──────────────────────────────────────────────────────────────
section('5. a fresh filer is served early, and nothing is starved for it');
await reset();
// ⚠️ 100 DAYS, NOT 200. The queue only considers issuers that filed within 120, so pushing the rest
// to 200 days removed them from the candidate set entirely and the batch had ONE member — a test
// that passed while proving nothing about ordering.
await q(`update eightk_filings set filed_at = now() - interval '100 days' where ticker <> 'SLTE'`);
await q(`update eightk_filings set filed_at = now() - interval '1 hour' where ticker = 'SLTE'`);
const first = await seedQueue({ limit: SEED_BATCH });
ok('⚠️ the symbol whose issuer filed an hour ago is in the first batch', first.includes('SLTE'),
  `position ${first.indexOf('SLTE') + 1} of ${first.length}`);
// ⚠️ AND PRIORITY APPLIES ONLY AMONG THE NEVER-ATTEMPTED. Once served it yields, which is the
// property that makes the priority safe: it cannot hold a slot across passes.
for (const t of first) await recordSeedAttempt(t, { outcome: 'unknown', rows: 0 });
const second = await seedQueue({ limit: SEED_BATCH });
ok('…and having been served, it does not hold the slot on the next pass', !second.includes('SLTE'),
  `next batch starts ${second[0]}`);

// ── 6. THE ATTEMPT RECORD IS WHAT MAKES ANY OF THIS WORK ────────────────────────────────────────
section('6. the record itself');
const rec = await rows(`select feed_key, last_status, consecutive_failures, note, quota_used
                          from feed_state where feed_key like 'seed:%' limit 3`);
ok('an attempt is recorded under its own namespaced key', rec.length > 0 && rec[0].feed_key.startsWith('seed:'),
  rec[0]?.feed_key);
ok('…with the outcome in the note and the next eligible time set',
  rec.every((r) => /unknown/.test(r.note || '') && Number(r.quota_used) > 0),
  rec[0] ? `note "${rec[0].note}" backoff ${rec[0].quota_used}d` : '');
ok('…and it never collides with a job heartbeat', seedKey('SLTE') === 'seed:SLTE');

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  the queue progresses: every candidate is reached and no dead symbol is re-asked daily\n');
await client.end();
process.exit(failures ? 1 : 0);
