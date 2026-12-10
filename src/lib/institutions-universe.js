import { and, eq, gte, sql, desc, isNull, isNotNull } from 'drizzle-orm';
import { db } from './db';
import { fundHoldings, fundFilings, institutions } from './schema';
import { INSTITUTIONS } from './institutions.mjs';
import { classifyWithFallback, RANKABLE, isForeignCusip } from './security-class.mjs';
import { quarterUnchanged, infoTableDetector, infoTableBlocks, fieldMatcher, splitSubmissionDocuments } from './institutions-quarter.mjs';
import { resolveCusips, reresolveCusips } from './security-resolver';
import { resolveIssuerItems } from './name-resolver';

// ─────────────────────────────────────────────────────────────────────────────
//  INSTITUTIONS UNIVERSE (Phase 2) — auto-discover EVERY SEC 13F filer from the
//  quarterly full-index (no curated list), register them in `institutions`, and
//  ingest their 13F-HR holdings (amendment-aware) into fund_holdings/fund_filings.
//  CUSIP→ticker via the shared security-resolver. The existing ~57 curated funds
//  are flagged as FEATURED (their slugs/labels preserved) but no longer gate what
//  gets ingested. Bounded per run; drive to full coverage/depth across runs.
// ─────────────────────────────────────────────────────────────────────────────

const SEC_HEADERS = { 'User-Agent': 'CatalystPit contact@catalystpit.com', 'Accept-Encoding': 'gzip, deflate' };
const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const BACKFILL_QUARTERS = Math.max(1, parseInt(process.env.INSTITUTIONS_BACKFILL_QUARTERS || '4', 10) || 4);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad10 = (c) => String(c).replace(/\D/g, '').padStart(10, '0');
const unpad = (c) => String(Number(String(c).replace(/\D/g, '')));
const slugify = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// SEC enforces fair access by BLOCKING the IP with 403, not by returning 429, and a blocked host
// keeps burning through filers finding nothing, which looks exactly like "the backfill is done".
// One 403 stops the whole run: there is no point issuing another request, and continuing to hammer
// a blocked endpoint is what extends the block.
let _secBlockedUntil = 0;
export const secBlocked = () => Date.now() < _secBlockedUntil;
const SEC_COOLDOWN_MS = 15 * 60 * 1000;

// ── 503 IS "TRY AGAIN", NOT "THIS FILING HAS NO HOLDINGS" ────────────────────
//
// EDGAR's Archives host sheds load with 503 and an HTML page titled "File Unavailable". It is
// transient and it is per-request: measured on live accessions, index.json returned 503, 503, then
// 200 on the third attempt for two different filers, while other documents inside the SAME accession
// answered 200 throughout. It is not a rate-limit signal, not a block, and not a missing file.
//
// Treating it as failure was quietly destroying the backfill. secFetch returned null, secJson turned
// that into null, fetchHoldings turned that into [], and ingestFiler read [] as "this quarter has
// nothing to store" and moved on — no error, no retry, filer counted as done. A run processing 38
// filers stored 1 quarter and looked healthy the whole way.
//
// 403 keeps its own meaning and its own path: SEC enforces fair access by blocking the IP, so one
// 403 still stops everything for the cooldown. These retries are for the load-shedding case only,
// they are few, and they back off.
// ⚠️ 429 IS NOT IN THIS SET, AND PUTTING IT THERE MADE THINGS WORSE.
//
// 503 means "this object is unavailable right now" — a fast retry is the correct response and it
// works. 429 means "you are sending too many requests", and retrying three more times inside seven
// seconds is the opposite of what was asked. Worse, it compounds: the three-route fallback tries
// each filing by three different URLs, so under a 429 every filing cost up to twelve requests
// instead of four, at the exact moment SEC was asking for fewer. Measured live — the crawler reached
// 26.6 filers/min and then www.sec.gov/Archives began returning 429 on every request while
// data.sec.gov still answered 200; quarters and holdings stopped advancing entirely while the
// unreadable count climbed 10 to 27 in under three minutes.
//
// A 429 now stops the whole pool exactly as a 403 does, because both mean "stop asking".
const SEC_RETRY_STATUS = new Set([502, 503, 504]);
const SEC_THROTTLE_STATUS = new Set([403, 429]);
const SEC_MAX_ATTEMPTS = 4;

// The classification itself, separated so it can be asserted without making a request. The set
// membership is the whole policy, and it is exactly what regressed: 429 sitting in the retry set
// looked harmless and caused the incident. A test that can only reach this through fetch() cannot
// catch that, so the decision is a pure function.
//   'throttle' — stop the entire pool for a while (403, 429)
//   'retry'    — this object is flaky, try it again shortly (502, 503, 504)
//   'final'    — take the response as the answer, success or not
export function secStatusAction(status) {
  if (SEC_THROTTLE_STATUS.has(status)) return 'throttle';
  if (SEC_RETRY_STATUS.has(status)) return 'retry';
  return 'final';
}
const SEC_THROTTLE_DEFAULT_MS = 5 * 60 * 1000;
export const secRetryDelayMs = (attempt) => 1000 * 2 ** (Math.max(1, attempt) - 1);   // 1s, 2s, 4s

// SEC sends Retry-After on some 429s. Honouring it is both more polite and more accurate than a
// guess, but it is attacker-free input from a server we already trust, so it is clamped: a missing,
// malformed or absurd value falls back to the default rather than parking the run for a day.
export function secThrottleWaitMs(retryAfter, status) {
  const base = status === 403 ? SEC_COOLDOWN_MS : SEC_THROTTLE_DEFAULT_MS;
  const secs = Number(String(retryAfter ?? '').trim());
  if (!Number.isFinite(secs) || secs <= 0) return base;
  return Math.min(Math.max(secs * 1000, 1000), 60 * 60 * 1000);
}

// ── ONE GLOBAL PACER, BECAUSE PER-WORKER SLEEPS DO NOT BOUND A RATE ──────────
//
// The per-quarter and per-document sleeps are per worker, so the actual request rate was whatever
// the pool size happened to make it — and the three-route fallback multiplied it again on exactly
// the filings that were already failing. That is how a run at 26.6 filers/min walked into a 429.
//
// This is the one place every SEC request passes through, so it is the only place a rate can
// actually be bounded. 200ms between requests is a ceiling of 5/s against SEC's published guidance
// of 10/s, and it holds no matter how many workers there are or how many routes a filing needs.
let _secNextSlot = 0;
const SEC_MIN_GAP_MS = 200;
async function secPace() {
  const now = Date.now();
  const slot = Math.max(now, _secNextSlot);
  _secNextSlot = slot + SEC_MIN_GAP_MS;
  if (slot > now) await sleep(slot - now);
}

// ── ⚠️ EVERY SEC REQUEST HAD NO TIMEOUT, AND THAT IS WHY THIS JOB KEPT DYING ────────────────────
//
// Diagnosed 2026-12-02 from the heartbeat alone, which is what the start-beat was added for.
// job:institutions read note 'started' with four consecutive failures and a last success earlier
// the same day — so the route fired, the pass began, and it never came back. `note` is the decisive
// detail: the route writes 'started' before the work and the pass calls onPhase with
// `ingest Ns · N filers · N filings` the moment the ingest loop ends. A note still reading 'started'
// means the pass died BEFORE THE INGEST LOOP FINISHED — upstream of the first thing that reports.
//
// Everything in that stretch is an unbounded network wait:
//
//   discoverFilers        two master.idx downloads, tens of megabytes each
//   buildFeaturedMap      a KV read
//   the ingest pool       several requests per filer, three workers deep
//
// `fetch()` with no signal waits as long as the platform allows. One SEC connection that opens and
// stops responding holds a worker for the rest of the function's life; `Promise.all(workers)` never
// settles; the function is killed at maxDuration; and the two things that live at the END of the
// pass — the completion heartbeat and the classification correctness gate — are lost on every such
// run. That is precisely the self-sustaining failure the budget walls below were written to stop,
// and the walls could not stop it: INGEST_WALL is consulted BETWEEN filers and cannot interrupt a
// request already in flight.
//
// It is intermittent because it depends on how SEC happens to answer, which is why the job succeeds
// some runs and dies on others with nothing in between to look at.
//
// ⚠️ THE FIX IS NOT A BIGGER maxDuration. 300s is already the Vercel Pro ceiling, and a pass that
// hangs on one socket would consume any ceiling. Two bounds, both local to this function:
//
//   1. A PER-REQUEST TIMEOUT. A request that has not completed in SEC_REQUEST_TIMEOUT_MS is
//      abandoned and counted as a failure, which the existing per-filer isolation already handles:
//      one filer is skipped and retried next run, never aborting the pass.
//   2. A PASS DEADLINE. secFetch refuses to START a request, or to sleep out a backoff, that cannot
//      finish before the pass has to return. Without this a timeout alone would merely subdivide
//      the hang: four attempts of 20s plus backoff is 87s of one filer, and three workers doing
//      that in parallel still walks past the wall.
//
// The index download gets its own, larger bound: master.idx is legitimately slow and a 20s ceiling
// on it would fail the discovery step every run, which is the opposite of a fix.
const SEC_REQUEST_TIMEOUT_MS = 20_000;
const SEC_INDEX_TIMEOUT_MS = 75_000;

// The instant the current pass must stop issuing requests. Module-level for the same reason
// _secNextSlot and _secBlockedUntil are: the bound has to hold across every worker in the pool, and
// threading it through nine call sites would mean nine chances to forget it. 0 means "no pass is
// running" — a direct ingestFiler call from the repair path is then unbounded by a deadline but
// still bounded by the per-request timeout.
let _passDeadline = 0;
/** Set by runInstitutionsUniverse; exported so a test can assert the bound without a request. */
export function setSecPassDeadline(at) { _passDeadline = Number(at) || 0; }
export const secPassMsLeft = () => (_passDeadline ? _passDeadline - Date.now() : Infinity);

async function secFetch(url, { timeoutMs = SEC_REQUEST_TIMEOUT_MS } = {}) {
  if (secBlocked()) return null;
  for (let attempt = 1; attempt <= SEC_MAX_ATTEMPTS; attempt++) {
    // ⚠️ CHECKED BEFORE THE PACER, NOT AFTER. secPace can itself sleep, and a request admitted on a
    // stale deadline is the hang this guard exists to prevent.
    if (secPassMsLeft() <= timeoutMs) return null;
    await secPace();
    try {
      const r = await fetch(url, {
        headers: SEC_HEADERS,
        cache: 'no-store',
        // The whole reason this function was rewritten. Node aborts the request when it fires, and
        // the catch below treats it as any other transient failure.
        signal: AbortSignal.timeout(timeoutMs),
      });
      const action = secStatusAction(r.status);
      if (action === 'throttle') {
        try { await r.body?.cancel?.(); } catch { /* nothing to release */ }
        const wait = secThrottleWaitMs(r.headers.get('retry-after'), r.status);
        _secBlockedUntil = Date.now() + wait;
        console.log(`[institutions-universe] SEC returned ${r.status}: pausing every worker for ` +
          `${(wait / 60000).toFixed(1)} min`);
        return null;
      }
      if (action === 'retry' && attempt < SEC_MAX_ATTEMPTS) {
        try { await r.body?.cancel?.(); } catch { /* nothing to release */ }
        // A backoff that outlives the pass is a hang with a nicer name.
        const wait = secRetryDelayMs(attempt);
        if (secPassMsLeft() <= wait + timeoutMs) return null;
        await sleep(wait);
        continue;
      }
      return r.ok ? r : null;
    } catch {
      // ⚠️ AN ABORT ARRIVES HERE, AND THAT IS DELIBERATE. A timed-out request is indistinguishable
      // from any other transient network failure as far as this pass is concerned: the filer is
      // skipped, lastAttemptAt is still stamped by the worker's finally block so it rotates to the
      // back of the queue, and the next run picks it up. Nothing is marked done that was not done.
      if (attempt >= SEC_MAX_ATTEMPTS) return null;
      const wait = secRetryDelayMs(attempt);
      if (secPassMsLeft() <= wait + timeoutMs) return null;
      await sleep(wait);
    }
  }
  return null;
}
async function secJson(url) { const r = await secFetch(url); if (!r) return null; try { return await r.json(); } catch { return null; } }
async function secText(url, opts) { const r = await secFetch(url, opts); if (!r) return null; try { return await r.text(); } catch { return null; } }
async function kvGet(k) { if (!KV_URL || !KV_TOKEN) return null; try { const r = await fetch(`${KV_URL}/get/${encodeURIComponent(k)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } }); if (!r.ok) return null; return (await r.json())?.result ?? null; } catch { return null; } }

let _ensured = false;
export async function ensureUniverseTables() {
  if (_ensured) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS institutions (
    cik TEXT PRIMARY KEY, name TEXT, slug TEXT, featured_label TEXT, manager TEXT, category TEXT,
    first_seen_quarter DATE, last_quarter DATE, filing_count INTEGER DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_institutions_slug ON institutions (slug)`);
  await db.execute(sql`ALTER TABLE fund_holdings ADD COLUMN IF NOT EXISTS accession TEXT`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS ticker_institutional_ownership (
    ticker TEXT PRIMARY KEY, as_of_quarter DATE, inst_shares DOUBLE PRECISION, inst_value DOUBLE PRECISION,
    filer_count INTEGER, shares_out DOUBLE PRECISION, ownership_pct DOUBLE PRECISION,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  _ensured = true;
}

// Nightly recompute of 13F-reported institutional ownership per ticker. For each fund we take its
// LATEST filed quarter, sum COMMON-stock shares (puts/calls excluded) per ticker, divide by shares
// outstanding (screener_meta → ticker_float fallback). Full refresh (delete + insert) so tickers that
// dropped to zero holders don't linger. `as_of_quarter` = newest contributing quarter per ticker.
/**
 * Classify any (cusip, class, put_call) combination the holdings table has and the class table does
 * not, so the aggregate below never reads an unclassified position.
 *
 * ⚠️ THE AGGREGATE'S CORRECTNESS DEPENDS ON THIS TABLE, AND NOTHING KEPT IT CURRENT. A convertible
 * note's `shares` column is FACE VALUE, not a share count, so an unclassified note reaches the
 * ratio as if it were equity. Found three of them the day Q3 holdings started arriving:
 *
 *   LEU   15643UAE4 "NOTE 2.250%11/0"   60,525,000 against 13,673,933 shares outstanding → 107%
 *   SITM  82982TAA4 "NOTE 6/1"          43,000,000 against 30,071,036                    → 129%
 *   VAC   57164YAF4 "NOTE 3.250%12/1"   69,037,000 against 34,395,320                    → 156%
 *
 * The classifier already handles these — "NOTE" with a rate and a date is debt by its first rule.
 * It simply had not been run: security_position_class was rebuilt by scripts/build-security-class.mjs,
 * a command somebody types. The same shape as the fundamentals ingest that spent 59 nights unrun, and
 * it would have recurred every hour for two days as the Q3 backfill landed new CUSIPs.
 *
 * ⚠️ INCREMENTAL, AND THEREFORE CHEAP ENOUGH TO LIVE HERE. Only combinations with no row at all are
 * classified; existing verdicts are left alone, so this is a no-op on a steady state and the full
 * rebuild script remains the way to re-decide everything after a rule change.
 */
export async function classifyNewPositions() {
  const res = await db.execute(sql`
    select h.cusip, h.class as cls, h.put_call, max(s.asset_type) as asset_type
      from fund_holdings h
      left join screener_stocks s on s.ticker = h.ticker
      left join security_position_class p
        on p.cusip = h.cusip and p.cls = h.class and p.put_call = h.put_call
     where p.cusip is null
     group by h.cusip, h.class, h.put_call`);
  const rows = res.rows ?? res;
  if (!rows.length) return { classified: 0 };
  let wrote = 0;
  for (let i = 0; i < rows.length; i += 400) {
    const batch = rows.slice(i, i + 400);
    const values = batch.map((r) => {
      const c = classifyWithFallback({ cls: r.cls, putCall: r.put_call, cusip: r.cusip, assetType: r.asset_type });
      return sql`(${r.cusip}, ${r.cls ?? ''}, ${r.put_call ?? ''}, ${c.kind}, ${c.source}, ${c.confidence},
        ${RANKABLE.has(c.kind)}, ${isForeignCusip(r.cusip)}, ${(c.evidence ?? '').slice(0, 80)}, now())`;
    });
    await db.execute(sql`
      insert into security_position_class
        (cusip, cls, put_call, kind, source, confidence, rankable, foreign_cins, evidence, computed_at)
      values ${sql.join(values, sql`, `)}
      on conflict (cusip, cls, put_call) do nothing`);
    wrote += batch.length;
  }
  return { classified: wrote };
}

export async function runOwnershipAggregate() {
  await ensureUniverseTables();
  const t0 = Date.now();
  // ⚠️ BEFORE THE DELETE, NOT AFTER. The aggregate reads security_position_class to exclude debt and
  // derivatives; classifying afterwards would publish one more day of ratios built on notes.
  const cls = await classifyNewPositions();
  /**
   * ⚠️ THE DELETE USED TO BE ITS OWN STATEMENT, AND THAT IS HOW THE WHOLE DATASET WENT MISSING.
   *
   * MEASURED 2026-12-10 12:14 UTC: `ticker_institutional_ownership` held **0 rows** against
   * 20,631,670 fund_holdings and 9,920 funds whose newest report period is 2026-09-30, so no
   * ticker page on the site could show institutional ownership and no meta description could
   * promise it. The job's own heartbeat said the opposite — `job:institutions-ownership`, status
   * 200, `{"tickers":13905,"ms":102402}` — because that was the 00:30 run. The 06:30 run left no
   * heartbeat at all.
   *
   * 102 seconds against the route's 120-second ceiling is the whole story. A run that tips over
   * has already committed this DELETE and is killed before the INSERT lands, so the table is
   * emptied by the failure and stays empty until a later run happens to finish — and the
   * heartbeat, written after the work, never records that it did not.
   *
   * ⚠️ SO THE REFRESH IS NOW ONE STATEMENT. The INSERT becomes a data-modifying CTE that upserts
   * every ticker it computes, and the outer DELETE removes only the rows that CTE did not return —
   * the tickers that genuinely dropped to zero holders. Full-refresh semantics, no window in which
   * the table is empty, and a killed run changes nothing at all.
   *
   * Both sub-statements see the same snapshot, so a row the CTE updated is not visible as a
   * deletion candidate and no row is touched twice.
   */
  const res = await db.execute(sql`
    -- Each fund's latest REPORT PERIOD — never its latest filing date, which would let a manager
    -- back-filing eight quarters today promote a two-year-old period to "current".
    --
    -- ⚠️ AND NEVER A PLACEHOLDER QUARTER. Some managers satisfy the filing requirement with a table
    -- holding one non-position: CUSIP 000000000, value 0, shares 0. Because this CTE takes the latest
    -- quarter unconditionally, such a filing became the fund's current portfolio and its real
    -- disclosure — the quarter before — stopped contributing entirely. Measured: 253 funds were adding
    -- nothing to institutional ownership on the strength of one of these, a $51B manager among them.
    -- The ingest now refuses to store them, and this excludes the 680 already on disk without deleting
    -- a faithful record of what the filer actually submitted.
    WITH latest AS (
      SELECT DISTINCT ON (cik) cik, quarter
      FROM fund_filings f
      WHERE EXISTS (
        SELECT 1 FROM fund_holdings h
         WHERE h.cik = f.cik AND h.quarter = f.quarter AND h.cusip <> '000000000'
      )
      ORDER BY cik, quarter DESC
    ),
    -- THE SECURITY THE TICKER NAMES, exactly as fund_net_qoq decides it (17421db). This aggregate
    -- summed every CUSIP mapped to a ticker, and a convertible note's shares column is FACE VALUE,
    -- so note principal was added to share counts. Measured: Akamai's institutional holding came out
    -- at 2,984M shares against 144M outstanding — 2,077% — and removing non-equity CUSIPs brought it
    -- to 218M. Etsy 1,946M -> 152M. The denominator was never the problem.
    --
    -- The primary CUSIP is the one carrying the most positions for the ticker, and it only ever
    -- PROTECTS a security from exclusion: filers describe a bond ETF with bond words, so classifying
    -- in isolation deletes BSV, VCSH, GOVT and VGIT outright.
    primary_cusip AS (
      SELECT DISTINCT ON (ticker) ticker, cusip
        FROM (SELECT h.ticker, h.cusip, count(*)::int c
                FROM fund_holdings h JOIN latest l ON l.cik = h.cik AND l.quarter = h.quarter
               WHERE h.ticker IS NOT NULL AND coalesce(h.put_call, '') = ''
               GROUP BY h.ticker, h.cusip) z
       ORDER BY ticker, c DESC, cusip
    ),
    -- A derivative most filers label as one is never a share position, whatever CUSIP it sits on.
    -- Same rule as 228d140: a blank put_call on a (cusip, class) that the majority of filers report
    -- WITH an explicit put_call is one filer omitting the field.
    mislabelled_option AS (
      SELECT f.cusip, f.class
        FROM fund_holdings f
        JOIN latest l2 ON l2.cik = f.cik AND l2.quarter = f.quarter
        JOIN security_position_class s
          ON s.cusip = f.cusip AND s.cls = f.class AND s.put_call = ''
       WHERE s.kind IN ('option', 'warrant', 'right')
       GROUP BY f.cusip, f.class
      HAVING count(*) FILTER (WHERE coalesce(f.put_call, '') <> '')
           > count(*) FILTER (WHERE coalesce(f.put_call, '') = '')
    ),
    scoped AS (
      SELECT h.ticker, h.cik, h.quarter, h.cusip, h.class, h.shares, h.value, h.accession, h.filed_date
        FROM fund_holdings h
        JOIN latest l ON l.cik = h.cik AND l.quarter = h.quarter
        LEFT JOIN primary_cusip p ON p.ticker = h.ticker
        LEFT JOIN security_position_class s
          ON s.cusip = h.cusip AND s.cls = h.class AND s.put_call = h.put_call
        LEFT JOIN mislabelled_option m ON m.cusip = h.cusip AND m.class = h.class
       WHERE h.ticker IS NOT NULL
         AND coalesce(h.put_call, '') = ''
         AND coalesce(h.shares, 0) > 0
         AND m.cusip IS NULL
         AND (h.cusip = p.cusip
              OR s.kind IS NULL
              OR s.kind NOT IN ('debt', 'option', 'warrant', 'right', 'preferred'))
    ),
    -- AMENDMENTS. A 13F-HR/A restates what it re-lists, so an original and its amendment must not
    -- both contribute. Latest filing per POSITION wins.
    --
    -- ⚠️ THE KEY IS THE POSITION KEY, AND IT MUST INCLUDE class. This deduped on
    -- (cik, quarter, cusip) and then kept only rows carrying the winning accession — which silently
    -- DELETED a legitimate holding whenever one CUSIP carried two share classes reported by two
    -- different accessions of the same quarter. 3,324 (cik, quarter, cusip) groups in the live corpus
    -- are in exactly that shape, and every one lost a real position.
    --
    -- A filer using ONE CUSIP for SEVERAL securities is not a parser bug, which is why this matters.
    -- Verified against the SEC document: First Trust (CIK 1586767) files cusip 336917109 thirty-four
    -- times in its Q3 2025 information table with 31 different titleOfClass values — WTR ETF, FT VEST
    -- RIS, CAP STRENGTH ETF — and our stored rows match the filing position for position. The table's
    -- own unique key is (cik, quarter, cusip, class, put_call) for that reason; anything narrower here
    -- contradicts it. put_call is already pinned to the empty string by the scoped CTE above, so class
    -- is the part that was missing.
    pick AS (
      SELECT DISTINCT ON (cik, quarter, cusip, class) cik, quarter, cusip, class, accession
        FROM scoped ORDER BY cik, quarter, cusip, class, filed_date DESC NULLS LAST, accession DESC
    ),
    kept AS (
      SELECT sc.* FROM scoped sc
        JOIN pick pk ON pk.cik = sc.cik AND pk.quarter = sc.quarter
                    AND pk.cusip = sc.cusip AND pk.class = sc.class
                    AND pk.accession = sc.accession
    ),
    agg AS (
      SELECT kept.ticker,
             SUM(kept.shares)::double precision AS inst_shares,
             SUM(kept.value)::double precision  AS inst_value,
             COUNT(DISTINCT kept.cik)           AS filer_count,
             MAX(kept.quarter)                  AS as_of,
             -- ⚠️ THE LARGEST SINGLE FUND'S POSITION, kept only to sanity-check the DENOMINATOR below.
             -- It is not published.
             MAX(kept.shares)::double precision AS max_single_position
      FROM kept
      GROUP BY kept.ticker
    ),
    ins AS (
    INSERT INTO ticker_institutional_ownership
      (ticker, as_of_quarter, inst_shares, inst_value, filer_count, shares_out, ownership_pct, updated_at)
    -- ⚠️ NO PERCENTAGE WHEN THE DENOMINATOR IS ARITHMETICALLY IMPOSSIBLE.
    --
    -- ownership_pct divides a 13F sum by shares outstanding, and the numerator is sound. The
    -- denominator comes from screener_meta (float fallback ticker_float) and for some tickers it is
    -- not a share count at all: QNTM was stored with shares_out = 42 while 26 funds reported holding
    -- 461,546 shares between them, so the page published "1,098,919% of shares outstanding".
    --
    -- The test is arithmetic, not a threshold: ONE fund cannot hold more shares than exist. Where a
    -- single reported position exceeds the outstanding count, one of the two numbers is impossible and
    -- we cannot say which — so no ratio is published. 161 of 9,631 tickers fail it.
    --
    -- Crossing 100% in AGGREGATE is NOT that case and is deliberately still published: two managers
    -- sharing voting authority over the same shares both report them, so 13F sums legitimately exceed
    -- the float. 1,770 tickers are over 100% with a denominator that survives this test, and capping
    -- them would be inventing a number rather than reporting one.
    --
    -- inst_shares, inst_value and filer_count are Form 13F facts and are published either way;
    -- shares_out is withheld with the ratio, because publishing the denominator while suppressing the
    -- quotient just invites the reader to divide it themselves.
    SELECT a.ticker, a.as_of, a.inst_shares, a.inst_value, a.filer_count,
           CASE WHEN so.shares_out > 0 AND a.max_single_position <= so.shares_out
                THEN so.shares_out ELSE NULL END,
           CASE WHEN so.shares_out > 0 AND a.max_single_position <= so.shares_out
                THEN a.inst_shares / so.shares_out * 100 ELSE NULL END,
           now()
    FROM agg a
    LEFT JOIN LATERAL (
      SELECT coalesce(sm.shares_out, tf.outstanding_shares) AS shares_out
      FROM (SELECT 1) x
      LEFT JOIN screener_meta sm ON sm.ticker = a.ticker
      LEFT JOIN ticker_float  tf ON tf.ticker = a.ticker
    ) so ON true
    ON CONFLICT (ticker) DO UPDATE SET
      as_of_quarter = excluded.as_of_quarter,
      inst_shares   = excluded.inst_shares,
      inst_value    = excluded.inst_value,
      filer_count   = excluded.filer_count,
      -- ⚠️ WITHHELD STAYS WITHHELD. excluded carries NULL where the denominator was refused, and
      -- assigning it is the point: a ticker that fails the test this quarter must LOSE last
      -- quarter's ratio rather than keep it beside a new numerator.
      shares_out    = excluded.shares_out,
      ownership_pct = excluded.ownership_pct,
      updated_at    = excluded.updated_at
    RETURNING ticker
    )
    -- Full-refresh semantics without the empty window: a ticker the aggregate no longer produces —
    -- every holder gone — is removed here, and nothing else is.
    DELETE FROM ticker_institutional_ownership t
     WHERE NOT EXISTS (SELECT 1 FROM ins WHERE ins.ticker = t.ticker)
  `);
  const [{ n } = { n: 0 }] = (await db.execute(sql`SELECT count(*)::int AS n FROM ticker_institutional_ownership`))?.rows || [];
  return { tickers: n || 0, classified: cls.classified, ms: Date.now() - t0 };
}

// Map unpadded CIK → curated featured info (slug/label/manager/category) so featured funds keep their
// pages. Seeded CIKs come from the config; the rest reuse the CIK the curated cron cached in KV.
// MEMOISED. This issues one KV read per curated fund that lacks a hard-coded CIK, and it is called
// twice per ingest pass. A long-running driver loop therefore turned a static lookup into tens of
// thousands of Redis commands and helped exhaust the Upstash request quota, which takes the news
// page and every other KV-cached route down with it. The curated list is a constant within a
// process, so reading it once is enough.
let _featuredMap = null;
export async function buildFeaturedMap() {
  if (_featuredMap) return _featuredMap;
  const map = new Map();
  for (const f of INSTITUTIONS) {
    let cik = f.cik ? unpad(f.cik) : await kvGet(`catalystpit:inst:cik:${f.slug}`);
    if (cik) map.set(unpad(cik), { slug: f.slug, label: f.label, manager: f.manager, category: f.category });
  }
  _featuredMap = map;
  return map;
}

// The n most recent SEC full-index quarters (for filer discovery). server-side Date is fine here.
function recentQuarters(n) {
  const d = new Date();
  let y = d.getUTCFullYear(), q = Math.floor(d.getUTCMonth() / 3) + 1;
  const out = [];
  for (let i = 0; i < n; i++) { out.push({ y, q }); q--; if (q < 1) { q = 4; y--; } }
  return out;
}
// Earliest report-quarter-end we ingest (BACKFILL_QUARTERS back from the current quarter).
function backfillCutoff() {
  const d = new Date();
  let y = d.getUTCFullYear(), q = Math.floor(d.getUTCMonth() / 3) + 1;
  for (let i = 0; i < BACKFILL_QUARTERS; i++) { q--; if (q < 1) { q = 4; y--; } }
  const endMonth = q * 3;
  const lastDay = new Date(Date.UTC(y, endMonth, 0)).getUTCDate();
  return `${y}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * The most recent quarter whose 13F reports are actually due.
 *
 * ⚠️ QUARTER END PLUS 45 DAYS, WHICH IS THE RULE RATHER THAN A GUESS. 13F-HR is due 45 days after
 * the quarter it covers, so for most of a quarter the newest COLLECTABLE report is the previous
 * one. Asking for a quarter before its deadline would mark every filer outstanding and churn the
 * queue against filings that do not exist yet; asking a quarter too late leaves the newest one
 * uncollected, which is the defect this function exists to end.
 *
 * On 2026-11-29: Q3 ended 2026-09-30, due 2026-11-14, so Q3 is the quarter being collected.
 */
export function currentReportQuarter(now = new Date()) {
  let y = now.getUTCFullYear();
  let q = Math.floor(now.getUTCMonth() / 3) + 1;
  for (let guard = 0; guard < 8; guard++) {
    q--; if (q < 1) { q = 4; y--; }
    const endMonth = q * 3;
    const end = Date.UTC(y, endMonth, 0);
    if ((now.getTime() - end) / 86_400_000 >= 45) {
      const lastDay = new Date(end).getUTCDate();
      return `${y}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
  }
  return backfillCutoff();
}

// Parse a pipe-delimited SEC master.idx → distinct 13F-HR filers { cik(unpadded) → name }.
function parseMasterIdx(text, into) {
  const lines = text.split('\n');
  let started = false;
  for (const line of lines) {
    if (!started) { if (/^-{5,}/.test(line) || /^CIK\|/.test(line)) { started = true; } continue; }
    const parts = line.split('|');
    if (parts.length < 5) continue;
    const [cik, name, form] = parts;
    if (!String(form).startsWith('13F-HR')) continue;   // 13F-HR + 13F-HR/A
    const c = unpad(cik);
    if (c && c !== '0' && !into.has(c)) into.set(c, name.trim());
  }
}

// Discover all 13F filers from the recent quarterly indexes → upsert into `institutions`.
export async function discoverFilers({ indexes = 2, featured } = {}) {
  await ensureUniverseTables();
  const feat = featured || await buildFeaturedMap();
  const filers = new Map();
  for (const { y, q } of recentQuarters(indexes)) {
    // ⚠️ ITS OWN, LARGER TIMEOUT. master.idx is tens of megabytes and legitimately slow; a 20s
    // ceiling here would abort discovery on every run, which is a worse failure than the one being
    // fixed. It is still bounded, and still refused outright when the pass has less time than that.
    const txt = await secText(`https://www.sec.gov/Archives/edgar/full-index/${y}/QTR${q}/master.idx`,
      { timeoutMs: SEC_INDEX_TIMEOUT_MS });
    if (txt) parseMasterIdx(txt, filers);
    await sleep(150);
  }
  let registered = 0;
  const rows = [...filers.entries()].map(([cik, name]) => {
    const f = feat.get(cik);
    return { cik, name, slug: f?.slug || slugify(name) || `cik-${cik}`, featuredLabel: f?.label || null, manager: f?.manager || null, category: f?.category || null, updatedAt: new Date() };
  });
  for (let i = 0; i < rows.length; i += 300) {
    const batch = rows.slice(i, i + 300);
    await db.insert(institutions).values(batch).onConflictDoUpdate({
      target: institutions.cik,
      set: { name: sql`excluded.name`, slug: sql`coalesce(institutions.slug, excluded.slug)`, featuredLabel: sql`coalesce(excluded.featured_label, institutions.featured_label)`, manager: sql`coalesce(excluded.manager, institutions.manager)`, category: sql`coalesce(excluded.category, institutions.category)`, updatedAt: sql`now()` },
    });
    registered += batch.length;
  }
  return { discovered: filers.size, registered };
}

// ── holdings parsing (ported from the curated cron) ──
function parseInfoTable(xml, wholeDollars) {
  // Strip CDATA wrappers + collapse whitespace so issuer names are clean (drives logo/name resolution).
  const tag = (block, name) => { const m = block.match(fieldMatcher(name)); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/\s+/g, ' ').trim() : ''; };
  const rows = [];
  const blocks = xml.match(infoTableBlocks()) || [];
  for (const b of blocks) {
    const cusip = tag(b, 'cusip').toUpperCase();
    if (!cusip) continue;
    const rawValue = parseFloat(tag(b, 'value').replace(/,/g, '')) || 0;
    const shares = parseFloat(tag(b, 'sshPrnamt').replace(/,/g, '')) || 0;
    rows.push({ issuer: tag(b, 'nameOfIssuer'), cls: tag(b, 'titleOfClass') || '', cusip, value: wholeDollars ? rawValue : rawValue * 1000, shares, putCall: tag(b, 'putCall') || '' });
  }
  return rows;
}
// Returns the parsed positions, or NULL when the filing could not be read at all.
//
// The distinction is the whole point. An empty array means "we read this filing and it reports no
// positions", which is a real thing a 13F can say. Null means "we could not see the filing" — the
// directory listing was unavailable after retries, or none of its documents could be fetched. Those
// two were the same value before, so an unreachable filing was indistinguishable from an empty one
// and the caller skipped it without a word.
// The XML documents named by a filing's index PAGE, as bare filenames.
//
// EDGAR lists each document twice: once as the raw file and once under an `xslForm13F_X02/` prefix,
// which is the same document rendered as HTML for a browser and useless to the parser. Taking only
// the basename collapses the pair, so the raw file is fetched once rather than the rendering being
// fetched as well and discarded. A regex that silently matches nothing here would not raise anything
// — the route would just quietly contribute no candidates — which is why it is separated and tested.
export function documentNamesFromIndexHtml(html) {
  if (typeof html !== 'string') return [];
  return [...new Set([...html.matchAll(/href="[^"]*?\/([^"/]+\.xml)"/gi)].map((m) => m[1]))];
}

// ── THREE ROUTES TO THE SAME FILING, BECAUSE EDGAR 503s PER OBJECT ───────────
//
// The 503s are not global throttling and not a block: probed while the crawler was stopped and SEC
// was answering 200 everywhere else, individual URLs still returned "File Unavailable" persistently,
// and WHICH url fails varies within a single accession. Measured on live failures:
//
//   CIK 2039437  index.json 503 …but -index.htm and the .txt submission both 200
//   CIK 902367   index.json 200 …but the infotable.xml it names 503
//   CIK 2006218  index.json 503 …but the .txt submission 200, info table intact
//
// One route is therefore not enough, and retrying it harder does not help — the object itself is
// what is unavailable. These are three independent EDGAR objects for the same filing, so trying the
// next one costs a request only on a path that has already failed, and turns what would be a
// permanent hole in the dataset into a stored quarter. Nothing about the parse changes: whichever
// route supplies the XML, the same parseInfoTable reads it.
async function fetchHoldings(cik, accession, filedDate) {
  const accNoDash = accession.replace(/-/g, '');
  const dir = `https://www.sec.gov/Archives/edgar/data/${unpad(cik)}/${accNoDash}`;
  const wholeDollars = String(filedDate) >= '2023-01-01';
  const hasTable = (s) => !!s && infoTableDetector().test(s);
  let readSomething = false;         // did ANY route let us see inside the filing?
  let missedDocument = false;        // did a document we were told about fail to load?

  // Fetch each named document, newest-style names first, and stop at the one holding the table.
  const tryDocuments = async (names) => {
    for (const name of [...new Set(names)].filter((n) => !/^primary_doc\.xml$/i.test(n))) {
      await sleep(100);
      const xml = await secText(`${dir}/${name}`);
      if (xml == null) { missedDocument = true; continue; }
      readSomething = true;
      if (hasTable(xml)) return parseInfoTable(xml, wholeDollars);
    }
    return null;
  };

  // ROUTE 1 — the directory listing. The cheapest and the one that works most of the time.
  const idx = await secJson(`${dir}/index.json`);
  if (idx) {
    readSomething = true;
    const names = (idx.directory?.item || []).map((it) => it.name).filter((n) => /\.xml$/i.test(n));
    const got = await tryDocuments(names);
    if (got) return got;
  }

  // ROUTE 2 — the filing index page, which names the same documents in HTML. Only the basename is
  // taken, so the xsl-rendered copy collapses onto the raw file rather than being fetched twice.
  const htm = await secText(`${dir}/${accession}-index.htm`);
  if (htm) {
    readSomething = true;
    const got = await tryDocuments(documentNamesFromIndexHtml(htm));
    if (got) return got;
  }

  // ROUTE 3 — the complete submission: every document of the filing concatenated into one object,
  // each wrapped in SGML <DOCUMENT> markers.
  //
  // ⚠️ PARSED PER DOCUMENT, NOT WHOLE. Routes 1 and 2 fetch ONE document and stop at the first that
  // holds an info table. Handing the entire concatenated submission to the parser looks equivalent
  // and is not: a filing carrying two info-table documents would have both read as one table and
  // their positions merged, so a security appearing in each would be summed across documents that
  // were never meant to be combined. Sampled filings all hold exactly one (cover page + info table),
  // so this never fired — but "we have not seen it" is not a guarantee, and the failure would be
  // silent and arithmetically plausible.
  const txt = await secText(`https://www.sec.gov/Archives/edgar/data/${unpad(cik)}/${accession}.txt`);
  if (txt != null) {
    readSomething = true;
    for (const doc of splitSubmissionDocuments(txt)) {
      if (hasTable(doc)) return parseInfoTable(doc, wholeDollars);
    }
  }

  // Null means "we never got to see this filing", and the caller must not store the quarter. An empty
  // array is only honest when a route actually opened the filing AND every document it named loaded —
  // otherwise a 503 on one document would masquerade as a 13F reporting no positions.
  if (!readSomething || missedDocument) return null;
  return [];
}

// EVERY 13F-HR filing per report-quarter, oldest first. Which ones actually count is decided by
// resolveQuarter() below, because "latest filed wins" is wrong for 13F.
function filings13F(sub, cutoff) {
  const R = sub.filings?.recent || {};
  const byQ = new Map();
  for (let i = 0; i < (R.form || []).length; i++) {
    const form = String(R.form[i]);
    if (!form.startsWith('13F-HR')) continue;
    const q = R.reportDate?.[i]; if (!q || q < cutoff) continue;
    if (!byQ.has(q)) byQ.set(q, []);
    byQ.get(q).push({ quarter: q, form, accession: R.accessionNumber[i], filedDate: R.filingDate[i] });
  }
  for (const list of byQ.values()) {
    list.sort((a, b) => (a.filedDate === b.filedDate ? (a.accession < b.accession ? -1 : 1) : (a.filedDate < b.filedDate ? -1 : 1)));
  }
  return [...byQ.entries()].map(([quarter, list]) => ({ quarter, list }));
}

// The amendment type lives on the COVER PAGE, in primary_doc.xml, which the holdings parser skips.
// The SEC defines exactly two, and they mean opposite things:
//   RESTATEMENT   this filing replaces the original holdings in full
//   NEW HOLDINGS  this filing carries ONLY positions being ADDED to what was already reported
// Treating the second as the first discards the original filing. Measured on live data: ExodusPoint's
// Q1 2026 went from 1,454 positions to 41, Nomura's from 1,714 to 1.
async function amendmentInfo(cik, accession) {
  const xml = await secText(`https://www.sec.gov/Archives/edgar/data/${unpad(cik)}/${accession.replace(/-/g, '')}/primary_doc.xml`);
  if (!xml) return { isAmendment: null, amendmentType: null };     // unknown: treated conservatively below
  const pick = (n) => { const m = xml.match(new RegExp(`<(?:\\w+:)?${n}>([\\s\\S]*?)</(?:\\w+:)?${n}>`, 'i')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
  return { isAmendment: /true/i.test(pick('isAmendment')), amendmentType: pick('amendmentType') || null };
}

// Decide which filings compose a quarter: one BASE plus any additive amendments layered on top.
// A single filing needs no cover-page fetch, which is the overwhelming majority of quarters.
async function resolveQuarter(cik, list) {
  if (list.length === 1) return { base: list[0], additive: [] };
  // Only an amendment can BE additive, and the form type already tells us which filings are
  // amendments. Fetching the cover page for originals too cost ~26 extra seconds per filer and
  // dropped the backfill from ~126 filers an hour to under 13. A 13F-HR is a restatement by
  // definition, so it needs no cover-page lookup.
  const marked = [];
  for (const f of list) {
    if (!f.form.endsWith('/A')) { marked.push({ ...f, isAmendment: false, amendmentType: null }); continue; }
    marked.push({ ...f, ...(await amendmentInfo(cik, f.accession)) });
    await sleep(80);
  }
  const isAdditive = (f) => /NEW\s*HOLDINGS/i.test(f.amendmentType || '');
  // Base = the last filing that restates the whole portfolio: an original, or an explicit
  // RESTATEMENT. An amendment whose type we could not read is treated as a restatement, which is
  // the conservative reading: it keeps today's behaviour rather than silently layering.
  let baseIdx = -1;
  for (let i = marked.length - 1; i >= 0; i--) { if (!isAdditive(marked[i])) { baseIdx = i; break; } }
  if (baseIdx === -1) baseIdx = 0;                    // every filing is additive: layer onto the first
  const base = marked[baseIdx];
  // Only additive amendments filed AFTER the base apply; anything before it was superseded by it.
  const additive = marked.slice(baseIdx + 1).filter(isAdditive);
  return { base, additive };
}

// A large manager reports the SAME security across many sub-accounts (BlackRock lists NVIDIA dozens of
// times). The filer's true position is the SUM. Our unique key is (cik,quarter,cusip,class,putCall), so
// we MUST aggregate here — otherwise onConflictDoNothing keeps one arbitrary sub-account and badly
// undercounts (BlackRock NVIDIA showed $12B vs the real ~$247B). SEC's own total_value sums these too.
function aggregateHoldings(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = `${r.cusip}|${r.cls || ''}|${r.putCall || ''}`;
    const e = by.get(k);
    // Sub-accounts WITHIN a filing sum. A position restated by a LATER filing replaces rather than
    // adds, or an additive amendment correcting a position would double it.
    if (e && e.accession === r.accession) { e.value += r.value || 0; e.shares += r.shares || 0; }
    else if (e) { by.set(k, { ...r, value: r.value || 0, shares: r.shares || 0 }); }
    else by.set(k, { ...r, value: r.value || 0, shares: r.shares || 0 });
  }
  return [...by.values()];
}

// Store a filing; supersede any prior accession for the same (cik, quarter) — amendments fully restate.
async function storeFilingSuperseded(cik, quarter, filedDate, accession, rows) {
  const agg = aggregateHoldings(rows);   // sum sub-account rows → one total position per security
  const [existing] = await db.select().from(fundFilings).where(and(eq(fundFilings.cik, cik), eq(fundFilings.quarter, quarter))).limit(1);
  if (existing) {
    // A quarter is now composed of a base filing PLUS any additive amendments, so the head accession
    // alone no longer identifies what is stored. Comparing the position count as well makes the
    // ingest self-healing: a quarter written by the old restatement-only logic has the same head
    // accession but far fewer positions, and gets rewritten instead of skipped.
    if (existing.accession === accession && existing.holdingsCount === agg.length) return { skipped: true };
    if (String(existing.filedDate || '') > String(filedDate)) return { older: true };   // keep the newer existing
    await db.delete(fundHoldings).where(and(eq(fundHoldings.cik, cik), eq(fundHoldings.quarter, quarter)));
  }
  // Each row keeps the accession it actually came from, so a quarter composed of an original plus an
  // additive amendment stays traceable position by position to the SEC document that reported it.
  const values = agg.map((r) => ({ cik, quarter, cusip: r.cusip, ticker: null, issuer: r.issuer, cls: r.cls, shares: r.shares, value: r.value, putCall: r.putCall, filedDate: r.filedDate || filedDate, accession: r.accession || accession }));
  for (let i = 0; i < values.length; i += 500) await db.insert(fundHoldings).values(values.slice(i, i + 500)).onConflictDoNothing();
  const totalValue = agg.reduce((s, r) => s + (r.value || 0), 0);

  // ⚠️ THE COUNT STORED IS WHAT LANDED, NOT WHAT WE MEANT TO WRITE, AND THE DIFFERENCE IS LOAD-BEARING.
  //
  // Superseding a quarter DELETEs its holdings and re-inserts them in batches of 500. The neon HTTP
  // driver gives no transaction around that, so a function killed partway — a Vercel maxDuration, a
  // local time budget — leaves the old rows gone, some new rows in, and the filing row still
  // claiming the old total. Measured after one truncated run: 13 Q3 filings in that state, including
  // Berkshire, JPMorgan, Goldman and Morgan Stanley; one declared 25,388 positions against 4,057
  // stored.
  //
  // Writing `agg.length` would record the intention and hide the truncation. Worse, it would DEFEAT
  // THE SELF-HEAL: storeFilingSuperseded re-ingests when `existing.holdingsCount !== agg.length`, so
  // a filing that claims the right number is one the next run skips forever. Recording the real
  // number makes a truncated write look exactly like what it is, and the next pass repairs it
  // without anybody noticing.
  const counted = await db.execute(sql`
    select count(*)::int n from fund_holdings where cik = ${cik} and quarter = ${quarter}`);
  const storedCount = Number((counted.rows ?? counted)[0]?.n ?? 0);
  await db.insert(fundFilings).values({ cik, quarter, filedDate, accession, totalValue, holdingsCount: storedCount })
    .onConflictDoUpdate({ target: [fundFilings.cik, fundFilings.quarter], set: { filedDate: sql`excluded.filed_date`, accession: sql`excluded.accession`, totalValue: sql`excluded.total_value`, holdingsCount: sql`excluded.holdings_count` } });
  return { stored: rows.length };
}

// Ingest one filer's 13F holdings for the backfill window.
//
// `skipUnchanged` is OFF by default, so the production cron path is byte-for-byte what it was.
// The historical backfill turns it on, and it matters a great deal there: the runner walks filers
// that are missing OLD quarters, but ingestFiler re-walks every quarter at or after the cutoff —
// including the recent ones the filer already has. Measured on the live registry: 33,163 of those
// quarters are already stored across the remaining filers, ~3.4 per filer out of ~8. Each one was
// being downloaded and parsed in full before storeFilingSuperseded looked at it and returned
// `{ skipped: true }`. The download is the expensive part; the skip came too late to save it.
//
// ⚠️ THE SKIP RULE IS DELIBERATELY NARROWER THAN THE STORE-TIME ONE, and the difference is the point.
// storeFilingSuperseded also rewrites when `existing.holdingsCount !== agg.length`, which is how a
// quarter written by the old restatement-only logic heals itself — it has the same head accession but
// far fewer positions. That check needs the fetched holdings, so it cannot be made in advance.
// Instead we skip ONLY a quarter with exactly one filing whose accession is the stored one. With a
// single filing there are no amendments to layer, so the old logic and the current logic produce
// identical rows and there is nothing for the count check to heal. Every multi-filing quarter — 81 of
// 33,163 here — still takes the full path.
export async function ingestFiler(cik, cutoff, { skipUnchanged = false } = {}) {
  const sub = await secJson(`https://data.sec.gov/submissions/CIK${pad10(cik)}.json`);
  // Could not read the index at all — we never got to look. NOT evidence the filer has nothing.
  if (!sub) return { cik, status: 'failed', error: 'no-submissions', quarters: 0, stored: 0, skipped: 0, unresolved: [], unreadable: [] };
  const filings = filings13F(sub, cutoff);
  // ONE indexed read replaces those ~3.4 SEC round trips per filer.
  const known = new Map();
  if (skipUnchanged) {
    const have = await db.select({ quarter: fundFilings.quarter, accession: fundFilings.accession })
      .from(fundFilings).where(eq(fundFilings.cik, cik));
    for (const h of have) if (h.accession) known.set(String(h.quarter), h.accession);
  }
  let stored = 0, quarters = 0, skipped = 0;
  const unresolved = [];
  for (const { quarter, list } of filings) {
    if (quarterUnchanged(list, known.get(String(quarter)))) { skipped++; continue; }
    const { base, additive } = await resolveQuarter(cik, list);
    // Compose the quarter: the restating filing, then any additive amendments layered on top in the
    // order they were filed. Every row carries its own accession.
    const parts = [base, ...additive];
    let rows = [];
    let failed = false;
    for (const p of parts) {
      const got = await fetchHoldings(cik, p.accession, p.filedDate);
      // A part we could not read makes the WHOLE quarter untrustworthy, not merely smaller. Storing
      // the parts that did load would silently publish an incomplete quarter — the same shape of
      // error as treating an additive amendment as a restatement.
      if (got === null) { failed = true; break; }
      for (const r of got) rows.push({ ...r, accession: p.accession, filedDate: p.filedDate });
      await sleep(80);
    }
    // Reported so the caller can retry the filer later. Left uncounted, this is the hole the run
    // cannot see: the quarter is absent and everything says the filer was processed successfully.
    if (failed) { unresolved.push({ quarter, reason: 'unreadable' }); continue; }
    // A 13F-HR THAT PARSES TO NOTHING IS NOT AN EMPTY QUARTER.
    //
    // A manager files a 13F because it holds at least $100M in reportable securities, so "we read
    // the filing and it reports no positions" is very nearly a contradiction. Treating it as one
    // more empty result is how BNP Paribas lost six consecutive quarters: the documents downloaded
    // perfectly, an attribute on <infoTable> defeated the match, zero rows came back, and
    // `if (!rows.length) continue` moved on without a trace. Recorded, not skipped.
    // ⚠️ AND A PLACEHOLDER TABLE IS NOT A PORTFOLIO. Some managers satisfy the filing requirement with
    // an information table holding exactly one non-position: CUSIP 000000000, nameOfIssuer "NA", value
    // 0, shares 0. Norges Bank's Q1 2026 is precisely that — 627 bytes, one entry, all zeros. Stored
    // as a quarter it becomes the filer's LATEST, and because the ownership aggregate reads each fund's
    // latest quarter, the fund's real disclosure disappears: 253 funds were contributing nothing to
    // institutional ownership on the strength of one of these, including a $51B manager.
    //
    // CUSIP 000000000 is the SEC's own placeholder, so this is the filer's stated "no holdings" rather
    // than an inference from small numbers — 680 fund-quarters in the corpus consist solely of it, and
    // every one carries a total value of 0. Note that total_value is NOT the test: 56 substantive
    // quarters legitimately total 0 and must still be stored.
    //
    // Dropping the row and then falling through to the check below routes a placeholder-only table to
    // the same 'no-positions-parsed' path as an unreadable one: recorded as unresolved, not stored, so
    // the fund's previous real quarter stays operative. A placeholder mixed in with real positions (84
    // quarters) simply loses the placeholder line, which held no shares and no value anyway.
    rows = rows.filter((r) => String(r.cusip || '').replace(/[^0-9A-Za-z]/g, '') !== '000000000');
    if (!rows.length) { unresolved.push({ quarter, reason: 'placeholder-table' }); continue; }
    const head = parts[parts.length - 1];   // newest accession represents the quarter in fund_filings
    const res = await storeFilingSuperseded(cik, quarter, head.filedDate, head.accession, rows);
    if (res.stored) { stored += res.stored; quarters++; }
  }
  // update registry summary
  try {
    const [agg] = await db.select({ n: sql`count(*)`.mapWith(Number), last: sql`max(${fundFilings.quarter})`, first: sql`min(${fundFilings.quarter})` }).from(fundFilings).where(eq(fundFilings.cik, cik));
    await db.update(institutions).set({ name: sub.name || undefined, filingCount: agg?.n || 0, lastQuarter: agg?.last || null, firstSeenQuarter: agg?.first || null, updatedAt: new Date() }).where(eq(institutions.cik, cik));
  } catch { /* non-fatal */ }
  // ── SUCCESS HAS TO MEAN THE WORK ACTUALLY HAPPENED ─────────────────────────
  //
  // Three outcomes, never conflated, because the whole class of bug being fixed here is one of them
  // wearing another's clothes:
  //   complete — every quarter at or after the cutoff was stored, or was already stored unchanged
  //   partial  — some quarters could not be resolved; they are named, with why, and can be retried
  //   failed   — the filer's submissions index was unreadable, so NOTHING could even be attempted
  //
  // `failed` is emphatically not the same as "this filer has no filings". It means we never got to
  // look, which is the exact confusion that let a run report success while skipping real filings.
  const status = unresolved.length ? 'partial' : 'complete';
  return { cik, status, quarters, stored, skipped, unresolved, unreadable: unresolved.map((u) => u.quarter) };
}

/**
 * APPLY THE CUSIPS WE HAVE ALREADY RESOLVED TO ROWS THAT ARE STILL NULL.
 *
 * ⚠️ THIS STEP WAS MISSING, AND IT IS WHY A FUND PROFILE SHOWED "?" NEXT TO APPLE. Holdings are
 * inserted with `ticker: null` unconditionally (storeFilingSuperseded), even for a CUSIP whose
 * mapping we have known for months. The only resolver in the steady-state cycle is
 * resolveHoldingTickers, which deliberately selects `WHERE h.ticker IS NULL AND m.cusip IS NULL`
 * — never-attempted CUSIPs only, so it does not re-thrash permanently unmappable bonds. Correct
 * for what it is for, and it means an ALREADY-MAPPED CUSIP is never copied onto a new row.
 *
 * Nothing else closed that loop. The only code that did lived in scripts/apply-cusip-map.mjs, a
 * one-off a human had to remember to run. So every newly ingested filer arrived 100% NULL and the
 * mega-caps — precisely the CUSIPs most certain to be in cusip_map — sat in a permanent hole:
 * TickerLogo receives symbol="" and renders the green "?" badge, which is reachable ONLY when the
 * symbol is empty. It was never a logo bug on this page; it was a missing join.
 *
 * ⚠️ NO NEW IDENTITY IS INVENTED HERE. This copies mappings that already exist and are already
 * marked `status = 'resolved'` — it resolves nothing itself, guesses nothing from issuer names,
 * and leaves a genuinely unresolved security NULL so it keeps its fallback. Idempotent: rows that
 * already have a ticker are untouched, so it is safe on every cron pass.
 *
 * ⚠️ THE CAP IS A TIME BUDGET, NOT A LIMIT ON AMBITION. It was 200,000. Measured on 2026-11-30,
 * draining a backlog left by two days of killed passes, 38,446 rows took 46 seconds inside a
 * function with 300 — and the apply sits behind the ingest in the same pass. 60,000 keeps the step
 * inside the budget TAIL_BUDGET.apply allows; steady state is a few hundred rows, and whatever is
 * left over is picked up by the next hourly pass.
 */
export async function applyResolvedCusipMap({ cap = 60000 } = {}) {
  // ⚠️ COUNT BY MEASURING, NOT BY TRUSTING rowCount. This driver does not surface a row count for
  // a tagged-template UPDATE — it reads 0 even when rows changed, which is the trap documented in
  // scripts/apply-cusip-map.mjs, where it silently ended a chunked loop after one pass. Reporting
  // a confident "applied: 0" into the job heartbeat while 300k rows moved is worse than not
  // reporting at all, so the count is a before/after difference of the outstanding backlog.
  const outstanding = async () => {
    const r = await db.execute(sql`
      SELECT count(*)::int AS n FROM fund_holdings h
       WHERE h.ticker IS NULL
         AND EXISTS (SELECT 1 FROM cusip_map m
                      WHERE m.cusip = h.cusip AND m.status = 'resolved' AND m.ticker IS NOT NULL)`);
    return Number(r?.rows?.[0]?.n) || 0;
  };
  const before = await outstanding();
  if (!before) return { applied: 0, remaining: 0 };
  await db.execute(sql`
    UPDATE fund_holdings h
       SET ticker = m.ticker
      FROM cusip_map m
     WHERE m.cusip = h.cusip
       AND m.status = 'resolved'
       AND m.ticker IS NOT NULL
       AND h.ticker IS NULL
       AND h.ctid IN (
         SELECT h2.ctid FROM fund_holdings h2
           JOIN cusip_map m2 ON m2.cusip = h2.cusip
            AND m2.status = 'resolved' AND m2.ticker IS NOT NULL
          WHERE h2.ticker IS NULL
          LIMIT ${cap})
  `);
  const after = await outstanding();
  return { applied: Math.max(0, before - after), remaining: after };
}

// Resolve tickers for holdings, draining the backlog of NEVER-ATTEMPTED CUSIPs (not yet in
// cusip_map), highest-value first. Excluding CUSIPs already in cusip_map stops the resolver from
// re-thrashing permanently-unmappable bonds/foreign that clog the top-by-value slots. Chunked +
// time-bounded so a big cap stays within maxDuration.
export async function resolveHoldingTickers({ cap = 500, timeBudgetMs = 200000, t0 = Date.now() } = {}) {
  const res = await db.execute(sql`
    SELECT h.cusip AS cusip
    FROM fund_holdings h
    LEFT JOIN cusip_map m ON m.cusip = h.cusip
    WHERE h.ticker IS NULL AND m.cusip IS NULL
    GROUP BY h.cusip
    ORDER BY max(h.value) DESC NULLS LAST
    LIMIT ${cap}
  `);
  const cusips = (res?.rows || []).map((r) => r.cusip).filter(Boolean);
  if (!cusips.length) return { resolved: 0, checked: 0 };
  let resolved = 0, checked = 0;
  // ── ⚠️ THE STEP THAT EVERY LOCAL MEASUREMENT MISSED ───────────────────────
  //
  // This loop chunked by 500 and checked the deadline ONCE PER CHUNK, then issued one UPDATE per
  // resolved CUSIP — up to 500 round trips against a 19-million-row table, unbounded, inside a step
  // the pass budgets at 25 seconds. Measured locally it took one or two seconds every time, which
  // is exactly why it survived: by then the backlog was drained, `cusips` came back EMPTY and the
  // function returned at the line above. In production, immediately after ingesting 21,000
  // holdings, there are hundreds of never-seen CUSIPs and the loop has real work.
  //
  // Three changes, no change to what gets resolved: a hundred per chunk so the deadline is
  // consulted five times as often, the deadline checked again before each write pass, and the
  // writes themselves collapsed into ONE statement per chunk instead of one per CUSIP.
  const CHUNK = 100;
  for (let i = 0; i < cusips.length; i += CHUNK) {
    if (Date.now() - t0 > timeBudgetMs) break;
    const chunk = cusips.slice(i, i + CHUNK);
    const map = await resolveCusips(chunk, { maxLookups: CHUNK });
    checked += chunk.length;
    const pairs = [...map].filter(([, t]) => t);
    if (!pairs.length) continue;
    if (Date.now() - t0 > timeBudgetMs) break;
    // ⚠️ ONE STATEMENT, NOT ONE PER CUSIP. A VALUES join applies a different ticker to each CUSIP in
    // a single round trip, and `ticker is null` keeps it as idempotent as the loop it replaces: a
    // holding that already has a ticker is never overwritten by this path.
    const vals = sql.join(pairs.map(([c, t]) => sql`(${c}, ${t})`), sql`, `);
    await db.execute(sql`
      update fund_holdings h set ticker = v.ticker
        from (values ${vals}) as v(cusip, ticker)
       where h.cusip = v.cusip and h.ticker is null`);
    resolved += pairs.length;
  }
  return { resolved, checked };
}

// Name-based fallback: for holdings still unresolved after OpenFIGI (foreign CINS OpenFIGI can't map),
// match the issuer name against SEC's ticker list. Updates fund_holdings + cusip_map (source 'sec-name').
// Matching is in-memory (cached SEC index, no API) so it's fast + safe to run every cycle.
export async function resolveHoldingsByName({ cap = 8000 } = {}) {
  // Use the DOMINANT (most-common) issuer per CUSIP — a stray mislabeled filing shouldn't drive the
  // ticker. CUSIP is authoritative; this is only the fallback for CUSIPs OpenFIGI couldn't map.
  //
  // DERIVATIVE AND DEBT LINES ARE NOT EVIDENCE OF IDENTITY. An option line carries a pseudo-CUSIP and
  // the sponsor's or underlying's name, and a note line carries the financing subsidiary's, so
  // letting either speak for a security is one of the ways an unrelated instrument acquires a ticker.
  // The EXISTING position classifier decides that — no second hand-written class regex — together
  // with put_call, which flags a derivative outright. Such rows are excluded from the VOTE only; the
  // holdings themselves are untouched here.
  //
  // A CUSIP the repair has REJECTED is skipped entirely. Without that, the next cron pass would put
  // the inference straight back onto the holdings the repair had just cleared.
  const res = await db.execute(sql`
    SELECT cusip, (array_agg(issuer ORDER BY cnt DESC, issuer))[1] AS issuer
    FROM (
      SELECT h.cusip, h.issuer, count(*)::int AS cnt
        FROM fund_holdings h
        LEFT JOIN security_position_class s
          ON s.cusip = h.cusip AND s.cls = h.class AND s.put_call = h.put_call
       WHERE h.ticker IS NULL AND h.issuer IS NOT NULL AND h.put_call = ''
         AND (s.kind IS NULL OR s.kind NOT IN ('debt', 'option', 'warrant', 'right', 'preferred'))
         AND NOT EXISTS (SELECT 1 FROM cusip_map c WHERE c.cusip = h.cusip AND c.status = 'rejected')
       GROUP BY h.cusip, h.issuer) t
    GROUP BY cusip
    LIMIT ${cap}
  `);
  const rows = res?.rows || [];
  if (!rows.length) return { resolved: 0 };
  const matches = await resolveIssuerItems(rows.map((r) => ({ cusip: r.cusip, issuers: [r.issuer], current: null })));
  if (!matches.length) return { resolved: 0 };
  // ARRAY[...] construction — drizzle expands a bare ${jsArray} to ($1,$2,…), so ${arr}::text[]
  // would wrongly cast a row-list; ARRAY[...] gives a real text[] param for unnest().
  const arr = (a) => sql`ARRAY[${sql.join(a.map((x) => sql`${x}`), sql`, `)}]::text[]`;
  for (let i = 0; i < matches.length; i += 1000) {
    const b = matches.slice(i, i + 1000);
    const cs = arr(b.map((p) => p.cusip)), ts = arr(b.map((p) => p.ticker));
    // WRITES ONLY WHERE NOTHING AUTHORITATIVE EXISTS, AND NEVER OVER ONE.
    //
    // This used to overwrite unconditionally, which is how an ETF sponsor's name became 33 unrelated
    // Invesco securities on IVZ, 7 ProShares CUSIP prefixes on AGQ and the Innovator trust on INHD:
    // the matcher prefix-matched a registrant name, and a sponsor's name is a prefix of every product
    // it sponsors. It also meant a later OpenFIGI answer could be replaced by an earlier inference.
    //
    // An inferred mapping is now the LAST word, never the overriding one: a CUSIP OpenFIGI has
    // already answered — resolved or explicitly unresolved — keeps that answer, and a CUSIP the
    // repair has rejected keeps its rejection.
    await db.execute(sql`INSERT INTO cusip_map (cusip, ticker, status, confidence, source, updated_at)
      SELECT u.cusip, u.t, 'resolved', 'medium', 'sec-name', now() FROM unnest(${cs}, ${ts}) AS u(cusip, t)
      ON CONFLICT (cusip) DO NOTHING`);
    // The same rule for the holdings themselves. Without this the repair would be undone on the next
    // cron pass: it NULLs the contaminated tickers, and this filled every NULL straight back in.
    await db.execute(sql`UPDATE fund_holdings h SET ticker = m.t
      FROM unnest(${cs}, ${ts}) AS m(cusip, t)
      WHERE h.cusip = m.cusip AND h.ticker IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM cusip_map c
           WHERE c.cusip = h.cusip
             AND (c.source IN ('openfigi', 'manual', 'consensus') OR c.status = 'rejected'))`);
  }
  return { resolved: matches.length };
}

/**
 * TARGETED AUTHORITATIVE RE-RESOLUTION of the CUSIPs on contaminated tickers.
 *
 * A ticker names one security, so its holdings should carry one CUSIP issuer prefix — characters 1-6
 * of a CUSIP identify the issuer, 7-8 the issue, 9 the check digit. 574 tickers carry more than one,
 * because resolveHoldingsByName() assigns a ticker from the issuer STRING when OpenFIGI cannot map
 * the CUSIP, and a sponsor's name is a prefix of every product it sponsors: 92 Invesco funds landed
 * on IVZ, 35 ProShares funds on AGQ, 19 Innovator ETFs on INHD, the iShares trusts on BLK.
 *
 * Neither of the obvious repairs is safe on its own. Trusting the stored mapping keeps a 2-row,
 * $0-value OpenFIGI artifact over QQQ's real 16,303-row CUSIP; trusting the majority keeps CRH plc
 * over RH's own security, because the contamination outweighs it 93% to 7%. The missing input is a
 * security-level answer, so this asks for one: every CUSIP on a contaminated ticker goes back to
 * OpenFIGI, bypassing both the cusip_map row and the KV cache that produced the mess.
 *
 * Bounded, resumable and idempotent. `cap` limits one pass; re-running re-queries and rewrites the
 * same answers. It changes cusip_map only — no holding is touched here.
 */
export async function reresolveDisputedCusips({ cap = 2500 } = {}) {
  await ensureUniverseTables();
  const res = await db.execute(sql`
    with pfx as (
      select ticker, left(cusip, 6) p from fund_holdings
       where ticker is not null and cusip ~ '^[0-9A-Z]{9}$'
       group by ticker, left(cusip, 6)),
    disputed as (select ticker from pfx group by ticker having count(*) > 1)
    select distinct f.cusip
      from fund_holdings f join disputed d on d.ticker = f.ticker
     where f.cusip ~ '^[0-9A-Z]{9}$'
     order by f.cusip
     limit ${cap}`);
  const cusips = (res?.rows ?? res ?? []).map((r) => r.cusip);
  if (!cusips.length) return { submitted: 0, queried: 0, resolved: 0, unresolved: 0, changed: 0 };
  const out = await reresolveCusips(cusips, { maxLookups: cap });
  // The map itself is not returned: it is a CUSIP→ticker table and has no business leaving the
  // server. Counts are what the caller needs to see progress.
  const { map, ...counts } = out;
  return counts;
}

// One-time cleanup for earlier mis-resolutions. NORMALIZE first (recover real symbols) so we don't
// destroy legit class shares: '/'→'.' (BRK/B → BRK.B), strip '*' (EA* → EA). THEN null only what's
// still not ticker-shaped (real bonds/preferreds with spaces → show issuer, no fake ticker). For
// cusip_map, normalize the same way and delete only the still-invalid non-null rows so they re-resolve.
export async function cleanupBadTickers() {
  await db.execute(sql`UPDATE fund_holdings SET ticker = replace(replace(upper(ticker), '/', '.'), '*', '') WHERE ticker ~ '[/*]'`);
  const h = await db.execute(sql`UPDATE fund_holdings SET ticker = NULL WHERE ticker IS NOT NULL AND ticker !~ '^[A-Z][A-Z0-9.-]{0,8}$'`);
  await db.execute(sql`UPDATE cusip_map SET ticker = replace(replace(upper(ticker), '/', '.'), '*', '') WHERE ticker ~ '[/*]'`);
  const c = await db.execute(sql`DELETE FROM cusip_map WHERE ticker IS NOT NULL AND ticker !~ '^[A-Z][A-Z0-9.-]{0,8}$'`);
  return { holdingsNulled: h?.rowCount ?? null, cusipMapPurged: c?.rowCount ?? null };
}

// Orchestrate one run: discover → ingest a bounded batch of not-yet-ingested filers → resolve tickers.
// tickerOnly: skip discovery/ingestion and just drain the ticker-resolution backlog (fast logo fill).
// cleanup: one-time purge of junk tickers before resolving.
// ── THE FUNCTION'S LIFETIME IS A BUDGET, AND IT HAS TO BE DIVIDED ──────────
//
// maxDuration on the route is 300s, which is the Vercel Pro ceiling. A pass that spends all of it
// fetching is a pass that never gets to write down what it found: see the note above
// classifyNewPositions() in the tail. These two walls split the window so the correctness-critical
// step and the heartbeat always have room, and they are stated here rather than hidden in
// arithmetic at the call site.
// ⚠️ AND "DON'T START AFTER 240s" WAS STILL NOT ENOUGH. The start-beat added in the same commit
// proved it within the hour: job:institutions read note 'started' with last_success five hours old,
// while fund_filings kept gaining ~100 filings an hour. The pass was running, writing, and dying.
//
// Measured against production, one phase at a time (home latency, so an upper bound):
//
//   ensureUniverseTables + buildFeaturedMap + discoverFilers    6s
//   classifyNewPositions                                       30s   (769 positions; the gap scan
//                                                                     alone is 8s over 19M rows)
//   applyResolvedCusipMap                                      46s   (38,446 rows applied)
//   resolveHoldingsByName                                       6s
//
// So the tail cost ~82s behind a 190s ingest wall, and 272s plus the ingest's own overrun exceeded
// 300. Worse, it was SELF-SUSTAINING: a killed pass skips the tail, the backlog it would have
// drained grows, and the next pass's tail is bigger. 769 unclassified positions and 38,446
// unapplied ticker mappings are what two days of killed tails look like.
//
// Each step now has to FIT before it starts, against its measured cost. The ingest wall gives way
// first because a filing already stored is kept whatever happens next, while skipping the
// classification publishes a convertible note's face value as a share count.

/** Stop fetching new filers after this, so the tail has its measured budget. */
const INGEST_WALL = 140_000;
/**
 * The pass must RETURN by here, leaving 15s of the function's 300 for the response and the
 * heartbeat. Nothing starts unless its own measured budget fits inside what is left.
 */
const HARD_WALL = 285_000;
/**
 * What each tail step is given, from the measurements above plus headroom. A step that does not fit
 * is skipped and SAID to be skipped — see the heartbeat note — rather than started in the hope that
 * it finishes. A drainer begun with no time left does not buy a partial result; it buys a killed
 * run, and the write-down is what gets lost.
 */
// Each is roughly double the worst measured cost — classify 30s, apply 46s, names 6s, and the
// ticker resolver carries its own internal budget. verify-13f-integrity adds the ingest wall to
// this sum and fails if it does not fit inside the route's maxDuration, which is the assertion the
// 190s wall would have failed: 190 + 60 + 70 + 40 + 20 = 380 against 300.
const TAIL_BUDGET = Object.freeze({ classify: 40_000, apply: 60_000, tickers: 25_000, names: 15_000 });
/** Still exported shape-compatibly: the whole-pass budget a caller may narrow. */
const PASS_WALL = HARD_WALL;

export async function runInstitutionsUniverse({ indexes = 2, ingestCap = 60, tickerCap = 500, timeBudgetMs = PASS_WALL, tickerOnly = false, cleanup = false, disputed = false,
  // ⚠️ A WAY TO SAY HOW FAR IT GOT, SUPPLIED BY THE CALLER. The route passes recordJobProgress; a
  // script or a test passes nothing and the pass is unchanged. Keeping the heartbeat out of this
  // module is what lets it be called from anywhere without inventing a run that nobody scheduled.
  onPhase = async () => {},
} = {}) {
  await ensureUniverseTables();
  const t0 = Date.now();
  // ⚠️ SET BEFORE ANY SEC REQUEST, so no call in this pass can outlive the window the walls below
  // are built on. See secFetch for what was wrong without it: the walls are consulted BETWEEN units
  // of work and cannot interrupt a request already in flight, so one unbounded socket cost the
  // completion heartbeat and the classification gate on every affected run. This is the bound those
  // walls assumed they already had.
  //
  // ⚠️ SET, NOT RESTORED IN A finally, AND EVERY ENTRY POINT MUST SET ITS OWN. A deadline left in
  // the past would make secFetch refuse every request and look exactly like a finished backfill —
  // the quiet failure this file has been bitten by twice. So it is never left behind for someone
  // else to inherit: each entry point states its own window at the moment it starts work, which is
  // the only time the right value is known. The route's ?cik= repair path does the same.
  setSecPassDeadline(t0 + Math.min(timeBudgetMs, HARD_WALL));
  const out = {};
  if (cleanup) { try { out.cleanup = await cleanupBadTickers(); } catch (e) { out.cleanup = { error: e?.message }; } }
  // Targeted authoritative re-resolution of the CUSIPs on contaminated tickers. Runs alone when
  // asked for: it is a repair step, not part of the steady-state cycle.
  if (disputed) {
    try { return { ...out, disputed: await reresolveDisputedCusips({ cap: tickerCap }), ms: Date.now() - t0 }; }
    catch (e) { return { ...out, disputed: { error: e?.message }, ms: Date.now() - t0 }; }
  }
  if (tickerOnly) {
    let tick = { resolved: 0, checked: 0 }, named = { resolved: 0 }, applied = { applied: 0 };
    // FIRST, and before any network call: copy mappings we already hold onto rows that are still
    // NULL. Cheap, idempotent, and it is what fills a freshly ingested filer's mega-caps — see
    // applyResolvedCusipMap. Draining new CUSIPs from OpenFIGI cannot do this job.
    try { applied = await applyResolvedCusipMap(); }
    catch (e) { console.log(`[institutions-universe] cusip-map apply failed: ${e?.message}`); }
    try { tick = await resolveHoldingTickers({ cap: tickerCap, timeBudgetMs, t0 }); }
    catch (e) { console.log(`[institutions-universe] ticker resolve failed: ${e?.message}`); }
    try { named = await resolveHoldingsByName({ cap: tickerCap }); }
    catch (e) { console.log(`[institutions-universe] name resolve failed: ${e?.message}`); }
    return { ...out, tickerOnly: true, mapApplied: applied.applied, tickersResolved: tick.resolved, tickersChecked: tick.checked, namesResolved: named.resolved, ms: Date.now() - t0 };
  }
  const featured = await buildFeaturedMap();
  const disc = await discoverFilers({ indexes, featured });
  const cutoff = backfillCutoff();

  // ⚠️ "ALREADY INGESTED" MEANS FOR THE QUARTER BEING COLLECTED, NOT FOR THE WINDOW.
  //
  // This asked `quarter >= cutoff`, and cutoff is BACKFILL_QUARTERS (4) back — 2025-12-31 today. So
  // a filer with ANY filing in the last year counted as done and was removed from `todo` forever,
  // which means a NEW quarter was only ever fetched for filers that had no recent filing at all.
  // Measured on the live corpus, fifteen days after the Q3 2026 deadline:
  //
  //   2026-06-30   8,934 filers ingested
  //   2026-09-30     137 filers ingested
  //
  // The job was not slow; it had decided it was finished. It reported ok nightly, the heartbeat was
  // green, and the only visible symptom was downstream: fund_net_qoq compared 137 filers' current
  // positions against 8,934 filers' prior ones, scoring every unfiled manager as a seller, which put
  // the column's range at -6,194..+8 and made "Institutional Accumulation" return one stock.
  //
  // The question has to be about the quarter we are collecting.
  const reportQuarter = currentReportQuarter();
  const ingested = new Set((await db.selectDistinct({ cik: fundFilings.cik }).from(fundFilings)
    .where(eq(fundFilings.quarter, reportQuarter))).map((r) => r.cik));
  const all = await db.select({ cik: institutions.cik, featured: institutions.featuredLabel, attempted: institutions.lastAttemptAt }).from(institutions);
  // LEAST-RECENTLY-ATTEMPTED first, never-attempted before that. Selecting the same head of the list
  // every pass meant a filer with nothing to ingest blocked its slot permanently: a 2,000-pass run
  // worked the same 120 CIKs and never reached the other 2,444. Featured filers still jump the queue,
  // but only among equals.
  const todo = all.filter((i) => !ingested.has(i.cik))
    .sort((a, b) => {
      if (!!a.featured !== !!b.featured) return a.featured ? -1 : 1;
      const av = a.attempted ? new Date(a.attempted).getTime() : 0;
      const bv = b.attempted ? new Date(b.attempted).getTime() : 0;
      return av - bv;
    })
    .slice(0, ingestCap);

  let ingestedNow = 0, storedNow = 0, failedNow = 0;
  const errorsSample = [];
  // Filers run CONCURRENTLY. One filer is mostly waiting on SEC: a submissions fetch, then an index
  // and an information table per quarter, each with a politeness sleep. Sequentially that spent a run
  // at roughly 0.3 requests per second against a 10/s allowance, which is why a pass moved ~8 filers.
  // A small pool keeps us well inside SEC's limit while using the budget properly. Per-filer error
  // isolation is unchanged: one failure is skipped and retried next run, never aborting the pass.
  const POOL = Number(process.env.INSTITUTIONS_POOL || 3);
  const queue = [...todo];
  const worker = async () => {
    for (;;) {
      if (Date.now() - t0 > Math.min(timeBudgetMs, INGEST_WALL) || secBlocked()) return;
      const f = queue.shift();
      if (!f) return;
      try {
        const res = await ingestFiler(f.cik, cutoff);
        if (res.stored) { ingestedNow++; storedNow += res.stored; }
      } catch (e) {
        failedNow++;
        const error = `${e?.message || e}`.slice(0, 180);
        const cause = `${e?.cause?.message || ''}`.slice(0, 180);
        console.log(`[institutions-universe] filer ${f.cik} failed: ${error} | cause: ${cause}`);
        if (errorsSample.length < 5) errorsSample.push({ cik: f.cik, error, cause });
      } finally {
        // Mark the ATTEMPT whatever the outcome. A filer with nothing to ingest then rotates to the
        // back of the queue instead of holding its slot in the slice forever.
        try { await db.update(institutions).set({ lastAttemptAt: new Date() }).where(eq(institutions.cik, f.cik)); } catch { /* non-fatal */ }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, POOL) }, worker));
  // The ingest is the half that writes filings, and the half most likely to overrun. Said out loud
  // before the tail starts, so "ingest finished, tail did not" is readable from the record alone.
  await onPhase(`ingest ${Math.round((Date.now() - t0) / 1000)}s · ${ingestedNow} filers · ${storedNow} filings`);
  let tick = { resolved: 0 }, named = { resolved: 0 }, applied = { applied: 0 };

  // ⚠️ CLASSIFICATION RUNS BEFORE THE BACKLOG DRAINERS, BECAUSE THE FUNCTION DOES NOT ALWAYS LIVE
  // LONG ENOUGH TO REACH THE END OF THIS LIST.
  //
  // Measured on 2026-11-30: fund_filings was gaining ~125 filings an hour — the ingest was plainly
  // running — while job:institutions had last_polled_at === last_success_at === 08:05. The route
  // records its heartbeat after this function returns, so four hours of successful ingestion left
  // no trace at all: the pass was being killed at maxDuration before it could return, and the two
  // things that live at the end of it — the heartbeat and the classification — were lost on every
  // one of those runs. 678 held positions were unclassified, and an unclassified convertible note
  // is NOT excluded from the ownership ratio, so four published percentages were back to resting on
  // face value read as a share count.
  //
  // The three resolvers below are a BACKLOG DRAIN: a ticker left NULL this hour is picked up next
  // hour and nothing downstream reads a wrong number in the meantime. Classification is a
  // CORRECTNESS GATE: skip it and the ownership aggregate and the screener's 13F column both
  // publish arithmetic nobody filed. When there is not enough time for everything, the gate goes
  // first — and it is cheap, one grouped select and batched inserts.
  // ⚠️ EVERY TAIL STEP HAS TO FIT BEFORE IT STARTS, against its own measured cost — see
  // TAIL_BUDGET. `fits` is the whole difference between a pass that reports what it did and a pass
  // that is killed mid-query with nothing written down.
  const left = () => Math.min(timeBudgetMs, HARD_WALL) - (Date.now() - t0);
  const fits = (need) => left() >= need;
  const skipped = [];
  const phase = {};
  const timed = async (name, need, run, fallback) => {
    if (!fits(need)) { skipped.push(name); return fallback; }
    const t = Date.now();
    try { return await run(); }
    catch (e) { console.log(`[institutions-universe] ${name} failed: ${e?.message}`); return fallback; }
    finally {
      phase[name] = Date.now() - t;
      // ⚠️ WRITTEN AS IT GOES, NOT AT THE END. The 14:00 pass on 2026-11-30 wrote filings for three
      // minutes and then stopped with its note still reading 'started': the ingest had plainly
      // finished and something after it had not, and nothing in the record could say which step.
      // The phase timings were published only in the SUCCESS note — the one case that needs no
      // explanation. Now the last note a killed run leaves behind names the phase it died in.
      await onPhase(`${Object.entries(phase).map(([k, v]) => `${k} ${Math.round(v / 1000)}s`).join(' · ')}`
        + ` · ${Math.round((Date.now() - t0) / 1000)}s elapsed`);
    }
  };

  const classed = await timed('classify', TAIL_BUDGET.classify, () => classifyNewPositions(), { classified: 0 });
  // This pass has just INGESTED filings, every row of which was inserted with ticker: null. Apply
  // the mappings we already hold before anything else, or those rows wait for a resolver that by
  // design will never look at them. See applyResolvedCusipMap.
  applied = await timed('apply', TAIL_BUDGET.apply, () => applyResolvedCusipMap(), applied);
  tick = await timed('tickers', TAIL_BUDGET.tickers,
    () => resolveHoldingTickers({ cap: tickerCap, timeBudgetMs: Math.min(timeBudgetMs, HARD_WALL), t0 }), tick);
  named = await timed('names', TAIL_BUDGET.names, () => resolveHoldingsByName({ cap: tickerCap }), named);
  // ⚠️ CLASSIFY WHAT WAS JUST INGESTED, HERE, RATHER THAN LEAVING IT TO THE DAILY ROLLUP.
  //
  // security_position_class is read by TWO consumers on different clocks: the ownership aggregate
  // (daily) and the screener's 13F net-change query (08:30). This job runs hourly, so classifying
  // only at rollup time left every newly ingested convertible note unclassified for up to a day —
  // and an unclassified note is not excluded, so its FACE VALUE reaches both consumers as if it
  // were a share count. Measured directly after one 35-filer pass: 261 positions unclassified and
  // three published ownership ratios already resting on them.
  //
  // Classifying at the point of arrival makes the rollup's own call a no-op safety net rather than
  // the only line of defence, and shrinks the window from a day to the length of one pass.
  //
  // (The call itself has moved ABOVE the resolvers — see the note there. This comment stays with
  // the reason it exists at all.)
  // ⚠️ THE PHASE TIMINGS AND THE SKIPS ARE RETURNED, because the route publishes them. Working out
  // that this pass was being killed took three separate local measurements of code that had been
  // in production for weeks; a run that says "ingest 150s · classify 9s · apply 4s · 170s" makes
  // the next slow phase visible instead of inferable.
  return {
    ...out, cutoff, ...disc,
    filersRemaining: todo.length, ingestedNow, storedNow, failedNow, errorsSample,
    classified: classed.classified, mapApplied: applied.applied,
    tickersResolved: tick.resolved, namesResolved: named.resolved,
    phase, skipped, ms: Date.now() - t0,
  };
}
