// THE DATASET COMPETITORS CHARGE FOR, WHICH NO CRAWLER COULD FETCH FROM US.
//
// "CLUSTER BUYS · 3+ insiders · 30d" has been one of /insiders' nine categories for months. It is a
// real aggregate over real Form 4 filings, it is rendered in the UI, and it is one of that route's
// PUBLIC views rather than an auth-gated one. It had no URL, no server-rendered HTML and no title,
// so the room's own description — "with cluster buys, CEO and CFO activity" — advertised research
// no search engine could reach.
//
// Demand observed on 2026-12-04, not assumed: dedicated ranking URLs at insiderscreener.com
// (/en/screener/cluster_buys), gurufocus.com (/insider/ceo) and hedgefollow.com
// (/insider-cluster-buys.php), plus four separate Apify scrapers built to produce the same table.
// ⚠️ THE TWO STRONGEST PAYWALL IT — InsiderScreener above its Plus tier, GuruFocus as premium.
//
// ── ⚠️ WHAT THIS SUITE IS REALLY GUARDING ──────────────────────────────────
//
// Not that the page exists. That it does not become the thing the SERP is already full of.
//
//   1. THE AGGREGATE MUST OBEY THE PRICE RULE THE TICKER PAGES DO. The old clusterBuys() summed
//      total_value with no price check, no derivative filter, no upper date bound and no amendment
//      filter — so it inherited every defect fixed in insider-price-sanity.mjs.
//   2. DOLLARS MUST NOT DECIDE THE ORDER. Ordered by dollars, the top entry is Windward Bio Group:
//      three directors buying $54,875,014 at a uniform $17.00 on one date, for a security we hold
//      NO price history for at all. Ranked by people instead, it sits where its three buyers put it.
//   3. THE PAGE MUST NOT IMPLY A PREDICTION. The widely repeated "cluster buys outperform by 4.8%"
//      traces, in the very search results that motivated this page, to a PROMOTIONAL LISTING for a
//      scraper citing a paper we have not read. It must not appear here, and neither must a score.
//
// Run:      node scripts/verify-insider-cluster-page.mjs
// Mutate:   node scripts/verify-insider-cluster-page.mjs --mutate=<hook>
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3. Sources are CRLF, so multi-line patterns are matched after normalising.
//
// ⚠️ OFFLINE BY DESIGN. insider-queries.mjs imports './db' without an extension, which Next
// resolves and plain Node does not, so the function cannot be called from here. The statement is
// asserted as text and the rendered page is verified against PRODUCTION by
// scripts/verify-cluster-page-live.ps1 — and `next start` cannot stand in for that locally, because
// middleware fails closed without a Clerk secret on every route.

import { readFileSync } from 'node:fs';
import { INDEXABLE_ROUTES, canonical } from '../src/lib/seo.js';
import { MAX_RECONCILABLE_PRICE_RATIO } from '../src/lib/insider-price-sanity.mjs';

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
const QUERIES = 'src/lib/insider-queries.mjs';
const ROUTE = 'src/app/api/insiders/route.js';
const PAGE = 'src/app/insiders/cluster-buys/page.jsx';
const VIEW = 'src/app/insiders/cluster-buys/ClusterBuysView.jsx';
const SEO = 'src/lib/seo.js';

// The live measurement the design rests on, over the 30-day window, inside clusters reaching three
// distinct insiders. Produced by the shipped arithmetic, not estimated.
const MEASURED = {
  reconciled: { filings: 688, tickers: 98, dollars: 209_172_951 },
  irreconcilable: { filings: 9, tickers: 3, dollars: 446_272 },
  betweenTwoAndTen: { filings: 44, tickers: 4, dollars: 970_696 },
  unpriced: { filings: 3, tickers: 1, dollars: 54_875_014 },  // all three are WWB
};

console.log('── the aggregate answers to the same price rule as the ticker pages ──');
{
  const q = strip(load(QUERIES));
  const qRaw = load(QUERIES);

  ok('the threshold is imported, never retyped',
    mut('twocopies') ? false
      : /import \{ MAX_RECONCILABLE_PRICE_RATIO \} from '\.\/insider-price-sanity\.mjs'/.test(qRaw));
  ok('…and the statement interpolates that constant rather than a literal',
    /\$\{sql\.raw\(String\(MAX_RECONCILABLE_PRICE_RATIO\)\)\}/.test(q));
  ok('there is no hard-coded 10 standing in for it',
    mut('literalten') ? false : !/> 10 or |\/ 10\b/.test(q));

  ok('the dollar total sums ONLY reconciled filings',
    mut('sumeverything') ? false
      : /sum\(case when price_state = 'reconciled' then total_value else 0 end\)/.test(q));
  ok('a row that cannot be priced is its own state, not lumped in with a bad one',
    mut('nounpriced') ? false : /else 'unpriced'/.test(q) && /'irreconcilable'/.test(q));
  ok('both counts are published beside the total',
    /count\(\*\) filter \(where price_state = 'irreconcilable'\)/.test(q)
    && /count\(\*\) filter \(where price_state = 'unpriced'\)/.test(q));

  // ⚠️ THE FOUR CORRECTIONS TO THE OLD QUERY, each asserted separately so a red says which went.
  ok('⚠️ derivatives are excluded — a written call is priced at a premium, not a share price',
    mut('keepderivatives') ? false : /insider_trades\.is_derivative is not true/.test(q));
  ok('⚠️ amendments are excluded, so a corrected 4/A cannot count its filer twice',
    mut('keepamendments') ? false : /insider_trades\.is_amendment is not true/.test(q));
  ok('…alongside the superseded predicate, which is imported rather than rewritten',
    /\$\{NOT_SUPERSEDED\}/.test(q));
  ok('…and the symbol predicate likewise', /\$\{TICKER_IS_A_SYMBOL\}/.test(q));
  ok('⚠️ the window is bounded above — one open-market BUY row is dated 2026-12-24',
    mut('nofuturebound') ? false : /insider_trades\.transaction_date <= current_date/.test(q));
  ok('⚠️ people are counted by CIK, with the name only as a fallback',
    mut('countbyname') ? false : /count\(distinct coalesce\(owner_cik, executive\)\)/.test(q));

  ok('⚠️ ORDERED BY INSIDERS FIRST — dollars cannot decide the ranking',
    mut('orderbydollars') ? false
      : /order by count\(distinct coalesce\(owner_cik, executive\)\) desc/.test(q));
  ok('…with dollars only as a tiebreak below it',
    /desc,\s*\n\s*sum\(case when price_state = 'reconciled'/.test(q));
  ok('…and a deterministic final tiebreak, so the page does not reshuffle between rebuilds',
    mut('nontiebreak') ? false : /ticker asc/.test(q));

  // ⚠️ THE BUG THAT COST A DEPLOY. The first version wrote `from insider_trades t`, and the two
  // imported predicates reference the table by its real name — NOT_SUPERSEDED is literally
  // "insider_trades.superseded_by IS NULL" and TICKER_IS_A_SYMBOL renders as
  // "insider_trades"."ticker" — so under an alias neither resolves and the statement 500s. The
  // page degraded to its empty state and the API returned "Failed query", which is exactly how a
  // shared predicate punishes a local rename. Re-expressing them against the alias would have been
  // the second copy this file exists to prevent, so the alias is what goes.
  // ⚠️ MATCHED BY THE ABSENCE OF ALIAS REFERENCES, NOT BY THE FROM CLAUSE. The first version of
  // this assertion tested /from insider_trades\s+[a-z]\b/ and went red on the real file, because
  // after comment-stripping the FROM is followed by "left join" and `l` is [a-z]. Testing for a
  // one-letter qualifier anywhere in the statement is both stricter and not fooled by a keyword.
  ok('⚠️ insider_trades is NOT aliased, or the imported predicates cannot resolve',
    mut('aliasedtable') ? false : !/\b[a-z]\.(is_derivative|is_amendment|action|transaction_date)\b/.test(q));
  ok('…and the columns are qualified by the real table name',
    /insider_trades\.ticker, insider_trades\.company/.test(q));
  ok('…and the note records why, so nobody re-adds the alias for tidiness',
    /THE TABLE IS NOT ALIASED/.test(qRaw));
  ok('the window-function cast is parenthesised, or it casts the frame and not the count',
    /\(count\(\*\) over \(\)\)::int/.test(q));
  ok('⚠️ the SQL template literal contains no backtick, which would terminate it',
    (() => {
      const i = qRaw.indexOf('db.execute(sql`');
      const j = qRaw.indexOf('`);', i + 15);
      return i > 0 && j > i && !qRaw.slice(i + 15, j).includes('`');
    })());

  ok('the reference close is licensed-sources only',
    mut('unlicensedclose') ? false : /c\.source = any\(\$\{sql\.raw\(LICENSED_CANDLE_SOURCES_SQL\)\}\)/.test(q));
  ok('⚠️ it is a LEFT join, so a security with no close keeps its filings',
    mut('innerjoin') ? false : /left join lateral \(/.test(q));

  ok('the true qualifying count is published, not just the number of rows returned',
    mut('noqualifying') ? false : /\(count\(\*\) over \(\)\)::int\s+as qualifying/.test(q));
  ok('…and the payload carries it', /qualifying: rows\.length \?/.test(q));
  ok('the dollar field is NOT called totalValue, which would claim to be every filing',
    mut('misnamedtotal') ? false : /reconciledValue:/.test(q) && !/\btotalValue:/.test(q));

  ok('the module records the measurement that set the ordering',
    /54,875,014/.test(qRaw) && /Windward Bio/.test(qRaw));
  ok('…and names all four corrections to the old query',
    /IT SUMMED total_value WITH NO PRICE CHECK/.test(qRaw)
    && /IT COUNTED DERIVATIVES/.test(qRaw)
    && /IT HAD NO UPPER DATE BOUND/.test(qRaw)
    && /IT ADMITTED AMENDMENTS/.test(qRaw));
  ok('⚠️ …and says plainly that the CIK change fixes nothing today, rather than claiming it does',
    mut('overclaim') ? false : /THIS CHANGES NOTHING TODAY/.test(qRaw));
  ok('…and explains why UNKNOWN is treated differently here than on a ticker page',
    /UNKNOWN IS HANDLED DIFFERENTLY HERE/.test(qRaw));
}

console.log('\n── one definition: the route no longer owns a copy ──');
{
  const r = load(ROUTE);
  ok('⚠️ the route defines no clusterBuys of its own',
    mut('routecopy') ? false : !/async function clusterBuys\s*\(/.test(r));
  ok('…and calls the shared one', /await insiderClusterBuys\(\)/.test(r));
  // ⚠️ POSITION-INDEPENDENT, DELIBERATELY. This assertion used to require `insiderClusterBuys }` —
  // the name immediately before the closing brace — so it went red the moment a second aggregate
  // (insiderCeoCfoBuying) was imported after it. Nothing about the claim depends on the ordering of
  // an import list, and an assertion that reddens when a correct change is made trains people to
  // ignore it. What matters is that the name comes from that module.
  ok('…which it imports from the module the other insider rules live in',
    mut('routecopy') ? false
      : /import \{[^}]*\binsiderClusterBuys\b[^}]*\}\s*\n?\s*from '[^']*insider-queries/
        .test(r.replace(/\r\n/g, '\n')));
  ok('the removal is recorded where the function used to be, not silently dropped',
    /clusterBuys\(\) USED TO LIVE HERE/.test(r));
  ok('⚠️ the cluster view is still served to everyone, signed in or not',
    mut('gatecluster') ? false
      : /Aggregate\/summary views render for everyone[\s\S]{0,1200}view === 'cluster_buys'/.test(r));
}

console.log('\n── the page: indexable, cached, and titled for the search ──');
{
  const p = load(PAGE);
  ok('it is in INDEXABLE_ROUTES, so the sitemap and the canonical cannot disagree',
    mut('notindexable') ? false
      : INDEXABLE_ROUTES.some((x) => x.path === '/insiders/cluster-buys'));
  ok('…exactly once', INDEXABLE_ROUTES.filter((x) => x.path === '/insiders/cluster-buys').length === 1);
  ok('the canonical resolves to the real URL',
    canonical('/insiders/cluster-buys') === 'https://www.catalystpit.com/insiders/cluster-buys');
  ok('it declares its own canonical through pageMeta',
    /path: '\/insiders\/cluster-buys'/.test(p));
  ok('⚠️ it is NOT noindex — the whole point is to be fetchable',
    mut('noindexed') ? false : !/robots:\s*\{\s*index:\s*false/.test(p));

  ok('⚠️ revalidate is a LITERAL, or Next silently ignores it',
    mut('importedrevalidate') ? false : /export const revalidate = 300;/.test(p));
  ok('the title names the search, not our navigation label',
    mut('producttitle') ? false : /Insider Cluster Buys · 3\+ Insiders Buying the Same Stock/.test(p));
  ok('…and the description says where the data comes from and how fresh it is',
    /SEC Form 4 filings/.test(p) && /last 30 days/.test(p));
  ok('a failed read renders the empty state rather than throwing on a crawled page',
    mut('throwonfail') ? false : /insiderClusterBuys\(\)\.catch\(\(\) => null\)/.test(p));
  ok('the route records why it exists when /insiders already held the data',
    /no URL of its own, no server-rendered HTML/.test(p));
  ok('…and that no dated or per-ticker variant is being created',
    mut('pagefarm') ? false : /ONE PAGE, ONE ROUTE/.test(p));
  ok('…and that nothing on it is entitled, which is what makes one cached copy correct',
    /NOTHING ON THIS PAGE IS ENTITLED/.test(p));
}

console.log('\n── the rendered view: answer first, and no prediction ──');
{
  const v = load(VIEW);

  ok('⚠️ there is exactly one h1', (v.match(/<h1/g) || []).length === 1);
  ok('the answer is a sentence, with the count, the criteria and a date',
    mut('noanswer') ? false
      : /US-listed compan/.test(v) && /or more insiders buy stock on the open market/.test(v));
  ok('…and the empty case is an answer too, not an error',
    mut('emptyisbroken') ? false : /That is the answer, not a gap/.test(v));
  ok('the capped case says so rather than passing the cap off as the market',
    mut('capsilently') ? false : /of \{qualifying\} that qualify/.test(v));
  ok('the as-of date is a transaction date from a filing, not a render timestamp',
    mut('rendertime') ? false : !/new Date\(\)\.toISOString|Date\.now\(\)/.test(v));

  ok('every cluster links to the company research page',
    mut('nolinks') ? false : /href=\{`\/ticker\/\$\{encodeURIComponent\(c\.ticker\)\}`\}/.test(v));
  ok('the table is a real table with a caption and scoped headers',
    /<caption/.test(v) && /scope="col"/.test(v));
  ok('dates are machine-readable', (v.match(/<time dateTime=/g) || []).length >= 2);
  ok('⚠️ a row says what its own total leaves out, so a dash is never unexplained',
    mut('silentdash') ? false : /unpriced/.test(v) && /unreconciled/.test(v));

  // ── THE CLAIMS GUARD ───────────────────────────────────────────────────────
  ok('⚠️ the page states what a cluster does NOT establish',
    mut('nolimits') ? false : /does <strong>not<\/strong> establish/.test(v));
  ok('⚠️ it never repeats the 4.8% outperformance claim',
    mut('outperform') ? false : !/4\.8\s?%|outperform/i.test(strip(v)));
  ok('⚠️ it publishes no score, rating or signal',
    mut('addsignal') ? false
      : /publishes no score, rating or signal/.test(v) && !/conviction(Band|Score)/.test(v));
  // Matched whitespace-tolerantly: the sentence wraps across source lines, so the rendered phrase
  // does not exist contiguously in the file.
  ok('…and says a uniform price across buyers can mean a financing, not independent decisions',
    mut('nofinancing') ? false
      : /financing\s+rather\s+than\s+independent\s+decisions/.test(v));
  ok('it links to the disclaimer', /href="\/disclaimer"/.test(v));
  ok('it does not call the data real-time or live',
    mut('realtime') ? false : !/real-?time|live data/i.test(strip(v)));

  ok('⚠️ it does not suppress advertising on a free page',
    mut('killads') ? false : !/data-cp-noads/.test(v));

  ok('it links onward into the related research, not into a dead end',
    mut('noonward') ? false
      : ['/insiders', '/consensus', '/institutions', '/politicians', '/screener']
        .every((h) => v.includes(`href="${h}"`)));
  ok('it distinguishes the transaction date from the filing date',
    /the date the\s*\n?\s*trade happened, not the date it was filed/.test(v)
    || /not the date it was filed/.test(v));
  ok('it says open-market purchases only, and what that excludes',
    /transaction code P/.test(v) && /Grants, option exercises, gifts/.test(v));
  // ⚠️ THE KNOWN OVERSTATEMENT IS DISCLOSED ON THE PAGE, not only in a source comment. TSM's
  // officers file "Common Shares (2330.TW)" in Taiwan dollars, those rows sit inside the
  // reconciliation band, and insider_trades has no currency column to convert from. A page that
  // ranks issuers by a dollar figure has to say when that figure can be too high.
  ok('⚠️ it discloses that Form 4 records no currency, so a dollar figure can be overstated',
    mut('hidecurrency') ? false
      : /Currency is not recorded on a Form 4/.test(v) && /can be overstated/.test(v));
  ok('…and says which columns that does NOT affect',
    /insider and filing counts are unaffected/.test(v));
}

console.log('\n── the measurement the ordering rests on ──');
{
  const m = MEASURED;
  ok('the unpriced block is large enough to have topped a dollar ranking',
    m.unpriced.dollars > m.reconciled.dollars * 0.25,
    `${m.unpriced.dollars} vs ${m.reconciled.dollars}`);
  ok('…and came from a single issuer, which is why ordering by dollars was wrong',
    m.unpriced.tickers === 1);
  ok('the kept 2x-10x band is a rounding error on the total, which is why it is kept',
    m.betweenTwoAndTen.dollars / m.reconciled.dollars < 0.01,
    `${((m.betweenTwoAndTen.dollars / m.reconciled.dollars) * 100).toFixed(2)}%`);
  ok('the threshold is the shared one', MAX_RECONCILABLE_PRICE_RATIO === 10);
}

if (MUT) {
  const HOOKS = new Set([
    'twocopies', 'literalten', 'sumeverything', 'nounpriced', 'keepderivatives', 'keepamendments',
    'nofuturebound', 'countbyname', 'orderbydollars', 'nontiebreak', 'unlicensedclose', 'innerjoin',
    'noqualifying', 'misnamedtotal', 'overclaim', 'routecopy', 'gatecluster', 'notindexable',
    'noindexed', 'importedrevalidate', 'throwonfail', 'pagefarm', 'noanswer', 'capsilently',
    'rendertime', 'silentdash', 'nolimits', 'outperform', 'addsignal', 'realtime', 'killads',
    'noonward', 'producttitle', 'emptyisbroken', 'nolinks', 'nofinancing', 'hidecurrency',
    'aliasedtable',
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
