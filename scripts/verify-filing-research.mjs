import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FILING_STORIES, BORR_PURCHASES, STRATEGY_ALLOCATIONS, storyPath, storyArticleSchema } from '../src/lib/research/filing-stories.mjs';
import { canonical, INDEXABLE_ROUTES, SITE_NAME, pageMeta } from '../src/lib/seo.js';
import { llmsTxt, llmsFullTxt, ROOM_SUMMARY } from '../src/lib/llms-directory.mjs';
import { GET } from '../src/app/research/feed.xml/route.js';

let checks = 0;
function check(label, predicate) {
  assert.ok(predicate, label);
  console.log('ok', label);
  checks++;
}

const paths = FILING_STORIES.map(storyPath);
check('distinct story slugs', new Set(paths).size === FILING_STORIES.length);
check('all four substantive stories are registered', paths.length >= 4);
check('BORR disclosed purchases total one million shares', BORR_PURCHASES.reduce((a, r) => a + r.shares, 0) === 1000000);
check('BORR exact prices reconcile to $4,587,100 for the two purchases',
  BORR_PURCHASES.reduce((a, r) => a + r.shares * r.priceTenThousandths / 10000, 0) === 4587100);
check('STRC, bitcoin and cash allocations reconcile to the filed $629.5M', STRATEGY_ALLOCATIONS.reduce((a, [, n]) => a + n, 0) === 6295);
const borr = FILING_STORIES.find(s => s.slug.startsWith('borr-'));
check('BORR displayed answer and rows preserve exact source-derived values', borr.answer.includes('$4,587,100')
  && borr.table.rows[0].includes('$2,087,850') && borr.table.rows[1].includes('$2,499,250'));
const mstr = FILING_STORIES.find(s => s.slug.startsWith('strategy-'));
check('MSTR allocation percentages match the filed amounts', mstr.table.rows.map(row => row[2]).join(',') === '52.2%,10.8%,37.0%');
const rss = GET();
const feed = await rss.text();
check('RSS has XML content type', rss.headers.get('content-type').includes('application/rss+xml'));
check('RSS channel links to research, not homepage', feed.includes('<link>' + canonical('/research') + '</link>'));
const short = llmsTxt(), full = llmsFullTxt({});
for (const story of FILING_STORIES) {
  const path = storyPath(story);
  const url = canonical(path);
  const key = story.slug;
  check(key + ': concrete route file exists', existsSync(fileURLToPath(new URL('../src/app' + path + '/page.jsx', import.meta.url))));
  check(key + ': sitemap contains exactly one URL', INDEXABLE_ROUTES.filter(route => route.path === path).length === 1);
  check(key + ': exact machine-readable description', ROOM_SUMMARY[path] === story.description && short.includes(url) && full.includes(url));
  check(key + ': RSS includes the canonical article', feed.includes('<guid>' + url + '</guid>'));
  const metadata = pageMeta({ title: story.title, description: story.description, path, ogType: 'article' });
  check(key + ': correct self-canonical and article metadata', metadata.alternates.canonical === url
    && metadata.openGraph.url === url && metadata.title === story.title && metadata.openGraph.type === 'article');
  const schema = storyArticleSchema(story, canonical, SITE_NAME);
  check(key + ': Article schema matches visible story and sources exactly', schema.headline === story.title
    && schema.datePublished === story.published && schema.mainEntityOfPage === url
    && JSON.stringify(schema.citation) === JSON.stringify(story.sources.map(([, href]) => href)));
  check(key + ': substantive public answer and evidence', story.answer.length > 150 && story.sections.length >= 3
    && story.table.rows.length >= 2 && story.table.rows.every(row => row.length === story.table.headings.length)
    && story.method.length > 100 && story.sources.some(([, href]) => new URL(href).hostname === 'www.sec.gov'));
  check(key + ': primary source links are HTTPS and unique', story.sources.every(([, href]) => new URL(href).protocol === 'https:')
    && new Set(story.sources.map(([, href]) => href)).size === story.sources.length);
  check(key + ': links use existing public research paths', story.links.every(([, href]) => href.startsWith('/ticker/')
    || INDEXABLE_ROUTES.some(route => route.path === href)));
}
console.log(checks + ' filing research checks passed.');
