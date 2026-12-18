// ═══════════════════════════════════════════════════════════════════════════
//  STORING WHAT EACH TICKER ACTUALLY IS
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ ITS OWN TABLE, AND THAT IS THE STRUCTURAL POINT OF THIS FILE.
//
// asset_type used to live in screener_meta, where the nightly meta fetcher owns the row. That
// fetcher cannot supply an instrument type — SEC and Tiingo do not carry one — so it returned
// `assetType: null` and the upsert wrote that null over the stored label on every ticker it
// touched. The classification did not go stale; it was consumed, a few thousand rows a night, by a
// job reporting success. Coverage reached 297 of 18,056 before anyone looked.
//
// Guarding that one upsert with coalesce stops the bleeding, and that guard is in place. It does not
// stop the NEXT writer of that row from doing the same thing for the same reason, because the real
// defect is that a fact with one source was living in a row owned by another. So the classification
// now has a table of its own, with its own provenance column and its own CHECK constraint, written
// by this module alone. Nothing that refreshes company metadata can reach it.
//
// ⚠️ AND IT IS READ FROM A LISTING VENUE. www.nasdaqtrader.com is an approved data host, the symbol
// directory is free and public, and it states the instrument in words plus the venue's own ETF flag.
// See security-type.mjs for the classifier and the held-out measurement against 6,556 labels.
import { db } from '../db.js';
import { sql } from 'drizzle-orm';
import { licensedFetch } from '../licensing/providers.mjs';
import {
  parseSymbolDirectory, classifyListedSecurity, classifyFromName, corroborateCommon, SECURITY_TYPES,
} from './security-type.mjs';

/** The directory, listing every US-listed symbol and what it is. */
export const SYMBOL_DIRECTORY_URL = 'https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt';

export const TYPE_SOURCE_LISTED = 'nasdaqtrader:symdir';
export const TYPE_SOURCE_NAME = 'name:security-identity';
export const TYPE_SOURCE_SEC = 'sec:filer-forms';

export async function ensureSecurityTypeTable() {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS security_asset_type (
    ticker      text PRIMARY KEY,
    asset_type  text NOT NULL,
    evidence    text,
    venue       text,
    source      text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_sec_asset_type ON security_asset_type (asset_type)`);
  // ⚠️ THE DATABASE REFUSES AN UNSOURCED OR UNRECOGNISED ROW, for the reason sec_xbrl_facts does.
  // A provenance column application code is trusted to populate is a column that will one day be
  // NULL — it has already happened once in this codebase, to screener_meta.source. And an asset_type
  // outside the known vocabulary is a typo that would silently never match a filter.
  await db.execute(sql`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_security_asset_type_source') THEN
      ALTER TABLE security_asset_type ADD CONSTRAINT ck_security_asset_type_source
        CHECK (source LIKE 'nasdaqtrader:%' OR source LIKE 'sec:%' OR source LIKE 'name:%');
    END IF;
  END $$`);
  await db.execute(sql.raw(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_security_asset_type_value') THEN
      ALTER TABLE security_asset_type ADD CONSTRAINT ck_security_asset_type_value
        CHECK (asset_type IN (${SECURITY_TYPES.map((t) => `'${t}'`).join(', ')}));
    END IF;
  END $$`));
}

/**
 * Fetch, classify and store the asset type for every ticker in the screener universe.
 *
 * @param {{log?: (s: string) => void, fetchImpl?: typeof fetch}} opts
 */
export async function ingestSecurityTypes({ log = () => {}, fetchImpl = licensedFetch } = {}) {
  await ensureSecurityTypeTable();

  const res = await fetchImpl(SYMBOL_DIRECTORY_URL, { headers: { 'User-Agent': 'CatalystPit/1.0' } });
  if (!res.ok) return { ok: false, reason: `symbol-directory-http-${res.status}` };
  const master = parseSymbolDirectory(await res.text());
  // ⚠️ A SHORT FILE IS A FAILED FILE, NOT A SMALL MARKET. If nasdaqtrader serves an error page or a
  // truncated response, parsing it yields a handful of rows, and writing those would mark every
  // other ticker unclassifiable on the next pass. The US listed universe does not drop below ~8,000.
  if (master.size < 8000) return { ok: false, reason: `symbol-directory-too-small-${master.size}` };
  log(`symbol directory: ${master.size} symbols`);

  const uni = await db.execute(sql`select ticker from screener_stocks`);
  const universe = (uni.rows ?? uni).map((r) => r.ticker);

  const idRows = await db.execute(sql`select ticker, name from security_identity where name is not null`);
  const names = new Map((idRows.rows ?? idRows).map((r) => [r.ticker, r.name]));

  // ticker → filer type, used ONLY to corroborate a listed symbol whose name names no instrument.
  const ftRows = await db.execute(sql`
    select distinct f.ticker, t.filer_type
      from (select distinct ticker, cik from sec_xbrl_facts) f
      join sec_filer_type t on t.cik = f.cik`);
  const filerType = new Map((ftRows.rows ?? ftRows).map((r) => [r.ticker, r.filer_type]));
  log(`universe ${universe.length} · names ${names.size} · filer types ${filerType.size}`);

  const rows = [];
  const tally = {};
  const reasons = new Map();
  for (const ticker of universe) {
    const m = master.get(ticker);
    let out = null;
    if (m) {
      const r = classifyListedSecurity(m);
      // ⚠️ A WEAK ANSWER LOSES TO THE ISSUER'S OWN FILINGS. classifyListedSecurity marks a type weak
      // when it rests on a word that is a name as often as it is an instrument — today that is
      // "Trust", which appears in the legal name of most mortgage REITs. An operating company filing
      // 10-K and 10-Q is not a closed-end fund, and that is a fact rather than a tie-break.
      const corr = (r.weak || !r.type)
        ? corroborateCommon({ filerType: filerType.get(ticker), listed: true })
        : { type: null };
      if (corr.type) {
        out = { type: corr.type, evidence: `${m.name.slice(0, 90)} [${corr.reason}]`, venue: m.exchange || null, source: TYPE_SOURCE_SEC };
      } else if (r.type) {
        out = { type: r.type, evidence: m.name.slice(0, 120), venue: m.exchange || null, source: TYPE_SOURCE_LISTED };
      } else {
        reasons.set(r.reason, (reasons.get(r.reason) || 0) + 1);
      }
    } else {
      const n = names.get(ticker);
      const r = classifyFromName(n);
      if (r.type) out = { type: r.type, evidence: String(n).slice(0, 120), venue: null, source: TYPE_SOURCE_NAME };
      else reasons.set(r.reason, (reasons.get(r.reason) || 0) + 1);
    }
    if (!out) continue;
    tally[out.type] = (tally[out.type] || 0) + 1;
    rows.push({ ticker, ...out });
  }

  let wrote = 0;
  for (let i = 0; i < rows.length; i += 400) {
    const batch = rows.slice(i, i + 400);
    const values = batch.map((r) => sql`(${r.ticker}, ${r.type}, ${r.evidence}, ${r.venue}, ${r.source}, now())`);
    await db.execute(sql`
      insert into security_asset_type (ticker, asset_type, evidence, venue, source, updated_at)
      values ${sql.join(values, sql`, `)}
      on conflict (ticker) do update set
        asset_type = excluded.asset_type, evidence = excluded.evidence,
        venue = excluded.venue, source = excluded.source, updated_at = now()`);
    wrote += batch.length;
  }
  log(`classified ${rows.length} of ${universe.length} · wrote ${wrote}`);
  log('by type: ' + Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' · '));
  log('unclassified: ' + [...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' · '));

  return { ok: true, universe: universe.length, classified: rows.length, wrote, tally };
}

/** ticker → asset type, for the screener rebuild. */
export async function loadSecurityTypes() {
  const res = await db.execute(sql`select ticker, asset_type from security_asset_type`);
  return new Map((res.rows ?? res).map((r) => [r.ticker, r.asset_type]));
}
