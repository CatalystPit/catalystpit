// WHEN DO SEVERAL FORM 4 DISCLOSURES DESCRIBE ONE ECONOMIC TRANSACTION?
//
// ⚠️ THE CASE THIS WAS BUILT FROM, AND ITS OWN DOCUMENTATION. Medline's 2026-11-23 secondary was
// reported across separate accessions because EDGAR limits a filing to ten reporting persons, and both
// filings say so in their remarks:
//
//   0001193125-26-478552   BX Mozart ML-2 Holdco L.P.
//   0001193125-26-478553   BCP 8 Holdings Mozart Manager L.L.C.
//
// Each carries the same four sales — 14,236,437 / 6,576,352 / 1,629,883 / 993,862 shares at $35.0563 —
// and summing both filings counts the block twice. Measured on our own table for that one date, the
// over-count is $1,975,328,554, because there is also a FIFTH group the brief did not name: 10,970,262
// shares reported by FOUR Carlyle entities (TC Group Cayman, CP Circle ML Holdco GP, Carlyle Group
// Inc., Carlyle Mozart Coinvestment Holdings), which is a nested holding structure reporting one
// position at every level of itself.
//
// ── ⚠️ MATCHING NUMBERS ARE NOT EVIDENCE, AND THIS IS THE WHOLE DIFFICULTY ───
//
// Over 400 days, 5,741 groups share a ticker, date, code, security, share count and price across more
// than one accession. Merging on that alone would be catastrophic, and the counter-examples are
// immediate:
//
//   ANT   2026-11-20   Daniela Amodei and Dario Amodei each sold 3,378,378 shares
//   SFRX  2026-08-24   four officers each sold 20,000,000
//   WGRX  2026-03-31   two officers each sold 5,000,000
//
// Those are real, independent, equal-sized transactions. Any rule that collapses them is worse than
// the duplication it set out to fix.
//
// ── THE CORROBORATING EVIDENCE: THE POST-TRANSACTION HOLDING ────────────────
//
// `shares_owned_after` is what separates the two. A nested holding structure reporting ONE position at
// several levels reports the SAME balance afterwards — all four Carlyle rows say 57,613,046. Two
// genuinely independent sellers who happen to sell equal blocks hold different amounts afterwards, and
// the data agrees: every refused example above has two or more distinct balances.
//
// Measured: adding the balance test refuses 2,981 of the 5,741 groups, keeping 2,760 — $44.9bn of
// over-counting over 400 days, in a form where the evidence for each merge is on the filings
// themselves rather than in a coincidence of numbers.
//
// ── WHAT THIS DELIBERATELY DOES NOT DO ──────────────────────────────────────
//
// ⚠️ IT DELETES NOTHING AND WRITES NOTHING. Every accession, reporting person, share count, price and
// source link stays exactly as filed; this is a RANK computed at read time, and a caller that wants
// every disclosure simply does not filter on it. The per-filer rows are still what a ticker page lists.
//
// ⚠️ IT UNDER-MERGES RATHER THAN OVER-MERGES. Where a structure reports one block at two levels with
// two different balances — OLPX 2026-07-07, Advent International and three of its partners — this keeps
// one row per balance, so two remain of six. That is a smaller correction than the truth, and the right
// direction to be wrong in.
//
// ⚠️ A NULL BALANCE NEVER GROUPS. Absence is not agreement. A row with no stated post-transaction
// holding is partitioned by its own id, so it is always its own economic transaction and is never
// merged with anything.

/**
 * SQL for the economic-transaction rank over a row source aliased `t`.
 *
 * Emits two columns:
 *   `econ_rank`  1 for the row that represents the transaction, 2+ for further disclosures of it.
 *   `econ_dup`   true only when THIS row is a further disclosure AND the group spans more than one
 *                accession. Two identical lines inside one filing are a different question — a filing
 *                may legitimately split a transaction across lines — so they are left alone.
 *
 * ⚠️ `order by t.accession, t.id` MAKES THE SURVIVOR DETERMINISTIC. Without it the row that represents
 * the transaction would vary between runs, so a total would drift without any filing changing.
 *
 * @param {string} t alias of insider_trades in the caller's query.
 */
// ⚠️ A SHARED BALANCE IS NOT COMMON BENEFICIAL OWNERSHIP, AND THE FIRST VERSION OF THIS TREATED IT AS
// IF IT WERE. Challenged against the live table, it merged transactions that are plainly independent:
//
//   UTZ  2026-11-20   ELEVEN different directors, 16,927 shares each, every balance 0
//   CRM  2026-11-22   NINE different directors, 441 shares each, every balance 0
//   NWFL 2026-12-15   TWELVE different directors, 865 shares each, every balance 865
//   STZ  2026-07-22   ELEVEN, 1,400 shares each, every balance 1,400
//
// These are annual board grants and director purchase plans: everyone receives or buys the same
// number of shares on the same day, and many end holding exactly the same amount. 532 such groups,
// 889 rows, collapsed into one transaction each by a rule that had only the numbers to go on.
//
// ⚠️ ZERO IS THE WORST BALANCE TO MATCH ON, which is the case the brief names. Two officers who each
// sell out entirely both end at nought, and nought is also what every grant row carries. "Same
// remaining holding" only carries information when there is a holding.
//
// So two conditions are added, and between them they remove every false positive found:
//
//   a positive PRICE and VALUE — the rule exists to stop double-counting DOLLARS, and a grant at a
//   price of zero has none to double-count. This alone excludes all 532 grant groups while keeping
//   the entire $44.94bn of real over-counting, because that over-counting is all priced.
//
//   a positive BALANCE — so "they ended at the same holding" is a fact about a holding rather than
//   about two people both reaching nothing.
export const economicRankSql = (t = 't') => {
  // Necessary conditions, none of them sufficient alone. A row failing any is partitioned by its own
  // id, so it is always its own transaction. Excluding it in a WHERE clause would instead drop a real
  // filing from every consumer of this source.
  const eligible = `${t}.price_per_share > 0 and ${t}.total_value > 0 and ${t}.shares_owned_after > 0`;
  const key = `case when ${eligible} then ${t}.ticker else 'row:' || ${t}.id::text end,
       ${t}.transaction_date, ${t}.transaction_code, ${t}.security_title,
       ${t}.shares, ${t}.price_per_share,
       coalesce(${t}.shares_owned_after::text, 'row:' || ${t}.id::text)`;
  const part = `partition by ${key}`;
  // ⚠️ min <> max, NOT count(distinct). Postgres answers count(distinct x) over (…) with "DISTINCT is
  // not implemented for window functions"; comparing lowest with highest asks the same question.
  const spans = `min(${t}.accession) over (${part}) <> max(${t}.accession) over (${part})`;
  // ⚠️ THE POSITIVE EVIDENCE: ONE OWNER CIK ACROSS THE WHOLE GROUP, and present on every row. By the
  // SEC's own definition that is one reporting person, filing more than once because one form cannot
  // carry them all. count(col) ignores nulls, so requiring it to equal count(*) means "no row is
  // missing its CIK" — absence never counts as agreement.
  const oneOwner = `min(${t}.owner_cik) over (${part}) = max(${t}.owner_cik) over (${part})
       and count(${t}.owner_cik) over (${part}) = count(*) over (${part})`;
  // Evidence of the opposite, which is just as positive: different reporting persons. Never merged.
  const manyOwners = `min(${t}.owner_cik) over (${part}) <> max(${t}.owner_cik) over (${part})`;
  // No CIK on any row: no evidence either way. Retained in full and flagged, never merged.
  // ⚠️ NO EVIDENCE, OR INCOMPLETE EVIDENCE. Either no row carries a CIK, or some do and some do not —
  // and a group where one filer is identified and another is not says nothing about whether they are
  // the same owner. Both are uncertain. The parity harness found the second case: nulls are ignored by
  // min/max, so one CIK plus one null looked like "one owner" to min <> max and like "not one owner" to
  // the count test, leaving the group to fall through every branch and read as INDEPENDENT by default.
  const noOwner = `count(${t}.owner_cik) over (${part}) < count(*) over (${part})`;
  return `
    row_number() over (${part} order by ${t}.accession, ${t}.id) as econ_rank,
    (row_number() over (${part} order by ${t}.accession, ${t}.id) > 1
     and ${spans} and ${oneOwner}) as econ_dup,
    (${spans} and ${manyOwners}) as econ_independent,
    (${spans} and ${noOwner}) as econ_uncertain`;
};

/**
 * Above this many disclosures, a shared transaction is ambiguous rather than evidenced, and is left
 * alone.
 *
 * ⚠️ MEASURED, NOT CHOSEN. Of 2,761 priced matching-balance groups, 2,665 hold four rows or fewer —
 * the affiliated-filer shape, which is a holding chain of two to four entities, and which includes
 * Medline's own four Carlyle rows at exactly the boundary. Above it the population is mixed: SGP and
 * KRRO are nine or ten venture partners who plausibly co-report ONE fund position, NWFL is twelve
 * directors who plainly do not, and nothing we store separates them.
 *
 * ⚠️ SO THE CAP UNDER-MERGES ON PURPOSE. A genuine ten-filer block stays counted several times rather
 * than risk collapsing a board, which is the same direction of error as the null-balance rule and the
 * OLPX case above: a correction smaller than the truth, never a deletion of a real sale.
 */
export const MANY_FILERS = 4;

/** The condition an aggregate applies to count each economic transaction once. */
export const ECON_PRIMARY = 'econ_dup is not true';

/** How many further disclosures of an already-counted transaction a window contained. */
export const econDuplicatesSql = (w = 'w') => `count(*) filter (where ${w}.econ_dup is true)`;

/**
 * How many disclosures in a window could not be judged, because no filer on them carries an owner CIK.
 *
 * ⚠️ THIS IS THE NUMBER THAT MAKES THE UNCERTAINTY PUBLISHABLE. Without it a reader cannot tell a
 * figure we have corrected from one we know may be double-counted — Medline's net is out by about
 * $1.98bn and nothing in the total says so. 350 rows across 38 tickers carry this flag today.
 */
export const econUncertainSql = (w = 'w') => `count(*) filter (where ${w}.econ_uncertain is true)`;

/**
 * Is this set of rows one economic transaction? The JS mirror, for fixtures and for callers that
 * already hold the rows.
 *
 * ⚠️ RETURNS null WHEN IT CANNOT TELL, never false. A missing balance on any row means the question
 * cannot be answered from what we hold, and the caller must flag the uncertainty rather than assume
 * independence — which would keep a duplicate — or assume identity, which would delete a real sale.
 *
 * @param {Array<object>} rows candidate rows for one (ticker, date, code, security, shares, price).
 * @returns {boolean|null} true when one transaction, false when independent, null when unknowable.
 */
export function isOneEconomicTransaction(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < 2) return false;
  const field = (r, k) => (r?.[k] ?? r?.[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())]);
  const same = (k) => new Set(list.map((r) => String(field(r, k) ?? ''))).size === 1;

  // 1. The same transaction, described the same way. Not evidence of anything yet.
  if (!['ticker', 'transaction_date', 'transaction_code', 'security_title', 'shares', 'price_per_share']
    .every(same)) return false;

  // 2. Separate filings are the premise: one accession is one disclosure, not several.
  if (new Set(list.map((r) => field(r, 'accession'))).size < 2) return false;

  // 3. Eligibility, matching `eligible` in the SQL exactly. A zero price has no dollars to
  //    double-count, and a zero or absent balance is the coincidence-prone case — every director who
  //    sells out ends at nought, and every grant row carries nought.
  const positive = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0;
  if (!list.every((r) => positive(field(r, 'price_per_share'))
    && positive(field(r, 'total_value')) && positive(field(r, 'shares_owned_after')))) return false;

  // 4. The balance must actually match. A missing one is unknowable, never independent.
  const balances = list.map((r) => field(r, 'shares_owned_after'));
  if (balances.some((b) => b == null || b === '')) return null;
  if (new Set(balances.map(Number)).size !== 1) return false;

  // 5. ⚠️ AND THEN THE EVIDENCE, WHICH IS THE WHOLE POINT. Everything above is still only matching
  //    numbers; `owner_cik` is the first thing here that says who owns the shares.
  const ciks = list.map((r) => field(r, 'owner_cik'))
    .map((c) => (c == null || c === '' ? null : String(c)));
  if (ciks.every((c) => c === null)) return null;   // no evidence either way → uncertain, retained
  if (ciks.some((c) => c === null)) return null;    // partial evidence is not evidence
  return new Set(ciks).size === 1;                  // one owner → one transaction; many → independent
}
