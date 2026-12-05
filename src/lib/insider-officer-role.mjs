// ── WHO COUNTS AS THE CEO OR THE CFO, DEFINED ONCE ─────────────────────────
//
// ⚠️ THE STRUCTURED COLUMN CANNOT ANSWER THIS, AND THE REASON IS OURS. `insider_trades.is_officer`
// is NULL on 5,107 of the 5,363 open-market purchases in a 90-day window — 95%, and on 100% of the
// last three months — not because filers leave the checkbox blank but because THE LIVE INGEST
// NEVER WROTE THE COLUMN. /api/refresh parses isOfficer and uses it only to derive `title`; it was
// absent from the inserted row object, so the live stream has written NULL to that column and to
// is_director, is_ten_pct_owner and is_other_relation on every row it has ever inserted. Partial
// population before 2026-10-01 is the BACKFILL path (lib/form4.mjs, which does set all four)
// having reached those filings; it last ran through September.
//
// The parser is fixed, so new rows carry the flag. That does not retire this file: `title` is 100%
// populated on every row in the table including the 36,872 that will stay NULL until a migration
// runs, and a page about who bought cannot be correct only for filings newer than today. So the
// role is read out of free text — and free text filed by thousands of different issuers' counsel
// is exactly where a confident regex goes wrong quietly.
//
// This file is the rule, and it is deliberately ONE rule used by two engines: the pattern SOURCES
// below are a POSIX/JavaScript-compatible subset, bound as parameters into Postgres `~*` by
// insider-queries.mjs and compiled with `new RegExp(src, 'i')` here. Not two regexes that look
// alike — the same strings. verify-insider-officer-role runs the JS half over every distinct title
// in the table and compares it with the SQL half row by row, which is the only test that can catch
// the two engines disagreeing about a character class.
//
// ── ⚠️ THE FOUR MISTAKES THIS RULE EXISTS TO AVOID, ALL MEASURED ───────────
//
// 1. `title ILIKE '%CEO%'` MATCHES A BANK. The existing /insiders row view uses exactly that, and
//    in this table it matches "E.V.P. - ChoiceOne Bank (Sub.)" — ChoiCEOne. One title today, but
//    it is a substring test on three of the commonest letters in English and there is no reason to
//    keep it. Every pattern here requires a non-letter (or a string edge) on both sides of a
//    bare acronym, which excludes that title and still admits "Co-CEO", "President/CEO" and
//    "CEO, Co-Founder".
//
// 2. A DIVISION'S CEO IS NOT THE COMPANY'S CEO. "KFC Division CEO" (40 rows), "CEO of Reinsurance"
//    (7), "CEO of Arc'teryx Equipment" (7), "CEO of Clover Care Services" (4), "Co-CEO of the
//    ZEGNA brand" (4), "CEO of Business Group" (5), "CEO of Merchants Capital" (10). Publishing any
//    of those under a heading about CEO buying is a misstatement about who bought, and it is the
//    kind a reader cannot check without opening the filing. They are identified, counted, excluded
//    from the totals, and DISCLOSED on the page as excluded.
//
// 3. A FORMER CFO IS NOT THE CFO. "EVP & Former CFO" (15 rows), "Former Chief Executive Officer"
//    (10), "Former SVP & CFO" (3), "Compliance Officer, Former CFO" (2), "Director and former CFO"
//    (1). An officer who has left the role still files Form 4s while they hold stock, and their
//    purchase is not a sitting officer's purchase.
//
//    ⚠️ AND THE NEGATION IS NOT POSITIONAL, ON PURPOSE. "Former President and CEO" puts four
//    characters between the qualifier and the role, so an adjacency test misses it. So ANY
//    negating qualifier in the title disqualifies the whole title. That over-excludes a title like
//    "CEO; Former CFO", where the person really is the sitting CEO — measured at 0 rows in this
//    table, stated here rather than assumed away, and erring toward not claiming someone is an
//    officer when they may not be.
//
// 4. "INTERIM" AND "ACTING" ARE NOT NEGATIONS. "Interim CEO" (7), "Acting Chief Executive Officer"
//    (1), "Interim Chief Financial Off." (8) are the people holding the office right now. They
//    count, and they are not in the qualifier list below.
//
// ── ⚠️ WHAT THIS RULE CANNOT DO ────────────────────────────────────────────
//
// A subsidiary officer whose unit is named WITHOUT the word "of" is indistinguishable from the
// parent's officer: "Freedom Life Chief Exec. Ofc." reads as a CEO title and is a subsidiary's.
// Separating those needs a per-issuer list of unit names, which we do not have. 12 rows in the
// whole table. The page says so rather than implying a precision the text cannot carry.
//
// SEC statutory designations ("Principal Executive Officer", 6 rows; "Principal Financial
// Officer", 48) are NOT counted. They are the function, not the title, and conflating them would
// make "CEO" mean two things on one page. They are excluded silently because they are not
// claimed — no total here is smaller than it says it is.

/** A bare acronym must stand alone: ChoiCEOne Bank is not a CEO. See mistake 1. */
const EDGE = '(^|[^a-z])';
const EDGE_END = '([^a-z]|$)';
/** Separators that appear inside spelled-out titles: "Chief Exec. Ofc.", "Chief-Financial/Officer". */
const SEP = '[ ./-]*';

/**
 * A CEO mention. Covers the acronym, the spelled-out title, every abbreviation in the table
 * ("Chief Exec. Ofc.", "CHIEF EXECUTIVE OFF.", "Chief Executive") and the two misspellings
 * filers actually filed ("CHIEF EXECUTVE OFFICER", "Chief Execitive Officer") — which
 * `chief…exec[a-z]*` absorbs without needing to name them.
 *
 * ⚠️ IT WOULD ALSO MATCH "Chief Executive Vice President", which is not a CEO. Measured: 0 rows in
 * this table. Recorded as a known limit rather than guarded against a title nobody has filed.
 */
export const CEO_TITLE_RE_SRC = `${EDGE}(ceo|chief${SEP}exec[a-z]*)${EDGE_END}`;

/**
 * A CFO mention. `chief…fin[a-z]*` absorbs "Chief Fin & Op Officer", "CHIEF FINANCE OFFICER",
 * "Chief Financal Officer" and "Chief Finacial Officer", and the combined finance-and-operations
 * titles ("Chief Financial & Oper Officer", 21 rows) are genuinely the CFO.
 */
export const CFO_TITLE_RE_SRC = `${EDGE}(cfo|chief${SEP}fin[a-z]*)${EDGE_END}`;

/**
 * A qualifier that says the person no longer holds the office. See mistake 3.
 *
 * ⚠️ `ex` IS MATCHED ONLY HYPHENATED. A bare `ex` word-boundary test matches an abbreviated
 * "Ex. VP", and "Exec VP & Chief Fin Ofc" is a sitting CFO.
 */
export const FORMER_TITLE_RE_SRC =
  `${EDGE}(former|formerly|outgoing|retiring|retired|previous|prior|ex-)`;

/** An explicit unit word anywhere in the title scopes the role to that unit. See mistake 2. */
export const UNIT_WORD_RE_SRC =
  `${EDGE}(division|divisional|segment|subsidiar[a-z]*|sub\\.|business unit)`;

/**
 * A role immediately followed by "of" — "CEO of Merchants Capital", "EVP and CEO of Reinsurance".
 *
 * ⚠️ IT MUST BE IMMEDIATE. "CEO & Chairman of the Board" (288 rows) and "Chairman of the Board and
 * CEO" (183) have "of" in them and are the company's CEO; in both the "of" belongs to the
 * chairmanship, not to the CEO title, and this pattern does not reach across the intervening words.
 */
export const ROLE_OF_RE_SRC =
  `${EDGE}(ceo|cfo|chief${SEP}(exec|fin)[a-z]*(${SEP}(officer|off|ofc|office)[a-z.]*)?)[ ,/&-]*of${EDGE_END}`;

/**
 * …unless what follows "of" is the issuer itself or its board, which scopes nothing:
 * "Pres/CEO/Dir of Company & Bank", "CEO of the Board".
 */
export const ISSUER_SCOPE_RE_SRC =
  `of${SEP}(the${SEP})?(board|bod|company|co\\.|corp[a-z.]*|bank|issuer|registrant|directors)${EDGE_END}`;

const rx = (src) => new RegExp(src, 'i');

/** The roles this rule publishes, in the order a page should show them. */
export const OFFICER_ROLES = Object.freeze(['CEO', 'CFO', 'CEO & CFO']);

/**
 * Read an officer role out of a Form 4 title.
 *
 * `ceo`/`cfo` are the publishable answers: the title names the office AND carries no qualifier
 * that takes it away. `ceoMention`/`cfoMention` are the raw text matches, kept separate so a
 * caller can count what was excluded instead of silently dropping it.
 *
 * @param {?string} title the filing's reported title, free text
 * @returns {{ceo: boolean, cfo: boolean, role: ?string, ceoMention: boolean, cfoMention: boolean,
 *            former: boolean, unitScoped: boolean}}
 */
export function officerRoleFromTitle(title) {
  const t = String(title ?? '').trim();
  const none = {
    ceo: false, cfo: false, role: null,
    ceoMention: false, cfoMention: false, former: false, unitScoped: false,
  };
  if (!t) return none;

  const ceoMention = rx(CEO_TITLE_RE_SRC).test(t);
  const cfoMention = rx(CFO_TITLE_RE_SRC).test(t);
  if (!ceoMention && !cfoMention) return none;

  const former = rx(FORMER_TITLE_RE_SRC).test(t);
  const unitScoped = rx(UNIT_WORD_RE_SRC).test(t)
    || (rx(ROLE_OF_RE_SRC).test(t) && !rx(ISSUER_SCOPE_RE_SRC).test(t));

  const counts = !former && !unitScoped;
  const ceo = ceoMention && counts;
  const cfo = cfoMention && counts;
  return {
    ceo,
    cfo,
    role: ceo && cfo ? 'CEO & CFO' : ceo ? 'CEO' : cfo ? 'CFO' : null,
    ceoMention,
    cfoMention,
    former,
    unitScoped,
  };
}

/** True when the title names a sitting CEO or CFO of the issuer. */
export function isSittingCeoOrCfo(title) {
  const r = officerRoleFromTitle(title);
  return r.ceo || r.cfo;
}
