// PORTFOLIO STORAGE. Private per account, and that is enforced on every statement rather than at
// the route.
//
// ⚠️ EVERY POSITION QUERY JOINS THROUGH THE PORTFOLIO TO THE OWNER. A portfolio id is a small
// integer that arrives from the browser, so `update portfolio_positions where portfolio_id = $1`
// would let any signed-in reader edit any other reader's holdings by guessing a number. The owner
// is part of the WHERE clause in every function here, including the deletes, and the functions take
// `userId` first so a caller cannot forget it.
//
// ⚠️ AND THE TABLES ARE CREATED BY THE APPLICATION, like security_asset_type, screener_meta and the
// 8-K store before them. `CREATE TABLE IF NOT EXISTS` on first use keeps a new feature from needing
// a migration step that a deploy cannot perform for itself.

import { sql } from 'drizzle-orm';
import { db } from '../db.js';
import { validatePosition, mergePosition, MAX_POSITIONS_PER_PORTFOLIO, portfolioLimitFor } from './portfolio-math.mjs';

let ensured = false;

export async function ensurePortfolioTables() {
  if (ensured) return;
  await db.execute(sql`
    create table if not exists portfolios (
      id          serial primary key,
      user_id     text not null,
      name        text not null,
      is_default  boolean not null default false,
      created_at  timestamptz not null default now(),
      updated_at  timestamptz not null default now()
    )`);
  await db.execute(sql`create index if not exists idx_portfolios_user on portfolios (user_id)`);
  // ⚠️ double precision, NOT numeric, AND THE REASON IS WORTH STATING. Share counts and an average
  // cost are the user's own figures, and binary64 holds a value like 150.25 to about 1e-14
  // relative — immaterial at two decimal places, and the same type every price column in this
  // schema already uses. What would NOT be acceptable is float accumulation across a long ledger;
  // there is no ledger here, because average cost is one row per holding.
  await db.execute(sql`
    create table if not exists portfolio_positions (
      id           serial primary key,
      portfolio_id integer not null references portfolios(id) on delete cascade,
      ticker       text not null,
      shares       double precision not null,
      avg_cost     double precision not null,
      note         text,
      added_at     timestamptz not null default now(),
      updated_at   timestamptz not null default now()
    )`);
  await db.execute(sql`
    create unique index if not exists uq_portfolio_position on portfolio_positions (portfolio_id, ticker)`);
  await db.execute(sql`
    create index if not exists idx_portfolio_positions_portfolio on portfolio_positions (portfolio_id)`);
  ensured = true;
}

const rows = (r) => r.rows ?? r;

/** The caller's portfolios, oldest first, with a position count each. */
export async function listPortfolios(userId) {
  await ensurePortfolioTables();
  const r = await db.execute(sql`
    select p.id, p.name, p.is_default, p.created_at, p.updated_at,
           (select count(*)::int from portfolio_positions x where x.portfolio_id = p.id) as positions
      from portfolios p
     where p.user_id = ${userId}
     order by p.is_default desc, p.created_at asc`);
  return rows(r).map((x) => ({
    id: Number(x.id), name: x.name, isDefault: !!x.is_default,
    positions: Number(x.positions) || 0,
    createdAt: x.created_at, updatedAt: x.updated_at,
  }));
}

/**
 * The caller's default portfolio, created on first use.
 *
 * Mirrors ensureDefaultList in lib/watchlists: a reader who has never made one still has one, so
 * the page has somewhere to put the first holding and no UI has to handle "no portfolio yet".
 */
export async function ensureDefaultPortfolio(userId) {
  await ensurePortfolioTables();
  const existing = await listPortfolios(userId);
  const def = existing.find((p) => p.isDefault) || existing[0];
  if (def) return def;
  const r = await db.execute(sql`
    insert into portfolios (user_id, name, is_default) values (${userId}, 'My Portfolio', true)
    returning id, name, is_default, created_at, updated_at`);
  const x = rows(r)[0];
  return { id: Number(x.id), name: x.name, isDefault: true, positions: 0, createdAt: x.created_at, updatedAt: x.updated_at };
}

export async function createPortfolio(userId, name, tier) {
  await ensurePortfolioTables();
  const clean = String(name || '').trim().slice(0, 60) || 'Portfolio';
  const have = await listPortfolios(userId);
  const limit = portfolioLimitFor(tier);
  // ⚠️ THE LIMIT IS CHECKED HERE, not only in the UI, because the UI is not the gate.
  if (have.length >= limit) {
    return { error: 'limit', limit, message: limit === 1
      ? 'Your plan keeps one portfolio. CatalystPit Pro keeps up to ten.'
      : `Your plan keeps up to ${limit} portfolios.` };
  }
  const r = await db.execute(sql`
    insert into portfolios (user_id, name, is_default)
    values (${userId}, ${clean}, ${have.length === 0})
    returning id, name, is_default, created_at, updated_at`);
  const x = rows(r)[0];
  return { portfolio: { id: Number(x.id), name: x.name, isDefault: !!x.is_default, positions: 0 } };
}

export async function renamePortfolio(userId, id, name) {
  await ensurePortfolioTables();
  const clean = String(name || '').trim().slice(0, 60);
  if (!clean) return { error: 'name', message: 'A portfolio needs a name.' };
  const r = await db.execute(sql`
    update portfolios set name = ${clean}, updated_at = now()
     where id = ${Number(id)} and user_id = ${userId}
    returning id`);
  return rows(r).length ? { ok: true } : { error: 'not_found' };
}

export async function deletePortfolio(userId, id) {
  await ensurePortfolioTables();
  // The positions go with it through the foreign key's ON DELETE CASCADE, so there is no window in
  // which a portfolio's holdings outlive their owner's portfolio.
  const r = await db.execute(sql`
    delete from portfolios where id = ${Number(id)} and user_id = ${userId} returning id`);
  return rows(r).length ? { ok: true } : { error: 'not_found' };
}

/** Does this user own this portfolio? The gate every position call goes through. */
export async function ownsPortfolio(userId, id) {
  await ensurePortfolioTables();
  const r = await db.execute(sql`
    select id from portfolios where id = ${Number(id)} and user_id = ${userId}`);
  return rows(r).length > 0;
}

export async function listPositions(userId, portfolioId) {
  await ensurePortfolioTables();
  const r = await db.execute(sql`
    select x.id, x.ticker, x.shares, x.avg_cost, x.note, x.added_at, x.updated_at
      from portfolio_positions x
      join portfolios p on p.id = x.portfolio_id
     where x.portfolio_id = ${Number(portfolioId)} and p.user_id = ${userId}
     order by x.ticker asc`);
  return rows(r).map((x) => ({
    id: Number(x.id), ticker: String(x.ticker),
    shares: Number(x.shares), avgCost: Number(x.avg_cost),
    note: x.note ?? null, addedAt: x.added_at, updatedAt: x.updated_at,
  }));
}

/**
 * Add a holding, or merge it into the one already there.
 *
 * ⚠️ MERGING IS THE CORRECT ANSWER TO A SECOND PURCHASE, and the arithmetic is in
 * portfolio-math.mergePosition so it can be tested: shares add, and the average cost is weighted
 * by size. Replacing the cost would discard the first purchase; a flat average of the two prices is
 * only right when the lots are equal.
 */
export async function addPosition(userId, portfolioId, { ticker, shares, avgCost, note = null } = {}) {
  await ensurePortfolioTables();
  if (!(await ownsPortfolio(userId, portfolioId))) return { error: 'not_found' };
  const sym = String(ticker || '').toUpperCase().trim();
  if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym)) return { error: 'ticker', message: 'That is not a ticker symbol.' };
  const v = validatePosition({ shares, avgCost });
  if (!v.ok) return { error: 'input', message: v.error };

  const current = await listPositions(userId, portfolioId);
  const existing = current.find((p) => p.ticker === sym);
  if (!existing && current.length >= MAX_POSITIONS_PER_PORTFOLIO) {
    return { error: 'limit', message: `A portfolio holds up to ${MAX_POSITIONS_PER_PORTFOLIO} positions.` };
  }
  const merged = existing ? mergePosition(existing, { shares: v.shares, avgCost: v.avgCost })
    : { shares: v.shares, avgCost: v.avgCost };

  await db.execute(sql`
    insert into portfolio_positions (portfolio_id, ticker, shares, avg_cost, note)
    values (${Number(portfolioId)}, ${sym}, ${merged.shares}, ${merged.avgCost}, ${note})
    on conflict (portfolio_id, ticker) do update
       set shares = ${merged.shares}, avg_cost = ${merged.avgCost},
           note = coalesce(${note}, portfolio_positions.note), updated_at = now()`);
  await db.execute(sql`update portfolios set updated_at = now() where id = ${Number(portfolioId)} and user_id = ${userId}`);
  return { ok: true, merged: !!existing, position: { ticker: sym, ...merged } };
}

/** Replace a holding's figures outright — this is the EDIT path, not a second purchase. */
export async function updatePosition(userId, positionId, { shares, avgCost, note } = {}) {
  await ensurePortfolioTables();
  const v = validatePosition({ shares, avgCost });
  if (!v.ok) return { error: 'input', message: v.error };
  const r = await db.execute(sql`
    update portfolio_positions x
       set shares = ${v.shares}, avg_cost = ${v.avgCost},
           note = ${note === undefined ? sql`x.note` : note}, updated_at = now()
      from portfolios p
     where x.id = ${Number(positionId)} and p.id = x.portfolio_id and p.user_id = ${userId}
    returning x.id, x.ticker`);
  return rows(r).length ? { ok: true, ticker: rows(r)[0].ticker } : { error: 'not_found' };
}

export async function deletePosition(userId, positionId) {
  await ensurePortfolioTables();
  const r = await db.execute(sql`
    delete from portfolio_positions x
     using portfolios p
     where x.id = ${Number(positionId)} and p.id = x.portfolio_id and p.user_id = ${userId}
    returning x.id`);
  return rows(r).length ? { ok: true } : { error: 'not_found' };
}
