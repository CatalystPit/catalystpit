import { auth } from '@clerk/nextjs/server';
import { resolveUserTier, eodCutoffIso } from '../../../lib/entitlements';
import { readCongressTradesPage } from '../../../lib/congress-trades-page';
export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'private, no-store' };
export async function GET(request) {
  try {
    const {searchParams}=new URL(request.url);
    const { userId } = await auth();
    const loggedIn = !!userId;
    const tier = await resolveUserTier();
    const cutoff = eodCutoffIso(loggedIn ? 'member' : 'guest');
    const data=await readCongressTradesPage(searchParams,cutoff);
    return Response.json({...data,tier,loggedIn},{headers:NO_STORE});
  } catch (e) {
    console.error('[congress_trades]', e);
    return Response.json({ error: 'transactions unavailable' }, { status: 500 });
  }
}
