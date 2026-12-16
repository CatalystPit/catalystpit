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

console.log(fail ? `\n✗ ${fail} FAILED\n` : '\n✓ all reconciler checks passed\n');
process.exit(fail ? 1 : 0);
