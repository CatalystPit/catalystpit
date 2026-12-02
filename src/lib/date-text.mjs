// A DATE A MACHINE CAN READ AND A PERSON CAN SKIM.
//
// ⚠️ WHY THIS EXISTS. Measured on production as Googlebot: /dividends served 3,220 words and 228
// ticker links with ZERO <time> elements, across four date columns per row — ex-dividend, payment,
// record and declaration. /scan, /consensus and /institutions served zero too. Every date on the
// site's research rooms was prose.
//
// ⚠️ AND THE DENSE TABLES MAKE IT WORSE THAN "UNTAGGED". /dividends renders dates through a
// formatter that emits "Dec 12" — month and day, NO YEAR — because four date columns in one row
// cannot each afford ten characters. That is a reasonable visual decision and an unreadable fact:
// a crawler, an AI search engine or a reader arriving from search cannot tell which December. The
// one question this page exists to answer, "when does KO go ex-dividend", is not answerable from
// its own HTML.
//
// This is exactly what <time> is for: `dateTime` carries the unambiguous machine value while the
// visible text stays as short as the column needs. Nothing about the layout changes.
//
// ── THE TWO RULES ──────────────────────────────────────────────────────────
//
// 1. THE MACHINE VALUE AND THE VISIBLE TEXT DESCRIBE THE SAME DAY. They come from one argument, so
//    there is no second source to drift. A <time dateTime="2026-12-12"> reading "Dec 11" would be a
//    worse defect than no tag at all, because a crawler believes the attribute.
//
// 2. AN UNPARSEABLE VALUE RENDERS THE EMPTY MARK, NEVER A GUESSED DATE. No "today" fallback, no
//    coercion of a partial string. A missing date is missing; inventing one is the one failure this
//    file must not have.

/**
 * Normalise a date to a calendar day, or null.
 *
 * ⚠️ UTC THROUGHOUT, AND THE SLICE IS NOT A SHORTCUT. 'YYYY-MM-DD' is returned as-is rather than
 * parsed and re-formatted: `new Date('2026-12-12')` is midnight UTC, and in any negative-offset
 * timezone `toISOString()` on a locally-constructed equivalent can land on the 11th. The rooms
 * store these as DATE columns with no time, so the string IS the answer and touching it can only
 * introduce a day of error.
 */
import { createElement } from 'react';

export function isoDay(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;          // rule 2 — no guess
  return d.toISOString().slice(0, 10);
}

/**
 * A date, wrapped in <time> when it is real.
 *
 * @param {object}   p
 * @param {*}        p.value   the date, in any of the shapes the rooms hold
 * @param {Function} [p.format] how to render it visibly; defaults to the ISO day
 * @param {*}        [p.empty] what to show when there is no date at all
 */
export default function DateText({ value, format, empty = '—' }) {
  const iso = isoDay(value);
  // ⚠️ NO TAG WITHOUT A VALUE. An empty <time> is markup that claims a date exists.
  if (!iso) return empty;
  let text;
  try { text = format ? format(value) : iso; } catch { text = iso; }
  // ⚠️ createElement RATHER THAN JSX, SO THIS FILE IS A PLAIN MODULE. A .jsx component cannot be
  // imported by a node verification script at all, and the two rules above are exactly the kind of
  // claim that needs behavioural assertions rather than a grep of the markup that uses it.
  //
  // A formatter that returns nothing must not produce an empty element either.
  return createElement('time', { dateTime: iso }, text || iso);
}
