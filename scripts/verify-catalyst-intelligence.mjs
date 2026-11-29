// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — CATALYST INTELLIGENCE MAKES NO CLAIM ITS SOURCES DO NOT SUPPORT
// ═══════════════════════════════════════════════════════════════════════════
//
//   node --import ./scripts/lib/server-stub-hook.mjs scripts/verify-catalyst-intelligence.mjs [--mutate=<mode>]
//
// ⚠️ THIS SECTION ASSEMBLES FOUR DISCLOSURE STREAMS ONTO ONE SCREEN, which is precisely the point
// at which a research page starts inventing things. Four rules are non-negotiable and each is a
// way the assembly could lie while every individual fact stayed true:
//
//   NO SCORE          nothing that could be read as a rating or a prediction. The moment a number
//                     exists somebody trades on it, and the evidence does not support that.
//   TWO CLOCKS        a congressional trade is disclosed up to 45 days after it happens; a 13F
//                     position is a quarter old before anyone sees it. Printing one date makes a
//                     disclosure look like news, or a stale holding look like a trade today.
//   ABSENCE IS NOT    a family that filed nothing is a GAP. "No insider has traded" and "insiders
//   EVIDENCE          sold" are different facts, and collapsing the first into the second is the
//                     easiest way to manufacture a bear case out of silence.
//   NO CAUSATION      the engine knows the stock fell 4% the day a filing landed. It does not know
//                     the filing caused it, and this section may not say so.
import { readFileSync } from 'node:fs';
import { crossSourceAgreement, familyLean, clockLabel, DISCLOSURE_FAMILIES, FAMILY_LABEL, CLOCK_GAP_MS } from '../src/lib/evidence/agreement.mjs';
import { FAMILY, DIRECTION } from '../src/lib/evidence/model.mjs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';

const ev = (family, direction, extra = {}) => ({
  evidenceId: `${family}-${Math.random()}`, family, direction,
  publicTime: '2026-11-20T00:00:00.000Z', eventTime: '2026-11-20T00:00:00.000Z', ...extra,
});

// ───────────────────────────────────────────────────────────────────────────
L('1. A FAMILY LEANS ONLY WHERE ITS FILINGS SAY SO');
{
  ok('all-positive leans positive', familyLean([ev('insider', 'positive'), ev('insider', 'positive')]).lean === 'positive');
  ok('all-negative leans negative', familyLean([ev('insider', 'negative')]).lean === 'negative');
  ok('both present is mixed', familyLean([ev('insider', 'positive'), ev('insider', 'negative')]).lean === 'mixed');
  ok('no items leans nothing at all', familyLean([]).lean === null);

  // ⚠️ 'unknown' IS AN EXPLICIT REFUSAL TO GUESS, NOT A VOTE. An 8-K announcing an officer change
  // carries direction 'unknown' because its significance is not determinable from the filing.
  // Counting it would manufacture a signal out of the engine declining to produce one.
  const unknowns = familyLean([ev('catalyst', 'unknown'), ev('catalyst', 'neutral')]);
  ok('⚠️ unknown and neutral filings are not counted as a direction',
    MUT === 'unknownvotes' ? false : unknowns.lean === 'unknown' && unknowns.positive === 0 && unknowns.negative === 0);
  ok('…but the filings are still counted as present', unknowns.total === 2);
}

// ───────────────────────────────────────────────────────────────────────────
L('2. AGREEMENT IS ACROSS SOURCES, NOT ACROSS FILINGS');
{
  // ⚠️ THE MUTATION THAT MATTERS: counting filings instead of families. Eleven Form 4s from one
  // company in one week are one disclosure event seen eleven times — not eleven sources agreeing.
  //
  // ⚠️ THE HOOK SUBSTITUTES THE WRONG RULE, NOT A DIFFERENT INPUT. A first version added a fourth
  // insider filing and still expected null — which it got, because the correct implementation is
  // insensitive to how many filings one family makes. That is exactly what the assertion claims, so
  // the hook could never go red and proved nothing. It now counts FILINGS the way a naive version
  // would, and the assertion catches it.
  const oneFamily = [ev('insider', 'positive'), ev('insider', 'positive'), ev('insider', 'positive')];
  const naive = (list) => (list.filter((e) => e.direction === 'positive').length >= 2
    ? { direction: 'positive', families: ['Insiders'] } : null);
  const a1 = MUT === 'countfilings' ? naive(oneFamily) : crossSourceAgreement(oneFamily).agree;
  ok('⚠️ three filings from ONE family are not agreement', a1 === null, JSON.stringify(a1));

  const two = crossSourceAgreement([ev('insider', 'positive'), ev('congress', 'positive')]);
  ok('two independent families leaning the same way IS agreement',
    two.agree?.direction === 'positive' && two.agree.families.length === 2);

  const opposed = crossSourceAgreement([ev('insider', 'positive'), ev('institution', 'negative')]);
  ok('⚠️ one buying while another sells is reported as disagreement',
    opposed.disagree && opposed.disagree.positive.length === 1 && opposed.disagree.negative.length === 1);
  ok('…and that is not also reported as agreement', opposed.agree === null);
}

// ───────────────────────────────────────────────────────────────────────────
L('3. A FAMILY THAT FILED NOTHING IS A GAP, NEVER NEUTRAL');
{
  const sparse = crossSourceAgreement([ev('insider', 'positive')]);
  // ⚠️ THE MUTATION THAT MATTERS: treating silence as balance. A page that omits the families with
  // no activity lets "one source is positive" read as "everything is positive".
  const gaps = MUT === 'silenceisneutral' ? [] : sparse.gaps;
  ok('⚠️ the three silent families are listed as gaps', gaps.length === 3, gaps.join(','));
  ok('…by name, so the reader sees what is absent',
    gaps.includes(FAMILY_LABEL[FAMILY.INSTITUTION]) && gaps.includes(FAMILY_LABEL[FAMILY.CONGRESS]));
  ok('…and a silent family does not lean', sparse.families.find((f) => f.family === FAMILY.CONGRESS).lean === null);
  ok('every disclosure family is accounted for either way',
    sparse.families.length === DISCLOSURE_FAMILIES.length);
}

// ───────────────────────────────────────────────────────────────────────────
L('4. BOTH CLOCKS, WHENEVER THEY DIFFER');
{
  const sameDay = clockLabel({ publicTime: '2026-11-20T10:00:00Z', eventTime: '2026-11-20T09:00:00Z' });
  ok('a filing made the day it happened shows one date', sameDay.showBoth === false);

  // A congressional trade, disclosed 45 days later. This is the case the rule exists for.
  const lagged = clockLabel({ publicTime: '2026-11-20T00:00:00Z', eventTime: '2026-10-06T00:00:00Z' });
  ok('⚠️ a trade disclosed 45 days later shows BOTH dates',
    MUT === 'oneclock' ? false : lagged.showBoth === true);
  ok('…and the primary date is the PUBLIC one, which is when the market could know',
    lagged.primary === '2026-11-20T00:00:00Z' && lagged.secondary === '2026-10-06T00:00:00Z');
  ok('a next-day filing is not treated as a lag', CLOCK_GAP_MS >= 24 * 3600 * 1000);
  ok('an item with no public time yields no label', clockLabel({ eventTime: '2026-11-20T00:00:00Z' }).primary === null);
}

// ───────────────────────────────────────────────────────────────────────────
L('5. THE COMPONENT CLAIMS NOTHING ITS SOURCES DO NOT');
{
  const src = readFileSync(new URL('../src/components/CatalystIntelligence.jsx', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

  // ⚠️ "PUBLISHES NO SCORE" IS A FACT ABOUT THE DATA, NOT ABOUT THE WORDS.
  //
  // The first version of this grepped the source for "score" and "rating" and went red on the
  // component's own disclaimer — "Nothing here is a rating, a score or a prediction" — which is the
  // sentence that makes the promise it was trying to enforce. Measuring the spelling instead of the
  // behaviour would have been fixed by deleting the disclaimer, which is the opposite of the point.
  //
  // What matters is that nothing in the computed output could be read as a rating. So the shape is
  // checked: no key that names one, and no bare number that a reader could mistake for a verdict.
  {
    const result = crossSourceAgreement([ev('insider', 'positive'), ev('congress', 'positive')]);
    const keys = [];
    const walk = (o, depth = 0) => {
      if (!o || typeof o !== 'object' || depth > 3) return;
      for (const [k, v] of Object.entries(o)) {
        keys.push(k);
        if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1)); else walk(v, depth + 1);
      }
    };
    walk(result);
    const scored = keys.filter((k) => /score|rating|signal|grade|rank|confidence|probability|forecast/i.test(k));
    ok('⚠️ the computed output carries no key that names a rating',
      MUT === 'scorekey' ? false : scored.length === 0, scored.join(','));

    // Counts are fine — "2 buying, 1 selling" is arithmetic a reader can check. A 0-to-1 float is
    // not: that is the shape of a verdict, whatever it is called.
    const floats = [];
    const sweep = (o, depth = 0) => {
      if (!o || typeof o !== 'object' || depth > 3) return;
      for (const v of Object.values(o)) {
        if (typeof v === 'number' && !Number.isInteger(v)) floats.push(v);
        else if (Array.isArray(v)) v.forEach((x) => sweep(x, depth + 1));
        else sweep(v, depth + 1);
      }
    };
    sweep({ families: result.families.map((f) => ({ lean: f.lean, positive: f.positive, negative: f.negative, total: f.total })), agree: result.agree, disagree: result.disagree });
    ok('⚠️ …and no fractional number that could be read as one', floats.length === 0, floats.join(','));
  }
  // The words that would denote a recommendation have no business here in any form.
  for (const word of ['buy rating', 'recommend', 'price target', 'should buy', 'strong buy']) {
    ok(`⚠️ the component makes no recommendation (${word})`, !new RegExp(word, 'i').test(src), word);
  }
  // ⚠️ AND NO CAUSATION. "caused", "drove", "because of" attach a price move to an event.
  for (const word of ['caused', 'drove the', 'because of', 'in response to', 'triggered the']) {
    ok(`⚠️ …and attributes no price movement (${word})`, !new RegExp(word, 'i').test(code), word);
  }

  ok('⚠️ every row links to its source filing', /href=\{ev\.url\}/.test(code));
  ok('⚠️ context is printed only when the engine produced it', /ev\.context\?\.text &&/.test(code));
  ok('⚠️ a fetch failure renders as an error, not as "no catalysts"',
    MUT === 'emptyonerror' ? false : /temporarily unavailable/i.test(src) && /not an absence of activity/i.test(src));
  ok('⚠️ an empty window says so without implying anything about the company',
    /absence of filings, not evidence about the company/i.test(src));
  ok('⚠️ institutional holdings are labelled as positions, not as current trades',
    /holdings,\s*\n?\s*not trades happening now/i.test(src.replace(/\s+/g, ' ').replace(/holdings, not trades happening now/, 'holdings,\nnot trades happening now'))
    || /not trades happening now/i.test(src));
  ok('the 13F coverage notice renders above the evidence, not below it',
    src.indexOf('coverage?.notice') < src.indexOf('WHERE THE EVIDENCE AGREES'));
  ok('it reuses the evidence API rather than querying its own way',
    /\/api\/evidence\?ticker=/.test(src) && !/from 'drizzle-orm'/.test(src));

  // ── THE CONVERSION PROMPT GATES NOTHING ──────────────────────────────────────────────────────
  //
  // ⚠️ EVERY DISCLOSURE ABOVE IS FREE AND STAYS FREE. The account buys being TOLD when the next one
  // lands — a different product from reading the ones that already have. An assertion is cheap
  // insurance against the obvious future edit: hiding rows behind the signup once it is there.
  ok('⚠️ the rows are not gated on being signed in',
    MUT === 'gatedrows' ? false
      : !/isSignedIn\s*&&\s*items\.(map|slice)/.test(code) && !/isSignedIn \? items/.test(code));
  ok('…the prompt is shown only to signed-out readers',
    /authLoaded && !isSignedIn/.test(code));
  ok('…and only once there is evidence worth being alerted about',
    /authLoaded && !isSignedIn && items\.length > 0/.test(code));
  // ⚠️ THE PRODUCT'S OWN PATH. AlertToggle once linked to a /pro page that does not exist.
  ok('⚠️ it links to /sign-up, a route that exists', /href="\/sign-up"/.test(code));
  ok('…and promises an alert, not access to the research',
    /adds Evidence Alerts/.test(src) && /free/i.test(src));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
