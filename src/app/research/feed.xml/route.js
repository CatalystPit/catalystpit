import { canonical } from '../../../lib/seo';

export const dynamic = 'force-static';

// Newest first. Only published research belongs here, never live member data.
const stories = [
  ['/research/filing-challenge', 'Can you read an insider trade?', 'Three quick questions on Sysco, Delta and Hershey. Check your answers against the filings and share your score.'],
  ['/research', 'How to read SEC Form 4', 'Learn when a reported sale can be private, how to add up a day’s trades and what a conversion does to share counts.'],
  ['/research/hershey-trust-share-conversion-december-2026', 'Hershey Trust converted 2 million shares while selling HSY', 'Two filings explain why the direct common balance rose by 1.97 million shares during three days of sales.'],
  ['/research/berkshire-delta-december-2026', 'Berkshire bought $308.4 million of Delta stock', 'Friday accounted for 63.7% of the three days of purchases reported in the December 18 Form 4.'],
];

const xml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function GET() {
  const items = stories.map(([path, title, summary]) => {
    const url = xml(canonical(path));
    return `<item><title>${xml(title)}</title><link>${url}</link><guid>${url}</guid><description>${xml(summary)}</description></item>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Catalyst Pit Research</title><link>${xml(canonical('/'))}</link>
<atom:link href="${xml(canonical('/research/feed.xml'))}" rel="self" type="application/rss+xml"/>
<description>Original research on SEC filings and changes in ownership.</description>
<language>en-US</language>${items.join('\n')}
</channel></rss>`, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
