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
export const economicRankSql = (t = 't') => {
  // The identity of one economic transaction: same security, same day, same code, same size, same
  // price, same balance afterwards. The coalesce is the null guard described above.
  const key = `${t}.ticker, ${t}.transaction_date, ${t}.transaction_code, ${t}.security_title,
       ${t}.shares, ${t}.price_per_share,
       coalesce(${t}.shares_owned_after::text, 'row:' || ${t}.id::text)`;
  // ⚠️ min <> max, NOT count(distinct). Postgres answers `count(distinct x) over (…)` with "DISTINCT is
  // not implemented for window functions"; comparing the lowest and highest accession in the partition
  // asks the same question — does this group span more than one filing — and is supported.
  return `
    row_number() over (partition by ${key} order by ${t}.accession, ${t}.id) as econ_rank,
    (row_number() over (partition by ${key} order by ${t}.accession, ${t}.id) > 1
     and min(${t}.accession) over (partition by ${key})
         <> max(${t}.accession) over (partition by ${key})) as econ_dup`;
};

/** The condition an aggregate applies to count each economic transaction once. */
export const ECON_PRIMARY = 'econ_dup is not true';

/** How many further disclosures of an already-counted transaction a window contained. */
export const econDuplicatesSql = (w = 'w') => `count(*) filter (where ${w}.econ_dup is true)`;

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
  if (!['ticker', 'transaction_date', 'transaction_code', 'security_title', 'shares', 'price_per_share']
    .every(same)) return false;
  // Separate filings are the premise: one accession is one disclosure, not several.
  if (new Set(list.map((r) => field(r, 'accession'))).size < 2) return false;
  const balances = list.map((r) => field(r, 'shares_owned_after'));
  if (balances.some((b) => b == null || b === '')) return null;
  return new Set(balances.map(Number)).size === 1;
}
