import assert from 'node:assert/strict';
import { tickerTitleMeta, tickerDescription } from '../src/lib/ticker-seo-meta.mjs';
import { canonical, INDEXABLE_ROUTES } from '../src/lib/seo.js';
import { FILING_STORIES, storyPath } from '../src/lib/research/filing-stories.mjs';
import { GET } from '../src/app/sitemap-research.xml/route.js';
import { GET as robots } from '../src/app/robots.txt/route.js';
import { llmsTxt, llmsFullTxt } from '../src/lib/llms-directory.mjs';
import { buildEligibility, isIndexableTicker } from '../src/lib/ticker-seo-view.mjs';
import { recentCatalystRows, catalystSitemapXml } from '../src/lib/seo/catalyst-discovery.mjs';
import { changedTickerUrls, submitUrls } from '../src/lib/seo/indexnow.mjs';

let count = 0;
const check = (condition, message) => { assert.ok(condition, message); console.log('ok', message); count++; };
// Synthetic universe exceeds the ~7,000-stock target. Names/symbols are invented, not claims of
// live market coverage. Every ticker independently acquires news, filings or other research.
const n = 7000;
const evidence = [
  ['news', 'News', 'market news'],
  ['filings', 'SEC Filings', 'SEC filings'],
  ['insiders', 'Insider Trades', 'Form 4 insider trades'],
  ['congress', 'Congress Trades', 'congressional trades'],
  ['institutions', 'Institutional Holdings', '13F institutional ownership'],
  ['fundamentals', 'Financials', 'SEC financials'],
  ['shortInterest', 'Short Interest', 'reported short interest'],
];
const universe = Array.from({ length: n }, (_, i) => 'X' + i.toString(36).toUpperCase());
let titles = 0, descriptions = 0, newsEligible = 0, sparse = 0;
const lastModified = new Map();
for (const [i, symbol] of universe.entries()) {
  const identity = { companyName: 'Example ' + i + ' Inc.', exchange: 'NYSE', assetType: 'Stock' };
  const [key, heading, wording] = evidence[i % evidence.length];
  // Half of these pages have no price/market row at all.
  const view = { symbol, identity, coverage: { [key]: key === 'institutions' ? 20 : 1, ...(i % 2 ? { market: 1, performance: 5 } : {}) } };
  const title = tickerTitleMeta(view);
  const desc = tickerDescription(view);
  assert.ok(title.text.includes(symbol) && title.text.includes(heading), title.text);
  assert.ok(title.text.includes('Stock Research') || title.text.includes(heading), title.text);
  assert.ok(title.text.length + (title.absolute ? 0 : ' · CatalystPit'.length) <= 62);
  titles++;
  assert.ok(desc.includes(symbol) && desc.includes(wording) && desc.length <= 158, desc);
  for (const [other, , absentWording] of evidence) if (other !== key) assert.ok(!desc.includes(absentWording), desc);
  assert.ok(!/real.time|live price/i.test(desc));
  assert.equal(desc.includes('last close'), i % 2 === 1);
  descriptions++;
  // Fresh news always qualifies. The new policy also qualifies an affirmatively named and
  // classified equity overview; a quote alone without the verified equity identity still cannot.
  const freshNews = { symbol, identity, coverage: { news: 1 } };
  assert.ok(isIndexableTicker(buildEligibility(freshNews)));
  assert.ok(tickerTitleMeta(freshNews).text.includes('News'));
  assert.ok(tickerDescription(freshNews).includes('market news'));
  newsEligible++;
  lastModified.set(symbol, i % 2 ? '2026-12-23' : '2026-12-22');
  const quoteOnly = { symbol, identity, coverage: { market: 1 } };
  assert.ok(isIndexableTicker(buildEligibility(quoteOnly)));
  assert.ok(!isIndexableTicker(buildEligibility({...quoteOnly,identity:{...identity,assetType:null}})));
  assert.ok(!tickerTitleMeta(quoteOnly).text.includes('Research'));
  assert.ok(!tickerDescription(quoteOnly).includes('SEC financials'));
  const performance = { ...quoteOnly, coverage: { market: 1, performance: 5 } };
  assert.ok(tickerTitleMeta(performance).text.includes('Stock Price & Performance'));
  sparse++;
}
check(titles === n, n + ' arbitrary stock ticker titles use actual research coverage; no allowlist');
check(descriptions === n, n + ' descriptions contain only actual public datasets and fit budget');
check(newsEligible === n, n + ' arbitrary tickers become eligible with a news item even with no market row');
check(sparse === n, n + ' named stock profiles qualify while unclassified quote-only pages do not fabricate research or bypass indexability');
for (const assetType of ['ETF', 'Warrant', null]) {
  const view = { symbol: 'TEST', identity: { companyName: 'Example Fund', assetType }, coverage: { news: 1 } };
  const title = tickerTitleMeta(view).text;
  check(!title.includes('Stock') && !tickerDescription(view).includes('stock'), 'no false common-stock classification: ' + assetType);
  check(title.includes('News') && (assetType !== 'ETF' || title.includes('ETF Research')), 'verified asset label and actual news: ' + assetType);
}
const now = Date.parse('2026-12-23T15:00:00Z');
const recent = recentCatalystRows(lastModified, { eligibleSymbols: universe, now });
check(recent.length === n && new Set(recent.map(r => r.symbol)).size === n, 'recent sitemap can cover all 7,000 changed eligible symbols without a fixed ceiling');
check(recent[0].date === '2026-12-23' && recent.at(-1).date === '2026-12-22', 'recent catalysts ordered newest first');
const input = new Map([
  ['FRESH', '2026-12-23'], ['OLD', '2026-12-01'], ['BRK-B', '2026-12-23'],
  ['BRK.B', '2026-12-22'], ['NEWER', '2026-12-22'], ['FUTURE', '2099-01-01'],
  ['UNKNOWN', '2026-12-23'], ['INVALID.', '2026-12-23'], ['BADDATE', '2026-12-32'],
  ['NOTREADY', '2026-12-23'], ['EMPTY', null],
]);
const eligibleSymbols = ['FRESH', 'OLD', 'BRK.B', 'BRK-B', 'NEWER', 'FUTURE', 'BADDATE', 'INVALID.', 'EMPTY'];
const rows = recentCatalystRows(input, { eligibleSymbols, now });
check(rows.map(r => r.symbol).join(',') === 'BRK.B,FRESH,NEWER', 'recent index rejects old, future, invalid, alias and ineligible rows; retains newest alias event on canonical security');
check(recentCatalystRows(input, { eligibleSymbols: [], now }).length === 0, 'empty eligibility set does not advertise unverified pages');
const discoveryXml = catalystSitemapXml(rows, canonical);
check(discoveryXml.includes('<loc>' + canonical('/ticker/FRESH') + '</loc><lastmod>2026-12-23</lastmod>'), 'fresh sitemap uses actual event date');
check(!discoveryXml.includes('BRK-B') && !discoveryXml.includes('NOTREADY'), 'fresh sitemap only advertises canonical eligible URLs');
const submissions = changedTickerUrls(input, { eligibleSymbols, now });
check(submissions.join(',') === rows.map(r => canonical(r.path)).join(','), 'IndexNow and discovery sitemap use the same eligibility and canonical rules');
check(changedTickerUrls(new Map([['ZZZ', '2026-12-23'], ['AAA', '2026-12-22']]), { now }).at(0).endsWith('/ZZZ'), 'daily IndexNow cap prioritizes newest events instead of alphabet');
const dry = await submitUrls(submissions, { dry: true, cap: 2, fetchImpl: () => { throw new Error('fixture must not submit'); } });
check(dry.submitted === 2 && dry.capped === 1 && dry.ok, 'existing notification cap and overflow reporting preserved without making network requests');
const response = GET(), body = await response.text();
const urls = [...body.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
check(response.headers.get('content-type').includes('application/xml'), 'research sitemap is XML');
check(urls.length > 15 && urls.length < 100 && new Set(urls).size === urls.length, 'focused unique sitemap');
check(urls.every(url => INDEXABLE_ROUTES.some(({ path }) => canonical(path) === url)), 'research sitemap is a subset of canonical public URLs');
check(!urls.some(url => /\/(account|watchlist|portfolio|sign-in|admin)(\/|$)/.test(url)), 'no authenticated routes in focused sitemap');
for (const path of ['/scan', '/screener', '/fear-greed', '/markets']) {
  check(urls.includes(canonical(path)), path + ' prioritized in public research sitemap');
}
for (const story of FILING_STORIES) {
  check(body.includes('<loc>' + canonical(storyPath(story)) + '</loc><lastmod>' + story.published + '</lastmod>'), story.slug + ' real publication date in sitemap');
}
const rob = await robots().text();
for (const path of ['/sitemap.xml', '/sitemap-insiders.xml', '/sitemap-research.xml', '/sitemap-catalysts.xml', '/sitemap-events.xml', '/sitemap-news.xml']) {
  check(rob.includes('Sitemap: ' + canonical(path)), path + ' advertised to crawlers');
}
for (const path of ['/api/', '/account', '/settings/', '/watchlist', '/portfolio', '/admin', '/sign-in', '/sign-up', '/u/', '/go/']) {
  check(rob.includes('Disallow: ' + path + '\n'), path + ' remains protected from crawling');
}
check(rob.includes('User-Agent: *\nAllow: /\n'), 'public pages accessible to search and AI crawlers');
for (const [name, directory] of [['llms.txt', llmsTxt()], ['llms-full.txt', llmsFullTxt({})]]) {
  check(directory.includes(canonical('/sitemap-catalysts.xml')) && directory.includes(canonical('/sitemap-research.xml')) && directory.includes(canonical('/research/feed.xml')), name + ' lists research indexes');
}
console.log(count + ' organic growth checks passed.');

