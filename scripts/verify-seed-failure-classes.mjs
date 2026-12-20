// A VENDOR THAT DID NOT ANSWER IS NOT A SYMBOL THAT DOES NOT EXIST. No database, no vendor spend.
//
//   node --import ./scripts/lib/node-resolve-hook.mjs scripts/verify-seed-failure-classes.mjs
//
// ⚠️ THE DEFECT THIS COVERS, REPRODUCED WITH 25 REQUESTS PER FAILURE TYPE: not-found, timeout,
// network, http, entitlement and not-configured ALL produced one verdict. tiingo.mjs returns a
// STRUCTURED refusal rather than throwing, and seedTicker turned every `ok: false` into
// `outcome: 'unknown'` — a thirty-day exile. So a six-second timeout cost a symbol a month, and an
// environment with no API key wrote off every candidate in the queue while the pass reported the
// vendor correctly refusing unknown symbols.
//
// ⚠️ AND THE TESTS USE THE REAL RESPONSE SHAPES, NOT THROWN EXCEPTIONS. An exception was never the
// failure mode; a well-formed object with ok: false was. Testing throws would have missed all six.
// The reason strings below are read OUT OF tiingo.mjs, so a seventh cannot appear unclassified.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { SEED_PRIORITY_SQL } from '../src/lib/market/seed-policy.mjs';
// ⚠️ FROM seed-policy.mjs, NOT FROM eod-append.mjs. The policy was extracted precisely so this suite
// needs no database: importing the queue pulls in db.js, which throws at module load without a
// connection string, and a lookup table should not need one to be checked.
import {
  classifySeedFailure, classifySeedPass, SEED_BACKOFF_DAYS, SEED_REFUSALS, SEED_FAILURES, seedNote,
} from '../src/lib/market/seed-policy.mjs';

let failures = 0;
const ok = (label, pass, detail = '') => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!pass) failures++;
};
const section = (t) => console.log(`\n── ${t} ──`);

// ── 1. Every reason tiingo.mjs can return is classified, by name ────────────────────────────────
section('1. the six real refusal shapes');
const src = readFileSync(new URL('../src/lib/market/tiingo.mjs', import.meta.url), 'utf8');
// ⚠️ SCRAPED FROM THE CLIENT'S OWN FUNCTION BODY, and narrowly. A looser pattern over the whole file
// matched `true` out of `ok: true` on a line that also mentions `reason`, and reported a reason string
// the client never emits — the assertion was measuring its own regex.
const clientBody = src.slice(src.indexOf('async function tiingo('), src.indexOf('const num = (v) =>'));
const fromSource = [...new Set(
  clientBody.split(/\r?\n/)
    .filter((l) => /reason:/.test(l) && !/^\s*(\/\/|\*)/.test(l))
    .flatMap((l) => [...l.matchAll(/reason:[^,}]*/g)]
      .flatMap((m) => [...m[0].matchAll(/'([a-z][a-z-]{2,})'/g)].map((x) => x[1]))),
)];
ok('the reason strings are read out of the client, not retyped here',
  fromSource.length >= 5, fromSource.join(' '));

// The authoritative table, as the client produces it: reason, HTTP status, what it means.
const REAL = [
  ['not-found', 404, 'unknown', 'the vendor has no such symbol'],
  ['entitlement', 403, 'entitlement', 'the symbol may exist; our plan does not cover it'],
  ['http', 503, 'vendor_error', 'any other non-2xx — the vendor is unwell'],
  ['timeout', 0, 'vendor_error', 'AbortSignal.timeout fired'],
  ['network', 0, 'vendor_error', 'fetch rejected'],
  ['not-configured', 0, 'unconfigured', 'no API key in this environment'],
];
for (const [reason, status, want, why] of REAL) {
  ok(`${String(reason).padEnd(15)} → ${want.padEnd(13)} (${why})`,
    classifySeedFailure(reason, status) === want,
    classifySeedFailure(reason, status) !== want ? `got ${classifySeedFailure(reason, status)}` : '');
}
ok('⚠️ every reason the client can emit is classified explicitly',
  fromSource.every((r) => REAL.some(([x]) => x === r)),
  `unclassified: ${fromSource.filter((r) => !REAL.some(([x]) => x === r)).join(' ') || 'none'}`);

// ── 2. ONLY a 404 earns the long backoff ────────────────────────────────────────────────────────
section('2. a month is reserved for an answer about the symbol');
ok('a confirmed unknown waits 30 days', SEED_BACKOFF_DAYS.unknown === 30);
ok('⚠️ a timeout waits ONE day, not thirty', SEED_BACKOFF_DAYS.vendor_error === 1,
  `${SEED_BACKOFF_DAYS.vendor_error} day(s)`);
ok('⚠️ a missing API key waits one day, not thirty', SEED_BACKOFF_DAYS.unconfigured === 1);
ok('an entitlement refusal waits a week — a purchase decision, not an outage',
  SEED_BACKOFF_DAYS.entitlement === 7);
const longBackoffs = Object.entries(SEED_BACKOFF_DAYS).filter(([, d]) => d >= 30).map(([k]) => k);
ok('⚠️ nothing but a vendor answer ABOUT THE SYMBOL can earn 30 days or more',
  longBackoffs.every((k) => ['seeded', 'unknown', 'retired'].includes(k)), longBackoffs.join(' '));
// ⚠️ AND AN UNRECOGNISED REASON MUST FALL TO THE SHORT ONE. A seventh reason added to the client
// later must not inherit `unknown` by defaulting through an object lookup.
ok('an unrecognised reason falls back to vendor_error, never to unknown',
  classifySeedFailure('something-new', 0) === 'vendor_error'
  && classifySeedFailure(null, 0) === 'vendor_error'
  && classifySeedFailure(undefined, null) === 'vendor_error');
ok('…but a bare 404 or 403 status is still read correctly',
  classifySeedFailure('something-new', 404) === 'unknown'
  && classifySeedFailure('something-new', 403) === 'entitlement');

// ── 3. The refusal/failure split, which decides the pass verdict ────────────────────────────────
section('3. refusal and failure are different facts');
ok('refusals are the answers about a symbol', SEED_REFUSALS.join() === 'unknown,retired,nobars');
ok('failures are the cases where no answer arrived',
  SEED_FAILURES.join() === 'entitlement,vendor_error,unconfigured');
ok('⚠️ the two sets do not overlap',
  !SEED_REFUSALS.some((r) => SEED_FAILURES.includes(r)));
ok('…and together they cover every non-seeded outcome',
  Object.keys(SEED_BACKOFF_DAYS).filter((k) => k !== 'seeded')
    .every((k) => SEED_REFUSALS.includes(k) || SEED_FAILURES.includes(k)));

// The verdict rule itself, over the six real failure types at 25 requests each — the exact shape of
// the report. Each must now be vendor_down (or partial), never `refused`.
section('4. 25 requests per failure type, as reported');
// ⚠️ THE REAL CLASSIFIER, NOT A COPY OF THE RULE. The first draft restated the verdict logic here,
// which would have agreed with itself for ever while the shipped rule drifted away from it.
const classify = (c) => classifySeedPass(c).outcome;
for (const [reason, status, cls] of REAL) {
  const counts = { examined: 25, seeded: 0, [cls]: 25 };
  const verdict = classify(counts);
  const want = cls === 'unknown' ? 'refused' : 'vendor_down';
  ok(`${String(reason).padEnd(15)} ×25 → ${verdict}`, verdict === want,
    verdict === want ? (want === 'refused' ? 'a real answer about 25 symbols: healthy' : 'ok: false') : `expected ${want}`);
}
ok('⚠️ a mix of refusals and failures is partial, which is survivable',
  classify({ examined: 25, seeded: 0, unknown: 20, vendor_error: 5 }) === 'partial');
ok('…and one seeded symbol makes the pass a success',
  classify({ examined: 25, seeded: 1, vendor_error: 24 }) === 'seeded');

// ── 5. Deferred is not idle ─────────────────────────────────────────────────────────────────────
section('5. waiting is not the same as nothing to do');
ok('⚠️ an empty queue with candidates waiting reports deferred',
  classify({ examined: 0, waiting: 3980 }) === 'deferred');
ok('…and with no candidates at all, idle', classify({ examined: 0, waiting: 0 }) === 'idle');
ok('the note says how many are waiting rather than implying none exist',
  /3980 waiting/.test(seedNote({ outcome: 'deferred', waiting: 3980 })),
  seedNote({ outcome: 'deferred', waiting: 3980 }));
ok('…and an idle note says exactly that', /no symbol is waiting/.test(seedNote({ outcome: 'idle' })));

// ── 6. Request accounting ───────────────────────────────────────────────────────────────────────
section('6. the request count is what was actually spent');
const body = readFileSync(new URL('../src/lib/market/eod-append.mjs', import.meta.url), 'utf8');
const seedBody = body.slice(body.indexOf('export async function seedTicker'), body.indexOf('export async function seedNewTickers'));
ok('⚠️ the count is incremented at each call site, not inferred from the outcome',
  (seedBody.match(/requests \+= 1/g) || []).length >= 3,
  `${(seedBody.match(/requests \+= 1/g) || []).length} increments, including the share-class retry`);
ok('…and the pass adds what seedTicker reports rather than guessing',
  /out\.requests \+= Number\(r\.requests\)/.test(body)
  && !/out\.requests \+= 1 \+ \(/.test(body));
// ⚠️ COUNTED AS RETURNS, NOT AS OCCURRENCES OF THE WORD. The first version matched a substring and
// reported 4 against 9 real returns — a count of its own regex rather than of the code.
const returns = seedBody.split('return {').slice(1);
const noCount = returns.filter((r) => !/requests/.test(r.slice(0, r.indexOf('};') + 2)));
ok('every exit from seedTicker carries its request count', noCount.length === 0,
  `${returns.length} returns, ${noCount.length} without a count`);

// The actual SQL expression is tested against Postgres-compatible rows, not
// a duplicated JavaScript guess about its ordering.
const local = new PGlite();
try {
  const {rows: ranks}=await local.query(`select s.symbol, ${SEED_PRIORITY_SQL} as priority from
    (values ('KNOWN','Stock','NASDAQ'),('ETF','ETF','NYSE'),('CLASSIFIED','Stock',null),('UNKNOWN',null,null),('OTHER','warrant','NASDAQ')) as s(symbol,asset_type,exchange)
    order by priority desc, symbol`);
  ok('classified exchange-listed stocks and ETFs receive first priority',ranks.slice(0,2).every(x=>x.priority===2));
  ok('classified stock without exchange comes before unknown data',ranks[2].symbol==='CLASSIFIED'&&ranks[2].priority===1);
  ok('unclassified and warrants have no special priority',ranks.slice(3).every(x=>x.priority===0));
  ok('existing least-attempted ordering stays ahead of listing priority',body.includes('f.last_polled_at asc nulls first, c.priority desc')&&body.includes('max(k.priority) as priority'));
} finally { await local.close(); }

// ── 7. The outage reaches monitoring ────────────────────────────────────────────────────────────
section('7. a dead vendor is visible outside the log');
const route = readFileSync(new URL('../src/app/api/cron/eod-append/route.js', import.meta.url), 'utf8');
ok('⚠️ seeding records its own heartbeat, not only a console line',
  /recordJobRun\('eod-seed'/.test(route) && /await beatSeed\(seed\)/.test(route));
ok('…carrying the pass\'s own ok, so vendor_down goes red', /ok: seed\?\.ok !== false/.test(route));
// job-heartbeat.js imports db.js, so the registry check reads the source instead of importing it.
const heartbeats = readFileSync(new URL('../src/lib/job-heartbeat.js', import.meta.url), 'utf8');
ok('…and /api/health reads it, so the heartbeat is not one nobody looks at',
  /{ name: 'eod-seed',/.test(heartbeats),
  /{ name: 'eod-seed',/.test(heartbeats) ? 'registered in TRACKED_JOBS' : 'NOT REGISTERED');
ok('⚠️ the append keeps its own independent verdict',
  /recordJobRun\('eod-append'/.test(route) && /await beat\(res\.ok, res\.extended, note\)/.test(route));

console.log(failures
  ? `\n  ${failures} FAILURE(S)\n`
  : '\n  a vendor that did not answer is no longer mistaken for a symbol that does not exist\n');
process.exit(failures ? 1 : 0);
