import { resolveUserAccess } from '../../../../lib/entitlements';

export const runtime = 'nodejs';

// Current user's tier ('free' | 'pro' | 'elite') for client UI (account plan badge).
// Varies per user → never CDN-cached.
export async function GET() {
  const { tier, unresolved } = await resolveUserAccess();
  if (unresolved) return Response.json({ tier: null }, {
    status: 503, headers: { 'Cache-Control': 'private, no-store' },
  });
  return Response.json({ tier }, { headers: { 'Cache-Control': 'private, no-store' } });
}
