import { canonical, SITE_NAME } from '../../lib/seo';
import { newsSitemapXml } from '../../lib/seo/news-discovery.mjs';
export const dynamic = 'force-static';
export const revalidate = 900;
export function GET() {
  return new Response(newsSitemapXml(canonical,SITE_NAME),{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=900'}});
}
