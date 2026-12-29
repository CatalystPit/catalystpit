import { FILING_STORIES, storyPath } from '../research/filing-stories.mjs';
import { xmlEscape } from './catalyst-evidence.mjs';
const originalNews = s => s.news===true && s.sources?.length>0 && s.title && s.answer && s.table?.rows?.length &&
  /^\d{4}-\d{2}-\d{2}$/.test(s.published) && Number.isFinite(Date.parse(s.published)) &&
  new Date(s.published).toISOString().slice(0,10)===s.published;
export function newsStories(now = Date.now(), stories = FILING_STORIES) {
  const today = new Date(now).toISOString().slice(0,10);
  const yesterday = new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  // Date-only editorial records use today's or yesterday's real publication date, not fabricated timestamps.
  return stories.filter(s=>originalNews(s) && (s.published===today||s.published===yesterday));
}
export function newsSitemapXml(canonical, siteName, now=Date.now(), stories=FILING_STORIES) {
  const recent=newsStories(now,stories);
  const today=new Date(now).toISOString().slice(0,10);
  // Google permits older URLs in a news sitemap if their news metadata is removed.
  // Keep the most recent original story as a plain URL during quiet periods.
  const older=stories.filter(s=>originalNews(s)&&s.published<today)
    .sort((a,b)=>b.published.localeCompare(a.published)||a.slug.localeCompare(b.slug));
  const entries=recent.length?recent:older.slice(0,1);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'+
    entries.map(s=>'<url><loc>'+xmlEscape(canonical(storyPath(s)))+'</loc>'+
      (recent.length?'<news:news><news:publication><news:name>'+xmlEscape(siteName)+'</news:name><news:language>en</news:language></news:publication><news:publication_date>'+s.published+'</news:publication_date><news:title>'+xmlEscape(s.title)+'</news:title></news:news>':
      '<lastmod>'+s.published+'</lastmod>')+'</url>').join('\n')+'</urlset>';
}
