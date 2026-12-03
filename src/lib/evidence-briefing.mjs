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
