import { FILING_STORIES, storyPath } from '../research/filing-stories.mjs';
import { xmlEscape } from './catalyst-evidence.mjs';
export function newsStories(now = Date.now(), stories = FILING_STORIES) {
  const today = new Date(now).toISOString().slice(0,10);
  const yesterday = new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  // Date-only editorial records use today's or yesterday's real publication date, not fabricated timestamps.
  return stories.filter(s=>s.news===true && (s.published===today||s.published===yesterday) &&
    s.sources?.length>0 && s.title && s.answer && s.table?.rows?.length);
}
export function newsSitemapXml(canonical, siteName, now=Date.now()) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'+
    newsStories(now).map(s=>'<url><loc>'+xmlEscape(canonical(storyPath(s)))+'</loc><news:news><news:publication><news:name>'+xmlEscape(siteName)+'</news:name><news:language>en</news:language></news:publication><news:publication_date>'+s.published+'</news:publication_date><news:title>'+xmlEscape(s.title)+'</news:title></news:news></url>').join('\n')+'</urlset>';
}
