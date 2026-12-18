// ── HOW COMPLETE IS THE 13F QUARTER WE ARE SHOWING? ─────────────────────────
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
//
// ⚠️ AND THE RATIO HAS THREE PARTS, NOT TWO. See institutions-coverage-notice.mjs: the first
// version of this reported our own un-drained ingestion queue as managers who had not filed. The
// query below exists to separate the two populations, because a sentence cannot distinguish what
// the data layer never measured.
import { db } from './db.js';
import { sql } from 'drizzle-orm';
import { currentReportQuarter } from './institutions-universe.js';

export {
  USABLE_COVERAGE, MAX_UNCHECKED_SHARE, FILING_DUE_DAYS,
  coverageNotice, coverageIsComplete, quarterLabel, previousQuarterEnd, filingDueDate,
} from './institutions-coverage-notice.mjs';
import { coverageIsComplete, previousQuarterEnd, filingDueDate } from './institutions-coverage-notice.mjs';

/**
 * Coverage of the quarter currently being collected, split by WHOSE gap each part is.
 *
 * ⚠️ THE DENOMINATOR IS THE PREVIOUS QUARTER'S FILER COUNT, not a constant. The number of 13F
 * managers drifts — 8,208 two years ago, 8,937 last quarter — so a hardcoded expectation would be
 * wrong in both directions over time. The previous quarter is the best available statement of how
 * many managers there are to hear from.
 *
 * ⚠️ `unchecked` USES last_attempt_at, THE SAME COLUMN THE INGEST QUEUE SORTS ON. That is what
 * makes it a measurement of our backlog rather than a guess about it: a filer whose last attempt
 * predates the filing deadline has not been asked about this quarter, so its absence from
 * fund_filings carries no information about the manager. Once the attempt is newer than the
 * deadline and still no filing exists, the absence IS information — that filer is in
 * `checkedNotFiled`, the only group we may describe as not having reported.
 *
 * @returns {{quarter: string, previousQuarter: string, dueDate: string, ingested: number,
 *            expected: number, unchecked: number, checkedNotFiled: number, universe: number,
 *            pct: number, complete: boolean, asOf: string}}
 */
export async function institutionalCoverage() {
  const quarter = currentReportQuarter();
  const previousQuarter = previousQuarterEnd(quarter);
  const dueDate = filingDueDate(quarter);
  const res = await db.execute(sql`
    with cur as (select distinct cik from fund_filings where quarter = ${quarter}::date),
         pending as (
           select i.cik, i.last_attempt_at
             from institutions i
            where not exists (select 1 from cur where cur.cik = i.cik))
    select (select count(*) from cur)::int                                     as ingested,
           (select count(distinct cik) from fund_filings
             where quarter = ${previousQuarter}::date)::int                    as expected,
           (select count(*) from pending
             where last_attempt_at is null
                or last_attempt_at < ${dueDate}::timestamptz)::int             as unchecked,
           (select count(*) from pending
             where last_attempt_at >= ${dueDate}::timestamptz)::int            as checked_not_filed,
           (select count(*) from institutions)::int                            as universe`);
  const r = (res.rows ?? res)[0] ?? {};
  const cov = {
    quarter,
    previousQuarter,
    dueDate,
    ingested: Number(r.ingested ?? 0),
    expected: Number(r.expected ?? 0),
    unchecked: Number(r.unchecked ?? 0),
    checkedNotFiled: Number(r.checked_not_filed ?? 0),
    universe: Number(r.universe ?? 0),
    asOf: new Date().toISOString().slice(0, 10),
  };
  cov.pct = cov.expected > 0 ? cov.ingested / cov.expected : 0;
  cov.complete = coverageIsComplete(cov);
  return cov;
}
