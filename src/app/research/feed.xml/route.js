import { canonical } from '../../../lib/seo.js';
import { FILING_STORIES, storyPath } from '../../../lib/research/filing-stories.mjs';

export const dynamic = 'force-static';

// Newest first. Only published research belongs here, never live member data.
const stories = [
  ...FILING_STORIES.map(story => [storyPath(story), story.title, story.description, story.published]),
  ['/research/hershey-trust-share-conversion-december-2026', 'Hershey Trust converted 2 million shares while selling HSY', 'Two filings explain why the direct common balance rose by 1.97 million shares during three days of sales.'],
  ['/research/berkshire-delta-december-2026', 'Berkshire bought $308.4 million of Delta stock', 'Friday accounted for 63.7% of the three days of purchases reported in the December 18 Form 4.'],
];

const xml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function GET() {
  const items = stories.map(([path, title, summary, published]) => {
    const url = xml(canonical(path));
    const pubDate = published ? `<dc:date>${xml(published)}</dc:date>` : '';
    return `<item><title>${xml(title)}</title><link>${url}</link><guid>${url}</guid><description>${xml(summary)}</description>${pubDate}</item>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
<title>Catalyst Pit Research</title><link>${xml(canonical('/research'))}</link>
<atom:link href="${xml(canonical('/research/feed.xml'))}" rel="self" type="application/rss+xml"/>
<description>Original research and evidence guides on SEC filings, congressional disclosures and changes in ownership.</description>
<language>en-US</language>${items.join('\n')}
</channel></rss>`, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}

