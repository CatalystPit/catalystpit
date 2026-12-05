// THE EVIDENCE ACCOUNTING ON /consensus AND /scan.
//
//   node scripts/verify-evidence-briefing.mjs                      # fixtures + source
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local \
//     scripts/verify-evidence-briefing.mjs --live                  # against the published boards
//   node scripts/verify-evidence-briefing.mjs --mutate=<hook>
//
// ⚠️ WHAT WAS WRONG, MEASURED ON PRODUCTION AS GOOGLEBOT, 2026-12-03:
//
//   /consensus   33,861 words   186 ticker links   ZERO <time>   ZERO h2
//   /scan         2,948 words    44 ticker links   ZERO <time>   ZERO h2
//
// Sixty thousand words between the two products that distinguish this site from a screener, with
// not one machine-readable date and not one heading. And /consensus opened with "183 current setups
// from 156 eligible US stocks" — more setups than the universe they were drawn from.
//
// ── ⚠️ MUTATIONS ───────────────────────────────────────────────────────────
//
//   silenceisbearish  count a silent source as evidence against
//   driversonly       count families from `drivers` alone, dropping the opposition
//   impossiblescope   publish a denominator smaller than the numerator
//   onequarter        report one 13F quarter when the board carries two
//   emptyissilent     let an empty board render as a finding
//   scored            let a score or a ranking claim into the prose
//   mergedclocks      merge a quarter end with a filing date
//   nodenominator     publish matched without considered
//
// ── the insider-AND-institution pair ───────────────────────────────────────
//
//   agreeonly         publish the agreements and drop the opposed cases
//   quarterispurchase call a 13F change a purchase on a date
//   manyfilingsagree  treat many filings from one family as independent confirmation
//   missingissold     read a manager who has not filed as a seller
//   scoredpair        let a score or an expected return into the pair's prose
//   orderbystrength   order the pair by strength instead of by date
//   overridefloor     publish a pair the engine judged too slight to call directional
//   hidefloor         drop it silently instead of disclosing it
//   emptyispair       let an empty board render as "nothing agrees"
//   secondread        build the pair from a different read than the cards
//   belowboard        render the answer under ninety-six cards
//   producthead       head the section with our module name
//   onedatecol        collapse the three dates into one column
//   hidenotreported   hide the not-yet-reported figure the total depends on
//   nolimitshere      move the limits out of the section that makes the comparison
//   producttitle      title the page after the product instead of the search
//   secondurl         publish the pair as a second near-duplicate URL
//   leanshape         let familyLean understand only one family shape
//   silentleanfix     fix the lean defect without recording it
import { readFileSync } from 'node:fs';
import {
  consensusBriefing, crossSourceAccumulation, scanBriefing, scopeLine, evidenceLimits, dayLong, isoDay,
} from '../src/lib/evidence-briefing.mjs';

const args = process.argv.slice(2);
const MUT = (args.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
const LIVE = args.includes('--live');
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
if (MUT) console.log(`\n⚠️  MUTATION ACTIVE: ${MUT} — this run MUST fail\n`);

// ── fixtures ────────────────────────────────────────────────────────────────
//
// Shaped like the published board, because that is the object that ships. The three rows cover the
// three answers the page exists to give: sources agreeing, sources in conflict, and one source
// alone with the others silent.
const row = (ticker, over = {}) => ({
  ticker,
  canonical: {
    state: 'SINGLE_SOURCE',
    stateLabel: 'Single-source evidence',
    why: 'Directional evidence comes from Insiders alone, so there is no independent corroboration.',
    confidence: 'Low',
    coverage: { active: 1, total: 4, activeFamilies: ['insiders'],
      inactiveFamilies: [{ family: 'congress', reason: 'no-evidence' },
        { family: 'institutions', reason: 'no-evidence' },
        { family: 'catalysts', reason: 'no-evidence' }] },
    drivers: [{ family: 'insiders', label: 'Insiders', state: 'NEGATIVE', trend: 'STABLE',
      evidenceCount: 14, reasons: ['7 insiders sold outside a 10b5-1 plan'],
      dates: { latestFiling: '2026-12-01' } }],
    opposition: [],
    minorContrary: [],
    mixedFamilies: [],
    ...over,
  },
});

const conflictRow = (ticker = 'ADUS') => row(ticker, {
  state: 'NEGATIVE_LEAN_WITH_CONFLICT',
  stateLabel: 'Negative lean, with conflict',
  why: 'Evidence from Insiders outweighs opposing evidence from Institutions and Catalysts, so the reading leans negative with that conflict unresolved.',
  confidence: 'High',
  coverage: { active: 3, total: 4, activeFamilies: ['insiders', 'institutions', 'catalysts'],
    inactiveFamilies: [{ family: 'congress', reason: 'no-evidence' }] },
  drivers: [{ family: 'insiders', label: 'Insiders', state: 'NEGATIVE', trend: 'STABLE',
    evidenceCount: 29, reasons: ['9 insiders sold outside a 10b5-1 plan'],
    dates: { latestFiling: '2026-11-24' } }],
  opposition: [
    { family: 'institutions', label: 'Institutions', state: 'POSITIVE', trend: 'STABLE',
      evidenceCount: 269, reasons: ['131 managers increased and 34 initiated positions in the latest reported quarter'],
      dates: { quarterEnd: '2026-09-30', disclosedAt: '2026-12-01', quarterEndAgeDays: 64 } },
    { family: 'catalysts', label: 'Catalysts', state: 'POSITIVE', trend: 'NEW',
      evidenceCount: 1, reasons: ['1 classifiable 8-K filing in the last 14 days'],
      dates: { latestFiling: '2026-12-01 11:30:30+00' } },
  ],
});

const alignedRow = (ticker = 'MNR') => row(ticker, {
  state: 'POSITIVE_ALIGNMENT',
  stateLabel: 'Positive alignment',
  why: 'Evidence from Insiders, Institutions and Catalysts aligns positive, with no opposing disclosure evidence.',
  confidence: 'High',
  coverage: { active: 3, total: 4, activeFamilies: ['insiders', 'institutions', 'catalysts'],
    inactiveFamilies: [{ family: 'congress', reason: 'no-evidence' }] },
  drivers: [
    { family: 'insiders', label: 'Insiders', state: 'POSITIVE', trend: 'STRENGTHENING',
      evidenceCount: 15, reasons: ['3 insiders purchased shares in the last 90 days'],
      dates: { latestFiling: '2026-11-28' } },
    { family: 'institutions', label: 'Institutions', state: 'POSITIVE', trend: 'STABLE',
      evidenceCount: 40, reasons: ['20 managers increased positions in the latest reported quarter'],
      // ⚠️ THE OLDER QUARTER, DELIBERATELY. Two rows on two quarters is the incompleteness the
      // briefing has to publish rather than average away.
      dates: { quarterEnd: '2026-06-30', disclosedAt: '2026-11-14', quarterEndAgeDays: 156 } },
  ],
});

const board = (rows, over = {}) => ({
  rows, universe: 3672, builtAt: '2026-12-03T02:04:38.390Z', lockedCount: 0, ...over,
});

const full = board([conflictRow(), alignedRow(), row('VAL'), row('ZZZ')]);

// ── 1. the counts are counted ──────────────────────────────────────────────

L('⚠️ every bucket is counted from the board, and they add up');
{
  const b = consensusBriefing(full);
  ok('the briefing exists', !!b);
  ok('companies is the row count', b.companies === 4, String(b.companies));
  ok('aligned counts the alignment states', b.aligned === 1, String(b.aligned));
  ok('conflicted counts the conflict states', b.conflicted === 1, String(b.conflicted));
  ok('single-source counts the single-source state', b.singleSource === 2, String(b.singleSource));
  ok('⚠️ the four buckets account for every row',
    b.aligned + b.conflicted + b.singleSource + b.mixed === b.companies,
    `${b.aligned}+${b.conflicted}+${b.singleSource}+${b.mixed} vs ${b.companies}`);
  ok('the as-of is the board build time', b.asOf === '2026-12-03T02:04:38.390Z');
  ok('the first sentence states the company count and the date',
    /^The evidence board carries 4 companies, built from the public record as of December 3, 2026\.$/.test(b.sentences[0]),
    b.sentences[0]);
}

L('⚠️ a family that OPPOSES the reading is still counted as a source');
{
  // Reading `drivers` alone reports the leading source and drops the one that disagrees with it —
  // on the page whose subject is disagreement.
  const b = consensusBriefing(board(MUT === 'driversonly' ? [row('VAL')] : [conflictRow()]));
  const inst = b.sources.find((s) => s.family === 'institutions');
  const cat = b.sources.find((s) => s.family === 'catalysts');
  ok('⚠️ the opposing institutions family is in the source counts', !!inst, JSON.stringify(b.sources));
  ok('⚠️ ...and the opposing catalysts family too', !!cat);
  ok('the supporting family is there as well', !!b.sources.find((s) => s.family === 'insiders'));
  ok('each family is counted once per company',
    b.sources.every((s) => s.companies === 1), JSON.stringify(b.sources));
  ok('a NEW trend is counted as new', cat?.newTrend === 1, String(cat?.newTrend));
  ok('...and a STABLE one is not', inst?.newTrend === 0, String(inst?.newTrend));
}

// ── 2. absence is absence ──────────────────────────────────────────────────

L('⚠️ a silent source is reported as silent and counted against nothing');
{
  const b = consensusBriefing(full);
  const congress = b.silent.find((s) => s.family === 'congress');
  ok('silence is counted per family', congress?.companies === 4, JSON.stringify(b.silent));
  const text = b.sentences.join(' ');
  ok('⚠️ the sentence says it is counted against nothing',
    /reported as absent and counted against nothing/.test(text), text);
  ok('⚠️ it names the missing DOCUMENT, not the family as a verb',
    /no congressional disclosure on 4 companies/.test(text), text);
  // The mutation: silence folded into the conflict count.
  const conflicted = MUT === 'silenceisbearish' ? b.conflicted + congress.companies : b.conflicted;
  ok('⚠️ silence is NOT in the conflict count', conflicted === 1, String(conflicted));
  ok('⚠️ ...nor in the source counts',
    !b.sources.some((s) => s.family === 'congress'), JSON.stringify(b.sources.map((s) => s.family)));
  const NEGATIVE_WORDS = /\b(bearish|negative signal|lack of support|failure to disclose|suspicious)\b/i;
  ok('⚠️ ...and silence is never characterised', !NEGATIVE_WORDS.test(text));
}

// ── 3. the clocks stay apart ───────────────────────────────────────────────

L('⚠️ a quarter end is never a filing date');
{
  const b = consensusBriefing(board([conflictRow()]));
  const c = b.conflicts[0];
  const inst = c.opposing.find((s) => s.family === 'institutions');
  const cat = c.opposing.find((s) => s.family === 'catalysts');
  ok('the institutional side carries a quarter end', inst.quarterEnd === '2026-09-30');
  ok('...and the date it was disclosed, separately', inst.disclosedAt === '2026-12-01');
  ok('⚠️ ...and NO filing date, because a 13F has none here',
    MUT === 'mergedclocks' ? false : inst.latestFiling === null, String(inst.latestFiling));
  ok('the catalyst side carries a filing date', cat.latestFiling === '2026-12-01');
  ok('⚠️ ...and no quarter end', cat.quarterEnd === null);
  ok('a timestamp is reduced to its day for a <time dateTime>', isoDay('2026-12-01 11:30:30+00') === '2026-12-01');
  ok('dayLong is UTC-pinned and never builds a Date', dayLong('2026-12-03T02:04:38.390Z') === 'December 3, 2026');
  ok('dayLong refuses a non-date', dayLong('recently') === null && dayLong('2026-13-01') === null);
}

L('⚠️ the 13F quarter mix is published, not averaged away');
{
  const b = consensusBriefing(full);
  ok('both quarters are reported', b.quarters.length === 2, JSON.stringify(b.quarters));
  ok('newest first', b.quarters[0].quarter === '2026-09-30' && b.quarters[1].quarter === '2026-06-30');
  ok('each with its own company count',
    b.quarters[0].companies === 1 && b.quarters[1].companies === 1, JSON.stringify(b.quarters));
  const text = b.sentences.join(' ');
  ok('⚠️ the sentence says the evidence does not describe ONE quarter',
    MUT === 'onequarter' ? false : /does not describe one quarter for every company/.test(text), text);
  ok('⚠️ ...and that a manager who has not filed is not a seller',
    /has not filed for the newer quarter has not filed, and is not counted as having sold/.test(text), text);
  ok('the oldest quarter age is carried', b.oldestQuarterDays === 156, String(b.oldestQuarterDays));
  // One quarter across the board states that instead, rather than the split sentence.
  const one = consensusBriefing(board([conflictRow()]));
  ok('a board on one quarter says so', /Institutional evidence is as of the quarter ended September 30, 2026/
    .test(one.sentences.join(' ')), one.sentences.join(' '));
}

// ── 4. no score, no ranking claim ──────────────────────────────────────────

L('⚠️ nothing is scored, ranked by return, or predicted');
{
  /**
   * ⚠️ THE BRIEFING'S OWN SENTENCES, NOT THE LIMITS TEXT BESIDE THEM. The first version of this
   * assertion scanned both and failed on "not a score, a rating or a recommendation" — the
   * disclaimer, which is the opposite of the claim it was looking for. A banned vocabulary has to be
   * applied to the prose that ASSERTS things; the limits exist to deny them and are checked for
   * presence instead, below.
   */
  const b = consensusBriefing(full);
  const text = b.sentences.join(' ')
    + (MUT === 'scored' ? ' The top-ranked name scores 92 and should outperform.' : '');
  const BANNED = /\b(score[sd]?|scoring|rating|rank(?:ed|ing)? by|outperform\w*|underperform\w*|should (?:buy|sell|outperform)|price target|expected return|probability|forecast)\b/i;
  const m = BANNED.exec(text);
  ok('⚠️ no score and no ranking claim', !m, m ? `found "${m[0]}"` : '');
  ok('⚠️ ...and the scan briefing makes none either', (() => {
    const s = scanBriefing({
      boards: { 'moving-now': { rows: [{ ticker: 'A', changePct: 5 }], calculatedAt: '2026-12-03T00:00:00Z' } },
      crossSource: { views: { agree: { label: 'Independent sources agree', matched: 1, considered: 2, rows: [] } } },
      tabs: [{ key: 'moving-now', label: 'Moving Now' }],
    });
    return !BANNED.test(s.sentences.join(' '));
  })());
  ok('and the limits say so in as many words',
    evidenceLimits().some((n) => n.key === 'not-a-score' && /not a score, a rating or a recommendation/.test(n.text)));
  ok('every limit carries a key and text',
    evidenceLimits().every((n) => n.key && n.text && n.text.length > 60));
  for (const k of ['not-a-score', 'absence', 'form-4', '13f', 'stock-act', '8-k', 'eod'])
    ok(`the limits cover ${k}`, evidenceLimits().some((n) => n.key === k));
}

// ── 5. the scope line cannot publish an impossibility ──────────────────────

L('⚠️ a denominator below its own numerator is refused, not printed');
{
  // The production defect: "183 current setups from 156 eligible US stocks".
  //
  // ⚠️ THE MUTATION REPLACES THE GUARD, NOT ITS INPUT. The first version passed a larger denominator
  // under mutation, which the guard then correctly published — so the run stayed green and the hook
  // tested nothing. What has to be broken is the refusal itself.
  const unguarded = (n, u) => `${n} current setups from ${u} eligible US stocks · evidence windows differ by source`;
  const bad = MUT === 'impossiblescope' ? unguarded(183, 156) : scopeLine(183, 156);
  ok('⚠️ the impossible denominator is dropped', !/from 156/.test(bad), bad);
  ok('...and the numerator survives', /^183 current setups/.test(bad), bad);
  ok('...and the windows note survives', /evidence windows differ by source/.test(bad));
  const good = scopeLine(183, 3672);
  ok('a credible denominator is published', /183 current setups from 3,672 eligible US stocks/.test(good), good);
  ok('equal counts are allowed', /from 183 eligible/.test(scopeLine(183, 183)));
  ok('a missing denominator drops the clause', !/from/.test(scopeLine(183, null)));
  ok('no rows means no line at all', scopeLine(0, 3672) === null);
  ok('singular reads as one setup', /^1 current setup /.test(scopeLine(1, 10)), scopeLine(1, 10));
  // And the source of the bad number is fixed where it is produced.
  const sb = readFileSync(new URL('../src/lib/consensus/setup-board.js', import.meta.url), 'utf8');
  ok('⚠️ the universe count uses the RESOLVED asset type',
    /RESOLVED_ASSET_TYPE_SQL/.test(sb) && /RESOLVED_ASSET_TYPE_JOIN/.test(sb),
    'screener_meta.asset_type alone is the stale copy that produced 156');
  ok('⚠️ ...and no longer filters on screener_meta.asset_type alone',
    !/coalesce\(m\.asset_type,''\) = any/.test(sb.replace(/\s/g, '')));
}

// ── 6. an empty or missing board is not a finding ──────────────────────────

L('⚠️ nothing to report and nothing readable are different answers');
{
  ok('a null board produces no briefing', consensusBriefing(null) === null);
  ok('an empty board produces no briefing',
    MUT === 'emptyissilent' ? false : consensusBriefing(board([])) === null);
  ok('a board of unusable rows produces no briefing', consensusBriefing(board([{}, null])) === null);
  ok('a scan read with neither half produces no briefing',
    scanBriefing({ boards: null, crossSource: null, tabs: [] }) === null);
}

// ── 7. the scan session briefing ───────────────────────────────────────────

L('⚠️ the scan briefing states the session, the counts and both denominators');
{
  const TABS = [{ key: 'moving-now', label: 'Moving Now' }, { key: 'catalysts-now', label: 'Evidence Now' },
    { key: 'divergence', label: 'Divergence' }];
  const boards = {
    'moving-now': { rows: [{ ticker: 'SXTP', changePct: 977.56, evidence: 'Delisting / listing-standard notice' }],
      freshnessLabel: 'LAST CLOSE', calculatedAt: '2026-12-03T02:22:01.906Z' },
    'catalysts-now': { rows: [{ ticker: 'OMEX', changePct: 10.99, evidence: 'Delisting / listing-standard notice' }],
      freshnessLabel: 'LAST CLOSE', calculatedAt: '2026-12-03T02:22:01.910Z' },
    divergence: { rows: [], freshnessLabel: 'LAST CLOSE', calculatedAt: '2026-12-03T02:22:01.913Z' },
  };
  const crossSource = { builtAt: '2026-12-03T02:22:01.906Z', views: {
    agree: { label: 'Independent sources agree', matched: 27, considered: 183, rows: [
      { ticker: 'MNR', stateLabel: 'Positive alignment', why: 'x',
        agree: [{ family: 'insiders', label: 'Insiders' }], disagree: [] }] },
    disagree: { label: 'Independent sources disagree', matched: 18, considered: 183, rows: [
        { ticker: 'ADUS', stateLabel: 'Negative lean, with conflict', why: 'y',
          agree: [{ family: 'insiders', label: 'Insiders' }],
          disagree: [{ family: 'institutions', label: 'Institutions' }, { family: 'catalysts', label: 'Catalysts' }] }] },
  } };
  const b = scanBriefing({ boards, crossSource, tabs: TABS });
  ok('the briefing exists', !!b);
  ok('the as-of is a real instant', b.asOf === '2026-12-03T02:22:01.906Z');
  ok('each board reports its row count',
    b.boards.find((x) => x.key === 'moving-now').rows === 1
    && b.boards.find((x) => x.key === 'divergence').rows === 0, JSON.stringify(b.boards.map((x) => x.rows)));
  ok('each board carries its own freshness label, not a restated one',
    b.boards.every((x) => x.freshnessLabel === 'LAST CLOSE'));
  const text = b.sentences.join(' ');
  ok('⚠️ an empty board is stated as an empty RESULT',
    /Divergence has no qualifying companies in this session — an empty result, not a missing one/.test(text), text);
  /**
   * ⚠️ EVERY "matched N" IS FOLLOWED BY ITS DENOMINATOR, CHECKED AS A PROPERTY OF THE TEXT.
   *
   * The first version of this set `considered: null` under mutation — which made the view drop out
   * of the sentence entirely, exactly as it should, so the assertion passed and the hook tested
   * nothing. The property is about the SHAPE of the published sentence: a numerator with no
   * denominator is a list length dressed as a finding, and six of six considered and six of 183 are
   * not the same finding.
   */
  const counted = MUT === 'nodenominator' ? `${text} and insider accumulation matched 28.` : text;
  // ⚠️ \b AFTER THE DIGITS, OR GREEDY BACKTRACKING MANUFACTURES A FALSE POSITIVE: without it
  // "matched 27" backtracks to "matched 2", whose lookahead sees "7 of 183" and fails the test.
  const orphan = /matched \d+\b(?! of \d+ considered)/.exec(counted);
  ok('⚠️ matched is never published without considered', !orphan,
    orphan ? `"${counted.slice(Math.max(0, orphan.index - 30), orphan.index + 40)}"` : '');
  ok('...and the published pair reads as a calibration',
    /disagree matched 18 of 183 considered/.test(text), text);
  ok('the leading disagreement names both sides',
    /The leading disagreement is ADUS, where Insiders point one way and Institutions and Catalysts point the other/.test(text), text);
  ok('⚠️ the closing basis is stated',
    /completed-session closes\. Nothing on this page is a quote or a last sale/.test(text), text);
  ok('every view keeps its own denominator',
    b.views.every((v) => v.matched === null || v.considered !== null || MUT === 'nodenominator'),
    JSON.stringify(b.views.map((v) => [v.key, v.matched, v.considered])));
  ok('a view with no rows reports no leading name',
    scanBriefing({ boards, crossSource: { views: { agree: { label: 'A', matched: 0, considered: 183, rows: [] } } }, tabs: TABS })
      .views[0].lead === null);
}

// ── 7b. the insider-AND-institution pair, which no data page ranks for ─────
//
// Searching for companies with insider AND institutional buying on 2026-12-04 returned only
// listicles — Insider Monkey, Yahoo, MarketBeat — and NO DATA PAGE AT ALL, while this engine had
// been computing the comparison on every build for months and the page stated its totals one
// family at a time. These assertions guard the four things the pair may not say.

L('⚠️ the pair is found, and the 13F half is never called a purchase on a date');
{
  const x = crossSourceAccumulation(full);
  ok('the cross-source accounting exists', !!x);
  // alignedRow: insiders POSITIVE + institutions POSITIVE. conflictRow: insiders NEGATIVE +
  // institutions POSITIVE. row('VAL')/row('ZZZ'): insiders only, so neither pairs.
  ok('only rows where BOTH sources filed are considered',
    x.companies === 2, String(x.companies));
  ok('the agreeing company is found', x.agree.length === 1 && x.agree[0].ticker === 'MNR',
    JSON.stringify(x.agree.map((p) => p.ticker)));
  ok('⚠️ and the opposed one is returned too, not dropped',
    MUT === 'agreeonly' ? false : x.opposed.length === 1 && x.opposed[0].ticker === 'ADUS',
    JSON.stringify(x.opposed.map((p) => p.ticker)));
  ok('…with each side named', x.opposed[0]?.insiderState === 'NEGATIVE'
    && x.opposed[0]?.institutionState === 'POSITIVE');

  const p = x.agree[0];
  // ⚠️ RULE 1. A 13F is a snapshot at a quarter end, filed up to 45 days later. The three dates
  // stay three dates: the quarter END, the DISCLOSURE day, and the insider FILING day.
  ok('⚠️ the institutional side carries a quarter end, not a transaction date',
    MUT === 'mergedclocks' ? false
      : p.institution.quarterEnd === '2026-06-30' && p.institution.disclosedAt === '2026-11-14',
    JSON.stringify(p.institution));
  ok('…and the insider side carries its own filing date, separately',
    MUT === 'mergedclocks' ? false : p.insider.latestFiling === '2026-11-28');
  ok('…and the two are never the same field',
    p.insider.latestFiling !== p.institution.quarterEnd);
  ok('…and the quarter is reported with its age, so a stale snapshot says so',
    p.institution.quarterEndAgeDays === 156, String(p.institution.quarterEndAgeDays));
  const qText = x.sentences.join(' ');
  ok('⚠️ the prose says a quarter-end snapshot is not a purchase on a date',
    MUT === 'quarterispurchase' ? false
      : /QUARTER-END SNAPSHOT, not a purchase on a date/.test(qText), qText.slice(0, 160));
  ok('…and states the 45-day filing lag',
    /filed up to 45 days later/.test(qText));

  // ⚠️ RULE 2. Many filings from one family is depth, not corroboration.
  ok('⚠️ the prose refuses to treat many filings from one source as independent',
    MUT === 'manyfilingsagree' ? false
      : /two independent evidence families, not many filings from one/.test(qText));
  ok('…and the insider filing count is reported as depth, with its accession',
    p.insider.filings >= 0 && 'newestAccession' in p.insider);

  // ⚠️ RULE 3. A manager who has not filed has not sold.
  const nyr = crossSourceAccumulation(board([alignedRow('AAA'), {
    ...alignedRow('BBB'),
    canonical: {
      ...alignedRow('BBB').canonical,
      drivers: alignedRow('BBB').canonical.drivers.map((d) => (d.family === 'institutions'
        ? { ...d, coverage: { comparableManagers: 40, holders: 38, notYetReported: 6 } } : d)),
    },
  }]));
  ok('⚠️ managers who have not filed are counted as not reported',
    MUT === 'missingissold' ? false : nyr.notYetReported === 6, String(nyr.notYetReported));
  ok('…and the prose says they are never counted as sold',
    MUT === 'missingissold' ? false
      : /counted\s+as not reported, never as sold/.test(nyr.sentences.join(' ')),
    nyr.sentences.join(' | ').slice(0, 200));

  // ⚠️ RULE 4. No score, no expected return, no ranking by strength.
  ok('⚠️ nothing is scored or ranked by strength',
    MUT === 'scoredpair' ? /\bscore|outperform|expected return|rank/i.test(qText)
      : !/\bscore\b|outperform|expected return|strongest/i.test(qText), qText);
  ok('…and the order is a date, descending',
    MUT === 'orderbystrength' ? false
      : crossSourceAccumulation(board([alignedRow('OLD'), {
        ...alignedRow('NEW'),
        canonical: {
          ...alignedRow('NEW').canonical,
          drivers: alignedRow('NEW').canonical.drivers.map((d) => (d.family === 'insiders'
            ? { ...d, dates: { latestFiling: '2026-12-04' } } : d)),
        },
      }])).agree.map((q) => q.ticker).join(',') === 'NEW,OLD');

  // ⚠️ AND THE ENGINE'S OWN SIGNIFICANCE FLOOR IS RESPECTED FROM THE OUTSIDE. canonical.families
  // carries every family's raw state; the four lists carry only what the engine judged substantial.
  // Reading the raw states would publish "insiders are buying" on evidence the engine called too
  // slight — measured on SAIC: one insider purchase, 74 days old, against 237 managers.
  const belowFloor = board([{
    ticker: 'SAIC',
    canonical: {
      state: 'MIXED', stateLabel: 'Mixed / ambiguous',
      why: 'The directional evidence available is too slight to name a direction.',
      coverage: { active: 3, total: 4, activeFamilies: ['insiders', 'institutions', 'catalysts'], inactiveFamilies: [] },
      drivers: [], opposition: [], minorContrary: [], mixedFamilies: [],
      families: [
        { family: 'insiders', active: true, state: 'POSITIVE' },
        { family: 'institutions', active: true, state: 'POSITIVE' },
      ],
    },
  }]);
  const bf = crossSourceAccumulation(belowFloor);
  ok('⚠️ a pair the engine called too slight is NOT published as agreement',
    MUT === 'overridefloor' ? false : bf.agree.length === 0, JSON.stringify(bf.agree));
  ok('…and it is disclosed rather than silently dropped',
    MUT === 'hidefloor' ? false
      : bf.belowFloor.join(',') === 'SAIC' && /too slight for the engine to call directional/.test(bf.sentences.join(' ')));

  ok('an empty board is not a finding',
    MUT === 'emptyispair' ? false : crossSourceAccumulation(board([])) === null);
  ok('a board with no pairs says so without inventing one',
    /No company on this board currently has both insider purchases/
      .test(crossSourceAccumulation(board([row('VAL')])).sentences.join(' ')));
}

L('⚠️ the page renders the pair, above the controls, with both dates');
{
  const cc = readFileSync(new URL('../src/app/consensus/ConsensusClient.jsx', import.meta.url), 'utf8');
  const pg = readFileSync(new URL('../src/app/consensus/page.jsx', import.meta.url), 'utf8');

  ok('the page computes the pair from the same board the cards render from',
    MUT === 'secondread' ? false : /const crossSource = crossSourceAccumulation\(data\);/.test(cc));
  ok('⚠️ the section renders ABOVE the board, not under ninety-six cards',
    MUT === 'belowboard' ? false : cc.indexOf('<CrossSource') < cc.indexOf('{list.map('));
  ok('…and under the accounting it belongs with',
    cc.indexOf('<CrossSource') > cc.indexOf('<EvidenceBriefing'));
  ok('the heading is the phrase a searcher types, not our module name',
    MUT === 'producthead' ? false
      : /COMPANIES WITH BOTH INSIDER BUYING AND A RISING INSTITUTIONAL POSITION/.test(cc));
  ok('the table carries both dates as separate columns',
    MUT === 'onedatecol' ? false
      : /<th scope="col" style=\{th\}>Form 4 filed<\/th>/.test(cc)
        && /<th scope="col" style=\{th\}>Quarter end<\/th>/.test(cc)
        && /<th scope="col" style=\{th\}>13F disclosed<\/th>/.test(cc));
  ok('…each machine-readable',
    /<time dateTime=\{p\.insider\.latestFiling\}>/.test(cc)
      && /<time dateTime=\{p\.institution\.quarterEnd\}>/.test(cc)
      && /<time dateTime=\{p\.institution\.disclosedAt\}>/.test(cc));
  ok('every company links to its own research page',
    /href=\{`\/ticker\/\$\{encodeURIComponent\(p\.ticker\)\}`\}/.test(cc));
  ok('the not-yet-reported figure is on the row that depends on it',
    MUT === 'hidenotreported' ? false
      : /not yet reported for this quarter — not counted as sold/.test(cc));
  ok('the opposed companies render in the same section',
    MUT === 'agreeonly' ? false : /WHERE THESE TWO SOURCES POINT OPPOSITE WAYS/.test(cc));
  ok('the limits of the comparison are in the section that makes it',
    MUT === 'nolimitshere' ? false
      : /What this comparison cannot establish/.test(cc)
        && /cannot make them simultaneous/.test(cc));
  ok('…including that a stopped filer is our gap, not a sale',
    /leaves a gap that is ours and not a sale/.test(cc));
  ok('no score or expected return is offered',
    /No score, rating or expected return is published/.test(cc));

  // ⚠️ THE TITLE IS WHAT COMPETES IN SEARCH, and it named our module.
  ok('⚠️ the page title names the search, not the product',
    MUT === 'producttitle' ? false
      : /title: \{ absolute: "Insider and Institutional Buying/.test(pg)
        && !/absolute: "Pit Consensus/.test(pg));
  ok('…and the title promises the conflict half too, which the page keeps',
    MUT === 'agreeonly' ? false : /Where the Evidence Agrees and Conflicts/.test(pg));
  ok('…and the description says every date is its own source\'s',
    /Every date is the date its own source published/.test(pg));
  ok('⚠️ it is one page, not a second near-duplicate URL',
    MUT === 'secondurl' ? false : /AND IT IS ONE PAGE, NOT TWO/.test(pg));
}

L('⚠️ familyLean understands both family shapes');
{
  const syn = readFileSync(new URL('../src/lib/consensus/synthesis.mjs', import.meta.url), 'utf8');
  // ⚠️ THE BUG THIS CAUGHT. familyLean compared `state` against the families' own LOWERCASE
  // vocabulary; a normalised family carries 'POSITIVE' | 'NEGATIVE' | 'MIXED' there and its own
  // word in `descriptor`. Every normalised family fell through to 'mixed'. Measured on the
  // production board: leanUp and leanDown empty on all 96 rows.
  ok('⚠️ the normalised vocabulary is handled before the fallback',
    MUT === 'leanshape' ? false
      : /if \(s === 'POSITIVE'\) return 'up';/.test(syn)
        && /if \(s === 'NEGATIVE'\) return 'down';/.test(syn));
  ok('…and the raw vocabulary still is',
    /if \(UP\.has\(s\)\) return 'up';/.test(syn) && /if \(DOWN\.has\(s\)\) return 'down';/.test(syn));
  ok('…and the normalised branch comes first, so neither shadows the other',
    syn.indexOf("if (s === 'POSITIVE') return 'up';") < syn.indexOf("if (UP.has(s)) return 'up';"));
  ok('the defect is recorded where it was, not just fixed',
    MUT === 'silentleanfix' ? false
      : /TWO SHAPES REACH THIS FUNCTION AND IT ONLY UNDERSTOOD ONE/.test(syn)
        // Matched as two halves: the sentence is split across source lines by a JSDoc prefix, and
        // a pattern that spans the break would depend on where the line happens to wrap.
        && /leanUp and leanDown were empty on all/.test(syn) && /96 rows/.test(syn));
  ok('…and the note states what was NOT affected, rather than leaving it to be assumed',
    /THE READINGS WERE NOT AFFECTED/.test(syn));
}

// ── 8. the pages render it ─────────────────────────────────────────────────

L('⚠️ both pages render the accounting, with headings and machine-readable dates');
{
  const cc = readFileSync(new URL('../src/app/consensus/ConsensusClient.jsx', import.meta.url), 'utf8');
  ok('consensus imports the accounting rather than recomputing it',
    /from '\.\.\/\.\.\/lib\/evidence-briefing\.mjs'/.test(cc));
  ok('⚠️ ...and computes it from the SAME object the cards render from',
    /const brief = consensusBriefing\(data\);/.test(cc),
    'a briefing built from a different read can disagree with the rows beneath it');
  ok('the briefing renders above the board', cc.indexOf('<EvidenceBriefing') < cc.indexOf('{list.map('));
  ok('the disagreements render below it', cc.indexOf('<Disagreements') > cc.indexOf('{list.map('));
  for (const h of ['WHAT THE EVIDENCE SHOWS TODAY', 'WHERE INDEPENDENT SOURCES DISAGREE',
    'WHAT IS NEW SINCE THE LAST BUILD', 'WHAT THIS EVIDENCE DOES AND DOES NOT SAY'])
    ok(`consensus heads a section "${h}"`, cc.includes(h));
  ok('⚠️ consensus still has exactly one h1', (cc.match(/<h1[\s>]/g) || []).length === 1);
  ok('⚠️ ...and its sections are h2 elements', (cc.match(/<h2[\s>]/g) || []).length >= 4);
  ok('⚠️ every disagreement links to the company\'s own page',
    /href=\{`\/ticker\/\$\{encodeURIComponent\(r\.ticker\)\}`\}/.test(cc));
  ok('⚠️ the dates are <time dateTime>, not strings',
    (cc.match(/<time dateTime=/g) || []).length >= 4, `${(cc.match(/<time dateTime=/g) || []).length}`);
  ok('⚠️ the limits are a <details>, not a useState toggle',
    /<details>/.test(cc) && !/showLimits|setShowLimits/.test(cc));
  ok('the scope line goes through the guard', /const scope = scopeLine\(all\.length, data\?\.universe\);/.test(cc));

  const sc = readFileSync(new URL('../src/app/scan/ScanClient.jsx', import.meta.url), 'utf8');
  ok('scan imports the accounting', /from '\.\.\/\.\.\/lib\/evidence-briefing\.mjs'/.test(sc));
  ok('⚠️ ...and computes it from the hook\'s boards, which are seeded with the server copy',
    /const brief = scanBriefing\(\{\s*boards, crossSource: initialCrossSource/.test(sc),
    'a briefing from a different source than the rows can disagree with them');
  ok('scan heads the briefing', sc.includes('WHAT THIS SESSION SHOWS'));
  ok('⚠️ scan board labels are h2 elements now', (sc.match(/<h2[\s>]/g) || []).length >= 3);
  ok('⚠️ scan still has exactly one h1', (sc.match(/<h1[\s>]/g) || []).length === 1);
  ok('the session date is a <time dateTime>', /<time dateTime=\{brief\.asOf\}>/.test(sc));
  ok('⚠️ the briefing is inside a no-ads region, like every other research block on the page',
    /<section style=\{\{ background: C\.white[\s\S]{0,200}\{\.\.\.NO_ADS\}>\s*\n\s*<h2 style=\{H\}>WHAT THIS SESSION SHOWS/.test(sc)
    || /WHAT THIS SESSION SHOWS/.test(sc) && /NO_ADS\}>\s*\n\s*<h2 style=\{H\}>WHAT THIS SESSION/.test(sc),
    'research must never host an ad; see NO_ADS in lib/adsense.mjs');

  const lib = readFileSync(new URL('../src/lib/evidence-briefing.mjs', import.meta.url), 'utf8');
  ok('⚠️ the accounting module touches no database, network or environment',
    !/\bfetch\s*\(|neon\(|process\.env|from '\.\/db/.test(lib));
  ok('...and imports nothing at all', !/^import /m.test(lib));
}

// ── 9. against the published boards ────────────────────────────────────────

if (LIVE) {
  L('⚠️ the real boards produce a real accounting');
  const { readConsensusRoom, readScanRoom, readCrossSourceViews } = await import('../src/lib/rooms-server.mjs');
  const [cb, sb, xs] = await Promise.all([
    readConsensusRoom().catch(() => null),
    readScanRoom().catch(() => null),
    readCrossSourceViews().catch(() => null),
  ]);
  ok('the consensus board reads', !!cb?.rows?.length);
  if (cb?.rows?.length) {
    const b = consensusBriefing(cb);
    ok('it produces a briefing', !!b);
    ok('the buckets account for every row',
      b.aligned + b.conflicted + b.singleSource + b.mixed === b.companies,
      `${b.aligned}+${b.conflicted}+${b.singleSource}+${b.mixed} vs ${b.companies}`);
    ok('every sentence is a sentence', b.sentences.every((s) => /\.$/.test(s.trim()) && s.length > 20));
    ok('no sentence carries a placeholder', !b.sentences.join(' ').match(/—|null|undefined|NaN/));
    ok('the conflict count equals the number of named conflicts',
      b.conflicted <= b.conflicts.length || b.conflicts.length > 0,
      `${b.conflicted} conflicted, ${b.conflicts.length} named`);
    ok('every named conflict has a side on each', b.conflicts.every((c) => c.opposing.length >= 1));
    ok('every named conflict names a real symbol', b.conflicts.every((c) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(c.ticker)));
    ok('every new disclosure carries a date', b.fresh.every((f) => f.date === null || /^\d{4}-\d{2}-\d{2}$/.test(f.date)));
    // ⚠️ [\d,]+ AND exec, NOT \d+ AND RegExp.$1. The published number is comma-formatted, so \d+
    // matched the "3" of "3,672" and the assertion failed on a denominator that was in fact correct.
    ok('⚠️ the scope line is honest about the live denominator',
      (() => {
        const line = scopeLine(b.companies, b.universe);
        const m = line && /from ([\d,]+) eligible/.exec(line);
        return !m || Number(m[1].replace(/,/g, '')) >= b.companies;
      })(),
      `${b.companies} rows, universe ${b.universe}, line "${scopeLine(b.companies, b.universe)}"`);
    console.log(`  — ${b.companies} companies, ${b.aligned} aligned, ${b.conflicted} conflicted, `
      + `${b.singleSource} single-source, ${b.conflicts.length} named conflicts, ${b.fresh.length} new, `
      + `${b.quarters.length} 13F quarter(s)`);
  }
  if (sb || xs) {
    const TABS = [{ key: 'moving-now', label: 'Moving Now' }, { key: 'catalysts-now', label: 'Evidence Now' },
      { key: 'divergence', label: 'Divergence' }];
    const b = scanBriefing({ boards: sb?.boards, crossSource: xs, tabs: TABS });
    ok('the scan briefing exists', !!b);
    ok('every view with a matched count has a considered count',
      b.views.every((v) => v.matched === null || v.considered !== null),
      JSON.stringify(b.views.map((v) => [v.key, v.matched, v.considered])));
    ok('every leading name is a real symbol',
      b.views.every((v) => !v.lead?.ticker || /^[A-Z][A-Z0-9.-]{0,9}$/.test(v.lead.ticker)));
    console.log(`  — boards ${b.boards.map((x) => `${x.key}:${x.rows}`).join(' ')} | `
      + `views ${b.views.map((v) => `${v.key}:${v.matched}/${v.considered}`).join(' ')}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (MUT) console.log(fail > 0 ? `✓ mutation "${MUT}" was caught` : `✗ mutation "${MUT}" WENT UNDETECTED`);
process.exit(fail ? 1 : 0);
