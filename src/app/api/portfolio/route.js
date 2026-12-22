import { auth } from '@clerk/nextjs/server';
import { resolveUserTier } from '../../../lib/entitlements';
import {
  listPortfolios, ensureDefaultPortfolio, createPortfolio, renamePortfolio, deletePortfolio,
  listPositions,
} from '../../../lib/portfolio/portfolio-store';
import { valuePortfolio, allocationBy, freshnessLabel, portfolioLimitFor } from '../../../lib/portfolio/portfolio-math.mjs';
// ⚠️ THE SAME PRICING PATH THE WATCHLIST USES, not a second copy of it. Three entitlement tiers
// decide whether a row is priced from a real-time print, the 15-minute delayed snapshot or the last
// settled close, and getting a second implementation subtly wrong is a licensing breach rather than
// a bug. See lib/market/priced-rows.js.
import { withPrices } from '../../../lib/market/priced-rows';
import { db } from '../../../lib/db';
import { sql } from 'drizzle-orm';

export const runtime = 'nodejs';
export const maxDuration = 30;

// ⚠️ PRIVATE, NO-STORE, ALWAYS. This endpoint returns one person's holdings, their cost basis and
// their gains. There is no variant of this response that any shared cache may hold, and "private"
// is declared rather than inherited — the watchlist route learned that the default is `public,
// max-age=0, must-revalidate`, which states the opposite of the truth about an authenticated answer.
const NO_STORE = { 'Cache-Control': 'private, no-store' };

const unauthorized = () => Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

/**
 * Sector and company name for the holdings, so a portfolio can show allocation and link to
 * research without a second request.
 *
 * Reads the same screener_stocks/screener_meta pair every other surface reads, so a holding's
 * sector is the one the heatmap and the screener agree on.
 */
async function withReference(rows) {
  if (!rows.length) return rows;
  const list = rows.map((r) => r.ticker);
  const arr = `{${list.join(',')}}`;
  const res = await db.execute(sql`
    select s.ticker,
           coalesce(s.company, i.name, m.name) as company,
           coalesce(s.sector, m.sector) as sector,
           coalesce(s.industry, m.industry) as industry
      from screener_stocks s
      left join screener_meta m on m.ticker = s.ticker
      left join security_identity i on i.ticker = s.ticker
     where s.ticker = any(${arr}::text[])`).catch(() => ({ rows: [] }));
  const by = new Map((res.rows ?? res).map((r) => [r.ticker, r]));
  return rows.map((r) => ({
    ...r,
    company: by.get(r.ticker)?.company ?? null,
    sector: by.get(r.ticker)?.sector ?? null,
    industry: by.get(r.ticker)?.industry ?? null,
  }));
}

/**
 * GET — the caller's portfolios, and one of them valued.
 *
 * ?id= selects a portfolio; absent means the default, created on first use so the page never has to
 * render a "no portfolio yet" state.
 */
export async function GET(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();

    const sp = new URL(request.url).searchParams;
    const all = await listPortfolios(userId);
    const chosen = sp.get('id')
      ? all.find((p) => p.id === Number(sp.get('id')))
      : (all.find((p) => p.isDefault) || all[0]);
    if(sp.get('id') && !chosen) return Response.json({error:'not_found'}, {status:404,headers:NO_STORE});
    const portfolio = chosen || await ensureDefaultPortfolio(userId);

    const positions = await listPositions(userId, portfolio.id);
    // Prices first, then reference data: both are keyed on ticker and neither depends on the other.
    const priced = positions.length ? await withPrices(positions) : [];
    const enriched = await withReference(priced);
    const priceByTicker = new Map(enriched.map((r) => [r.ticker, r.price]));
    const { rows, totals } = valuePortfolio(positions, priceByTicker);

    // Re-join the valued rows with their price metadata and reference data. The valuation is the
    // authority on the money; these carry the labels and the research links.
    const byTicker = new Map(enriched.map((r) => [r.ticker, r]));
    const merged = rows.map((r) => {
      const e = byTicker.get(r.ticker) || {};
      return {
        ...r,
        id: e.id ?? null,
        company: e.company ?? null,
        sector: e.sector ?? null,
        industry: e.industry ?? null,
        changePct: e.changePct ?? null,
        changeBasis: e.changeBasis ?? null,
        freshness: e.freshness ?? null,
        delayMinutes: e.delayMinutes ?? null,
        note: e.note ?? null,
      };
    });

    const tier = await resolveUserTier(userId).catch(() => 'free');
    return Response.json({
      portfolios: all.length ? all : [portfolio],
      portfolio: { id: portfolio.id, name: portfolio.name, isDefault: portfolio.isDefault },
      rows: merged,
      totals,
      allocation: allocationBy(merged, 'sector'),
      // ⚠️ ONE LABEL OVER ONE TABLE, CHOSEN BY THE WEAKEST ROW IN IT. A portfolio holding one
      // real-time print among nine settled closes is not a real-time portfolio.
      freshness: freshnessLabel(merged),
      tier,
      portfolioLimit: portfolioLimitFor(tier),
    }, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio] GET failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

/** POST — create a portfolio. */
export async function POST(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();
    const body = await request.json().catch(() => ({}));
    const tier = await resolveUserTier(userId).catch(() => 'free');
    const out = await createPortfolio(userId, body?.name, tier);
    if (out.error) return Response.json(out, { status: out.error === 'limit' ? 403 : 400, headers: NO_STORE });
    return Response.json(out, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio] POST failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

/** PATCH — rename a portfolio the caller owns. */
export async function PATCH(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();
    const body = await request.json().catch(() => ({}));
    const out = await renamePortfolio(userId, body?.id, body?.name);
    if (out.error) return Response.json(out, { status: out.error === 'not_found' ? 404 : 400, headers: NO_STORE });
    return Response.json(out, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio] PATCH failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

/** DELETE — remove a portfolio and, by cascade, its holdings. */
export async function DELETE(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();
    const id = new URL(request.url).searchParams.get('id');
    const out = await deletePortfolio(userId, id);
    if (out.error) return Response.json(out, { status: 404, headers: NO_STORE });
    return Response.json(out, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio] DELETE failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}
