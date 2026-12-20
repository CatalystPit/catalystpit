// scripts/backfill-issuer-form4.mjs
//
// Recover the Form 4 history of issuers whose filings were discarded for an unreadable symbol.
//
//   node --env-file=.env.local scripts/backfill-issuer-form4.mjs --discover
//   node --env-file=.env.local scripts/backfill-issuer-form4.mjs --ticker=MOG.A --dry-run
//   node --env-file=.env.local scripts/backfill-issuer-form4.mjs --all [--limit=20]
//
// ── ⚠️ THE DEFECT ───────────────────────────────────────────────────────────
//
// Form 4 has one free-text field for the issuer's symbol, and a filing agent's habit is PER ISSUER.
// An agent that types "MOGA/MOGB", "(CALX)" or "NYSE: KRC" types it on every filing it makes for
// that issuer, for years — and isIngestableTicker correctly refuses all of them. The result is not
// a few odd rows: it is companies with NO insider record at all, on a site whose insider pages are
// its main research surface.
//
// ── ⚠️ --discover ASKS OUR OWN DATA, IT DOES NOT GUESS FROM A COMMENT ───────
//
// The affected issuers are found by asking which OPERATING companies in our universe have zero
// Form 4 rows ever: listed on a US exchange, with real revenue in screener_fundamentals (which
// excludes ETFs, trusts, preferred lines and baby bonds — the things that legitimately have no
// insiders), and not one insider_trades row. Then each is resolved to a CIK and checked against
// SEC's own filing index. A company SEC says has filed Form 4s, where we hold none, is this defect.
//
// ── ⚠️ WHERE IT STOPS, AND WHY ──────────────────────────────────────────────
//
// Only filings FILED ON OR AFTER 2025-03-03 are recovered. That is the boundary
// insider_history_meta.note records for the whole corpus: before it, the historical walk stored
// open-market codes only. Pulling full history for these few tickers would make them silently
// better-covered than every other ticker on the site, which would make the one honest sentence we
// publish about coverage false in a new direction.
//
// Attribution is never a string repair. The issuer CIK is resolved against SEC's company_tickers
// file, and a dual-class issuer is split by the class the FILING names in securityTitle — see
// src/lib/issuer-symbol-resolve.mjs. Anything that cannot be resolved that way is quarantined with
// its accession and the precise reason, never dropped and never approximated.

import { neon } from '@neondatabase/serverless';
import { SEC_HEADERS, cikTickerClasses } from '../src/lib/sec-daily-index.mjs';
import { parseForm4, validateRow } from '../src/lib/form4.mjs';
import { isIngestableTicker } from '../src/lib/security-identity.mjs';
import { parseAcceptanceDatetime, filingDayFallback } from '../src/lib/sec-acceptance.mjs';
import { resolveIssuerSymbol } from '../src/lib/issuer-symbol-resolve.mjs';
import { insertTradeRows, writeQuarantine, applyAmendments } from '../src/lib/form4-write.mjs';
import { makeUniverseLookup, makePacer } from '../src/lib/form4-reconcile.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=').slice(1).join('=');
const DRY = process.argv.includes('--dry-run');
const DISCOVER = process.argv.includes('--discover');
const ALL = process.argv.includes('--all');
const TICKER = arg('ticker', '');
const CIK_ARG = arg('cik', '');
const LIMIT = Number(arg('limit', 40));
const RPS = Number(arg('rps', 7));
const FROM = arg('from', '2025-03-03');
const SOURCE = 'backfill-issuer-form4';

if (!process.env.DATABASE_URL) { console.error('DATABASE_URL not set'); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
const query = (q, p) => sql.query(q, p);
const paced = makePacer(RPS);
const pad10 = (cik) => String(cik).replace(/^0+/, '').padStart(10, '0');

/** Operating companies in our universe with no Form 4 row at all. */
async function zeroRowOperatingCompanies() {
  return query(`
    select m.ticker, m.market_cap, m.exchange, coalesce(m.name, s.company) as name
      from screener_meta m
      join screener_fundamentals f on f.ticker = m.ticker
      left join screener_stocks s on s.ticker = m.ticker
      left join (select distinct ticker from insider_trades) i on i.ticker = m.ticker
     where i.ticker is null
       and f.revenue_ttm is not null and f.revenue_ttm > 0
       and m.exchange in ('NYSE','NASDAQ','NYSE American','AMEX','NYSEAMERICAN')
       and m.market_cap > 150000000
     order by m.market_cap desc`, []);
}

/** ticker -> CIK, from SEC's own file. Reversed from cikTickerClasses so there is one source. */
async function tickerToCik() {
  const classes = await cikTickerClasses();
  const m = new Map();
  for (const [cik, list] of classes) {
    for (const { ticker } of list) {
      m.set(ticker, cik);
      m.set(ticker.replace(/-/g, '.'), cik);   // our spelling
    }
  }
  return m;
}

/** Every Form 4 / 4/A SEC says an issuer filed on or after FROM. */
async function issuerForm4Filings(cik) {
  const out = [];
  const pages = [`https://data.sec.gov/submissions/CIK${pad10(cik)}.json`];
  let root = null;
  for (let i = 0; i < pages.length; i++) {
    const r = await paced(pages[i]);
    if (!r || !r.ok) break;
    const j = await r.json();
    if (i === 0) {
      root = j;
      // Older filings live in separate files; only fetch them if the recent block reaches back
      // past our cutoff is NOT guaranteed — i.e. its oldest entry is still newer than FROM.
      const oldest = j.filings?.recent?.filingDate?.slice(-1)[0];
      if (oldest && oldest > FROM) {
        for (const f of j.filings?.files || []) {
          if (!f?.name || (f.filingTo && f.filingTo < FROM)) continue;
          pages.push(`https://data.sec.gov/submissions/${f.name}`);
        }
      }
    }
    const rec = i === 0 ? j.filings?.recent : j;
    if (!rec?.form) continue;
    for (let k = 0; k < rec.form.length; k++) {
      if (rec.form[k] !== '4' && rec.form[k] !== '4/A') continue;
      if (rec.filingDate[k] < FROM) continue;
      out.push({
        accession: rec.accessionNumber[k],
        filingDate: rec.filingDate[k],
        acceptance: rec.acceptanceDateTime?.[k] || null,
      });
    }
  }
  return { filings: out, name: root?.name || null, tickers: root?.tickers || [] };
}

async function backfillIssuer({ cik, label, inUniverse, cikClasses }) {
  const { filings, name } = await issuerForm4Filings(cik);
  if (!filings.length) return { label, cik, name, edgar: 0, held: 0, written: 0, skipped: 'no Form 4 since ' + FROM };

  const accs = filings.map((f) => f.accession);
  const held = new Set((await query(
    `select distinct accession from insider_trades where accession = any($1)`, [accs])).map((r) => r.accession));
  const missing = filings.filter((f) => !held.has(f.accession));

  const stat = { label, cik, name, edgar: filings.length, held: held.size, fetched: 0, written: 0,
    enriched: 0, resolved: 0, unresolved: 0, invalid: 0, quarantined: 0, amendments: 0, superseded: 0,
    byTicker: {} };
  if (!missing.length) return stat;

  const rows = [], quar = [], amend = [];
  const runAt = new Date().toISOString();

  for (const f of missing) {
    const noDashes = f.accession.replace(/-/g, '');
    const docUrl = `https://www.sec.gov/Archives/edgar/data/${String(cik).replace(/^0+/, '')}/${f.accession}.txt`;
    const indexUrl = `https://www.sec.gov/Archives/edgar/data/${String(cik).replace(/^0+/, '')}/${noDashes}/${f.accession}-index.htm`;
    let res;
    try { res = await paced(docUrl); } catch { res = null; }
    if (!res || !res.ok) continue;
    stat.fetched++;
    const txt = await res.text();

    // The submissions index already gives an acceptance time; the filing's own header is preferred
    // because it is the same field the daily-index path reads, so both paths stamp a row alike.
    const accepted = parseAcceptanceDatetime(txt)
      || (f.acceptance ? new Date(f.acceptance.replace(' ', 'T') + (/[Z+]/.test(f.acceptance) ? '' : 'Z')) : null);
    const disseminatedAt = (accepted && !isNaN(accepted) ? accepted : filingDayFallback(f.filingDate)).toISOString();
    const xml = txt.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || txt;

    let out;
    try { out = parseForm4(xml, { accession: f.accession, filingDate: f.filingDate, docUrl, indexUrl }); }
    catch (e) {
      quar.push({ accession: f.accession, reason: 'PARSE_FAILED', detail: e.message, filingDate: f.filingDate, rawUrl: docUrl });
      continue;
    }
    if (out.meta?.isAmendment) amend.push({ accession: f.accession, ...out.meta });
    quar.push(...out.quarantine.map((q) => ({ ...q, filingDate: q.filingDate ?? f.filingDate })));

    const rawSymbol = (xml.match(/<issuerTradingSymbol>([^<]*)</)?.[1] || '').trim();
    for (const r of out.rows) {
      const bad = validateRow(r);
      if (bad) {
        stat.invalid++;
        quar.push({ ...bad, accession: f.accession, issuerCik: r.issuerCik, ownerCik: r.ownerCik,
          ticker: r.ticker, filingDate: f.filingDate, parsed: r, rawUrl: docUrl });
        continue;
      }
      let ticker = r.ticker;
      if (!isIngestableTicker(ticker)) {
        const got = await resolveIssuerSymbol({ rawSymbol: ticker ?? rawSymbol, issuerCik: r.issuerCik || cik,
          securityTitle: r.securityTitle, cikClasses, inUniverse: (t) => inUniverse.sync(t) });
        if (!got.ticker) {
          stat.unresolved++;
          quar.push({ accession: f.accession, issuerCik: r.issuerCik || String(cik), ownerCik: r.ownerCik,
            ticker: ticker ?? rawSymbol, filingDate: f.filingDate, reason: got.reject, detail: got.detail,
            parsed: r, rawUrl: docUrl });
          continue;
        }
        stat.resolved++;
        ticker = got.ticker;
      }
      stat.byTicker[ticker] = (stat.byTicker[ticker] || 0) + 1;
      rows.push({ ...r, ticker, disseminatedAt });
    }
  }

  if (!DRY) {
    if (rows.length) {
      const w = await insertTradeRows(query, rows, { source: SOURCE, recoveredAt: runAt });
      stat.written = w.written; stat.enriched = w.enriched;
    }
    stat.quarantined = await writeQuarantine(query, quar);
    stat.superseded = await applyAmendments(query, amend);
  } else {
    stat.written = rows.length; stat.quarantined = quar.length;
  }
  stat.amendments = amend.length;
  return stat;
}

(async () => {
  const cikClasses = await cikTickerClasses();
  if (!cikClasses.size) { console.error('could not load SEC company_tickers.json — nothing can be resolved'); process.exit(1); }
  const t2c = await tickerToCik();

  // The resolver is synchronous, so universe membership is pre-resolved into a cache it can read.
  const lookup = makeUniverseLookup(query);
  const memo = new Map();
  const inUniverse = {
    async warm(t) { if (!memo.has(t)) memo.set(t, await lookup(t)); },
    sync(t) { return memo.get(String(t || '').toUpperCase()) ?? memo.get(String(t || '').toUpperCase().replace(/-/g, '.')) ?? null; },
  };

  let targets = [];
  if (TICKER || CIK_ARG) {
    const cik = CIK_ARG || t2c.get(TICKER.toUpperCase());
    if (!cik) { console.error(`no SEC CIK for ${TICKER}`); process.exit(1); }
    targets = [{ cik, label: TICKER || `CIK ${cik}` }];
  } else {
    const zero = await zeroRowOperatingCompanies();
    console.log(`Operating companies in our universe with ZERO Form 4 rows: ${zero.length}\n`);
    // Group by CIK: a dual-class issuer appears once per class and must be fetched once.
    const byCik = new Map();
    const noCik = [];
    for (const r of zero) {
      const cik = t2c.get(r.ticker.toUpperCase());
      if (!cik) { noCik.push(r.ticker); continue; }
      if (!byCik.has(cik)) byCik.set(cik, { cik, label: r.ticker, caps: [] });
      byCik.get(cik).caps.push(r.ticker);
    }
    console.log(`  resolve to ${byCik.size} distinct issuer CIK(s)`);
    console.log(`  ${noCik.length} ticker(s) have no CIK in SEC's file (not SEC registrants under that symbol)`);
    if (noCik.length) console.log(`    ${noCik.slice(0, 40).join(' ')}${noCik.length > 40 ? ' …' : ''}`);
    targets = [...byCik.values()].map((x) => ({ ...x, label: x.caps.join('/') }));
    if (DISCOVER) {
      console.log(`\nChecking SEC for Form 4 filings since ${FROM} …\n`);
      // ⚠️ "SEC PUBLISHED N FILINGS" IS NOT "WE ARE MISSING N FILINGS", AND CONFLATING THEM
      // OVERSTATES THE DEFECT ENORMOUSLY. A preferred line or baby bond shares its issuer's CIK
      // with the common stock — TBB with T, HBANL with HBAN, SOJF with SO — so the CIK's Form 4s
      // are very often already held under the PARENT ticker. The zero-rows query that produced this
      // list is per TICKER; the thing that decides whether anything is recoverable is per ACCESSION.
      // The first version of this report printed the filing count and called it recoverable.
      let affected = 0, missingTotal = 0, seenTotal = 0;
      for (const t of targets.slice(0, LIMIT)) {
        const { filings: fs, name } = await issuerForm4Filings(t.cik);
        seenTotal += fs.length;
        let miss = 0;
        if (fs.length) {
          const accs = fs.map((f) => f.accession);
          const held = new Set((await query(
            `select distinct accession from insider_trades where accession = any($1)`, [accs]))
            .map((r) => r.accession));
          miss = fs.length - held.size;
          if (miss > 0) { affected++; missingTotal += miss; }
        }
        console.log(`  ${String(fs.length).padStart(4)} SEC  ${String(miss).padStart(4)} MISSING  `
          + `${t.label.padEnd(16)} CIK ${String(t.cik).padStart(8)}  ${String(name ?? '').slice(0, 38)}`);
      }
      console.log(`\n${affected} of ${Math.min(LIMIT, targets.length)} checked issuers have Form 4 filings `
        + `we hold NONE of; ${missingTotal} filings missing out of ${seenTotal} SEC published since ${FROM}.`);
      console.log('A 0 in the MISSING column means the CIK\'s filings are already held under the parent');
      console.log('common ticker — a preferred line or baby bond, not a defect.');
      console.log('Re-run with --all to recover the rest.');
      return;
    }
    if (!ALL) { console.log('\nPass --discover to check SEC, or --all to recover.'); return; }
    targets = targets.slice(0, LIMIT);
  }

  console.log(`\nBackfilling ${targets.length} issuer(s)${DRY ? '  — DRY RUN' : ''}, filings since ${FROM}\n`);
  const all = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    // Warm universe membership for every class SEC lists for this CIK, before the sync resolver runs.
    for (const c of cikClasses.get(String(t.cik).replace(/^0+/, '')) || []) {
      await inUniverse.warm(c.ticker.toUpperCase());
      await inUniverse.warm(c.ticker.toUpperCase().replace(/-/g, '.'));
    }
    process.stdout.write(`[${String(i + 1).padStart(2)}/${targets.length}] ${String(t.label).padEnd(14)} `);
    let s;
    try { s = await backfillIssuer({ cik: t.cik, label: t.label, inUniverse, cikClasses }); }
    catch (e) { console.log(`ERROR ${String(e.message).slice(0, 90)}`); continue; }
    all.push(s);
    console.log(`${String(s.edgar).padStart(4)} SEC filings, held ${String(s.held).padStart(4)} → `
      + `+${s.written} rows${s.resolved ? `, ${s.resolved} resolved by CIK` : ''}`
      + `${s.unresolved ? `, ${s.unresolved} UNRESOLVED` : ''}`
      + `${Object.keys(s.byTicker).length ? `   ${Object.entries(s.byTicker).map(([k, v]) => `${k}:${v}`).join(' ')}` : ''}`);
  }

  const sum = (k) => all.reduce((a, b) => a + (b[k] || 0), 0);
  console.log(`\n  issuers touched     : ${all.length}`);
  console.log(`  SEC filings seen    : ${sum('edgar')}`);
  console.log(`  rows written        : ${sum('written')}`);
  console.log(`  resolved by CIK     : ${sum('resolved')}`);
  console.log(`  UNRESOLVED (quarantined with reason) : ${sum('unresolved')}`);
  console.log(`  validation-quarantined rows          : ${sum('invalid')}`);
  console.log(`  amendments ${sum('amendments')}, originals superseded ${sum('superseded')}`);
})();
