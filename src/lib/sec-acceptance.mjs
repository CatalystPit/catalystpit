// SEC ACCEPTANCE DATETIME — the instant a filing became public, read from the filing itself.
//
// ── ⚠️ WHY A RECOVERED ROW MUST CARRY THIS AND NOT now() ────────────────────
//
// `insider_trades.inserted_at` is the column three separate systems read as "when did this filing
// become available":
//
//   Free/Pro freshness   src/lib/ticker-insiders.mjs  visibleRowPredicate: inserted_at <= cutoff
//   Free/Pro freshness   src/lib/insider-queries.mjs  the same predicate on the API path
//   New-activity emails  src/app/api/cron/insider-alerts/route.js  gt(inserted_at, watermark)
//
// When a repair writes a three-week-old filing with now(), all three read it as brand new. The
// freshness gate hides it from Free for a day — a row that has been public for weeks. The alert
// cron sees it as new insider activity and emails every watcher on that ticker. Both happened on
// the 2026-11-23 repair and both had to be undone by hand afterwards.
//
// The honest value is the instant SEC accepted and disseminated the submission, which EDGAR puts
// at the top of every full-submission text file:
//
//   <ACCEPTANCE-DATETIME>20261123160119
//
// ── ⚠️ IT IS EASTERN TIME, WITH NO OFFSET, AND BOTH ZONES OCCUR ─────────────
//
// There is no timezone in the field. EDGAR stamps it in the filing agent's Eastern wall clock.
// The deficient days this repo has to repair straddle the boundary: 2026-07-20..08-31 is EDT
// (UTC-4) and 2026-11-23 is EST (UTC-5). Treating the string as UTC puts a 16:01 ET filing at
// 16:01 UTC — before the 21:00 UTC hour in which it actually landed — and a fixed -5 offset puts
// every July filing an hour early. Neither is a rounding error at the Free cutoff, which is a
// same-day boundary.
//
// So the conversion resolves the real offset at that instant from the IANA zone, with one
// correction pass for the spring-forward discontinuity.

const ET = 'America/New_York';

/**
 * The UTC offset of a zone at a given instant, in milliseconds (negative west of Greenwich).
 * Derived from Intl rather than a table, so DST rule changes need no code change here.
 */
export function zoneOffsetMs(instantMs, timeZone = ET) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const asIfUtc = Date.UTC(+p.year, +p.month - 1, +p.day, p.hour === '24' ? 0 : +p.hour, +p.minute, +p.second);
  return asIfUtc - instantMs;
}

/**
 * An Eastern wall-clock reading -> the UTC instant it names.
 *
 * Two passes: the first guesses the offset by reading the zone at the naive instant, the second
 * re-reads it at the corrected instant. That matters only across a DST transition, where the
 * guess can land on the wrong side of the jump.
 */
export function etToUtc(y, mo, d, h = 0, mi = 0, s = 0) {
  const naive = Date.UTC(y, mo - 1, d, h, mi, s);
  const off1 = zoneOffsetMs(naive);
  let t = naive - off1;
  const off2 = zoneOffsetMs(t);
  if (off2 !== off1) t = naive - off2;
  return new Date(t);
}

/**
 * Read <ACCEPTANCE-DATETIME> from a full-submission .txt and return it as a UTC Date.
 *
 * @param {string} txt  the submission text (the header is in the first few hundred bytes)
 * @returns {Date|null} null when the header is absent or the stamp is not 14 digits — the caller
 *   decides the fallback, because a silent default here would be indistinguishable from a real
 *   dissemination time in the database.
 */
export function parseAcceptanceDatetime(txt) {
  const m = String(txt || '').match(/<ACCEPTANCE-DATETIME>\s*(\d{14})/);
  if (!m) return null;
  const v = m[1];
  const [y, mo, d, h, mi, s] = [
    +v.slice(0, 4), +v.slice(4, 6), +v.slice(6, 8),
    +v.slice(8, 10), +v.slice(10, 12), +v.slice(12, 14),
  ];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  return etToUtc(y, mo, d, h, mi, s);
}

/**
 * The fallback when a filing carries no usable acceptance stamp: the close of EDGAR's business day
 * on the date SEC says it was filed.
 *
 * 17:30 ET is after the 17:30 cutoff for same-day dissemination, so it is never EARLIER than the
 * true instant by more than the few filings accepted after hours, and it is never LATER than the
 * end of the filing date. Erring late inside the filing day is the safe direction: it cannot make
 * a row look newer than the day it was disseminated, which is the only property the freshness gate
 * and the alert watermark depend on.
 *
 * Callers must count these separately. A day where many filings take the fallback is a signal that
 * the fetch is returning something other than a full submission.
 */
export function filingDayFallback(dateIso) {
  const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return etToUtc(+m[1], +m[2], +m[3], 17, 30, 0);
}
