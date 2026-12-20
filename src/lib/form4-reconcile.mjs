// FORM 4 RECONCILIATION — close the gap getcurrent structurally cannot close.
//
// ── ⚠️ THE FAILURE THIS PREVENTS ────────────────────────────────────────────
//
// /api/refresh?form4=1 discovers filings from browse-edgar?action=getcurrent: four pages of 100,
// de-duped to Issuer, about 200 unique filings per run, every minute. That is a SLIDING WINDOW, not
// a record. Once a filing is pushed past the end by newer ones, that path can never see it again,
// and until now nothing downstream ever re-read a past day.
//
// So any interruption longer than the window was permanent, traceless data loss. Measured: a
// ~19-hour outage on 2026-11-23 cost 489 of 647 submissions, and 19 further days in July and August
// 2026 lost ~3,500 more. A missing filing is indistinguishable from a company that did not file,
// which is how a public page came to say a trust sold on 185 days when the real number was 187.
//
// ── ⚠️ BOTH SOURCES ARE KEPT. THIS DOES NOT REPLACE getcurrent ──────────────
//
//   getcurrent    seconds old, incomplete  → a filing is seen within one cron tick
//   daily index   complete, up to a day old → nothing stays missed
//
// They dedupe on the accession, which is already the conflict key. Prompt discovery stays exactly
// as it is; this is the net underneath it.
//
// ── ⚠️ A DAY IS NEVER "DONE" BECAUSE WE TRIED ONCE ──────────────────────────
//
// State is per DAY, in form4_reconcile_state, with an attempt counter. A day is complete only when
// every submission EDGAR disseminated is either stored or explained by the filing itself. A day
// that still has unfetched submissions stays pending and is retried on the next run, until the
// attempt cap — at which point it becomes 'exhausted' and stops consuming budget, visibly, rather
// than being retried forever or forgotten silently.

import { dailyIndexFilings, SEC_HEADERS, cikTickerClasses } from './sec-daily-index.mjs';
import { parseForm4, validateRow } from './form4.mjs';
import { isIngestableTicker } from './security-identity.mjs';
import { parseAcceptanceDatetime, filingDayFallback } from './sec-acceptance.mjs';
import { resolveIssuerSymbol } from './issuer-symbol-resolve.mjs';
import { insertTradeRows, writeQuarantine, applyAmendments, writeReportingOwners } from './form4-write.mjs';

export const RECONCILE_SOURCE = 'form4-reconcile';
export const MAX_ATTEMPTS = 6;

export async function ensureReconcileState(query) {
  await query(`CREATE TABLE IF NOT EXISTS form4_reconcile_state (
    day date PRIMARY KEY,
    edgar_submissions int NOT NULL DEFAULT 0,
    held int NOT NULL DEFAULT 0,
    recovered int NOT NULL DEFAULT 0,
    rows_written int NOT NULL DEFAULT 0,
    unresolved int NOT NULL DEFAULT 0,
    remaining int NOT NULL DEFAULT 0,
    attempts int NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'pending',
    last_error text,
    first_seen timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now())`, []);
  await query(`CREATE INDEX IF NOT EXISTS idx_f4recon_status ON form4_reconcile_state (status, day DESC)`, []);
}

/** A steady spacing pacer. SEC measures a sustained rate across the client, not a burst bucket. */
export function makePacer(rps = 6) {
  let next = 0;
  return async function paced(url, tries = 3) {
    for (let attempt = 1; attempt <= tries; attempt++) {
      const wait = Math.max(0, next - Date.now());
      if (wait) await new Promise((r) => setTimeout(r, wait));
      next = Date.now() + 1000 / rps;
      try {
        const res = await fetch(url, { headers: SEC_HEADERS });
        if (res.status === 429 || res.status === 503) {
          await new Promise((r) => setTimeout(r, 1500 * attempt * attempt));
          continue;
        }
        return res;
      } catch (e) {
        if (attempt === tries) throw e;
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
    return null;
  };
}

/**
 * Does OUR universe carry this security, and under which spelling?
 *
 * ⚠️ MEMBERSHIP IS CHECKED, NEVER ASSUMED. SEC lists securities we do not carry, and SEC writes a
 * share class with a DASH where this product writes a DOT. Both spellings are tried and whichever
 * one we actually hold is returned — the mapping is never invented, which is the difference between
 * resolving an identifier and guessing one.
 *
 * ⚠️ AND NOT security_identity. That table is built FROM SEC's company_tickers.json, so it carries
 * SEC's spelling: it holds MOG-A, BF-A, HEI-A, CRD-A and no dotted form of any of them. Checking it
 * made every dual-class lookup "succeed" by handing back the dash spelling it had just been given —
 * a ticker with no page, no price history and no screener row. Measured:
 *
 *     MOG-A   security_identity 1   screener_meta 0   candles 0
 *     MOG.A   security_identity 0   screener_meta 1   candles 325
 *
 * The tradeable universe is screener_meta and screener_stocks, which hold the dot spelling only
 * (0 dash-suffixed rows out of all of screener_meta). Those are the tables that decide whether a
 * ticker has a page to attribute a transaction to, so those are the tables this asks. The dot form
 * is tried FIRST for the same reason.
 */
export function makeUniverseLookup(query) {
  const cache = new Map();
  return async function inUniverse(secTicker) {
    const up = String(secTicker || '').toUpperCase();
    if (!up) return null;
    if (cache.has(up)) return cache.get(up);
    let found = null;
    for (const cand of [up.replace(/-/g, '.'), up]) {
      const rows = await query(
        `select 1 from screener_meta where ticker = $1
          union all select 1 from screener_stocks where ticker = $1 limit 1`, [cand]);
      if (rows.length) { found = cand; break; }
    }
    cache.set(up, found);
    return found;
  };
}

/**
 * Reconcile ONE filing day against EDGAR's daily index.
 *
 * @param {object} o
 * @param {(q:string,p:any[])=>Promise<any[]>} o.query
 * @param {string} o.day            YYYY-MM-DD
 * @param {number} o.deadline       epoch ms this must return by; the budget is respected strictly,
 *                                  because a function killed past maxDuration never records state
 *                                  and the failure then looks like a stale heartbeat instead.
 * @param {number} [o.maxFetch]     hard cap on SEC document fetches for this day
 * @param {Function} [o.paced]      shared pacer, so several days in one run share one rate budget
 */
export async function reconcileDay({ query, day, deadline, maxFetch = 400, paced = makePacer(), inUniverse }) {
  const stat = { day, edgar: 0, heldBefore: 0, held: 0, recovered: 0, fetched: 0, written: 0,
    enriched: 0, quarantined: 0, resolved: 0, unresolved: 0, unresolvedRows: 0, amendments: 0, superseded: 0,
    remaining: 0, truncated: false, noIndex: false };

  const index = await dailyIndexFilings(day, ['4', '4/A']);
  if (!index.length) { stat.noIndex = true; return stat; }

  const byAcc = new Map();
  for (const f of index) if (!byAcc.has(f.accession)) byAcc.set(f.accession, f);
  const all = [...byAcc.values()];
  stat.edgar = all.length;

  const accs = all.map((f) => f.accession);
  const held = new Set((await query(
    `select distinct accession from insider_trades where accession = any($1)`, [accs])).map((r) => r.accession));
  // A submission already explained by a TERMINAL reason is not re-fetched every run forever. It is
  // still counted as a gap, because an explained absence is an absence.
  const explained = new Set((await query(
    `select distinct accession from insider_quarantine
      where accession = any($1) and reason like 'SYMBOL_UNRESOLVED%'`, [accs])).map((r) => r.accession));
  stat.held = held.size;
  stat.heldBefore = held.size;

  const missing = all.filter((f) => !held.has(f.accession) && !explained.has(f.accession));
  if (!missing.length) { stat.remaining = all.length - held.size; return stat; }

  const cikClasses = await cikTickerClasses();
  const rows = [], quar = [], amend = [], owners = [];
  const unresolvedAccessions = new Set();
  const runAt = new Date().toISOString();

  for (const f of missing) {
    if (Date.now() > deadline || stat.fetched >= maxFetch) { stat.truncated = true; break; }
    const noDashes = f.accession.replace(/-/g, '');
    const docUrl = `https://www.sec.gov/Archives/edgar/data/${f.cikPath}/${f.accession}.txt`;
    const indexUrl = `https://www.sec.gov/Archives/edgar/data/${f.cikPath}/${noDashes}/${f.accession}-index.htm`;

    let res;
    try { res = await paced(docUrl); } catch { res = null; }
    if (!res || !res.ok) continue;
    stat.fetched++;
    const txt = await res.text();

    const accepted = parseAcceptanceDatetime(txt);
    const disseminatedAt = (accepted || filingDayFallback(day)).toISOString();
    const xml = txt.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || txt;

    let out;
    try { out = parseForm4(xml, { accession: f.accession, filingDate: day, docUrl, indexUrl }); }
    catch (e) {
      quar.push({ accession: f.accession, reason: 'PARSE_FAILED', detail: e.message, filingDate: day, rawUrl: docUrl });
      continue;
    }
    if (out.meta?.isAmendment) amend.push({ accession: f.accession, ...out.meta });
    // ⚠️ THE REPORTING OWNERS, WHICH THE PARSER HAS ALWAYS RETURNED AND NOTHING EVER STORED. This is
    // the positive evidence of common beneficial ownership that the economic-duplicate rule needs; see
    // writeReportingOwners in form4-write.mjs and drizzle/0036. Collected for every filing, amendment
    // or not, because a joint filing is exactly the case where owner_cik on the trade row is null.
    if (out.meta?.ownerCiks?.length) {
      owners.push({ accession: f.accession, ownerCiks: out.meta.ownerCiks });
    }
    quar.push(...out.quarantine.map((q) => ({ ...q, filingDate: q.filingDate ?? day })));

    const rawSymbol = (xml.match(/<issuerTradingSymbol>([^<]*)</)?.[1] || '').trim();
    for (const r of out.rows) {
      const bad = validateRow(r);
      if (bad) {
        quar.push({ ...bad, accession: f.accession, issuerCik: r.issuerCik, ownerCik: r.ownerCik,
          ticker: r.ticker, filingDate: day, parsed: r, rawUrl: docUrl });
        continue;
      }
      if (isIngestableTicker(r.ticker)) { rows.push({ ...r, disseminatedAt }); continue; }

      // The symbol field is unusable. Resolve the ISSUER instead — see issuer-symbol-resolve.mjs.
      const got = await resolveIssuerSymbol({
        rawSymbol: r.ticker ?? rawSymbol, issuerCik: r.issuerCik, securityTitle: r.securityTitle,
        cikClasses, inUniverse,
      });
      if (got.ticker) { stat.resolved++; rows.push({ ...r, ticker: got.ticker, disseminatedAt }); continue; }
      // ⚠️ COUNT SUBMISSIONS, NOT ROWS. `remaining` is a count of submissions, and the completeness
      // test below subtracts one from the other. Counting unresolved ROWS here made a single filing
      // with 11 unresolvable RSU lines look like 11 explained submissions, which could mark a day
      // 'complete' while real gaps were still open.
      unresolvedAccessions.add(f.accession);
      stat.unresolvedRows++;
      quar.push({ accession: f.accession, issuerCik: r.issuerCik, ownerCik: r.ownerCik,
        ticker: r.ticker ?? rawSymbol, filingDate: day, reason: got.reject, detail: got.detail,
        parsed: r, rawUrl: docUrl });
    }
  }

  if (rows.length) {
    const w = await insertTradeRows(query, rows, { source: RECONCILE_SOURCE, recoveredAt: runAt });
    stat.written = w.written; stat.enriched = w.enriched;
  }
  // ⚠️ AFTER the trades, and never able to fail them. See writeReportingOwners: a filing whose owners
  // we could not record is still a filing we hold, and the rule degrades to "cannot tell" — which is
  // where it already is. Throwing here would turn an enrichment into a lost ingest.
  stat.reportingOwners = await writeReportingOwners(query, owners, { source: RECONCILE_SOURCE });
  stat.quarantined = await writeQuarantine(query, quar);
  stat.superseded = await applyAmendments(query, amend);
  stat.amendments = amend.length;

  const [{ docs }] = await query(
    `select count(distinct accession)::int docs from insider_trades where accession = any($1)`, [accs]);
  stat.remaining = all.length - docs;
  stat.recovered = Math.max(0, docs - stat.heldBefore);
  // A submission whose every storable row was unresolvable is an EXPLAINED absence, not a retry.
  stat.unresolved = [...unresolvedAccessions].filter((a) => !rows.some((r) => r.accession === a)).length;
  stat.held = docs;
  return stat;
}

/** Persist a day's outcome and decide whether it is finished, retryable, or exhausted. */
export async function recordReconcileDay(query, stat) {
  if (stat.noIndex) return 'no-index';
  const unexplainedLeft = Math.max(0, stat.remaining - stat.unresolved);
  const status = unexplainedLeft === 0 ? 'complete' : 'pending';
  const rows = await query(
    `INSERT INTO form4_reconcile_state
       (day, edgar_submissions, held, recovered, rows_written, unresolved, remaining, attempts, status, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,1,$8,now())
     ON CONFLICT (day) DO UPDATE SET
       edgar_submissions = EXCLUDED.edgar_submissions,
       held              = EXCLUDED.held,
       recovered         = form4_reconcile_state.recovered + EXCLUDED.recovered,
       rows_written      = form4_reconcile_state.rows_written + EXCLUDED.rows_written,
       unresolved        = EXCLUDED.unresolved,
       remaining         = EXCLUDED.remaining,
       attempts          = form4_reconcile_state.attempts + 1,
       status            = CASE
                             WHEN EXCLUDED.status = 'complete' THEN 'complete'
                             WHEN form4_reconcile_state.attempts + 1 >= ${MAX_ATTEMPTS} THEN 'exhausted'
                             ELSE 'pending' END,
       updated_at        = now()
     RETURNING status`,
    [stat.day, stat.edgar, stat.held, stat.recovered, stat.written, stat.unresolved, stat.remaining, status]);
  return rows[0]?.status ?? status;
}

/** The days a run should look at: a recent window, plus anything still pending from before. */
export async function daysToReconcile(query, { lookback = 10, now = Date.now(), maxPending = 10 } = {}) {
  const recent = [];
  for (let i = 1; i <= lookback; i++) {
    const d = new Date(now - i * 86_400_000);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    recent.push(d.toISOString().slice(0, 10));
  }
  const pending = (await query(
    `select to_char(day,'YYYY-MM-DD') d from form4_reconcile_state
      where status = 'pending' order by day desc limit $1`, [maxPending])).map((r) => r.d);
  return [...new Set([...recent, ...pending])].sort().reverse();
}
