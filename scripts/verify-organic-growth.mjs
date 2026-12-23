import assert from 'node:assert/strict';
import { tickerTitleMeta, tickerDescription } from '../src/lib/ticker-seo-meta.mjs';
import { canonical, INDEXABLE_ROUTES } from '../src/lib/seo.js';
import { FILING_STORIES, storyPath } from '../src/lib/research/filing-stories.mjs';
import { GET } from '../src/app/sitemap-research.xml/route.js';
import { GET as robots } from '../src/app/robots.txt/route.js';
import { llmsTxt, llmsFullTxt } from '../src/lib/llms-directory.mjs';

let count = 0;
const check = (condition, message) => { assert.ok(condition, message); console.log('ok', message); count++; };
for (const [symbol, companyName, exchange] of [
  ['CMG', 'Chipotle Mexican Grill Inc.', 'NYSE'],
  ['BABA', 'Alibaba Group Holding Ltd', 'NYSE'],
  ['MELI', 'MercadoLibre Inc.', 'NASDAQ'],
  ['CATO', 'The Cato Corporation', 'NYSE'],
  ['BH-A', 'Biglari Holdings Inc.', 'NYSE'],
  ['CHGG', 'Chegg, Inc.', 'NYSE'],
  ['AXXA', 'Exxe Group Inc.', null],
  ['ABNB', 'Airbnb, Inc.', 'NASDAQ'],
  ['SNSC', 'SunScout Holding Ltd', 'NYSE'],
  ['RKLB', 'Rocket Lab Corp', 'NASDAQ'],
]) {
  // Synthetic coverage exercises formatting for the measured cohort, not claims about live data.
  const view = { symbol, identity: { companyName, exchange }, coverage: { market: 1, performance: 5, fundamentals: 1, insiders: 2, filings: 1 } };
  const title = tickerTitleMeta(view);
  const desc = tickerDescription(view);
  check(title.text.includes(symbol) && title.text.includes('Stock Research'), symbol + ' truthful stock research title');
  check(title.text.length + (title.absolute ? 0 : ' · CatalystPit'.length) <= 62, symbol + ' title fits budget');
  check(desc.includes('last close') && desc.includes('SEC financials') && desc.length <= 158, symbol + ' coverage-backed description');
  check(!desc.includes('congressional') && !desc.includes('13F') && !desc.includes('real-time'), symbol + ' no absent sources or live-price promise');
  const sparse = { ...view, coverage: { market: 1 } };
  check(!tickerTitleMeta(sparse).text.includes('Stock Research') && !tickerDescription(sparse).includes('SEC financials'), symbol + ' sparse coverage falls back');
  const history = { ...view, coverage: { market: 1, performance: 5 } };
  check(tickerTitleMeta(history).text.includes('Stock Price & Performance') && !tickerDescription(history).includes('SEC financials'), symbol + ' price-only history has a truthful title');
  const shorts = { ...view, coverage: { market: 1, shortInterest: 1 } };
  check(tickerDescription(shorts).includes('reported short interest') && !tickerDescription(shorts).includes('SEC financials'), symbol + ' short interest only when present');
}
const unchanged = { symbol: 'ZZZ', identity: { companyName: 'Example Inc.', exchange: 'NYSE' }, coverage: { market: 1, insiders: 5 } };
check(!tickerTitleMeta(unchanged).text.includes('Stock Research'), 'pilot does not rewrite unrelated symbols');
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
for (const path of ['/sitemap.xml', '/sitemap-insiders.xml', '/sitemap-research.xml']) {
  check(rob.includes('Sitemap: ' + canonical(path)), path + ' advertised to crawlers');
}
for (const path of ['/api/', '/account', '/settings/', '/watchlist', '/portfolio', '/admin', '/sign-in', '/sign-up', '/u/', '/go/']) {
  check(rob.includes('Disallow: ' + path + '\n'), path + ' remains protected from crawling');
}
check(rob.includes('User-Agent: *\nAllow: /\n'), 'public pages accessible to search and AI crawlers');
for (const [name, directory] of [['llms.txt', llmsTxt()], ['llms-full.txt', llmsFullTxt({})]]) {
  check(directory.includes(canonical('/sitemap-research.xml')) && directory.includes(canonical('/research/feed.xml')), name + ' lists research indexes');
}
console.log(count + ' organic growth checks passed.');
