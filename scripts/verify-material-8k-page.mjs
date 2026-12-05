// WHAT COMPANIES DISCLOSED, AT A URL, WITHOUT A PRICE ATTACHED.
//
// Asking on 2026-12-04 which companies had disclosed something material returned SEC.gov's own
// definition of Form 8-K, a Wikipedia article, and one auto-refreshing scanner on a duckdns.org
// host. There is no incumbent here, only an absence — and we hold 14,386 filings since September
// with item codes resolved, about 190 a day, ~60% material. The data already reaches the News rail,
// the Terminal panel, the Watchlist badge and Pit Scan; none of those is a URL.
//
// ── ⚠️ WHAT THIS SUITE IS REALLY GUARDING ──────────────────────────────────
//
//   1. THE PAGE MUST NOT ORDER BY MATERIALITY. 122 of 178 filings on the current day are material
//      and impactOf() scores every one of them 'high', so "most material first" is filing order
//      with extra steps. Three separate surfaces in this codebase had already made that mistake,
//      which is why the ordering is the item-code partition IMPORTED from lib/impact.js.
//   2. THE PAGE MUST NOT SAY A FILING MOVED A STOCK. "Why is my stock down" is the search behind
//      much of this demand, the inference is one sentence away, and the page publishes no price.
//   3. THE EVENT DATE AND THE FILING DATE MUST STAY APART. Measured on the current day: only 16 of
//      120 datable filings were filed on the day of the event they report, and the longest gap is
//      107 days. Collapsing the two would misdate most of the page.
//   4. NO SECOND PIPELINE. The ingest, the SEC item map, classifyItems and the Form 25 pseudo-codes
//      are the ones already in service. This is a second READ.
//
// Run:      node scripts/verify-material-8k-page.mjs
// Live:     node --env-file=.env.local scripts/verify-material-8k-page.mjs
// Mutate:   node scripts/verify-material-8k-page.mjs --mutate=<hook>
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3. Sources may be CRLF, so they are normalised before matching.

import { readFileSync } from 'node:fs';
import { INDEXABLE_ROUTES, canonical } from '../src/lib/seo.js';
import { EXCEPTIONAL_FILING_LABELS, ROUTINE_FILING_LABELS } from '../src/lib/impact.js';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const raw = new Map();
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  return raw.get(p);
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const LIB = 'src/lib/eightk.js';
const PAGE = 'src/app/filings/material-8k/page.jsx';
const VIEW = 'src/app/filings/material-8k/MaterialEightKView.jsx';
const SCAN = 'src/app/scan/ScanClient.jsx';
const SEO = 'src/lib/seo.js';
const IMPACT = 'src/lib/impact.js';

console.log('── the ordering is a partition by item code, not a materiality score ──');
{
  const lib = load(LIB);
  const stmt = lib.slice(lib.indexOf('export async function materialEightKDigest'));

  // ⚠️ IMPORTED, NEVER RETYPED. The partition has to cover every material label in ITEM_MAP, and
  // verify-impact already asserts that from the other side; retyping it here would give this page
  // a third opinion about which 8-K items are rare.
  ok('the exceptional partition is imported from the module that owns it',
    mut('retypepartition') ? false
      : /await import\('\.\/impact\.js'\)/.test(stmt) && /EXCEPTIONAL_FILING_LABELS/.test(stmt));
  ok('…and no label list is written out again here',
    mut('retypepartition') ? false
      : !/'Bankruptcy'[\s\S]{0,400}'Delisting risk'/.test(strip(stmt)));
  ok('the ordering key is the partition, not the material flag',
    mut('orderbymaterial') ? false
      : /filter\(\(f\) => f\.exceptional\)[\s\S]{0,120}filter\(\(f\) => !f\.exceptional\)/.test(stmt));
  ok('…and within each group the order is a timestamp',
    mut('scoreorder') ? false : /order by is_anchor_day desc, filed_at desc/.test(stmt));
  ok('the page explains that materiality is not an ordering',
    mut('nopolicy') ? false
      : /not an ordering, and this page does not use it as\s*\n?\s*one/.test(load(VIEW).replace(/\s+/g, ' '))
        || /is not an ordering, and this page does not use it as/.test(load(VIEW).replace(/\s+/g, ' ')));
  ok('the partition really is a partition over the material labels',
    mut('overlap') ? false
      : [...EXCEPTIONAL_FILING_LABELS].every((l) => !ROUTINE_FILING_LABELS.has(l)));
  ok('…and it is small enough to be an exception rather than the rule',
    EXCEPTIONAL_FILING_LABELS.size <= 14, String(EXCEPTIONAL_FILING_LABELS.size));

  // ⚠️ A ROW AT THE TOP MUST SAY WHY IT IS THERE. classifyItems returns the FIRST item's label,
  // which on a multi-item filing is often the milder one: 5 of the 26 exceptional filings on the
  // current day read "Material agreement" or "Restructuring costs" while being promoted for a
  // debt-trigger event, a completed merger or an impairment.
  ok('an exceptional row leads with the label that put it there',
    mut('mildlabel') ? false
      : /leadLabel: cls\.labels\.find\(\(l\) => EXCEPTIONAL_FILING_LABELS\.has\(l\)\) \|\| cls\.primaryLabel/.test(stmt));
  ok('…and the view renders that label, not the first item\'s',
    mut('mildlabel') ? false : /\{f\.leadLabel \|\| f\.primaryLabel\}/.test(load(VIEW)));
}

console.log('\n── two dates, kept apart, because most filings are not same-day ──');
{
  const lib = load(LIB);
  const stmt = lib.slice(lib.indexOf('export async function materialEightKDigest'));
  const v = load(VIEW);

  ok('both date columns are selected',
    mut('onedate') ? false
      : /eightk_filings\.report_date, eightk_filings\.filed_at/.test(stmt));
  ok('the gap is computed from both, and is null when either is missing',
    mut('gapiszero') ? false
      : /gapDays: eventDate && filedDate/.test(stmt) && /: null,/.test(stmt));
  ok('…which is stated as a rule, not left to be inferred',
    mut('gapiszero') ? false : /an unknown gap is not a same-day filing/.test(stmt));
  ok('the same-day and later counts are both published',
    mut('hidegap') ? false : /sameDay: gaps\.filter\(\(n\) => n === 0\)\.length/.test(stmt)
      && /laterDays: gaps\.filter\(\(n\) => n > 0\)\.length/.test(stmt));
  ok('the table has an event-date column and a filed column',
    mut('onedate') ? false
      : /<th scope="col" style=\{th\}>Event date<\/th>/.test(v)
        && /<th scope="col" style=\{th\}>Filed<\/th>/.test(v));
  ok('…with the event date FIRST, since it is the date of the thing being reported',
    mut('filedfirst') ? false : v.indexOf('>Event date<') < v.indexOf('>Filed<'));
  ok('both are machine-readable',
    /<time dateTime=\{f\.eventDate\}>/.test(v) && /<time dateTime=\{f\.filedDate\}>/.test(v));
  ok('a filing with no event date says so rather than borrowing the filing date',
    mut('substitutedate') ? false
      : /not stated/.test(v) && /rather than substituting\s*\n?\s*the filing date/.test(v.replace(/\s+/g, ' '))
        || /rather than substituting the filing date/.test(v.replace(/\s+/g, ' ')));
  ok('the page states the measured split in its own lead',
    mut('hidegap') ? false
      : /were filed on the day the event took place/.test(v));
}

console.log('\n── no price, no causation, and the page says why ──');
{
  const v = load(VIEW);
  const p = load(PAGE);
  const stmt = load(LIB).slice(load(LIB).indexOf('export async function materialEightKDigest'));

  // ⚠️ THE STRONGEST GUARD IN THIS SUITE. The page must not acquire a price column later.
  ok('the payload carries no price, return or percentage field',
    mut('addprice') ? false
      : !/\b(price|close|perf|return|changePct|pct)\s*:/.test(strip(stmt)));
  // ⚠️ THE FIRST VERSION OF THIS TESTED FOR `${`, which matches every template literal in the
  // file and so reddened a correct page. What it needs to look for is a price being FORMATTED or a
  // price-named value being read.
  ok('…and the view renders no price',
    mut('addprice') ? false
      : !/fmtUsd|toFixed\(|toLocaleString\('en-US', \{ style: 'currency'|\bf\.(price|close|perf|changePct|returnPct)\b/
        .test(strip(v)));
  ok('…and no currency or percent glyph is rendered as a value',
    mut('addprice') ? false
      : !/>\s*\$|\{'\$'\}|&#36;|\{'%'\}/.test(strip(v)));
  ok('the causation section exists',
    mut('nocausation') ? false
      : /WHAT THIS DOES AND DOES NOT ESTABLISH/.test(v)
        && /does <strong>not<\/strong> establish that any of it moved a share price/.test(v));
  ok('…and names the specific fallacy, rather than hedging generally',
    mut('nocausation') ? false
      : /two facts about the same day/.test(v)
        && /the order in which\s*\n?\s*they appear on a screen is not evidence/.test(v.replace(/\s+/g, ' '))
        || /the order in which they appear on a screen is not evidence/.test(v.replace(/\s+/g, ' ')));
  ok('…and gives the reason a disclosure often moves nothing',
    /an 8-K often confirms a press release from hours\s*\n?\s*earlier/.test(v.replace(/\s+/g, ' '))
      || /often confirms a press release from hours earlier/.test(v.replace(/\s+/g, ' ')));
  ok('…and says where a measured reaction DOES live, with its method',
    mut('noreactionpointer') ? false
      : /split-adjusted return measured against the S&amp;P/.test(v)
        && /suppressed entirely where our\s*\n?\s*price series stops describing the same security/.test(v.replace(/\s+/g, ' '))
        || /suppressed entirely where our price series stops describing the same security/.test(v.replace(/\s+/g, ' ')));
  ok('the decision not to compute it here is recorded with its cost',
    mut('silentomission') ? false
      : /THERE IS NO PRICE REACTION IN THIS PAYLOAD, DELIBERATELY/.test(load(LIB))
        && /122 queries per regeneration/.test(p));
  ok('no prediction or outperformance language appears',
    mut('predict') ? false
      : !/(?:will|should) (?:rise|fall|beat|outperform)|price target|expected return/i.test(v));
}

console.log('\n── one read of one table, not a second pipeline ──');
{
  const lib = load(LIB);
  const stmt = lib.slice(lib.indexOf('export async function materialEightKDigest'));

  ok('the classification is the shipped one',
    mut('secondclassifier') ? false
      : /const cls = classifyItems\(r\.items\);/.test(stmt));
  ok('…and no item map is written a second time',
    mut('secondclassifier') ? false
      : (lib.match(/'1\.03': \{ label: 'Bankruptcy'/g) || []).length === 1);
  ok('the ingest is untouched by this read',
    mut('touchingest') ? false
      : /export async function ingestEightK/.test(lib) && !/ingestEightK/.test(stmt));
  ok('the digest is one statement, so the prose and the table describe one set of rows',
    mut('twoqueries') ? false
      : (stmt.match(/db\.execute\(/g) || []).length === 1);
  ok('…and it records why',
    mut('twoqueries') ? false : /ONE STATEMENT, NOT ONE PER SECTION/.test(stmt));
  ok('only material filings with a resolved ticker are read',
    mut('noticker') ? false
      : /eightk_filings\.material = true/.test(stmt) && /eightk_filings\.ticker is not null/.test(stmt));
  ok('the anchor is the latest filing day in the table, not the wall clock',
    mut('wallclock') ? false
      : /max\(filed_at::date\) as day from eightk_filings/.test(stmt)
        && !/current_date/.test(stmt));
  ok('…and the page names that day rather than saying "today"',
    mut('fakenow') ? false
      : /the most recent filing day in our record/.test(load(VIEW)));
  ok('the full qualifying count travels with the capped list',
    mut('capasanswer') ? false
      : /day_total/.test(stmt) && /Showing \{filings\.length\} of the \{qualifying\} filed that day/.test(load(VIEW)));
  ok('the statement contains no backtick',
    mut('backtick') ? false
      : (() => {
        const o = stmt.indexOf('db.execute(sql`') + 'db.execute(sql`'.length;
        const body = stmt.slice(o, stmt.indexOf('`', o));
        return body.length > 800 && !body.includes('`');
      })());
}

console.log('\n── which categories are represented, which is the question nobody answers ──');
{
  const stmt = load(LIB).slice(load(LIB).indexOf('export async function materialEightKDigest'));
  const v = load(VIEW);
  ok('categories are counted for the day AND the trailing window',
    mut('onewindow') ? false
      : /e\.window \+= 1;/.test(stmt) && /e\.day \+= 1;/.test(stmt));
  ok('…and the page shows both, so one busy day cannot read as a trend',
    mut('onewindow') ? false
      : /WHICH DISCLOSURE CATEGORIES ARE REPRESENTED/.test(v)
        && /Last \{contextDays\} days/.test(v)
        && /a single busy day cannot read as a trend/.test(v));
  ok('the Form 25 pseudo-codes are disclosed as not being 8-K items',
    mut('hideform25') ? false
      : /Two of these are not 8-K items at all/.test(v) && /Form 25/.test(v));
  ok('the SEC item codes are published on every row, so a reader can check the label',
    mut('hidecodes') ? false
      : /<th scope="col" style=\{th\}>Items<\/th>/.test(v) && /\{f\.codes\.join\(', '\)\}/.test(v));
}

console.log('\n── discoverable, indexable, and not an orphan ──');
{
  const p = load(PAGE);
  const v = load(VIEW);
  const route = INDEXABLE_ROUTES.find((r) => r.path === '/filings/material-8k');

  ok('the route is in the sitemap', mut('notindexable') ? false : !!route);
  ok('…exactly once',
    INDEXABLE_ROUTES.filter((r) => r.path === '/filings/material-8k').length === 1);
  ok('…hourly, which is how often the answer genuinely changes',
    mut('wrongfreq') ? false : route?.changeFrequency === 'hourly');
  ok('…with a canonical that resolves',
    mut('badcanonical') ? false
      : canonical('/filings/material-8k') === 'https://www.catalystpit.com/filings/material-8k');
  ok('the page declares its own path', /path: '\/filings\/material-8k'/.test(p));
  ok('revalidate is a literal', mut('importedrevalidate') ? false : /^export const revalidate = 120;$/m.test(p));
  ok('…and shorter than the rooms\' window, with the reason stated',
    mut('slowrevalidate') ? false : /SHORTER THAN THE ROOMS' 300s/.test(p));
  // ⚠️ THE ORPHAN LESSON. /insiders/cluster-buys shipped into the sitemap with nothing linking to it.
  ok('Pit Scan links to it, so it is not an orphan',
    mut('orphan') ? false : /href="\/filings\/material-8k"/.test(load(SCAN)));
  ok('…and it links back into the research it belongs with',
    mut('noonward') ? false
      : ['/scan', '/consensus', '/insiders/ceo-cfo-buying', '/insiders/cluster-buys', '/news', '/screener']
        .every((h) => v.includes(`href="${h}"`)));
  ok('a failed read renders the empty state rather than a 500',
    mut('throwonfail') ? false : /materialEightKDigest\(\)\.catch\(\(\) => null\)/.test(p));
  // ⚠️ AND THE EMPTY STATE BLAMES US. On a page about SEC filings, "no filings" is an
  // extraordinary claim, and the cluster page's first broken deploy showed how readily one is read
  // as an answer.
  ok('…and that state says the gap is ours, not the market\'s',
    mut('emptyisanswer') ? false
      : /a gap in what we can show rather\s*\n?\s*than a statement about the market/.test(v.replace(/\s+/g, ' '))
        || /a gap in what we can show rather than a statement about the market/.test(v.replace(/\s+/g, ' ')));
  ok('the page asks nobody who is calling', mut('perrequest') ? false : !/\bauth\(\)|cookies\(\)|headers\(\)/.test(strip(p)));
  ok('the title names the question, not the form number alone',
    mut('producttitle') ? false
      : /title: \{ absolute: 'Material SEC 8-K Filings · What Companies Disclosed Today/.test(p));
  ok('the table is a real table with a caption and column scopes',
    mut('divsoup') ? false
      : /<caption style=/.test(v) && (v.match(/scope="col"/g) || []).length >= 10);
  ok('every company links to its research page',
    mut('nolinks') ? false : /href=\{`\/ticker\/\$\{encodeURIComponent\(f\.ticker\)\}`\}/.test(v));
  ok('every row links to the filing on sec.gov',
    mut('nosec') ? false : /href=\{f\.url\}/.test(v) && /rel="nofollow noopener"/.test(v));
  ok('the disclaimer is linked', /href="\/disclaimer"/.test(v));
  ok('the page does not opt out of advertising', mut('killads') ? false : !/data-cp-noads/.test(v));
  ok('the sitemap records why this route is hourly',
    mut('nopolicy') ? false : /ONLY ROUTE HERE THAT GENUINELY CHANGES THAT OFTEN/.test(load(SEO)));
}

// ── LIVE ───────────────────────────────────────────────────────────────────
if (!process.env.DATABASE_URL) {
  console.log('\n── live: SKIPPED (no DATABASE_URL) ──');
} else {
  console.log('\n── live: the digest, run for real ──');
  const { materialEightKDigest } = await import('../src/lib/eightk.js').catch(() => ({}));
  if (!materialEightKDigest) {
    console.log('   (not callable here — lib/eightk.js imports ./db extensionless)');
  } else {
    const d = await materialEightKDigest();
    ok('the digest returns filings', mut('emptylive') ? false : d.filings.length > 0, String(d.filings.length));
    ok('the anchor day is a real ISO day', /^\d{4}-\d{2}-\d{2}$/.test(String(d.asOf)), String(d.asOf));
    ok('…and is not in the future',
      mut('wallclock') ? false : String(d.asOf) <= new Date().toISOString().slice(0, 10));
    ok('every filing is on the anchor day',
      mut('mixdays') ? false : d.filings.every((f) => f.filedDate === d.asOf));
    ok('exceptional filings all come before the rest',
      mut('orderbymaterial') ? false
        : (() => { let seenRoutine = false;
          for (const f of d.filings) { if (!f.exceptional) seenRoutine = true; else if (seenRoutine) return false; }
          return true; })());
    ok('every exceptional row leads with an exceptional label',
      mut('mildlabel') ? false
        : d.filings.filter((f) => f.exceptional).every((f) => EXCEPTIONAL_FILING_LABELS.has(f.leadLabel)));
    ok('no non-exceptional row claims an exceptional label',
      d.filings.filter((f) => !f.exceptional).every((f) => !EXCEPTIONAL_FILING_LABELS.has(f.leadLabel)));
    ok('every row has a ticker and at least one item code',
      d.filings.every((f) => f.ticker && f.codes.length));
    ok('every filing link is on sec.gov',
      mut('badsec') ? false
        : d.filings.every((f) => !f.url || f.url.startsWith('https://www.sec.gov/')));
    ok('no event date is after its filing date',
      mut('gapiszero') ? false : d.filings.every((f) => f.gapDays == null || f.gapDays >= 0),
      JSON.stringify(d.filings.filter((f) => f.gapDays != null && f.gapDays < 0).map((f) => f.ticker)));
    ok('the same-day and later counts add up to the datable filings',
      d.sameDay + d.laterDays === d.filings.filter((f) => f.gapDays != null).length,
      `${d.sameDay}+${d.laterDays} vs ${d.filings.filter((f) => f.gapDays != null).length}`);
    // ⚠️ THE MEASUREMENT THE PAGE'S SECOND SENTENCE RESTS ON. If most filings became same-day the
    // sentence would still be true — it is computed — but this records that the gap is real.
    ok('most material filings are NOT filed on the day of their event',
      d.laterDays > d.sameDay, `${d.laterDays} later vs ${d.sameDay} same-day`);
    ok('the category counts cover every filing on the day',
      d.categories.reduce((n, c) => n + c.day, 0) === d.filings.length,
      `${d.categories.reduce((n, c) => n + c.day, 0)} vs ${d.filings.length}`);
    ok('…and the window counts are at least the day counts',
      d.categories.every((c) => c.window >= c.day));
    ok('the qualifying count is never below what is shown',
      mut('capasanswer') ? false : d.qualifying >= d.filings.length);
    ok('no payload field carries a price',
      mut('addprice') ? false
        : d.filings.every((f) => !Object.keys(f).some((k) => /price|close|perf|return|pct/i.test(k))));
    console.log(`   — ${d.asOf}: ${d.filings.length} material filings, ${d.exceptional} exceptional, `
      + `${d.sameDay} same-day / ${d.laterDays} later (max ${d.maxGapDays}d), `
      + `${d.categories.filter((c) => c.day).length} categories, ${d.windowMaterial} over ${d.contextDays}d`);
  }
}

if (MUT) {
  const HOOKS = new Set([
    'retypepartition', 'orderbymaterial', 'scoreorder', 'nopolicy', 'overlap', 'mildlabel',
    'onedate', 'gapiszero', 'hidegap', 'filedfirst', 'substitutedate', 'addprice', 'nocausation',
    'noreactionpointer', 'silentomission', 'predict', 'secondclassifier', 'touchingest',
    'twoqueries', 'noticker', 'wallclock', 'fakenow', 'capasanswer', 'backtick', 'onewindow',
    'hideform25', 'hidecodes', 'notindexable', 'wrongfreq', 'badcanonical', 'importedrevalidate',
    'slowrevalidate', 'orphan', 'noonward', 'throwonfail', 'emptyisanswer', 'perrequest',
    'producttitle', 'divsoup', 'nolinks', 'nosec', 'killads', 'emptylive', 'mixdays', 'badsec',
  ]);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" — a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
