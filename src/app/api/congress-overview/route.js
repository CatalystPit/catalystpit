import { mostTradedStocks, congressOverviewPayload } from '../../../lib/congress-overview';

export const runtime = 'nodejs';

// The three Congress discovery modules in one response. All are small aggregates over a bounded
// window, so the browser gets summary rows rather than any slice of the underlying history.
//
//   /api/congress-overview?window=30d
//
// Public and identical for every viewer, so unlike the gated row endpoints this can be CDN-cached.

const CACHE = { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600' };
const WINDOWS = new Set(['30d', '3m', '6m', '1y', '2y', '3y']);

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const window = WINDOWS.has(searchParams.get('window') || '') ? searchParams.get('window') : '30d';
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') ?? '10', 10) || 10, 3), 25);
    // The chart's ticker rail wants a deeper list than the discovery panel shows.
    const tickerLimit = Math.min(Math.max(parseInt(searchParams.get('tickers') ?? '0', 10) || 0, 0), 40);
    const sort = ['trades', 'recent', 'value'].includes(searchParams.get('sort')) ? searchParams.get('sort') : 'trades';

    // Most Traded has its own range selector, and changing it must not re-run the other two.
    // Best 30-Day walks every priced trade with a LATERAL price lookup, which is not work worth
    // repeating because someone clicked 6M on a different card.
    if (searchParams.get('section') === 'traded') {
      const traded = await mostTradedStocks({ window, limit: Math.max(limit, tickerLimit), sort });
      return Response.json({
        window, sort,
        mostTraded: traded.slice(0, limit),
        tickerList: tickerLimit ? traded.slice(0, tickerLimit) : undefined,
      }, { headers: CACHE });
    }

    // ⚠️ THE FULL PAYLOAD IS BUILT IN lib/congress-overview, NOT HERE. /politicians server-renders
    // these same three panels, and it can only do that by building the same payload — including the
    // methodology strings, which state what each number means. Two copies of a methodology is worse
    // than two copies of a query: one of them silently becomes the one nobody updates.
    return Response.json(await congressOverviewPayload({ window, limit, sort, tickerLimit }), { headers: CACHE });
  } catch (e) {
    console.error('[congress_overview]', e);
    return Response.json({ error: 'overview unavailable' }, { status: 500 });
  }
}
