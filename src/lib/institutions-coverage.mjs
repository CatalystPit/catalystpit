// ── HOW COMPLETE IS THE QUARTER WE ARE SHOWING? ─────────────────────────────
//
// ⚠️ 13F ARRIVES IN A TAIL, AND A PAGE THAT DOES NOT SAY SO IS LYING BY OMISSION. Managers have 45
// days after a quarter ends to file, and then they file over weeks. For most of every quarter the
// newest reportable period is partly in, so "institutions added to this position" is a statement
// about the managers who have reported — not about institutions.
//
// This was not academic. The ingest had a bug that left Q3 2026 at 137 filers against Q2's 8,934,
// and every surface that compared the two quarters presented the gap as selling. The bug is fixed
// and the backfill is running, but the underlying shape never goes away: there is always a window
// where the current quarter is partial, and the honest thing is to publish the ratio.
import { db } from './db';
import { sql } from 'drizzle-orm';
import { currentReportQuarter } from './institutions-universe.js';

/** Below this, a quarter is too thin to compare against its predecessor without saying so loudly. */
export const USABLE_COVERAGE = 0.6;

/**
 * Coverage of the quarter currently being collected, against the one before it.
 *
 * ⚠️ THE DENOMINATOR IS THE PREVIOUS QUARTER'S FILER COUNT, not a constant. The number of 13F
 * managers drifts — 8,208 two years ago, 8,955 last December — so a hardcoded expectation would be
 * wrong in both directions over time. The previous quarter is the best available statement of how
 * many managers there are to hear from.
 *
 * @returns {{quarter: string, previousQuarter: string, filers: number, expected: number,
 *            pct: number, complete: boolean, asOf: string}}
 */
export async function institutionalCoverage() {
  const quarter = currentReportQuarter();
  const res = await db.execute(sql`
    select quarter::text as q, count(distinct cik)::int as filers
      from fund_filings
     where quarter <= ${quarter}
     group by quarter
     order by quarter desc
     limit 2`);
  const rows = res.rows ?? res;
  const cur = rows.find((r) => r.q === quarter);
  const prev = rows.find((r) => r.q !== quarter);
  const filers = Number(cur?.filers ?? 0);
  const expected = Number(prev?.filers ?? 0);
  const pct = expected > 0 ? filers / expected : 0;
  return {
    quarter,
    previousQuarter: prev?.q ?? null,
    filers,
    expected,
    pct,
    complete: pct >= USABLE_COVERAGE,
    asOf: new Date().toISOString().slice(0, 10),
  };
}

/**
 * One sentence a page can print, or null when the quarter is complete enough not to need one.
 *
 * ⚠️ IT NAMES THE NUMBERS RATHER THAN SAYING "SOME DATA MAY BE MISSING". A vague hedge is read as
 * boilerplate and skipped; "412 of 8,934 managers have filed" is a fact the reader can weigh, and
 * it tells them which direction the error runs — absent managers look like absent positions, never
 * like sales.
 */
export function coverageNotice(cov) {
  if (!cov || cov.complete) return null;
  const pct = Math.round(cov.pct * 100);
  return `Q${Math.ceil(Number(String(cov.quarter).slice(5, 7)) / 3)} ${String(cov.quarter).slice(0, 4)} 13F filings are still arriving — `
    + `${cov.filers.toLocaleString()} of ${cov.expected.toLocaleString()} managers have reported (${pct}%). `
    + `Managers who have not filed yet are absent from these figures, not reported as selling.`;
}
