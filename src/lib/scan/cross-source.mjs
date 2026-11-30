// ═══════════════════════════════════════════════════════════════════════════
//  PIT SCAN — CROSS-SOURCE VIEWS
// ═══════════════════════════════════════════════════════════════════════════
//
// Six ways to ask "which stocks have more than one independent source saying something, and do
// those sources agree?" — built from the SAME published Consensus rows the three existing boards
// read, through the SAME canonical synthesis object the ticker page renders.
//
// ── WHY THIS IS NOT A FOURTH BOARD IN boards.mjs ────────────────────────────
//
// Moving Now, Evidence Now and Divergence all answer a question about PRICE: what moved, what is
// about to be explained, where the two disagree. They share a row shape built around a quote, and
// their gates read `changePct` and `freshness`. These views answer a question about EVIDENCE, and
// their rows have to carry which families contributed, which disagreed, and which said nothing —
// fields the price row has no place for. Folding them into BOARDS would have meant one row shape
// serving two different questions, which is how the old master Pit Score happened.
//
// ── THE FOUR RULES, UNCHANGED FROM THE TICKER PAGE ──────────────────────────
//
//   AGREEMENT IS ACROSS SOURCES, NOT FILINGS. Eleven Form 4s from one company is one disclosure
//   seen eleven times. Every view that claims agreement requires two or more distinct FAMILIES.
//
//   ABSENCE IS NEVER A DIRECTION. A family with nothing to say is listed as a gap, by name, with
//   the engine's own reason. It is not a vote and it is not bearish.
//
//   NO SCORE, NO PREDICTION. Views are ranked for discovery — most independent sources first —
//   and nothing here is fitted against returns. Agreement between sources is not a forecast, and
//   the UI says so.
//
//   BOTH CLOCKS. A congressional trade is disclosed up to 45 days after it happens; a 13F position
//   is a quarter old before anyone sees it. Where a family knows both dates, both are carried.
//
// Pure: no database, no network, no clock of its own. Everything comes from the row it is handed.

export const CROSS_VERSION = 'crosssource_v1';

/**
 * "Insiders, Institutions and Congress" — never "A and B and C".
 *
 * Same discipline as describeConflicts in consensus/synthesis.mjs: a list reads as a list, and the
 * sentence cannot be wrong about whether Congress is one body or Insiders are many.
 */
export function nameList(names) {
  const n = (names || []).filter(Boolean);
  if (n.length <= 1) return n[0] || '';
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** Agreement needs this many independent families. Two filings from one family are one source. */
export const MIN_AGREEING_FAMILIES = 2;

/** "Several independent sources" starts here. */
export const MULTI_SOURCE_FAMILIES = 3;

/**
 * Relative volume at or above this is called unusual.
 *
 * ⚠️ AND IT IS A SORT KEY, NOT A GATE, ON THE INSIDER VIEW. Measured on the live board: of 24
 * tickers with insider accumulation, 6 had a relative-volume figure in screener_stocks and NONE
 * reached 1.5x. A board gated on the pair would have been permanently empty — which reads as "no
 * insider is buying anything" rather than "we are missing a number". Relative volume is computed
 * for every board ticker from the daily candles we hold, shown with the session it belongs to, and
 * used to ORDER the view so the names that have both rise to the top.
 */
export const UNUSUAL_RELVOL = 1.5;

/** States that assert a direction supported by more than one family. */
const ALIGNED = new Set(['POSITIVE_ALIGNMENT', 'NEGATIVE_ALIGNMENT']);
/** States in which independent sources point opposite ways. */
const CONFLICTED = new Set(['POSITIVE_LEAN_WITH_CONFLICT', 'NEGATIVE_LEAN_WITH_CONFLICT', 'BALANCED_CONFLICT']);

const CONF_RANK = { Low: 0, Medium: 1, High: 2 };
const num = (v) => (Number.isFinite(v) ? v : null);

/**
 * What a link IS, read from the URL rather than from the family that cited it.
 *
 * ⚠️ MEASURED, BECAUSE THE FAMILY IS NOT THE SOURCE. Across the 344 evidence records on one live
 * board: 205 sec.gov, 1 disclosures-clerk.house.gov, 1 efdsearch.senate.gov and 1 prnewswire.com.
 * Labelling by family would have put "SEC filing" on a press release and on two congressional
 * disclosures, which is a false citation on a surface whose whole promise is that the reader can go
 * and check. The host is the only thing that knows.
 */
export function sourceLabel(url) {
  let host = '';
  try { host = new URL(String(url)).hostname.toLowerCase(); } catch { return null; }
  if (host === 'sec.gov' || host.endsWith('.sec.gov')) return 'SEC filing';
  if (host.endsWith('house.gov') || host.endsWith('senate.gov')) return 'Congressional disclosure';
  return 'Source';
}

/**
 * The primary sources a row can hand the reader, from the evidence records the board already holds.
 *
 * ⚠️ NO QUERY, AND NO ACCESSION LOOKUP. The first version of this resolved each family's cited
 * accession against eightk_filings and insider_trades to find a URL — a database round trip on a
 * read path, for a URL the published row was already carrying on every evidence record
 * (`row.families[family][].url`, 208 of 344 records on a live board). Reusing what the board
 * publishes removes a query, a module and a failure mode.
 *
 * One link per KIND. Four undifferentiated "SEC filing" links are not four sources, and they are
 * the same mistake as counting four filings from one family as four sources.
 */
export function primarySources(row, { max = 3 } = {}) {
  const groups = row?.families && !Array.isArray(row.families) ? Object.values(row.families) : [];
  const out = [];
  for (const list of groups) {
    for (const ev of (list || [])) {
      const label = ev?.url ? sourceLabel(ev.url) : null;
      if (!label || out.some((l) => l.label === label)) continue;
      out.push({ label, url: ev.url });
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** A family's contribution, flattened for display. Never invents a state it was not given. */
const contributor = (f) => ({
  family: f.family,
  label: f.label,
  state: f.state,
  trend: f.trend ?? null,
  descriptor: f.descriptor ?? null,
  count: f.evidenceCount ?? 0,
  reason: (f.reasons || [])[0] ?? null,
});

/**
 * ⚠️ A GAP IS A NAMED FAMILY AND A REASON, NEVER A SILENCE. "Congress: no disclosures in window"
 * and "Congress sold" are different facts; a reader who is not told the first will assume the
 * second is covered by the headline.
 */
const gap = (f) => ({ family: f.family, label: f.label, reason: f.inactiveReason || 'no qualifying evidence' });

/** Families whose evidence is newer or stronger than it was. Descriptive, not a score. */
const CHANGE_TRENDS = new Set(['NEW', 'STRENGTHENING', 'WEAKENING']);

/**
 * One cross-source row from one published Consensus row.
 *
 * @param {object} row       a published board row: { ticker, canonical, ... }
 * @param {object} [extras]  { relVol, relVolSession, changePct, priceSession, links }
 */
export function crossSourceRow(row, extras = {}) {
  const k = row?.canonical;
  if (!k || !row?.ticker) return null;
  const families = Array.isArray(k.families) ? k.families : [];
  // Structure is price behaviour, not a disclosure. It is reported on its own axis (market
  // confirmation) and must never be counted as one of the independent sources.
  const disclosure = families.filter((f) => f.family !== 'structure');

  return {
    ticker: row.ticker,
    state: k.state,
    stateLabel: k.stateLabel,
    confidence: k.confidence,
    why: k.why,
    activeFamilies: k.coverage?.active ?? 0,
    totalFamilies: k.coverage?.total ?? 0,

    // WHERE THE EVIDENCE AGREES / DISAGREES — the engine's own synthesis, not a recount.
    agree: (k.drivers || []).map(contributor),
    disagree: (k.opposition || []).map(contributor),
    minor: (k.minorContrary || []).map(contributor),
    mixed: (k.mixedFamilies || []).map(contributor),

    // WHAT IS MISSING.
    gaps: disclosure.filter((f) => !f.active).map(gap),

    // WHAT CHANGED. The family's own trend word, carried through; STABLE says nothing and is
    // omitted rather than rendered as "unchanged" on every row.
    changes: disclosure.filter((f) => f.active && CHANGE_TRENDS.has(f.trend))
      .map((f) => ({ family: f.family, label: f.label, trend: f.trend, descriptor: f.descriptor ?? null })),

    // BOTH CLOCKS, where the family holds both. A 13F quarter end and its disclosure date are
    // months apart; printing one of them makes a stale holding look like today's trade.
    // ⚠️ THE KEYS ARE THE FAMILIES' OWN. institutions reports quarterEnd/disclosedAt, congress
    // reports latestTransaction/latestDisclosure; a clock is published only where the family gave
    // BOTH dates and they differ, because printing "traded Nov 9 · disclosed Nov 9" is noise and
    // printing one of two is the misstatement this rule exists to prevent.
    clocks: disclosure
      .filter((f) => f.active)
      .map((f) => ({
        family: f.family,
        label: f.label,
        event: f.dates?.quarterEnd ?? f.dates?.latestTransaction ?? null,
        disclosed: f.dates?.disclosedAt ?? f.dates?.latestDisclosure ?? f.dates?.latestFiling ?? null,
      }))
      .filter((c) => c.event && c.disclosed && String(c.event).slice(0, 10) !== String(c.disclosed).slice(0, 10)),

    // ⚠️ THE 13F COVERAGE GAP TRAVELS WITH THE FAMILY THAT HAS IT. An institutional reading drawn
    // from a quarter that is 29% ingested is still a real reading of the managers who reported, and
    // it must say so on the row rather than in a footer nobody reaches.
    institutionsCoverage: disclosure.find((f) => f.family === 'institutions' && f.active)?.coverage ?? null,

    market: k.market?.confirmation ?? null,
    marketText: k.market?.text ?? null,

    relVol: num(extras.relVol),
    relVolSession: extras.relVolSession ?? null,
    changePct: num(extras.changePct),
    priceSession: extras.priceSession ?? null,
    links: primarySources(row),
    evidenceUrl: `/ticker/${encodeURIComponent(row.ticker)}`,
  };
}

/**
 * THE VIEWS.
 *
 * Each one is a predicate and an ordering over cross-source rows, plus the sentence that says why a
 * row is on it. `reason` is written per row so "why is this here?" is answerable without reading
 * this file.
 */
export const CROSS_VIEWS = Object.freeze([
  {
    id: 'agree',
    label: 'Independent sources agree',
    blurb: 'Two or more different kinds of disclosure pointing the same way. Agreement between '
      + 'sources is not a forecast — it is a statement about the evidence that exists.',
    qualifies: (r) => ALIGNED.has(r.state) && r.agree.length >= MIN_AGREEING_FAMILIES,
    reason: (r) => `${nameList(r.agree.map((f) => f.label))} point the same way`,
    rank: (a, b) => b.agree.length - a.agree.length
      || (CONF_RANK[b.confidence] ?? 0) - (CONF_RANK[a.confidence] ?? 0)
      || b.activeFamilies - a.activeFamilies,
  },
  {
    id: 'disagree',
    label: 'Independent sources disagree',
    blurb: 'One kind of disclosure pointing against another. The disagreement is the finding; '
      + 'neither side is treated as the answer.',
    qualifies: (r) => CONFLICTED.has(r.state) && r.agree.length > 0 && r.disagree.length > 0,
    reason: (r) => `${nameList(r.agree.map((f) => f.label))} against ${nameList(r.disagree.map((f) => f.label))}`,
    rank: (a, b) => (CONF_RANK[b.confidence] ?? 0) - (CONF_RANK[a.confidence] ?? 0)
      || b.activeFamilies - a.activeFamilies
      || (b.disagree.length + b.agree.length) - (a.disagree.length + a.agree.length),
  },
  {
    id: 'multi',
    label: 'Several sources active at once',
    blurb: 'Three or more independent kinds of disclosure holding current evidence — whether or '
      + 'not they agree. The most heavily documented names, not the most bullish.',
    qualifies: (r) => r.activeFamilies >= MULTI_SOURCE_FAMILIES,
    reason: (r) => `${r.activeFamilies} of ${r.totalFamilies} independent sources hold current evidence`,
    rank: (a, b) => b.activeFamilies - a.activeFamilies
      || (CONF_RANK[b.confidence] ?? 0) - (CONF_RANK[a.confidence] ?? 0),
  },
  {
    id: 'new',
    label: 'Newly disclosed',
    blurb: 'A source that had nothing to say and now does. Timing comes from the disclosure, '
      + 'never from the price.',
    qualifies: (r) => r.changes.some((c) => c.trend === 'NEW'),
    reason: (r) => `${nameList(r.changes.filter((c) => c.trend === 'NEW').map((c) => c.label))} disclosed evidence that was not there before`,
    rank: (a, b) => b.changes.filter((c) => c.trend === 'NEW').length - a.changes.filter((c) => c.trend === 'NEW').length
      || b.activeFamilies - a.activeFamilies,
  },
  {
    id: 'insider',
    label: 'Insider accumulation',
    blurb: 'Company insiders buying on Form 4. Relative volume on the last completed session is '
      + 'shown where our daily data covers it, and orders the view — it is not a filter, because '
      + 'gating on it would empty the board rather than report what we hold.',
    qualifies: (r) => r.agree.concat(r.mixed, r.minor, r.disagree)
      .some((f) => f.family === 'insiders' && f.state === 'POSITIVE'),
    reason: (r) => {
      const f = r.agree.concat(r.mixed, r.minor, r.disagree).find((x) => x.family === 'insiders');
      const vol = r.relVol != null && r.relVol >= UNUSUAL_RELVOL
        ? ` · ${r.relVol.toFixed(1)}x average volume${r.relVolSession ? ` on ${r.relVolSession}` : ''}` : '';
      return `${f?.reason || 'insider buying on Form 4'}${vol}`;
    },
    rank: (a, b) => (b.relVol ?? 0) - (a.relVol ?? 0) || b.activeFamilies - a.activeFamilies,
  },
  {
    id: 'institutional',
    label: 'Institutional accumulation with a material filing',
    blurb: 'Managers who reported for both quarters net adding, alongside a current SEC event. '
      + 'A 13F position is a quarter old before anyone sees it, and the quarter is still arriving — '
      + 'both are stated on the row.',
    qualifies: (r) => r.agree.concat(r.mixed, r.minor, r.disagree)
      .some((f) => f.family === 'institutions' && f.state === 'POSITIVE')
      && r.agree.concat(r.mixed, r.minor, r.disagree).some((f) => f.family === 'catalysts'),
    reason: (r) => {
      const inst = r.agree.concat(r.mixed, r.minor, r.disagree).find((x) => x.family === 'institutions');
      const cat = r.agree.concat(r.mixed, r.minor, r.disagree).find((x) => x.family === 'catalysts');
      return [inst?.reason, cat?.reason].filter(Boolean).join(' · ');
    },
    rank: (a, b) => (CONF_RANK[b.confidence] ?? 0) - (CONF_RANK[a.confidence] ?? 0)
      || b.activeFamilies - a.activeFamilies,
  },
]);

export const CROSS_VIEW_IDS = Object.freeze(CROSS_VIEWS.map((v) => v.id));

/** One view, built from already-prepared cross-source rows. */
export function buildCrossView(id, rows, { limit = 15 } = {}) {
  const view = CROSS_VIEWS.find((v) => v.id === id);
  if (!view) return null;
  const all = (rows || []).filter(Boolean);
  const kept = all.filter(view.qualifies).sort(view.rank).slice(0, Math.max(1, limit));
  return {
    view: id,
    label: view.label,
    blurb: view.blurb,
    // ⚠️ THE COUNT BEFORE THE CAP, so "15 shown of 49" is visible rather than implying 15 exist.
    matched: all.filter(view.qualifies).length,
    considered: all.length,
    rows: kept.map((r) => ({ ...r, reason: view.reason(r) })),
  };
}

/** Every view, from one pass over the rows. */
export function buildCrossViews(rows, { limit = 15 } = {}) {
  const out = {};
  for (const v of CROSS_VIEWS) out[v.id] = buildCrossView(v.id, rows, { limit });
  return out;
}
