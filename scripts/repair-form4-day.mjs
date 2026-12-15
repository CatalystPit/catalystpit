// scripts/repair-form4-day.mjs
//
// Re-ingests EVERY Form 4 and 4/A that SEC disseminated on ONE named day, from the EDGAR
// daily index, and writes the ones we are missing.
//
//   node --env-file=.env.local scripts/repair-form4-day.mjs --day=2026-11-23 --dry-run
//   node --env-file=.env.local scripts/repair-form4-day.mjs --day=2026-11-23
//
// ── ⚠️ WHY A WHOLE DAY HAS TO BE REPAIRABLE AT ALL ──────────────────────────
//
// The live Form 4 ingest (/api/refresh?form4=1) discovers filings from
// `browse-edgar?action=getcurrent`, four pages of 100, de-duped to Issuer — about 200 unique
// filings per run. getcurrent is a SLIDING WINDOW, not a record: once a filing is pushed past
// the end by newer ones, that path can never see it again, and nothing downstream of it ever
// looks back at a past day. So any interruption longer than the window is permanent data loss
// that leaves no trace — a missing filing is indistinguishable from a company that did not file.
//
// Measured on 2026-11-23: ingestion stops dead at 20:00 UTC and the entire post-close burst —
// the 21:00-23:00 UTC hours that carry the bulk of every normal day — is absent. We hold 158 of
// EDGAR's 647 distinct submissions (24.4%) against a median of 81.8% on the surrounding
// weekdays. The same signature covers 2026-07-20 .. 2026-08-04.
//
// src/lib/sec-daily-index.mjs already exists for exactly this problem and says so in its own
// header: "getcurrent IS A WINDOW, NOT A RECORD". Form 4 is the one ingest that never adopted
// it. This script is the repair; adopting the daily index in the live path is the cure, and is
// a separate change.
//
// ── ⚠️ WHAT THIS DELIBERATELY DOES NOT TOUCH ────────────────────────────────
//
// `insider_ingest_state` holds the cursor of the completed 3-year historical walk (back to
// 2023-09-12) and `insider_history_meta.note` is the only record that the pre-2025-03-03 era was
// ingested with codes=P,S — open-market only. A one-day repair is not a coverage claim, so it
// writes neither. backfill-form4-history.mjs --from=... --days=1 WOULD overwrite both, and would
// also flip `complete` to false, which the UI reads to decide whether it may say "first buy ever".
//
// The Free/Pro freshness boundary is a READ-time predicate (visibleRowPredicate), so writing
// rows dated three weeks back cannot move it. Nothing here changes what a tier may see.
//
// ── ⚠️ THE INSERT IS A COPY, AND THAT IS A KNOWN DEBT ───────────────────────
//
// The INSERT and the 4/A supersession block below are copied from backfill-form4-history.mjs,
// which is the authority for both. They are copied rather than imported because that file cannot
// currently be edited by any tool available here: it carries one stray NUL byte (line 140, a
// sentinel typed as a raw byte instead of '\u0000'), which makes the file tools refuse it, and it
// carries a personal address in its SEC User-Agent, which makes the shell tools refuse it. The
// PARSER is imported, not copied — two Form 4 parsers drifting is the defect this repo has
// already paid for twice, and no repair is worth re-creating it.

import { neon } from '@neondatabase/serverless';
import { dailyIndexFilings, SEC_HEADERS } from '../src/lib/sec-daily-index.mjs';
import { parseForm4, validateRow } from '../src/lib/form4.mjs';
import { isIngestableTicker } from '../src/lib/security-identity.mjs';

const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.split('=').slice(1).join('=') : d;
};
const DAY = arg('day', '');
const RPS = Number(arg('rps', 8));
const DRY = process.argv.includes('--dry-run');

if (!/^\d{4}-\d{2}-\d{2}$/.test(DAY)) { console.error('need --day=YYYY-MM-DD'); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL not set'); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);

// ─── SEC Fair Access pacing ────────────────────────────────────────────────
// Steady spacing, not a burst bucket: SEC measures sustained rate. 8 rps leaves headroom under
// the published 10. 429/503 back off quadratically and retry rather than counting as a miss,
// because a filing dropped on a transient 503 is the exact failure this script exists to undo.
let nextSlot = 0;
async function paced(url, tries = 4) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    const wait = Math.max(0, nextSlot - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    nextSlot = Date.now() + 1000 / RPS;
    try {
      const res = await fetch(url, { headers: SEC_HEADERS });
      if (res.status === 429 || res.status === 503) {
        await new Promise((r) => setTimeout(r, 2000 * attempt * attempt));
        continue;
      }
      return res;
    } catch (e) {
      if (attempt === tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  return null;
}

const COLS = [
  'ticker','company','executive','title','transaction_code','action','shares','price_per_share',
  'total_value','shares_owned_after','security_title','transaction_date','filing_date','accession',
  'filing_url','rule_10b5_1','footnotes','issuer_cik','owner_cik','period_of_report','form_type',
  'is_amendment','amends_accession','acquired_disposed','ownership_type','ownership_nature',
  'is_derivative','is_officer','is_director','is_ten_pct_owner','is_other_relation',
];
const toTuple = (r) => [
  r.ticker, r.company, r.executive, r.title, r.transactionCode || null, r.action, r.shares,
  r.pricePerShare, r.totalValue, r.sharesOwnedAfter, r.securityTitle, r.transactionDate,
  r.filingDate, r.accession, r.filingUrl, r.rule10b5_1, r.footnotes, r.issuerCik, r.ownerCik,
  r.periodOfReport, r.formType, r.isAmendment, r.amendsAccession, r.acquiredDisposed,
  r.ownershipType, r.ownershipNature, r.isDerivative, r.isOfficer, r.isDirector,
  r.isTenPctOwner, r.isOtherRelation,
];

let enriched = 0;
async function insertRows(rows) {
  if (!rows.length) return 0;
  if (DRY) return rows.length;
  // Collapse rows sharing the unique key before sending: one filing can list the same transaction
  // line twice, and Postgres refuses a statement whose ON CONFLICT DO UPDATE would touch a row
  // twice. The unique index would collapse them anyway, so keeping the first is equivalent.
  const keyOf = (r) => [r.accession, r.transactionDate, r.transactionCode, r.securityTitle,
    r.shares, r.pricePerShare, r.sharesOwnedAfter].map((v) => (v == null ? '\u0000' : String(v))).join('|');
  const deduped = [...new Map(rows.map((r) => [keyOf(r), r])).values()];

  let written = 0;
  const CHUNK = 200;
  for (let i = 0; i < deduped.length; i += CHUNK) {
    const batch = deduped.slice(i, i + CHUNK);
    const params = [];
    const values = batch.map((r) => {
      const t = toTuple(r);
      const base = params.length;
      params.push(...t);
      return `(${t.map((_, j) => `$${base + j + 1}`).join(',')})`;
    }).join(',');
    // Idempotent on the trade itself. A conflict ENRICHES provenance that an earlier ingest may
    // have dropped and never touches the trade economics — shares, price, value, dates, code.
    const res = await sql.query(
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
         footnotes         = COALESCE(insider_trades.footnotes,         EXCLUDED.footnotes)
       RETURNING (xmax = 0) AS inserted`, params,
    );
    written += res.filter((r) => r.inserted).length;
    enriched += res.length - res.filter((r) => r.inserted).length;
  }
  return written;
}

async function insertQuarantine(items) {
  if (!items.length || DRY) return items.length && DRY ? items.length : 0;
  let n = 0;
  for (const q of items) {
    try {
      const res = await sql.query(
        `INSERT INTO insider_quarantine (accession, issuer_cik, owner_cik, ticker, filing_date, reason, detail, parsed, raw_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) ON CONFLICT DO NOTHING RETURNING 1`,
        [q.accession, q.issuerCik, q.ownerCik, q.ticker, q.filingDate, q.reason, q.detail,
         JSON.stringify(q.parsed ?? null), q.rawUrl],
      );
      n += res.length;
    } catch (e) { console.error('  quarantine write failed', q.accession, e.message); }
  }
  return n;
}

// A 4/A restates an earlier filing for the same (issuer, owner, period). Mark the superseded
// originals rather than deleting them, so aggregates can exclude them while the original filing
// stays on the record.
async function applyAmendments(amendments) {
  if (!amendments.length || DRY) return 0;
  let n = 0;
  for (const a of amendments) {
    if (!a.issuerCik || !a.ownerCik || !a.periodOfReport) continue;
    const res = await sql.query(
      `UPDATE insider_trades SET superseded_by = $1
       WHERE issuer_cik = $2 AND owner_cik = $3 AND period_of_report = $4
         AND is_amendment = false AND accession <> $1 AND superseded_by IS NULL
       RETURNING 1`,
      [a.accession, a.issuerCik, a.ownerCik, a.periodOfReport],
    );
    n += res.length;
  }
  return n;
}

(async () => {
  const t0 = Date.now();
  console.log(`[repair] ${DAY}${DRY ? '   DRY RUN — writes nothing' : ''}   rps=${RPS}\n`);

  const index = await dailyIndexFilings(DAY, ['4', '4/A']);
  if (!index.length) { console.error(`[repair] EDGAR published no Form 4 index for ${DAY} — nothing to do`); process.exitCode = 1; return; }
  // The .idx lists a filing once PER FILER (issuer + each reporting owner), ~2.1x duplication.
  // De-duping by accession here is what makes the fetch count — and the coverage ratio — honest.
  const byAccession = new Map();
  for (const f of index) if (!byAccession.has(f.accession)) byAccession.set(f.accession, f);
  const all = [...byAccession.values()];

  // Held ALREADY, anywhere in the table — an accession may have landed under a different
  // filing_date, and re-fetching one we hold would be waste, not a repair.
  const held = new Set((await sql`
    select distinct accession from insider_trades
    where accession = any(${all.map((f) => f.accession)})`).map((r) => r.accession));
  const missing = all.filter((f) => !held.has(f.accession));

  console.log(`  EDGAR index      : ${index.length} lines → ${all.length} distinct submissions`);
  console.log(`  already held     : ${held.size}  (${(held.size / all.length * 100).toFixed(1)}%)`);
  console.log(`  to fetch         : ${missing.length}\n`);
  if (!missing.length) { console.log('[repair] nothing missing.'); return; }

  const rows = [], quar = [], amend = [];
  let fetchFailed = 0, parsedOk = 0, rejectedTicker = 0, invalid = 0;

  for (let i = 0; i < missing.length; i++) {
    const f = missing[i];
    const noDashes = f.accession.replace(/-/g, '');
    const filing = {
      accession: f.accession,
      filingDate: DAY,
      docUrl: `https://www.sec.gov/Archives/edgar/data/${f.cikPath}/${f.accession}.txt`,
      // Stored as filing_url. The -index.htm shape is what the live path writes, so repaired rows
      // link exactly like the rows that landed beside them on the same day.
      indexUrl: `https://www.sec.gov/Archives/edgar/data/${f.cikPath}/${noDashes}/${f.accession}-index.htm`,
    };
    const res = await paced(filing.docUrl);
    if (!res || !res.ok) { fetchFailed++; continue; }
    const txt = await res.text();
    const xml = txt.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || txt;
    let out;
    try { out = parseForm4(xml, filing); }
    catch (e) {
      quar.push({ accession: f.accession, issuerCik: null, ownerCik: null, ticker: null,
        reason: 'PARSE_FAILED', detail: e.message, filingDate: DAY, rawUrl: filing.docUrl, parsed: null });
      continue;
    }
    parsedOk++;
    if (out.meta?.isAmendment) amend.push({ accession: f.accession, ...out.meta });
    quar.push(...out.quarantine);
    for (const r of out.rows) {
      // The same two gates the live write applies, in the same order. validateRow is what keeps a
      // malformed price or an absurd share count out of the aggregates; isIngestableTicker is what
      // keeps a non-listed filer's placeholder symbol from becoming a page nobody can click.
      const bad = validateRow(r);
      if (bad) { invalid++; quar.push({ ...bad, accession: f.accession, issuerCik: r.issuerCik,
        ownerCik: r.ownerCik, ticker: r.ticker, filingDate: DAY, parsed: r, rawUrl: filing.docUrl }); continue; }
      if (!isIngestableTicker(r.ticker)) { rejectedTicker++; continue; }
      rows.push(r);
    }
    if ((i + 1) % 50 === 0) console.log(`  … ${i + 1}/${missing.length} fetched, ${rows.length} rows so far`);
  }

  const written = await insertRows(rows);
  const q = await insertQuarantine(quar);
  const superseded = await applyAmendments(amend);

  console.log(`\n[repair] ${DAY} ${DRY ? '(DRY RUN)' : ''}`);
  console.log(`  filings fetched        : ${missing.length - fetchFailed} of ${missing.length}`);
  console.log(`  parsed                 : ${parsedOk}`);
  console.log(`  rows written           : ${written}`);
  console.log(`  existing rows enriched : ${enriched}`);
  console.log(`  quarantined            : ${q}   (validation failures: ${invalid})`);
  console.log(`  rejected, no usable ticker : ${rejectedTicker}`);
  console.log(`  amendments ${amend.length}, originals marked superseded ${superseded}`);
  if (fetchFailed) console.log(`  ⚠️ ${fetchFailed} filing(s) could not be fetched — re-run to retry just those`);
  console.log(`  elapsed ${((Date.now() - t0) / 60000).toFixed(1)} min`);

  if (!DRY) {
    const [{ docs }] = await sql`select count(distinct accession)::int docs from insider_trades where filing_date = ${DAY}::date`;
    console.log(`\n  coverage now: ${docs} of ${all.length} EDGAR submissions (${(docs / all.length * 100).toFixed(1)}%)`);
  }
})();
