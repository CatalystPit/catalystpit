// THE PORTFOLIO STORE, AGAINST THE REAL DATABASE.
//
// The arithmetic is covered by verify-portfolio-math (88 assertions, pure). What cannot be tested
// without a database is the thing that matters most about this feature:
//
//   ⚠️ ONE READER MUST NOT BE ABLE TO REACH ANOTHER READER'S HOLDINGS BY GUESSING AN INTEGER.
//
// A portfolio id and a position id arrive from a browser as small integers. Every statement in
// portfolio-store joins through the portfolio to its owner; this proves it, by creating two users
// and having each try every operation against the other's rows.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-portfolio-store.mjs
//
// It writes under two ids prefixed `verify_portfolio_` and deletes everything it created, including
// on failure.
import { sql } from 'drizzle-orm';
import { db } from '../src/lib/db.js';
import {
  ensurePortfolioTables, listPortfolios, ensureDefaultPortfolio, createPortfolio,
  renamePortfolio, deletePortfolio, ownsPortfolio,
  listPositions, addPosition, updatePosition, deletePosition,
} from '../src/lib/portfolio/portfolio-store.js';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const A = `verify_portfolio_a_${Date.now()}`;
const B = `verify_portfolio_b_${Date.now()}`;

async function cleanup() {
  for (const u of [A, B]) {
    await db.execute(sql`delete from portfolios where user_id = ${u}`).catch(() => {});
  }
}

try {
  await ensurePortfolioTables();
  console.log('— tables —');
  const cols = await db.execute(sql`
    select table_name, count(*)::int n from information_schema.columns
     where table_name in ('portfolios','portfolio_positions') group by table_name order by table_name`);
  const got = new Map((cols.rows ?? cols).map((r) => [r.table_name, Number(r.n)]));
  ok('portfolios exists', (got.get('portfolios') || 0) >= 6, JSON.stringify([...got]));
  ok('portfolio_positions exists', (got.get('portfolio_positions') || 0) >= 7);
  const idx = await db.execute(sql`
    select indexname from pg_indexes where tablename = 'portfolio_positions'`);
  ok('one row per (portfolio, ticker) is enforced by the database',
    (idx.rows ?? idx).some((r) => r.indexname === 'uq_portfolio_position'));
  // ⚠️ THE CASCADE IS THE THING THAT STOPS ORPHANED HOLDINGS OUTLIVING THEIR PORTFOLIO.
  const fk = await db.execute(sql`
    select rc.delete_rule from information_schema.referential_constraints rc
      join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name
     where tc.table_name = 'portfolio_positions'`);
  ok('deleting a portfolio deletes its holdings',
    (fk.rows ?? fk).some((r) => String(r.delete_rule).toUpperCase() === 'CASCADE'),
    JSON.stringify(fk.rows ?? fk));

  console.log('— a first portfolio appears on first use —');
  const defA = await ensureDefaultPortfolio(A);
  ok('a reader who has never made one still has one', !!defA?.id);
  ok('it is the default', defA.isDefault === true);
  ok('…and asking twice does not make two', (await ensureDefaultPortfolio(A)).id === defA.id);
  ok('it starts empty', (await listPositions(A, defA.id)).length === 0);

  console.log('— holdings —');
  const add1 = await addPosition(A, defA.id, { ticker: 'aapl', shares: '10', avgCost: '150' });
  ok('a holding is added', add1.ok === true);
  ok('the ticker is stored upper-case', (await listPositions(A, defA.id))[0].ticker === 'AAPL');
  const add2 = await addPosition(A, defA.id, { ticker: 'AAPL', shares: 90, avgCost: 200 });
  ok('adding the same ticker merges rather than duplicating', add2.merged === true);
  const merged = await listPositions(A, defA.id);
  ok('…into ONE row', merged.length === 1);
  ok('…with the shares added', merged[0].shares === 100);
  // 10 at $150 then 90 at $200 is (1,500 + 18,000) / 100 = $195 — not $175, which is what a flat
  // average of the two prices gives, and not $150 or $200, which is what replacing one with the
  // other gives. The expected value is written as the arithmetic rather than as a constant.
  ok('…at the WEIGHTED average cost',
    Math.abs(merged[0].avgCost - (10 * 150 + 90 * 200) / 100) < 1e-9, String(merged[0].avgCost));
  ok('…which is not the flat average of the two prices', Math.abs(merged[0].avgCost - 175) > 1);

  ok('a bad ticker is refused', (await addPosition(A, defA.id, { ticker: 'NOT A TICKER', shares: 1, avgCost: 1 })).error === 'ticker');
  ok('zero shares are refused', (await addPosition(A, defA.id, { ticker: 'MSFT', shares: 0, avgCost: 1 })).error === 'input');
  ok('a negative cost is refused', (await addPosition(A, defA.id, { ticker: 'MSFT', shares: 1, avgCost: -1 })).error === 'input');
  ok('a zero cost is accepted — a gift has one', (await addPosition(A, defA.id, { ticker: 'GIFT', shares: 1, avgCost: 0 })).ok === true);

  const pos = (await listPositions(A, defA.id)).find((p) => p.ticker === 'AAPL');
  const upd = await updatePosition(A, pos.id, { shares: 5, avgCost: 111 });
  ok('an edit REPLACES rather than merging', upd.ok === true
    && (await listPositions(A, defA.id)).find((p) => p.ticker === 'AAPL').shares === 5);
  ok('…and the cost is the one typed, not an average',
    (await listPositions(A, defA.id)).find((p) => p.ticker === 'AAPL').avgCost === 111);
  ok('an edit with bad figures is refused', (await updatePosition(A, pos.id, { shares: -1, avgCost: 1 })).error === 'input');

  console.log('— ⚠️ one reader cannot reach another reader\'s holdings —');
  const defB = await ensureDefaultPortfolio(B);
  ok('B gets their own portfolio', defB.id !== defA.id);
  ok('B does not own A\'s portfolio', (await ownsPortfolio(B, defA.id)) === false);
  ok('A owns A\'s portfolio', (await ownsPortfolio(A, defA.id)) === true);
  ok('B cannot list A\'s positions', (await listPositions(B, defA.id)).length === 0);
  ok('B cannot add to A\'s portfolio', (await addPosition(B, defA.id, { ticker: 'TSLA', shares: 1, avgCost: 1 })).error === 'not_found');
  ok('B cannot edit A\'s position', (await updatePosition(B, pos.id, { shares: 999, avgCost: 1 })).error === 'not_found');
  ok('B cannot delete A\'s position', (await deletePosition(B, pos.id)).error === 'not_found');
  ok('B cannot rename A\'s portfolio', (await renamePortfolio(B, defA.id, 'mine now')).error === 'not_found');
  ok('B cannot delete A\'s portfolio', (await deletePortfolio(B, defA.id)).error === 'not_found');
  // And none of those attempts changed anything.
  const after = await listPositions(A, defA.id);
  ok('A\'s holdings are untouched by all of it', after.length === 2
    && after.find((p) => p.ticker === 'AAPL')?.shares === 5, JSON.stringify(after.map((p) => p.ticker)));
  ok('A\'s portfolio still has its name', (await listPortfolios(A))[0].name === defA.name);

  console.log('— the tier gate on how many portfolios —');
  ok('a free reader cannot create a second', (await createPortfolio(A, 'Second', 'free')).error === 'limit');
  const pro = await createPortfolio(A, 'Speculative', 'pro');
  ok('a Pro reader can', pro.portfolio?.id > 0);
  ok('…and the second is not the default', pro.portfolio.isDefault === false);
  ok('the list shows both with their counts',
    (await listPortfolios(A)).length === 2 && (await listPortfolios(A))[0].positions === 2);
  ok('renaming works', (await renamePortfolio(A, pro.portfolio.id, 'Long term')).ok === true);
  ok('an empty name is refused', (await renamePortfolio(A, pro.portfolio.id, '   ')).error === 'name');

  console.log('— removal —');
  ok('a holding can be removed', (await deletePosition(A, pos.id)).ok === true);
  ok('…and is gone', (await listPositions(A, defA.id)).length === 1);
  ok('a portfolio can be deleted', (await deletePortfolio(A, pro.portfolio.id)).ok === true);
  const left = await listPortfolios(A);
  ok('…leaving the other', left.length === 1 && left[0].id === defA.id);
  // The cascade, proven rather than assumed.
  const idToDrop = defA.id;
  ok('deleting the portfolio deletes its holdings', (await deletePortfolio(A, idToDrop)).ok === true);
  const orphans = await db.execute(sql`select count(*)::int n from portfolio_positions where portfolio_id = ${idToDrop}`);
  ok('…with no orphaned rows left behind', Number((orphans.rows ?? orphans)[0].n) === 0);
} finally {
  await cleanup();
  const leftover = await db.execute(sql`
    select count(*)::int n from portfolios where user_id like 'verify_portfolio_%'`).catch(() => ({ rows: [{ n: 0 }] }));
  ok('the suite cleaned up after itself', Number((leftover.rows ?? leftover)[0].n) === 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
