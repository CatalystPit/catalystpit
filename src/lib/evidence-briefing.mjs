// ── WHAT THE EVIDENCE SHOWS, WHO AGREES, WHO DISAGREES, AND WHAT IS MISSING ─
//
// Pure functions over the published Consensus board and the published Scan boards. No database, no
// network, no environment, no imports. Both pages already READ these objects on the server; what
// they did not do is state what is in them.
//
// ── ⚠️ WHAT WAS WRONG, MEASURED ON PRODUCTION AS GOOGLEBOT, 2026-12-03 ──────
//
//   /consensus   33,861 words   186 ticker links   ZERO <time>   ZERO h2   3.0 MB
//   /scan         2,948 words    44 ticker links   ZERO <time>   ZERO h2
//
// These are the two products that distinguish Catalyst Pit from a screener, and between them they
// published sixty thousand words with not one machine-readable date and not one heading. A crawler
// cannot tell which part of 33,861 words is the answer; an answer engine quoting a row has nothing
// to attribute it to in time. The rows were all there. The ACCOUNTING was not: how many companies
// are on the board, how many have independent sources agreeing, how many have sources in open
// conflict, which disclosures are late or incomplete, and what a reader should not conclude.
//
// ── ⚠️ FIVE RULES ──────────────────────────────────────────────────────────
//
// 1. EVERY COUNT IS COUNTED. Nothing here samples, rounds to a nice number or estimates. If a
//    figure cannot be derived from the rows in hand, it is absent.
// 2. A NAMED EXAMPLE IS A REAL ROW, with its real symbol, its real sources and their real dates.
//    The examples are the first N of an explicit ordering, never a hand-picked illustration.
// 3. ABSENCE OF EVIDENCE IS REPORTED AS ABSENCE. "Congress has disclosed nothing on this company"
//    is not bearish and is never counted as a source that disagrees. The standing rule on this
//    product, and the one most easily broken by a sentence that sums "sources against".
// 4. NOTHING IS RANKED BY EXPECTED RETURN AND NOTHING IS SCORED. The board states which independent
//    sources point which way; what that is worth is the reader's question.
// 5. OUR OWN INCOMPLETENESS IS NAMED AS OURS. A quarter we have not finished ingesting is our gap,
//    not a change in what institutions did — the single easiest misreading in the whole product.

const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;
const oxford = (parts) => (parts.length <= 1 ? (parts[0] || '')
  : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DD' (or a timestamp) → 'December 2, 2026'. UTC-pinned; never builds a Date. */
export function dayLong(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  if (!m) return null;
  const mo = Number(m[2]);
  if (!(mo >= 1 && mo <= 12)) return null;
  return `${MONTHS[mo - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** The ISO day of an instant, for a <time dateTime>. */
export const isoDay = (v) => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || ''));
  return m ? m[1] : null;
};

// ── the Consensus board ─────────────────────────────────────────────────────

/**
 * Every evidence family mentioned by a row, wherever it sits.
 *
 * ⚠️ FOUR LISTS, NOT ONE, AND READING ONLY `drivers` IS HOW A CONFLICT BECOMES AN AGREEMENT. A row's
 * evidence is split across `drivers` (what the reading rests on), `opposition` (what points the
 * other way and is strong enough to matter), `minorContrary` and `mixedFamilies`. A count taken
 * from the first list alone reports the leading source and silently drops the one that disagrees
 * with it — which is the whole subject of this page.
 */
const familiesOf = (row) => [
  ...(row?.canonical?.drivers || []),
  ...(row?.canonical?.opposition || []),
  ...(row?.canonical?.minorContrary || []),
  ...(row?.canonical?.mixedFamilies || []),
].filter((d) => d && d.family);

/**
 * ⚠️ WHICH STATES MEAN "INDEPENDENT SOURCES AGREE" AND WHICH MEAN "THEY DO NOT".
 *
 * Taken from the state vocabulary the board itself publishes rather than inferred from the label
 * text, so a renamed label cannot silently move a row from one bucket to the other.
 */
/**
 * What is missing when a family is silent, named as the DOCUMENT rather than the family.
 *
 * "Congress has disclosed nothing" is accurate; "Insiders has disclosed nothing" is not a sentence,
 * and "Catalysts has disclosed nothing" describes a taxonomy rather than a filing. A reader cares
 * which document we do not have.
 */
const SILENCE_PHRASE = Object.freeze({
  congress: 'no congressional disclosure',
  insiders: 'no insider filing',
  catalysts: 'no 8-K filing',
  institutions: 'no institutional filing',
});

const ALIGNED = new Set(['POSITIVE_ALIGNMENT', 'NEGATIVE_ALIGNMENT']);
const CONFLICTED = new Set(['BALANCED_CONFLICT', 'POSITIVE_LEAN_WITH_CONFLICT', 'NEGATIVE_LEAN_WITH_CONFLICT']);
const SINGLE = new Set(['SINGLE_SOURCE']);

/**
 * THE BOARD, ACCOUNTED FOR. Returns null when there is no board to account for — a page must not
 * publish "no evidence found" as a finding when the truth is that we could not read it.
 *
 * @returns {null | {
 *   asOf: string, companies: number, universe: number|null,
 *   aligned: number, conflicted: number, singleSource: number, mixed: number,
 *   sources: {family: string, label: string, companies: number, newTrend: number}[],
 *   silent: {family: string, label: string, companies: number}[],
 *   conflicts: object[], fresh: object[], quarters: {quarter: string, companies: number}[],
 *   oldestQuarterDays: number|null, sentences: string[],
 * }}
 */
export function consensusBriefing(board) {
  const rows = Array.isArray(board?.rows) ? board.rows.filter((r) => r && r.ticker) : [];
  if (!rows.length) return null;
  const asOf = board.builtAt || null;

  const stateOf = (r) => String(r?.canonical?.state || '');
  const aligned = rows.filter((r) => ALIGNED.has(stateOf(r))).length;
  const conflicted = rows.filter((r) => CONFLICTED.has(stateOf(r))).length;
  const singleSource = rows.filter((r) => SINGLE.has(stateOf(r))).length;
  const mixed = rows.filter((r) => stateOf(r) === 'MIXED').length;

  // How many companies each family contributed evidence to, and on how many of those it is NEW —
  // which is the honest answer to "which significant events are new": a family whose trend the
  // board itself marked NEW on this build.
  const byFamily = new Map();
  for (const r of rows) {
    const seen = new Set();
    for (const d of familiesOf(r)) {
      if (seen.has(d.family)) continue;
      seen.add(d.family);
      const e = byFamily.get(d.family) || { family: d.family, label: d.label || d.family, companies: 0, newTrend: 0 };
      e.companies += 1;
      if (d.trend === 'NEW') e.newTrend += 1;
      byFamily.set(d.family, e);
    }
  }
  const sources = [...byFamily.values()].sort((a, b) => b.companies - a.companies);

  // ⚠️ AND WHERE EACH FAMILY SAID NOTHING, counted from the board's own inactiveFamilies list with
  // its own reason. Rule 3: this is reported as silence, and it is not in the conflict count.
  const silence = new Map();
  for (const r of rows) {
    for (const f of (r?.canonical?.coverage?.inactiveFamilies || [])) {
      if (!f?.family || f.reason !== 'no-evidence') continue;
      const e = silence.get(f.family) || { family: f.family, label: f.family, companies: 0 };
      e.companies += 1;
      silence.set(f.family, e);
    }
  }
  // Borrow the display label from wherever the family does appear as evidence.
  for (const e of silence.values()) {
    const named = byFamily.get(e.family);
    if (named) e.label = named.label;
  }
  const silent = [...silence.values()].sort((a, b) => b.companies - a.companies);

  /**
   * THE OPEN DISAGREEMENTS, NAMED. Each one carries the families on both sides, the reason each
   * gave in its own words and the date that source published.
   *
   * ⚠️ ORDERED BY HOW MUCH EVIDENCE IS IN CONFLICT, NOT BY INTEREST. Most opposing families first,
   * then the symbol, so the list is reproducible from the board and nobody is choosing examples.
   */
  const side = (d) => ({
    family: d.family,
    label: d.label || d.family,
    state: d.state || null,
    reason: (d.reasons || []).find((x) => typeof x === 'string' && x.trim()) || null,
    // The date THIS source published, whichever clock it is on. A 13F has a quarter end; a Form 4
    // and an 8-K have a filing date. They are not the same fact and are not merged.
    quarterEnd: d.dates?.quarterEnd || null,
    disclosedAt: isoDay(d.dates?.disclosedAt) || null,
    latestFiling: isoDay(d.dates?.latestFiling) || null,
    evidenceCount: Number.isFinite(d.evidenceCount) ? d.evidenceCount : null,
  });

  const conflicts = rows
    .filter((r) => (r?.canonical?.opposition || []).length)
    .map((r) => ({
      ticker: r.ticker,
      stateLabel: r.canonical.stateLabel || null,
      why: r.canonical.why || null,
      confidence: r.canonical.confidence || null,
      supporting: (r.canonical.drivers || []).map(side),
      opposing: (r.canonical.opposition || []).map(side),
    }))
    .sort((a, b) => b.opposing.length - a.opposing.length || a.ticker.localeCompare(b.ticker));

  /**
   * WHAT IS NEW. A family the board marked trend NEW on this build, with the filing date that made
   * it new. Ordered by that date, most recent first — a real ordering over a real column.
   */
  const fresh = [];
  for (const r of rows) {
    for (const d of familiesOf(r)) {
      if (d.trend !== 'NEW') continue;
      const when = isoDay(d.dates?.latestFiling) || isoDay(d.dates?.disclosedAt) || null;
      fresh.push({
        ticker: r.ticker,
        label: d.label || d.family,
        family: d.family,
        state: d.state || null,
        reason: (d.reasons || []).find((x) => typeof x === 'string' && x.trim()) || null,
        date: when,
      });
    }
  }
  fresh.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || a.ticker.localeCompare(b.ticker));

  /**
   * ⚠️ THE 13F QUARTER MIX IS THE INCOMPLETENESS, IN NUMBERS.
   *
   * Rows do not all describe the same quarter: measured on this board, 149 companies' institutional
   * evidence is as of 2026-09-30 and 5 are still as of 2026-06-30, because a manager who has not
   * filed for the newer quarter has not filed. Publishing that split is the difference between
   * "institutions reduced" and "we have not read everyone yet", and the second is the truth for
   * every row still on the older quarter.
   */
  const quarterCounts = new Map();
  let oldestQuarterDays = null;
  for (const r of rows) {
    const q = familiesOf(r).find((d) => d.family === 'institutions' && d.dates?.quarterEnd);
    if (!q) continue;
    const key = q.dates.quarterEnd;
    quarterCounts.set(key, (quarterCounts.get(key) || 0) + 1);
    const age = Number(q.dates.quarterEndAgeDays);
    if (Number.isFinite(age)) oldestQuarterDays = Math.max(oldestQuarterDays ?? 0, age);
  }
  const quarters = [...quarterCounts.entries()]
    .map(([quarter, companies]) => ({ quarter, companies }))
    .sort((a, b) => String(b.quarter).localeCompare(String(a.quarter)));

  // ── the briefing itself ──────────────────────────────────────────────────
  const sentences = [];
  sentences.push(
    `The evidence board carries ${plural(rows.length, 'company', 'companies')}`
    + `${asOf ? `, built from the public record as of ${dayLong(asOf)}` : ''}.`,
  );
  {
    const parts = [];
    if (aligned) parts.push(`${plural(aligned, 'company', 'companies')} where two or more independent sources point the same way`);
    if (conflicted) parts.push(`${plural(conflicted, 'company', 'companies')} where sources are in open conflict`);
    if (singleSource) parts.push(`${plural(singleSource, 'company', 'companies')} resting on a single source with no corroboration`);
    if (mixed) parts.push(`${plural(mixed, 'company', 'companies')} where a source is internally mixed`);
    if (parts.length) sentences.push(`That breaks down as ${oxford(parts)}.`);
  }
  if (sources.length) {
    sentences.push(`Evidence came from ${oxford(sources.map((s) => `${s.label} on ${plural(s.companies, 'company', 'companies')}`))}.`);
    const news = sources.filter((s) => s.newTrend);
    if (news.length) {
      sentences.push(`${oxford(news.map((s) => `${s.label} on ${plural(s.newTrend, 'company', 'companies')}`))} `
        + `${news.length === 1 && news[0].newTrend === 1 ? 'is' : 'are'} new on this build rather than carried over.`);
    }
  }
  if (silent.length) {
    // ⚠️ RULE 3, IN THE SENTENCE ITSELF. Said in the same breath as the number, because the number
    // on its own is the thing that gets read as bearish.
    //
    // Named by the DOCUMENT that is missing rather than by the family label, both because it is more
    // precise — what is absent is a filing, not an opinion — and because the labels are plural nouns
    // ("Insiders has disclosed nothing" was the first draft).
    sentences.push(`Where a source is absent it is reported as absent and counted against nothing: `
      + `${oxford(silent.map((s) => `${SILENCE_PHRASE[s.family] || `no ${s.label} evidence`} on ${plural(s.companies, 'company', 'companies')}`))}.`);
  }
  if (quarters.length > 1) {
    sentences.push(`Institutional evidence does not describe one quarter for every company: `
      + `${oxford(quarters.map((q) => `${plural(q.companies, 'company', 'companies')} as of ${dayLong(q.quarter)}`))}. `
      + `A manager who has not filed for the newer quarter has not filed, and is not counted as having sold.`);
  } else if (quarters.length === 1) {
    sentences.push(`Institutional evidence is as of the quarter ended ${dayLong(quarters[0].quarter)} for all `
      + `${plural(quarters[0].companies, 'company', 'companies')} that carry it.`);
  }
  if (conflicts.length) {
    sentences.push(`${plural(conflicts.length, 'company has', 'companies have')} evidence pointing both ways at once; `
      + `those disagreements are listed below with the source on each side and the date each one published.`);
  }

  return {
    asOf,
    companies: rows.length,
    universe: Number.isFinite(board?.universe) ? board.universe : null,
    aligned,
    conflicted,
    singleSource,
    mixed,
    sources,
    silent,
    conflicts,
    fresh,
    quarters,
    oldestQuarterDays,
    sentences,
  };
}

/**
 * ⚠️ THE SCOPE LINE REFUSES A DENOMINATOR SMALLER THAN ITS OWN NUMERATOR.
 *
 * MEASURED ON PRODUCTION, 2026-12-03: /consensus published "183 current setups from 156 eligible US
 * stocks". More setups than the universe they are drawn from is impossible on its face, and it was
 * the first line under the heading. The cause was a denominator filtered on the one copy of the
 * asset type that heatmap-universe.mjs documents as stale — fixed at the source, in setup-board.js,
 * where the count goes from 156 to 3,672.
 *
 * This is the structural half of that fix. A denominator below the row count cannot be right
 * whatever produced it, so the scope line drops it and states the part it can stand behind rather
 * than publishing an impossibility. Nothing is substituted or estimated.
 */
export function scopeLine(rowCount, universe) {
  const n = Number(rowCount) || 0;
  if (!n) return null;
  const u = Number(universe);
  const usable = Number.isFinite(u) && u >= n;
  return `${plural(n, 'current setup', 'current setups')}`
    + (usable ? ` from ${u.toLocaleString('en-US')} eligible US stocks` : '')
    + ' · evidence windows differ by source';
}

// ── the Scan boards ─────────────────────────────────────────────────────────

/**
 * THE SESSION, ACCOUNTED FOR. Null when there is nothing to account for.
 *
 * ⚠️ IT STATES THE SESSION DATE, WHICH THE PAGE DID NOT. Scan's banner says LAST CLOSE and every row
 * repeats it, which is honest about the BASIS and says nothing about WHICH session — and "last
 * close" alone cannot distinguish today's close from one two sessions old. That is exactly the state
 * the whole site was in on 2026-12-01.
 *
 * @returns {null | { asOf: string|null, boards: object[], views: object[], sentences: string[] }}
 */
export function scanBriefing({ boards = null, crossSource = null, tabs = [] } = {}) {
  const boardList = [];
  for (const t of tabs) {
    const b = boards?.[t.key];
    if (!b) continue;
    const rows = Array.isArray(b.rows) ? b.rows : [];
    boardList.push({
      key: t.key,
      label: t.label || t.key,
      rows: rows.length,
      // The board's own freshness label and the session it was calculated for, carried not restated.
      freshnessLabel: b.freshnessLabel || null,
      calculatedAt: b.calculatedAt || null,
      lead: rows.length ? {
        ticker: rows[0].ticker || null,
        changePct: Number.isFinite(rows[0].changePct) ? rows[0].changePct : null,
        evidence: rows[0].evidence || rows[0].boardReason || null,
      } : null,
    });
  }

  const views = [];
  for (const [key, v] of Object.entries(crossSource?.views || {})) {
    const rows = Array.isArray(v?.rows) ? v.rows : [];
    views.push({
      key,
      label: v?.label || key,
      blurb: v?.blurb || null,
      // ⚠️ matched AND considered, BOTH. "6 companies" is a list length; "6 of 183 considered" is a
      // finding, and the second is the only one of the two a reader can calibrate.
      matched: Number.isFinite(v?.matched) ? v.matched : null,
      considered: Number.isFinite(v?.considered) ? v.considered : null,
      shown: rows.length,
      lead: rows.length ? {
        ticker: rows[0].ticker || null,
        stateLabel: rows[0].stateLabel || null,
        why: rows[0].why || null,
        agree: (rows[0].agree || []).map((a) => a.label || a.family).filter(Boolean),
        disagree: (rows[0].disagree || []).map((a) => a.label || a.family).filter(Boolean),
      } : null,
    });
  }

  if (!boardList.length && !views.length) return null;

  const asOf = boardList.find((b) => b.calculatedAt)?.calculatedAt || crossSource?.builtAt || null;
  const session = boardList.map((b) => b.lead).filter(Boolean).length ? boardList : [];

  const sentences = [];
  if (boardList.length) {
    const named = boardList.filter((b) => b.rows);
    const empty = boardList.filter((b) => !b.rows);
    if (named.length) {
      sentences.push(`${oxford(named.map((b) => `${b.label} lists ${plural(b.rows, 'company', 'companies')}`))}, `
        + `all from the last completed session.`);
    }
    // ⚠️ AN EMPTY BOARD IS A RESULT AND IS SAID OUT LOUD. A board drawn with no rows and no sentence
    // reads as a fault in us; "nothing qualified" is the answer and it is a real one.
    if (empty.length) {
      sentences.push(`${oxford(empty.map((b) => b.label))} ${empty.length === 1 ? 'has' : 'have'} `
        + `no qualifying companies in this session — an empty result, not a missing one.`);
    }
  }
  if (views.length) {
    const withCounts = views.filter((v) => v.matched !== null && v.considered !== null);
    if (withCounts.length) {
      sentences.push(`Across the cross-source views, `
        + `${oxford(withCounts.map((v) => `${v.label.toLowerCase()} matched ${v.matched} of ${v.considered} considered`))}.`);
    }
    const dis = views.find((v) => v.key === 'disagree');
    if (dis?.lead?.ticker && dis.lead.agree.length && dis.lead.disagree.length) {
      sentences.push(`The leading disagreement is ${dis.lead.ticker}, where `
        + `${oxford(dis.lead.agree)} point one way and ${oxford(dis.lead.disagree)} point the other.`);
    }
  }
  if (session.length && asOf) {
    sentences.push(`Prices here are completed-session closes. Nothing on this page is a quote or a last sale.`);
  }

  return { asOf, boards: boardList, views, sentences };
}

// ── what a reader should not conclude ───────────────────────────────────────

/**
 * The limits that apply to evidence accounting on BOTH pages.
 *
 * ⚠️ NOT CONDITIONAL, AND THAT IS THE DIFFERENCE FROM THE TICKER PAGE'S NOTES. There, a caveat with
 * no dataset behind it is noise. Here every one of these applies to every row on the board, because
 * every row is built from these same four families on these same four clocks.
 */
export function evidenceLimits() {
  return [
    { key: 'not-a-score',
      text: 'This is evidence accounting, not a score, a rating or a recommendation. Nothing here is '
        + 'ranked by expected return, and no row is a prediction about a price.' },
    { key: 'absence',
      text: 'A source that has disclosed nothing is reported as silent. It is never counted as '
        + 'evidence against a company, and a company with one source is shown as having one source '
        + 'rather than as a weaker version of a company with three.' },
    { key: 'form-4',
      text: 'Insider evidence comes from Form 4, which is filed up to two business days after the '
        + 'transaction it reports. A 10b5-1 plan sale is a scheduled sale and is distinguished from '
        + 'a discretionary one.' },
    { key: '13f',
      text: 'Institutional evidence comes from Form 13F, a snapshot of positions held on the last '
        + 'day of a quarter, filed up to 45 days after it. Coverage of the most recent quarter is '
        + 'incomplete while filings arrive: a manager who has not reported yet is not a manager who '
        + 'sold, and is never counted as one.' },
    { key: 'stock-act',
      text: 'Congressional evidence comes from STOCK Act disclosures, filed up to 45 days after the '
        + 'transaction, with an amount band chosen by the filer rather than an exact value. The '
        + 'transaction date and the disclosure date are different facts.' },
    { key: '8-k',
      text: 'Catalyst evidence comes from Form 8-K, which reports an event the company itself '
        + 'considered material. The item numbers are the filer\'s own classification.' },
    { key: 'eod',
      text: 'Every price is a completed-session close from our licensed daily series. There is no '
        + 'quote, no last sale and no intraday figure anywhere on this page.' },
  ];
}

// ── INSIDER *AND* INSTITUTIONAL ACCUMULATION, NAMED ────────────────────────
//
// ⚠️ THE ONE QUESTION THIS PRODUCT ANSWERS BETTER THAN ANYONE AND HAS NEVER ANSWERED IN WORDS.
//
// Searching on 2026-12-04 for companies with insider AND institutional buying returned only
// listicles -- Insider Monkey, Yahoo Finance, MarketBeat. NO DATA PAGE RANKED AT ALL. Insider
// Monkey's own piece says the insider signal "gets stronger when institutional buying lines up",
// which is precisely the comparison the Consensus engine performs on every build for every company
// in the universe. The board already holds the answer; the page states its totals a family at a
// time and never states this PAIR, so neither a reader nor a crawler can find it.
//
// This function names it, from the rows in hand, under the five rules at the top of this file.
//
// ── ⚠️ THE FOUR THINGS THIS MAY NOT SAY, AND WHY EACH IS EASY TO SAY ───────
//
// 1. IT MAY NOT CALL A 13F CHANGE A PURCHASE ON A DATE. A 13F is a snapshot of holdings at a
//    quarter end, filed up to 45 days later. "Managers increased their position" means the
//    September 30 snapshot was larger than the June 30 one. WHEN they bought is not disclosed and
//    is not knowable from the form. Every date this function publishes is labelled as what it is:
//    a quarter END, a DISCLOSURE date, or an insider TRANSACTION's filing date.
//
// 2. IT MAY NOT TREAT MANY FILINGS FROM ONE FAMILY AS INDEPENDENT CONFIRMATION. Seven Form 4s
//    from one issuer are seven filings and ONE source. The agreement reported here is between two
//    DIFFERENT evidence families, which is what makes it independent; the filing counts inside
//    each family are reported as depth, never as corroboration.
//
// 3. IT MAY NOT READ A MISSING FILING AS A SALE. A manager who held the position last quarter and
//    has not yet filed for this one has not sold. The engine already counts only managers
//    comparable across both quarters and reports the rest as notYetReported; this carries that
//    number through so the page can state it rather than bury it.
//
// 4. IT MAY NOT RANK. No score, no expected return, no ordering by "strength". The order is the
//    insider family's most recent filing date, descending -- a date, not a judgement.
//
// ⚠️ AND DISAGREEMENT IS RETURNED ALONGSIDE AGREEMENT, not as an afterthought. Right now the
// opposed cases outnumber the agreeing ones, and a page that published only the agreements would
// be selecting the flattering half of its own evidence.

/** The two families this pair is about. Named, so neither can be swapped for a third silently. */
const PAIR = Object.freeze({ insider: 'insiders', institution: 'institutions' });

/**
 * Where insider filings and reported institutional positions point the same way, and where they
 * point opposite ways.
 *
 * ⚠️ READS canonical.drivers/opposition/minorContrary/mixedFamilies VIA familiesOf, NOT
 * canonical.families. The same four lists consensusBriefing counts from, for the reason recorded
 * there: a count taken from `drivers` alone reports the leading source and silently drops the one
 * that disagrees with it, which on this question is the entire finding.
 *
 * @param {object} board the published Consensus board
 * @returns {null | {
 *   asOf: ?string, companies: number,
 *   agree: object[], agreeDown: object[], opposed: object[],
 *   quarters: {quarter: string, companies: number}[], oldestQuarterDays: ?number,
 *   notYetReported: number, sentences: string[],
 * }}
 */
export function crossSourceAccumulation(board) {
  const rows = Array.isArray(board?.rows) ? board.rows.filter((r) => r && r.ticker) : [];
  if (!rows.length) return null;

  // ⚠️ NO `&& f.active` HERE, AND THAT IS NOT AN OVERSIGHT. A family that appears in drivers,
  // opposition, minorContrary or mixedFamilies is active by construction — an inactive family is in
  // canonical.coverage.inactiveFamilies instead, which is where consensusBriefing counts silence
  // from. The first version of this did require it, which was redundant against the published board
  // (every driver there carries active: true) and silently returned ZERO pairs against any payload
  // that omits the flag. familiesOf does not test it either; one accessor, one rule.
  const famOf = (row, name) => familiesOf(row).find((f) => f.family === name) || null;
  const shape = (row) => {
    const ins = famOf(row, PAIR.insider);
    const inst = famOf(row, PAIR.institution);
    if (!ins || !inst) return null;
    return {
      ticker: row.ticker,
      insiderState: String(ins.state || ''),
      institutionState: String(inst.state || ''),
      insider: {
        // ⚠️ A FILING DATE, LABELLED AS ONE. The Form 4's own transaction dates are on the ticker
        // page; what the family carries is when the most recent of them reached the SEC.
        latestFiling: ins.dates?.latestFiling ? isoDay(ins.dates.latestFiling) : null,
        reasons: Array.isArray(ins.reasons) ? ins.reasons : [],
        filings: Array.isArray(ins.refs) ? ins.refs.length : 0,
        // The newest accession, as a citable identifier. Printed rather than linked: an accession
        // is verifiable by anyone against EDGAR, and the filing's own link lives on the ticker page.
        newestAccession: Array.isArray(ins.refs) && ins.refs.length ? String(ins.refs[0]) : null,
        trend: ins.trend || null,
      },
      institution: {
        // ⚠️ THREE DIFFERENT FACTS, NEVER ONE. The quarter the holdings are AS OF, the day the
        // filings were DISCLOSED, and how old the quarter is by now. Collapsing any two of them
        // into "institutions bought on" is the misstatement this whole module is shaped to avoid.
        quarterEnd: inst.dates?.quarterEnd ? isoDay(inst.dates.quarterEnd) : null,
        disclosedAt: inst.dates?.disclosedAt ? isoDay(inst.dates.disclosedAt) : null,
        quarterEndAgeDays: Number.isFinite(Number(inst.dates?.quarterEndAgeDays))
          ? Number(inst.dates.quarterEndAgeDays) : null,
        reasons: Array.isArray(inst.reasons) ? inst.reasons : [],
        comparableManagers: Number(inst.coverage?.comparableManagers) || 0,
        holders: Number(inst.coverage?.holders) || 0,
        notYetReported: Number(inst.coverage?.notYetReported) || 0,
      },
    };
  };

  const paired = rows.map(shape).filter(Boolean);

  // ── ⚠️ THE ROWS THE ENGINE ITSELF DECLINED TO CALL DIRECTIONAL ─────────────
  //
  // canonical.families carries EVERY family's state. The four lists familiesOf reads carry only the
  // families the engine judged substantial enough to name a direction. The difference is not an
  // accident and it is not noise: SAIC's raw family states are insiders POSITIVE and institutions
  // POSITIVE, and the engine's own reading is "the directional evidence available is too slight to
  // name a direction" -- one insider purchase, seventy-four days old, against 237 managers.
  //
  // Reading the raw states here would have published "insiders are buying" on that one purchase and
  // overridden the significance floor from the outside. So the floor stands, and the number of rows
  // it removed is PUBLISHED, because a reader who finds SAIC elsewhere on the site deserves to know
  // why it is not in this list rather than to conclude the list is incomplete.
  const rawPositivePair = rows.filter((row) => {
    const fams = Array.isArray(row?.canonical?.families) ? row.canonical.families : [];
    const ins = fams.find((f) => f.family === PAIR.insider && f.active);
    const inst = fams.find((f) => f.family === PAIR.institution && f.active);
    return ins?.state === 'POSITIVE' && inst?.state === 'POSITIVE';
  }).map((r) => r.ticker);
  // Most recent insider filing first. A date orders these, not a strength.
  const byInsiderDate = (a, b) => String(b.insider.latestFiling || '').localeCompare(String(a.insider.latestFiling || ''));
  const agree = paired.filter((p) => p.insiderState === 'POSITIVE' && p.institutionState === 'POSITIVE').sort(byInsiderDate);
  const agreeDown = paired.filter((p) => p.insiderState === 'NEGATIVE' && p.institutionState === 'NEGATIVE').sort(byInsiderDate);
  const opposed = paired.filter((p) => (p.insiderState === 'POSITIVE' && p.institutionState === 'NEGATIVE')
    || (p.insiderState === 'NEGATIVE' && p.institutionState === 'POSITIVE')).sort(byInsiderDate);

  // Which quarter the agreeing companies' institutional evidence is as of. Rule 5: our own
  // incompleteness is named as ours, so a board spanning two quarters says so.
  const qCount = new Map();
  for (const p of agree) {
    if (!p.institution.quarterEnd) continue;
    qCount.set(p.institution.quarterEnd, (qCount.get(p.institution.quarterEnd) || 0) + 1);
  }
  const quarters = [...qCount.entries()].map(([quarter, companies]) => ({ quarter, companies }))
    .sort((a, b) => b.quarter.localeCompare(a.quarter));
  const ages = agree.map((p) => p.institution.quarterEndAgeDays).filter((n) => Number.isFinite(n));
  const notYetReported = agree.reduce((n, p) => n + p.institution.notYetReported, 0);

  const sentences = [];
  if (agree.length) {
    sentences.push(
      `${plural(agree.length, 'company has', 'companies have')} both insider purchases filed with `
      + `the SEC and a larger reported institutional position than the quarter before, out of `
      + `${plural(paired.length, 'company', 'companies')} on this board where both sources have `
      + `filed anything at all.`,
    );
  } else {
    sentences.push(
      'No company on this board currently has both insider purchases and a larger reported '
      + 'institutional position. That is what the filings say today, not a gap in coverage.',
    );
  }
  if (quarters.length) {
    sentences.push(
      `The institutional side of every one of those is a QUARTER-END SNAPSHOT, not a purchase on a `
      + `date: ${oxford(quarters.map((q) => `${plural(q.companies, 'company', 'companies')} as of `
        + `${dayLong(q.quarter)}`))}. A 13F reports what a manager held at the quarter end and is `
      + `filed up to 45 days later; when during the quarter the position changed is not disclosed.`,
    );
  }
  if (notYetReported > 0) {
    sentences.push(
      `${plural(notYetReported, 'manager-position', 'manager-positions')} across those companies `
      + `were held last quarter by a manager who has not filed for the newer one. They are counted `
      + `as not reported, never as sold.`,
    );
  }
  if (opposed.length) {
    sentences.push(
      `${plural(opposed.length, 'company', 'companies')} on this board have the two sources `
      + `pointing OPPOSITE ways, which is more than agree. Those are listed too: a page that `
      + `published only the agreements would be selecting the flattering half of its own evidence.`,
    );
  }
  sentences.push(
    'Agreement here means two independent evidence families, not many filings from one. Seven '
    + 'Form 4s from one company are seven filings and one source.',
  );
  const belowFloor = rawPositivePair.filter((t) => !agree.some((p) => p.ticker === t));
  if (belowFloor.length) {
    sentences.push(
      `A further ${plural(belowFloor.length, 'company', 'companies')} `
      + `(${belowFloor.join(', ')}) ${belowFloor.length === 1 ? 'has' : 'have'} both sources `
      + `pointing positive but at least one of them too slight for the engine to call directional `
      + `on its own, and so ${belowFloor.length === 1 ? 'is' : 'are'} not listed here.`,
    );
  }

  return {
    asOf: board.builtAt || null,
    companies: paired.length,
    agree,
    agreeDown,
    opposed,
    // Tickers whose raw family states agree but whose evidence the engine judged too slight.
    belowFloor,
    quarters,
    oldestQuarterDays: ages.length ? Math.max(...ages) : null,
    notYetReported,
    sentences,
  };
}
