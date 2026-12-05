import { after } from 'next/server';
import { displayFacts } from '../../../lib/consensus/board-display.mjs';
import { readPublishedBoard } from '../../../lib/consensus/refresh';
import { MATERIALIZATION_VERSION } from '../../../lib/consensus/materialization.mjs';
import { claimRefreshAttempt } from '../../../lib/market/refresh-policy.mjs';
import { parseBoardQuery, projectBoard } from '../../../lib/consensus/board-projection.mjs';

export const runtime = 'nodejs';
export const maxDuration = 20;

// ⚠️ `const FREE_ROWS = 5;` USED TO BE HERE, documented as "rows a signed-out or free viewer sees,
// matching the existing confluence board's gate". Nothing read it. The gate it described was
// removed when first-party evidence intelligence became free for every visitor — lockedCount is a
// literal 0 and no tier is resolved on this path at all — and the constant outlived the rule.
//
// It is the second dead gate found in this batch: /api/insiders carried FREE_PREVIEW_ROWS behind an
// unconditional block that returned before the preview path could run, with three comments still
// describing a ten-row cap that production does not apply. A gate that exists only as a constant
// and a comment is worse than no gate, because it is what the next person builds on — a page in
// this very batch was justified on the other one.

// THE CONSENSUS BOARD, SERVED.
//
// Reads the precomputed board from KV. A request NEVER resolves evidence — see the cron for why.
//
// ── THREE OUTCOMES, NEVER COLLAPSED ─────────────────────────────────────────
//
// 'ok'        a board exists
// 'empty'     the board was built and genuinely found nothing qualifying
// 'degraded'  we could not read a board at all
//
// The third is the one that matters. Returning an empty list when the evidence system is
// unavailable tells the trader "nothing is happening", which is a claim about the market rather
// than about us, and it is the failure this product most needs to avoid.

const NO_STORE = { 'Cache-Control': 'private, no-store' };

// ── A FOURTH OUTCOME: 'stale-methodology' ───────────────────────────────────
//
// The board used to be read from one fixed key with no notion of which methodology produced it,
// and this route returned a hardcoded `version: 'consensus_v1'` whatever it found. So when V2.1
// deployed, V2 rows were served as current until the next cron.
//
// Now the deployed methodology is part of the key. A board built by older code cannot be returned
// from it, so 'ok' means "computed by the code running right now" as a matter of structure rather
// than of diligence. When that key is empty — a fresh deployment, a build still running — the last
// known-good board is served and SAID to be behind, and a rebuild is scheduled. That is a board
// which is honestly labelled as lagging, never a blank page and never a false claim of currency.
//
// ⚠️ A READ NEVER COMPUTES. Not on a miss, not on a version mismatch, not for the first visitor
// after a deploy. Resolving evidence costs ~1.6s per ticker and ~90s for the board; putting that on
// a request would mean a thousand visitors could ask for a thousand rebuilds.

/**
 * Ask the refresh cron to rebuild, without waiting for it and without letting traffic multiply it.
 *
 * `claimRefreshAttempt` is the repo's existing SET NX cooldown, so the thousandth visitor after a
 * deployment schedules nothing — the first one already did. `after()` runs this past the response,
 * so the reader's latency is unchanged, and every failure is swallowed: a board that could not
 * schedule its own rebuild is still a board, and the reconciliation cron will get there regardless.
 */
function scheduleRebuild(reason) {
  after(async () => {
    try {
      const secret = process.env.CRON_SECRET;
      const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://catalystpit.com';
      if (!secret) return;
      if (!(await claimRefreshAttempt(`consensus-board:${MATERIALIZATION_VERSION}`, 300))) return;
      await fetch(`${base}/api/cron/consensus-refresh?reason=${encodeURIComponent(reason)}`, {
        headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store',
      });
    } catch { /* derived data must never break a read */ }
  });
}

export async function GET(request) {
  // ⚠️ THE PROJECTION IS A TRANSPORT DECISION, NOT AN EVIDENCE ONE. Every row is still built, read
  // and ordered in full; `view` only decides which of its fields are put on the wire for the
  // surface that asked. See lib/consensus/board-projection.mjs for the measurement that motivated
  // it — above all the homepage module, which was fetching 2.6 MB to render three rows.
  const { view, limit } = parseBoardQuery(new URL(request.url).searchParams);
  const { payload: board, status: readStatus } = await readPublishedBoard();

  if (!board) {
    // Nothing at all: KV unreachable, unconfigured, or never built. Returning an empty list here
    // would tell the trader "nothing is happening", which is a claim about the market rather than
    // about us, and it is the failure this product most needs to avoid.
    scheduleRebuild('degraded');
    return Response.json({
      status: 'degraded',
      message: 'The evidence board is not available right now. This is not a statement that there '
        + 'is no evidence.',
      rows: [],
    }, { status: 503, headers: NO_STORE });
  }

  // A board from an older methodology is served rather than withheld — an outage would be worse —
  // but it is never described as current, and it asks for its own replacement.
  if (readStatus === 'stale-methodology') scheduleRebuild('stale-methodology');

  const full = (board.rows || []).map(displayFacts);

  // ENTITLEMENT GATES THE SLICE, NOT THE EVIDENCE. Identical to the board this replaces: the whole
  // board is computed once for everyone, and tier only decides how much of it is returned. Nothing
  // market-data-entitled is involved — this is public disclosure evidence — so no realtime
  // entitlement can leak through it.
  const lockedCount = 0;
  // First-party evidence intelligence is free for all visitors; `full` here is the whole board,
  // and the projection below narrows only the FIELDS and, when asked, the row count.
  const { rows, total, truncated } = projectBoard(full, { view, limit });

  return Response.json({
    status: readStatus === 'ok' && !full.length ? 'empty' : readStatus,
    builtAt: board.builtAt ?? null,
    candidates: board.candidates ?? null,
    // The denominator for the scope line — the canonical tradeable-equity count, computed at build.
    universe: board.universe ?? null,
    // Surfaced so a partially-built board is visibly partial rather than quietly short.
    failed: board.failed ?? 0,
    // FRESHNESS METADATA — for validation, stale detection and operations, not for the UI.
    // `version` is what BUILT these rows; `expected` is what is deployed. Equal is the normal case,
    // and the read path can no longer pretend they are equal when they are not.
    version: board.materializationVersion ?? 'legacy',
    expectedVersion: MATERIALIZATION_VERSION,
    methodologyCurrent: board.materializationVersion === MATERIALIZATION_VERSION,
    rows,
    lockedCount,
    // ⚠️ A SLICE MUST NOT READ AS THE BOARD. `candidates` and `universe` above describe the whole
    // run; these describe what this response carries, so a caller asking for three rows knows it
    // is holding the three strongest of `total` and can say so.
    total,
    truncated,
    view,
  // ALWAYS no-store: the slice depends on who is asking, so a shared cache could hand one
    // viewer's truncated board to another.
  }, { headers: NO_STORE });
}
