import { buildCrossSourcePayload } from '../../../../lib/scan/cross-source-data';
import { apiRateLimit } from '../../../../lib/api-guard.mjs';

export const runtime = 'nodejs';
export const maxDuration = 30;

// PIT SCAN — CROSS-SOURCE VIEWS.
//
// ⚠️ PUBLIC AND CACHED, BECAUSE NOTHING HERE IS SUBSCRIBER-SPECIFIC. Every figure is a public
// disclosure (SEC, Congress, 13F) or a completed-session volume from our own daily candles. No
// quote is fetched and no entitlement is resolved, so there is no realtime number that could be
// cached and served to an unentitled reader — the failure mode that makes the price boards
// `private, no-store`. See cross-source-data.js.
//
// The TTL matches the board behind it: consensus-board materialises every 30 minutes and
// consensus-refresh invalidates on new evidence, so a shorter TTL would buy nothing.
const CACHE = { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800' };

export async function GET(request) {
  const rl = await apiRateLimit(request, 'cross-source', 'provider');
  if (rl) return rl;

  const sp = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(sp.get('limit')) || 15, 1), 40);

  try {
    const payload = await buildCrossSourcePayload({ limit });
    return Response.json(payload, {
      status: payload.degraded ? 503 : 200,
      headers: payload.degraded ? { 'Cache-Control': 'no-store' } : CACHE,
    });
  } catch (e) {
    console.log(`[cross-source] ${e.message}`);
    // ⚠️ A FAILURE IS NEVER AN EMPTY BOARD. An empty board is a claim about the market.
    return Response.json({
      degraded: true, views: {},
      message: 'Cross-source views are temporarily unavailable.',
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
