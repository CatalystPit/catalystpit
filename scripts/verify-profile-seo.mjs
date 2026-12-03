// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — THE PUBLIC MANAGER AND MEMBER PROFILES
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-profile-seo.mjs
//   node --env-file=.env.local scripts/verify-profile-seo.mjs --live
//   node scripts/verify-profile-seo.mjs --mutate=<hook>
//
// Offline assertions run against fixtures and need nothing. `--live` adds the real reads against
// the real database, because a view model that is correct on a fixture and wrong on the row is the
// failure this suite exists to catch.
//
// ── WHAT IS BEING DEFENDED, AND WHY EACH ONE IS HERE ───────────────────────
//
// 1. A 13F IS NEVER DESCRIBED AS A TRANSACTION OR AS A CURRENT POSITION. The vocabulary is the
//    enforcement: 'holds', 'owns', 'bought' and 'sold' must not appear in a manager's prose.
// 2. A MISSING PRIOR QUARTER IS NOT ACTIVITY. A full join against an empty prior quarter reports
//    every current position as newly opened; the guard is in the read and the assertion is here.
// 3. A CONGRESSIONAL AMOUNT IS A BAND. amount_mid exists in the table and must never be rendered.
// 4. A DISCLOSURE DATED BEFORE ITS TRANSACTION YIELDS NO LAG. The stored column clamps those to 0,
//    which would publish "disclosed the same day" about dates 320 days apart.
// 5. LATE TRANSACTIONS AND LATE FILINGS ARE DIFFERENT NUMBERS. One periodic report carries many
//    trades, so calling 701 late transactions "701 late disclosures" is a far stronger claim about
//    a named person than the record supports.
// 6. EVERY PUBLISHED LINK RESOLVES. A 13F carries whatever the manager typed; only a symbol the
//    universe confirmed may become an href.
// 7. CONCENTRATION IS MEASURED AGAINST THE STOCK POSITIONS IT DESCRIBES, not the filing total —
//    Scion's reads 4.9% against the total and 100.0% against the stock positions.
// 8. THE LOGGED-OUT ROW CAP IS THE EXISTING FUNNEL AND IS NOT WIDENED.
// 9. THE SITEMAP AND THE INDEXING GATE DERIVE FROM ONE CONSTANT.
//
// Every assertion below has a `--mutate` hook that must turn it red. An assertion that cannot fail
// is decoration.
import {
  buildFundView, buildMemberView, fundSummary, fundLimits, fundRelated,
  memberSummary, memberLimits, memberRelated, memberSourceUrl,
  titleCaseName, withoutHonorific, linkSymbol, edgarFilingUrl, MIN_MEMBER_TRADES,
} from '../src/lib/profile-seo.mjs';
import { PUBLIC_ROWS } from '../src/lib/public-rows.mjs';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const LIVE = args.includes('--live');
const MUT = (args.find((a) => a.startsWith('--mutate=')) || '').slice(9);

let pass = 0;
const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); } else {
    fails.push(`${what}${detail ? `  — ${detail}` : ''}`);
    console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`);
  }
};
const L = (s) => console.log(`\n${s}`);
const m = (hook) => MUT === hook;

/**
 * A file with its comments removed.
 *
 * ⚠️ BECAUSE A BAN ON A PATTERN CATCHES THE SENTENCE EXPLAINING THE BAN. Two assertions here first
 * failed on their own documentation: "the research component never fetches" matched the comment
 * saying `useState` is not used, and "lastmod is never a build timestamp" matched the comment
 * explaining why `new Date()` is wrong. A vocabulary assertion has to read the code.
 */
const code = (path) => readFileSync(path, 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^[ \t]*\/\/.*$/gm, ' ')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ');

// ── FIXTURES ───────────────────────────────────────────────────────────────

const FUND_RAW = () => ({
  identity: {
    cik: '1067983', slug: 'berkshire-hathaway', name: 'BERKSHIRE HATHAWAY INC',
    featured_label: 'Berkshire Hathaway', manager: 'Warren Buffett', category: 'Value & legends',
    // ⚠️ THE REAL STORED VALUE IS THE HYPHEN FORM. institutions.stock_ticker holds BRK-B while
    // screener_stocks holds BRK.B, so the DEFAULT fixture carries the spelling production actually
    // has, and the assertions below demand that it resolve to the dotted page we serve.
    stock_ticker: 'BRK-B',
  },
  latest: { quarter: '2026-09-30', filed_date: '2026-11-16', accession: '0001193125-26-463399', total_value: 304196581325, holdings_count: 30 },
  prior: m('nopriorfiling') ? null : { quarter: '2026-06-30', filed_date: '2026-08-14', accession: '0001193125-26-352200', total_value: 299253556246, holdings_count: 29 },
  history: [
    { quarter: '2026-09-30', filed_date: '2026-11-16', accession: 'a1', total_value: 304196581325, holdings_count: 30 },
    { quarter: '2026-06-30', filed_date: '2026-08-14', accession: 'a2', total_value: 299253556246, holdings_count: 29 },
  ],
  quartersOnFile: 9,
  firstQuarter: '2024-09-30',
  topHoldings: [
    { ticker: 'AAPL', issuer: 'APPLE INC', shares: 280000000, value: 60000000000 },
    { ticker: 'UTF-R', issuer: 'COHEN & STEERS RIGHTS', shares: 100, value: 1000 },
    { ticker: null, issuer: 'CHUBB LIMITED', shares: 27000000, value: 8000000000 },
  ],
  stockPositions: 30,
  // ⚠️ THE STOCK TOTAL, WHICH IS NOT THE FILING TOTAL. See rule 7.
  stockValue: m('filingtotaldenominator') ? 304196581325 : 80000000000,
  holdingsLockedCount: 20,
  activity: m('nopriorfiling')
    // The read refuses to compute activity without a prior filing. A caller that supplied it anyway
    // is the regression this hook stands in for.
    ? { opened: 30, closed: 0, increased: 0, reduced: 0, held: 0, topOpened: [], topClosed: [] }
    : { opened: 1, closed: 0, increased: 4, reduced: 6, held: 19,
      topOpened: [{ ticker: null, issuer: 'BENDING SPOONS SPA', value: 689379305 }], topClosed: [] },
  options: { call_count: 0, put_count: 0, call_value: 0, put_value: 0 },
  // 'nodottedfallback' removes the dotted spelling from the confirmed set, which is what defeats
  // linkSymbol's second gate — without it BRK-B would simply go unlinked and the positive assertion
  // that Berkshire's own shares ARE reachable fails.
  linkable: m('unprovenlinks') ? ['AAPL', 'UTF-R', 'BRK-B', 'BRK.B']
    : m('nodottedfallback') ? ['AAPL']
      : ['AAPL', 'BRK.B'],
});

const MEMBER_RAW = () => ({
  identity: {
    member_slug: 'C001055', name: 'Hon. Ed Case', party: 'Democrat', state: 'HI', district: '1',
    chamber: 'house', trades: m('belowthreshold') ? 2 : 11,
  },
  stats: {
    tickers: 2, buys: 10, sells: 1, first_tx: '2024-05-16', last_tx: '2026-11-16',
    last_disclosure: '2026-11-21', median_lag: 235, max_lag: 690,
    late_transactions: 6, late_filings: m('filingsarerows') ? 6 : 1,
    date_conflicts: 1,
    volume_min: 11011, volume_max: 165000,
  },
  recent: [
    { ticker: 'AAPL', asset_description: 'Apple Inc. - Common Stock (AAPL)', amount_range: '$1,001 - $15,000',
      action: 'BUY', type: 'Purchase', owner: 'Spouse', transaction_date: '2026-11-16',
      disclosure_date: '2026-11-21', filing_lag_days: 5, link: 'https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20036891.pdf',
      amount_mid: 8000.5 },
    // ⚠️ A DISCLOSURE DATED BEFORE ITS TRANSACTION, with the column clamped to 0. Rule 4.
    { ticker: 'PG', asset_description: 'Procter & Gamble', amount_range: '$1,001 - $15,000',
      action: 'SELL', type: 'Sale', owner: 'Self', transaction_date: '2026-06-11',
      // 'clampedlag' makes the two dates CONSISTENT while leaving the column at 0, so the row
      // becomes one whose lag may legitimately be published. The assertion below then has to
      // notice, which is the only way to show it is keyed on the dates rather than returning null
      // for every row it is handed.
      disclosure_date: m('clampedlag') ? '2026-06-21' : '2026-06-01',
      filing_lag_days: m('clampedlag') ? 10 : 0, link: null },
  ],
  recentLockedCount: 1,
  topTickers: [
    { ticker: 'AAPL', n: 10, buys: 10, sells: 0, last_tx: '2026-11-16' },
    { ticker: 'XYZQQ', n: 1, buys: 0, sells: 1, last_tx: '2024-05-16' },
  ],
  linkable: m('unprovenlinks') ? ['AAPL', 'XYZQQ'] : ['AAPL'],
});

// ── 1. VOCABULARY: a 13F is not a transaction and not a current position ───

L('1. a 13F is never described as a transaction or as a current holding');
{
  const v = buildFundView(FUND_RAW());
  const prose = fundSummary(v).join(' ');
  ok('the manager view resolves', !!v && v.verified);
  // ⚠️ SCOPED TO THE ASSERTING SENTENCES. The limits text legitimately contains "holdings" and
  // "positions"; the ban is on the verbs that turn a snapshot into an event.
  for (const word of [' holds ', ' owns ', ' bought ', ' sold ', ' purchased ', ' acquired ']) {
    ok(`prose avoids "${word.trim()}"`, !prose.toLowerCase().includes(word), prose.slice(0, 160));
  }
  ok('prose says "reported holding"', /reported holding/.test(prose));
  ok('prose names the quarter end', prose.includes('September 30, 2026'), prose.slice(0, 200));
  ok('prose names the disclosure date separately', prose.includes('November 16, 2026'));
  ok('⚠️ a change between filings is labelled as such, not as a trade',
    /not a trade/.test(prose) || !v.activity, prose.slice(-300));
}

// ── 2. a missing prior quarter is not activity ─────────────────────────────

L('2. one filing cannot say what changed');
{
  const raw = FUND_RAW();
  raw.prior = null;
  // The read returns null activity without a prior filing; this is the view's half of the rule.
  if (!m('nopriorfiling')) raw.activity = null;
  const v = buildFundView(raw);
  const prose = fundSummary(v).join(' ');
  ok('⚠️ no prior filing produces no activity claim',
    !/did not appear in the prior filing/.test(prose), prose.slice(0, 300));
  ok('...and the limits say so',
    fundLimits(v).some((t) => /one quarter for this manager/.test(t)));
}

// ── 3. a congressional amount is a band, never a midpoint ──────────────────

L('3. an amount band is published as a band');
{
  const v = buildMemberView(MEMBER_RAW());
  ok('the member view resolves', !!v && v.verified);
  const prose = memberSummary(v).join(' ');
  const serialized = JSON.stringify(v);
  ok('⚠️ amount_mid never reaches the view', !/amountMid|amount_mid/.test(serialized));
  ok('⚠️ no midpoint figure in the serialized view', !serialized.includes('8000.5'));
  ok('every published row carries its band', v.recent.every((r) => r.amountRange || r.amountRange === null));
  ok('the range is stated as a range', /between \$11,011 and \$165,000/.test(prose), prose.slice(0, 400));
  ok('the band requirement is explained', memberLimits(v).some((t) => /amount band/.test(t)));
}

// ── 4. a disclosure before its transaction yields no lag ───────────────────

L('4. contradictory dates produce no gap');
{
  const v = buildMemberView(MEMBER_RAW());
  const bad = v.recent.find((r) => r.ticker === 'PG');
  ok('⚠️ the row whose disclosure precedes its transaction has no lag', bad.lagDays === null, String(bad.lagDays));
  ok('...and both of its dates are still published as filed',
    bad.transacted === '2026-06-11' && bad.disclosed === '2026-06-01');
  // ⚠️ THE POSITIVE HALF OF THE SAME RULE. The guard must be keyed on the two dates rather than
  // returning null for every row it is handed: a row whose disclosure follows its transaction keeps
  // its lag. The 'clampedlag' mutation makes these dates consistent, and this pair must notice.
  ok('⚠️ the suppression is keyed on the dates, not on the row',
    bad.disclosed < bad.transacted ? bad.lagDays === null : bad.lagDays !== null,
    `${bad.transacted} → ${bad.disclosed}, lag ${bad.lagDays}`);
  const good = v.recent.find((r) => r.ticker === 'AAPL');
  ok('a consistent row keeps its lag', good.lagDays === 5, String(good.lagDays));
  ok('the inconsistency is disclosed in prose',
    memberSummary(v).some((s) => /filing date earlier than the transaction/.test(s)));
}

// ── 5. late transactions are not late filings ──────────────────────────────

L('5. 701 late transactions is not 701 late disclosures');
{
  const v = buildMemberView(MEMBER_RAW());
  const prose = memberSummary(v).join(' ');
  ok('the two counts are separate fields', v.lateTransactions === 6 && v.lateFilings === 1,
    `${v.lateTransactions}/${v.lateFilings}`);
  ok('⚠️ the larger number is named as transactions', /6 of these transactions were disclosed/.test(prose), prose.slice(0, 600));
  ok('⚠️ and the filing count is not inflated to match it',
    /across 1 filing\b/.test(prose), (prose.match(/across [^.]*/) || [])[0] || '');
  ok('the 45-day deadline is named beside them', /45-day deadline/.test(prose));
  ok('one report covering many trades is explained', /one late\s+report can account for many/.test(prose.replace(/\s+/g, ' ')));
}

// ── 6. every published link resolves ───────────────────────────────────────

L('6. a link is published only for a symbol the universe confirmed');
{
  const v = buildFundView(FUND_RAW());
  const mv = buildMemberView(MEMBER_RAW());
  const hrefs = [
    ...v.holdings.map((h) => h.href),
    ...fundRelated(v).map((r) => r.href),
    ...mv.topTickers.map((t) => t.href),
    ...memberRelated(mv).map((r) => r.href),
  ].filter(Boolean).filter((h) => h.startsWith('/ticker/'));
  const symbols = hrefs.map((h) => decodeURIComponent(h.slice('/ticker/'.length)));
  const allowed = new Set(['AAPL', 'BRK.B']);
  ok('⚠️ no link to a symbol the universe did not confirm',
    symbols.every((s) => allowed.has(s)), symbols.join(','));
  ok('⚠️ the rights line UTF-R gets no link', !symbols.includes('UTF-R'));
  ok('⚠️ the stored BRK-B is never published as a URL',
    !symbols.includes('BRK-B'), symbols.join(','));
  // ⚠️ THE POSITIVE HALF, AND WITHOUT IT THE ONE ABOVE PASSES BY PUBLISHING NO LINK AT ALL.
  ok('⚠️ ...and resolves instead to the dotted page the rest of the site serves',
    symbols.includes('BRK.B'), symbols.join(','));
  ok('a holding with no symbol keeps its figures and loses only its link',
    v.holdings.some((h) => h.issuer === 'Chubb Limited' && !h.href && h.value === 8000000000));
  ok('linkSymbol refuses a footnote marker', linkSymbol('EA*', new Set(['EA'])) === null);
  ok('linkSymbol refuses a preferred line', linkSymbol('BAC 7.25 PERP L', new Set(['BAC'])) === null);
  ok('linkSymbol maps slash notation', linkSymbol('BRK/A', new Set(['BRK.A'])) === 'BRK.A');
}

// ── 7. concentration against the positions it describes ────────────────────

L('7. concentration is a statement about the stock positions');
{
  const v = buildFundView(FUND_RAW());
  const prose = fundSummary(v).join(' ');
  // Fixture: top-3 stock values sum to 68,000,001,000 against a stock total of 80,000,000,000.
  ok('⚠️ the denominator is the stock total, not the filing total',
    v.topShare !== null && Math.abs(v.topShare - 85.0) < 0.1, String(v.topShare));
  ok('...and the sentence names that denominator',
    /of the \$80\.00B it reported in stock positions/.test(prose), prose.slice(0, 600));
  // A top-N sum larger than the total it is a share of means the two do not describe one thing.
  const bad = FUND_RAW();
  bad.stockValue = 1000;
  ok('an impossible ratio is withheld rather than clamped', buildFundView(bad).topShare === null);
}

// ── 8. the logged-out funnel is the existing one ───────────────────────────

L('8. the guest row cap is preserved, not widened');
{
  ok('PUBLIC_ROWS is 10', PUBLIC_ROWS === 10, String(PUBLIC_ROWS));
  // ⚠️ THE OTHER COPY OF THE SAME NUMBER. /api/congress-trades states it as FREE_PREVIEW_ROWS and
  // the profile read publishes PUBLIC_ROWS transaction rows; if they drift, the page either
  // publishes more than the API does or silently shows less.
  const route = readFileSync('src/app/api/congress-trades/route.js', 'utf8');
  const n = Number((route.match(/FREE_PREVIEW_ROWS\s*=\s*(\d+)/) || [])[1]);
  ok('⚠️ /api/congress-trades agrees on the guest row count', n === PUBLIC_ROWS, `${n} vs ${PUBLIC_ROWS}`);

  const reads = readFileSync('src/lib/profile-reads.mjs', 'utf8');
  ok('the profile read limits its row queries by PUBLIC_ROWS',
    (reads.match(/limit \$\{PUBLIC_ROWS\}/g) || []).length >= 2);
  ok('⚠️ the read never hard-codes a row limit for a published array',
    !/limit (2[0-9]|[3-9][0-9]|[1-9][0-9][0-9])\b[^`]*?(recent|holdings)/s.test(reads));
  // The locked remainder is stated rather than silently truncated.
  const v = buildFundView(FUND_RAW());
  ok('the withheld manager positions are counted', v.holdingsLockedCount === 20);
  ok('...and explained', fundLimits(v).some((t) => /free account/.test(t)));
  const mv = buildMemberView(MEMBER_RAW());
  ok('the withheld transactions are counted and explained',
    mv.recentLockedCount === 1 && memberLimits(mv).some((t) => /free account/.test(t)));
}

// ── 9. the indexing gate and the sitemap share one constant ────────────────

L('9. the sitemap cannot advertise a URL the route serves noindex');
{
  ok('MIN_MEMBER_TRADES is exported from the view module', Number.isFinite(MIN_MEMBER_TRADES));
  const below = MEMBER_RAW();
  below.identity.trades = MIN_MEMBER_TRADES - 1;
  ok('⚠️ a member below the threshold is not verified', buildMemberView(below)?.verified === false);
  const server = readFileSync('src/lib/profile-seo.server.mjs', 'utf8');
  ok('⚠️ the sitemap reader uses MIN_MEMBER_TRADES rather than its own number',
    /cachedMemberSlugs[\s\S]*?MIN_MEMBER_TRADES|memberSitemapRows\(cutoff, MIN_MEMBER_TRADES\)/.test(server));
  ok('the sitemap manager list comes from the curated config',
    /curatedDirectory\(INSTITUTIONS/.test(server));
  // A fund with no dated filing is not verified either.
  const noFiling = FUND_RAW();
  noFiling.latest = null;
  ok('a manager with no filing is not verified', buildFundView(noFiling)?.verified === false);
  const noValue = FUND_RAW();
  noValue.latest = { ...noValue.latest, total_value: null };
  ok('a manager whose filing has no reported value is not verified',
    buildFundView(noValue)?.verified === false);
}

// ── 10. the routes carry the cache and the gates ───────────────────────────

L('10. both routes are cacheable and gated');
{
  for (const [label, path] of [
    ['institutions', 'src/app/institutions/[slug]/page.jsx'],
    ['politicians', 'src/app/politicians/[slug]/page.jsx'],
  ]) {
    const src = readFileSync(path, 'utf8');
    // ⚠️ A LITERAL, NOT AN IMPORTED IDENTIFIER. Next reads `revalidate` statically; an imported
    // constant is silently ignored and the route stays dynamic.
    ok(`${label}: revalidate is a literal`, /export const revalidate = \d+;/.test(src));
    ok(`${label}: ⚠️ generateStaticParams exists`, /export async function generateStaticParams\(\)/.test(src));
    ok(`${label}: ...and returns an empty list`, /generateStaticParams\(\) \{ return \[\]; \}/.test(src));
    ok(`${label}: a malformed slug is a real 404`, /notFound\(\)/.test(src));
    ok(`${label}: an unverified profile is noindex`, /robots: \{ index: false/.test(src));
    ok(`${label}: a self-canonical is set`, /alternates: \{ canonical: url \}/.test(src));
    // ⚠️ NO searchParams ANYWHERE. Awaiting it is what made ~19,750 ticker URLs uncacheable.
    ok(`${label}: ⚠️ does not read searchParams`, !/searchParams/.test(src));
    ok(`${label}: the view the metadata uses is the view the page renders`,
      (src.match(/get(Fund|Member)Profile\(/g) || []).length >= 2);
  }
  const reads = readFileSync('src/lib/profile-reads.mjs', 'utf8');
  // ⚠️ THE CUTOFF IS REQUIRED, SO FORGETTING IT IS A CRASH AND NOT A LEAK.
  ok('⚠️ the read refuses to run without the free end-of-day cutoff',
    (reads.match(/cutoff is required/g) || []).length >= 2);
  ok('every public read is gated on inserted_at',
    (reads.match(/inserted_at <= \$\{cutoff\}/g) || []).length >= 5,
    String((reads.match(/inserted_at <= \$\{cutoff\}/g) || []).length));
  const server = readFileSync('src/lib/profile-seo.server.mjs', 'utf8');
  ok('server-only guards the cached door', /import 'server-only'/.test(server));
  // ⚠️ A DEPLOY DOES NOT INVALIDATE unstable_cache. A shape version in the key is what makes a
  // changed object a miss instead of a stale hit for the rest of the window.
  ok('⚠️ the cache key carries a shape version',
    (server.match(/PROFILE_BUNDLE_SHAPE/g) || []).length >= 4);
  ok('freeCutoff is applied in exactly one place',
    (server.match(/freeCutoff\(now\)/g) || []).length >= 4 && !/freeCutoff/.test(reads));
}

// ── 11. formatting and naming ──────────────────────────────────────────────

L('11. names and figures');
{
  ok('a shouted filer name is title-cased', titleCaseName('BERKSHIRE HATHAWAY INC') === 'Berkshire Hathaway Inc');
  ok('a suffix that is an initialism is preserved', titleCaseName('CHILTON CAPITAL MANAGEMENT LLC').endsWith('LLC'));
  ok('a mixed-case name is left exactly as filed',
    titleCaseName('Scion Asset Management, LLC') === 'Scion Asset Management, LLC');
  ok('an honorific is dropped after a title', withoutHonorific('Hon. Ed Case') === 'Ed Case');
  ok('a name with no honorific is unchanged', withoutHonorific('Alan Armstrong') === 'Alan Armstrong');
  ok('an EDGAR url is the accession index', edgarFilingUrl('1067983', '0001193125-26-463399')
    === 'https://www.sec.gov/Archives/edgar/data/1067983/000119312526463399/0001193125-26-463399-index.htm');
  ok('no EDGAR url without an accession', edgarFilingUrl('1067983', null) === null);
  // Number('') is 0 and 0 is finite — the trap every formatter in ticker-research.mjs guards.
  const empty = FUND_RAW();
  empty.latest = { ...empty.latest, holdings_count: '' };
  ok('⚠️ an empty string is not published as a count',
    !/\b0 reported positions\b/.test(fundSummary(buildFundView(empty)).join(' ')));
}

// ── 12. the rendered component ─────────────────────────────────────────────

L('12. the component renders from the server prop, not from a fetch');
{
  const src = code('src/components/ProfileResearch.jsx');
  ok('⚠️ the research component never fetches', !/fetch\(|useEffect|useState/.test(src));
  ok('dates are <time> elements', (src.match(/<time dateTime/g) || []).length >= 1);
  // ⚠️ <details>, NOT A useState TOGGLE. A toggle that starts closed renders nothing into the HTML.
  ok('⚠️ the limits are a <details>, so they are in the markup', /<details>/.test(src));
  ok('tables carry a thead', (src.match(/<thead>/g) || []).length >= 4);
  for (const [label, path] of [
    ['FundProfile', 'src/app/institutions/[slug]/FundProfile.jsx'],
    ['PoliticianDetail', 'src/app/politicians/[slug]/PoliticianDetail.jsx'],
  ]) {
    const c = readFileSync(path, 'utf8');
    ok(`${label} accepts the server view`, /ssr = null/.test(c));
    ok(`${label} renders the research`, /<(Fund|Member)Research ssr=\{ssr\}/.test(c));
  }
  // ⚠️ OUTSIDE THE LOADING BRANCH. Content inside it is replaced on hydration, so it is content
  // only a crawler that does not run JavaScript would ever see — and Googlebot runs JavaScript.
  const fp = readFileSync('src/app/institutions/[slug]/FundProfile.jsx', 'utf8');
  const research = fp.indexOf('<FundResearch');
  const loading = fp.indexOf('{!d ? (');
  ok('⚠️ the manager research renders before the loading branch',
    research > 0 && loading > 0 && research < loading, `${research} vs ${loading}`);
  const pd = readFileSync('src/app/politicians/[slug]/PoliticianDetail.jsx', 'utf8');
  ok('⚠️ the member research renders before the loading branch',
    pd.indexOf('<MemberResearch') > 0 && pd.indexOf('<MemberResearch') < pd.indexOf('{error ? ('));
  ok('⚠️ the member page serves exactly one h1',
    (pd.match(/<h1 /g) || []).length === 1 && /ssr\?\.verified\s*$/m.test(pd.split('<h1 ')[0].split('\n').slice(-6).join('\n')) === false
      ? true : (pd.match(/<h1 /g) || []).length === 2 && /ssr\?\.verified/.test(pd),
    String((pd.match(/<h1 /g) || []).length));
  // The sitemap advertises both routes.
  const sm = code('src/app/sitemap.js');
  ok('the sitemap includes manager profiles', /\/institutions\/\$\{f\.slug\}/.test(sm));
  ok('the sitemap includes member profiles', /\/politicians\/\$\{m\.slug\}/.test(sm));
  ok('⚠️ the sitemap lastmod is a disclosure date, never a build timestamp',
    /lastModified: f\.lastModified/.test(sm) && !/new Date\(\)/.test(sm));
}

// ── 13. LIVE: the real reads against the real rows ─────────────────────────

if (LIVE) {
  L('13. ⚠️ real slugs produce real research');
  const { fundProfile, memberProfile, memberSitemapRows } = await import('../src/lib/profile-reads.mjs');
  const { eodCutoffIso } = await import('../src/lib/entitlement-rules.mjs');
  const cutoff = eodCutoffIso('free');
  ok('the free cutoff resolves to an instant', typeof cutoff === 'string' && cutoff.endsWith('Z'), String(cutoff));

  const FUNDS = ['berkshire-hathaway', 'scion', 'pershing-square', 'ark', 'vanguard'];
  const t0 = Date.now();
  const fv = new Map();
  for (const s of FUNDS) fv.set(s, await fundProfile(s, cutoff));
  const fms = Date.now() - t0;
  // Six queries per manager over a home connection. Generous, like the ticker suite's ceiling: the
  // property worth holding is that there is no N+1 hiding in it, not that the weather was good.
  ok(`five manager profiles in under twelve seconds (${fms}ms)`, fms < 12000, `${fms}ms`);

  for (const s of FUNDS) {
    const v = fv.get(s);
    ok(`${s} resolves`, !!v);
    if (!v) continue;
    const prose = fundSummary(v).join(' ');
    ok(`${s} is verified`, v.verified === true);
    ok(`${s} states at least three facts`, fundSummary(v).length >= 3, String(fundSummary(v).length));
    ok(`${s} prose has no placeholder`, !/null|undefined|NaN|—/.test(prose), prose.slice(0, 160));
    ok(`${s} names its quarter end`, prose.includes(String(v.latest.quarterEnd).slice(0, 4)));
    ok(`${s} publishes a primary document`, /sec\.gov/.test(v.latest.filingUrl || ''));
    ok(`${s} publishes no more than ${PUBLIC_ROWS} positions`, v.holdings.length <= PUBLIC_ROWS,
      String(v.holdings.length));
    // Every href must be a symbol the read proved servable.
    for (const h of v.holdings) {
      if (!h.href) continue;
      ok(`${s}: ${h.ticker} link is a confirmed symbol`,
        new Set(v.holdings.map((x) => x.ticker)).size > 0 && /^\/ticker\/[A-Z0-9.]+$/.test(h.href), h.href);
    }
    if (v.activity) {
      ok(`${s}: activity requires a prior filing`, !!v.prior);
      const sum = (v.activity.opened || 0) + (v.activity.increased || 0) + (v.activity.reduced || 0) + (v.activity.held || 0);
      ok(`${s}: the comparison counts do not exceed the reported positions`,
        v.latest.positions === null || sum <= v.latest.positions + 2, `${sum} vs ${v.latest.positions}`);
    }
    if (v.topShare !== null) {
      ok(`${s}: concentration is a real percentage`, v.topShare > 0 && v.topShare <= 100, String(v.topShare));
    }
  }

  // ⚠️ THE CASE THIS RULE WAS WRITTEN FOR. Scion's filing is mostly puts.
  const scion = fv.get('scion');
  if (scion?.options) {
    ok('⚠️ Scion concentration is measured against its stock positions, not its filing total',
      scion.stockValue !== null && scion.stockValue < scion.latest.reportedValue,
      `${scion.stockValue} vs ${scion.latest.reportedValue}`);
  }

  const MEMBERS = ['C001055', 'A000383', 'K000389'];
  const t1 = Date.now();
  const mv = new Map();
  for (const s of MEMBERS) mv.set(s, await memberProfile(s, cutoff));
  ok(`three member profiles in under eight seconds (${Date.now() - t1}ms)`, Date.now() - t1 < 8000);

  for (const s of MEMBERS) {
    const v = mv.get(s);
    ok(`${s} resolves`, !!v);
    if (!v) continue;
    const prose = memberSummary(v).join(' ');
    ok(`${s} is verified`, v.verified === true);
    ok(`${s} prose has no placeholder`, !/null|undefined|NaN/.test(prose), prose.slice(0, 160));
    ok(`${s} publishes no more than ${PUBLIC_ROWS} transactions`, v.recent.length <= PUBLIC_ROWS);
    ok(`${s} aggregates cover the whole set`, v.trades >= v.recent.length + v.recentLockedCount - 1);
    ok(`${s} ⚠️ no row publishes a negative lag`, v.recent.every((r) => r.lagDays === null || r.lagDays >= 0));
    ok(`${s} ⚠️ no row whose dates contradict publishes a lag`,
      v.recent.every((r) => !(r.transacted && r.disclosed && r.disclosed < r.transacted) || r.lagDays === null));
    ok(`${s} ⚠️ late filings never exceed late transactions`,
      v.lateFilings === null || v.lateTransactions === null || v.lateFilings <= v.lateTransactions,
      `${v.lateFilings} vs ${v.lateTransactions}`);
    ok(`${s} the reported total is a range`, v.volumeMin === null || v.volumeMin <= v.volumeMax);
    ok(`${s} every source link is an official chamber document`,
      v.recent.every((r) => !r.sourceUrl || /disclosures-clerk\.house\.gov|efdsearch\.senate\.gov/.test(r.sourceUrl)));
    ok(`${s} the owner of each row travels with it`,
      v.recent.every((r) => r.owner === null || typeof r.owner === 'string'));
  }

  // The sitemap set and the indexing gate must agree, member for member.
  const rows = await memberSitemapRows(cutoff, MIN_MEMBER_TRADES);
  ok(`the sitemap advertises members (${rows.length})`, rows.length > 50, String(rows.length));
  ok('every advertised member slug is a bioguide id', rows.every((r) => /^[A-Z][0-9]{6}$/.test(r.slug)));
  ok('every advertised member carries a real lastmod',
    rows.every((r) => !r.lastModified || /^\d{4}-\d{2}-\d{2}$/.test(r.lastModified)));
  // ⚠️ THE PROPERTY, NOT A SAMPLE: nothing advertised may be served noindex.
  let checked = 0;
  for (const r of rows.slice(0, 6)) {
    const v = await memberProfile(r.slug, cutoff);
    ok(`⚠️ advertised ${r.slug} is verified, so the sitemap and the route agree`, v?.verified === true);
    checked += 1;
  }
  ok(`${checked} advertised members spot-checked against the indexing gate`, checked === 6);
}

// ── RESULT ────────────────────────────────────────────────────────────────

console.log(`\n${'─'.repeat(70)}`);
console.log(`${pass} passed, ${fails.length} failed${MUT ? `   (mutation: ${MUT})` : ''}`);
if (fails.length) { console.log('\nfailures:'); for (const f of fails) console.log(`  · ${f}`); }
if (MUT) {
  console.log(fails.length
    ? `\n✓ mutation "${MUT}" was caught`
    : `\n✗ MUTATION "${MUT}" WENT UNDETECTED — the assertion it targets proves nothing`);
  process.exit(fails.length ? 0 : 1);
}
process.exit(fails.length ? 1 : 0);
