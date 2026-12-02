// ── DID THE NAMES WITH A CATALYST ACTUALLY MOVE? ───────────────────────────
//
// /markets and /heatmap read the same completed-session board, so the first draft of this work
// risked publishing the same sector table twice under two URLs — which is not more research, it is
// the same research competing with itself in a search index. This file is the answer to that: the
// one question /markets can ask that no other room can, because it is the only page holding BOTH
// the catalyst snapshot and the board.
//
//   "The insiders bought. Congress disclosed. An 8-K landed. Did the stock do anything?"
//
// Nobody publishes that join, including us until now — the catalyst board had no returns in it and
// the heatmap had no catalysts in it. It is also the honest version of a question the product's
// whole premise invites, and the honest answer is frequently "no", which is exactly why it is
// worth printing rather than implying.
//
// ── FIVE RULES, AND EACH ONE IS A CLAIM THIS FILE REFUSES TO MAKE ──────────
//
//   1. A RETURN IS NEVER INVENTED. A catalyst name that is not on the board — many are small
//      companies outside the top 500 — carries pct: null, and the table says so. Missing is not
//      zero, and "unchanged" is a measurement nobody took here.
//
//   2. THE EVIDENCE IS NAMED, NOT SCORED. There is no composite, no weighting and no 0-100. Each
//      row says which disclosure put the company on the list, by whom, and on what date.
//      Manufacturing a conviction number out of a filing and a percentage is precisely the defect
//      the standing rules in this repo exist to forbid.
//
//   3. CO-MOVEMENT IS NOT CAUSATION, AND THE PROSE MUST NOT DRIFT INTO IMPLYING IT. A row pairs a
//      disclosure with a return measured over a window that may not even contain it. The column is
//      headed with the session it measures and the evidence carries its own date, so a reader can
//      see both clocks; nothing here says the filing moved the stock.
//
//   4. A SALE IS REPORTED AS A SALE. Congressional disclosures and Form 4 filings run both ways.
//      Taking the absolute value of anything, or quietly dropping the direction, would turn a
//      disposal into a bullish signal — the same class of error as calling a market-cap leader a
//      top gainer.
//
//   5. THE DATE ON A ROW IS THE DATE THAT SOURCE PUBLISHES, NOT A CONVENIENT ONE. Congressional
//      rows carry the DISCLOSURE date, because a member's trade is not public — and not actionable
//      — until it is disclosed, often 30 to 45 days later. Form 4 rows carry the filing date. The
//      snapshot cron already settled this; this file must not re-decide it.

/** Strongest evidence first. A ticker is listed once, under the best reason it earned. */
const RANK = { catalyst: 0, insider: 1, congress: 2, headline: 3 };

const fin = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const sym = (t) => {
  const s = String(t ?? '').trim().toUpperCase();
  // The snapshot cron already drops unlisted issuers through isRenderableTicker, but a blank or a
  // literal "NONE" reaching a /ticker/ href would publish a link to a page that cannot exist.
  if (!s || s === 'NONE' || s === '?' || s === '-') return null;
  return s;
};

const day = (v) => {
  if (v == null || v === '') return null;
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

/** The dollar formatting the snapshot itself uses, so the two surfaces cannot read differently. */
function usd(n) {
  const v = fin(n);
  if (v === null || v === 0) return null;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toLocaleString('en-US')}`;
}

/**
 * Every ticker in the catalyst snapshot, with the evidence that put it there.
 *
 * One entry per symbol. `kind` is the strongest evidence class present and `sources` counts how
 * many distinct classes named it — which is the only "multiple catalysts" claim made anywhere
 * here, and it is a count of disclosures rather than a score derived from them.
 *
 * @param {{catalysts?: object[], insiders?: object[], congress?: object[], stories?: object[]}} snap
 * @returns {Map<string, {ticker: string, kind: string, what: string, who: string|null,
 *   date: string|null, detail: string|null, sources: number}>}
 */
export function catalystEvidence(snap) {
  const best = new Map();
  // Tracked beside the rows rather than on them, so no field has to be deleted on the way out and
  // the returned objects are exactly what they claim to be.
  const kinds = new Map();

  const add = (ticker, kind, rec) => {
    const t = sym(ticker);
    if (!t) return;
    if (!kinds.has(t)) kinds.set(t, new Set());
    kinds.get(t).add(kind);
    const prev = best.get(t);
    // Rule 2: the strongest class describes the row, and the weaker ones still count toward it.
    if (!prev || RANK[kind] < RANK[prev.kind]) best.set(t, { ticker: t, kind, ...rec });
  };

  for (const c of snap?.catalysts || []) {
    add(c?.sym, 'catalyst', {
      what: c?.label || 'Catalyst',
      who: c?.line || null,
      date: day(c?.date),
      detail: c?.value || null,
    });
  }
  // ⚠️ BUYS ONLY, AND BECAUSE THE PANEL BESIDE IT IS HEADED "OPEN-MARKET INSIDER BUYS" — not
  // because a sale is less interesting. MarketsClient applies the identical filter; if these two
  // ever disagree the page will list a name in one panel and describe it differently in the other.
  for (const i of snap?.insiders || []) {
    if (i?.action !== 'BUY') continue;
    add(i?.ticker, 'insider', {
      what: 'Open-market insider buy',
      who: [i?.executive, i?.title].filter(Boolean).join(', ') || 'Insider',
      date: day(i?.filingDate),
      detail: usd(i?.totalValue),
    });
  }
  for (const p of snap?.congress || []) {
    const action = String(p?.action || '').toUpperCase();
    add(p?.ticker, 'congress', {
      // Rule 4 — the direction is in the words, never implied by inclusion alone.
      what: action === 'BUY' ? 'Congressional purchase'
        : action === 'SELL' ? 'Congressional sale' : 'Congressional trade',
      who: [p?.representative, p?.party && p?.state ? `${p.party}-${p.state}` : null]
        .filter(Boolean).join(' · ') || null,
      // Rule 5 — disclosure, not transaction.
      date: day(p?.disclosureDate),
      detail: p?.amountRange || null,
    });
  }
  for (const s of snap?.stories || []) {
    if (!s?.ticker) continue;
    add(s.ticker, 'headline', {
      what: 'In the headlines',
      who: s?.source || null,
      date: day(s?.published),
      detail: null,
    });
  }

  const out = new Map();
  for (const [t, row] of best) out.set(t, { ...row, sources: kinds.get(t).size });
  return out;
}

/**
 * Join the catalyst snapshot to the completed-session board.
 *
 * @param {object} snap the pit_snapshot shape readMarketsRoom returns
 * @param {Record<string, {pct?: number|null, company?: string|null, sector?: string|null,
 *   marketCap?: number|null}>} returns ticker → completed-session return, from the board
 * @param {{limit?: number}} opts
 * @returns {{rows: object[], total: number, measured: number, unmeasured: number,
 *   advancing: number, declining: number}}
 */
export function catalystMoves(snap, returns, { limit = 14 } = {}) {
  const ev = catalystEvidence(snap);
  const rows = [];
  for (const e of ev.values()) {
    const r = returns?.[e.ticker] || null;
    rows.push({
      ...e,
      // Rule 1 — absent means absent.
      pct: r ? fin(r.pct) : null,
      company: r?.company ?? null,
      sector: r?.sector ?? null,
      marketCap: r ? fin(r.marketCap) : null,
      onBoard: !!r,
    });
  }

  // Measured rows first, best return to worst, then the unmeasured alphabetically — so the order is
  // stable and "not in the measured universe" reads as one block rather than a scatter of blanks.
  rows.sort((a, b) => {
    const am = a.pct !== null;
    const bm = b.pct !== null;
    if (am !== bm) return am ? -1 : 1;
    if (am) return b.pct - a.pct || a.ticker.localeCompare(b.ticker);
    return a.ticker.localeCompare(b.ticker);
  });

  const kept = rows.slice(0, Math.max(0, limit));
  const measured = kept.filter((r) => r.pct !== null);
  // ── ⚠️ THERE ARE TWO WAYS TO HAVE NO RETURN AND THEY ARE NOT THE SAME FACT ─────────────────
  //
  // The first version of this file counted one bucket called "unmeasured" and the page's own
  // prerendered output caught it: BRK.B and LRCX were shown with a company and a sector — proving
  // they are ON the board — beside a cell reading "not measured" whose tooltip said "outside the
  // measured top-500 universe". Both statements were in the same row and only one could be true.
  //
  //   offBoard          the company is outside the top-500 universe. We never measured it.
  //   unmeasuredOnBoard it IS in the universe and this session produced no honest return for it —
  //                     a missing or ineligible baseline close, which heatmap-window.mjs refuses to
  //                     interpolate rather than manufacture a percentage.
  //
  // Collapsing them publishes a false reason for a true blank, which is the same class of defect as
  // reading a missing value as a zero. Each gets its own count and its own cell text.
  const unmeasuredOnBoard = kept.filter((r) => r.onBoard && r.pct === null).length;
  const offBoard = kept.filter((r) => !r.onBoard).length;
  // ⚠️ EVERY COUNT IS OVER THE ROWS ACTUALLY SHOWN, AND `total` IS THEIR NUMBER RATHER THAN THE
  // BOARD'S. Mixing the two would produce "of the 20 companies on the board, 8 are in the universe"
  // while the table lists fourteen — a sentence whose subject and predicate count different sets.
  // The sort puts measured rows first, so a truncated set is also a BIASED one; boardTotal is
  // carried separately so the caller can say how many were held back instead of implying none were.
  return {
    rows: kept,
    total: kept.length,
    boardTotal: rows.length,
    inUniverse: kept.filter((r) => r.onBoard).length,
    measured: measured.length,
    unmeasuredOnBoard,
    offBoard,
    advancing: measured.filter((r) => r.pct > 0).length,
    declining: measured.filter((r) => r.pct < 0).length,
  };
}

/**
 * One factual sentence about the join, or null.
 *
 * ⚠️ IT COUNTS AND IT DOES NOT EXPLAIN. Rule 3: no "catalysts drove", no "suggests", no outlook.
 * Returns null rather than a sentence when too little was measured to count anything, because
 * "1 of 1 advanced" is a statistic in the shape of a finding.
 */
export function movesNarrative(join, { asOf } = {}) {
  if (!join || join.measured < 3) return null;
  const when = asOf ? ` in the ${asOf} session` : '';
  const flat = join.measured - join.advancing - join.declining;
  const parts = [`${join.advancing} advanced`, `${join.declining} declined`];
  if (flat > 0) parts.push(`${flat} finished unchanged`);
  // ⚠️ THREE BUCKETS, NOT TWO, AND THE FIRST DRAFT OF THIS SENTENCE WAS FACTUALLY WRONG BECAUSE IT
  // HAD TWO. It read "4 are in the top-500 universe these returns are measured against" on a board
  // where six were in that universe — two of them simply had no eligible baseline close. The
  // sentence attributed a data gap of ours to a universe boundary, which is the "never describe an
  // ingestion gap as an external gap" rule arriving by a side door.
  const held = (join.boardTotal ?? join.total) - join.total;
  const scope = held > 0
    ? `Of the ${join.total} companies shown from today's catalyst board of ${join.boardTotal}`
    : `Of the ${join.total} companies on today's catalyst board`;
  let s = `${scope}, ${join.inUniverse} are in the `
    + `top-500 universe these returns are measured against`;
  if (join.unmeasuredOnBoard > 0) {
    s += `, and ${join.measured} of those produced a measurable return this session: `
      + `${parts.join(', ')}${when}. The remaining ${join.unmeasuredOnBoard} had no eligible `
      + 'baseline close, so no percentage is published for them rather than a zero';
  } else {
    s += `: ${parts.join(', ')}${when}`;
  }
  if (join.offBoard > 0) {
    s += `. ${join.offBoard} fall outside that universe and are not measured here at all`;
  }
  return `${s}. A disclosure and a return are separate facts measured over separate windows; this `
    + 'table places them side by side and draws no causal link between them.';
}
