import { canonical } from '../../lib/seo';
import { recentEventDossiers } from '../../lib/seo/catalyst-event.server.mjs';
import { eventSitemapXml } from '../../lib/seo/catalyst-evidence.mjs';
export const revalidate = 900;
export const dynamic = 'force-static';
export async function GET() {
  const events = await recentEventDossiers();
  return new Response(eventSitemapXml(events,canonical), {headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=900'}});
}
