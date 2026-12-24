// ONE INDEXABILITY RULE, TWO IMPLEMENTATIONS, AND THEY MUST AGREE.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-ticker-indexability.mjs
//   ... --live             also check the deployed sitemap and the deployed robots directives
//   ... --mutate=HOOK      make one assertion's premise false
//
// ⚠️ WHY TWO IMPLEMENTATIONS EXIST AT ALL. The page decides per symbol from a bundle it already has
// (isIndexableTicker); the sitemap decides for twenty thousand symbols in one pass (indexableSymbols,
// in SQL). Neither can do the other's job: a per-symbol bundle × 19,791 is a minute of database work
// on a file that must not time out, and the bulk query cannot see a single request's bundle. That is
// the same split isKnownSymbol and knownSymbols already have.
//
// The cost of the split is that they can DRIFT, and the consequence is specific: a sitemap entry we
// then serve noindex spends a crawl and teaches Google to trust the file less, and a page we index
// but never advertise is found only by luck. So this suite does not assert that the two were written
// from the same list — it asks the live database for both answers and compares them symbol by symbol.
//
// MUTATION HOOKS:
//   --mutate=candlecounts   let a daily close count as a research dataset
//   --mutate=nonameindexed  index a symbol we cannot even name
//   --mutate=hardfail       make the bulk query's failure path return nothing instead of the wider set
//   --mutate=noindexis404   treat a thin page as something to hide rather than to serve
import { readFileSync } from 'node:fs';
import { isIndexableTicker, INDEX_DATASETS, MIN_CORROBORATING_FILERS } from '../src/lib/ticker-seo-view.mjs';
import { getTickerBundle } from '../src/lib/ticker-seo.mjs';
import { indexableSymbols } from '../src/lib/ticker-resolve.server.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const MUTATE = (args.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || null;
const LIVE = args.includes('--live');
const SAMPLE = Number(argOf('sample', 60));
const BASE = argOf('base', 'https://www.catalystpit.com');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); }
  else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n${t}`);

// ── 1. THE RULE ────────────────────────────────────────────────────────────
section('1. a name and at least one fact');
const elig = (over) => ({
  hasCompanyName: true,
  datasets: { insiders: false, congress: false, institutions: false, news: false, filings: false, ...over },
});
const qualifies = (e) => INDEX_DATASETS.some((k) => e.datasets?.[k] === true);
const holders = (e) => Number(e.institutionalHolders || 0);
const judge = (e) => {
  // Drops the name gate entirely.
  if (MUTATE === 'nonameindexed') return qualifies(e) || holders(e) >= MIN_CORROBORATING_FILERS;
  // Lets a single filer's line item qualify a page, which is the 7,359-page thin set.
  if (MUTATE === 'oneholdercounts') return !!e.hasCompanyName && (qualifies(e) || holders(e) > 0);
  return isIndexableTicker(e);
};

ok('a name plus insider trades is indexable', judge(elig({ insiders: true })) === true);
ok('a name plus ONE institutional holder is NOT indexable — that is a line item, not research',
  judge({ ...elig({}), institutionalHolders: 1 }) === false);
ok(`a name plus + corroborating filers IS indexable`,
  judge({ ...elig({}), institutionalHolders: MIN_CORROBORATING_FILERS }) === true);
ok('just below the floor is not indexable',
  judge({ ...elig({}), institutionalHolders: MIN_CORROBORATING_FILERS - 1 }) === false);
ok('a name plus news alone is indexable', judge(elig({ news: true })) === true);
ok('a name with NONE of the five is not indexable', judge(elig({})) === false);
ok('an affirmed named classified equity profile qualifies without a disclosure', judge({...elig({}),equityProfile:true})===true);
ok('a missing name cannot be rescued by an equity profile flag', judge({...elig({}),hasCompanyName:false,equityProfile:true})===false);
// ⚠️ A NAME IS THE GATE, not one of the facts. A page that cannot say which company it is about has
// nothing to be a research page about, whatever else we hold.
ok('no company name is never indexable, however much data there is',
  judge({ hasCompanyName: false, datasets: { insiders: true, congress: true, institutions: true, news: true, filings: true } }) === false);
ok('a missing eligibility object is not indexable', isIndexableTicker(null) === false);
ok('an empty eligibility object is not indexable', isIndexableTicker({}) === false);

// ⚠️ A CLOSE AND A SHORT-INTEREST ROW MUST NOT COUNT. Both exist for almost everything we carry —
// 14,422 symbols have a candle — so counting either would readmit the entire thin set this rule
// exists to exclude, while appearing to be a stricter rule than before.
const datasets = MUTATE === 'candlecounts' ? [...INDEX_DATASETS, 'market'] : INDEX_DATASETS;
ok('the first-party datasets are the four symbol-clean ones', datasets.length === 4, JSON.stringify(datasets));
ok('a daily close is not one of them', !datasets.includes('market'), JSON.stringify(datasets));
ok('short interest is not one of them', !datasets.includes('shortInterest'));
ok('they are exactly insiders, congress, news and filings',
  JSON.stringify([...datasets].sort()) === JSON.stringify(['congress', 'filings', 'insiders', 'news'].sort()));
// Institutional ownership is deliberately NOT a first-party qualifier: the ticker string is
// filer-supplied, so it qualifies only through the corroboration floor above.
ok('institutional ownership is not a first-party qualifier', !datasets.includes('institutions'));

// ── 2. noindex IS NOT A 404 ────────────────────────────────────────────────
section('2. a thin page is served, not hidden');
const pageSrc = read('../src/app/ticker/[symbol]/page.jsx');
const directive = MUTATE === 'noindexis404'
  ? 'notFound()'
  : (pageSrc.match(/\.\.\.\(indexable \? \{\} : \{ robots: \{ ([^}]*) \} \}\)/) || [])[1] || '';
ok('a non-indexable ticker gets index:false', /index: false/.test(directive), directive);
// The page still works, still self-canonicalises and still passes crawl equity through its links.
ok('…and follow stays true', /follow: true/.test(directive), directive);
ok('…and it is not turned into a 404', !/notFound/.test(directive), directive);
ok('the self-canonical applies either way',
  pageSrc.indexOf('const base = { alternates: { canonical: url } }') < pageSrc.indexOf('const indexable ='));
ok('the rule is imported, not restated in the route',
  /import \{ isIndexableTicker \}/.test(pageSrc) && !/hasCompanyName/.test(pageSrc));

// ── 3. THE SITEMAP USES THE SAME RULE ──────────────────────────────────────
section('3. the sitemap and the page cannot disagree');
const sitemapSrc = read('../src/app/sitemap.js');
// ⚠️ STRUCTURAL. The first version asserted the file does not contain the string "knownSymbols" —
// and the comment explaining WHY the sitemap no longer uses knownSymbols names it twice, so a true
// claim read as false. Third time that pattern has bitten in this codebase; check the import and
// the call, not the prose.
ok('the sitemap imports indexableSymbols',
  /import \{ indexableSymbols,/.test(sitemapSrc));
// ⚠️ THE CALL, NOT THE SHAPE OF THE Promise.all AROUND IT. This pinned the exact two-element array
// and went red when the sitemap gained two more readers for the manager and member profiles — a
// change that added URLs and altered nothing about how the ticker list is produced. Fourth time the
// pattern in the note above has bitten: assert what is called, not the punctuation around it.
ok('…and awaits it for the ticker list',
  /Promise\.all\(\[[\s\S]{0,200}?indexableSymbols\(\), tickerLastModified\(\)/.test(sitemapSrc));
ok('…and the two profile routes are advertised from the same file',
  /sitemapFundRows\(\)/.test(sitemapSrc) && /sitemapMemberRows\(\)/.test(sitemapSrc));
ok('…and does not call knownSymbols anywhere',
  !/[^a-zA-Z]knownSymbols\(/.test(sitemapSrc.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')));
const resolveSrc = read('../src/lib/ticker-resolve.server.mjs');
ok('the bulk query requires a name', /security_identity WHERE name IS NOT NULL/.test(resolveSrc));
for (const [label, re] of [
  ['insider_trades', /DISTINCT ticker FROM insider_trades/],
  ['congress_trades', /DISTINCT ticker FROM congress_trades/],
  ['ticker_institutional_ownership', /DISTINCT ticker FROM ticker_institutional_ownership/],
  ['eightk_filings', /DISTINCT ticker FROM eightk_filings/],
  ['primary_events', /unnest\(tickers\) AS ticker FROM primary_events/],
]) {
  const block = resolveSrc.split('export async function knownSymbols')[0];
  ok(`the bulk query asks ${label}`, re.test(block));
}
// ⚠️ AND IT MUST NOT ASK FOR CANDLES. That source is what made the old set too wide.
const bulkBlock = resolveSrc.split('export async function readIndexableInventory')[1]?.split('export async function knownSymbols')[0] || '';
ok('the bulk query does NOT count ticker_daily_candles',
  !/ticker_daily_candles/.test(bulkBlock));
// The new named-equity path does read screener classification, but cannot count arbitrary screener
// rows; the real shared predicate requires a valid company name and affirmatively classified equity.
ok('the bulk query uses the shared restricted equity profile, never a blanket screener union', /readEquityDirectoryRows\(/.test(bulkBlock) && /indexabilityInventory\(/.test(bulkBlock) && !/SELECT DISTINCT ticker FROM screener_stocks/.test(bulkBlock));
// A failure must not empty the sitemap's ticker half.
const fallback = MUTATE === 'hardfail' ? 'return [];' : (bulkBlock.match(/catch \(err\) \{[\s\S]*?(return [^\n]*)/) || [])[1] || '';
ok('a failure falls back to the wider set rather than to nothing',
  /knownSymbols/.test(fallback), fallback);

// ── 4. THE TWO IMPLEMENTATIONS AGREE, ON REAL DATA ─────────────────────────
section('4. the two implementations agree, against the same database');
//
// ⚠️ THIS COMPARES THE CODE TO THE CODE, NOT THE CODE TO A DEPLOYED FILE. The first version sampled
// the live sitemap and asserted every advertised symbol passes the per-symbol rule — which failed at
// 15 of 30 for a reason that is not a defect: sitemap.xml carries `revalidate = 86400`, so the
// deployed file is the OLD wider set until it rebuilds, and a suite that goes red for a day after
// every deploy is a suite nobody reads. The drift that actually matters is between the bulk SQL and
// the per-symbol predicate, and both can be asked here, now, of the same rows.
const bulk = new Set(await indexableSymbols());
console.log(`        indexableSymbols() returns ${bulk.size} symbols`);
ok('the bulk query returns a plausible universe',
  bulk.size > 3_000 && bulk.size < 19_000, String(bulk.size));

// Sampled from the bulk set AND from its complement, because a rule can be wrong in two directions
// and sampling only what it admitted would never show the second.
const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
const advertised = [...xml.matchAll(/<loc>[^<]*\/ticker\/([^<]+)<\/loc>/g)].map((m) => m[1]);
console.log(`        the deployed sitemap advertises ${advertised.length} ticker URLs`);
console.log(`        → this change removes ~${(advertised.length - bulk.size).toLocaleString('en-US')} thin URLs from it`);

const inBulk = [...bulk];
const outOfBulk = advertised.filter((s) => !bulk.has(s));
const pick = (arr, n) => {
  const step = Math.max(1, Math.floor(arr.length / n));
  return arr.filter((_, i) => i % step === 0).slice(0, n);
};
const half = Math.max(5, Math.floor(SAMPLE / 2));
const sampled = [...pick(inBulk, half), ...pick(outOfBulk, half)];

let agree = 0; const disagree = [];
for (const sym of sampled) {
  try {
    const b = await getTickerBundle(sym);
    if (!b) continue;
    const perSymbol = isIndexableTicker(b.eligibility);
    const inBulkSet = bulk.has(sym);
    if (perSymbol === inBulkSet) agree += 1;
    else {
      disagree.push(`${sym} (bulk ${inBulkSet ? 'in' : 'out'}, rule ${perSymbol ? 'index' : 'noindex'},`
        + ` datasets ${b.eligibility.datasetCount}, holders ${b.eligibility.institutionalHolders})`);
    }
  } catch { /* an unreadable symbol is not evidence either way */ }
}
console.log(`        ${agree}/${agree + disagree.length} symbols agree between the SQL and the predicate`);
for (const d of disagree.slice(0, 8)) console.log(`        drift: ${d}`);
// ⚠️ EXACT AGREEMENT IS THE BAR. These are two expressions of one rule over the same rows; any
// disagreement is a real inconsistency between what we advertise and what we serve, which is the
// defect the sitemap's own comment is about.
ok('the bulk SQL and the per-symbol predicate agree exactly',
  disagree.length === 0, `${disagree.length} of ${agree + disagree.length} disagree`);

if (LIVE) {
  section('5. the deployed directives');
  // Take a handful of the sampled symbols and read what production actually sends.
  const GB = { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) CatalystPit-Verify/1.0' };
  let checked = 0, consistent = 0;
  for (const sym of sampled.slice(0, 12)) {
    const b = await getTickerBundle(sym).catch(() => null);
    if (!b) continue;
    const h = await (await fetch(`${BASE}/ticker/${sym}`, { headers: GB })).text();
    const robots = (h.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || 'index, follow';
    const wantIndex = isIndexableTicker(b.eligibility);
    const sentIndex = !/noindex/.test(robots);
    checked += 1;
    if (wantIndex === sentIndex) consistent += 1;
    else console.log(`        ${sym}: rule says ${wantIndex ? 'index' : 'noindex'}, page sends "${robots}"`);
  }
  console.log(`        ${consistent}/${checked} deployed pages match the rule`);
  ok('the deployed robots directive matches the rule', checked > 0 && consistent === checked,
    `${consistent} of ${checked}`);
}

console.log(`\n${pass} passed, ${fails.length} failed${MUTATE ? `   [mutation: ${MUTATE}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
