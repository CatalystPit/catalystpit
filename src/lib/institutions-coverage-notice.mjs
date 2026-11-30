// ── WHOSE GAP IS IT? THE 13F COVERAGE SENTENCE ──────────────────────────────
//
// ⚠️ A PURE MODULE, BECAUSE institutions-coverage.mjs OPENS A DATABASE AT IMPORT. The sentence a
// reader actually sees is the part most worth testing, and it has to be reachable by a suite with
// no DATABASE_URL. Same reason job-health-rules.mjs and deriveFundamentals were split out.
//
// ⚠️ THE FIRST VERSION OF THIS NOTICE BLAMED THE MANAGERS, and every number in it was true.
//
//   "2,593 of 8,937 managers have reported (29%). Managers who have not filed yet are absent
//    from these figures, not reported as selling."
//
// 2,593 is not how many managers have reported. It is how many filings CATALYST PIT HAS INGESTED.
// Measured on 2026-11-30, sixteen days after the Q3 2026 deadline:
//
//   ingested for Q3 2026                                2,593
//   registered filers we have not checked yet           6,574   ← OUR backlog
//   checked since the deadline, no 13F-HR at the SEC      846   ← genuinely not reporting
//
// The dominant term was our own queue, and the notice reported it as an SEC reporting gap. That is
// worse than saying nothing: a reader who believes 6,574 managers went quiet draws a market-wide
// conclusion out of our ingestion backlog.
//
// THREE POPULATIONS, NAMED SEPARATELY, ALWAYS:
//
//   ingested          we hold the filing; it is behind every institutional figure on the site
//   unchecked         we have not asked the SEC for this filer's quarter yet — it may already
//                     be filed, and the absence says nothing about the manager
//   checkedNotFiled   we asked after the 45-day deadline and there is no 13F-HR for the quarter.
//                     This is the ONLY group about whom "has not reported" is a fact we hold.

/** Below this share of the previous quarter's filers, a quarter may not be compared silently. */
export const USABLE_COVERAGE = 0.6;

/**
 * ⚠️ AND A BACKLOG IS ITSELF A REASON TO KEEP TALKING. Coverage could cross 60% with thousands of
 * filers still unexamined — the notice would vanish while the figures were still moving daily.
 * Completeness needs both: enough of the quarter in, and few enough filers still unasked.
 */
export const MAX_UNCHECKED_SHARE = 0.1;

/** 13F-HR is due 45 days after the period ends. Before that date, silence means nothing at all. */
export const FILING_DUE_DAYS = 45;

const n = (x) => Number(x || 0).toLocaleString('en-US');

/** 'yyyy-mm-dd' quarter end → the quarter end three months earlier. */
export function previousQuarterEnd(quarter) {
  const d = new Date(`${String(quarter).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  // Day 0 of the month two months back is the last day of the month three months back.
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 0)).toISOString().slice(0, 10);
}

/**
 * The date a filing for this quarter was due at the SEC.
 *
 * ⚠️ THIS IS THE LINE BETWEEN THE TWO ABSENT POPULATIONS. A filer we last asked about before this
 * date has not been asked about this quarter at all, so its absence is our backlog. After it, the
 * absence is a fact about the filer.
 */
export function filingDueDate(quarter) {
  const d = new Date(`${String(quarter).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + FILING_DUE_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/** '2026-09-30' → 'Q3 2026'. Accepts a Date or a yyyy-mm-dd string. */
export function quarterLabel(q) {
  const s = q instanceof Date ? q.toISOString().slice(0, 10) : String(q || '');
  const y = s.slice(0, 4);
  const m = Number(s.slice(5, 7));
  if (!y || !m) return s || 'the current quarter';
  return `Q${Math.ceil(m / 3)} ${y}`;
}

/**
 * Is the quarter complete enough that no disclosure is needed?
 *
 * Takes the coverage object rather than loose numbers so the rule and the sentence can never
 * disagree about what "complete" means.
 */
export function coverageIsComplete(cov) {
  if (!cov) return false;
  const expected = Number(cov.expected || 0);
  if (expected <= 0) return false;              // no denominator is not completeness
  const pct = Number(cov.ingested || 0) / expected;
  const universe = Math.max(Number(cov.universe || 0), 1);
  const uncheckedShare = Number(cov.unchecked || 0) / universe;
  return pct >= USABLE_COVERAGE && uncheckedShare < MAX_UNCHECKED_SHARE;
}

/**
 * One prominent paragraph a page can print, or null when the quarter needs no disclosure.
 *
 * ⚠️ IT NAMES THE NUMBERS AND IT NAMES WHOSE FAULT EACH ONE IS. A vague "some data may be missing"
 * reads as boilerplate and gets skipped. "We have ingested 2,593 of 8,937; 6,574 we have not
 * checked yet" is a fact the reader can weigh, and it puts our backlog on our side of the line.
 */
export function coverageNotice(cov) {
  if (!cov || coverageIsComplete(cov)) return null;
  const expected = Number(cov.expected || 0);
  const ingested = Number(cov.ingested || 0);
  const unchecked = Number(cov.unchecked || 0);
  const notFiled = Number(cov.checkedNotFiled || 0);
  const universe = Number(cov.universe || 0);
  const q = quarterLabel(cov.quarter);
  const prev = quarterLabel(cov.previousQuarter);

  const parts = [];
  // ⚠️ "INGESTED", NEVER "REPORTED". The verb is the whole correction: this count is a statement
  // about our pipeline, and the only honest subject of the sentence is Catalyst Pit.
  parts.push(expected > 0
    ? `${q} institutional coverage is incomplete: Catalyst Pit has ingested ${n(ingested)} of the ${n(expected)} managers who filed for ${prev} (${Math.round((ingested / expected) * 100)}%).`
    : `${q} institutional coverage is incomplete: Catalyst Pit has ingested ${n(ingested)} managers' filings so far.`);

  // ⚠️ OUR BACKLOG IS DESCRIBED AS OURS, and it may not be merged with the group below. They are
  // different facts: one is a queue we have not drained, the other is a filing that does not exist.
  if (unchecked > 0) {
    parts.push(`${n(unchecked)}${universe > 0 ? ` of the ${n(universe)} filers we track` : ''} have not been checked by our ingestion yet — those filings may already be at the SEC.`);
  }
  if (notFiled > 0) {
    parts.push(`A further ${n(notFiled)} we have checked since the ${q} deadline have no 13F-HR on file at the SEC.`);
  }
  // Which direction the error runs. Absence of a filing is not a disposal, and a reader comparing
  // quarters will assume it is unless told.
  parts.push('A manager absent from these figures has not been shown to have sold anything.');
  return parts.join(' ');
}
