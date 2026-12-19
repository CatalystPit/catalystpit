import { db } from '../../../lib/db';
import { extractItemImage } from '../../../lib/news-media.mjs';
import { insiderTrades as insiderTradesTable } from '../../../lib/schema';
import { inArray, sql } from 'drizzle-orm';
import { recordJobRun } from '../../../lib/job-heartbeat';
import { isIngestableTicker } from '../../../lib/security-identity.mjs';
import { neon } from '@neondatabase/serverless';
// ⚠️ ONE PARSER NOW. This file carried its own copy of parseForm4 for the per-minute cron, and the
// two drifted in BOTH directions: the local copy read <nonDerivativeTable> only, so 194 of 207
// code-C conversions were stored holding one leg of two, while the shared parser took the FIRST
// <rptOwnerCik> and stapled owner A's identifier to owner B's transactions on every joint filing.
// The corrections went the other way too — the ticker gate, the joint-owner refusal and the
// hand-typed accession reference lived only here. form4.mjs now holds all of it, and this route
// composes it instead of re-implementing it.
import { parseForm4, validateRow, normalizeDate } from '../../../lib/form4.mjs';
import { insertTradeRows, writeQuarantine } from '../../../lib/form4-write.mjs';
import { parseAcceptanceDatetime } from '../../../lib/sec-acceptance.mjs';

// How many rows the last insert refused for an unusable ticker, surfaced in the form4 heartbeat
// so a parser regression is visible in /api/health rather than only in the logs.
let lastInsiderReject = 0;
// How many filings in the last run carried no readable <ACCEPTANCE-DATETIME>. A day where this is
// large means the fetch is returning something other than a full submission, which would otherwise
// look exactly like a healthy run.
let acceptanceFallbacks = 0;

// The raw parameterised runner form4-write.mjs composes against. drizzle's `db` is still the client
// for everything else in this file; insertTradeRows is deliberately driver-level SQL so the backfill
// scripts, the reconciler and this route all issue the SAME statement.
let _neonClient;
const rawQuery = (q, p) => (_neonClient ??= neon(process.env.DATABASE_URL)).query(q, p);

export const runtime = 'nodejs';
export const maxDuration = 60;

const SEC_HEADERS = { 'User-Agent': 'CatalystPit contact@catalystpit.com' };

const KV_TOKEN     = process.env.KV_REST_API_TOKEN;
const CRON_SECRET  = process.env.CRON_SECRET;

const NEWS_TICKERS = ['AAPL','MSFT','NVDA','TSLA','AMZN','META','GOOGL','AMD','NFLX','GOOG','JPM','BAC','XOM','WMT','COIN','PLTR','BA','DIS','UBER','SHOP'];

async function kvSet(key, value) {
  await fetch(
    `https://powerful-grouper-86116.upstash.io/set/${encodeURIComponent(key)}?ex=14400`,
    { method:'POST', headers:{ Authorization:`Bearer ${KV_TOKEN}`, 'Content-Type':'text/plain' }, body:value }
  );
  console.log(`✅ ${key}`);
}

async function kvGet(key) {
  try {
    const r = await fetch(
      `https://powerful-grouper-86116.upstash.io/get/${encodeURIComponent(key)}`,
      { headers: { Authorization: `Bearer ${KV_TOKEN}` } }
    );
    if (!r.ok) return null;
    const { result } = await r.json();
    return result ?? null;
  } catch { return null; }
}

/**
 * THE TICKER TAPE, PRICED FROM THE LICENSED PROVIDER.
 *
 * ⚠️ THIS WAS FOURTEEN FINNHUB QUOTES EVERY FIVE MINUTES, AND IT WAS THE MOST PUBLIC EXPOSURE IN THE
 * PRODUCT. The results were written to catalystpit:ticker_tape and catalystpit:market_snapshot, which
 * are read by the homepage (CatalystPit.jsx), the Terminal and NewsFeed.jsx — and NewsFeed's own
 * comment records that the tape stays on the public path for SIGNED-OUT visitors. /api/market serves
 * the same keys with no authentication at all. So an unlicensed vendor's prices were the first thing
 * an anonymous visitor saw.
 *
 * One getQuotes() call now covers the whole set — fewer requests than the throttled per-symbol loop it
 * replaces — and there is no second provider behind it. If Tiingo cannot answer, this returns {} and
 * the caller's existing guard refuses to overwrite the last good tape, which is the correct failure:
 * a slightly stale tape rather than an unlicensed one.
 */
async function fetchStockPrices(tickers) {
  try {
    const { getQuotes } = await import('../../../lib/market-data');
    const { lastSessionChange } = await import('../../../lib/market/eod-change.mjs');
    const { changeForPrice } = await import('../../../lib/market/settled-change.mjs');
    // realtime:false — the tape is a single shared KV value served to everyone, including signed-out
    // readers, so it must never contain an entitled real-time print.
    const quotes = await getQuotes(tickers, { realtime: false });

    // ⚠️ THE FALLBACK ONLY, NOW THAT THE FEED ANSWERS FOR ITSELF. realtime:false means every price
    // here is a settled close, and getQuotes reports that close's own session return when it holds
    // the two closes needed. These licensed candles cover the case it cannot: a quote whose live
    // print was unavailable, so price degraded to prevClose and the payload spans one close only.
    // changeForPrice() accepts a row from here ONLY when its close is the price being published.
    const eod = await lastSessionChange(Object.keys(quotes || {}));

    const out = {};
    for (const [sym, q] of Object.entries(quotes || {})) {
      const price = Number(q?.price);
      if (!Number.isFinite(price) || price <= 0) continue;

      // ⚠️ THIS PAIRED A PRICE FROM ONE SESSION WITH A PERCENTAGE FROM ANOTHER, AND SAID NOTHING.
      //
      // `price` comes from the quote feed and carries TODAY's settled close. `session` comes from
      // the stored daily candles, which a cron writes after the bell, so between the close and that
      // run the newest stored session is YESTERDAY's. The old code took the feed's price, took the
      // candles' percentage, stamped it 'last_session' — truthfully, it IS a settled return — and
      // never checked the two described the same day. Measured on production 2026-11-23:
      //
      //   NVDA  price 165.05 (2026-11-23 close)   changePct -14.01% (2026-11-20 session)
      //   SPY   price 722.29 (2026-11-23 close)   changePct  -3.64% (2026-11-20 session)
      //
      // Friday crashed and Monday was the best session since 2025, so every row on the homepage
      // was red with an inverted sign on the biggest up-day in market history.
      //
      // changeForPrice() will not publish a candle session whose close is not the price beside it,
      // and prefers the feed's own two closes when it has them. One rule, one module, tested.
      const chg = changeForPrice({
        price,
        prevClose: q?.prevClose,
        asOf: q?.asOf,
        // ⚠️ ASK THE QUOTE WHAT ITS FIGURE MEANS RATHER THAN GUESSING FROM WHETHER IT IS SET.
        // This was `maybeN(q.changePct)` treated as "intraday if present", which was right only
        // while a settled quote always reported null. It no longer does — a settled close now
        // reports its real session return — so presence alone would stamp a settled figure
        // 'intraday' and tell a reader a closed market was moving.
        intradayPct: q?.changeBasis === 'intraday' ? q?.changePct : null,
        session: eod.get(sym),
      });

      out[sym] = {
        price: +price.toFixed(2),
        // ⚠️ NO `: 0` ANYWHERE ON THIS PATH, AND THERE WERE TWO. Both the change and the
        // percentage fell back to literal zero when the inputs were missing, so a quote with
        // nothing to say about movement arrived indistinguishable from a stock that closed exactly
        // flat — and rendered red, because chgC treats 0 as "not positive". Unknown is null and
        // renders as a dash; zero is reserved for a genuine flat close.
        change: chg.change == null ? null : +chg.change.toFixed(2),
        changePct: chg.changePct == null ? null : +chg.changePct.toFixed(2),
        // ⚠️ SAY WHICH SESSION THE PERCENTAGE DESCRIBES. Without it a reader cannot tell a
        // settled return from an intraday one, and the two mean different things on the same page.
        changeBasis: chg.changeBasis,
        changeSession: chg.changeSession,
      };
    }
    return out;
  } catch { return {}; }
}

/**
 * BTC IS NO LONGER PRICED. CoinGecko is a commercial provider whose redistribution rights we have not
 * established, and there is no approved crypto source to move to — Tiingo's entitlement here is
 * equities. Substituting another commercial crypto API would be the same error with a different name.
 *
 * ⚠️ RETURNS {} RATHER THAN A ZERO. A price of 0 renders as a real number on a tape; an absent symbol
 * simply does not appear, because every consumer already filters on `price > 0`. The BTC-USD entry
 * drops out of the tape and the snapshot, and nothing claims a value it does not have.
 */
async function fetchCrypto() {
  return {};
}

// ─── Form 4 helpers ─────────────────────────────────────────────────────────
//
// ⚠️ extractFormValue, extractFormText and decodeEntities USED TO LIVE HERE, as a second copy of
// the four helpers in form4.mjs. They went with the parser that used them. normalizeDate is now
// imported from form4.mjs rather than redefined, because the two copies differed: this one did
// `d.match(...)` and threw on a non-string, the shared one does `String(d).match(...)`. It is
// imported at the top of this file with the parser.

async function throttledBatch(items, concurrency, gapMs, worker) {
  const out = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const results = await Promise.all(batch.map(worker));
    out.push(...results);
    if (i + concurrency < items.length) await new Promise(r => setTimeout(r, gapMs));
  }
  return out;
}

/**
 * Fill in `amendsAccession` / `amendLinkBasis` on freshly parsed amendment rows, and mark the
 * filings they supersede.
 *
 * ⚠️ IT ASKS ONLY THE SEC'S OWN METADATA. Candidates are the non-amendment filings for this issuer
 * filed on the date the amendment states — nothing about matching shares, prices or codes, which
 * would be a coincidence promoted to a lineage claim.
 */
/**
 * Put freshly parsed rows on the ticker their issuer actually owns.
 *
 * ⚠️ TWO INDEXED LOOKUPS PER DISTINCT (ticker, issuerCik), NOT A CORPUS SCAN. The repair script builds
 * the whole authority table because it is repairing every row; here only the handful of filings in this
 * run matter, so the same question is asked pointwise against idx_insider_ticker_action_date and
 * idx_insider_issuer_cik. The DECISION is authoritativeTicker either way — one rule, two callers.
 */
async function relocateMisfiledTickers(rows) {
  const { buildTickerAuthority, authoritativeTicker } = await import('../../../lib/insider-ticker-authority.mjs');
  const pairs = new Map();
  for (const r of rows) {
    if (!r.ticker || !r.issuerCik) continue;
    pairs.set(`${r.ticker}|${r.issuerCik}`, { ticker: r.ticker, issuerCik: r.issuerCik });
  }
  for (const p of pairs.values()) {
    try {
      // Who holds this ticker, and does this issuer hold one of its own? Counted, not assumed.
      const held = await db.execute(sql`
        SELECT issuer_cik AS cik, count(*)::int AS n FROM insider_trades
         WHERE ticker = ${p.ticker} AND issuer_cik IS NOT NULL GROUP BY 1`);
      const own = await db.execute(sql`
        SELECT ticker, count(*)::int AS n FROM insider_trades
         WHERE issuer_cik = ${p.issuerCik} AND ticker ~ '^[A-Z][A-Z0-9.-]{0,9}$' GROUP BY 1`);
      const counts = [
        ...(held.rows ?? held ?? []).map((x) => ({ ticker: p.ticker, issuerCik: x.cik, n: x.n })),
        ...(own.rows ?? own ?? []).map((x) => ({ ticker: x.ticker, issuerCik: p.issuerCik, n: x.n })),
      ];
      const to = authoritativeTicker(p, buildTickerAuthority(counts));
      if (!to) continue;
      for (const r of rows) if (r.ticker === p.ticker && r.issuerCik === p.issuerCik) r.ticker = to;
      console.log(`[form4] ${p.ticker} belongs to another issuer; ${p.issuerCik} filed under ${to}`);
    } catch (e) {
      // The filed symbol is the fallback. A lookup failure must never stop a filing being stored.
      console.log(`[form4] ticker authority check failed for ${p.ticker}: ${e.message}`);
    }
  }
}

async function resolveLineageForRows(rows) {
  const amendments = new Map();
  for (const r of rows) {
    if (!r.isAmendment || !r.origSubmissionDate || !r.issuerCik) continue;
    if (!amendments.has(r.accession)) amendments.set(r.accession, r);
  }
  if (!amendments.size) return;

  const { resolveAmendment, LINK_BASIS } = await import('../../../lib/form4-lineage.mjs');
  for (const [accession, r] of amendments) {
    try {
      // Candidates are the issuer's non-amendment filings submitted on the stated date — plus, when
      // the filer named an accession outright, that filing too, since it need not share the date.
      const named = r.lineage?.accessionRefs?.length ? r.lineage.accessionRefs : [''];
      const res_ = await db.execute(sql`
        SELECT DISTINCT accession, issuer_cik, owner_cik, filing_date::text AS filing_date,
               period_of_report::text AS period_of_report
          FROM insider_trades
         WHERE issuer_cik = ${r.issuerCik}
           AND coalesce(is_amendment, false) = false
           AND (filing_date = ${r.origSubmissionDate}::date OR accession = ANY(${named}))`);
      const res = resolveAmendment(
        { isAmendment: true, issuerCik: r.issuerCik,
          ownerCiks: r.lineage?.ownerCiks?.length ? r.lineage.ownerCiks : (r.ownerCik ? [r.ownerCik] : []),
          periodOfReport: r.periodOfReport, origSubmissionDate: r.origSubmissionDate,
          accessionRefs: r.lineage?.accessionRefs ?? [] },
        (res_.rows ?? res_ ?? []).map((c) => ({
          accession: c.accession, issuerCik: c.issuer_cik, ownerCik: c.owner_cik,
          filingDate: c.filing_date, periodOfReport: c.period_of_report,
        })),
        accession,
      );
      for (const row of rows) {
        if (row.accession !== accession) continue;
        row.amendsAccession = res.accession;
        row.amendLinkBasis = res.basis;
      }
      if (res.basis === LINK_BASIS.DETERMINISTIC || res.basis === LINK_BASIS.EXPLICIT) {
        await db.execute(sql`
          UPDATE insider_trades SET superseded_by = ${accession}
           WHERE accession = ${res.accession} AND coalesce(superseded_by, '') = ''`);
      }
    } catch (e) {
      // Lineage is an improvement to the row, never a precondition for storing the filing.
      console.log(`[form4] lineage unresolved for ${accession}: ${e.message}`);
    }
  }
}

// ⚠️ THE INLINE parseForm4 THAT USED TO SIT HERE IS GONE — 182 lines of it.
//
// It was the live path, and the shared parser in lib/form4.mjs was the backfill path, and the two
// disagreed about what a Form 4 contains. The headline difference: this copy read
// <nonDerivativeTable> ONLY, on the stated reasoning that "derivatives belong to /options-flow,
// not /insiders". The consequence was not a missing page — it was 194 of 207 code-C conversions
// stored holding one leg of a two-leg transaction, a filing PRESENT but half empty, which the
// reconciler cannot heal because it only looks for absent accessions.
//
// Everything this copy did better than the shared parser moved INTO the shared parser first, so
// nothing was traded away for the derivative table:
//   • the isIngestableTicker gate            → form4.mjs reports it; enforced at the write below
//   • the joint-filing ownerCik refusal      → form4.mjs now refuses too (it took the FIRST one)
//   • the hand-typed accessionRefs lineage   → form4.mjs now carries it
//
// The four relation flags and acquired_disposed this copy also parsed could never be written from
// here at all: they are columns on insider_trades that src/lib/schema.js does not declare, so
// drizzle dropped them silently on every insert. Measured on October 2026 — 14,307 rows, is_officer
// set on 0 of them. form4-write.mjs writes them by name, which is the other half of why the write
// moved there too.

const FORM4_PAGES = 4;   // getcurrent pages (start 0,100,200,300) → ~200 unique filings/run
const SEEN_KEY = 'catalystpit:insider:seen_accessions';

async function fetchForm4Trades() {
  acceptanceFallbacks = 0;   // module state on a warm instance; a stale count is worse than none
  try {
    // Scan several pages of SEC's live Form 4 stream so post-close bursts aren't missed.
    // Each filing appears 2x (Issuer + reporting-owner views) — de-dupe to Issuer.
    const filings = new Map();
    for (let p = 0; p < FORM4_PAGES; p++) {
      const atomRes = await fetch(
        `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&dateb=&owner=include&count=100&start=${p * 100}&output=atom`,
        { headers: SEC_HEADERS }
      );
      if (!atomRes.ok) { console.log(`❌ SEC atom p${p}: HTTP ${atomRes.status}`); break; }
      const entries = [...(await atomRes.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1]);
      if (entries.length === 0) break;                 // past the end of the stream
      let added = 0;
      for (const entry of entries) {
        const title = entry.match(/<title>(.*?)<\/title>/)?.[1] || '';
        if (!title.includes('(Issuer)')) continue;
        const link = entry.match(/<link[^>]+href="([^"]+)"/)?.[1] || '';
        const lm = link.match(/\/data\/(\d+)\/(\d+)\/([\d-]+)-index\.htm/);
        if (!lm) continue;
        const [, cik, accessionNoDashes, accessionWithDashes] = lm;
        if (filings.has(accessionWithDashes)) continue;
        // ⚠️ <updated> IS THE ACCEPTANCE INSTANT, AND THIS LINE USED TO THROW AWAY THE TIME.
        //
        // getcurrent stamps each entry with the moment SEC accepted the submission, offset and all:
        // "2026-12-18T20:21:54-05:00". Checked against the <ACCEPTANCE-DATETIME> header of the same
        // three filings' full submissions — 20261218202154, to the second. So the dissemination
        // instant insider_trades.inserted_at is supposed to hold was already in hand on this path,
        // and `.split('T')[0]` discarded it. It is kept now as the fallback for a submission whose
        // header is unreadable; see the fetch worker below for the precedence.
        const updatedRaw = entry.match(/<updated>(.*?)<\/updated>/)?.[1] || '';
        const filingDate = updatedRaw.split('T')[0] || '';
        filings.set(accessionWithDashes, { accession: accessionWithDashes, cik, accessionNoDashes, indexUrl: link, filingDate, updatedRaw });
        added++;
      }
      if (added === 0 && p > 0) break;                 // nothing new on this page → stop paging
    }

    // Only fetch details (2 SEC reqs each) for accessions we haven't handled — skip what's already
    // in Postgres AND a rolling KV "seen" set (also stops re-parsing derivative-only filings every run).
    let candidates = Array.from(filings.values());
    const scanned = candidates.length;
    let seen = [];
    try { const s = await kvGet(SEEN_KEY); if (s) seen = JSON.parse(s); } catch { /* ignore */ }
    const seenSet = new Set(seen);
    if (candidates.length > 0) {
      const known = await db.select({ accession: insiderTradesTable.accession })
        .from(insiderTradesTable)
        .where(inArray(insiderTradesTable.accession, candidates.map(f => f.accession)));
      known.forEach(k => seenSet.add(k.accession));
    }
    candidates = candidates.filter(f => !seenSet.has(f.accession));
    console.log(`📋 SEC: ${scanned} unique Form 4 scanned · ${scanned - candidates.length} skipped (seen) · ${candidates.length} new`);

    // ── ⚠️ ONE REQUEST PER FILING NOW, NOT TWO, AND IT CARRIES THE ACCEPTANCE STAMP ──
    //
    // This used to fetch index.json to discover the ownership document's filename, then fetch that
    // document. The FULL SUBMISSION text file is a fixed URL — no discovery needed — and it contains
    // both the ownership XML and the <ACCEPTANCE-DATETIME> header. So the SEC request budget per
    // filing HALVES while the path gains the one field it was missing. This is the same document,
    // read the same way, as form4-reconcile.mjs and every repair script: one definition of the
    // dissemination instant across every path that writes this table.
    const results = await throttledBatch(candidates, 5, 600, async (f) => {
      const docUrl = `https://www.sec.gov/Archives/edgar/data/${f.cik}/${f.accession}.txt`;
      const empty = { rows: [], quarantine: [] };
      try {
        const res = await fetch(docUrl, { headers: SEC_HEADERS });
        if (!res.ok) return empty;
        const body = await res.text();

        // ── ⚠️ THE PRECEDENCE, AND WHY THE LAST RESORT IS now() AND NOT END-OF-DAY ──
        //
        //   1. <ACCEPTANCE-DATETIME> from the submission header — the SEC's own statement, and the
        //      field sec-acceptance.mjs exists to interpret (it is Eastern wall-clock with no
        //      offset, and both DST zones occur).
        //   2. the atom <updated> stamp — the same instant, with an explicit offset, already held.
        //   3. now().
        //
        // filingDayFallback() — 17:30 ET on the filing date, which the RECONCILER uses — is wrong
        // here and is deliberately not called. The reconciler only ever works on past days, so
        // 17:30 is in the past for it. On this path the filing day is TODAY, so 17:30 ET would be a
        // FUTURE timestamp, and /api/cron/insider-alerts selects `inserted_at > watermark AND
        // inserted_at <= runStart` before advancing the watermark to runStart: a future stamp falls
        // outside this run's window and is then stepped over by the next one. The row would never
        // alert at all. now() is what this path already effectively wrote and is never more than a
        // few minutes after the true instant, so it is the honest floor.
        const accepted = parseAcceptanceDatetime(body);
        const fromAtom = f.updatedRaw ? new Date(f.updatedRaw) : null;
        const disseminatedAt = (accepted
          ?? (fromAtom && !Number.isNaN(+fromAtom) ? fromAtom : null)
          ?? new Date()).toISOString();
        if (!accepted) acceptanceFallbacks++;

        const xml = body.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || body;
        const out = parseForm4(xml, { ...f, docUrl });
        return {
          rows: out.rows.map((r) => ({ ...r, disseminatedAt })),
          // A refusal the parser already made — a filing with no trading symbol at all. It is
          // carried to the write so it lands in insider_quarantine with its accession, rather than
          // being counted and forgotten. `parsed` is not re-stamped: it is the parser's record.
          quarantine: out.quarantine.map((q) => ({ ...q, filingDate: q.filingDate ?? f.filingDate })),
        };
      } catch (e) {
        console.log(`⚠️ Filing ${f.accession}: ${e.message}`);
        return empty;
      }
    });

    // Remember what we just processed so we don't re-fetch it next run (cap keeps the KV value small).
    const processed = candidates.map(f => f.accession);
    if (processed.length > 0) {
      try { await kvSet(SEEN_KEY, JSON.stringify([...processed, ...seen].slice(0, 600))); } catch { /* ignore */ }
    }

    const rows = results.flatMap((r) => r?.rows ?? []);
    const quarantine = results.flatMap((r) => r?.quarantine ?? []);
    const codeCounts = rows.reduce((acc, t) => {
      acc[t.transactionCode || '?'] = (acc[t.transactionCode || '?'] || 0) + 1;
      return acc;
    }, {});
    const deriv = rows.filter((r) => r.isDerivative).length;
    // ⚠️ THE DERIVATIVE COUNT IS LOGGED BECAUSE ITS ABSENCE WAS THE DEFECT. A run that reports 0
    // derivative rows against a normal transaction count is the old behaviour returning, and that
    // is invisible in every other signal — the filings are PRESENT, just half empty.
    console.log(`📊 Form 4 transactions: ${rows.length} total (${deriv} derivative, ${rows.length - deriv} non-derivative)`
      + ` · ${quarantine.length} quarantined · codes=${JSON.stringify(codeCounts)}`
      + (acceptanceFallbacks ? ` · ⚠️ ${acceptanceFallbacks} without an acceptance stamp` : ''));
    return { rows, quarantine };
  } catch (e) {
    console.log(`❌ fetchForm4Trades: ${e.message}`);
    return { rows: [], quarantine: [] };
  }
}

// ── Detect generic placeholder images (Yahoo's purple "fi" thing, etc.) ──
// ⚠️ isPlaceholderImage MOVED TO lib/news-media.mjs so the wire path and the RSS path cannot
// disagree about what counts as junk media. Same list, same order, imported above.

// ─── RSS helpers (no XML parser dep; mirrors fetchSECInsiders' regex approach) ─
function extractTag(itemXml, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`);
  const m = itemXml.match(re);
  if (!m) return null;
  let content = m[1].trim();
  const cdata = content.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) content = cdata[1].trim();
  return content
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'").replace(/&#x2014;/g, '—').replace(/&#x2019;/g, "'");
}

function extractAttr(itemXml, tagName, attrName) {
  const re = new RegExp(`<${tagName}[^>]*\\b${attrName}="([^"]*)"`);
  const m = itemXml.match(re);
  return m ? m[1] : null;
}

async function fetchRSS(url, sourceName, rank, opts = {}) {
  const { cap = null } = opts;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CatalystPit/1.0; +contact@catalystpit.com)' },
    });
    if (!res.ok) {
      console.log(`❌ RSS ${sourceName}: HTTP ${res.status}`);
      return [];
    }
    const xml = await res.text();
    const items = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(m => m[0]);

    const articles = items.map(item => {
      const title = extractTag(item, 'title');
      const link  = extractTag(item, 'link');
      if (!title || !link) return null;

      // ⚠️ THE SAME EXTRACTOR THE WIRE PATH USES, so the two cannot disagree about what counts as
      // an image. This chain used to take the first `url` attribute it found on three tags, which
      // missed images embedded in content:encoded, and would happily have taken a media:content
      // pointing at a VIDEO — medium and type are checked now. See lib/news-media.mjs.
      const media = extractItemImage(item);
      const image_url = media && !media.logoish ? media.url : null;

      let published = null;
      const pubDate = extractTag(item, 'pubDate');
      if (pubDate) {
        const d = new Date(pubDate);
        if (!isNaN(d.getTime())) published = d.toISOString();
      }

      return {
        title,
        source: sourceName,
        url: link,
        image_url, // junk media is filtered by isUsableImageUrl inside the extractor
        published,
        ticker: null,
        _provider: `rss-${sourceName.toLowerCase().replace(/\s+/g, '-')}`,
        _rank: rank,
      };
    }).filter(Boolean);

    return cap ? articles.slice(0, cap) : articles;
  } catch (e) {
    console.log(`❌ RSS ${sourceName}: ${e.message}`);
    return [];
  }
}

// ── Press-release wires (PR Newswire / GlobeNewswire / Business Wire) ──
// Free public RSS. Stored in a SEPARATE pool (catalystpit:wire_news) that is NOT Claude-enriched,
// so adding them costs nothing extra. Ticker pulled from the "(NASDAQ: XYZ)" pattern in the title.
const WIRE_TICKER_RE = /\((?:NASDAQ|NYSE(?:\s*American|\s*Arca)?|NYSEAMERICAN|AMEX|OTCMKTS|OTCQB|OTCQX|OTC|CBOE|BATS)\s*[:\-]\s*([A-Z][A-Z.\-]{0,6})\)/i;
function extractWireTicker(title) {
  const m = (title || '').match(WIRE_TICKER_RE);
  return m ? m[1].toUpperCase().replace(/[.\-]+$/, '') : null;
}
function wireCategory(title) {
  const t = (title || '').toLowerCase();
  if (/(earnings|quarter|q[1-4]\b|full[- ]year|results|revenue|\beps\b|guidance)/.test(t)) return 'Earnings';
  if (/(to acquire|acquisition|acquires|merger|buyout|takeover|definitive agreement)/.test(t)) return 'M&A';
  if (/(fda|phase [123]|clinical|trial|topline|approval|nda|biologics)/.test(t)) return 'Pharma';
  if (/(offering|priced|convertible|senior notes|private placement|registered direct|\bipo\b)/.test(t)) return 'IPO';
  if (/(dividend|buyback|repurchase)/.test(t)) return 'Markets';
  return 'Markets';
}
async function fetchWire(url, sourceName) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CatalystPit/1.0; +contact@catalystpit.com)' } });
    if (!res.ok) { console.log(`❌ Wire ${sourceName}: HTTP ${res.status}`); return []; }
    const xml = await res.text();
    const items = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(m => m[0]);
    return items.map(item => {
      const title = extractTag(item, 'title');
      const link  = extractTag(item, 'link');
      if (!title || !link) return null;
      let published = null;
      const pubDate = extractTag(item, 'pubDate');
      if (pubDate) { const d = new Date(pubDate); if (!isNaN(d.getTime())) published = d.toISOString(); }
      // ── ⚠️ THIS WAS `image_url: null`, HARDCODED, FOR EVERY PRESS RELEASE EVER INGESTED ──
      //
      // Not a filter and not a fallback — a literal, so the media the publisher attached to their
      // own release was parsed past and thrown away. Measured on the live feeds: PR Newswire
      // carries media:content on 15 of 20 items and Business Wire an enclosure on 18 of 21. On the
      // 100 most recent stories that was 42% of cards rendering a bare gradient.
      //
      // ⚠️ AND A LOGO-ISH ASSET IS DELIBERATELY NOT TAKEN AS A PHOTOGRAPH. Business Wire's
      // enclosures are frequently the company's own logo at print resolution — the first item
      // measured was `PP_LOGO_2.5_INCH_For_Docs.jpg`. Stretched into a news slot that is a worse
      // version of the mark Logo.dev already serves cleanly, so it is left out here and the card
      // falls through to the logo tier, which is the right picture for exactly that thing.
      const media = extractItemImage(item);
      const image_url = media && !media.logoish ? media.url : null;
      return {
        title, source: sourceName, url: link, image_url,
        published, ticker: extractWireTicker(title), category: wireCategory(title), _wire: true,
      };
    }).filter(Boolean).slice(0, 40);
  } catch (e) {
    console.log(`❌ Wire ${sourceName}: ${e.message}`);
    return [];
  }
}

/**
 * THE TWO FINNHUB NEWS FEEDS ARE GONE.
 *
 * ⚠️ WHAT THEY WERE. fetchFinnhubPerTicker() pulled /company-news for a fixed ticker list and
 * fetchFinnhubMarket() pulled /news?category=general; both were merged into catalystpit:_raw_news and
 * catalystpit:wire_news, which the public news feed renders. Their content was largely syndicated from
 * publishers Finnhub aggregates, so the licence question was never ours to answer in the first place.
 *
 * ⚠️ AND NOTHING REPLACES THEM, BECAUSE NOTHING NEEDS TO. The same handler already fetches WSJ,
 * MarketWatch and Bloomberg RSS directly, and the Pit Wire's own 87-feed pipeline
 * (lib/primary-sources.mjs) is the product's real news ingest. Removing these two narrows the wire's
 * breadth slightly; it does not leave it empty, and the merge below handles a missing source already.
 *
 * Returning [] rather than deleting the call sites keeps the merge arithmetic and the log line honest
 * about how many sources contributed.
 */
async function fetchFinnhubPerTicker() { return []; }
async function fetchFinnhubMarket() { return []; }

const HARD_BLOCK = [
  'ufc','mma','nfl','nba','nhl','mlb','wnba','ncaa','espn','fight night',
  'super bowl','world cup','olympic','olympics','playoff','playoffs','draft pick',
  'football','basketball','baseball','soccer','tennis','golf tournament','pga','formula 1','f1 race',
  'mcgregor','ngannou','khabib','jon jones',
  'taylor swift','travis kelce','kardashian','kanye','beyonce','drake',
  'oscar','grammy','emmy','cannes','met gala','red carpet',
  'movie review','box office','netflix series','tv show','reality tv',
  'recipe','restaurant review','travel destination','vacation','lounge review',
  'horoscope','astrology','dating',
  'gubernatorial','school board','mayor election','city council',
];

function hasBlockedTerm(article) {
  const t = (article.title || '').toLowerCase();
  return HARD_BLOCK.some(b => t.includes(b));
}

const FINANCE_KEYWORDS = [
  'stock','stocks','shares','equity','bond','treasury','etf','futures','option','options',
  'crypto','bitcoin','ethereum',
  'earnings','revenue','eps','guidance','quarterly','beats','misses','q1','q2','q3','q4',
  'nyse','nasdaq','dow','s&p','wall street','sec','fdic','ipo',
  'merger','acquisition','buyback','dividend','spinoff','bankruptcy',
  'fed','federal reserve','powell','rate hike','rate cut','interest rate','inflation','cpi','ppi','gdp',
  'recession','yield','jobs report','unemployment',
  'rally','plunge','surge','soar','tumble','crash','jumps','slides','climbs',
  'bull','bear','bullish','bearish',
  'billion','trillion','market cap','valuation',
];

const TRUSTED_SOURCES = [
  'reuters','bloomberg','cnbc','wsj','wall street journal','financial times','ft.com',
  'marketwatch','yahoo finance','investing.com','seeking alpha','barron',
  'forbes','fortune','business insider','thestreet',
  'benzinga','zacks','morningstar','motley fool','investorplace',
  'kitco','coindesk','cointelegraph','finnhub',
];

// Sources known to give great article images
const SOURCES_WITH_GOOD_IMAGES = [
  'reuters','bloomberg','cnbc','wsj','financial times','ft.com','marketwatch','barron',
  'forbes','fortune','business insider','thestreet','benzinga','seeking alpha',
];

// Sources known for generic placeholder images
const SOURCES_WITH_BAD_IMAGES = ['yahoo','yahoo finance','aol','msn'];

function isFinanceRelevant(article) {
  if (hasBlockedTerm(article)) return false;
  if (article._provider === 'finnhub-ticker') return true;
  const title = (article.title || '').toLowerCase();
  const source = (article.source || '').toLowerCase();
  const trustedSource = TRUSTED_SOURCES.some(s => source.includes(s));
  const financeKw = FINANCE_KEYWORDS.some(k => title.includes(k));
  if (article._provider === 'finnhub-market') return financeKw;
  return trustedSource && financeKw;
}

function mergeNews(...sources) {
  const all = sources.flat();
  const seen = new Map();
  for (const story of all) {
    if (!story.title) continue;
    if (!isFinanceRelevant(story)) continue;
    const key = story.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 50);
    if (!seen.has(key)) {
      seen.set(key, story);
    } else {
      const existing = seen.get(key);
      // Prefer better rank, then with-image over without
      if (story._rank < existing._rank || (!existing.image_url && story.image_url)) {
        seen.set(key, story);
      }
    }
  }
  // Computed image quality score for sorting
  const imgScore = (a) => {
    if (!a.image_url) return 0;
    const src = (a.source || '').toLowerCase();
    if (SOURCES_WITH_GOOD_IMAGES.some(s => src.includes(s))) return 2;
    if (SOURCES_WITH_BAD_IMAGES.some(s => src.includes(s))) return 0; // treat as no image
    return 1;
  };
  return Array.from(seen.values())
    .sort((a, b) => {
      // First by image quality (real images first)
      const ia = imgScore(a), ib = imgScore(b);
      if (ia !== ib) return ib - ia;
      // Then by rank (lower is better)
      if (a._rank !== b._rank) return a._rank - b._rank;
      // Then by recency
      return new Date(b.published || 0) - new Date(a.published || 0);
    });
}

// Insert parsed Form 4 trades (dedup on the natural key). Shared by the full refresh + the fast path.
//
// @param {object[]} insiderTrades  rows from fetchForm4Trades, each carrying `disseminatedAt`
// @param {object[]} [parseQuarantine]  refusals the parser already made, carried through to the
//   same quarantine write so a filing refused at parse is as recoverable as one refused here.
async function insertInsiderTrades(insiderTrades, parseQuarantine = []) {
  // Reset FIRST. This is module state on a warm serverless instance, so leaving it untouched on
  // the early return would let a previous run's reject count be reported against a later run that
  // refused nothing — a stale number in a health note is worse than no number.
  lastInsiderReject = 0;
  const quarantine = [...parseQuarantine];
  // ⚠️ IDEMPOTENT, AND CALLED BEFORE THE INSERT. insider_quarantine has no unique index, so writing
  // the same batch twice would duplicate every refusal — hence the splice. And the refusals are
  // written BEFORE the trade rows, not after: if the insert throws, the record of what was refused
  // is the one thing that must survive, because it is the only trace a dropped filing leaves.
  const flushQuarantine = async () => {
    if (!quarantine.length) return;
    const batch = quarantine.splice(0, quarantine.length);
    await writeQuarantine(rawQuery, batch);
  };
  if (!insiderTrades?.length) { await flushQuarantine(); return 0; }
  const mapped = insiderTrades
    .map(r => ({ ...r, transactionCode: r.transactionCode || null, transactionDate: normalizeDate(r.transactionDate), filingDate: normalizeDate(r.filingDate) }))
    .filter(r => r.filingDate);

  // ── ⚠️ THE TICKER GATE, AND IT IS NOW THE ONLY ONE ON THIS PATH ────────────
  //
  // It used to be enforced twice: once in the route's own parser and again here. The shared parser
  // deliberately does NOT enforce it (see the note in form4.mjs — form4-reconcile.mjs has to see an
  // unreadable symbol to resolve the filing by its issuer CIK instead), so this is where the live
  // path refuses. That is the right place anyway: a table is protected by its last gate, not its
  // first, and the original defect was precisely that every gate sat downstream of the write, at
  // render time.
  //
  // ⚠️ AND A REFUSAL IS NOW RECORDED, NOT JUST COUNTED. These rows used to be dropped on the floor
  // with a log line, which is how three years of discarded filings left no trace to find them by.
  // The accession and the issuer CIK are both intact here, so each refusal lands in
  // insider_quarantine and the reconciler can still resolve the issuer later.
  const tickered = [];
  for (const r of mapped) {
    if (isIngestableTicker(r.ticker)) { tickered.push(r); continue; }
    quarantine.push({
      accession: r.accession, issuerCik: r.issuerCik, ownerCik: r.ownerCik, ticker: r.ticker,
      filingDate: r.filingDate, reason: 'SYMBOL_UNREADABLE',
      detail: `issuerTradingSymbol "${r.ticker ?? ''}" is not one storable symbol`,
      parsed: r, rawUrl: r.filingUrl ?? '',
    });
  }
  const rejected = mapped.length - tickered.length;
  if (rejected) console.log(`[form4] rejected ${rejected} row(s) with an unusable ticker`);
  lastInsiderReject = rejected;
  if (!tickered.length) { await flushQuarantine(); return 0; }

  // ── ⚠️ THE NUMERIC VALIDATOR, AT THE SAME DOOR, AND THE DEFECT THAT PUT IT HERE ──────────
  //
  // On 2026-10-01 a Form 4 for SLBT was stored with price_per_share = 2,272,653 against 4,545,306
  // shares, producing a $10,329,903,316,818 transaction that became the largest insider purchase on
  // record and was served, ranked and scored for conviction.
  //
  // THE PARSER WAS NOT WRONG. The SEC document really does say
  // <transactionPricePerShare><value>2272653</value></transactionPricePerShare>: the filer put the
  // AGGREGATE consideration in the per-share field, as their own footnote states plainly
  // ("4,545,306 Ordinary Shares ... for an aggregate purchase price of US$2,272,653", i.e. $0.50 a
  // share). There is no node to re-map and no field shift to correct. The input was bad.
  //
  // THE DEFECT WAS THAT NOTHING CHECKED IT. lib/form4.mjs has carried validateRow and its documented
  // bounds all along — MAX_PRICE sits just above BRK.A so a real filing never trips it, MAX_VALUE at
  // $500B is beyond any real single transaction — and this filing breaches BOTH. But that validator
  // was only ever reached by the backfill scripts. This route carries its own copy of the parser, as
  // the comment above parseForm4 says out loud, and that copy validated nothing numeric at all: a
  // `parseFloat(...) || 0` and a multiplication, straight into the insert.
  //
  // So the two paths now agree, at the place this function already calls the last gate. The bounds are
  // not re-litigated here and are not lowered: a $500,000 share price and a $400B transaction both
  // still pass, because legitimate extremes exist and refusing them would be a worse bug than this one.
  //
  // ⚠️ THE SHARED PARSER ALREADY RAN validateRow ON EVERY ROW IT RETURNED, so in normal operation
  // this second pass refuses nothing. It stays for the same reason the ticker gate does: this is the
  // last door, and the rows have been mutated since the parse — relocateMisfiledTickers can change
  // the ticker and the lineage resolver can set amendsAccession. Running it again costs nothing and
  // means no future edit between here and the parse can slip a row past the bounds.
  const rows = [];
  const invalid = [];
  for (const r of tickered) {
    const bad = validateRow(r);
    if (bad) invalid.push({ row: r, bad }); else rows.push(r);
  }
  if (invalid.length) {
    // QUARANTINED, NOT DROPPED. insider_quarantine exists for exactly this and already holds the
    // parsed row and its source URL, so a refusal is something a human can open the filing and judge —
    // which matters when the cause is the filer rather than us, because the row is evidence of a real
    // event whose price we cannot trust.
    console.log(`[form4] quarantined ${invalid.length} row(s): `
      + invalid.map(({ row, bad }) => `${row.ticker} ${bad.reason}`).join(', '));
    for (const { row, bad } of invalid) {
      quarantine.push({
        accession: row.accession, issuerCik: row.issuerCik, ownerCik: row.ownerCik,
        ticker: row.ticker, filingDate: row.filingDate, reason: bad.reason, detail: bad.detail,
        parsed: row, rawUrl: row.filingUrl ?? '',
      });
    }
  }
  await flushQuarantine();
  if (!rows.length) return 0;
  // ── ⚠️ AMENDMENT LINEAGE, RESOLVED BEFORE THE WRITE ────────────────────────
  //
  // A 4/A arriving now must land already knowing which filing it amends, or the correction sits
  // beside the thing it corrects and both count. The parser carried the SEC's own
  // dateOfOriginalSubmission; this is the only place with the corpus in reach to turn it into an
  // accession. resolveAmendment refuses when more than one filing fits, and an UNRESOLVED
  // amendment supersedes nothing — a missing link is visible debt, a false one silently rewrites
  // what the evidence engine believes about a company.
  await resolveLineageForRows(rows);

  // ⚠️ AN AMENDMENT WE CANNOT PLACE IS NOT INGESTED. If a 4/A arrives and the SEC metadata does not
  // identify exactly one filing it amends, storing it would put the correction beside the thing it
  // corrects with nothing marking either as superseded — and both would count. Dropping it is what
  // this path already did for every amendment, so this is the status quo for the unresolvable
  // minority rather than a new gap, and it is recoverable: the backfill re-examines them whenever
  // more of the corpus is present. A double count is not recoverable, because nothing downstream
  // can tell which of the two rows is the correction.
  // ⚠️ A WELL-FORMED SYMBOL CAN STILL BELONG TO SOMEBODY ELSE. issuerTradingSymbol is free text on a
  // Form 4: resolveFilerSymbol already refuses the unparseable ones ("Z AND ZG", "MOGA/MOGB"), but it
  // cannot catch a symbol that is a perfectly valid ticker for a DIFFERENT company. Measured on the
  // corpus, 8 tickers carried filings from a company the ticker does not name — 8 DoorDash rows on
  // Fabrinet's FN page, Bank of America rows on an Invesco muni fund, PEDEVCO on Crexendo.
  //
  // The rule is deliberately narrow and lives in insider-ticker-authority.mjs, which explains why:
  // a row moves ONLY when the filed ticker is established by another issuer CIK and this filing's CIK
  // has a ticker of its own. That leaves symbol changes, reorganisations and recased names untouched,
  // because a new symbol is not established by anyone else.
  await relocateMisfiledTickers(rows);

  // `lineage` was an input to the resolution above, not a column; it goes no further than this.
  const placeable = rows.filter((r) => !r.isAmendment || r.amendsAccession)
    .map(({ lineage, rawShares, rawPrice, priceDisclosed, ...row }) => row);
  const droppedAmendments = rows.length - placeable.length;
  if (droppedAmendments) console.log(`[form4] held back ${droppedAmendments} row(s) from unresolvable amendments`);
  if (!placeable.length) return 0;

  // ── ⚠️ THE WRITE MOVED TO form4-write.mjs, AND NOT ONLY TO SHARE A STATEMENT ──
  //
  // The drizzle insert that stood here wrote the columns src/lib/schema.js declares. insider_trades
  // has six it does NOT declare — acquired_disposed, ownership_nature, is_officer, is_director,
  // is_ten_pct_owner, is_other_relation — so drizzle built its statement from the table definition,
  // found no column for those keys, and dropped them without a word. The rows carried
  // `isOfficer` all along; October 2026 holds 14,307 of them with is_officer NULL on every one.
  // insertTradeRows names its columns in SQL, so what the parser extracted is what lands.
  //
  // ⚠️ source AND recoveredAt ARE EXPLICITLY NULL. They are the audit trail of a REPAIR. A live
  // ingest is not a recovery, and stamping one would make every row this cron writes look like a
  // backfill wrote it — which is exactly the signal used to tell the two apart when diagnosing
  // which path populated a column.
  //
  // ⚠️ ON CONFLICT NOW ENRICHES INSTEAD OF DOING NOTHING, and that is what makes a derivative leg
  // safe to add. A conflict touches provenance only — never shares, price, value, dates or code —
  // and is_derivative is OR'd rather than overwritten, so re-reading a filing whose non-derivative
  // leg we already hold cannot flip a stored row's classification. inserted_at takes the EARLIER of
  // the two, which can only make a row more visible to Free and less likely to cross the alert
  // watermark.
  const { written, enriched, insertedTickers } = await insertTradeRows(rawQuery, placeable, {
    source: null, recoveredAt: null,
  });
  if (enriched) console.log(`[form4] ${written} written · ${enriched} already held (provenance enriched)`);

  // MARK THE AFFECTED TICKERS FOR CONSENSUS RECOMPUTATION.
  //
  // ⚠️ EVIDENCE FIRST, DERIVED CONSENSUS SECOND. The insert above is authoritative and has already
  // committed. markConsensusDirty never throws, and this is deliberately NOT awaited into the
  // return value or wrapped around the insert — a derived cache that could roll back an SEC filing
  // ingest would be trading real data for a convenience. If this mark is lost, the reconciliation
  // cron repairs it within 30 minutes; if the insert were lost, nothing repairs it.
  //
  // ⚠️ ONLY ACTUALLY-INSERTED ROWS, WHICH NOW HAS TO BE ASKED FOR. onConflictDoNothing returned
  // nothing for a row it skipped, so the old `.returning()` answered this question for free. A
  // DO UPDATE returns the enriched rows too, so insertTradeRows reads `xmax = 0` to tell them
  // apart — without that, re-reading the same feed would generate recomputation work every minute.
  if (insertedTickers.length) {
    const { markConsensusDirty } = await import('../../../lib/consensus/materialization.mjs');
    await markConsensusDirty([...new Set(insertedTickers)]);
  }
  return written;
}

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron')==='1';
  if (!isVercelCron && request.headers.get('authorization')!==`Bearer ${CRON_SECRET}`)
    return Response.json({ error: 'Unauthorized' }, { status: 401 });

  // FAST PATH (?form4=1): only ingest Form 4s — near-real-time insider feed, every minute,
  // skipping the heavier price/crypto/news work the full refresh does at 5-min cadence.
  if (new URL(request.url).searchParams.get('form4') === '1') {
    try {
      const insider = await fetchForm4Trades();
      const inserted = await insertInsiderTrades(insider.rows, insider.quarantine);
      // `inserted: 0` is the normal answer overnight and at weekends — EDGAR publishes nothing,
      // so the heartbeat records that we ASKED. That is the fact no amount of inspecting
      // insider_trades afterwards can recover.
      await recordJobRun('form4', { ok: true, seen: inserted,
        note: `parsed ${insider.rows.length} (${insider.rows.filter((r) => r.isDerivative).length} deriv)`
          + (lastInsiderReject ? `, rejected ${lastInsiderReject}` : '')
          + (insider.quarantine.length ? `, quarantined ${insider.quarantine.length}` : '')
          + (acceptanceFallbacks ? `, ${acceptanceFallbacks} no acceptance stamp` : '') });
      return Response.json({ form4: true, parsed: insider.rows.length,
        derivative: insider.rows.filter((r) => r.isDerivative).length,
        inserted, ts: new Date().toISOString() });
    } catch (e) {
      // ⚠️ THIS PATH RETURNS 200 ON PURPOSE — a per-minute cron must not page on a single bad SEC
      // response. Which means a permanently broken Form 4 ingest has looked identical, from
      // outside, to a healthy one. The heartbeat is the only place that difference is now
      // recorded, so it records the failure even though the HTTP response does not.
      await recordJobRun('form4', { ok: false, note: 'fetch/insert threw' });
      return Response.json({ form4: true, error: e.message }, { status: 200 });
    }
  }

  const results = { refreshed:[], failed:[], timestamp:new Date().toISOString() };
  const fail = (k,e) => { results.failed.push({key:k,error:e.message}); console.error(`❌ ${k}:`,e.message); };

  const STOCKS = ['AAPL','MSFT','NVDA','TSLA','AMZN','META','GOOGL','AMD','SPY','QQQ','DIA','GLD','USO','UVXY'];
  const [stockPrices, crypto, insiderRaw, finnhubTickerRaw, finnhubMarketRaw, rssWSJRaw, rssMWRaw, rssBBRaw] = await Promise.allSettled([
    fetchStockPrices(STOCKS),
    fetchCrypto(),
    fetchForm4Trades(),
    fetchFinnhubPerTicker(),
    fetchFinnhubMarket(),
    fetchRSS('https://feeds.content.dowjones.io/public/rss/RSSMarketsMain', 'WSJ',         0, { cap: 30 }),
    fetchRSS('https://feeds.content.dowjones.io/public/rss/mw_topstories',  'MarketWatch', 0),
    fetchRSS('https://feeds.bloomberg.com/markets/news.rss',                'Bloomberg',   0),
  ]);

  try {
    const stocks = stockPrices.status==='fulfilled' ? stockPrices.value : {};
    const btc    = crypto.status==='fulfilled'      ? crypto.value      : {};
    const prices = { ...stocks, ...btc };

    const TAPE = ['AAPL','MSFT','NVDA','TSLA','AMZN','META','GOOGL','AMD','SPY','QQQ','DIA','UVXY','BTC-USD'];
    const tape = TAPE
      .filter(s => prices[s]?.price > 0)
      .map(s => ({ symbol:s, ...prices[s] }));
    if (tape.length > 0) {
      await kvSet('catalystpit:ticker_tape', JSON.stringify(tape));
      results.refreshed.push('catalystpit:ticker_tape');
    } else {
      console.log('⚠ ticker_tape: no price data, skipping write to preserve last good value');
    }

    const SNAP = ['SPY','QQQ','DIA','GLD','USO','UVXY','BTC-USD','AAPL','MSFT','NVDA','TSLA','AMZN','META','GOOGL','AMD'];
    const snap = Object.fromEntries(
      SNAP.filter(s => prices[s]?.price > 0).map(s => [s, prices[s]])
    );
    if (Object.keys(snap).length > 0) {
      await kvSet('catalystpit:market_snapshot', JSON.stringify(snap));
      results.refreshed.push('catalystpit:market_snapshot');
    } else {
      console.log('⚠ market_snapshot: no price data, skipping write to preserve last good value');
    }
  } catch(e) { fail('prices', e); }

  try {
    const insider = insiderRaw.status === 'fulfilled' ? insiderRaw.value : { rows: [], quarantine: [] };

    // ── ⚠️ THIS WAS A THIRD WRITE INTO insider_trades, AND IT BYPASSED EVERY GATE ──
    //
    // insertInsiderTrades calls itself "the ONLY door into insider_trades from the live path". It
    // was not. This branch — the 5-minute full refresh — built its own drizzle insert against the
    // same conflict key and went straight in: no validateRow, so the numeric bounds that exist
    // because of the $10.3 TRILLION SLBT row were not applied here at all; no quarantine, so a
    // refusal left no trace; no lineage resolution, so a 4/A arriving on this pass could be stored
    // with nothing marking what it corrects; and no markConsensusDirty, so a filing that arrived on
    // the 5-minute pass rather than the per-minute one left the derived consensus stale until the
    // reconciliation cron happened to notice.
    //
    // It is now the same call the fast path makes. The conflict key is unchanged, so the two passes
    // still dedupe against each other exactly as before — no filing can double-count because one
    // pass found it first.
    if (insider.rows.length > 0 || insider.quarantine.length > 0) {
      try {
        const inserted = await insertInsiderTrades(insider.rows, insider.quarantine);
        console.log(`[insider_pg] ${inserted} new of ${insider.rows.length} parsed`
          + (lastInsiderReject ? ` · ${lastInsiderReject} rejected` : ''));
        results.refreshed.push('catalystpit:postgres:insider_trades');
      } catch (e) {
        console.log(`[insider_pg] insert failed: ${e.message}`);
      }
    }

    const finnhubTicker = finnhubTickerRaw.status === 'fulfilled' ? finnhubTickerRaw.value : [];
    const finnhubMarket = finnhubMarketRaw.status === 'fulfilled' ? finnhubMarketRaw.value : [];
    const rssWSJ  = rssWSJRaw.status  === 'fulfilled' ? rssWSJRaw.value  : [];
    const rssMW   = rssMWRaw.status   === 'fulfilled' ? rssMWRaw.value   : [];
    const rssBB   = rssBBRaw.status   === 'fulfilled' ? rssBBRaw.value   : [];

    const mergedNews = mergeNews(rssWSJ, rssMW, rssBB, finnhubTicker, finnhubMarket).slice(0, 20);
    const withImages = mergedNews.filter(a => a.image_url).length;
    console.log(`📰 News: ${rssWSJ.length} WSJ + ${rssMW.length} MW + ${rssBB.length} BB + ${finnhubTicker.length} F-tkr + ${finnhubMarket.length} F-mkt → ${mergedNews.length} merged (${withImages} with real images)`);
    await kvSet('catalystpit:_raw_news', JSON.stringify(mergedNews));
    results.refreshed.push('catalystpit:_raw_news');
  } catch(e) { fail('raw_news_sec', e); }

  // Press-release wires — separate pool, NOT enriched (zero Anthropic cost). Filtered client-side by source.
  try {
    const [prn, gnw, bwr] = await Promise.allSettled([
      fetchWire('https://www.prnewswire.com/rss/news-releases-list.rss', 'PR Newswire'),
      fetchWire('https://www.globenewswire.com/RssFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies', 'GlobeNewswire'),
      fetchWire('https://feed.businesswire.com/rss/home/?rss=G1QFDERJXkJeEF9YXA%3D%3D', 'Business Wire'),
    ]);
    const wireAll = [prn, gnw, bwr].flatMap(r => r.status === 'fulfilled' ? r.value : []);
    const wireSeen = new Set();
    const wireNews = [];
    for (const w of wireAll) {
      if (!w.title || hasBlockedTerm(w)) continue;
      const key = w.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 50);
      if (wireSeen.has(key)) continue;
      wireSeen.add(key);
      wireNews.push(w);
    }
    wireNews.sort((a, b) => new Date(b.published || 0) - new Date(a.published || 0));
    console.log(`📡 Wires: ${wireAll.length} raw → ${wireNews.length} deduped (PRN/GNW/BW)`);
    await kvSet('catalystpit:wire_news', JSON.stringify(wireNews.slice(0, 80)));
    results.refreshed.push('catalystpit:wire_news');
  } catch(e) { fail('wire_news', e); }

  await kvSet('catalystpit:last_refresh', results.timestamp);
  // The 5-minute pass that refreshes quotes, the tape and the raw wire pool. `results.failed`
  // carries the per-key failures; the run itself is a tick as long as it completed, and the note
  // names how many keys did not refresh so a partial degradation is visible without log-diving.
  await recordJobRun('quotes', {
    ok: true,
    seen: results.refreshed?.length ?? 0,
    note: results.failed?.length ? `${results.failed.length} keys failed` : 'all keys refreshed',
  });
  return Response.json(results, { status:200 });
}
