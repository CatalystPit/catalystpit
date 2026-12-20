/**
 * SEC XBRL → STORED FACTS → DERIVED FUNDAMENTALS.
 *
 * ── THE FLOW, END TO END ─────────────────────────────────────────────────────
 *
 *   SEC frames endpoint (one request per concept per period, whole market)
 *     → per-CIK candidate facts, one per concept per period
 *     → chain resolution by RECENCY (xbrl-facts.resolveChain)
 *     → period validation against the requested shape (quarter / annual / instant)
 *     → sec_xbrl_facts, one row per (ticker, concept, period_end) with full provenance
 *     → derived metrics: TTM sums, market cap, P/E, free cash flow
 *     → screener_fundamentals (source 'sec'), read by the Screener
 *     → ticker page reads the same stored rows; it makes NO SEC request on a page load
 *
 * ── ⚠️ WHAT IS STORED IS THE SELECTED FACT, NOT THE WHOLE FILING ─────────────
 *
 * sec_xbrl_facts holds the facts the selectors chose, each with its accession, taxonomy, concept, unit and
 * exact period. That is the lineage Phase 9 asks for: any published number can be traced to the filing it
 * came from, and a disagreement can be investigated without re-running the pipeline. It is deliberately
 * not a mirror of companyfacts — storing everything would be gigabytes and would not answer the question
 * "why does the Screener say this".
 */
import { db } from '../db.js';
import { sql } from 'drizzle-orm';
import { CONCEPTS, QUARTERLY_KEYS, INSTANT_KEYS, ANNUAL_ONLY_KEYS, PE_EPS_BASIS } from './xbrl-concepts.mjs';
import { fetchFrame, recentQuarterFrames, recentAnnualFrame, annualFrameCandidates, SecThrottled } from './xbrl-frames.mjs';

// ⚠️ RE-EXPORTED, NOT REDEFINED. deriveFundamentals is pure and now lives in xbrl-facts.mjs so the
// verification suite can import it without a database; every existing caller imports it from here and
// keeps working. One definition, two doors.
export { deriveFundamentals } from './xbrl-facts.mjs';

export const FACT_SOURCE = 'sec:xbrl-frames';
export const FUNDAMENTALS_SOURCE = 'sec';

export async function ensureFactTables() {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS sec_xbrl_facts (
    ticker        text    NOT NULL,
    cik           integer NOT NULL,
    concept       text    NOT NULL,
    taxonomy      text    NOT NULL,
    tag           text    NOT NULL,
    unit          text    NOT NULL,
    kind          text    NOT NULL,
    period_start  date,
    period_end    date    NOT NULL,
    fiscal_label  text,
    val           double precision NOT NULL,
    accn          text,
    frame         text,
    source        text    NOT NULL,
    ingested_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (ticker, concept, period_end)
  )`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_sec_facts_ticker ON sec_xbrl_facts (ticker)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_sec_facts_concept ON sec_xbrl_facts (concept, period_end DESC)`);
  // ⚠️ THE SAME DATABASE-LEVEL REFUSAL THE CANDLE TABLE GOT, for the same reason. A provenance column
  // that application code is trusted to populate is a column that will one day be NULL — this is the
  // defect Phase 9 names explicitly, and it has already happened once in this codebase when
  // screener_meta.source existed in the database and not in the drizzle schema. Postgres refuses it here.
  await db.execute(sql`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_sec_facts_source') THEN
      ALTER TABLE sec_xbrl_facts ADD CONSTRAINT ck_sec_facts_source
        CHECK (source LIKE 'sec:%' AND length(source) > 4);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_sec_facts_taxonomy') THEN
      ALTER TABLE sec_xbrl_facts ADD CONSTRAINT ck_sec_facts_taxonomy
        CHECK (taxonomy IN ('us-gaap','dei'));
    END IF;
  END $$`);
}

/**
 * Pull every frame the concept registry needs.
 *
 * ⚠️ IT STOPS ON A THROTTLE RATHER THAN PUSHING THROUGH. A 429 means SEC has asked us to slow down, and
 * the correct response to that is to stop and come back — not to keep asking and have the whole run
 * return empty results that read as "no data". The caller gets what was fetched plus `throttled: true`,
 * and partial data is still useful because every fact is written independently.
 */
export async function fetchAllFrames({ now = new Date(), fetchImpl = fetch, onProgress = null, quarterCount = 12 } = {}) {
  // ⚠️ TWELVE QUARTERS, AND EACH STEP UP WAS FORCED BY A MEASUREMENT RATHER THAN CHOSEN FOR HEADROOM.
  //
  // EIGHT is what the current TTM needs, for the Q4 reason set out below. TWELVE is what YEAR-OVER-YEAR
  // GROWTH needs, and the arithmetic is the same trap one year further back: the prior-year TTM also
  // contains a fourth quarter, and deriving THAT one needs its own fiscal year's Q1–Q3, which sit
  // before the prior window. Measured on the live frames API at eight quarters: AAPL, MSFT, NVDA, KO
  // and WMT each returned ELEVEN usable revenue quarters at twelve and SEVEN at eight — the current
  // TTM consumed four and left three, so computePriorTtm reported insufficient-quarters for every
  // filer in the market and revenue growth was null across the board. At twelve, all five resolve a
  // prior window ending exactly one year before the current one.
  //
  // ⚠️ EIGHT QUARTERS, NOT FOUR, AND THE REASON IS THE Q4 DERIVATION RATHER THAN THE TTM ITSELF.
  //
  // A TTM needs four quarters, so four frames looks sufficient. It is not: one of those four is always a
  // fourth quarter, which no 10-Q reports, so it has to be derived from the fiscal YEAR total minus that
  // year ONE Q1, Q2 and Q3 — and those three quarters sit in the frames BEFORE the TTM window. Measured on
  // Apple: a TTM ending 2026-06-27 needs its FY2025 Q4 (Jun–Sep 2025), whose derivation needs Dec-2024,
  // Mar-2025 and Jun-2025, which live in CY2024Q4, CY2025Q1 and CY2025Q2. With a four-frame window those
  // are simply absent and every ticker reports insufficient-quarters forever.
  //
  // Two years of frames covers any Q4 in the TTM window with its own fiscal year intact. It is still a few
  // dozen requests for the entire market rather than 18,000.
  const quarters = recentQuarterFrames(quarterCount, now);
  const annual = recentAnnualFrame(now);
  const annualCandidates = annualFrameCandidates(now);
  const got = { quarterly: [], instant: [], annual: [], annualForQuarterly: [] };
  const misses = [];
  let throttled = false, incomplete = false;

  const pull = async (concept, key, taxonomy, tag, unit, frame, bucket, chainIndex) => {
    const res = await fetchFrame({ taxonomy, tag, unit, frame, fetchImpl });
    if (res.ok) {
      got[bucket].push({ concept: key, tag, taxonomy, unit, frame, chainIndex, rows: res.rows });
      if (onProgress) onProgress(`${key}/${tag} ${frame}: ${res.rows.length}`);
    } else {
      misses.push(`${key}/${tag} ${frame}: ${res.reason}`);
      if (res.reason !== 'no-such-frame') incomplete = true;
    }
  };

  try {
    // Quarterly duration concepts, four periods each, every tag in the chain.
    for (const key of QUARTERLY_KEYS) {
      const c = CONCEPTS[key];
      for (let i = 0; i < c.chain.length; i++) {
        for (const q of quarters) await pull(c, key, c.taxonomy, c.chain[i], c.unit, q.frame, 'quarterly', i);
      }
    }
    // Instant concepts, newest instant frame only — a balance sheet question is "as of now".
    for (const key of INSTANT_KEYS) {
      const c = CONCEPTS[key];
      for (let i = 0; i < c.chain.length; i++) {
        // Two instant frames, so a filer that has not yet filed the newest quarter still has a recent one.
        for (const q of quarters.slice(0, 2)) await pull(c, key, c.taxonomy, c.chain[i], c.unit, q.instantFrame, 'instant', i);
      }
    }
    // Annual-only concepts (cash flow).
    for (const key of ANNUAL_ONLY_KEYS) {
      const c = CONCEPTS[key];
      for (let i = 0; i < c.chain.length; i++) {
        for (const fr of annualCandidates.slice(0, 2)) await pull(c, key, c.taxonomy, c.chain[i], c.unit, fr, 'annual', i);
      }
    }
    // ⚠️ THE ANNUAL FRAME FOR THE QUARTERLY CONCEPTS TOO, AND THIS IS WHAT MAKES TTM POSSIBLE AT ALL.
    //
    // A 10-K reports the full year and contains NO discrete three-month fact for the fourth quarter,
    // because the fourth quarter has no 10-Q. So quarterly frames are permanently missing one quarter in
    // four for every company on the market, and a TTM built from them alone refuses everything. Measured
    // on the first validation run: Apple had three revenue quarters and no September, and every ticker in
    // the cohort reported 'insufficient-quarters'.
    //
    // The annual fact is the other half of the arithmetic — see deriveFourthQuarter. Two extra frames per
    // concept, and the same provenance rules apply to both.
    for (const key of QUARTERLY_KEYS) {
      const c = CONCEPTS[key];
      for (let i = 0; i < c.chain.length; i++) {
        for (const fr of annualCandidates) {
          await pull(c, key, c.taxonomy, c.chain[i], c.unit, fr, 'annualForQuarterly', i);
        }
      }
    }
  } catch (e) {
    if (e instanceof SecThrottled) throttled = true; else throw e;
  }

  // ⚠️ `annualFrame`, NOT `annual`. Spreading `got` and then adding `annual` overwrote got.annual — the
  // ARRAY of fetched annual frames — with the frame DESCRIPTOR from recentAnnualFrame, so selectFacts
  // received an object where it expected a list and cash flow silently disappeared from every ticker.
  // Two different things called the same name one line apart.
  return { ...got, misses, throttled, incomplete: incomplete || throttled, quarters, annualFrame: annual };
}

export { selectFacts } from './xbrl-select.mjs';

/** Write selected facts. One row per (ticker, concept, period_end); a re-run refreshes in place. */
export async function storeFacts(facts) {
  if (!facts.length) return 0;
  await ensureFactTables();
  let written = 0;
  for (let i = 0; i < facts.length; i += 500) {
    const batch = facts.slice(i, i + 500);
    const values = batch.map((f) => sql`(${f.ticker}, ${f.cik}, ${f.concept}, ${f.taxonomy}, ${f.tag},
      ${f.unit}, ${f.kind}, ${f.periodStart}::date, ${f.periodEnd}::date, ${f.fiscalLabel}, ${f.val},
      ${f.accn}, ${f.frame}, ${f.source})`);
    await db.execute(sql`
      insert into sec_xbrl_facts
        (ticker, cik, concept, taxonomy, tag, unit, kind, period_start, period_end, fiscal_label, val, accn, frame, source)
      values ${sql.join(values, sql`, `)}
      on conflict (ticker, concept, period_end) do update set
        cik = excluded.cik, taxonomy = excluded.taxonomy, tag = excluded.tag, unit = excluded.unit, kind = excluded.kind,
        period_start = excluded.period_start, fiscal_label = excluded.fiscal_label, val = excluded.val,
        accn = excluded.accn, frame = excluded.frame, source = excluded.source, ingested_at = now()`);
    written += batch.length;
  }
  return written;
}
