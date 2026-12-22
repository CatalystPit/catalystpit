import MarketsClient from './MarketsClient';
import { pageMeta } from '../../lib/seo';
import { readMarketsRoom, readMarketPerformanceRoom, readMarketsCatalystIdentities } from '../../lib/rooms-server.mjs';

// ⚠️ 88 CHARACTERS, SO THE SERP SHOWED ABOUT TWO THIRDS OF IT — and the two thirds it showed
// described only half of what this page now is. The room gained completed-session breadth and
// sector performance, and the title still promised filings and Congress trades alone.
export const metadata = pageMeta({
  title: { absolute: "Stock Market Today · Sectors, Breadth and Catalysts · CatalystPit" },
  description: "How the US market closed by sector, with breadth, plus the companies whose SEC filings and Congressional disclosures landed today and what each one did.",
  path: "/markets",
});

// ── ⚠️ WHY THIS PAGE IS REGENERATED AND NOT RENDERED PER REQUEST ───────────
//
// Measured on production as Googlebot: 113 words, no rows, and not one link to any of the companies
// it names — the room navigated by onClick + router.push, which works for a reader and is invisible
// to a crawler.
//
// ⚠️ "THERE IS NO MARKET-DATA DECISION TO MAKE HERE" IS WHAT THIS COMMENT SAID, AND IT WAS TRUE
// RIGHT UP TO THE POINT WHERE IT BECAME THE PAGE'S WORST DEFECT. The catalyst board carries no
// last-sale by design, which is correct and unchanged — and the conclusion drawn from it, that a
// room called Markets therefore has nothing to say about the market, left 305 crawlable words on
// the one URL in the product that owns the phrase. A return between two completed session closes
// is not a last sale, and refusing to publish one was never a licensing position: it was an
// unexamined consequence of a rule about quotes.
//
// So there are now TWO reads per revalidation window and still no session and no provider call:
// one cached KV read for the catalyst snapshot, and one cached candle aggregate for the
// completed-session breadth and sector movement. See readMarketPerformanceRoom for why that
// aggregate may be cached in shared HTML when a quote may not.
//
// ⚠️ A LITERAL, NOT THE IMPORTED CONSTANT — Next statically analyses this export at build time and
// an imported identifier is accepted and then silently ignored. ROOM_CACHE_SECONDS in
// lib/rooms-server.mjs remains the single source of truth; verify-rooms-ssr asserts they agree.
export const revalidate = 300;

export default async function MarketsPage() {
  // ⚠️ SETTLED INDEPENDENTLY, AND THAT IS THE WHOLE REASON FOR Promise.all HERE RATHER THAN TWO
  // SEQUENTIAL AWAITS. The catalyst snapshot is a KV read and the performance summary is a candle
  // query; they share no failure mode, so one being unreadable must not cost the page the other.
  // Either being null degrades to exactly what that half rendered before — never to an empty claim
  // about the market, which is the distinction every reader in rooms-server.mjs is built around.
  const [initialSnap, perf] = await Promise.all([
    readMarketsRoom().catch(() => null),
    readMarketPerformanceRoom().catch(() => null),
  ]);

  // ── ⚠️ THE JOIN HAPPENS HERE, AND THE FIVE-HUNDRED-ENTRY MAP DOES NOT TRAVEL ───────────────
  //
  // readMarketPerformanceRoom returns a ticker → return map for the whole board because the join
  // needs it; a client component prop is serialized into the HTML, so passing it through would put
  // five hundred symbols into a document that lists fourteen of them. `returns` is destructured off
  // and only `initialPerf` — the summary — is handed on.
  const { returns, ...initialPerf } = perf || {};
  let initialMoves = null;
  if (initialSnap && returns) {
    const { catalystMoves, movesNarrative } = await import('../../lib/markets/catalyst-moves.mjs');
    const baseJoin = catalystMoves(initialSnap, returns, { limit: 14 });
    const { enrichCatalystIdentities } = await import('../../lib/markets/catalyst-identities.mjs');
    const join = enrichCatalystIdentities(baseJoin, await readMarketsCatalystIdentities(baseJoin.rows));
    // A join with nothing in it is null rather than an empty table: "no catalyst names moved" and
    // "we had no board to measure them against" are different statements, and only one of them is
    // about the market.
    if (join.rows.length) {
      initialMoves = { ...join, narrative: movesNarrative(join, { asOf: perf.asOf }) };
    }
  }

  return (
    <MarketsClient
      initialSnap={initialSnap}
      initialPerf={perf ? initialPerf : null}
      initialMoves={initialMoves}
    />
  );
}
