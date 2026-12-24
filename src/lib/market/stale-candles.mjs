// THE ONE QUERY THAT ASKS WHY A SECURITY HAS NO BAR ON THE LATEST COMPLETED SESSION.
//
// ⚠️ THIS FILE EXISTS BECAUSE THE PRODUCTION QUERY WAS INVALID SQL AND EVERY TEST PASSED.
//
// The rebuild's copy ended its f4 CTE with `group by i.ticker)` and then opened `own as (` with no
// comma between them — `syntax error at or near "own"`. The nightly rebuild would have thrown on its
// first statement. It was not caught because the benchmark, the monitor and the audit each carried
// their OWN hand-written copy of the same query with the CTEs in a different order, so the three
// things that ran against a real database were never the thing that shipped. A reconstruction that
// parses tells you nothing about the original; four copies of a query is four queries.
//
// So there is one builder, every caller uses it, and scripts/verify-stale-candles-sql.mjs puts its
// output through the real planner. A comma cannot go missing in a place no test reaches, because
// there is no longer such a place.
//
// ── Why a string and not a drizzle template ─────────────────────────────────────────────────────
//
// The rebuild runs through drizzle; the scripts run through the neon driver directly. A template
// literal cannot be shared across those two, a string can. That means no bind parameters, so this
// builder VALIDATES ITS OWN INPUTS AND THROWS — the date against a date shape, every ticker against
// the symbol shape, and the source list against a fixed allow-list. Both callers' inputs come from
// our own tables, but "it came from our database" is the premise that has gone wrong here before.
import { CORPORATE_ACTIONS } from '../corporate-actions.mjs';
import { LICENSED_CANDLE_SOURCES } from '../licensing/providers.mjs';

/** Calendar days a security may still print bars after a removal filing before the filing stops
 *  explaining its absence. A Form 25 takes effect ten days after filing; twenty is generous. */
export const WIND_DOWN_DAYS = 20;
/** How close a corroborating item must be to the 2.01 it corroborates to be the same event. */
export const CORROBORATION_DAYS = 30;

// Archive-wide coverage is a live operational alarm, not a property of the query plan.
// Keep the original strict <25% missing threshold; a fully covered archive is healthy.
export function candleArchiveCoverage(allTickers, pricedTickers) {
  const universe = new Set(allTickers);
  const candidates = [...universe].filter(t => !pricedTickers.has(t));
  const total = universe.size, missing = candidates.length;
  return { candidates, total, missing, priced: total - missing,
    ok: total > 0 && missing * 4 < total };
}

export function candleCoverageNote(r, session) {
  const pct = r.total ? (100 * r.priced / r.total).toFixed(1) : 'unavailable';
  return `PRODUCTION COVERAGE ${r.ok ? 'OK' : 'ALARM'} ${session}: ${r.priced}/${r.total} archive symbols current (${pct}%); ${r.missing} missing; required >75%`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SYM_RE = /^[A-Z0-9][A-Z0-9.\-]{0,11}$/;

function sourceList() {
  for (const s of LICENSED_CANDLE_SOURCES) {
    if (!/^[a-z0-9_]+$/.test(s)) throw new Error(`stale-candles: refusing source ${JSON.stringify(s)}`);
  }
  return `ARRAY[${LICENSED_CANDLE_SOURCES.map((s) => `'${s}'`).join(',')}]::text[]`;
}

/**
 * Build the staleness query.
 *
 * @param {object} o
 * @param {string} o.sessionDate  the latest COMPLETED session, quorum-selected (not max(date))
 * @param {string[]|null} o.candidates
 *   The tickers to judge. Pass the list when the caller already knows it — the rebuild holds every
 *   ticker with a candle and every ticker the snapshot priced, so the difference is free.
 *
 *   ⚠️ PASSING null COSTS 962 MB. Asking SQL for the candidates means `group by ticker` over the
 *   whole table: a parallel sequential scan of 9.55M rows across 1,445 MB, 123,088 buffer reads
 *   against 3,183 hits, 1,270 ms, to identify 421 names. With the list, it is 421 primary-key
 *   lookups at 86 ms. null stays available for a standalone caller that has no such list.
 */
export function buildStaleCandlesQuery({ sessionDate, candidates = null }) {
  if (!DATE_RE.test(String(sessionDate || ''))) {
    throw new Error(`stale-candles: sessionDate must be YYYY-MM-DD, got ${JSON.stringify(sessionDate)}`);
  }
  let symbols = null;
  if (candidates != null) {
    if (!Array.isArray(candidates)) throw new Error('stale-candles: candidates must be an array or null');
    for (const t of candidates) {
      if (typeof t !== 'string' || !SYM_RE.test(t)) {
        throw new Error(`stale-candles: refusing ticker ${JSON.stringify(t)}`);
      }
    }
    if (!candidates.length) throw new Error('stale-candles: candidates is empty — the caller should skip the query');
    symbols = `ARRAY[${[...new Set(candidates)].map((t) => `'${t}'`).join(',')}]::text[]`;
  }
  // Reviewed exchange evidence also covers issuers that file 6-K rather than 8-K.
  // Bound the evidence to the actual cessation date; a reused symbol cannot inherit it.
  const pairs = CORPORATE_ACTIONS.filter(a => a.retire && a.successorTicker);
  for (const a of pairs) {
    if (!SYM_RE.test(a.ticker) || !SYM_RE.test(a.successorTicker) || !DATE_RE.test(a.effectiveDate))
      throw new Error('invalid reviewed symbol replacement');
  }
  const reviewed = pairs.map(a => `('${a.ticker}','${a.successorTicker}','${a.effectiveDate}'::date)`).join(',');
  const SRC = sourceList();
  const D = `'${sessionDate}'::date`;
  // A partially ingested day can leave thousands of candidates. Do not aggregate each
  // candidate's whole history. Walk the (ticker,date) index backward to its latest licensed
  // bar, one result per distinct candidate; retain the original unbounded form for callers
  // without a list. The date comparison is AFTER the lookup, so a current/future bar cannot
  // be mistaken for a stale ticker. No missing candidate is dropped or capped.
  const lastBar = symbols ? `
    select t.ticker, b.d from unnest(${symbols}) as t(ticker)
      cross join lateral (
        select c.date as d from ticker_daily_candles c
         where c.ticker = t.ticker and c.source = any(${SRC})
         order by c.date desc limit 1
      ) b where b.d < ${D}` : `
    select c.ticker, max(c.date) as d
      from ticker_daily_candles c
     where c.source = any(${SRC})
     group by c.ticker
    having max(c.date) < ${D}`;

  return `
  with sessions as (
    select date, (row_number() over (order by date desc)) - 1 as gap
      from (select date from ticker_daily_candles
             where source = any(${SRC}) and date <= ${D}
             group by date order by date desc limit 400) d),
  last_bar as (${lastBar}),
  reviewed(ticker, successor, effective) as (values ${reviewed}),
  verified_successor as (
    select l.ticker, r.successor from last_bar l join reviewed r on r.ticker = l.ticker
      where l.d < r.effective and r.effective <= ${D}
        and r.effective - l.d <= ${WIND_DOWN_DAYS}),
  -- The CIK behind the ticker today, so a reassigned symbol cannot inherit the previous issuer's
  -- delisting. A ticker's filing history is not the security's history.
  cik_now as (
    select distinct on (e.ticker) e.ticker, e.cik
      from eightk_filings e join last_bar l on l.ticker = e.ticker
     order by e.ticker, e.filed_at desc),
  -- ⚠️ ONE ROW PER ITEM CODE, AND THE CIK COMES FROM THAT ROW. These were
  --     select ticker, min(filed_at) d, max(cik) cik ... group by ticker
  -- which aggregates the date and the issuer INDEPENDENTLY: the earliest filing of the item and the
  -- numerically largest CIK on any filing of it, two facts that need not belong to the same document.
  -- For a reassigned ticker that is precisely the wrong pairing — the old issuer's filing date beside
  -- the new issuer's CIK, or the reverse — and the CIK test exists to catch reassignment. distinct on
  -- keeps date, issuer and accession together, as one filing event.
  -- ⚠️ "SAME ISSUER" IS ENFORCED ONCE, HERE, AND NOWHERE ELSE. It used to be a condition repeated on
  -- each branch of the verdict, and one branch did not have it: item 5.01 could corroborate a 2.01
  -- while belonging to a DIFFERENT issuer, which is exactly the pairing the CIK test exists to refuse.
  -- A rule written in four places has four chances to be written wrong, which is also how the verdict
  -- and its label drifted apart. Each item CTE now joins cik_now on the CIK, so every filing below
  -- belongs to the issuer behind the ticker TODAY by construction, and no consumer has to remember.
  --
  -- ⚠️ A MISSING IDENTIFIER MATCHES NOTHING. This is an inner join on equality: a filing whose CIK we
  -- do not have, or a ticker with no current CIK, yields no row and therefore no evidence. The old
  -- form read "cn.cik is null or e.cik is null or e.cik = cn.cik", which reads "we do not know who
  -- filed this" as "it was the right issuer" — the permissive reading of an absence, on the one test
  -- whose whole purpose is to catch a reassigned symbol.
  --
  -- ⚠️ AND THE FILING CHOSEN IS THE ONE NEAREST THE LAST BAR, not the earliest. Ordering by filed_at
  -- took the FIRST filing of each item, so EZRA — which filed item 2.01 four times between 2026-09-16
  -- and 2026-11-09, with its last bar on 2026-11-24 — offered up the September one, 69 days away,
  -- which the window then correctly rejected. The real event was lost to an older, unrelated filing of
  -- the same item code. Repeated filings are normal; the relevant one is the one that happened when
  -- the security stopped trading.
  f25 as (
    select distinct on (e.ticker) e.ticker, e.filed_at::date d, e.cik, e.accession
      from eightk_filings e
      join last_bar l on l.ticker = e.ticker
      join cik_now cn on cn.ticker = e.ticker and cn.cik = e.cik
     where e.items in ('25','25-NSE')
     order by e.ticker, abs(e.filed_at::date - l.d)),
  i301 as (
    select distinct on (e.ticker) e.ticker, e.filed_at::date d, e.cik, e.accession
      from eightk_filings e
      join last_bar l on l.ticker = e.ticker
      join cik_now cn on cn.ticker = e.ticker and cn.cik = e.cik
     where ',' || e.items || ',' like '%,3.01,%'
     order by e.ticker, abs(e.filed_at::date - l.d)),
  i201 as (
    select distinct on (e.ticker) e.ticker, e.filed_at::date d, e.cik, e.accession
      from eightk_filings e
      join last_bar l on l.ticker = e.ticker
      join cik_now cn on cn.ticker = e.ticker and cn.cik = e.cik
     where ',' || e.items || ',' like '%,2.01,%'
     order by e.ticker, abs(e.filed_at::date - l.d)),
  i501 as (
    select distinct on (e.ticker) e.ticker, e.filed_at::date d, e.cik, e.accession
      from eightk_filings e
      join last_bar l on l.ticker = e.ticker
      join cik_now cn on cn.ticker = e.ticker and cn.cik = e.cik
     where ',' || e.items || ',' like '%,5.01,%'
     order by e.ticker, abs(e.filed_at::date - l.d)),
  -- ⚠️ HAS THIS SYMBOL BEEN REPLACED? The same CIK filing under a DIFFERENT ticker after this
  -- ticker's last bar. FULC continues as SLTE, TGL as TSGB, INDV as SUPN, ACH as ACCH.
  --
  -- ⚠️ A SHARE CLASS IS NOT A SUCCESSOR, and that is the whole guard. One CIK covers the common, the
  -- warrants and the preferreds — LUCY/LUCYW, DGICA/DGICB, CHSCL/CHSCP, nine such pairs trading today
  -- — so without it a warrant's 8-K would retire the common over a two-day vendor gap. A prefix
  -- relationship or a shared four-character stem is refused. It costs precision on bankruptcy and
  -- foreign re-tickers (KPTI to KPTIQ, YHNA to YHNAF), which keep the stem; those reach the same
  -- published outcome through the gap test under a less specific reason. Measured: zero of the
  -- 14,097 securities trading today match this rule.
  succ as (
    select cn.ticker, string_agg(distinct e2.ticker, ' ' order by e2.ticker) as successors
      from cik_now cn
      join last_bar l on l.ticker = cn.ticker
      join eightk_filings e2 on e2.cik = cn.cik and e2.ticker <> cn.ticker
     where e2.filed_at::date > l.d
       and not (length(cn.ticker) >= 3 and e2.ticker like cn.ticker || '%')
       and not (length(e2.ticker) >= 3 and cn.ticker like e2.ticker || '%')
       and not (length(cn.ticker) >= 4 and length(e2.ticker) >= 4
                and left(cn.ticker, 4) = left(e2.ticker, 4))
     group by cn.ticker),
  -- ⚠️ LIQUIDITY JUDGED FROM THE SECURITY'S OWN BARS, NOT FROM screener_stocks. The publishing policy
  -- nulls avg_vol for exactly these securities, so reading liquidity back out of the table would make
  -- each one invisible to the alarm on the run AFTER the first run flagged it. Its own last close and
  -- its own 30-session average cannot be cleared by anything this code does.
  own as (
    select l.ticker, b.last_close, b.avg30
      from last_bar l
      cross join lateral (
        select max(close) filter (where date = l.d) as last_close, avg(volume)::float8 as avg30
          from (select date, close, volume from ticker_daily_candles
                 where ticker = l.ticker and source = any(${SRC})
                 order by date desc limit 30) r) b),
  f8k as (
    select e.ticker, max(e.filed_at)::date d from eightk_filings e
     join last_bar l on l.ticker = e.ticker
     where e.filed_at > now() - interval '120 days' group by e.ticker),
  f4 as (
    select i.ticker, max(i.filing_date)::date d from insider_trades i
     join last_bar l on l.ticker = i.ticker
     where i.filing_date > current_date - 120 group by i.ticker)
  select l.ticker,
         l.d::text as last_bar,
         coalesce(sg.gap, 999)::int as gap_sessions,
         own.last_close, own.avg30,
         ss.company, ss.asset_type, ss.price, ss.avg_vol, ss.market_cap,
         f25.d::text as form25_at, i301.d::text as item301_at,
         i201.d::text as item201_at, i501.d::text as item501_at,
         f8k.d::text as last_8k, f4.d::text as last_form4,
         cn.cik as cik_now, f25.cik as cik_25, i301.cik as cik_301, i201.cik as cik_201,
         -- ⚠️ THE VERDICT AND ITS LABEL COME FROM ONE DEFINITION — see the ev lateral below. They were
         -- two copies of the same predicate, and they had already drifted: the label's acquisition
         -- branch omitted the corroboration test, so sixteen securities carried delist_kind =
         -- 'acquisition' while delist_signal was false. A report would have stated a fact the
         -- classifier did not believe. Writing a condition twice is how that happens.
         ev.f25_ok or ev.acq_ok as delist_signal,
         case when ev.f25_ok then 'form_25' when ev.acq_ok then 'acquisition' else null end as delist_kind,
         -- An unresolved listing deficiency: reported, never promoted to a delisting on its own.
         ev.deficiency as listing_deficiency,
         (sc.ticker is not null or vs.ticker is not null) as symbol_changed,
         coalesce(vs.successor, sc.successors) as successors,
         (f8k.ticker is not null or f4.ticker is not null) as issuer_filing,
         -- A foreign private issuer files 6-K and 20-F, neither of which we ingest, so every test
         -- above is BLIND for it rather than false. Saying so is the difference between "we could not
         -- explain this" and "this is an ingestion failure".
         (cn.ticker is null) as no_8k_history
    from last_bar l
    left join sessions sg on sg.date = l.d
    left join own on own.ticker = l.ticker
    left join screener_stocks ss on ss.ticker = l.ticker
    left join cik_now cn on cn.ticker = l.ticker
    left join f25 on f25.ticker = l.ticker
    left join i301 on i301.ticker = l.ticker
    left join i201 on i201.ticker = l.ticker
    left join i501 on i501.ticker = l.ticker
    left join succ sc on sc.ticker = l.ticker
    left join verified_successor vs on vs.ticker = l.ticker
    left join f8k on f8k.ticker = l.ticker
    left join f4 on f4.ticker = l.ticker
    -- ⚠️ EVIDENCE OF REMOVAL, NOT THE PRESENCE OF AN ITEM CODE, defined ONCE and read by every
    -- consumer in the select list above.
    --
    -- 1. f25_ok — Form 25 or 25-NSE, the exchange's application to strike the security from listing,
    --    filed by the issuer still behind this ticker, with the bars stopping around it. Checked
    --    against the last bar even so, because a Form 25 for a warrant class does not delist the
    --    common.
    -- 2. acq_ok — a completed acquisition: item 2.01 CORROBORATED, within ${CORROBORATION_DAYS} days
    --    and by the same issuer, by a delisting notice, a change in control or a Form 25. Item 2.01
    --    alone is "Completion of Acquisition OR Disposition of Assets": it covers selling a factory,
    --    the acquirer files it too, and the acquirer keeps trading.
    --
    -- ⚠️ ITEM 3.01 ALONE IS DELIBERATELY ABSENT FROM BOTH. The item is "Notice of Delisting or Failure
    -- to Satisfy a Continued Listing Rule or Transfer of Listing" — three different events sharing one
    -- code. A bid-price deficiency a company is still working to cure reads identically to a completed
    -- delisting, and stopped bars cannot separate them, because a security halted pending a cure has
    -- no bars either. It surfaces as deficiency, which nothing promotes to a verdict; the security is
    -- then classified by its gap and its filing activity like any other.
    cross join lateral (
      select
        -- ⚠️ NO CIK TEST HERE, AND THAT IS NOT AN OMISSION. Every filing reaching this lateral already
        -- belongs to the issuer behind the ticker today, enforced by the join in each item CTE above.
        -- Repeating it per branch is what left item 5.01 without one.
        --
        -- ⚠️ THE WINDOW IS TWO-SIDED. It read "l.d <= f25.d + 20" — the bars did not continue more than
        -- twenty days past the filing — which bounds nothing on the other side: a Form 25 filed two
        -- months after a security went quiet satisfied it, and with the nearest-filing selection above
        -- it would then be paired with a stop it has nothing to do with. A removal and a last bar
        -- belong within twenty days of EACH OTHER, in either order: an exchange files a Form 25 about
        -- ten days before it takes effect, and the paperwork can equally land days after the close.
        (f25.d is not null and abs(l.d - f25.d) <= ${WIND_DOWN_DAYS}) as f25_ok,
        (i201.d is not null
         and abs(l.d - i201.d) <= ${WIND_DOWN_DAYS}
         and (
              (i301.d is not null and abs(i301.d - i201.d) <= ${CORROBORATION_DAYS})
           or (i501.d is not null and abs(i501.d - i201.d) <= ${CORROBORATION_DAYS})
           or (f25.d is not null and abs(f25.d - i201.d) <= ${CORROBORATION_DAYS})
         )) as acq_ok,
        (i301.d is not null and abs(l.d - i301.d) <= ${WIND_DOWN_DAYS}) as deficiency
    ) ev`;
}

/** One row from the query, as the staleness classifier wants it. */
export const staleRowToSignals = (r) => ({
  gapSessions: Number(r.gap_sessions),
  delistSignal: r.delist_signal === true,
  symbolChanged: r.symbol_changed === true,
  issuerFiling: r.issuer_filing === true,
  lastClose: r.last_close == null ? null : Number(r.last_close),
  avg30: r.avg30 == null ? null : Number(r.avg30),
});

// A reviewed recent rename must not turn a missing active successor into a clean check.
// The predecessor's values never become the successor's prices or volume. A missing
// successor stays visible until data lands or there is evidence of another retirement.
export function missingReviewedSuccessors(session, priced, staleRows = [], knownTickers = null) {
  const stale = new Map(staleRows.map(r => [r.ticker, r.staleness]));
  return CORPORATE_ACTIONS.filter(a => a.retire && a.successorTicker &&
    a.effectiveDate <= session &&
    (!knownTickers || knownTickers.has(a.ticker) || knownTickers.has(a.successorTicker)) &&
    !priced.has(a.successorTicker) &&
    !['symbol_changed', 'delisted'].includes(stale.get(a.successorTicker)))
    .map(a => a.successorTicker);
}
