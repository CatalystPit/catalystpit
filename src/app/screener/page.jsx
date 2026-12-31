import { Suspense } from 'react';
import ScreenerClient from './ScreenerClient';
import { pageMeta } from '../../lib/seo';
import { readScreenerRoom, readScreenerScreensRoom } from '../../lib/rooms-server.mjs';

// ── ⚠️ 28 CHARACTERS, ON THE PAGE WITH THE HIGHEST COMMERCIAL INTENT ON THE SITE ──────────────
//
// "Stock Screener · CatalystPit" was the whole title, which spends none of the ~60 characters a
// SERP will actually render and says nothing about what this screener can do that another cannot.
// Measured at the same time: ten of the twelve indexable rooms had titles OVER 60 and would be
// truncated, and this one was less than half of it.
//
// The page now publishes seven named screens — RSI, relative volume, 52-week highs, material 8-Ks
// and SEC XBRL fundamentals — so the title can name the filters a reader is searching for and
// still fit. Nothing is claimed that the page does not answer below the fold.
//
// ⚠️ AND THERE IS NO RANKING TO PROTECT BY LEAVING IT ALONE. Five representative public searches
// on 2026-12-02, including the branded one, returned zero appearances for catalystpit.com.
// Rewriting a title is a risk when a page ranks; here the measured downside is nil.
export const metadata = pageMeta({
  title: { absolute: "Free Stock Screener · RSI, Volume & Fundamentals · CatalystPit" },
  description: "Screen US-listed securities for free by RSI, relative volume, valuation and SEC financials. Compare completed-session market data and published screens.",
  path: "/screener",
});

// ── ⚠️ FOUR WORDS. THAT WAS THE MEASUREMENT, AND IT WAS THE WORST ROOM IN THE PRODUCT ──────
//
// Fetched from production as Googlebot with no JavaScript, /screener served FOUR words of body
// text — on a page advertised in our own sitemap at priority 0.7, aimed at one of the
// highest-volume non-branded phrases in the category. Every row, every column and every number
// arrived in an effect.
//
// ⚠️ WHY THE ROWS MAY BE PUBLISHED. screener_stocks carries previous-session closing values written
// from ticker_daily_candles, which is the basis a guest or a crawler may be shown. The per-viewer
// delayed and real-time overlay is unchanged and still client-side: ScreenerClient paints over
// these cells from /api/quotes once it knows who is asking. Nothing delayed or real-time is
// rendered here, so nothing of either can be cached here.
//
// ⚠️ A LITERAL, NOT THE IMPORTED CONSTANT — Next statically analyses this export at build time and
// an imported identifier is accepted and then silently ignored. ROOM_CACHE_SECONDS in
// lib/rooms-server.mjs remains the single source of truth; verify-rooms-ssr asserts they agree.
export const revalidate = 300;

export default async function ScreenerPage() {
  // null on any failure, and the client's own screen still owns the outcome. Note that null is NOT
  // rendered as an empty result: with no initial data the component stays in its loading state, so
  // the page never tells a reader "No stocks match these filters" on the strength of a failed read.
  // Settled independently. The opening table and the named screens are different queries against
  // the same table, and the table is the thing most likely to be mid-rebuild — so one returning
  // null must not cost the page the other.
  const [initialData, initialScreens] = await Promise.all([
    readScreenerRoom().catch(() => null),
    readScreenerScreensRoom().catch(() => null),
  ]);
  return (
    <Suspense fallback={null}>
      <ScreenerClient initialData={initialData} initialScreens={initialScreens} />
    </Suspense>
  );
}
