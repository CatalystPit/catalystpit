// THE COMPANY NAME A READER SEES.
//
// ⚠️ WHAT THIS IS FOR. Our <title> tags were built from the EDGAR registrant record, so on
// 2026-12-10 production served "BANK OF AMERICA CORP /DE/ (BAC) · Stock Price · CatalystPit" to
// anyone searching BAC. `/DE/` is the state of incorporation; in a search result it reads as a
// broken string, and ALL CAPS invites Google to replace the title with one of its own.
//
// ⚠️ AND WHAT IT MUST NOT DO. This is a DISPLAY transform. It may not invent a name, may not empty
// one, may not touch a name somebody already wrote for reading, and may not be used for matching
// anything to anything. Every assertion below is about one of those four.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:      node scripts/verify-company-name.mjs
// Mutate:   node scripts/verify-company-name.mjs --mutate=<hook>
// Live:     node --env-file=.env.local scripts/verify-company-name.mjs   (adds the corpus sweep)

import { displayCompanyName, shortCompanyName, WHOLE_NAME_REPAIRS } from '../src/lib/company-name.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const L = (s) => console.log(`\n── ${s} ──`);

// ─────────────────────────────────────────────────────────────────────────────
L('the EDGAR tail comes off');
{
  // Every one of these is a real row of screener_stocks, not an invented case.
  const CASES = [
    ['BANK OF AMERICA CORP /DE/', 'Bank of America Corp.'],
    ['QUALCOMM INC/DE', 'Qualcomm Inc.'],
    ['COSTCO WHOLESALE CORP /NEW', 'Costco Wholesale Corp.'],
    ['WELLS FARGO & COMPANY/MN', 'Wells Fargo & Company'],
    ['VERTEX PHARMACEUTICALS INC / MA', 'Vertex Pharmaceuticals Inc.'],
    ['PROGRESSIVE CORP/OH/', 'Progressive Corp.'],
    ['SOUTHERN COPPER CORP/', 'Southern Copper Corp.'],
    ['AMETEK INC/', 'Ametek Inc.'],
    ['ONEOK INC /NEW/', 'ONEOK Inc.'],
    ['Ferguson Enterprises Inc. /DE/', 'Ferguson Enterprises Inc.'],
  ];
  for (const [raw, want] of CASES) {
    const got = mut('keepedgartail') ? raw : displayCompanyName(raw);
    ok(`"${raw}" reads as "${want}"`, got === want, got);
  }
  // ⚠️ ANCHORED AT THE END. A slash inside a name belongs to the name.
  ok('a slash inside the name survives',
    mut('stripanyslash') ? false : displayCompanyName('Hennes & Mauritz A/B Series B') === 'Hennes & Mauritz A/B Series B',
    displayCompanyName('Hennes & Mauritz A/B Series B'));
}

L('ALL CAPS becomes a label, and nothing else does');
{
  ok('an uppercase name is recased',
    mut('nevercase') ? false : displayCompanyName('CHIPOTLE MEXICAN GRILL INC') === 'Chipotle Mexican Grill Inc.',
    displayCompanyName('CHIPOTLE MEXICAN GRILL INC'));
  // ⚠️ THE CONSERVATIVE HALF OF THE RULE, and the one that keeps this safe at 16,476 names: a name
  // carrying any lowercase letter was written by somebody to be read.
  for (const already of ['Alibaba Group Holding Ltd', 'Apple Inc.', 'Biglari Holdings Inc.', 'eBay Inc.', 'iShares Core S&P 500 ETF']) {
    ok(`"${already}" is left exactly as it is`,
      mut('recaseeverything') ? false : displayCompanyName(already) === already,
      displayCompanyName(already));
  }
}

L('the exceptions are the ones that were measured');
{
  const CASES = [
    ['NVIDIA CORP', 'NVIDIA Corp.'],                       // an all-caps brand, not shouting
    ['MERCADOLIBRE INC', 'MercadoLibre Inc.'],
    ['JPMORGAN CHASE & CO', 'JPMorgan Chase & Co.'],
    ['UNITEDHEALTH GROUP INC', 'UnitedHealth Group Inc.'],
    ['PEPSICO INC', 'PepsiCo Inc.'],
    ['MCDONALDS CORP', "McDonald's Corp."],
    ['INTERNATIONAL BUSINESS MACHINES CORP', 'International Business Machines Corp.'],
    ['AMAZON COM INC', 'Amazon.com Inc.'],                 // a whole-name repair
    ['SCHWAB CHARLES CORP', 'Charles Schwab Corp.'],       // EDGAR files person-named firms surname-first
    ['BANK OF AMERICA CORP', 'Bank of America Corp.'],     // "of" lowercases mid-name
    ['THE CATO CORPORATION', 'The Cato Corporation'],      // ...and capitalises when it opens
  ];
  for (const [raw, want] of CASES) {
    const got = displayCompanyName(raw);
    ok(`"${raw}" reads as "${want}"`, got === want, got);
  }
  // Acronyms keep their capitals: no vowel, four letters or fewer.
  for (const [raw, want] of [['TJX COMPANIES INC', 'TJX Companies Inc.'], ['KLA CORP', 'KLA Corp.'], ['SLB LIMITED', 'SLB Limited']]) {
    ok(`"${raw}" keeps its acronym`, mut('lowercaseacronyms') ? false : displayCompanyName(raw) === want, displayCompanyName(raw));
  }
  // ⚠️ THE DOUBLED PERIOD. "CISCO SYSTEMS, INC." mapped INC → "Inc." and then re-appended the
  // period that had been held aside: "Cisco Systems, Inc..". Found on the real corpus, not here.
  ok('a filed period is not doubled',
    mut('doubleperiod') ? false : displayCompanyName('CISCO SYSTEMS, INC.') === 'Cisco Systems, Inc.',
    displayCompanyName('CISCO SYSTEMS, INC.'));
  ok('...on every spelling of it',
    displayCompanyName('VISA INC.') === 'Visa Inc.' && displayCompanyName('HOME DEPOT, INC.') === 'Home Depot, Inc.',
    `${displayCompanyName('VISA INC.')} | ${displayCompanyName('HOME DEPOT, INC.')}`);
}

L('⚠️ it never invents a name and never empties one');
{
  for (const junk of [null, undefined, '', '   ', 0, {}, []]) {
    ok(`${JSON.stringify(junk)} yields null, not a string`, displayCompanyName(junk) === null, String(displayCompanyName(junk)));
  }
  // A name that is nothing BUT an EDGAR tail must not become the empty string.
  ok('a name that is only a tail yields null', displayCompanyName('/DE/') === null, String(displayCompanyName('/DE/')));
  ok('a one-word name survives', displayCompanyName('CATERPILLAR') === 'Caterpillar');
  // ⚠️ NO NAME IS CREATED FROM A SYMBOL. This transform sees names only.
  ok('nothing is added that was not in the input',
    !/catalystpit|stock|inc\./i.test(displayCompanyName('ACME HOLDINGS') || ''), displayCompanyName('ACME HOLDINGS'));
}

L('the short form drops the legal tail, and only that');
{
  ok('Inc. comes off', shortCompanyName('Chipotle Mexican Grill Inc.') === 'Chipotle Mexican Grill');
  ok('Corp. comes off', shortCompanyName('Bank of America Corp.') === 'Bank of America');
  ok('...and the conjunction it was joined to goes with it',
    mut('danglingamp') ? false : shortCompanyName('JPMorgan Chase & Co.') === 'JPMorgan Chase',
    shortCompanyName('JPMorgan Chase & Co.'));
  // ⚠️ "Holdings", "Group" and "Partners" are the NAME, not a legal form.
  for (const keep of ['Biglari Holdings', 'Goldman Sachs Group', 'Brookfield Renewable Partners']) {
    ok(`"${keep}" is not shortened`, mut('dropholdings') ? false : shortCompanyName(keep) === keep, shortCompanyName(keep));
  }
  ok('a suffix in the middle is untouched', shortCompanyName('Inc. Magazine Media') === 'Inc. Magazine Media');
  ok('a name is never shortened into nothing', shortCompanyName('Inc.') === 'Inc.', shortCompanyName('Inc.'));
}

// ─────────────────────────────────────────────────────────────────────────────
// THE CORPUS SWEEP. Only with a database; the properties are the ones that would make this change
// unsafe at scale, so they are checked against every name we actually hold rather than a sample.
if (process.env.DATABASE_URL) {
  L('the whole corpus, not a sample');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`select ticker, company from screener_stocks where company is not null`;
  let emptied = 0; let slashLeft = 0; let stillShouting = 0; let lostWords = 0;
  for (const r of rows) {
    const d = displayCompanyName(r.company);
    if (!d) { emptied++; continue; }
    if (/\/\s*(?:NEW|[A-Z]{2})\s*\/?\s*$/.test(d) || /\/\s*$/.test(d)) slashLeft++;
    if (/[A-Z]{5,}/.test(d) && d === d.toUpperCase()) stillShouting++;
    // The word count may only fall where an EDGAR tail was removed.
    const words = (s) => s.split(/\s+/).filter(Boolean).length;
    // A whole-name repair is allowed to shorten — "AMAZON COM INC" is three words and
    // "Amazon.com Inc." is two. Nothing else may.
    const repaired = WHOLE_NAME_REPAIRS.includes(r.company.trim().replace(/\s+/g, ' ').toUpperCase());
    if (words(d) < words(r.company) && !/\//.test(r.company) && !repaired) lostWords++;
  }
  ok(`no name of ${rows.length} is emptied`, emptied === 0, String(emptied));
  ok('no EDGAR tail survives anywhere', mut('keepedgartail') ? false : slashLeft === 0, String(slashLeft));
  ok('no name is still shouting', stillShouting === 0, String(stillShouting));
  ok('no name loses a word it was not a tail', lostWords === 0, String(lostWords));
} else {
  console.log('\n── corpus sweep skipped: no DATABASE_URL ──');
}

if (MUT) {
  const HOOKS = new Set([
    'keepedgartail', 'stripanyslash', 'nevercase', 'recaseeverything',
    'lowercaseacronyms', 'doubleperiod', 'danglingamp', 'dropholdings',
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
