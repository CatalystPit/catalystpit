// THE ONE PLACE A FORM 4 ROW IS WRITTEN.
//
// ── ⚠️ WHY THIS MODULE EXISTS ───────────────────────────────────────────────
//
// This repo has already paid twice for two Form 4 parsers drifting apart — the inline parser in
// /api/refresh drops derivative rows, lib/form4.mjs keeps them, and the same XML therefore yields
// different data depending on which path read it. The INSERT was on the same road: identical
// column lists and conflict clauses copied into backfill-form4-history.mjs and
// scripts/repair-form4-day.mjs, with a comment in the second saying so and calling it a known debt.
//
// A third copy was about to be made for the daily-index reconciler. Instead the write lives here,
// once, and the callers compose it.
//
// ── ⚠️ inserted_at IS A PARAMETER, NOT A DEFAULT ────────────────────────────
//
// Three systems read insider_trades.inserted_at as "when did this filing become available":
// the Free/Pro freshness predicate in ticker-insiders.mjs, the same predicate in
// insider-queries.mjs, and the new-activity watermark in /api/cron/insider-alerts. A recovered
// filing written with now() is read by all three as brand new — hidden from Free for a day, and
// emailed to every watcher as if the insider had just traded. Both happened on the 2026-11-23
// repair. So every caller must supply the dissemination instant; see sec-acceptance.mjs.
//
// The audit trail of when WE wrote the row moves to recovered_at / recovery_source, which are set
// only on rows a recovery creates. A row that already existed keeps NULL in both.

const COLS = [
  'ticker', 'company', 'executive', 'title', 'transaction_code', 'action', 'shares', 'price_per_share',
  'total_value', 'shares_owned_after', 'security_title', 'transaction_date', 'filing_date', 'accession',
  'filing_url', 'rule_10b5_1', 'footnotes', 'issuer_cik', 'owner_cik', 'period_of_report', 'form_type',
  'is_amendment', 'amends_accession', 'acquired_disposed', 'ownership_type', 'ownership_nature',
  'is_derivative', 'is_officer', 'is_director', 'is_ten_pct_owner', 'is_other_relation',
  // ── ⚠️ THE TWO LINEAGE COLUMNS THIS LIST WAS MISSING ───────────────────────
  //
  // Both exist on insider_trades and both were written by the drizzle insert in /api/refresh, which
  // is the path being retired in favour of this one. Leaving them out would have moved the live
  // stream onto a write that silently drops them — the same class of loss this module exists to
  // stop, just in the other direction. orig_submission_date is the only lineage fact a 4/A states
  // about itself; amend_link_basis is how the link was decided (EXPLICIT | DETERMINISTIC |
  // UNRESOLVED), and without it nothing downstream can tell a resolved lineage from a missing one.
  'orig_submission_date', 'amend_link_basis',
  'inserted_at', 'recovered_at', 'recovery_source',
];

const toTuple = (r, recoveredAt, source) => [
  r.ticker, r.company, r.executive, r.title, r.transactionCode || null, r.action, r.shares,
  r.pricePerShare, r.totalValue, r.sharesOwnedAfter, r.securityTitle, r.transactionDate,
  r.filingDate, r.accession, r.filingUrl, r.rule10b5_1, r.footnotes, r.issuerCik, r.ownerCik,
  r.periodOfReport, r.formType, r.isAmendment, r.amendsAccession, r.acquiredDisposed,
  r.ownershipType, r.ownershipNature, r.isDerivative, r.isOfficer, r.isDirector,
  r.isTenPctOwner, r.isOtherRelation,
  // ?? null rather than a bare read: a caller that predates these two columns leaves them
  // undefined, and an undefined parameter is not a null — it is a serialisation question the
  // driver answers differently from a null, so it is answered here instead.
  r.origSubmissionDate ?? null, r.amendLinkBasis ?? null,
  r.disseminatedAt, recoveredAt ?? null, source ?? null,
];

/**
 * The in-memory key that mirrors the unique index.
 *
 * Postgres refuses a statement whose ON CONFLICT DO UPDATE would touch the same row twice, and one
 * filing can legitimately list the same transaction line twice. Collapsing here is equivalent to
 * what the index would do anyway.
 */
const keyOf = (r) => [r.accession, r.transactionDate, r.transactionCode, r.securityTitle,
  r.shares, r.pricePerShare, r.sharesOwnedAfter].map((v) => (v == null ? '\u0000' : String(v))).join('|');

/**
 * Write parsed Form 4 rows, idempotently.
 *
 * @param {(q:string,p:any[])=>Promise<any[]>} query  a parameterised query runner (neon's sql.query)
 * @param {Array<object>} rows   parsed rows, each carrying `disseminatedAt` (ISO string)
 * @param {object} o
 * @param {string} o.source      recovery_source for rows this call creates, e.g. 'form4-reconcile'
 * @param {string} [o.recoveredAt]  one timestamp for the whole run; defaults to now
 * @param {number} [o.chunk]
 * @returns {Promise<{written:number, enriched:number, missingTimestamp:number, insertedTickers:string[]}>}
 */
export async function insertTradeRows(query, rows, { source, recoveredAt = new Date().toISOString(), chunk = 200 } = {}) {
  if (!rows?.length) return { written: 0, enriched: 0, missingTimestamp: 0, insertedTickers: [] };

  // ⚠️ FAIL LOUD RATHER THAN DEFAULT. A row without a dissemination instant is the exact bug this
  // module was written to make impossible, so it is refused here instead of silently becoming now().
  const missingTimestamp = rows.filter((r) => !r.disseminatedAt).length;
  if (missingTimestamp) {
    throw new Error(`insertTradeRows: ${missingTimestamp} row(s) carry no disseminatedAt. `
      + 'Supply the SEC acceptance instant (see src/lib/sec-acceptance.mjs) — never let it default to now().');
  }

  const deduped = [...new Map(rows.map((r) => [keyOf(r), r])).values()];
  let written = 0, enriched = 0;
  const insertedTickers = [];

  for (let i = 0; i < deduped.length; i += chunk) {
    const batch = deduped.slice(i, i + chunk);
    const params = [];
    const values = batch.map((r) => {
      const t = toTuple(r, recoveredAt, source);
      const base = params.length;
      params.push(...t);
      return `(${t.map((_, j) => `$${base + j + 1}`).join(',')})`;
    }).join(',');

    // A conflict ENRICHES provenance an earlier ingest may have dropped and never touches the trade
    // economics: shares, price, value, dates and code are left exactly as stored.
    //
    // inserted_at takes the EARLIER of the two. A row we already hold was written at or after the
    // instant SEC disseminated it, never before, so the acceptance stamp is the better value — and
    // earlier is the only safe direction, because it can only make a row more visible to Free and
    // less likely to cross the alert watermark. It also makes a re-run self-healing for any row an
    // older repair stamped with now().
    //
    // recovered_at and recovery_source are absent from the SET list on purpose: a conflicting row
    // pre-existed this call, and claiming we recovered it would corrupt the audit trail.
    const res = await query(
      `INSERT INTO insider_trades (${COLS.join(',')}) VALUES ${values}
       ON CONFLICT (accession, transaction_date, transaction_code, security_title, shares, price_per_share, shares_owned_after)
       DO UPDATE SET
         issuer_cik        = COALESCE(insider_trades.issuer_cik,        EXCLUDED.issuer_cik),
         owner_cik         = COALESCE(insider_trades.owner_cik,         EXCLUDED.owner_cik),
         period_of_report  = COALESCE(insider_trades.period_of_report,  EXCLUDED.period_of_report),
         form_type         = COALESCE(insider_trades.form_type,         EXCLUDED.form_type),
         is_amendment      = insider_trades.is_amendment OR EXCLUDED.is_amendment,
         amends_accession  = COALESCE(insider_trades.amends_accession,  EXCLUDED.amends_accession),
         acquired_disposed = COALESCE(insider_trades.acquired_disposed, EXCLUDED.acquired_disposed),
         ownership_type    = COALESCE(insider_trades.ownership_type,    EXCLUDED.ownership_type),
         ownership_nature  = COALESCE(insider_trades.ownership_nature,  EXCLUDED.ownership_nature),
         is_derivative     = insider_trades.is_derivative OR EXCLUDED.is_derivative,
         is_officer        = COALESCE(insider_trades.is_officer,        EXCLUDED.is_officer),
         is_director       = COALESCE(insider_trades.is_director,       EXCLUDED.is_director),
         is_ten_pct_owner  = COALESCE(insider_trades.is_ten_pct_owner,  EXCLUDED.is_ten_pct_owner),
         is_other_relation = COALESCE(insider_trades.is_other_relation, EXCLUDED.is_other_relation),
         rule_10b5_1       = COALESCE(insider_trades.rule_10b5_1,       EXCLUDED.rule_10b5_1),
         footnotes         = COALESCE(insider_trades.footnotes,         EXCLUDED.footnotes),
         orig_submission_date = COALESCE(insider_trades.orig_submission_date, EXCLUDED.orig_submission_date),
         -- COALESCE, so a link already decided is never downgraded by a later ingest that could not
         -- decide it. No caller writes 'UNRESOLVED' — /api/refresh holds an unresolvable amendment
         -- back rather than storing one — so this cannot pin a stale negative verdict in place.
         amend_link_basis  = COALESCE(insider_trades.amend_link_basis,  EXCLUDED.amend_link_basis),
         inserted_at       = LEAST(insider_trades.inserted_at,          EXCLUDED.inserted_at)
       RETURNING (xmax = 0) AS inserted, ticker`, params,
    );
    const ins = res.filter((r) => r.inserted).length;
    written += ins;
    enriched += res.length - ins;
    // The tickers of rows this call actually CREATED. /api/refresh marks these for consensus
    // recomputation, and marking an enriched row would generate work for a filing nothing changed
    // about — which is the property its old onConflictDoNothing insert relied on and must keep.
    for (const r of res) if (r.inserted) insertedTickers.push(r.ticker);
  }
  return { written, enriched, missingTimestamp: 0, insertedTickers };
}

/**
 * Record a filing, or a row, we could not store — with the accession and a precise reason.
 *
 * ⚠️ THE SILENT DROP IS ITSELF A DEFECT. The ingest gate used to do `rejected++; continue;` for a
 * symbol it could not read, which is why three years of discarded filings left no trace anywhere to
 * find them by. Every refusal now lands here.
 */
export async function writeQuarantine(query, items) {
  if (!items?.length) return 0;
  let n = 0;
  for (const q of items) {
    try {
      const res = await query(
        `INSERT INTO insider_quarantine (accession, issuer_cik, owner_cik, ticker, filing_date, reason, detail, parsed, raw_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) ON CONFLICT DO NOTHING RETURNING 1`,
        [q.accession, q.issuerCik ?? null, q.ownerCik ?? null, q.ticker ?? null, q.filingDate ?? null,
          // ⚠️ raw_url IS NOT NULL on insider_quarantine. Passing null throws, and because every
          // quarantine write is wrapped in its own try/catch the throw is swallowed — the refusal
          // is silently not recorded, which is the exact failure this table exists to prevent.
          q.reason, String(q.detail ?? '').slice(0, 2000), JSON.stringify(q.parsed ?? null), q.rawUrl ?? ''],
      );
      n += res.length;
    } catch (e) {
      console.error('[form4-write] quarantine write failed', q.accession, String(e?.message || e).slice(0, 160));
    }
  }
  return n;
}

/**
 * A 4/A restates an earlier filing for the same (issuer, owner, period).
 *
 * Mark the superseded originals rather than deleting them, so aggregates can exclude them while the
 * original filing stays on the record — a filing that was made is a fact, and an amendment does not
 * unmake it.
 */
export async function applyAmendments(query, amendments) {
  if (!amendments?.length) return 0;
  let n = 0;
  for (const a of amendments) {
    if (!a.issuerCik || !a.ownerCik || !a.periodOfReport) continue;
    const res = await query(
      `UPDATE insider_trades SET superseded_by = $1
        WHERE issuer_cik = $2 AND owner_cik = $3 AND period_of_report = $4
          AND is_amendment = false AND accession <> $1 AND superseded_by IS NULL

            -- An amendment can only restate a filing that ALREADY EXISTED. Without this bound the

            -- period rule also marks a LATER original superseded by an EARLIER amendment, which is

            -- backwards: STDN filed 4 (07-21), 4/A (07-22) and then a SECOND Form 4 (07-30) for the

            -- same period, and only the first is amended. COALESCE keeps today's behaviour when the

            -- amendment itself is not stored, so this can never silently disable supersession.

            AND filing_date <= COALESCE(

                  (SELECT min(filing_date) FROM insider_trades amd WHERE amd.accession = $1), filing_date)
        RETURNING 1`,
      [a.accession, a.issuerCik, a.ownerCik, a.periodOfReport],
    );
    n += res.length;
  }
  return n;
}

export const __internals = { COLS, keyOf };
