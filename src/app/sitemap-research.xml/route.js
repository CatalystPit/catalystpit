import { canonical, INDEXABLE_ROUTES } from '../../lib/seo.js';
import { ACADEMY_ROUTES, CONTENT_UPDATED } from '../../lib/academy/catalog.mjs';
import { FILING_STORIES, storyPath } from '../../lib/research/filing-stories.mjs';

export const dynamic = 'force-static';

// A small, separately measurable subset of the existing sitemap. This is not a
// new indexability rule: every URL must already be registered as public research.
const priorityPaths = new Set([
  '/insiders', '/insiders/cluster-buys', '/insiders/ceo-cfo-buying',
  '/politicians', '/institutions', '/consensus', '/etfs', '/short-interest',
  '/earnings-calendar', '/market-discovery', '/screener', '/scan', '/heatmap/research',
  '/dividends', '/markets', '/fear-greed', '/catalysts',
]);
const dates = new Map([...FILING_STORIES.map(story => [storyPath(story), story.published]), ...ACADEMY_ROUTES.filter(r=>!r.path.endsWith('/video')).map(r=>[r.path,CONTENT_UPDATED])]);
const researchSitemapEntries = () => INDEXABLE_ROUTES
  .filter(({ path }) => path === '/research' || path.startsWith('/research/')
    || path === '/learn' || path.startsWith('/learn/')
    || path.startsWith('/filings/') || priorityPaths.has(path))
  .map(({ path }) => ({ url: canonical(path), date: dates.get(path) }));

const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function GET() {
  const entries = researchSitemapEntries().map(({ url, date }) =>
    '<url><loc>' + xml(url) + '</loc>' + (date ? '<lastmod>' + date + '</lastmod>' : '') + '</url>');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries.join('\n') + '</urlset>', {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=3600' },
  });
}
