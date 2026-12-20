// scripts/verify-form4-reconcile.mjs
//
//   node --env-file=.env.local scripts/verify-form4-reconcile.mjs
//
// The safeguard itself needs a test, because its failure mode is silence: a reconciler that quietly
// stops retrying, or that writes rows with now(), looks exactly like a reconciler with nothing to do.
//
// Makes NO SEC requests. The day-walk and the state machine are exercised against the real database
// using a sentinel day far in the future, which is then removed.

import { neon } from '@neondatabase/serverless';
import {
  ensureReconcileState, recordReconcileDay, daysToReconcile, makeUniverseLookup, MAX_ATTEMPTS,
} from '../src/lib/form4-reconcile.mjs';
import { insertTradeRows } from '../src/lib/form4-write.mjs';

const sql = neon(process.env.DATABASE_URL);
const query = (q, p) => sql.query(q, p);
const SENTINEL = '2099-01-04';   // a Monday, so the weekday filter cannot hide it

let fail = 0;
const ok = (cond, name, detail = '') => {
  if (!cond) fail++;
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n          ${detail}` : ''}`);
};

await ensureReconcileState(query);
await query(`delete from form4_reconcile_state where day = $1::date`, [SENTINEL]);

console.log('\n── the write refuses a row with no dissemination instant ──');
// ⚠️ THE ONE GUARD THAT MATTERS MOST. If this ever silently defaults to now(), recovered filings go
// invisible to Free and fire new-activity emails — the two defects the 2026-11-23 repair had to undo
// by hand. It must THROW, not warn.
let threw = null;
try {
  await insertTradeRows(query, [{ accession: 'TEST-NO-STAMP', ticker: 'AAPL', action: 'SELL', shares: 1 }],
    { source: 'verify-form4-reconcile' });
} catch (e) { threw = e.message; }
ok(!!threw, 'insertTradeRows throws when disseminatedAt is absent', threw ? threw.slice(0, 110) : 'it did NOT throw');
ok(/never let it default to now/.test(threw || ''), 'the error says why, not just that');
const [{ n: leaked }] = await query(`select count(*)::int n from insider_trades where accession = 'TEST-NO-STAMP'`, []);
ok(leaked === 0, 'and nothing was written', `${leaked} row(s) leaked`);

console.log('\n── the day walk ──');
const days = await daysToReconcile(query, { lookback: 10, now: Date.parse('2026-12-15T12:00:00Z') });
ok(days.every((d) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w !== 0 && w !== 6; }),
  'no weekend is ever queued', `got ${days.join(' ')}`);
ok(!days.includes('2026-12-15'), 'today is not reconciled — its index is not published yet');
ok(days.includes('2026-12-14') && days.includes('2026-12-07') && days.length >= 6,
  'the window covers the previous weekdays', `got ${days.join(' ')}`);

console.log('\n── the state machine ──');
const put = (o) => recordReconcileDay(query, {
  day: SENTINEL, edgar: 100, held: 90, recovered: 10, written: 20, unresolved: 0, remaining: 10, ...o,
});
ok(await put({ remaining: 0 }) === 'complete', 'no gap left -> complete');
await query(`delete from form4_reconcile_state where day = $1::date`, [SENTINEL]);
ok(await put({ remaining: 10, unresolved: 0 }) === 'pending', 'unexplained gap -> pending, so it retries');
ok(await put({ remaining: 10, unresolved: 10 }) === 'complete',
  'a gap FULLY explained by unresolvable symbols -> complete',
  'an explained absence is still an absence, but it is not a retry');
await query(`delete from form4_reconcile_state where day = $1::date`, [SENTINEL]);

let st = 'pending';
for (let i = 0; i < MAX_ATTEMPTS + 1 && st === 'pending'; i++) st = await put({ remaining: 5, unresolved: 0 });
ok(st === 'exhausted', `retries are BOUNDED — stops at ${MAX_ATTEMPTS} attempts`, `ended '${st}'`);
const [row] = await query(`select attempts, status, remaining, recovered, rows_written
  from form4_reconcile_state where day = $1::date`, [SENTINEL]);
ok(row.attempts >= MAX_ATTEMPTS, `attempts are counted (${row.attempts})`);
ok(row.recovered > 10, 'recovered accumulates across attempts rather than overwriting',
  `recovered=${row.recovered} rows_written=${row.rows_written}`);
await query(`delete from form4_reconcile_state where day = $1::date`, [SENTINEL]);

console.log('\n── universe membership is checked, not assumed ──');
const inUniverse = makeUniverseLookup(query);
ok((await inUniverse('AAPL')) === 'AAPL', 'a plain symbol we carry resolves to itself');
// ⚠️ THIS CAUGHT A REAL BUG. The lookup originally consulted security_identity, which is built from
// SEC's own ticker file and therefore holds MOG-A and not MOG.A — so it returned the dash spelling,
// a ticker with no page, no prices and no screener row.
const dashed = await inUniverse('MOG-A');
ok(dashed === 'MOG.A', 'SEC\'s dash spelling resolves to OUR dot spelling', `MOG-A -> ${dashed}`);
for (const t of ['BF-A', 'HEI-A', 'CRD-A']) {
  const got = await inUniverse(t);
  ok(got === t.replace('-', '.'), `${t} -> ${t.replace('-', '.')}`, `got ${got}`);
}
ok((await inUniverse('ZZQQXX')) === null, 'a symbol we do not carry resolves to null, never to itself');
ok((await inUniverse('')) === null, 'empty resolves to null');

console.log('\n── the state table is observable ──');
const cols = await query(`select column_name from information_schema.columns
  where table_name = 'form4_reconcile_state' order by ordinal_position`, []);
const have = cols.map((c) => c.column_name);
for (const c of ['day', 'edgar_submissions', 'held', 'recovered', 'rows_written', 'unresolved',
  'remaining', 'attempts', 'status', 'last_error', 'updated_at']) {
  ok(have.includes(c), `form4_reconcile_state.${c} exists`);
}

// ── THE RESOLVER, WIRED THE WAY THE RECONCILER WIRES IT ─────────────────────────────────────────
//
// ⚠️ THIS SUITE ALREADY BUILT `inUniverse` EXACTLY AS PRODUCTION DOES AND NEVER ASKED THE RESOLVER A
// QUESTION WITH IT. `makeUniverseLookup` returns an ASYNC function; resolveIssuerSymbol used it as a
// value. A promise is truthy, so the resolver reported success, the reconciler pushed the row with
// `ticker: <Promise>`, and the driver serialised it as the string '{}' — 41 rows written between
// 2026-12-16 and 2026-12-19, each one a filing the recovery path existed to repair, attributed to no
// company at all. Two of the resolver's four callers pass a pre-warmed synchronous map and were
// unaffected, which is why nothing else showed it.
//
// So the assertion is the whole wiring, not the resolver alone: the lookup this suite already has,
// handed to the resolver, must come back as a SYMBOL.
console.log('\n── the resolver answers with a symbol, not a promise ──');
{
  const { resolveIssuerSymbol } = await import('../src/lib/issuer-symbol-resolve.mjs');
  const { cikTickerClasses } = await import('../src/lib/sec-daily-index.mjs');
  const cikClasses = await cikTickerClasses();
  // SiriusXM: one listed class, in our universe — the single-class branch, which is where the
  // reconciler's lookup was used and where '{}' came from.
  const got = await resolveIssuerSymbol({
    rawSymbol: '{}', issuerCik: '908937', securityTitle: 'Common Stock', cikClasses, inUniverse,
  });
  const t = got?.ticker;
  ok(typeof t === 'string' || t === undefined, 'the resolved ticker is a string, never a thenable',
    `got ${typeof t}${t && typeof t.then === 'function' ? ' (a Promise — it would be stored as the string {})' : ''}`);
  ok(t !== '{}' && JSON.stringify(t ?? null) !== '{}', '…and never the empty object',
    `JSON ${JSON.stringify(t ?? null)}`);
  if (typeof t === 'string') ok(/^[A-Z][A-Z0-9.-]{0,9}$/.test(t), `…and is an ingestable symbol (${t})`);

  // ⚠️ AND A LOOKUP THAT ANSWERS WITH THE WRONG KIND OF THING MUST RAISE, NOT RESOLVE. The guard is
  // what makes the class impossible rather than this one instance unlikely.
  let threw = null;
  try {
    await resolveIssuerSymbol({ rawSymbol: '{}', issuerCik: '908937', securityTitle: 'Common Stock',
      cikClasses, inUniverse: () => ({ not: 'a ticker' }) });
  } catch (e) { threw = e; }
  ok(threw instanceof TypeError, 'a lookup answering with an object raises instead of resolving',
    threw ? `threw ${threw.constructor.name}` : 'it returned a result');
}

console.log(fail ? `\n✗ ${fail} FAILED\n` : '\n✓ all reconciler checks passed\n');
process.exit(fail ? 1 : 0);
