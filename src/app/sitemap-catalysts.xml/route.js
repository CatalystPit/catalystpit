import { canonical } from '../../lib/seo.js';
import { indexableSymbols, tickerLastModified } from '../../lib/ticker-resolve.server.mjs';
import { recentCatalystRows, catalystSitemapXml } from '../../lib/seo/catalyst-discovery.mjs';

// A rolling seven-day discovery index for any qualifying ticker with changed research (news,
// SEC filings, insider transactions or congressional disclosures). At most one bulk read per
// revalidation, not thousands of per-symbol queries. Full sitemap remains the complete inventory.
export const revalidate = 21600;
export const dynamic = 'force-static';

export async function GET() {
  const [eligibleSymbols, lastModified] = await Promise.all([
    indexableSymbols({ fallbackToKnown: false }), tickerLastModified({ strict: true }),
  ]);
  const rows = recentCatalystRows(lastModified, { eligibleSymbols });
  return new Response(catalystSitemapXml(rows, canonical), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=21600' },
  });
}
