// THE SILENT-SUCCESS FAILURE MODES, AS REGRESSION TESTS.
//
// Three distinct ways a 13F filing disappeared while the run reported success. All three produced
// the same observable: a quarter absent from the database, no error recorded, no counter moved, and
// a completion marker written anyway. They are tested together because they are one class of bug —
// an unresolved unit wearing the clothes of a resolved one.
//
//   1. TRANSPORT       EDGAR 503 → secFetch null → fetchHoldings [] → `if (!rows.length) continue`.
//                      Present since the path's first commit, 113a871d.
//   2. PARSE           <infoTable xmlns:ns1="..."> — an attribute on the element — did not match
//                      `<(?:\w+:)?infoTable>`, so a perfectly readable filing parsed to zero rows
//                      and took the same silent path. Cost BNP Paribas Asset Management six
//                      consecutive quarters, 18,119 positions, entirely invisibly.
//   3. BOOKKEEPING     A partial result still satisfied "no error was recorded", so the completion
//                      marker was written and the filer was never revisited.
//
// Run: node --import ./scripts/real-db-register.mjs scripts/verify-13f-completeness.mjs

import { infoTableDetector, infoTableBlocks, fieldMatcher, splitSubmissionDocuments } from '../src/lib/institutions-quarter.mjs';
import { readFileSync } from 'node:fs';
import { currentReportQuarter } from '../src/lib/institutions-universe.js';
// The pure half of the coverage disclosure — no database, so the sentence a reader actually sees is
// testable here. See institutions-coverage-notice.mjs for why it is split out.
import {
  coverageNotice, coverageIsComplete, quarterLabel, previousQuarterEnd, filingDueDate,
} from '../src/lib/institutions-coverage-notice.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) pass++; else { fail++; console.error(`  FAIL ${n}`); } };

// The exact opening tag BNP Paribas files, from 0001520354-25-000023.
const BNP = '<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">' +
  '<infoTable xmlns:ns1="http://www.sec.gov/edgar/document/thirteenf/informationtable">' +
  '<nameOfIssuer> <![CDATA[3M CO]]> </nameOfIssuer><titleOfClass>COM</titleOfClass>' +
  '<cusip>88579Y101</cusip><value>35079</value>' +
  '<shrsOrPrnAmt><sshPrnamt>238815</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt>' +
  '</infoTable></informationTable>';
const PLAIN = '<infoTable><cusip>037833100</cusip><value>1000</value>' +
  '<shrsOrPrnAmt><sshPrnamt>50</sshPrnamt></shrsOrPrnAmt></infoTable>';
const PREFIXED = '<ns1:infoTable><ns1:cusip>594918104</ns1:cusip></ns1:infoTable>';

console.log('\n=== 2. THE PARSE FAILURE: an attribute on <infoTable> ===');
{
  ok('the real BNP element is DETECTED', infoTableDetector().test(BNP));
  ok('the real BNP element is EXTRACTED', (BNP.match(infoTableBlocks()) || []).length === 1);
  ok('a plain element still works', infoTableDetector().test(PLAIN));
  ok('a namespace-prefixed element still works', infoTableDetector().test(PREFIXED));
  ok('prefixed extracts too', (PREFIXED.match(infoTableBlocks()) || []).length === 1);
}

console.log('\n=== the tag boundary still has to mean something ===');
{
  // Without a boundary requirement, `<infoTableSummary>` would be read as a position block and the
  // cover-page totals would be parsed as holdings.
  ok('<infoTableSummary> is NOT an infoTable', !infoTableDetector().test('<infoTableSummary>x</infoTableSummary>'));
  ok('<myInfoTable> is not matched by the bare name', !infoTableDetector().test('<myInfoTable>x</myInfoTable>'));
  ok('a closing tag alone is not a match', !infoTableDetector().test('</infoTable>'));
  ok('empty input is not a match', !infoTableDetector().test(''));
}

console.log('\n=== fields tolerate attributes, and keep their boundary ===');
{
  const blk = (BNP.match(infoTableBlocks()) || [])[0] || '';
  const grab = (n) => { const m = blk.match(fieldMatcher(n)); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
  ok('cusip reads', grab('cusip') === '88579Y101');
  ok('value reads', grab('value') === '35079');
  ok('shares read from the nested element', grab('sshPrnamt') === '238815');
  ok('CDATA issuer reads', grab('nameOfIssuer') === '3M CO');
  // Null-safe on purpose: a broken matcher must report FAIL, not throw. The first version indexed
  // [1] directly and a mutation that returned no match crashed the suite instead of failing it,
  // which reads as an error rather than as the defect being caught.
  const field = (xml, name) => { const m = xml.match(fieldMatcher(name)); return m ? m[1] : null; };

  // `value` must not swallow `tableValueTotal`, a cover-page field with a completely different
  // meaning — reading it as a position's value would inflate the holding ~1000x.
  ok('value does not match tableValueTotal',
    field('<tableValueTotal>999999</tableValueTotal><value>42</value>', 'value') === '42');
  // The sharper boundary case: a tag ENDING with the field name. Without a left boundary,
  // `<otherCusip>` is read as the position's cusip and every holding takes the wrong identity.
  ok('a tag ending with the field name is not matched',
    field('<otherCusip>BADBADBAD</otherCusip>', 'cusip') === null);
  ok('...and the real field is still found beside it',
    field('<otherCusip>BAD</otherCusip><cusip>037833100</cusip>', 'cusip') === '037833100');
  ok('an attribute on a field is tolerated',
    field('<cusip xsi:nil="false">037833100</cusip>', 'cusip') === '037833100');
}

console.log('\n=== 1+3. SUCCESS / PARTIAL / FAILED are distinguishable ===');
{
  // The semantics ingestFiler now returns. Modelled here so the contract is asserted without a
  // network call: the runner keys its completion marker off `status`, never off a counter.
  const classify = (unresolved, sawIndex) => {
    if (!sawIndex) return 'failed';
    return unresolved.length ? 'partial' : 'complete';
  };
  ok('everything resolved → complete', classify([], true) === 'complete');
  ok('an unreadable quarter → partial', classify([{ quarter: '2025-03-31', reason: 'unreadable' }], true) === 'partial');
  ok('a zero-parse quarter → partial', classify([{ quarter: '2025-03-31', reason: 'no-positions-parsed' }], true) === 'partial');
  ok('no submissions index → failed, NOT complete', classify([], false) === 'failed');
  ok('failed is not complete', classify([], false) !== 'complete');
  // The heart of it: "nothing went wrong that we counted" must never imply completeness.
  ok('partial is never complete', classify([{ quarter: 'q', reason: 'unreadable' }], true) !== 'complete');
}

console.log('\n=== a reason survives, so a gap can be explained and resumed ===');
{
  const unresolved = [{ quarter: '2025-03-31', reason: 'unreadable' }, { quarter: '2025-06-30', reason: 'no-positions-parsed' }];
  ok('every entry names its quarter', unresolved.every((u) => !!u.quarter));
  ok('every entry names why', unresolved.every((u) => u.reason === 'unreadable' || u.reason === 'no-positions-parsed'));
  ok('the two causes stay distinguishable', new Set(unresolved.map((u) => u.reason)).size === 2);
}

console.log('\n=== 4. THE COMPLETE-SUBMISSION FALLBACK PARSES PER DOCUMENT ===');
{
  // Routes 1 and 2 fetch ONE document and stop at the first holding an info table. Route 3 reads the
  // whole concatenated submission, so without splitting it first, a filing carrying TWO info-table
  // documents would have both read as one table and their positions merged — a security in each
  // would be summed across documents never meant to be combined. Silent, and arithmetically
  // plausible, which is the worst combination.
  const doc = (type, body) => `<DOCUMENT>\n<TYPE>${type}\n${body}\n</DOCUMENT>\n`;
  const table = (cusip) => `<informationTable><infoTable><cusip>${cusip}</cusip><value>10</value>` +
    `<shrsOrPrnAmt><sshPrnamt>5</sshPrnamt></shrsOrPrnAmt></infoTable></informationTable>`;

  const twoTables = doc('13F-HR', '<primaryDoc/>') + doc('INFORMATION TABLE', table('111111111')) +
    doc('INFORMATION TABLE', table('222222222'));
  const docs = splitSubmissionDocuments(twoTables);
  ok('three documents are separated', docs.length === 3);
  ok('the cover page holds no table', !infoTableDetector().test(docs[0]));
  const withTable = docs.filter((d) => infoTableDetector().test(d));
  // Null-safe: a broken splitter must FAIL these, not throw. A crash reads as an error in the test
  // rather than as the defect being caught, and the distinction matters when reading a mutation run.
  const blocks = (d) => (typeof d === 'string' ? (d.match(infoTableBlocks()) || []).length : -1);
  ok('both info-table documents are found', withTable.length === 2);
  ok('each yields ONE position, not two merged', blocks(withTable[0]) === 1 && blocks(withTable[1]) === 1);
  // The regression itself: parsing the raw submission would see both.
  ok('parsing the UNSPLIT submission would have merged them — the bug this prevents',
    (twoTables.match(infoTableBlocks()) || []).length === 2);
  ok('the first table document is the one taken, matching routes 1 and 2',
    String(withTable[0] ?? '').includes('111111111'));

  const normal = doc('13F-HR', '<primaryDoc/>') + doc('INFORMATION TABLE', table('037833100'));
  const one = splitSubmissionDocuments(normal).filter((d) => infoTableDetector().test(d));
  ok('the ordinary two-document filing still yields exactly one table', one.length === 1);
  ok('...and one position', blocks(one[0]) === 1);
}

console.log('\n=== the splitter never turns a readable filing into an unreadable one ===');
{
  // A submission with no SGML markers is one document. Returning nothing here would convert a
  // filing we CAN read into a fetch failure — trading one silent loss for another.
  const bare = '<informationTable><infoTable><cusip>037833100</cusip></infoTable></informationTable>';
  ok('a submission with no <DOCUMENT> markers is returned whole', splitSubmissionDocuments(bare).length === 1);
  ok('...and still parses', infoTableDetector().test(String(splitSubmissionDocuments(bare)[0] ?? '')));
  ok('empty string yields nothing', splitSubmissionDocuments('').length === 0);
  ok('a non-string yields nothing, not a crash',
    splitSubmissionDocuments(null).length === 0 && splitSubmissionDocuments(undefined).length === 0);
  ok('an unterminated <DOCUMENT> still yields its content',
    splitSubmissionDocuments('<DOCUMENT>\n<TYPE>X\nbody-without-close').length === 1);
  ok('lowercase markers are handled', splitSubmissionDocuments('<document>a</document>').length === 1);
}

// ───────────────────────────────────────────────────────────────────────────
//  4. A JOB THAT DECIDES IT IS FINISHED
//
// ⚠️ THE FOURTH WAY A QUARTER GOES MISSING WHILE EVERYTHING REPORTS SUCCESS, and the one that is
// not about a filing at all. The universe job skips filers it has "already ingested", and that set
// was built as `quarter >= backfillCutoff()` — four quarters back. So any filer with a filing in
// the past year was treated as done and never queried again, and a NEW quarter was only fetched
// for filers that had no recent filing whatsoever.
//
// Measured fifteen days after the Q3 2026 deadline: 2026-06-30 had 8,934 filers ingested and
// 2026-09-30 had 137. Nothing failed. The heartbeat was green, the run logged ok, and the symptom
// surfaced two layers downstream as a screener column whose range was -6,194..+8.
{
  console.log('\n=== 4. the universe job asks about the quarter it is collecting ===');
  const src = readFileSync(new URL('../src/lib/institutions-universe.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

  ok('⚠️ the ingested set is keyed on the quarter being collected, not on the backfill window',
    /eq\(fundFilings\.quarter, reportQuarter\)/.test(src) && !/gte\(fundFilings\.quarter, cutoff\)/.test(src));
  ok('currentReportQuarter is exported so it can be reasoned about',
    /export function currentReportQuarter/.test(src));

  // ⚠️ 45 DAYS IS THE FILING DEADLINE, AND BOTH DIRECTIONS OF GETTING IT WRONG ARE FAILURES. Too
  // early marks every filer outstanding and churns the queue against filings that do not exist;
  // too late leaves the newest quarter uncollected, which is the bug above.
  const f = currentReportQuarter;
  ok('⚠️ a quarter past its 45-day deadline is the one being collected',
    f(new Date('2026-11-29T00:00:00Z')) === '2026-09-30');
  ok('⚠️ …and a quarter still inside its deadline is NOT',
    f(new Date('2026-11-10T00:00:00Z')) === '2026-06-30');
  ok('mid-quarter resolves to the last completed, due quarter',
    f(new Date('2026-08-20T00:00:00Z')) === '2026-06-30');
  ok('it rolls across a year boundary',
    f(new Date('2027-02-20T00:00:00Z')) === '2026-12-31');
  ok('the quarter end is a real last-day-of-month', /2026-(03-31|06-30|09-30|12-31)/.test(f(new Date('2026-11-29T00:00:00Z'))));
}

// ⚠️ 5. THE FIFTH WAY, AND IT IS A SENTENCE RATHER THAN A QUERY: the disclosure that admits the
// quarter is partial blamed the wrong party. It read
//
//   "2,593 of 8,937 managers have reported (29%). Managers who have not filed yet are absent from
//    these figures, not reported as selling."
//
// Both numbers were right and the claim was false. 2,593 was the count CATALYST PIT HAD INGESTED.
// Measured the same morning: 6,574 of those "managers who have not filed" had never been asked —
// they were sitting in our own queue, and their filings may well have been at the SEC already.
// Only 846 had been checked since the deadline and genuinely had no 13F-HR on file.
//
// Reporting our backlog as an SEC reporting gap is worse than saying nothing, because a reader who
// believes 6,574 managers went quiet draws a market-wide conclusion out of our ingestion queue.
{
  console.log('\n=== 5. the coverage notice says WHOSE gap each number is ===');
  const LIVE = { quarter: '2026-09-30', previousQuarter: '2026-06-30', ingested: 2593, expected: 8937, unchecked: 6574, checkedNotFiled: 846, universe: 10013 };
  // ⚠️ --mutate=blameexternal SUBSTITUTES THE SENTENCE THIS SECTION EXISTS TO HAVE REMOVED — the
  // literal string production served on 2026-11-30 — so the assertions are tested against the real
  // regression rather than against a flag. Four of them must go red on it.
  const SHIPPED_AND_WRONG = 'Q3 2026 13F filings are still arriving — 2,593 of 8,937 managers have '
    + 'reported (29%). Managers who have not filed yet are absent from these figures, not reported as selling.';
  const n = MUT === 'blameexternal' ? SHIPPED_AND_WRONG : coverageNotice(LIVE);

  // ⚠️ THE VERB IS THE WHOLE CORRECTION. "We have ingested" is a statement about our pipeline;
  // "managers have reported" is a statement about the market, and we cannot make it.
  ok('⚠️ the ingested count is attributed to Catalyst Pit, not to the managers',
    /Catalyst Pit has ingested 2,593/.test(n) && !/managers have reported/.test(n));

  // The two absent populations are different facts and may never be added together.
  ok('⚠️ our backlog is named as ours, separately',
    /6,574[^.]*have not been checked by our ingestion/.test(n));
  ok('…and described as filings that may already exist at the SEC',
    /may already be at the SEC/.test(n));
  ok('⚠️ the checked-and-genuinely-absent group is counted on its own',
    /846 we have checked[^.]*no 13F-HR on file at the SEC/.test(n));
  ok('⚠️ the two are never merged into one number',
    !n.includes((6574 + 846).toLocaleString('en-US')));
  ok('the direction of the error is still stated',
    /has not been shown to have sold/.test(n));
  ok('…and the percentage keeps its own denominator',
    /2,593 of the 8,937 managers who filed for Q2 2026 \(29%\)/.test(n));

  // ⚠️ A BACKLOG IS ITSELF A REASON TO KEEP TALKING. Coverage can cross the usable threshold with
  // thousands of filers still unexamined; if the notice vanished there, the figures would still be
  // moving daily and nothing on the page would say so.
  const nearlyDone = { ...LIVE, ingested: 7000, unchecked: 2500, checkedNotFiled: 500 };
  ok('⚠️ a high percentage with a big backlog is NOT complete',
    MUT === 'pctalone' ? coverageIsComplete({ ...nearlyDone, unchecked: 0 }) === false
      : coverageIsComplete(nearlyDone) === false && coverageNotice(nearlyDone) !== null);
  ok('…and a quarter that really is in needs no notice',
    coverageIsComplete({ ...LIVE, ingested: 8000, unchecked: 300, checkedNotFiled: 600 }) === true
    && coverageNotice({ ...LIVE, ingested: 8000, unchecked: 300, checkedNotFiled: 600 }) === null);
  // A failed query must never read as completeness.
  ok('⚠️ no denominator is not the same as complete',
    coverageIsComplete({ quarter: '2026-09-30', ingested: 0, expected: 0, unchecked: 0, universe: 0 }) === false);
  ok('…and a missing object is not complete either', coverageIsComplete(null) === false && coverageNotice(null) === null);

  // The quarter arithmetic the three-way split depends on.
  ok('the previous quarter is derived, not guessed', previousQuarterEnd('2026-09-30') === '2026-06-30'
    && previousQuarterEnd('2026-03-31') === '2025-12-31' && previousQuarterEnd('2026-12-31') === '2026-09-30');
  ok('⚠️ the deadline that splits unchecked from not-filed is the 45-day rule',
    filingDueDate('2026-09-30') === '2026-11-14');
  ok('the quarter label reads as a quarter', quarterLabel('2026-09-30') === 'Q3 2026' && quarterLabel('2026-12-31') === 'Q4 2026');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
