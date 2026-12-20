// scripts/reattribute-malformed-tickers.mjs
//
//   node --env-file=.env.local scripts/reattribute-malformed-tickers.mjs --dry-run
//   node --env-file=.env.local scripts/reattribute-malformed-tickers.mjs
//
// ── ⚠️ THE ROWS WERE NEVER DISCARDED. THEY WERE FILED UNDER A NON-TICKER ────
//
// The working assumption for most of 2026-12-16 was that Form 4s with an unreadable issuer symbol
// were rejected at the ingest gate. They were not. They are in `insider_trades`, stored under the
// literal string the filer typed:
//
//     "Z AND ZG"  230 rows      "NYSE: VTEX"  88      "GEF, GEF-B"  85      "ASX:LNW"  71
//     "NYSE: KRC"  53           "BIO BIO.B"   51      "CRDA CRDB"   49      "(CALX)"   44
//     "MOGA/MOGB"  41           "(SIRI)"      35      "LEN, LEN.B"  35      "N O G"    32
//
// 51 distinct values, 1,181 rows, 709 filings — and every one maps to exactly ONE issuer CIK.
//
// That is a better problem than a missing one. Nothing has to be re-fetched from SEC: the
// transaction data is already stored and correct, and only the `ticker` column is wrong. So this is
// a pure re-attribution, and it is reversible — the original string is recorded in
// `insider_quarantine` for every row it touches before anything is updated.
//
// ── ⚠️ WHY THIS IS SAFE TO RUN ─────────────────────────────────────────────
//
//   the unique key      is (accession, transaction_date, transaction_code, security_title, shares,
//                       price_per_share, shares_owned_after). `ticker` is NOT in it, so an UPDATE
//                       can never collide with an existing row.
//   the alert cron      selects `inserted_at > watermark`. These rows keep their original
//                       inserted_at — which is correct, they WERE ingested then — so moving them to
//                       the right ticker cannot email anyone about a year-old filing.
//   the Free/Pro gate   reads the same unchanged inserted_at. No row changes tier.
//
// ── ⚠️ ATTRIBUTION IS BY CIK, NEVER BY REPAIRING THE STRING ────────────────
//
// "(CALX)" is obviously Calix and "MOGA/MOGB" is obviously Moog, and unwrapping either would be a
// guess dressed as a parse — de-slashing the second gives "MOGA.MOGB", a well-formed symbol for a
// security that does not exist. Every row is resolved through src/lib/issuer-symbol-resolve.mjs:
// the issuer CIK against SEC's own ticker file, split by the share class the filing itself names in
// securityTitle, and REFUSED when the filing does not say which class. Zillow's "Z AND ZG" is the
// case it must refuse — Class A is ZG and Class C is Z, and nothing in the data says so.

import { neon } from '@neondatabase/serverless';
import { isIngestableSymbol } from '../src/lib/ticker-symbol.mjs';
import { cikTickerClasses } from '../src/lib/sec-daily-index.mjs';
import { resolveIssuerSymbol } from '../src/lib/issuer-symbol-resolve.mjs';

const DRY = process.argv.includes('--dry-run');
const sql = neon(process.env.DATABASE_URL);
const query = (q, p) => sql.query(q, p);

const cikClasses = await cikTickerClasses();
if (!cikClasses.size) { console.error('could not load SEC company_tickers.json'); process.exit(1); }

const universe = new Map();
for (const r of await sql`select ticker from screener_meta union select ticker from screener_stocks`) {
  universe.set(String(r.ticker).toUpperCase(), r.ticker);
}
const inUniverse = (t) => {
  const up = String(t || '').toUpperCase();
  return universe.get(up.replace(/-/g, '.')) ?? universe.get(up) ?? null;
};

const distinct = (await sql`select distinct ticker from insider_trades`).map((r) => r.ticker);
const malformed = distinct.filter((t) => !isIngestableSymbol(t));
console.log(`${malformed.length} malformed ticker value(s) in insider_trades${DRY ? '   — DRY RUN' : ''}\n`);

let moved = 0, refused = 0, touchedRows = 0;
const plan = [];

for (const raw of malformed) {
  const rows = await query(
    `select id, issuer_cik, owner_cik, accession, security_title, filing_date,
            coalesce(filing_url, '') as filing_url
       from insider_trades where ticker = $1`, [raw]);
  // Group by the resolution so one UPDATE serves each target ticker — a dual-class issuer
  // legitimately splits into two.
  const byTarget = new Map();
  const refusals = [];
  for (const r of rows) {
    const got = await resolveIssuerSymbol({
      rawSymbol: raw, issuerCik: r.issuer_cik, securityTitle: r.security_title, cikClasses, inUniverse,
    });
    if (got.ticker) {
      if (!byTarget.has(got.ticker)) byTarget.set(got.ticker, []);
      byTarget.get(got.ticker).push(r.id);
    } else {
      refusals.push({ ...r, reject: got.reject, detail: got.detail });
    }
  }

  const summary = [...byTarget.entries()].map(([t, ids]) => `${t}:${ids.length}`).join(' ');
  console.log(`  "${raw}"  ${rows.length} rows  ->  ${summary || '(none)'}`
    + (refusals.length ? `   REFUSED ${refusals.length}` : ''));
  if (refusals.length) console.log(`        ${refusals[0].reject}: ${String(refusals[0].detail).slice(0, 120)}`);

  plan.push({ raw, targets: summary, moved: rows.length - refusals.length, refused: refusals.length });
  moved += byTarget.size ? 1 : 0;
  touchedRows += rows.length - refusals.length;
  refused += refusals.length;

  if (DRY) continue;

  for (const [target, ids] of byTarget) {
    // ⚠️ RECORD THE ORIGINAL STRING BEFORE CHANGING IT. Without this the re-attribution is not
    // reversible and there is no evidence of what the filer actually typed.
    for (const r of rows.filter((x) => ids.includes(x.id))) {
      await query(
        `insert into insider_quarantine (accession, issuer_cik, owner_cik, ticker, filing_date, reason, detail, raw_url)
         values ($1,$2,$3,$4,$5,'SYMBOL_REATTRIBUTED',$6,$7) on conflict do nothing`,
        [r.accession, r.issuer_cik, r.owner_cik, raw, r.filing_date,
          `filer typed ${JSON.stringify(raw)}; resolved by issuer CIK ${r.issuer_cik} to ${target}`,
          r.filing_url || '']);
    }
    await query(`update insider_trades set ticker = $1 where id = any($2)`, [target, ids]);
  }
  for (const r of refusals) {
    await query(
      `insert into insider_quarantine (accession, issuer_cik, owner_cik, ticker, filing_date, reason, detail, raw_url)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing`,
      [r.accession, r.issuer_cik, r.owner_cik, raw, r.filing_date, r.reject, String(r.detail).slice(0, 2000), r.filing_url||'']);
  }
}

console.log(`\n  malformed values resolved at least partly : ${moved} of ${malformed.length}`);
console.log(`  rows re-attributed                        : ${touchedRows}`);
console.log(`  rows REFUSED and left where they are      : ${refused}`);
console.log(DRY ? '\n  DRY RUN — nothing was written.'
  : '\n  Original strings are recorded in insider_quarantine as SYMBOL_REATTRIBUTED.');
