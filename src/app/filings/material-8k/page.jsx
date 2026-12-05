import { pageMeta } from '../../../lib/seo';
import MaterialEightKView from './MaterialEightKView';
import { materialEightKDigest } from '../../../lib/eightk';

// ── ⚠️ THE WEAKEST SERP OF THE EIGHT OBSERVED ON 2026-12-04 ────────────────
//
// Asking which companies had disclosed something material returned SEC.gov's own definition of
// Form 8-K, a Wikipedia article, and one auto-refreshing scanner on a duckdns.org host. There is no
// incumbent to displace here, only an absence — and we hold 14,386 filings since September with
// item codes resolved, about 190 a day.
//
// ⚠️ AND WE WERE PART OF THE ABSENCE. This data already reaches readers: it feeds the News rail,
// the Terminal panel, the Watchlist NEWS badge and Pit Scan. Not one of those is a URL a search
// engine can rank for the question. /api/eightk has served it for months as JSON.
//
// ⚠️ NO NEW PIPELINE, WHICH IS THE STANDING PREFERENCE AND ALSO THE RIGHT ENGINEERING. The ingest,
// the SEC item map, classifyItems and the Form 25 pseudo-codes are untouched; materialEightKDigest
// in lib/eightk.js is a second READ of the same table, in one statement, shaped for a page.
//
// ── ⚠️ THE TWO THINGS THE PAGE IS BUILT NOT TO DO ──────────────────────────
//
// IT DOES NOT ORDER BY MATERIALITY. 122 of 178 filings on the current day are material and
// impactOf() scores every one of them 'high', so "most material first" is filing order with extra
// steps. Three separate surfaces in this codebase had already made that mistake. The ordering is
// the item-code partition imported from lib/impact.js.
//
// IT PUBLISHES NO PRICE. "Why is my stock down" is the search behind much of this demand and the
// honest answer is that a disclosure and a price move on the same day are two facts about the same
// day. We do measure post-disclosure reaction — split-adjusted, benchmark-relative, suppressed on a
// price break — but per TICKER, one candle range each, so a market-wide page of 122 issuers would
// be 122 queries per regeneration AND would invite the one inference the page may not make. The
// page says where the measurement lives and links every row to it.
export const metadata = pageMeta({
  // Titled for the question, not for the form number alone.
  title: { absolute: 'Material SEC 8-K Filings · What Companies Disclosed Today · CatalystPit' },
  description: 'US-listed companies that filed a material SEC 8-K on the latest filing day, by disclosure category, with the date of the event and the date of the filing shown separately and a link to every filing.',
  path: '/filings/material-8k',
});

// ⚠️ A LITERAL, NOT AN IMPORTED CONSTANT. Next statically analyses this export at build time and an
// imported identifier is accepted and then silently ignored.
//
// ⚠️ AND SHORTER THAN THE ROOMS' 300s, BECAUSE THE SUBJECT IS FASTER. The 8-K ingest runs through
// the session and a filing's whole value here is that it is new; a five-minute window on a page
// whose first sentence counts today's filings would be stale for most of each window.
export const revalidate = 120;

export default async function MaterialEightKPage() {
  // A failed read renders the page's own empty state rather than throwing. ⚠️ AND THAT STATE SAYS
  // THE FAILURE IS OURS — "a gap in what we can show rather than a statement about the market" —
  // because on a page about SEC filings, "no filings" would be an extraordinary claim and the
  // cluster page's first broken deploy proved how comfortably a reader accepts one.
  const data = await materialEightKDigest().catch(() => null);
  return <MaterialEightKView data={data} />;
}
