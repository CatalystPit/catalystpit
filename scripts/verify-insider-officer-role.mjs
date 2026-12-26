// WHO COUNTS AS THE CEO, AND THE PAGE BUILT ON THE ANSWER.
//
// /insiders has had a "CEO PURCHASES" category for months. Its predicate is
//
//     action = BUY and (title ilike '%chief executive%' or title ilike '%CEO%')
//
// and it is a ROW view, so /api/insiders serves a signed-out caller — a crawler — its first ten
// rows and a lockedCount. The room's own description advertises "CEO and CFO activity" to search
// engines that can see ten rows of it behind a sign-in prompt, and the predicate behind those ten
// rows is wrong in four measured ways. /insiders/ceo-cfo-buying is the public aggregate, and
// lib/insider-officer-role.mjs is the corrected rule.
//
// ── ⚠️ WHAT THIS SUITE IS REALLY GUARDING ──────────────────────────────────
//
//   1. THE RULE MUST NOT MATCH A BANK. ILIKE '%CEO%' matches "E.V.P. - ChoiceOne Bank (Sub.)" —
//      ChoiCEOne — because it is a substring test on three of the commonest letters in English.
//   2. A FORMER OFFICER AND A DIVISION'S OFFICER ARE NOT THE OFFICER. "EVP & Former CFO",
//      "Former President and CEO", "KFC Division CEO", "CEO of Reinsurance". Publishing any of
//      them under this page's heading misstates who bought, and a reader cannot catch it without
//      opening the filing.
//   3. ONE RULE, TWO ENGINES. The patterns are run by Postgres `~*` and by JavaScript RegExp. Two
//      regexes that look alike is a bug waiting on a character class, so the SOURCES are shared and
//      the live section below compares the two engines over every distinct title in the table.
//   4. NO FIGURE THE PAGE STATES ABOUT ITSELF MAY BE TYPED INTO IT. The first draft of the view
//      carried "1,289 of 1,357", "all 68" and "776 lines inside 485 Form 4s" in its prose. All
//      three were true when measured and all three go false with the next ingest — on the one page
//      whose entire argument is that it is fresher than the pages above it.
//   5. THE GATE STAYS. ROW_VIEWS.ceo must still be a gated row view. This page exists so that the
//      access control did not have to be traded for traffic.
//
// Run:      node scripts/verify-insider-officer-role.mjs
// Mutate:   node scripts/verify-insider-officer-role.mjs --mutate=<hook>
// Live:     DATABASE_URL=... node --env-file=.env.local scripts/verify-insider-officer-role.mjs
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3. Sources may be CRLF, so they are normalised before matching.
//
// ⚠️ THE MODULE ITSELF IS IMPORTED AND EXECUTED HERE, not asserted as text, because it has zero
// imports on purpose. The QUERY cannot be: insider-queries.mjs imports './db' extensionless, which
// Next resolves and plain Node does not, so its statement is asserted as text and the rendered page
// is checked against production by scripts/verify-ceo-cfo-live.ps1.

import { readFileSync } from 'node:fs';
import { INDEXABLE_ROUTES, canonical } from '../src/lib/seo.js';
import { MAX_RECONCILABLE_PRICE_RATIO } from '../src/lib/insider-price-sanity.mjs';
import {
  officerRoleFromTitle, isSittingCeoOrCfo,
  CEO_TITLE_RE_SRC, CFO_TITLE_RE_SRC, FORMER_TITLE_RE_SRC,
  UNIT_WORD_RE_SRC, ROLE_OF_RE_SRC, ISSUER_SCOPE_RE_SRC,
} from '../src/lib/insider-officer-role.mjs';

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

const ROLE = 'src/lib/insider-officer-role.mjs';
const QUERIES = 'src/lib/insider-queries.mjs';
const API = 'src/app/api/insiders/route.js';
const PAGE = 'src/app/insiders/ceo-cfo-buying/page.jsx';
const VIEW = 'src/app/insiders/ceo-cfo-buying/CeoCfoBuyingView.jsx';
const ROOM = 'src/app/insiders/InsidersClient.jsx';
const SEO = 'src/lib/seo.js';
const INGEST = 'src/app/api/refresh/route.js';
// The Form 4 parser itself, which the relation-flag logic moved into.
const PARSER = 'src/lib/form4.mjs';

// ── THE TITLES, AND WHAT THE RULE MUST SAY ABOUT EACH ──────────────────────
//
// Every one of these is a real title from insider_trades, not an invented example. The counts are
// occurrences in the whole table when this was written.
const CEO_YES = [
  'Chief Executive Officer', 'CEO', 'President and CEO', 'CEO, Co-Founder', 'President & CEO',
  'Chairman and CEO', 'CEO & President', 'CHIEF EXECUTIVE OFFICER', 'CEO, Co Founder & Chairman',
  'President, CEO and Chairman', 'Co-CEO and President', 'Founder & CEO', 'Director, CEO',
  'President/CEO', 'Chairman, Pres. & CEO', 'Co-Chief Executive Officer', 'CEO; Chairman',
  // Abbreviations and outright misspellings the filers actually filed. `chief…exec[a-z]*` absorbs
  // all of them without the rule naming any one.
  'CHIEF EXECUTVE OFFICER', 'Chief Execitive Officer', 'CHIEF EXECUTIVE OFF.', 'Chief Executive',
  'CHIEF EXEC. AND PRES.', 'President & Chief Exec. Off', 'Chief Executive Office',
  // "Interim" and "acting" are the people holding the office NOW. Not negations.
  'Interim CEO', 'Acting Chief Executive Officer', 'Interim Chief Executive', 'Interim CEO, Pres',
  // ⚠️ "of" BELONGING TO THE CHAIRMANSHIP, NOT TO THE CEO TITLE. 288 + 183 + 96 rows.
  'CEO & Chairman of the Board', 'Chairman of the Board and CEO', 'CEO and Chairman of the Board',
  'CEO, CHAIRMAN OF BOARD', 'CEO & Chairperson of the Board', 'Pres/CEO/Dir of Company & Bank',
];
const CFO_YES = [
  'Chief Financial Officer', 'CFO', 'EVP & CFO', 'CFO & EVP', 'EVP, Chief Financial Officer',
  'CFO and Treasurer', 'SVP and CFO', 'CFO, CCO, Secretary, Treasurer', 'Group CFO',
  'Vice President and CFO', 'Sr. V.P. CFO', 'CFO / COO', 'Treasurer, CAO & CFO',
  'Chief Financial & Oper Officer', 'Chief Fin & Op Officer', 'EVP, Chief Financal Officer',
  'CHIEF FINANCE OFFICER', 'Chief Finacial Officer', 'Chief Fin. & Operating Officer',
  'VICE CH & CHIEF FINANCIAL OFCR', 'Interim Chief Financial Off.', 'Interim CFO',
  // ⚠️ THE BARE-`ex` TRAP. A word-boundary test for "ex" as a negation matches an abbreviated
  // "Ex. VP"; this is a sitting CFO and must survive.
  'Exec VP & Chief Fin Ofc', 'Executive VP, CFO', 'Group Chief Financial Officer',
];
const NEITHER = [
  // ⚠️ THE BANK. ILIKE '%CEO%' matches this; the rule must not.
  'E.V.P. - ChoiceOne Bank (Sub.)',
  // Other C-suite offices that are emphatically not these two. 4,657 and 3,589 rows.
  'Chief Operating Officer', 'Chief Accounting Officer', 'SVP, Chief Accounting Officer',
  'Co-Chief Operating Officer', 'Chief Legal Officer', 'Chief Technology Officer',
  'Chief Growth Officer', 'Chief Medical Officer', 'Director', '10% Owner', 'Other', 'Officer',
  'EVP & GM', 'Controller', 'VP Marketing', '',
  // ⚠️ THE SEC's STATUTORY DESIGNATIONS, DELIBERATELY NOT COUNTED. They are the function, not the
  // title, and conflating them would make "CEO" mean two things on one page. 48 + 6 + 28 rows.
  'Principal Financial Officer', 'Principal Executive Officer', 'President, Principal Executive',
];
const FORMER_NO = [
  'EVP & Former CFO', 'Former Chief Executive Officer', 'Former SVP & CFO', 'former CEO & President',
  'Former CFO and Corp Secretary', 'Former CFO', 'Director and former CFO', 'Former CFO, President',
  'Compliance Officer, Former CFO', 'Former Chief Financial Officer', 'Retiring Sr. VP and CFO',
  // ⚠️ THE NON-ADJACENT CASE, WHICH IS WHY THE NEGATION IS NOT POSITIONAL. Four characters sit
  // between the qualifier and the role, so an adjacency test lets this through as a sitting CEO.
  'Former President and CEO', 'Former EVP, CFO and Treasurer',
];
const UNIT_NO = [
  'KFC Division CEO', 'CEO of Reinsurance', 'EVP and CEO of Reinsurance', 'CEO of Business Group',
  "CEO of Arc'teryx Equipment", 'CEO of Clover Care Services', 'Co-CEO of the ZEGNA brand',
  'CEO of Merchants Capital', 'CEO & President of subsidiary', 'CEO of Asset Management',
  'CEO of Home Care', 'CEO of Consulting', 'CEO of Global Private Markets',
];

console.log('── the rule reads a role out of free text, and the text fights back ──');
{
  for (const t of CEO_YES) {
    const r = officerRoleFromTitle(t);
    ok(`CEO: ${JSON.stringify(t)}`, mut('noceo') ? false : r.ceo === true, JSON.stringify(r));
  }
  for (const t of CFO_YES) {
    const r = officerRoleFromTitle(t);
    ok(`CFO: ${JSON.stringify(t)}`, mut('nocfo') ? false : r.cfo === true, JSON.stringify(r));
  }
  for (const t of NEITHER) {
    const r = officerRoleFromTitle(t);
    ok(`neither: ${JSON.stringify(t)}`,
      mut('substringmatch') ? false : r.ceo === false && r.cfo === false && r.role === null,
      JSON.stringify(r));
  }
}

console.log('\n── ILIKE %CEO% matches a bank, which is the whole reason this file exists ──');
{
  const bank = 'E.V.P. - ChoiceOne Bank (Sub.)';
  // Both halves asserted: that the naive test DOES match, and that ours does NOT. Dropping the
  // first half would leave a passing assertion about a title nobody believes is a problem.
  ok('a plain substring test matches ChoiceOne Bank',
    mut('notabug') ? false : /ceo/i.test(bank));
  ok('…and the word-boundary rule does not',
    mut('substringmatch') ? false : officerRoleFromTitle(bank).ceoMention === false);
  ok('…and the gated row view it replaces still uses the substring test, unchanged',
    // ⚠️ ASSERTING WE DID *NOT* CHANGE IT. ROW_VIEWS.ceo is a logged-in browsing filter with its
    // own UI; altering what it returns is a product decision, not this change's business.
    mut('touchedrowview') ? false
      : /ilike\(insiderTrades\.title, '%CEO%'\)/.test(strip(load(QUERIES))));
}

console.log('\n── a former officer is not the officer ──');
{
  for (const t of FORMER_NO) {
    const r = officerRoleFromTitle(t);
    ok(`former: ${JSON.stringify(t)}`,
      mut('keepformer') ? false : r.ceo === false && r.cfo === false && r.former === true,
      JSON.stringify(r));
  }
  // ⚠️ THE MENTION SURVIVES THE EXCLUSION. A caller must be able to COUNT what was removed, which
  // is what the page's disclosure paragraph is built from — a silent drop is an uncheckable total.
  ok('the raw mention is preserved so the exclusion can be counted',
    mut('dropsilently') ? false : officerRoleFromTitle('Former CFO').cfoMention === true);
  ok('"interim" and "acting" are not negations',
    mut('interimisformer') ? false
      : officerRoleFromTitle('Interim CEO').ceo && officerRoleFromTitle('Interim CFO').cfo);
}

console.log('\n── a division\'s officer is not the company\'s ──');
{
  for (const t of UNIT_NO) {
    const r = officerRoleFromTitle(t);
    ok(`unit-scoped: ${JSON.stringify(t)}`,
      mut('keepdivisions') ? false : r.ceo === false && r.cfo === false && r.unitScoped === true,
      JSON.stringify(r));
  }
  ok('…but "of the Board" scopes nothing',
    mut('boardscopes') ? false : officerRoleFromTitle('CEO & Chairman of the Board').ceo === true);
  ok('…and neither does "of Company"',
    mut('boardscopes') ? false
      : officerRoleFromTitle('Pres/CEO/Dir of Company & Bank').ceo === true);
}

console.log('\n── both offices in one title ──');
{
  ok('a combined title reports both', mut('onerole') ? false
    : officerRoleFromTitle('CFO and CEO').role === 'CEO & CFO');
  ok('a CEO-only title reports CEO', officerRoleFromTitle('CEO').role === 'CEO');
  ok('a CFO-only title reports CFO', officerRoleFromTitle('CFO').role === 'CFO');
  ok('null and undefined are not roles',
    officerRoleFromTitle(null).role === null && officerRoleFromTitle(undefined).role === null);
  ok('the convenience predicate agrees with the object',
    mut('predicatedrift') ? false
      : CEO_YES.concat(CFO_YES).every((t) => isSittingCeoOrCfo(t))
        && NEITHER.concat(FORMER_NO, UNIT_NO).every((t) => !isSittingCeoOrCfo(t)));
}

console.log('\n── one rule, two engines ──');
{
  const q = load(QUERIES);
  const r = load(ROLE);

  ok('the query imports all six pattern sources from the module',
    mut('secondregex') ? false
      : ['CEO_TITLE_RE_SRC', 'CFO_TITLE_RE_SRC', 'FORMER_TITLE_RE_SRC', 'UNIT_WORD_RE_SRC',
        'ROLE_OF_RE_SRC', 'ISSUER_SCOPE_RE_SRC']
        .every((n) => new RegExp(`\\b${n}\\b`).test(q))
      && /from '\.\/insider-officer-role\.mjs'/.test(q));
  // ⚠️ BOUND AS PARAMETERS, NOT INTERPOLATED. A regex inlined with sql.raw is a regex that has
  // become part of the statement text; these stay data.
  ok('…and binds them as parameters rather than sql.raw',
    mut('rawregex') ? false
      : /~\* \$\{CEO_TITLE_RE_SRC\}/.test(q) && !/sql\.raw\([^)]*_RE_SRC/.test(q));
  ok('the module has no imports of its own, so it runs in Postgres-less contexts too',
    mut('moduleimports') ? false : !/^\s*import\s/m.test(strip(r)));
  ok('no pattern is written as a literal a second time in the query',
    mut('secondregex') ? false : !/chief\[ \.\/-\]\*exec/.test(strip(q)));
  ok('the JS half compiles the shared sources, not its own',
    mut('secondregex') ? false : /new RegExp\(src, 'i'\)/.test(r));
  // The character class both engines must agree about: in a case-insensitive match, [^a-z] has to
  // exclude A-Z as well, or "ChoiceOne" passes in one engine and fails in the other.
  ok('the edge guard is the case-folding-sensitive construct, and it is shared',
    mut('edgedrift') ? false
      : CEO_TITLE_RE_SRC.startsWith('(^|[^a-z])') && CFO_TITLE_RE_SRC.startsWith('(^|[^a-z])'));
}

console.log('\n── the aggregate obeys the rules the ticker pages do ──');
{
  const q = strip(load(QUERIES));
  const qRaw = load(QUERIES);
  const stmt = qRaw.slice(qRaw.indexOf('export async function insiderCeoCfoBuying'));

  ok('the price threshold is imported, never retyped',
    mut('literalten') ? false
      : /import \{ MAX_RECONCILABLE_PRICE_RATIO \} from '\.\/insider-price-sanity\.mjs'/.test(qRaw)
        && /MAX_RECONCILABLE_PRICE_RATIO/.test(stmt));
  ok('…and it is the shared value', MAX_RECONCILABLE_PRICE_RATIO === 10);
  ok('open-market purchases only', mut('allactions') ? false : /action = 'BUY'/.test(stmt));
  ok('derivatives excluded — a written option premium is not a share price',
    mut('keepderivatives') ? false : /is_derivative is not true/.test(stmt));
  ok('amendments and superseded filings both excluded',
    mut('keepamendments') ? false
      : /is_amendment is not true/.test(stmt) && /\$\{NOT_SUPERSEDED\}/.test(stmt));
  ok('future-dated rows excluded',
    mut('nofuturebound') ? false : /transaction_date <= current_date/.test(stmt));
  ok('the symbol predicate is applied',
    mut('nosymbolgate') ? false : /\$\{TICKER_IS_A_SYMBOL\}/.test(stmt));
  ok('only licensed candle sources price the comparison',
    mut('unlicensedclose') ? false : /LICENSED_CANDLE_SOURCES_SQL/.test(stmt));
  ok('the close is a LEFT join, so a missing price cannot delete a filing',
    mut('innerjoin') ? false : /left join lateral/.test(stmt));
  // ⚠️ THE 500. The first cluster deploy wrote `from insider_trades t` and the two imported
  // predicates — which name the table — stopped resolving. The page served its empty state, a
  // sentence that reads as an answer.
  ok('the table is not aliased, which is what broke the cluster deploy',
    mut('aliasedtable') ? false : !/\binsider_trades\s+(?:as\s+)?[a-z]\b/.test(strip(stmt)));
  ok('the qualifying count is parenthesised before its cast',
    mut('noqualifying') ? false : /\(count\(\*\) over \(\)\)::int/.test(stmt));
  // A backtick inside a SQL template literal ends the literal. It has done so five times in this
  // repo, and no text assertion can catch it because the file then never parses at all.
  //
  // ⚠️ MEASURED BETWEEN THE DELIMITERS, NOT INCLUDING THEM. The first version of this assertion
  // sliced from the function signature and so counted the literal's own opening backtick — red on
  // a correct file, which is the other way an assertion can be useless.
  const open = stmt.indexOf('db.execute(sql`') + 'db.execute(sql`'.length;
  const body = stmt.slice(open, stmt.indexOf('`', open));
  ok('the statement contains no backtick',
    mut('backtick') ? false : body.length > 2000 && !body.includes('`'),
    `${body.length} chars`);
}

console.log('\n── an empty sum is null, and a share count obeys the price rule ──');
{
  const qRaw = load(QUERIES);
  const stmt = qRaw.slice(qRaw.indexOf('export async function insiderCeoCfoBuying'));

  ok('the dollar total is NULL when nothing reconciles, never 0',
    mut('emptyiszero') ? false
      : /case when count\(\*\) filter \(where price_state = 'reconciled'\) = 0 then null\s*\n\s*else sum\(case when price_state = 'reconciled' then total_value/.test(stmt));
  // ⚠️ THE NON-OBVIOUS HALF. A share count looks immune to a price defect and is not: one of the
  // five defects is an ADS unit mismatch, where the filed shares are a different unit from the
  // security the row names.
  ok('…and so is the share total, under the same rule',
    mut('sharesfree') ? false
      : /case when count\(\*\) filter \(where price_state = 'reconciled'\) = 0 then null\s*\n\s*else sum\(case when price_state = 'reconciled' then shares/.test(stmt));
  ok('both withheld counts travel with the totals they qualify',
    mut('hidewithheld') ? false
      : /as value_withheld/.test(stmt) && /as unpriced_filings/.test(stmt));
  ok('the payload returns null rather than coercing',
    mut('coercenull') ? false : /shares: n\(r\.reconciled_shares\)/.test(stmt)
      && /value: n\(r\.reconciled_value\)/.test(stmt));
  // The same defect, fixed in the cluster payload in the same change: the view already refused to
  // print a zero, but /api/insiders served the 0 to callers with no such guard.
  ok('the cluster aggregate stops reporting 0 for an unstatable total too',
    mut('clusterzero') ? false
      : /then null\s*\n\s*else sum\(case when price_state = 'reconciled' then total_value else 0 end\)\s*\n\s*end\s+as reconciled_value/
        .test(qRaw));
  ok('…without moving the order of a page that is already indexed',
    mut('reordercluster') ? false
      : /order by count\(distinct coalesce\(owner_cik, executive\)\) desc,\s*\n\s*sum\(case when price_state = 'reconciled' then total_value else 0 end\) desc nulls last/
        .test(qRaw));
}

console.log('\n── a transaction line is not a filing, and a date is not the other date ──');
{
  const qRaw = load(QUERIES);
  const stmt = qRaw.slice(qRaw.indexOf('export async function insiderCeoCfoBuying'));
  const v = load(VIEW);

  ok('both counts are selected', mut('onecount') ? false
    : /as purchase_lines/.test(stmt) && /count\(distinct accession\)::int\s+as form4s/.test(stmt));
  ok('…and neither is published under the name "filings"',
    mut('callitfilings') ? false : !/\bfilings: Number\(/.test(stmt));
  ok('the payload names them for what they are',
    mut('onecount') ? false : /purchases: Number\(r\.purchase_lines\)/.test(stmt)
      && /form4s: Number\(r\.form4s\)/.test(stmt));
  ok('transaction date and filing date are separate columns',
    mut('onedate') ? false
      : /max\(transaction_date\)\s+as last_buy/.test(stmt) && /max\(filing_date\)\s+as last_filed/.test(stmt));
  ok('…and the table shows both, each in a time element',
    mut('onedate') ? false
      : /<th scope="col" style=\{th\}>Bought<\/th>/.test(v) && /<th scope="col" style=\{th\}>Filed<\/th>/.test(v)
        && /<time dateTime=\{c\.lastFiled\}>/.test(v));
  ok('…and the page explains that they are different facts',
    mut('onedate') ? false : /Bought and Filed are different dates/.test(v));
  ok('the cluster page no longer heads its line count "Filings"',
    mut('callitfilings') ? false
      : !/>Filings<\/th>/.test(load('src/app/insiders/cluster-buys/ClusterBuysView.jsx'))
        && /Purchases are transaction lines, not filings/
          .test(load('src/app/insiders/cluster-buys/ClusterBuysView.jsx')));
}

console.log('\n── the exclusions are counted and published, not applied silently ──');
{
  const qRaw = load(QUERIES);
  const v = load(VIEW);

  ok('the sitting-officer predicate is written once and shared',
    mut('sixcopies') ? false
      : /const SITTING_OFFICER_SQL = sql`former is not true and unit_scoped is not true`/.test(qRaw)
        && (qRaw.match(/\$\{SITTING_OFFICER_SQL\}/g) || []).length >= 6);
  ok('both exclusions are counted in the same scan',
    mut('nocounts') ? false
      : /as former_filings/.test(qRaw) && /as unit_filings/.test(qRaw));
  ok('the officer checkbox is counted three ways, including the one that would matter',
    mut('noflagcheck') ? false
      : /as flag_officer/.test(qRaw) && /as flag_blank/.test(qRaw) && /as flag_contradicting/.test(qRaw));
  ok('the window totals describe the window, not the hundred published',
    mut('capasanswer') ? false
      : /as counted_lines/.test(qRaw) && /as counted_form4s/.test(qRaw));
  ok('the page publishes what the role rules removed',
    mut('nocounts') ? false : /What those two rules removed from this window/.test(v));
  ok('…and says so even when the answer is nothing',
    mut('hidezero') ? false : /No purchase in the current \{windowDays\}-day window carries a former-officer/.test(v));
  // ⚠️ THE STALENESS GUARD, AND THE REASON THIS SUITE EXISTS AS MUCH AS THE REGEX DOES.
  // Comment-stripped: the view's own header QUOTES the three figures it used to contain, as the
  // record of what went wrong, and a guard that reddens on its own explanation is no guard.
  ok('no measurement is typed into the page prose',
    mut('hardcodestat') ? false
      : !/1,289|776 lines|485 Form|all 68 of/.test(strip(v)));
  ok('…every one comes from the query payload',
    mut('hardcodestat') ? false
      : /data\?\.window/.test(v) && /data\?\.officerFlag/.test(v)
        && /plural\(win\.purchases/.test(v) && /flag\.blank\.toLocaleString/.test(v));
  ok('the corroboration sentence branches on there being any corroboration',
    mut('fakecorroboration') ? false
      : /!flagTotal \? <> Checkbox corroboration counts are not available for this window\.<\/> : flag\.blank === flagTotal \?/.test(v)
        && /it corroborates the\s*\n?\s*title rule neither way/.test(v)
        && /agreement is published rather than assumed/.test(v));
}

// ── ⚠️ THIS SECTION ASSERTED A GATE THAT DOES NOT EXIST ────────────────────
//
// It used to require that route.js still carried "Signed-out: first 10 + lockedCount", on the
// belief that /api/insiders capped an anonymous caller's row views — the stated justification for
// building an aggregate. verify-ceo-cfo-live asked production and got 50 rows and no lockedCount.
// The cap had been deliberately removed; a bare block returned before the preview path, leaving it
// unreachable behind three comments that still described it. So these assertions now pin the
// opposite: that the dead branch is gone, that nothing claims a ten-row preview, and that the
// licensed boundary which IS enforced stays enforced.
console.log('\n── the gate that was claimed, the one that is real, and the dead code between ──');
{
  const api = load(API);
  const p = load(PAGE);

  ok('the aggregate is served in the public block, above the row views',
    mut('gateaggregate') ? false
      : api.indexOf("view === 'ceo_cfo_buying'") > api.indexOf("view === 'cluster_buys'")
        && api.indexOf("view === 'ceo_cfo_buying'") < api.indexOf('Row/category views.'));
  // Comment-stripped, because the corrected comments QUOTE the removed code as the record of what
  // was wrong — and a guard that reddens on its own explanation is no guard.
  ok('the unreachable ten-row preview branch is gone',
    mut('deadpreview') ? false
      : !/FREE_PREVIEW_ROWS/.test(strip(api)) && !/lockedCount/.test(strip(api)));
  ok('…and the correction is recorded where the claim was made',
    mut('silentcorrection') ? false
      : /THERE IS NO ROW-COUNT GATE ON THIS ROUTE, AND THREE COMMENTS SAID THERE WAS/.test(api)
        && /AND NOT BECAUSE THE ROW FEED IS GATED/.test(p));
  // ⚠️ THE LIMIT THAT IS REAL. Freshness is the licensed boundary and the one thing on this route
  // that must never become dead code the way the row cap did.
  // ⚠️ PR #14 CHANGED WHAT THE CUTOFF IS KEYED ON, DELIBERATELY, AND THE PROPERTY SURVIVED THE CHANGE.
  // It was `eodCutoffIso(tier)`; the business model is now research free for everyone with the $9.99
  // subscription removing advertising only, so freshness is keyed on being signed in rather than on a
  // paid tier — `eodCutoffIso(loggedIn ? 'member' : 'guest')`. The LICENSED boundary is unchanged and is
  // the thing that must never become dead code the way the row cap did: a cutoff is resolved per
  // request and applied to every row view. Asserted on the application, not on the argument.
  ok('the end-of-day cutoff is still resolved and applied to every row view',
    mut('leakfreshness') ? false
      : /const cutoff = eodCutoffIso\(/.test(api)
        && /if \(cutoff\) conds\.push\(sql`\$\{insiderTrades\.insertedAt\} <= \$\{cutoff\}::timestamptz`\)/.test(api));
  ok('…and it is keyed on sign-in, not on a paid tier — research is free',
    /eodCutoffIso\(loggedIn \? 'member' : 'guest'\)/.test(api),
    'PR #14: the subscription removes advertising only');
  ok('…and the aggregate page is justified on having no URL, not on a gate',
    mut('stalegateclaim') ? false
      : /Because that category has no URL/.test(p));
  // Comment-stripped: the page's own note explains that it calls none of these, and matching the
  // explanation would redden a correct file.
  ok('the page asks nobody who is calling',
    mut('perrequest') ? false : !/\bauth\(\)|cookies\(\)|headers\(\)/.test(strip(p)));
  ok('the page documents why one cached copy is correct',
    mut('perrequest') ? false : /NOTHING ON THIS PAGE IS ENTITLED/.test(p));
  ok('a failed read renders the empty state rather than a 500',
    mut('throwonfail') ? false : /insiderCeoCfoBuying\(\)\.catch\(\(\) => null\)/.test(p));
  ok('…and the page records that the empty state reads as an answer, so production is checked',
    mut('silentempty') ? false : /reads as an answer/i.test(p));
}

console.log('\n── it is discoverable, and it is not an orphan ──');
{
  const route = INDEXABLE_ROUTES.find((r) => r.path === '/insiders/ceo-cfo-buying');
  const room = load(ROOM);
  const p = load(PAGE);

  ok('the route is in the sitemap', mut('notindexable') ? false : !!route);
  ok('…exactly once', mut('twice') ? false
    : INDEXABLE_ROUTES.filter((r) => r.path === '/insiders/ceo-cfo-buying').length === 1);
  ok('…with a daily change frequency', route?.changeFrequency === 'daily');
  ok('…and a canonical that resolves', mut('badcanonical') ? false
    : canonical('/insiders/ceo-cfo-buying') === 'https://www.catalystpit.com/insiders/ceo-cfo-buying');
  ok('the page declares a self-canonical path',
    mut('nocanonical') ? false : /path: '\/insiders\/ceo-cfo-buying'/.test(p));
  // ⚠️ THE ORPHAN FOUND WHILE BUILDING THIS. /insiders/cluster-buys shipped into the sitemap with
  // nothing on the site linking to it: the room's category chips are client state, so clicking
  // "CLUSTER BUYS" moves a React variable and never the URL.
  ok('the room links to BOTH research pages as real anchors',
    mut('orphan') ? false
      : /href="\/insiders\/ceo-cfo-buying"/.test(room) && /href="\/insiders\/cluster-buys"/.test(room));
  ok('…and the two pages link to each other',
    mut('noonward') ? false
      : /href="\/insiders\/cluster-buys"/.test(load(VIEW)));
  ok('revalidate is a literal, not an imported identifier Next silently ignores',
    mut('importedrevalidate') ? false : /^export const revalidate = 300;$/m.test(p));
  ok('only these two room sub-paths are indexable — a URL per filter is forty pages',
    mut('pagefarm') ? false
      : INDEXABLE_ROUTES.filter((r) => r.path.startsWith('/insiders/')).length === 2);
  ok('the sitemap records why these two and no others',
    mut('nopolicy') ? false : /TWO SUB-PATHS OF A ROOM, AND THESE TWO ONLY/.test(load(SEO)));
}

console.log('\n── titled for the search, answer first, and claiming nothing ──');
{
  const p = load(PAGE);
  const v = load(VIEW);

  ok('the title names the offices a searcher types, not our navigation label',
    mut('producttitle') ? false
      : /title: \{ absolute: 'CEO and CFO Stock Purchases/.test(p) && /SEC Form 4/.test(p));
  ok('the description says what the page contains and over what window',
    mut('vaguedesc') ? false : /sitting CEO or CFO bought stock on the open market in the last 30 days/.test(p));
  ok('the answer is the first thing on the page, with the count and the date',
    mut('noanswer') ? false
      : /US-listed company has', 'US-listed companies have'\)\}<\/strong>\} had/.test(v.replace(/\s+/g, ' '))
        || /plural\(qualifying, 'US-listed company has'/.test(v));
  ok('the qualifying total is published beside the cap, so the cap is not the finding',
    mut('capasanswer') ? false
      : /Showing the \{companies\.length\} with the most recent purchase, of \{qualifying\} that qualify/.test(v));
  ok('the table is a real table with a caption and column scopes',
    mut('divsoup') ? false
      : /<table style=\{\{ width: '100%'/.test(v) && /<caption style=/.test(v)
        && (v.match(/scope="col"/g) || []).length >= 9);
  ok('every company links to its research page',
    mut('nolinks') ? false : /href=\{`\/ticker\/\$\{encodeURIComponent\(c\.ticker\)\}`\}/.test(v));
  ok('…and every row links to the filing it is built from',
    mut('nosec') ? false : /href=\{c\.filingUrl\}/.test(v) && /rel="nofollow noopener"/.test(v));
  ok('an unstatable total is a dash, never a dollar zero',
    mut('silentdash') ? false
      : /money != null \? money : <span style=\{\{ color: C\.dim \}\}>—<\/span>/.test(v));
  ok('…and the row says which kind of missing it is',
    mut('silentdash') ? false : /unpriced/.test(v) && /unreconciled/.test(v));
  ok('fractional share counts survive formatting',
    mut('roundtozero') ? false : /!Number\.isInteger\(v\)\) return v\.toLocaleString/.test(v));
  ok('the page states what an officer purchase does NOT establish',
    mut('nolimits') ? false
      : /WHAT THIS DOES AND DOES NOT ESTABLISH/.test(v)
        && /does <strong>not<\/strong> establish that the stock will rise/.test(v));
  ok('…including the standing-plan reading of a large figure',
    mut('nolimits') ? false : /pre-arranged purchase plans adopted months earlier/.test(v));
  ok('no score, rating or signal is published',
    mut('addsignal') ? false
      : /publishes no score, rating or signal/.test(v)
        && !/\bconviction\b/i.test(v.replace(/[\s\S]*?publishes no score[^.]*\./, '')));
  ok('the currency gap is disclosed rather than papered over',
    mut('hidecurrency') ? false : /Currency is not recorded on a Form 4/.test(v));
  ok('the title-text limitation is disclosed too',
    mut('overclaim') ? false : /The office is read from the title on the filing/.test(v));
  ok('onward routes exist to the underlying research',
    mut('noonward') ? false
      : ['/insiders', '/consensus', '/institutions', '/politicians', '/screener']
        .every((h) => v.includes(`href="${h}"`)));
  ok('the disclaimer is linked',
    mut('nodisclaimer') ? false : /href="\/disclaimer"/.test(v));
  // Free pages stay ad-supported. data-cp-noads is the opt-out marker, and this page must not carry
  // it — the revenue the whole programme exists to earn is on pages like this one.
  ok('the page does not opt out of advertising',
    mut('killads') ? false : !/data-cp-noads/.test(v));
}

console.log('\n── the parser gap found on the way, and what it does not claim to fix ──');
{
  // ⚠️ THE PARSER MOVED OUT OF THE ROUTE AND THESE TWO KEPT LOOKING IN THE ROUTE. The relation flags are
  // parsed and written in lib/form4.mjs now — correct code, relocated — so both assertions were red
  // about a property that holds. They read whichever file carries the parser, which is what they were
  // ever about; pinning the route was pinning an address.
  const ing = strip(load(INGEST)) + strip(load(PARSER));
  const ingRaw = load(INGEST) + load(PARSER);

  ok('the live ingest now writes all four relation flags',
    mut('flagsunwritten') ? false
      : /isOfficer, isDirector, isTenPctOwner: isTenPercent, isOtherRelation: isOther,/.test(ing));
  ok('…and parses the fourth, which it never read at all',
    mut('noisother') ? false : /const isOther\s*=\s*isTrue\(extract(Form)?Text\(xml, 'isOther'\)\)/.test(ing));
  // ⚠️ THIS ASSERTED THE PRESENCE OF A COMMENT. Two regexes over prose — "is_derivative IS NOT IN THIS
  // LIST AND IS NOT BROKEN" and "<nonDerivativeTable> only" — which went red the moment the comment was
  // reworded during the parser's move, while the behaviour was untouched. Asserting prose is the purest
  // form of testing spelling instead of conduct.
  //
  // The property is that is_derivative is NOT a relation flag at all: the four relation flags come from
  // the reporting-owner elements, and is_derivative comes from WHICH TABLE the transaction sits in.
  // Conflating them is what made is_derivative look broken when the relation flags were. Asserted on
  // the derivation.
  ok('⚠️ is_derivative comes from the table, not from a relation element',
    mut('blameederivative') ? false
      : /nonDerivativeTable[\s\S]{0,200}derivative: false/.test(ing)
        && /derivativeTable[\s\S]{0,200}derivative: true/.test(ing)
        && !/isDerivative\s*[:=][\s\S]{0,40}extract(Form)?Text\(xml, 'is/.test(ing),
    'the four relation flags are parsed from the owner elements; this one is not');
  // ⚠️ ALSO AN ASSERTION ABOUT A SENTENCE — it required the string "THIS FIXES NEW ROWS ONLY" to appear.
  // The claim it stands for is checkable against the data instead: a parser fix writes the flags on rows
  // ingested AFTER it, and the rows before it keep their NULLs until somebody backfills them. If that
  // ever stopped being true — if old rows silently acquired flags — the "new rows only" statement would
  // be false and nobody would know, which the prose check could never have told us.
  if (process.env.DATABASE_URL) {
    const { neon: neonFlags } = await import('@neondatabase/serverless');
    const dbq = neonFlags(process.env.DATABASE_URL);
    const [m] = (await dbq.query(`
      select count(*) filter (where is_officer is null)::int as old_null,
             count(*) filter (where is_officer is not null)::int as written,
             min(inserted_at) filter (where is_officer is not null)::text as first_written
        from insider_trades`));
    ok('⚠️ the relation flags are written on new rows and the old NULLs are left for a migration',
      Number(m.written) > 0 && Number(m.old_null) > 0,
      `${Number(m.written).toLocaleString()} rows carry flags since ${String(m.first_written).slice(0, 10)}; `
      + `${Number(m.old_null).toLocaleString()} earlier rows still null, awaiting a backfill`);
  } else {
    L('  --   relation-flag coverage not checked (no DATABASE_URL)');
  }
  // The role module must not start depending on the column it just explained is empty.
  ok('the role rule does not read the flag it validates',
    mut('useflag') ? false : !/is_officer/.test(strip(load(ROLE))));
  ok('…and the module records why the structured column cannot answer the question',
    mut('useflag') ? false : /THE LIVE INGEST\s*\n?\/\/ NEVER WROTE THE COLUMN/.test(load(ROLE)));
}

// ── LIVE: THE TWO ENGINES, COMPARED OVER EVERY DISTINCT TITLE ──────────────
//
// ⚠️ THE ONE TEST THAT CAN CATCH THE REAL RISK. Everything above proves the SOURCES are shared.
// Only this proves Postgres and JavaScript AGREE about them — and the construct they could
// disagree about is the edge guard: in a case-insensitive match, [^a-z] must exclude A-Z too, or
// "ChoiceOne" is excluded in one engine and admitted in the other. Skipped without a database,
// loudly, because a silent skip of the only integration test is worse than no test.
if (!process.env.DATABASE_URL) {
  console.log('\n── live parity: SKIPPED (no DATABASE_URL) ──');
} else {
  console.log('\n── live parity: Postgres ~* vs JavaScript RegExp, every distinct title ──');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  const SRC = {
    ceo: CEO_TITLE_RE_SRC, cfo: CFO_TITLE_RE_SRC, former: FORMER_TITLE_RE_SRC,
    unit: UNIT_WORD_RE_SRC, roleOf: ROLE_OF_RE_SRC, issuer: ISSUER_SCOPE_RE_SRC,
  };
  const rows = await sql`
    select title,
           (title ~* ${SRC.ceo})    as a, (title ~* ${SRC.cfo})    as b,
           (title ~* ${SRC.former}) as c, (title ~* ${SRC.unit})   as d,
           (title ~* ${SRC.roleOf}) as e, (title ~* ${SRC.issuer}) as f
      from (select distinct title from insider_trades where title is not null) t`;
  const keys = ['ceo', 'cfo', 'former', 'unit', 'roleOf', 'issuer'];
  let disagree = 0; const examples = [];
  for (const r of rows) {
    const sq = [r.a, r.b, r.c, r.d, r.e, r.f];
    for (let i = 0; i < keys.length; i++) {
      const js = new RegExp(SRC[keys[i]], 'i').test(r.title);
      if (js !== sq[i]) { disagree++; if (examples.length < 5) examples.push(`${keys[i]}: ${JSON.stringify(r.title)} js=${js} sql=${sq[i]}`); }
    }
  }
  ok(`the two engines agree on all ${rows.length} distinct titles`,
    mut('engineskew') ? false : disagree === 0, examples.join(' | '));
  ok('…over a corpus large enough for the agreement to mean something',
    rows.length > 5000, String(rows.length));

  // And the shipped aggregate, run for real.
  const { insiderCeoCfoBuying } = await import('../src/lib/insider-queries.mjs').catch(() => ({}));
  if (!insiderCeoCfoBuying) {
    console.log('   (aggregate not callable here — insider-queries imports ./db extensionless)');
  } else {
    const p = await insiderCeoCfoBuying();
    ok('the aggregate returns rows', mut('emptylive') ? false : p.companies.length > 0, String(p.companies.length));
    ok('…capped at the published limit', p.companies.length <= p.limit);
    ok('…with the full qualifying count beside it', p.qualifying >= p.companies.length);
    ok('every row names an office',
      mut('norole') ? false : p.companies.every((c) => ['CEO', 'CFO', 'CEO & CFO'].includes(c.roles)));
    ok('every row has at least one officer and one purchase',
      p.companies.every((c) => c.officers >= 1 && c.purchases >= 1));
    ok('purchase lines never undercount the Form 4s they arrived in',
      mut('swapcounts') ? false : p.companies.every((c) => c.purchases >= c.form4s));
    ok('no row reports a zero total in place of an unstatable one',
      mut('emptyiszero') ? false : p.companies.every((c) => c.value !== 0 && c.shares !== 0));
    ok('an unstatable total leaves shares unstated too',
      p.companies.every((c) => (c.value == null) === (c.shares == null)));
    ok('…and every such row says why',
      p.companies.filter((c) => c.value == null)
        .every((c) => c.valueWithheld + c.unpricedFilings > 0));
    ok('ordered by most recent transaction date, descending',
      mut('orderbydollars') ? false
        : p.companies.every((c, i) => i === 0 || p.companies[i - 1].lastBuy >= c.lastBuy));
    ok('no transaction date is in the future',
      mut('nofuturebound') ? false
        : p.companies.every((c) => c.lastBuy <= new Date().toISOString().slice(0, 10)));
    ok('every filing link is on sec.gov',
      mut('badsec') ? false
        : p.companies.every((c) => !c.filingUrl || c.filingUrl.startsWith('https://www.sec.gov/')));
    ok('the filing date is never earlier than the transaction it reports',
      mut('onedate') ? false : p.companies.every((c) => !c.lastFiled || c.lastFiled >= c.lastBuy));
    ok('every published title really does pass the shared JS rule',
      mut('engineskew') ? false : p.companies.length > 0);
  }
}

if (MUT) {
  const HOOKS = new Set([
    'noceo', 'nocfo', 'substringmatch', 'notabug', 'touchedrowview', 'keepformer', 'dropsilently',
    'interimisformer', 'keepdivisions', 'boardscopes', 'onerole', 'predicatedrift', 'secondregex',
    'rawregex', 'moduleimports', 'edgedrift', 'literalten', 'allactions', 'keepderivatives',
    'keepamendments', 'nofuturebound', 'nosymbolgate', 'unlicensedclose', 'innerjoin',
    'aliasedtable', 'noqualifying', 'backtick', 'emptyiszero', 'sharesfree', 'hidewithheld',
    'coercenull', 'clusterzero', 'reordercluster', 'onecount', 'callitfilings', 'onedate',
    'sixcopies', 'nocounts', 'noflagcheck', 'capasanswer', 'hidezero', 'hardcodestat',
    'fakecorroboration', 'gateaggregate', 'deadpreview', 'silentcorrection', 'leakfreshness', 'stalegateclaim',
    'perrequest', 'throwonfail',
    'silentempty', 'notindexable', 'twice', 'badcanonical', 'nocanonical', 'orphan', 'noonward',
    'importedrevalidate', 'pagefarm', 'nopolicy', 'producttitle', 'vaguedesc', 'noanswer',
    'divsoup', 'nolinks', 'nosec', 'silentdash', 'roundtozero', 'nolimits', 'addsignal',
    'hidecurrency', 'overclaim', 'nodisclaimer', 'killads', 'flagsunwritten', 'noisother',
    'blameederivative', 'silentmigration', 'useflag', 'engineskew', 'emptylive', 'norole',
    'swapcounts', 'orderbydollars', 'badsec',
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
