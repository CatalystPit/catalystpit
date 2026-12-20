import { auth } from '@clerk/nextjs/server';
import { and, eq, desc } from 'drizzle-orm';
import { db } from '../../../../lib/db';
import { screenerSaved } from '../../../../lib/schema';
import { ensureScreenerTables } from '../../../../lib/screener-data';
import { customColumns, parseTickerSearch } from '../../../../lib/screener-layout.mjs';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

// ⚠️ sort2/dir2 ARE READ BACK OUT OF `columns`, AND ARE null ON EVERY ROW SAVED BEFORE THIS. That is
// the backward-compatibility contract: an older saved screen has no sort2 key, reads as null, and
// loads exactly as it always did — a secondary sort is never invented for a screen that never had
// one, because that would silently re-rank somebody's saved work.
const shape = (r) => ({
  id: r.id, name: r.name, filters: safe(r.filters), sortBy: r.sortBy, sortDir: r.sortDir, view: r.view,
  columns: safe(r.columns), ticker: safe(r.columns)?.screenerTicker || '',
  sort2: safe(r.columns)?.sort2 || null, dir2: safe(r.columns)?.dir2 || null,
});
const safe = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const normScope = (s) => (s === 'terminal' ? 'terminal' : 'screener');

// Saved scans are scoped: 'screener' (full page) vs 'terminal' (compact Terminal scanner) so the two
// don't bleed into each other's lists. Legacy rows (scope NULL) belong to the full screener.
async function list(userId, scope) {
  const rows = await db.select().from(screenerSaved).where(eq(screenerSaved.userId, userId)).orderBy(desc(screenerSaved.createdAt));
  return rows.filter((r) => (r.scope || 'screener') === scope).map(shape);
}

// GET ?scope= → user's saved screens for that scope.
export async function GET(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ saved: [] }, { headers: NO_STORE });
    await ensureScreenerTables();
    const scope = normScope(new URL(request.url).searchParams.get('scope'));
    return Response.json({ saved: await list(userId, scope) }, { headers: NO_STORE });
  } catch (e) { return Response.json({ saved: [], error: e.message }, { status: 200, headers: NO_STORE }); }
}

// POST { name, filters, sortBy, sortDir, view, columns, scope } → create.
export async function POST(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
    await ensureScreenerTables();
    const b = await request.json().catch(() => ({}));
    const name = String(b?.name || '').trim().slice(0, 60) || 'My Screener';
    const scope = normScope(b?.scope);
    await db.insert(screenerSaved).values({
      userId, name, scope,
      filters: JSON.stringify(b?.filters || {}), sortBy: b?.sortBy || null, sortDir: b?.sortDir || null,
      view: b?.view || null, // Terminal column arrays remain untouched.
      // ⚠️ THE SECONDARY SORT TRAVELS IN `columns`, AND THAT NEEDS NO SCHEMA CHANGE. This column is
      // already a JSON blob the screener scope uses to carry screenerTicker, so sort2/dir2 ride
      // beside it. A dedicated column would need a migration to store two fields that only two
      // rankings use.
      //
      // ⚠️ AND THE OLD CONDITION DROPPED THEM. It built the blob only when `b.ticker` was set, so a
      // saved Insider Clusters screen — which has no ticker — stored `columns: null` and lost its
      // second sort key. Saving it back would have silently re-ranked the screen the user saved.
      // The blob is now built when ANY screener-scope field needs it.
      //
      // Terminal's own `columns` arrays are still passed through untouched: an explicit b.columns
      // always wins, because that scope stores a column layout here and must not be overwritten.
      columns: (() => {
        if (b?.columns) return JSON.stringify(b.columns);
        if (scope !== 'screener') return null;
        const blob = {};
        if (b?.ticker) {
          parseTickerSearch(b.ticker);
          blob.screenerTicker = String(b.ticker).trim();
        }
        if (b?.view === 'Custom') blob.screenerLayout = customColumns(b.customColumns);
        if (b?.sort2) {
          blob.sort2 = String(b.sort2).slice(0, 40);
          blob.dir2 = b?.dir2 === 'asc' ? 'asc' : 'desc';
        }
        return Object.keys(blob).length ? JSON.stringify(blob) : null;
      })(),
    });
    return Response.json({ saved: await list(userId, scope) }, { headers: NO_STORE });
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}

// PATCH { id, name } → rename.
export async function PATCH(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
    const b = await request.json().catch(() => ({}));
    const id = parseInt(b?.id, 10);
    if (!id || !b?.name) return Response.json({ error: 'id and name required' }, { status: 400 });
    await db.update(screenerSaved).set({ name: String(b.name).trim().slice(0, 60) }).where(and(eq(screenerSaved.userId, userId), eq(screenerSaved.id, id)));
    return Response.json({ saved: await list(userId, normScope(b?.scope)) }, { headers: NO_STORE });
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}

// DELETE ?id= → remove.
export async function DELETE(request) {
  try {
    const { userId } = await auth();
    if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
    const sp = new URL(request.url).searchParams;
    const id = parseInt(sp.get('id'), 10);
    if (id) await db.delete(screenerSaved).where(and(eq(screenerSaved.userId, userId), eq(screenerSaved.id, id)));
    return Response.json({ saved: await list(userId, normScope(sp.get('scope'))) }, { headers: NO_STORE });
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}
