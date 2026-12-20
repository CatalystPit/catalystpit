// EVIDENCE MARKERS — placing canonical evidence on the price series. PURE: no DB, no React, no lwc.
//
// The chart shows WHEN PUBLIC EVIDENCE ENTERED THE MARKET, against the price that followed. This
// file decides where each marker sits and what it looks like; it decides NOTHING about what the
// evidence means. Materiality, direction, quality, dedupe and noise suppression all arrive already
// settled from src/lib/evidence/* — if the chart re-derived any of them, the timeline and What
// Changed would be two opinions about the same filing, which is the exact failure the single
// engine exists to prevent.
//
// ── PLACEMENT IS A POINT-IN-TIME CLAIM ──────────────────────────────────────
//
// A marker on a candle asserts "the market could act on this here". So placement uses publicTime,
// always, and never the underlying economic date:
//
//   Congress   the DISCLOSURE date. Placing a congressional purchase on its transaction date draws
//              it on a candle from up to 289 days earlier (a real lag in our data) — a picture of
//              information nobody outside Congress had, which is unbacktestable by construction.
//   13F        the FILING date. Quarter end is months earlier; a marker there claims the market
//              knew a position while it was still being accumulated.
//   Form 4     the filing date, not the transaction date.
//   8-K/Wire   the filing / source publication timestamp.
//
// The engine already enforces publicTime >= eventTime and quarantines violations, so this file can
// trust publicTime — but it reads ONLY publicTime, so a regression upstream cannot silently move a
// marker onto the wrong candle.
//
// ── SNAPPING ────────────────────────────────────────────────────────────────
//
// Evidence lands on the FIRST BAR AT OR AFTER it became public. An 8-K filed 6pm Friday belongs on
// Monday's candle, because Monday is the first session in which anyone could trade it. Snapping
// backwards to Friday would put the marker on a session that closed before the filing existed.

// ⚠️ THE CANONICAL ATTENTION TAG, IMPORTED RATHER THAN RESTATED. Consensus already decided which
// single disclosures are big enough to stand alone, with stated thresholds and a version string.
// The chart asks it; it does not hold an opinion of its own about what is significant.
import { highSignificance, roleWord } from '../consensus/high-significance.mjs';
import { congressLabelMode } from './evidence-visibility.mjs';

// ── family appearance ────────────────────────────────────────────────────────
// Concrete hex, never `var(--cp-*)`: these are painted on a canvas, which cannot resolve CSS
// variables and silently drops the marker. chart-theme.mjs documents the same trap.
//
// Colours are the design system's own (cp-shared.jsx), brightened for the dark canvas the same way
// greenOnDark is.
const LIGHT = {
  catalyst: '#1A3A78',      // C.blue
  insiderBuy: '#1E5C38',    // C.green
  insiderSell: '#A83030',   // C.red
  congress: '#5A2A98',      // TAG.AI purple — distinct from price up/down
  institution: '#7A5818',   // C.gold
  market: '#5A6458',        // C.muted
};
const DARK = {
  catalyst: '#6FA8FF',
  insiderBuy: '#4FB37C',
  insiderSell: '#E06A6A',
  congress: '#C08CE0',
  institution: '#E0B84A',
  market: '#9AA398',
};

export const markerPalette = (theme) => (theme === 'dark' ? DARK : LIGHT);

// Type identifies the transaction; a contradictory direction is not a buy or a sell.
// Direction-only fallback supports family-style previews, not labelled transactions.
function insiderSide(ev) {
  if (ev?.family !== 'insider') return null;
  const type = String(ev.type || '').toLowerCase();
  const side = /(?:^|_)buy$/.test(type) ? 'buy' : /(?:^|_)sell$/.test(type) ? 'sell' : null;
  if (!type) return ev.direction === 'positive' ? 'buy' : ev.direction === 'negative' ? 'sell' : null;
  if (!side || (side === 'buy' && ev.direction === 'negative') ||
      (side === 'sell' && ev.direction === 'positive')) return null;
  return side;
}

/**
 * Shape and side per family.
 *
 * Side encodes DIRECTION where a family has one, so a column of arrows reads as buying pressure
 * without the viewer decoding colours. Families without an inherent direction sit above the bar as
 * neutral pins. Shapes stay distinguishable at 1:1 — the chart is dense already.
 */
export function markerStyleFor(ev, pal) {
  switch (ev.family) {
    case 'insider': {
      const side = insiderSide(ev);
      if (!side) return { position: 'aboveBar', shape: 'circle', color: pal.market };
      const sell = side === 'sell';
      return {
        position: sell ? 'aboveBar' : 'belowBar',
        shape: sell ? 'arrowDown' : 'arrowUp',
        color: sell ? pal.insiderSell : pal.insiderBuy,
      };
    }
    case 'catalyst':
      return { position: 'aboveBar', shape: 'square', color: pal.catalyst };
    case 'congress':
      return { position: 'aboveBar', shape: 'circle', color: pal.congress };
    case 'institution':
      return { position: 'belowBar', shape: 'circle', color: pal.institution };
    default:
      return { position: 'aboveBar', shape: 'square', color: pal.market };
  }
}

// One legend authority shared with the chart's real marker styling. The legend
// describes evidence categories, not a claim that institutions traded on the
// filing date. Planned sales still use the same red arrow as other sales.
export function evidenceMarkerLegend(theme) {
  const pal = markerPalette(theme);
  return [
    { key: 'insider-sell', label: 'Insider sells', detail: 'Reported insider sales, including planned sales', event: { family: 'insider', type: 'insider_discretionary_sell', direction: 'negative' } },
    { key: 'congress', label: 'Congress trades', detail: 'Congressional trade disclosures', event: { family: 'congress' } },
    { key: 'insider-buy', label: 'Insider buys', detail: 'Reported insider purchases', event: { family: 'insider', type: 'insider_buy', direction: 'positive' } },
    { key: 'institution', label: 'Institutions', detail: 'Institutional holdings disclosures (13F)', event: { family: 'institution' } },
    { key: 'catalyst', label: 'Filings / catalysts', detail: 'Material filings and catalyst evidence', event: { family: 'catalyst' } },
  ].map(({ event, ...item }) => ({ ...item, ...markerStyleFor(event, pal) }));
}

// Reserve space for the existing labelled toolbar (including Compare) before
// committing the legend to its row. Narrower charts get a separate wrapping
// legend, not clipped controls or overlapping price candles.
export function evidenceLegendInline(width, labelledCost) {
  return Number.isFinite(width) && Number.isFinite(labelledCost) && width >= labelledCost + 88 + 520;
}

// ── snapping ─────────────────────────────────────────────────────────────────

const epoch = (v) => {
  if (v == null || v === '') return null;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

/** A bar's `time` as epoch ms. Daily bars are 'YYYY-MM-DD'; intraday bars are UNIX seconds. */
export function barEpoch(time) {
  if (typeof time === 'number') return time * 1000;
  const t = Date.parse(`${time}T00:00:00Z`);
  return Number.isFinite(t) ? t : null;
}

/**
 * The bar an evidence item attaches to, or null when it cannot be placed.
 *
 * Returns the bar's own `time` value — in the series' domain, which is what Lightweight Charts
 * requires. A marker whose time is not a real data point is dropped by the library without warning,
 * so this never invents one.
 *
 * Out-of-range evidence yields null rather than being clamped to an end: clamping would pile every
 * older filing onto the first visible candle and assert they all became public that morning.
 */
export function snapToBar(publicTime, bars) {
  const t = epoch(publicTime);
  if (t == null || !Array.isArray(bars) || !bars.length) return null;

  const first = barEpoch(bars[0].time);
  const last = barEpoch(bars[bars.length - 1].time);
  if (first == null || last == null) return null;

  // Daily bars are dated midnight UTC, so a filing at any hour of the last session still belongs on
  // it. Without this, everything published after midnight on the final bar falls off the chart.
  const lastBarEnd = typeof bars[bars.length - 1].time === 'number' ? last : last + 86_400_000 - 1;
  if (t > lastBarEnd) return null;                 // published after the series ends
  if (t < first) return null;                      // published before the series starts

  // First bar at or after the moment it became public. Binary search: a 5Y daily series is ~1,250
  // bars and a ticker can carry hundreds of filings, so a linear scan per item is a needless O(n·m).
  let lo = 0, hi = bars.length - 1, ans = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const bt = barEpoch(bars[mid].time);
    // A daily bar covers its whole day, so anything published during that day belongs to it.
    const end = typeof bars[mid].time === 'number' ? bt : bt + 86_400_000 - 1;
    if (end >= t) { ans = mid; hi = mid - 1; } else { lo = mid + 1; }
  }
  return bars[ans].time;
}

// ── grouping ─────────────────────────────────────────────────────────────────

/** Same bar + same family/insider side collapses to one marker. The key is stable and sortable. */
export const groupKey = (time, family) => `${typeof time === 'number' ? time : String(time)}|${family}`;

/**
 * How many markers a chart can carry before it stops being readable.
 *
 * When there are more groups than this, the LOWEST-MATERIALITY groups are dropped — materiality
 * being the engine's existing number, not a new one invented here. Nothing is hidden silently: the
 * caller is told how many were dropped so the UI can say so.
 */
export const MAX_MARKERS = 60;

// ── hierarchy ────────────────────────────────────────────────────────────────
//
// ⚠️ TWO TIERS, AND THE LINE BETWEEN THEM IS NOT DRAWN HERE.
//
// A CEO's $10.0M open-market purchase was rendering as the same 1px arrow as a quarterly 13F
// breadth change — present, correctly placed, and impossible to notice without already knowing
// where to look. The fix is a hierarchy; the risk is that "important" becomes a number invented by
// the chart, which would make the canvas a second opinion about significance.
//
// So the promotion is decided by highSignificance() — the EXISTING canonical attention tag, with
// its own stated thresholds ($500K by a lead role, $1M by any insider, $1M across a cluster, a
// congressional band floor of $500K, a catalyst the engine already calls exceptional, an
// institutional change its own history calls unusual). This file asks that function a yes/no
// question and draws the answer. It sets no threshold of its own.
//
// Size still comes from canonical highSignificance, not a newly invented sell threshold.
// Every visible insider arrow now carries its transaction label, independently of prominence.

/** Marker sizes, in Lightweight Charts' own units. */
export const TIER_SIZE = Object.freeze({ routine: 1, prominent: 2.6 });

/** 'prominent' when the canonical attention tag fires for this group, else 'routine'. */
export function tierFor(items) {
  try { return highSignificance(Array.isArray(items) ? items : [items]).high ? 'prominent' : 'routine'; }
  catch { return 'routine'; }   // an unreadable record draws as ordinary, never as loud
}

// Positive integral counts only. The facts builder supplies counts of reported
// entries, which need not be the number of individual market executions.
function positiveCount(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

/** Explicit count for the evidence popup, separate from the number of people. */
export function insiderEntryDetail(ev) {
  const side = insiderSide(ev);
  const count = positiveCount(ev?.facts?.transactions);
  if (!side || count <= 1) return null;
  return `${count} reported ${side === 'buy' ? 'purchase' : 'sale'} entries`;
}

/**
 * Every insider arrow says what it represents. A group never attributes several
 * records' value to one named role, and an absent/withheld amount stays absent.
 * The engine's own totalValueLabel is never recomputed here.
 */
// Distinguish prearranged sales on the chart without implying a discretionary decision.
function salePlan(ev) {
  if (ev?.type === 'insider_planned_sell' || ev?.facts?.salePlan === 'planned') return 'planned';
  if (ev?.type === 'insider_unknown_sell' || ev?.facts?.salePlan === 'unknown') return 'unknown';
  return 'discretionary';
}

function congressMarkerLabel(list) {
  if (!list.length) return '';
  const sides = new Set(list.map(e => e.facts?.disclosedSide));
  const side = sides.has('unknown') || sides.has(undefined) ? 'TRADE'
    : sides.has('mixed') || (sides.has('buy') && sides.has('sell')) ? 'BUY/SELL'
    : sides.has('buy') ? 'BUY' : sides.has('sell') ? 'SELL' : 'TRADE';
  // A name must be proven for every disclosure in this marker, never just the first.
  const names = new Set(list.map(e => e.facts?.members === 1 ? e.facts?.labelRepresentative : null));
  if (names.size === 1 && !names.has(null) && !names.has(undefined) && !names.has('')) {
    return `${[...names][0]} ${side}`;
  }
  if (list.length === 1 && positiveCount(list[0].facts?.members) > 1) {
    return `${list[0].facts.members} MEMBERS ${side}`;
  }
  return `CONGRESS ${side}${list.length > 1 ? ` (${list.length} EVENTS)` : ''}`;
}

export function markerLabelFor(items) {
  const events = Array.isArray(items) ? items : [items];
  const list = events.filter(e => e?.family === 'insider');
  if (!list.length) return congressMarkerLabel(events.filter(e => e?.family === 'congress'));
  const sides = new Set(list.map(insiderSide));
  if (sides.size !== 1 || sides.has(null)) return 'INSIDER ACTIVITY';
  const side = [...sides][0].toUpperCase();
  const plan = side === 'SELL' ? salePlan(list[0]) : null;
  const verb = plan === 'planned' ? 'PLANNED SELL' : plan === 'unknown' ? 'SELL (PLAN UNKNOWN)' : side;
  // Several distinct evidence records sharing one candle do not prove a unique
  // people count. State the number of records, not an ambiguous multiplier.
  if (list.length > 1) return `INSIDER ${verb}${plan === 'unknown' ? '' : 'S'} (${list.length} EVENTS)`;
  const f = list[0].facts || {};
  const value = f.totalValueLabel ? ' ' + f.totalValueLabel : '';
  const transactions = positiveCount(f.transactions);
  const people = positiveCount(side === 'BUY' ? f.buyers : f.sellers);
  // Use the same count of reporting people the evidence popup reads. A person
  // can report several trade rows; never turn those rows into extra insiders.
  if (people > 1) return `${people} INSIDERS ${verb}${value}`;
  if (transactions > 1) {
    if (people === 1) {
      const role = ['CEO', 'CFO', 'President'].includes(f.singleReportingRole)
        ? f.singleReportingRole.toUpperCase() : 'INSIDER';
      return `${role} ${verb}${value}`;
    }
    return `INSIDER ${verb}${plan === 'unknown' ? '' : 'S'} (${transactions} ENTRIES)${value}`;
  }
  const role = roleWord(f.leadRoleTitle || f.title);
  return `${role === 'An officer' ? 'INSIDER' : role.toUpperCase()} ${verb}${value}`;
}

/**
 * Build the marker array and the lookup a tooltip reads.
 *
 * Returns:
 *   markers  in Lightweight Charts v5 shape, ascending by time (the library requires it)
 *   byKey    groupKey -> the evidence behind that marker, so a click shows the real records
 *   placed / unplaced / dropped  counts, so the UI can be honest about what is not shown
 */
export function buildEvidenceMarkers(evidence, bars, { theme = 'light', maxMarkers = MAX_MARKERS } = {}) {
  const pal = markerPalette(theme);
  const list = Array.isArray(evidence) ? evidence : [];
  const groups = new Map();
  let unplaced = 0;

  for (const ev of list) {
    // ⚠️ publicTime ONLY. Never eventTime, referencePeriod, or facts.transactionDate.
    const time = snapToBar(ev?.publicTime, bars);
    if (time == null) { unplaced++; continue; }
    const key = groupKey(time, ev.family === 'insider' ? `insider-${insiderSide(ev) || 'other'}${insiderSide(ev) === 'sell' && salePlan(ev) !== 'discretionary' ? '-' + salePlan(ev) : ''}` : ev.family);
    const g = groups.get(key);
    if (g) {
      g.items.push(ev);
      g.materiality = Math.max(g.materiality, Number(ev.materiality) || 0);
      // A mixed-direction cluster must not masquerade as one-way pressure.
      if (g.direction !== ev.direction) g.direction = 'mixed';
    } else {
      groups.set(key, {
        key, time, family: ev.family, direction: ev.direction,
        materiality: Number(ev.materiality) || 0, items: [ev],
      });
    }
  }

  let kept = [...groups.values()];
  let dropped = 0;
  if (kept.length > maxMarkers) {
    // Deterministic: materiality, then recency, then key — so the same chart never reshuffles.
    kept.sort((a, b) => (b.materiality - a.materiality)
      || (barEpoch(b.time) - barEpoch(a.time))
      || a.key.localeCompare(b.key));
    dropped = kept.length - maxMarkers;
    // A crowded Congress history must not suppress every genuine insider arrow,
    // and vice versa. Preserve the most recent group of each disclosed trade kind.
    const reserved = new Map();
    for (const g of kept) {
      const kind = g.family === 'insider' ? g.key.slice(g.key.lastIndexOf('|') + 1)
        : g.family === 'congress' ? 'congress' : null;
      if (!kind) continue;
      if (!reserved.has(kind) || barEpoch(g.time) > barEpoch(reserved.get(kind).time)) reserved.set(kind, g);
    }
    const mandatory = [...reserved.values()].sort((a, b) => barEpoch(b.time) - barEpoch(a.time) || a.key.localeCompare(b.key)).slice(0, maxMarkers);
    const selected = new Set(mandatory.map(g => g.key));
    // Give actual insider trades a useful share of a crowded chart, not one token
    // arrow surrounded by dozens of disclosures. Unused slots go back to the
    // normal materiality ordering, and no extra marks exceed the same cap.
    const insiderFloor = Math.floor(maxMarkers / 2);
    let insiderCount = mandatory.filter(g => g.family === 'insider').length;
    for (const g of kept) {
      if (mandatory.length >= maxMarkers || insiderCount >= insiderFloor) break;
      if (g.family !== 'insider' || selected.has(g.key)) continue;
      mandatory.push(g); selected.add(g.key); insiderCount++;
    }
    kept = [...mandatory, ...kept.filter(g => !selected.has(g.key)).slice(0, maxMarkers - mandatory.length)];
  }

  kept.sort((a, b) => (barEpoch(a.time) - barEpoch(b.time)) || a.key.localeCompare(b.key));

  // Keep the size hierarchy and all clickable markers. Only purchases and
  // discretionary sales get inline labels. Routine and unknown-plan sales
  // remain red arrows with their existing detailed evidence on hover/click.
  for (const g of kept) {
    g.tier = tierFor(g.items);
    g.label = markerLabelFor(g.items);
    g.popupOnly = g.family === 'insider' && insiderSide(g.items[0]) === 'sell'
      && salePlan(g.items[0]) !== 'discretionary';
  }

  const byKey = new Map();
  const markers = kept.map((g) => {
    byKey.set(g.key, g.items);
    const style = markerStyleFor(
      // A grouped marker with mixed directions gets the neutral treatment of its family.
      g.family !== 'insider' && g.items.length > 1 && g.direction === 'mixed' ? { family: g.family, direction: 'mixed' } : g.items[0],
      pal,
    );
    return {
      time: g.time,
      position: style.position,
      shape: style.shape,
      color: style.color,
      size: TIER_SIZE[g.tier],
      // No inline words or count for routine/unknown-plan sales. The underlying
      // evidence group remains available, including every same-bar disclosure.
      text: g.popupOnly ? '' : g.label || (g.items.length > 1 ? String(g.items.length) : ''),
      // Carried through so a click can find the group without re-deriving the key.
      id: g.key,
    };
  });

  return { markers, byKey, placed: kept.length, unplaced, dropped };
}

// Only directional insider markers use arrowUp/arrowDown. The existing marker
// color, side, date, ID and evidence mapping must never depend on label layout.
const isInsiderArrow = m => m.shape === 'arrowUp' || m.shape === 'arrowDown';
// The stable group key identifies the evidence family regardless of theme.
// Institutional circles and other markers must not acquire Congressional labels.
const isCongressMarker = m => m.shape === 'circle' && String(m.id || '').endsWith('|congress');

// Retain the original canonical value and role/count information.
// The arrow already establishes that it is insider activity, so the generic
// "INSIDER" word is redundant when there is insufficient horizontal room.
function compactArrowText(text) {
  return text.replace(/^INSIDER /, '')
    .replace(/^(\d+) INSIDERS SELL/, '$1 SELLERS')
    .replace(/^(\d+) INSIDERS BUY/, '$1 BUYERS');
}

// Shorten simple, two-part names only. Grouped disclosures and longer names
// retain their canonical wording; never guess an identity or transaction side.
function compactCongressText(text) {
  return text.replace(/^(\p{L})[\p{L}'’.-]* ([\p{L}'’.-]+) (BUY\/SELL|BUY|SELL|TRADE)$/u, '$1. $2 $3');
}

/**
 * Insider purchase/discretionary-sale labels never disappear because of crowding.
 * Planned and unknown-plan arrows arrive with empty text and stay popup-only.
 * Smart Congress labels use spare horizontal space after insider arrows are
 * reserved. All labels retains the previous unrestricted text behavior, while
 * Dots only changes just the text. All modes preserve the marker and popup.
 */
export function layoutMarkerLabels(markers, coordinateForTime, width, mode = 'smart') {
  if (!Array.isArray(markers)) return markers || [];
  const congressMode = congressLabelMode(mode);
  // Dots-only must still take effect before the chart has measured its viewport.
  if (!Number.isFinite(width) || width <= 0) {
    return congressMode === 'dots' ? markers.map(m => isCongressMarker(m) && m.text ? { ...m, text: '' } : m) : markers;
  }
  const box = (x, text) => {
    // A conservative text width plus padding. Do not clamp long words to the
    // viewport: a label wider than the chart simply cannot fit in Smart mode.
    const extent = (text.length * 7 + 14) / 2;
    return { l: x - extent, r: x + extent };
  };
  const candidates = markers.map((m, index) => {
    if (!m.text) return null;
    const congress = isCongressMarker(m);
    if (congress && congressMode === 'dots') return null;
    const x = coordinateForTime(m.time);
    if (!Number.isFinite(x) || x < 0 || x > width) return null;
    return { index, m, x, arrow: isInsiderArrow(m), congress };
  }).filter(Boolean);
  candidates.sort((a, b) => Number(b.arrow || b.congress) - Number(a.arrow || a.congress)
    || Number(b.arrow) - Number(a.arrow)
    || Number(b.m.size || 0) - Number(a.m.size || 0) || b.x - a.x || a.index - b.index);
  const intervals = { aboveBar: [], belowBar: [] };
  const labels = new Map();
  const laneFor = c => intervals[c.m.position] || intervals.aboveBar;
  const fits = (c, rect) => rect.l >= 0 && rect.r <= width
    && !laneFor(c).some(v => v.index !== c.index && rect.l < v.r && rect.r > v.l);
  const reserve = (c, text, rect = box(c.x, text)) => {
    labels.set(c.index, text);
    const lane = laneFor(c);
    const i = lane.findIndex(v => v.index === c.index);
    if (i >= 0) lane[i] = { index: c.index, ...rect };
    else lane.push({ index: c.index, ...rect });
  };

  // Insider labels keep their existing priority, and All mode preserves all
  // visible Congress text. Smart mode does not pre-reserve Congressional text;
  // its labels have to fit beside the already-visible arrows.
  for (const c of candidates.filter(c => c.arrow || (c.congress && congressMode === 'all'))) {
    reserve(c, c.arrow ? compactArrowText(c.m.text) : compactCongressText(c.m.text));
  }
  for (const c of candidates) {
    const rect = box(c.x, c.m.text);
    if (fits(c, rect)) {
      reserve(c, c.m.text, rect);
      continue;
    }
    if (c.congress && congressMode === 'smart') {
      const compact = compactCongressText(c.m.text);
      const compactRect = box(c.x, compact);
      if (fits(c, compactRect)) reserve(c, compact, compactRect);
    }
  }
  return markers.map((m, i) => {
    const text = labels.get(i) ?? '';
    return m.text && text !== m.text ? { ...m, text } : m;
  });
}

/**
 * The evidence behind whichever marker sits on a given bar.
 *
 * The crosshair reports a bar, not a marker, so a hover has to ask "what is on this candle" — every
 * family at once, since two families can share a bar.
 */
export function evidenceAtBar(byKey, time) {
  if (!byKey || time == null) return [];
  const out = [];
  for (const [key, items] of byKey) {
    const t = key.slice(0, key.lastIndexOf('|'));
    if (t === String(time)) out.push(...items);
  }
  return out;
}


