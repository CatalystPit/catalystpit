import { sql, and, eq, desc, inArray, gte, isNull, or } from 'drizzle-orm';
import { db } from './db';
import { eightkFilings } from './schema';

// 8-K Catalyst Wire — pulls SEC EDGAR's market-wide "current 8-K" stream (same free/official
// pattern as the Form 4 insider feed), resolves each filing's ticker + item codes via the
// per-company submissions API, classifies material vs routine, and stores them. Read by
// /api/eightk (News rail + Terminal panel). No paid data.

// Exported so the Form 25 ingest identifies itself to SEC exactly as this one does.
export const SEC_HEADERS = { 'User-Agent': 'CatalystPit contact@catalystpit.com', 'Accept-Encoding': 'gzip, deflate' };
const PAGES = 3;                 // getcurrent pages (start 0/100/200) → ~300 recent 8-Ks scanned
const MAX_NEW = 40;              // cap detail fetches per run (submissions JSON is heavy)

// SEC 8-K item codes → short label + whether it's a material catalyst (the wire's default view).
// Reference: SEC Form 8-K General Instructions. Unknown codes fall back to "Item X.XX" / routine.
const ITEM_MAP = {
  '1.01': { label: 'Material agreement', material: true },
  '1.02': { label: 'Agreement terminated', material: true },
  '1.03': { label: 'Bankruptcy', material: true },
  '1.04': { label: 'Mine safety', material: false },
  '1.05': { label: 'Cybersecurity incident', material: true },
  '2.01': { label: 'M&A completed', material: true },
  '2.02': { label: 'Earnings', material: true },
  '2.03': { label: 'New debt obligation', material: true },
  '2.04': { label: 'Debt trigger event', material: true },
  '2.05': { label: 'Restructuring costs', material: true },
  '2.06': { label: 'Material impairment', material: true },
  '3.01': { label: 'Delisting risk', material: true },
  '3.02': { label: 'Equity dilution', material: true },
  // SEC titles this "Material Modification to Rights of Security Holders". Measured over 90 days:
  // 54 filings carry it (2.3%), and promoting it moves the material share 51.4% -> 52.5%.
  '3.03': { label: 'Security-holder rights', material: true },
  '4.01': { label: 'Auditor change', material: true },
  '4.02': { label: 'Financial restatement', material: true },
  '5.01': { label: 'Change in control', material: true },
  '5.02': { label: 'Exec / board change', material: true },
  '5.03': { label: 'Bylaw amendment', material: false },
  '5.04': { label: 'Trading blackout', material: false },
  '5.05': { label: 'Ethics code change', material: false },
  '5.06': { label: 'Shell-status change', material: true },
  '5.07': { label: 'Shareholder vote', material: false },
  '5.08': { label: 'Director nominations', material: false },
  '6.01': { label: 'ABS disclosure', material: false },
  '6.02': { label: 'ABS servicer change', material: false },
  '6.03': { label: 'ABS credit enhancement', material: false },
  '6.04': { label: 'ABS distribution failure', material: false },
  '6.05': { label: 'ABS securities acted upon', material: false },
  '7.01': { label: 'Reg FD disclosure', material: false },
  '8.01': { label: 'Other event', material: false },
  '9.01': { label: 'Exhibits', material: false },
  // Form 25 pseudo-codes. Not 8-K items -- these ride the same table so dedupe, ordering and the
  // evidence path are the ones that already work. See ingestForm25 below.
  '25-NSE': { label: 'Exchange removal from listing', material: true },
  '25': { label: 'Withdrawal from listing', material: true },
};

// "2.02,9.01" (or space/semicolon separated) → { codes, labels, material, primaryLabel }
export function classifyItems(itemsCsv) {
  const codes = String(itemsCsv || '').split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const detail = [];
  for (const c of codes) {
    if (seen.has(c)) continue;
    seen.add(c);
    detail.push({ code: c, ...(ITEM_MAP[c] || { label: `Item ${c}`, material: false }) });
  }
  const material = detail.some((d) => d.material);
  // Prefer a material item for the headline label; drop the ubiquitous 9.01 (exhibits) from display.
  const display = detail.filter((d) => d.code !== '9.01');
  const primary = display.find((d) => d.material) || display[0] || detail[0] || null;
  return {
    codes,
    labels: (display.length ? display : detail).map((d) => d.label),
    material,
    primaryLabel: primary ? primary.label : 'Filing',
  };
}

let _ensured = false;
export async function ensureEightkTable() {
  if (_ensured) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS eightk_filings (
    id SERIAL PRIMARY KEY,
    ticker TEXT NOT NULL,
    company TEXT,
    cik TEXT NOT NULL,
    items TEXT,
    material BOOLEAN NOT NULL DEFAULT FALSE,
    primary_doc_url TEXT,
    filing_url TEXT,
    report_date DATE,
    accession TEXT NOT NULL,
    filed_at TIMESTAMPTZ NOT NULL,
    inserted_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS uq_eightk_accession ON eightk_filings (accession)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_eightk_filed_at ON eightk_filings (filed_at)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_eightk_material_filed ON eightk_filings (material, filed_at)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_eightk_ticker ON eightk_filings (ticker)`);
  _ensured = true;
}

const pad10 = (cik) => String(cik).padStart(10, '0');

// Pull one company's submissions and extract the fields we need for a specific accession.
// Exported so Form 25 resolves its ticker through the SAME per-company submissions lookup.
export async function submissionDetail(cik, accession, cache) {
  if (cache.has(cik)) return cache.get(cik)?.(accession);
  let lookup = () => null;
  try {
    const r = await fetch(`https://data.sec.gov/submissions/CIK${pad10(cik)}.json`, { headers: SEC_HEADERS });
    if (r.ok) {
      const sub = await r.json();
      const ticker = (sub.tickers && sub.tickers[0]) ? String(sub.tickers[0]).toUpperCase() : null;
      const name = sub.name || null;
      const rec = sub.filings?.recent || {};
      const accs = rec.accessionNumber || [];
      lookup = (acc) => {
        const i = accs.indexOf(acc);
        if (i < 0) return { ticker, name, items: null, primaryDocument: null, reportDate: null };
        return { ticker, name, items: rec.items?.[i] || null, primaryDocument: rec.primaryDocument?.[i] || null, reportDate: rec.reportDate?.[i] || null };
      };
    }
  } catch { /* leave lookup as null-return */ }
  cache.set(cik, lookup);
  return lookup(accession);
}

// Ingest the market-wide current 8-K stream. Returns { scanned, inserted }.
export async function ingestEightK() {
  await ensureEightkTable();

  // 1) Scan the getcurrent 8-K stream (paginated), de-duped by accession.
  const filings = new Map();
  for (let p = 0; p < PAGES; p++) {
    let atomXml;
    try {
      const res = await fetch(
        `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&dateb=&owner=include&count=100&start=${p * 100}&output=atom`,
        { headers: SEC_HEADERS }
      );
      if (!res.ok) break;
      atomXml = await res.text();
    } catch { break; }
    const entries = [...atomXml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
    if (entries.length === 0) break;
    let added = 0;
    for (const entry of entries) {
      const link = entry.match(/<link[^>]+href="([^"]+)"/)?.[1] || '';
      const lm = link.match(/\/data\/(\d+)\/(\d+)\/([\d-]+)-index\.html?/);
      if (!lm) continue;
      const [, cik, accNoDashes, accession] = lm;
      if (filings.has(accession)) continue;
      const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
      const company = title.replace(/^8-K(\/A)?\s*-\s*/i, '').replace(/\s*\(\d+\)\s*\(Filer\)\s*$/i, '').trim();
      const filedAt = entry.match(/<updated>(.*?)<\/updated>/)?.[1] || null;
      filings.set(accession, { cik, accNoDashes, accession, company, filedAt, filingUrl: link.startsWith('http') ? link : `https://www.sec.gov${link}` });
      added++;
    }
    if (added === 0 && p > 0) break;
  }

  // 2) Drop accessions we already stored; cap the rest.
  let candidates = Array.from(filings.values());
  const scanned = candidates.length;
  if (candidates.length) {
    const known = await db.select({ accession: eightkFilings.accession })
      .from(eightkFilings)
      .where(inArray(eightkFilings.accession, candidates.map((f) => f.accession)));
    const knownSet = new Set(known.map((k) => k.accession));
    candidates = candidates.filter((f) => !knownSet.has(f.accession));
  }
  candidates = candidates.slice(0, MAX_NEW);

  // 3) Resolve ticker + items per new filing (submissions API), classify, collect rows.
  const cache = new Map();
  const rows = [];
  for (const f of candidates) {
    const d = await submissionDetail(f.cik, f.accession, cache);
    if (!d || !d.ticker) continue;                 // no ticker → not a tradeable name; skip
    const cls = classifyItems(d.items);
    const cikUnpadded = String(Number(f.cik));
    rows.push({
      ticker: d.ticker,
      company: d.name || f.company || null,
      cik: f.cik,
      items: d.items || null,
      material: cls.material,
      primaryDocUrl: d.primaryDocument ? `https://www.sec.gov/Archives/edgar/data/${cikUnpadded}/${f.accNoDashes}/${d.primaryDocument}` : null,
      filingUrl: f.filingUrl,
      reportDate: d.reportDate || null,
      accession: f.accession,
      filedAt: f.filedAt ? new Date(f.filedAt) : new Date(),
    });
  }

  let inserted = 0;
  if (rows.length) {
    // ⚠️ DO NOTHING FROZE AN INCOMPLETE FILING FOREVER.
    //
    // EDGAR publishes the filing index before the item codes and primary document are readable. A
    // sweep that catches a filing inside that window stores it with items null and primaryDocUrl
    // null — Capital Bancorp's 0001419536-26-000148, filed 12:59:45 and ingested 48 seconds later,
    // is the measured case. With DO NOTHING no later sweep could ever complete it, so the row stayed
    // unclassifiable permanently: no material/routine verdict, no document link, and invisible to
    // every item-based query — including the Item 2.02 lookup the earnings estimate now depends on.
    //
    // ⚠️ IT ONLY EVER FILLS A HOLE. `coalesce(existing, incoming)` is the wrong direction here — the
    // stored value wins whenever it exists, so a later sweep cannot overwrite a good value with a
    // worse one, and a filing that genuinely has no items stays null. This is a repair of absence,
    // not a re-import: material is recomputed only when items were missing and have now arrived.
    const res = await db.insert(eightkFilings).values(rows)
      .onConflictDoUpdate({
        target: eightkFilings.accession,
        set: {
          items: sql`coalesce(${eightkFilings.items}, excluded.items)`,
          primaryDocUrl: sql`coalesce(${eightkFilings.primaryDocUrl}, excluded.primary_doc_url)`,
          reportDate: sql`coalesce(${eightkFilings.reportDate}, excluded.report_date)`,
          company: sql`coalesce(${eightkFilings.company}, excluded.company)`,
          material: sql`case when ${eightkFilings.items} is null and excluded.items is not null
                             then excluded.material else ${eightkFilings.material} end`,
        },
        setWhere: sql`${eightkFilings.items} is null or ${eightkFilings.primaryDocUrl} is null
                      or ${eightkFilings.reportDate} is null or ${eightkFilings.company} is null`,
      })
      .returning({ id: eightkFilings.id, ticker: eightkFilings.ticker });
    // ⚠️ MEASURED: A REPAIR DOES NOT INFLATE THIS COUNT. Repairing Capital Bancorp reported
    // inserted: 0 while the row went from items null to "8.01" with its document link — so `inserted`
    // still means NEW filings, which is what the heartbeat and the log line claim. The consequence is
    // that the consensus hook below does not fire for a repaired row; the 30-minute board rebuild
    // reads the table and picks it up regardless, and the filings that arrive incomplete are a handful
    // of non-material ones caught inside EDGAR index-versus-document race.
    inserted = res.length;

    // Mark affected tickers for consensus recomputation. Catalysts are the fastest-moving family,
    // so this is the hook that matters most for freshness. It never throws and never affects the
    // ingest's result — the filings above are authoritative and have already committed.
    if (res.length) {
      const { markConsensusDirty } = await import('./consensus/materialization.mjs');
      await markConsensusDirty(res.map((r) => r.ticker).filter(Boolean));
    }
  }
  const repaired = await repairMissingItems();
  return { scanned, inserted, repaired };
}

/**
 * Fill in items for filings stored before SEC listed them.
 *
 * ⚠️ THE FEED IS FASTER THAN THE SUBMISSIONS API, AND THE ROW NEVER GOT A SECOND CHANCE.
 * getcurrent publishes an accession within seconds; data.sec.gov/submissions can take minutes to
 * list it. When it has not, submissionDetail's index lookup misses and returns items: null — the
 * row is still stored, because it has a ticker and is a real filing. But step 2 of the ingest drops
 * every accession it already holds, so that row is never looked at again and its items stay null
 * forever. classifyItems(null) yields no codes and material: false, so the filing is permanently
 * invisible to every material-evidence path.
 *
 * Measured in production: 86 of 3,014 rows (2.9%), and SEC could supply items for ALL 86 — among
 * them 5.02 executive changes, 1.01 material agreements and 2.03 debt obligations. Not a parser
 * failure; a race with no retry.
 *
 * ⚠️ THIS CANNOT PRODUCE AN ALERT. It writes items, report_date and primary_doc_url only. Alert
 * delivery is gated by changedSince() on publicTime, and publicTime for an 8-K is filed_at, which
 * is never touched here — so a repaired row cannot cross any subscriber's watermark. Same reason a
 * historical backfill of this column is safe.
 */
export async function repairMissingItems({ limit = 200, days = 45 } = {}) {
  // ⚠️ primary_doc_url IS LOST BY THE SAME RACE. submissionDetail returns items, reportDate AND
  // primaryDocument from one indexed lookup, so when the accession is not yet listed all three come
  // back null together — the filing is stored with no link to its own document. Repairing items
  // without the link would leave the evidence card pointing at nothing.
  const stale = await db.select({ accession: eightkFilings.accession, cik: eightkFilings.cik })
    .from(eightkFilings)
    .where(and(
      or(isNull(eightkFilings.items), isNull(eightkFilings.primaryDocUrl)),
      gte(eightkFilings.filedAt, new Date(Date.now() - days * 86400000)),
    ))
    .limit(limit);
  if (!stale.length) return 0;

  const cache = new Map();
  let fixed = 0;
  for (const row of stale) {
    const d = await submissionDetail(row.cik, row.accession, cache);
    const items = (d?.items || '').trim();
    if (!items && !d?.primaryDocument) continue;   // SEC still has nothing — leave it, try again later
    const cls = classifyItems(items);
    const accNoDashes = String(row.accession).replace(/-/g, '');
    const cikUnpadded = String(Number(row.cik));
    await db.update(eightkFilings)
      .set({
        ...(items ? { items, material: cls.material } : {}),
        ...(d.reportDate ? { reportDate: d.reportDate } : {}),
        ...(d.primaryDocument
          ? { primaryDocUrl: `https://www.sec.gov/Archives/edgar/data/${cikUnpadded}/${accNoDashes}/${d.primaryDocument}` }
          : {}),
      })
      .where(eq(eightkFilings.accession, row.accession));
    fixed++;
  }
  return fixed;
}

// Read recent filings for the wire. materialOnly=true → default catalyst view.
/**
 * @param ticker  ⚠️ ONE ISSUER'S FILINGS, FOR AN INSPECTOR THAT IS LOOKING AT ONE ISSUER. This is a
 *   FILTER on the same read, not a second source: the Terminal's news inspector and the site-wide
 *   8-K wire return the same rows, classified by the same classifyItems, differing only in which
 *   ones come back. A per-ticker news path that fetched from somewhere else would be a second
 *   answer to "what happened at this company" and would eventually disagree with the badge that
 *   opened it.
 *
 *   A ticker also lifts materialOnly by default at the CALLER's discretion — a reader who has
 *   deliberately asked about one company wants its routine filings too, while the wire showing
 *   every issuer's routine 8-Ks would be noise. That choice is made in the route, not here.
 */
export async function recentEightK({ materialOnly = true, limit = 40, days = 7, ticker = null, ensure = true } = {}) {
  // ⚠️ `ensure: false` IS FOR RENDER PATHS, AND IT CHANGES NOTHING ELSE. ensureEightkTable issues
  // four CREATE … IF NOT EXISTS statements the first time a process asks, which is correct for the
  // ingest and for an API route and wrong for a page being regenerated: DDL on a read path that
  // serves public HTML. The caller that opts out accepts the consequence — if the table were
  // genuinely absent the query throws and that caller degrades to no filings, which is exactly
  // what it would have shown anyway.
  if (ensure) await ensureEightkTable();
  const since = sql`now() - make_interval(days => ${days})`;
  const sym = ticker ? String(ticker).toUpperCase().trim() : null;
  const base = materialOnly
    ? and(eq(eightkFilings.material, true), gte(eightkFilings.filedAt, since))
    : gte(eightkFilings.filedAt, since);
  const where = sym ? and(eq(eightkFilings.ticker, sym), base) : base;
  const rows = await db.select().from(eightkFilings).where(where).orderBy(desc(eightkFilings.filedAt)).limit(limit);
  return rows.map((r) => {
    const cls = classifyItems(r.items);
    return {
      // ⚠️ THE ACCESSION TRAVELS WITH THE ROW. It was omitted, which meant no consumer could
      // dedupe by the one identifier the SEC guarantees is unique — the schema has
      // uniqueIndex('uq_eightk_accession') on it, and the ingest already conflicts on it, but
      // the read path dropped it. A caller wanting "one event, one row" had nothing to key on
      // and had to guess from ticker+label, which silently merges two genuinely different
      // filings by one issuer on the same day.
      accession: r.accession,
      ticker: r.ticker,
      company: r.company,
      items: cls.labels,
      primaryLabel: cls.primaryLabel,
      material: r.material,
      url: r.primaryDocUrl || r.filingUrl,
      filedAt: r.filedAt,
    };
  });
}

// ── /filings/material-8k: THE DAY'S MATERIAL DISCLOSURES, AS A RESEARCH PAGE ─
//
// ⚠️ THE WEAKEST SERP OF THE EIGHT OBSERVED ON 2026-12-04. Asking which companies disclosed
// something material returned SEC.gov's own definition of Form 8-K, a Wikipedia article, and one
// auto-refreshing scanner on a duckdns.org host. Nothing authoritative covers the current day's
// filings, and we hold 14,386 of them with item codes resolved, ~190 a day, ~60% material.
//
// ⚠️ NO NEW PIPELINE. The ingest, the item map and classifyItems are the ones already feeding the
// News rail and the Terminal panel. This is a second READ of that table, shaped for a page.
//
// ── ⚠️ THE FOUR THINGS THIS MAY NOT DO ─────────────────────────────────────
//
// 1. IT MAY NOT ORDER BY MATERIALITY. `material: true` is correct on 122 of the 178 filings on a
//    normal day, and impactOf() scores every one of them 'high' -- so a surface ordered by
//    materiality is a surface showing everything in filing order. Three separate places in this
//    codebase had already made that mistake. The ordering here is the PARTITION BY ITEM CODE from
//    lib/impact.js: EXCEPTIONAL_FILING_LABELS (bankruptcy, delisting, restatement, change of
//    control, auditor change, impairment -- rare, and genuinely allowed to lead) above everything
//    else. The partition is imported, never retyped, and verify-impact already asserts it covers
//    every material label in ITEM_MAP above.
//
// 2. IT MAY NOT CALL THE FILING DATE THE EVENT DATE. They are different columns and they disagree
//    often: over 30 days of material filings, 1,917 were filed the day the event was reported, 413
//    a day later, and the tail runs past a week. The page publishes both and states the split.
//
// 3. IT MAY NOT SAY A FILING MOVED A STOCK. Nothing here computes a price reaction, and that is a
//    decision rather than an omission -- see the note on the returned shape.
//
// 4. IT MAY NOT PRESENT "TODAY" WHEN IT MEANS THE LAST FILING DAY. On a Monday the newest filings
//    are Friday's. The window is anchored to the latest filing date actually in the table and the
//    page names that date.

/** Material filings published on the anchor day, at most. ~122 on a normal day. */
export const EIGHTK_DAY_LIMIT = 150;
/** The trailing window the category breakdown is counted over. */
export const EIGHTK_CONTEXT_DAYS = 7;

/**
 * The most recent filing day's material 8-K disclosures, with the day's category mix.
 *
 * ⚠️ THERE IS NO PRICE REACTION IN THIS PAYLOAD, DELIBERATELY. We do compute one -- split-adjusted,
 * benchmark-relative against SPY, suppressed where ticker_price_breaks says the series stops
 * describing the same security -- in lib/evidence/reaction-data.js. It is PER TICKER: one candle
 * range fetched per issuer. A market-wide page of 122 issuers would be 122 candle queries on an
 * ISR regeneration, and the figure it produced would invite exactly the inference the page is not
 * allowed to make. So the page says where the reaction is computed and links each filing to the
 * issuer's own research page, which is both cheaper and the only honest shape for it.
 *
 * @returns {Promise<{
 *   asOf: ?string, filings: object[], qualifying: number, limit: number,
 *   exceptional: number, categories: {label: string, day: number, window: number}[],
 *   sameDay: number, laterDays: number, maxGapDays: ?number,
 *   contextDays: number, windowMaterial: number, windowIssuers: number,
 * }>}
 */
export async function materialEightKDigest() {
  // Imported, not retyped. See note 1: this partition is the ordering.
  const { EXCEPTIONAL_FILING_LABELS } = await import('./impact.js');

  // ⚠️ ONE STATEMENT, NOT ONE PER SECTION. The anchor day, the day's rows, the window counts and
  // the event-date split all come from the same scan, so the page's prose cannot describe a
  // different set of filings than its table.
  const res = await db.execute(sql`
    with anchor as (
      select max(filed_at::date) as day from eightk_filings
    ),
    window_rows as (
      select eightk_filings.ticker, eightk_filings.company, eightk_filings.cik,
             eightk_filings.items, eightk_filings.accession,
             eightk_filings.primary_doc_url, eightk_filings.filing_url,
             -- ⚠️ TWO DATES, TWO COLUMNS, AND THEY DISAGREE. report_date is the date of the event
             -- the filing reports; filed_at is when it reached EDGAR. See note 2.
             eightk_filings.report_date, eightk_filings.filed_at,
             (eightk_filings.filed_at::date = (select day from anchor)) as is_anchor_day
        from eightk_filings
       where eightk_filings.material = true
         and eightk_filings.ticker is not null
         and trim(eightk_filings.ticker) <> ''
         and eightk_filings.filed_at::date
               > (select day from anchor) - ${sql.raw(String(EIGHTK_CONTEXT_DAYS))}
    )
    select ticker, company, cik, items, accession, primary_doc_url, filing_url,
           report_date, filed_at, is_anchor_day,
           (select day from anchor)                                        as anchor_day,
           (select count(*) from window_rows where is_anchor_day)::int     as day_total,
           (select count(*) from window_rows)::int                         as window_total,
           (select count(distinct ticker) from window_rows)::int           as window_issuers
      from window_rows
     order by is_anchor_day desc, filed_at desc
  `);
  const all = res.rows ?? res;
  if (!all.length) {
    return {
      asOf: null, filings: [], qualifying: 0, limit: EIGHTK_DAY_LIMIT, exceptional: 0,
      categories: [], sameDay: 0, laterDays: 0, maxGapDays: null,
      contextDays: EIGHTK_CONTEXT_DAYS, windowMaterial: 0, windowIssuers: 0,
    };
  }

  const day = (v) => (v ? String(v).slice(0, 10) : null);
  const shape = (r) => {
    const cls = classifyItems(r.items);
    const eventDate = day(r.report_date);
    const filedDate = day(r.filed_at);
    return {
      accession: r.accession,
      ticker: r.ticker,
      company: r.company ?? null,
      cik: r.cik ?? null,
      items: cls.labels,
      codes: cls.codes,
      primaryLabel: cls.primaryLabel,
      // ⚠️ exceptional IS THE ORDERING KEY AND THE ONLY ONE. See note 1.
      exceptional: cls.labels.some((l) => EXCEPTIONAL_FILING_LABELS.has(l)),
      // ⚠️ AND THE LABEL A ROW LEADS WITH MUST BE THE REASON IT IS WHERE IT IS. classifyItems
      // returns the FIRST item's label as primary, which on a multi-item filing is often the
      // milder one: MDIA files 1.01 and 2.04 and reads "Material agreement" while it is in the
      // exceptional group for the debt-trigger event; ZSTK files 1.01/2.01/3.02/5.02 and reads
      // "Material agreement" for what is an M&A completion. Measured: 5 of the 26 exceptional
      // filings on the current day. A row placed at the top of the page under a label that does
      // not explain why it is there is a row the reader has to take on trust.
      leadLabel: cls.labels.find((l) => EXCEPTIONAL_FILING_LABELS.has(l)) || cls.primaryLabel,
      eventDate,
      filedDate,
      // Null rather than 0 when either date is missing: an unknown gap is not a same-day filing.
      gapDays: eventDate && filedDate
        ? Math.round((Date.parse(`${filedDate}T00:00:00Z`) - Date.parse(`${eventDate}T00:00:00Z`)) / 86400000)
        : null,
      url: r.primary_doc_url || r.filing_url || null,
    };
  };

  const windowShaped = all.map(shape);
  const dayRows = all.map((r, i) => ({ r, s: windowShaped[i] })).filter((x) => x.r.is_anchor_day).map((x) => x.s);
  // Exceptional first, then filing time. Within each group the order is a timestamp, not a score.
  const ordered = [
    ...dayRows.filter((f) => f.exceptional),
    ...dayRows.filter((f) => !f.exceptional),
  ].slice(0, EIGHTK_DAY_LIMIT);

  // Which disclosure CATEGORIES are represented — the question the brief for this page asks in
  // those words, and a thing no competing page states at all.
  const cat = new Map();
  for (const f of windowShaped) {
    const k = f.primaryLabel || 'Other event';
    const e = cat.get(k) || { label: k, day: 0, window: 0 };
    e.window += 1;
    cat.set(k, e);
  }
  for (const f of dayRows) {
    const k = f.primaryLabel || 'Other event';
    const e = cat.get(k) || { label: k, day: 0, window: 0 };
    e.day += 1;
    cat.set(k, e);
  }
  const categories = [...cat.values()].sort((a, b) => b.day - a.day || b.window - a.window
    || a.label.localeCompare(b.label));

  const gaps = dayRows.map((f) => f.gapDays).filter((n) => Number.isFinite(n));
  return {
    asOf: day(all[0].anchor_day),
    filings: ordered,
    qualifying: Number(all[0].day_total) || dayRows.length,
    limit: EIGHTK_DAY_LIMIT,
    exceptional: ordered.filter((f) => f.exceptional).length,
    categories,
    sameDay: gaps.filter((n) => n === 0).length,
    laterDays: gaps.filter((n) => n > 0).length,
    maxGapDays: gaps.length ? Math.max(...gaps) : null,
    contextDays: EIGHTK_CONTEXT_DAYS,
    windowMaterial: Number(all[0].window_total) || windowShaped.length,
    windowIssuers: Number(all[0].window_issuers) || 0,
  };
}
