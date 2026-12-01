import { auth } from '@clerk/nextjs/server';
import { addPosition, updatePosition, deletePosition } from '../../../../lib/portfolio/portfolio-store';

export const runtime = 'nodejs';
export const maxDuration = 20;

// Private, no-store: a position is a person's money. See the note in ../route.js.
const NO_STORE = { 'Cache-Control': 'private, no-store' };
const unauthorized = () => Response.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE });

// ⚠️ NO HANDLER TRUSTS AN ID FROM THE BODY AS PROOF OF OWNERSHIP. A portfolio id and a position id
// are small integers that arrive from a browser; every statement in portfolio-store joins through
// the portfolio to its owner, so a signed-in reader guessing another reader's id gets 404 rather
// than access. The status codes here deliberately do not distinguish "does not exist" from
// "belongs to someone else", because that distinction is itself information.

/** POST — add a holding, or merge it into the existing one at a weighted average cost. */
export async function POST(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();
    const b = await request.json().catch(() => ({}));
    const out = await addPosition(userId, b?.portfolioId, {
      ticker: b?.ticker, shares: b?.shares, avgCost: b?.avgCost, note: b?.note ?? null,
    });
    if (out.error) {
      const status = out.error === 'not_found' ? 404 : out.error === 'limit' ? 403 : 400;
      return Response.json(out, { status, headers: NO_STORE });
    }
    return Response.json(out, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio/positions] POST failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

/**
 * PATCH — replace a holding's figures.
 *
 * ⚠️ THIS IS THE EDIT PATH AND IT DOES NOT MERGE. "I bought more" and "I typed the wrong number"
 * are different intentions with different arithmetic, and a single endpoint that guessed between
 * them would silently average a correction into the mistake it was correcting.
 */
export async function PATCH(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();
    const b = await request.json().catch(() => ({}));
    const out = await updatePosition(userId, b?.id, { shares: b?.shares, avgCost: b?.avgCost, note: b?.note });
    if (out.error) return Response.json(out, { status: out.error === 'not_found' ? 404 : 400, headers: NO_STORE });
    return Response.json(out, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio/positions] PATCH failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}

/** DELETE — remove one holding. */
export async function DELETE(request) {
  try {
    const { userId } = await auth();
    if (!userId) return unauthorized();
    const id = new URL(request.url).searchParams.get('id');
    const out = await deletePosition(userId, id);
    if (out.error) return Response.json(out, { status: 404, headers: NO_STORE });
    return Response.json(out, { headers: NO_STORE });
  } catch (e) {
    console.log(`[portfolio/positions] DELETE failed: ${e.message}`);
    return Response.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }
}
