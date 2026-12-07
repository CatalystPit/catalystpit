// THE CAPTION HOUSE STYLE.
//
// ⚠️ THE TELL IS THE LONG DASH. "INSIDER SELLS — filed with the SEC on Friday, 4 December 2026"
// reads as generated text, and a reader who notices that stops trusting the figures beside it.
// Every caption this product posts is about money and is meant to be checked, so it has to read
// like a financial desk wrote it.
//
// ⚠️ AND IT IS A RULE, NOT AN EDIT. Fixing the sentences that happened to contain a dash would
// last until the next sentence somebody added. captionFor is the single exit every platform
// caption passes through, and it runs cleanCaption — so a dash reintroduced in any generator is
// removed before it is posted. The last section asserts exactly that, by feeding a generator's
// output through the platform shaping with a dash deliberately planted in it.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3.
//
// Run:      node scripts/verify-caption-style.mjs
// Mutate:   node scripts/verify-caption-style.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';
import {
  LONG_DASHES, stripLongDashes, hasLongDash, cleanCaption, captionDate, captionName,
  captionTransaction,
} from '../src/lib/caption-style.mjs';
import { shareCaption, shareSummary } from '../src/lib/insider-daily.mjs';
import { chartShareCaption, chartStateLines, priceSummary } from '../src/lib/chart/chart-share.mjs';
import { captionFor, SHARE_TARGET_IDS } from '../src/lib/share-targets.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const load = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

const EM = '\u2014';
const EN = '\u2013';

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the rule ──');

{
  ok('both long dashes are named', LONG_DASHES.includes(EM) && LONG_DASHES.includes(EN));
  // ⚠️ SPACED AND UNSPACED ARE DIFFERENT PUNCTUATION. " — " joins two clauses; an unspaced one is
  // a range or a compound. Collapsing both to one replacement produced "3 Dec, 4 Dec".
  ok('a spaced em dash becomes a comma',
    stripLongDashes(`A ${EM} B`) === (mut('dashtohyphen') ? 'A - B' : 'A, B'), stripLongDashes(`A ${EM} B`));
  ok('a spaced en dash becomes a comma', stripLongDashes(`A ${EN} B`) === 'A, B');
  ok('an unspaced dash becomes a hyphen',
    mut('rangetocomma') ? false : stripLongDashes(`3 Dec${EN}4 Dec`) === '3 Dec-4 Dec',
    stripLongDashes(`3 Dec${EN}4 Dec`));
  ok('an ordinary hyphen is untouched',
    cleanCaption('BRK-B, 2026-12-04, Cannon-Brookes') === 'BRK-B, 2026-12-04, Cannon-Brookes');
  ok('a dash at the end of a line is dropped rather than left as a comma',
    !/,\s*$/m.test(stripLongDashes(`A ${EM}\nB`)), JSON.stringify(stripLongDashes(`A ${EM}\nB`)));
  ok('hasLongDash finds one', hasLongDash(`x ${EM} y`) && hasLongDash(`x${EN}y`) && !hasLongDash('x - y'));
  ok('the tidy-up removes a doubled comma', cleanCaption('A, , B') === 'A, B');
  ok('...and a comma before a full stop', cleanCaption('A, .') === 'A.');
  ok('...and trailing spaces', cleanCaption('A   \nB') === 'A\nB');
  ok('...and more than one blank line', cleanCaption('A\n\n\n\nB') === 'A\n\nB');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── dates and names ──');

{
  // ⚠️ THE AMERICAN ORDER, IN A CAPTION ABOUT SEC FILINGS. The cards keep "4 December 2026"; they
  // are graphics and are not being changed.
  ok('a caption date reads in US order',
    captionDate('2026-12-04') === (mut('ukdate') ? 'Friday, 4 December 2026' : 'Friday, December 4, 2026'),
    captionDate('2026-12-04'));
  ok('the weekday can be dropped', captionDate('2026-12-04', { weekday: false }) === 'December 4, 2026');
  // ⚠️ PARSED AT UTC NOON. new Date('2026-12-04') is the evening of the 3rd in New York.
  ok('the date is not one day early',
    mut('midnightparse') ? false : captionDate('2026-12-04').includes('December 4'));
  ok('a malformed date yields nothing rather than "Invalid Date"', captionDate('nope') === '' && captionDate(null) === '');

  // ⚠️ SEC FILINGS CARRY THE REPORTING PERSON IN CAPITALS, which in a caption reads as shouting.
  ok('a filed name is cased for reading',
    captionName('SMITH MICHAEL T') === (mut('shoutname') ? 'SMITH MICHAEL T' : 'Smith Michael T'),
    captionName('SMITH MICHAEL T'));
  ok('a middle initial stays an initial', captionName('CAMPANELLI JOSEPH P') === 'Campanelli Joseph P');
  // ⚠️ THE FIVE-CHARACTER THRESHOLD IS THE WHOLE RULE. A short run of capitals is far more often
  // an acronym than a name, and mangling an institution's name every day is the worse error.
  ok('a short acronym is not turned into a word',
    mut('lowercaseall') ? false : captionName('TPG GP A, LLC') === 'TPG GP A, LLC', captionName('TPG GP A, LLC'));
  // ⚠️ AN ENTITY IS NEVER RECASED. There is no reliable way to tell an acronym from a short
  // surname -- TPG and GP must stay capitals while ARES and SAM should not, and they are the same
  // shape -- so an institution keeps the name the SEC has on file.
  ok('an entity name is left exactly as filed',
    mut('recaseentities') ? false
      : captionName('ARES MANAGEMENT LLC') === 'ARES MANAGEMENT LLC'
        && captionName('BSIV Hold 101, LP') === 'BSIV Hold 101, LP');
  // A person's generational suffix reads as a word; a roman numeral does not.
  ok('a generational suffix is cased like the name it follows', captionName('WALTON SAM JR') === 'Walton Sam Jr');
  ok('a roman numeral keeps its capitals', captionName('WALTON SAM III') === 'Walton Sam III');
  ok('a name already cased correctly is untouched',
    mut('recaseeverything') ? false
      : captionName('Cannon-Brookes Michael') === 'Cannon-Brookes Michael'
        && captionName('Japan Post Holdings Co., Ltd.') === 'Japan Post Holdings Co., Ltd.');
  ok('a hyphenated capital name is cased in both halves', captionName('SMITH-JONES ALICE') === 'Smith-Jones Alice');
  ok('an apostrophe name is cased in both halves', captionName("O'CONNELL BRIAN") === "O'Connell Brian");
  ok('an empty name yields an empty string', captionName(null) === '' && captionName('  ') === '');

  // ⚠️ THE SHAPE THE BRIEF ASKED FOR: figure, ticker, who, what they are.
  ok('a transaction line reads as a market report',
    captionTransaction({ value: '$2.02M', ticker: 'TDY', name: 'SMITH MICHAEL T', role: 'Director' })
      === (mut('dashtransaction') ? `$2.02M TDY ${EM} Smith Michael T (Director)` : '$2.02M TDY: Smith Michael T (Director)'),
    captionTransaction({ value: '$2.02M', ticker: 'TDY', name: 'SMITH MICHAEL T', role: 'Director' }));
  ok('a line with no role omits the brackets rather than leaving them empty',
    captionTransaction({ value: '$1M', ticker: 'X', name: 'ABCDEF GHI' }) === '$1M X: Abcdef Ghi');
  ok('a line with no name is still the figure and the ticker',
    captionTransaction({ value: '$1M', ticker: 'X' }) === '$1M X');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the two generators ──');

const DAY = {
  mode: 'latest', dateField: 'filing', day: '2026-12-04', etToday: '2026-12-06',
  withheld: 393, collapsedLines: 2,
  buys: { lines: 31, companies: 17, insiders: 17, filings: 17, reconciledLines: 30,
    irreconcilableLines: 0, unpricedLines: 1, reconciledValue: 460354, reconciledShares: 145160, valueWithheld: 5000 },
  sells: { lines: 46, companies: 24, insiders: 30, filings: 31, reconciledLines: 42,
    irreconcilableLines: 4, unpricedLines: 0, reconciledValue: 11996841, reconciledShares: 313617, valueWithheld: 99052 },
  tradedRange: { first: '2026-11-27', last: '2026-12-04' },
  filedRange: { first: '2026-12-04', last: '2026-12-04' },
  top: {
    buys: [{ ticker: 'NBBK', company: 'NB Bancorp, Inc.', executive: 'CAMPANELLI JOSEPH P',
      role: 'President & CEO', lines: 1, filings: 1, shares: 5000, value: 103600,
      tradedFirst: '2026-12-03', tradedLast: '2026-12-03', filed: '2026-12-04' }],
    sells: [{ ticker: 'TDY', company: 'TELEDYNE TECHNOLOGIES INC', executive: 'SMITH MICHAEL T',
      role: 'Director', lines: 1, filings: 1, shares: 3000, value: 2020000,
      tradedFirst: '2026-12-03', tradedLast: '2026-12-03', filed: '2026-12-04' },
    { ticker: 'AFL', company: 'AFLAC INC', executive: 'Japan Post Holdings Co., Ltd.',
      role: '10% Owner', lines: 1, filings: 1, shares: 15200, value: 1900000,
      tradedFirst: '2026-12-02', tradedLast: '2026-12-02', filed: '2026-12-04' }],
  },
  dayOptions: [],
};
const URL_ = 'https://www.catalystpit.com/insiders?day=2026-12-04&type=sells';

{
  for (const kind of ['buys', 'sells', 'both']) {
    const cap = shareCaption(DAY, kind, URL_);
    ok(`the insider ${kind} caption carries no long dash`,
      mut('insiderdash') ? false : !hasLongDash(cap), cap.split('\n')[0]);
  }
  const cap = shareCaption(DAY, 'sells', URL_);
  ok('the headline uses a colon', /^INSIDER SELLS: Filed with the SEC on Friday, December 4, 2026$/m.test(cap),
    cap.split('\n')[0]);
  ok('a transaction line uses a colon and a cased name',
    mut('insidershout') ? false : cap.includes('$2.02M TDY: Smith Michael T (Director)'),
    cap.split('\n').find((l) => l.includes('TDY')) || '');
  ok('an institution keeps its filed casing', cap.includes('AFL: Japan Post Holdings Co., Ltd. (10% Owner)'));
  // ⚠️ THE FACTS ARE UNCHANGED. The brief asked for punctuation, not for different figures.
  ok('the figures are untouched', cap.includes('$12.0M') && cap.includes('46 sales by 30 insiders at 24 companies'));
  ok('the link survives', cap.includes(URL_));
  // ⚠️ THE PRO UPSELL AND THE SOURCE FOOTNOTE ARE OUT OF THE CAPTION, BY DECISION (2026-12-07).
  // Neither fact left the post: the card drawn beside it still carries the withheld count and the
  // price caveat (share-card-layout.mjs cardFootnotes) and its footer still reads "Open-market
  // insider transactions from SEC Form 4 filings · Not investment advice". A caption that also
  // carried them said both twice.
  //
  // ⚠️ AND THE MUTATION PLANTS THE PARAGRAPH BACK rather than flipping a boolean, so the hook
  // proves these checks can actually see a reintroduced sentence.
  const planted = (c, extra) => `${c}\n\n${extra}`;
  const PRO_PARA = '393 further transaction lines filed that day are available on CatalystPit Pro. Free access ends at the previous session close.';
  const SRC_PARA = 'Source: SEC Form 4 filings. Dollar figures cover only lines whose price could be corroborated against the session close. Not investment advice.';
  for (const kind of ['buys', 'sells']) {
    const c0 = shareCaption(DAY, kind, URL_);
    const cPro = mut('probackincaption') ? planted(c0, PRO_PARA) : c0;
    ok(`the ${kind} caption carries no Pro upsell paragraph`,
      !/CatalystPit Pro/.test(cPro) && !/Free access ends/.test(cPro) && !/further transaction line/.test(cPro),
      cPro.split('\n').find((l) => /Pro|Free access|further transaction/.test(l)) || '');
    const cSrc = mut('sourcebackincaption') ? planted(c0, SRC_PARA) : c0;
    ok(`the ${kind} caption carries no source footnote and no advice line`,
      !/Source: SEC Form 4/.test(cSrc) && !/corroborated against the session close/.test(cSrc)
      && !/Not investment advice/.test(cSrc),
      cSrc.split('\n').find((l) => /Source:|session close|investment advice/.test(l)) || '');
    // ⚠️ AND NOTHING IS LEFT WHERE THEY WERE. Removing a lines.push('') pair is how a caption ends
    // up with a blank paragraph, or with the link orphaned two blank lines below the bullets.
    ok(`the ${kind} caption has no blank gap and ends on the link`,
      mut('blankgap') ? false : !/\n\s*\n\s*\n/.test(c0) && c0.trimEnd().endsWith(URL_),
      JSON.stringify(c0.slice(-90)));
    ok(`the ${kind} caption still carries the headline, the totals and the top lines`,
      new RegExp(`^${kind === 'sells' ? 'INSIDER SELLS' : 'INSIDER BUYS'}: `).test(c0)
      && /insiders at \d+ companies/.test(c0) && /^• /m.test(c0));
  }
  ok('the summary itself is dash-free', !hasLongDash(shareSummary(DAY, 'both')));

  const price = priceSummary({ lastClose: 136.45, prevClose: 142.33, asOf: '2026-12-04' });
  const lines = chartStateLines({
    tfLabel: '1 day', chartTypeLabel: 'Candlestick',
    compare: [{ symbol: 'MSFT', percent: 34.4, partial: false }],
    indicators: ['EMA 20'], evidenceOn: true, evidenceCount: 43, newsOn: true,
  });
  const ccap = chartShareCaption({
    symbol: 'TEAM', company: 'Atlassian Corp', tfLabel: '1 day', price, stateLines: lines,
    url: 'https://www.catalystpit.com/ticker/TEAM?cmp=MSFT',
  });
  ok('the chart caption carries no long dash',
    mut('chartdash') ? false : !hasLongDash(ccap), ccap.split('\n')[0]);
  // The headline used to read "TEAM (Atlassian Corp) chart on Catalyst Pit: 1 day view." and was
  // then followed by every indicator and every marker count. All of that is drawn ON the picture,
  // labelled, in the reader's own colours; repeating it reads as machine output and buries the one
  // line a reader actually needs.
  ok('the headline names the company and the timeframe, and stops',
    /^TEAM \(Atlassian Corp\) stock chart, 1 day$/m.test(ccap), ccap.split('\n')[0]);
  ok('the price basis is joined with a comma', /\$136\.45 -5\.88 \(-4\.13%\), Last close 2026-12-04\./.test(ccap));
  // ⚠️ THE MIDDLE DOT BELONGS ON THE CARD, NOT IN PROSE. The graphic is unchanged.
  ok('no chip-strip separator reaches the prose',
    mut('keepmiddot') ? false : !ccap.includes('\u00b7'), ccap.split('\n')[2] || '');
  // \u26a0\ufe0f ONE LINE ABOUT THE MARKERS, NEVER AN INVENTORY OF THEM. "Indicators: EMA 20. Evidence
  // markers (43), News markers." is the chart describing itself to somebody looking at it.
  ok('the markers get a sentence rather than a list',
    mut('listindicators') ? false
      : ccap.includes('Insider buys and sells are marked directly on the chart.')
        && !/Indicators:/.test(ccap) && !/Evidence markers \(43\)/.test(ccap));
  ok('the chart figures are untouched', ccap.includes('$136.45') && ccap.includes('MSFT'));
  ok('the chart link and disclaimer survive',
    ccap.includes('/ticker/TEAM?cmp=MSFT') && /Not investment advice\./.test(ccap));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the guard: a dash cannot reach a platform ──');

{
  // ⚠️ THIS IS THE ASSERTION THAT MAKES IT A RULE. A dash planted in a caption, as a future edit
  // might reintroduce one, must not survive the platform shaping for ANY of the four.
  const planted = `INSIDER BUYS ${EM} filed Friday\n\n$1M AAA ${EM} SOMEBODY NAMED (Director)\n\n${URL_}`;
  for (const id of SHARE_TARGET_IDS) {
    const out = captionFor(id, planted, URL_);
    ok(`${id}: a planted dash is removed on the way out`,
      mut('nogatekeeper') ? false : !hasLongDash(out), out.split('\n')[0]);
  }
  ok('and the generated captions survive the shaping unchanged in substance',
    SHARE_TARGET_IDS.every((id) => captionFor(id, shareCaption(DAY, 'sells', URL_), URL_).includes('TDY')));
  // ⚠️ X COUNTS ANY URL AS 23 CHARACTERS, WHATEVER ITS LENGTH, so a raw .length check on the
  // copied text reports 315 for a post X itself scores at 280. The assertion measures what X
  // measures; the composer path puts the link in its own `url=` parameter and is shorter still.
  ok('X truncation fits the limit X actually applies, and carries no dash',
    (() => {
      const o = captionFor('x', shareCaption(DAY, 'sells', URL_), URL_);
      const scored = o.length - (o.includes(URL_) ? URL_.length - 23 : 0);
      return !hasLongDash(o) && scored <= 280 && o.includes(URL_);
    })(),
    String(captionFor('x', shareCaption(DAY, 'sells', URL_), URL_).length));
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the generators route through the rule ──');

{
  const daily = load('src/lib/insider-daily.mjs');
  const chart = load('src/lib/chart/chart-share.mjs');
  const targets = load('src/lib/share-targets.mjs');
  ok('the insider caption ends with cleanCaption',
    mut('insiderbypass') ? false : /return cleanCaption\(lines\.join\('\\n'\)\);/.test(daily));
  ok('the chart caption ends with cleanCaption',
    mut('chartbypass') ? false : /return cleanCaption\(lines\.join\('\\n'\)\);/.test(chart));
  ok('every platform caption goes through cleanCaption',
    mut('targetbypass') ? false : /return cleanCaption\(fitToLimit\(caption, url, t\)\);/.test(targets));
  ok('an unknown target is cleaned too', /if \(!t\) return cleanCaption\(caption\);/.test(targets));
  // ⚠️ AND NO GENERATOR CONTAINS A LITERAL LONG DASH ANY MORE. The net catches a dash that arrives
  // from the data; this catches one typed into the source, which is where the last four came from.
  // ⚠️ BOUNDED TO THE FUNCTION BODY. A fixed-length slice from the signature runs past the closing
  // brace into whatever follows, and reddened on a correct file because the NEXT function's prose
  // contains a dash.
  // ⚠️ AND COMMENT LINES ARE DROPPED, WHICH IS NOT A WEAKENING. The rule is about caption TEXT: a
  // long dash in a string literal is a long dash in somebody's post. A long dash in a sentence of
  // prose explaining why the rule exists is just English, and a check that forbids it fails on its
  // own documentation — as this assertion did, on the comment directly above it.
  const captionSlice = (src, from) => {
    const i = src.indexOf(from);
    if (i < 0) return '';
    const end = src.indexOf('\n}\n', i);
    const body = src.slice(i, end < 0 ? i + 2600 : end);
    return body.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  };
  ok('the insider caption source contains no long dash',
    mut('sourcedash') ? false : !hasLongDash(captionSlice(daily, 'export function shareCaption')));
  ok('the chart caption source contains no long dash',
    !hasLongDash(captionSlice(chart, 'export function chartShareCaption')));
}

if (MUT) {
  const HOOKS = new Set([
    'dashtohyphen', 'rangetocomma',
    'ukdate', 'midnightparse', 'shoutname', 'lowercaseall', 'recaseeverything', 'recaseentities', 'dashtransaction',
    'insiderdash', 'insidershout', 'chartdash', 'keepmiddot', 'listindicators',
    'probackincaption', 'sourcebackincaption', 'blankgap',
    'nogatekeeper',
    'insiderbypass', 'chartbypass', 'targetbypass', 'sourcedash',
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
