// ── A SHAREABLE URL PER REPORT, SO FACEBOOK HAS SOMETHING TO PREVIEW ───────
//
// ⚠️ THE PROBLEM, EXACTLY AS OBSERVED. Sharing the 4 December Insider Buys report to Facebook
// produced Catalyst Pit's generic green logo and the title "Insider Trading Tracker · SEC Form 4
// Buys and Sells". That is not a bug in the share button: sharer.php renders the LINK's Open Graph
// card and nothing else, and the link was /insiders?day=2026-12-04&type=buys — a page whose
// metadata is, correctly, about the room rather than about one day of it. Measured on production:
//
//   og:title  Insider Trading Tracker · SEC Form 4 Buys and Sells
//   og:image  https://www.catalystpit.com/opengraph-image      (the brand wordmark)
//
// ⚠️ AND THE ROOM'S METADATA MUST NOT BECOME PER-DAY. /insiders is statically regenerated every
// 300 seconds and is crawled hard — it is the hub for ~19,750 ticker pages' worth of internal
// linking. Reading searchParams in its generateMetadata would make it dynamic for every visitor
// and every crawler to give one Facebook card a better picture. So the report gets its own URL.
//
// ⚠️ WHICH IS noindex, follow — DELIBERATELY. One URL per day per type is exactly the "mass-indexed
// duplicate daily pages" the standing brief forbids, and it would compete with /insiders for the
// same queries. It is a SHARE endpoint: a real page, with real figures, that search engines are
// told not to index and are free to follow onward into the research.
//
// Pure: no DOM, no database, no imports.

/** The three report types, matching the share card's kinds. */
export const REPORT_TYPES = Object.freeze(['buys', 'sells', 'both']);

export const REPORT_LABEL = Object.freeze({
  buys: 'Insider Buys',
  sells: 'Insider Sells',
  both: 'Insider Buy & Sell Activity',
});

/** Only a plausible calendar date reaches the database. */
export const isReportDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))
  && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));

export const isReportType = (s) => REPORT_TYPES.includes(String(s || ''));

/**
 * How far back a report URL may address.
 *
 * ⚠️ A BOUND, BECAUSE A DATE IN A PATH IS AN INFINITE SURFACE. Without it, /insiders/daily/1970-01-01
 * and every other combination is a renderable page, each costing a database read, and a crawler
 * that finds one can walk the lot. 400 days covers anything worth sharing and the rest is a 404.
 */
export const REPORT_MAX_AGE_DAYS = 400;

export function reportDayInRange(day, today) {
  if (!isReportDay(day) || !isReportDay(today)) return false;
  const d = Date.parse(`${day}T12:00:00Z`);
  const t = Date.parse(`${today}T12:00:00Z`);
  if (d > t) return false;                                   // never a future day
  return (t - d) / 86400000 <= REPORT_MAX_AGE_DAYS;
}

/** The share URL's path. Stable, so Facebook's cache keys on the report rather than on the room. */
export const reportPath = (day, type) => `/insiders/daily/${day}/${isReportType(type) ? type : 'both'}`;

/** Where a reader goes from the report: the live room, on the same day and type. */
export function researchPath(day, type) {
  const q = new URLSearchParams({ day });
  if (type === 'buys' || type === 'sells') q.set('type', type);
  return `/insiders?${q.toString()}`;
}

/**
 * The Open Graph title for one report.
 *
 * ⚠️ THE FIGURES ARE IN THE TITLE, because the title is what a Facebook card shows largest and it
 * is the one line that survives every layout. "Insider Buys" alone would be no better than the
 * room's own title, which is the complaint.
 */
export function reportOgTitle(d, type, { usd }) {
  const label = REPORT_LABEL[type] || REPORT_LABEL.both;
  const b = d?.buys || {}, s = d?.sells || {};
  if (type === 'buys') {
    return b.reconciledValue != null
      ? `${label}: ${usd(b.reconciledValue)} across ${b.lines} filings`
      : `${label}: ${b.lines} reported purchases`;
  }
  if (type === 'sells') {
    return s.reconciledValue != null
      ? `${label}: ${usd(s.reconciledValue)} across ${s.lines} filings`
      : `${label}: ${s.lines} reported sales`;
  }
  return `${label}: ${b.lines} purchases, ${s.lines} sales`;
}

/**
 * The Open Graph description.
 *
 * Names the basis and the price rule, because a figure in a social card is read without any of the
 * context the page carries — and the rule is the reason our number differs from a naive sum.
 */
export function reportOgDescription(d, type, { usd, date }) {
  const b = d?.buys || {}, s = d?.sells || {};
  const when = `filed with the SEC on ${date(d?.day)}`;
  const parts = [];
  if (type !== 'sells' && b.lines) {
    parts.push(`${b.lines} open-market purchases by ${b.insiders} insiders at ${b.companies} companies${b.reconciledValue != null ? `, ${usd(b.reconciledValue)}` : ''}`);
  }
  if (type !== 'buys' && s.lines) {
    parts.push(`${s.lines} sales by ${s.insiders} insiders at ${s.companies} companies${s.reconciledValue != null ? `, ${usd(s.reconciledValue)}` : ''}`);
  }
  if (!parts.length) return `No open-market insider transactions were ${when}.`;
  return `${parts.join('. ')}. Figures ${when}, covering only transaction lines whose price reconciles against the licensed session close.`;
}

/** The top rows a 1200x630 card has room for, from the side the report is about. */
export function reportRows(d, type, limit = 5) {
  const buys = d?.top?.buys || [];
  const sells = d?.top?.sells || [];
  if (type === 'buys') return buys.slice(0, limit).map((t) => ({ ...t, side: 'buy' }));
  if (type === 'sells') return sells.slice(0, limit).map((t) => ({ ...t, side: 'sell' }));
  // ⚠️ BOTH SIDES INTERLEAVED, NOT ONE SIDE PADDED OUT. A combined card showing five purchases and
  // no sales would misrepresent the day it is titled after.
  const half = Math.ceil(limit / 2);
  return [
    ...buys.slice(0, half).map((t) => ({ ...t, side: 'buy' })),
    ...sells.slice(0, limit - Math.min(half, buys.length)).map((t) => ({ ...t, side: 'sell' })),
  ].slice(0, limit);
}
