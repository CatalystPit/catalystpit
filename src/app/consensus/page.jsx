import ConsensusClient from './ConsensusClient';
import { pageMeta } from '../../lib/seo';
import { readConsensusRoom } from '../../lib/rooms-server.mjs';

export const metadata = pageMeta({
  // ⚠️ THIS DESCRIBED A PRODUCT THAT NO LONGER EXISTS. "Where Smart Money Is Stacking" and
  // "all buying (or all selling)" are the old confluence pitch: one direction, everyone agreeing.
  // The frozen Consensus surfaces DISAGREEMENT as readily as agreement — every row on the live
  // board today reads "Cross-source conflict" — so the old copy promised the opposite of what a
  // visitor finds, in the browser tab and in search results.
  // ── ⚠️ AND NOW IT DESCRIBED THE PRODUCT INSTEAD OF THE SEARCH ─────────────
  //
  // "Pit Consensus" is our module's name. Nobody types it. The phrase people actually search, and
  // the one this page answers better than anything that currently ranks for it, is insider AND
  // institutional buying: searching for that on 2026-12-04 returned only listicles — Insider
  // Monkey, Yahoo Finance, MarketBeat — and NO DATA PAGE AT ALL, while this page has computed the
  // comparison on every build for months.
  //
  // ⚠️ THE TITLE IS NOT A PROMISE THE PAGE CANNOT KEEP, WHICH IS WHY IT CHANGED WITH THE PAGE AND
  // NOT BEFORE IT. The board stated its totals one family at a time and never stated this pair, so
  // a title aimed at the pair would have been a page that does not answer it. ConsensusClient's
  // CrossSource section now names the companies where insider filings and reported institutional
  // positions point the same way, with both dates, the quarter the 13F snapshot is as of, what the
  // comparison cannot establish — and the companies where the two point OPPOSITE ways, which today
  // outnumber the agreements. The second half of the title is as load-bearing as the first.
  //
  // ⚠️ AND IT IS ONE PAGE, NOT TWO. A separate URL for the pair would carry a subset of the board
  // above it under a near-identical heading, which is the duplicate-page pattern the standing
  // instruction forbids. The intent is the same research question at a different grain.
  title: { absolute: "Insider and Institutional Buying · Where the Evidence Agrees and Conflicts · CatalystPit" },
  description: "US-listed companies where insiders filed open-market purchases and institutions reported a larger position than the quarter before — and where the two sources point opposite ways. Every date is the date its own source published.",
  path: "/consensus",
});

// ── ⚠️ WHY THIS PAGE IS REGENERATED AND NOT RENDERED PER REQUEST ───────────
//
// Reading the published board on the server makes this page no longer purely static, and there are
// two ways for that to land. Dynamic rendering would put a KV round-trip in front of first byte
// for every visitor; incremental regeneration keeps the HTML served from the edge exactly as it
// was, with the read happening on one background regeneration per window.
//
// ⚠️ A LITERAL, NOT THE IMPORTED CONSTANT. Next statically analyses this export at build time and
// an imported identifier is not a literal it can read — it is accepted and then silently ignored,
// which is how 19,750 ticker pages stayed uncacheable through a deploy that looked correct.
// ROOM_CACHE_SECONDS in lib/rooms-server.mjs is still the single source of truth, and
// verify-rooms-ssr asserts the two agree.
export const revalidate = 300;

export default async function ConsensusPage() {
  // ⚠️ null ON ANY FAILURE, AND THE CLIENT STILL OWNS THE OUTCOME. A missing or unreachable board
  // degrades to exactly what shipped before this change — the component's own fetch, including its
  // separate handling of "degraded" versus "empty" versus "failed to load", three outcomes this
  // page is careful to keep apart. The server never publishes "no evidence" as a finding.
  const initialBoard = await readConsensusRoom().catch(() => null);
  return <ConsensusClient initialBoard={initialBoard} />;
}
