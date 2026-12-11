// SERVER-SIDE TICKER SEO DATA BUNDLE — implementation.
//
// App code must import this through ticker-seo.server.mjs, whose `server-only` guard fails the BUILD
// if a client component ever pulls it in. This unguarded file exists so the verification scripts,
// which run in plain Node, can exercise real bundles against the live database; `server-only` throws
// outside a React Server Component and would block them. Same split, for the same reason, as
// wire-sources.mjs / wire-sources.server.mjs.
//
// NO PAID VENDOR CALLS. Not Finnhub, not Polygon, not Tiingo, not anything request-priced. There is
// no fetch in this file at all. Every value comes from data Catalyst Pit already stores, and that is
// a hard constraint rather than a preference: a server-rendered page sits on the critical path of the
// HTML response, so a vendor outage would become a site outage and a crawl would become a metered
// bill. The live quote, the intraday chart and the vendor metrics stay exactly where they are —
// fetched by the client, untouched by this file.
//
// The driver is the same Neon serverless client src/lib/db.js builds on, used directly rather than
// through Drizzle: this module issues one hand-written statement and needs no schema, and keeping it
// import-light is what lets the security suite run it under plain Node.
import { neon } from '@neondatabase/serverless';
import { buildPublicView, buildEligibility } from './ticker-seo-view.mjs';
import { canonicalSymbol, aliasGroup } from './ticker-alias.mjs';
import { LICENSED_CANDLE_SOURCES_SQL, LICENSED_META_SOURCES } from './licensing/providers.mjs';
// ⚠️ THE THRESHOLD IS IMPORTED, NOT RETYPED, and the reason is the same one the licensed-source
// constant carries. The per-row view withholds a dollar figure using this number and the net below
// excludes rows using it; a second copy would let the two drift, and the symptom would be a net
// that none of the filings printed beside it add up to. See insider-price-sanity.mjs for why the
// number is 10 and for the five distinct causes a mismatch turned out to have.
import { MAX_RECONCILABLE_PRICE_RATIO } from './insider-price-sanity.mjs';
// ⚠️ THE ROW-VISIBILITY PREDICATE IS IMPORTED, NOT RETYPED HERE, and this is the fourth consumer of
// it rather than a fourth copy. /ticker/[symbol]/insiders, the sitemap's bulk list and the canonical
// page's link gate all ask different questions of the same set of filings, and this statement now
// asks a fifth. A page that lists five filings the sub-page it links to will not show is the exact
// inconsistency one definition exists to make impossible.
import { visibleRowPredicate } from './ticker-insiders.mjs';
// Bound by this module's own default, so a caller that forgets the boundary gets the PUBLIC one.
// See getTickerBundle below for why the default is fail-closed rather than null.
import { eodCutoffIso } from './entitlement-rules.mjs';

/**
 * The servable-provenance clause for screener_meta, built from the licensing list rather than
 * retyped as a literal. Same argument as LICENSED_CANDLE_SOURCES_SQL: binding an array parameter
 * through this driver renders as any(($2)) and the query throws, so a code-owned literal it is.
 * There is no user input anywhere near it.
 */
const LICENSED_META_SOURCES_SQL =
  `ARRAY[${LICENSED_META_SOURCES.map((s) => `'${s}'`).join(',')}]::text[]`;

// Rolling window for the insider summary. Two quarters: long enough that one filing does not define
// the picture, short enough that it still describes the company now.
export const INSIDER_WINDOW_DAYS = 180;

// How many completed sessions the performance block is measured over. 260 trading days is one year
// plus a margin, which is what a "52-week" range needs to exist at all — and it is the whole window
// read, so nothing here can reach back further than a year by accident.
export const HISTORY_SESSIONS = 260;

let client = null;
const conn = () => (client ||= neon(process.env.DATABASE_URL));

// ONE ROUND TRIP, NINE INDEPENDENT READS.
//
// Measured both ways against the live database. Nine queries issued with Promise.all and this single
// statement land within a couple of milliseconds of each other in wall time (~50ms from a laptop,
// almost all of it network), because every read here is an index lookup costing well under a
// millisecond on the server. What differs is what they cost the platform: nine HTTP requests and nine
// connections per render, or one. Under a crawl that is the entire argument — so the reads are
// independent subqueries inside a single plan, which Postgres evaluates independently while the
// function pays one round trip.
//
// Every date is cast to text and every timestamp formatted in SQL rather than handed to a driver to
// interpret, so what arrives is already the string the public model publishes and no timezone can
// shift a filing date across a day boundary.
// Exported for verify-ticker-alias-consolidation, which runs this statement and the pre-change one
// side by side against the live database and asserts they agree row for row on every symbol that
// has no alias. A claim that a query rewrite changed nothing is worth exactly as much as the diff
// that proves it.
export const BUNDLE_SQL = `
  select
    (select to_jsonb(r) from (
        -- industry/sector/country/asset_type come along for the view model's exact test that a
        -- company name is not character-identical to a description of the company; they are public
        -- facts it publishes anyway. The name-sharing count that used to sit here is gone with the
        -- heuristic it fed.
        select ticker, company, exchange, sector, industry, country, asset_type, market_cap
          from screener_stocks where ticker = any($3::text[])
         order by (ticker = $1) desc limit 1
      ) r) as identity,

    -- ⚠️ THE SECURITY MASTER, READ DIRECTLY — NOT ONLY ITS DOWNSTREAM COPY.
    --
    -- screener-data.js's companyIdentity() reads this table and writes the name into
    -- screener_stocks.company on the nightly rebuild, so for anything in the screener universe the
    -- two agree — measured, 15,815 overlapping symbols and ZERO disagreements. What the copy cannot
    -- carry is a symbol the screener has no row for at all: LBTY has 114 insider filings, is
    -- isKnownSymbol-true, is in the sitemap, and has no screener_stocks row, so reading only the copy
    -- renders a page with no company name while we hold "Liberty Global Ltd." from its own Form 4.
    -- That is 2,816 sitemap-shaped symbols. One more subquery in the same plan, same round trip.
    (select to_jsonb(r) from (
        select name, source from security_identity where ticker = any($3::text[])
         order by (ticker = $1) desc limit 1
      ) r) as master,

    -- ── THE SHARE COUNT, AND THE REASON IT IS READ HERE AT ALL ────────────────
    --
    -- ⚠️ A MARKET CAP IS A SHARE COUNT TIMES A PRICE, AND 17 OF THEM ARE PUBLISHED FROM A SHARE
    -- COUNT OF 100. Measured on the live table: Rafael Holdings carries shares_out = 100 and
    -- therefore market_cap = 132, and the ticker page's About block prints "Market cap $132".
    -- Clywedog is the same shape at 558. Seventeen symbols sit below $10,000 and 169 below $1M.
    -- That is not a small market cap, it is a cover-page value that is not a share count — and the
    -- figure derived from it must not be presented as a verified fact. The view model refuses a
    -- market cap that no credible share count supports; see MIN_CREDIBLE_SHARES. Measured: six symbols
    -- lose a published market cap, 5,992 gain a published share count.
    --
    -- ⚠️ AND IT IS READ UNDER THE PROVENANCE GATE, from screener_meta, rather than from the
    -- screener's downstream copy. /api/ticker has read this table under exactly this clause since
    -- the licensing work: 8,103 rows record no origin and are not servable, which is the same NULL
    -- means UNKNOWN rule the fundamentals read above follows.
    -- ⚠️ annual_dividend RIDES THE CLAUSE THAT IS ALREADY HERE, which is the whole reason it is read
    -- from this subquery rather than from a sixth one. 2,858 of the 8,205 sec+tiingo rows carry a
    -- dividend; 5,244 more sit on source = NULL rows that this clause already refuses, and those
    -- stay refused. It is the declared trailing annual rate per share, not a forecast and not a
    -- payment — the view model names it as such and dates it by the row's own updated_at.
    (select to_jsonb(r) from (
        select shares_out, market_cap, annual_dividend, updated_at::text as updated_at
          from screener_meta
         where ticker = any($3::text[]) and source = any(${LICENSED_META_SOURCES_SQL})
         order by (ticker = $1) desc limit 1
      ) r) as meta,

    (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
        select t.transaction_date::text as transaction_date,
               t.filing_date::text      as filing_date,
               t.executive, t.title, t.action, t.shares, t.price_per_share, t.total_value,
               t.rule_10b5_1, t.filing_url,
               -- ⚠️ CARRIED OUT TO THE VIEW RATHER THAN DECIDED HERE. The row travels with the
               -- close it was compared against so that ticker-seo-view.mjs can apply
               -- priceIsIrreconcilable itself and the decision stays testable in one pure module.
               -- A boolean computed here would be a second implementation of the same rule.
               ref.close                as ref_close
          from (
            -- The limit has to happen before the close lookup, or this joins every filing the
            -- issuer ever made. Five rows, five index seeks.
            --
            -- ── ⚠️ NO TIEBREAK, AND NOT ADDING ONE IS A MEASURED DECISION ────
            --
            -- Filings that share a filing_date AND a transaction_date are ordered by whatever the
            -- plan produces, so in principle the five could differ between regenerations. An
            -- explicit id tiebreak was written here and then REMOVED, because measuring it said
            -- the opposite of what the theory said:
            --
            --   · the existing statement, run twice against production over 120 tickers, returned
            --     IDENTICAL rows every time — the instability is theoretical, not observed;
            --   · id asc and id desc BOTH changed which same-day rows appear, on 83 and 75 of
            --     152 tickers respectively, so neither reproduces the current order — the plan's
            --     tie order is the index's physical order, not an id order;
            --   · the five filings' DATES were identical in all 120 either way, so nothing was
            --     being corrected: the change would only swap one equally valid same-day row for
            --     another on half the ticker corpus.
            --
            -- Making that swap inside a release whose purpose is withholding a false dollar figure
            -- would be an unrelated change to the research on ~5,000 pages, bought with no measured
            -- benefit. If reproducibility is wanted later it needs its own change and its own
            -- before-and-after, with a tiebreak chosen to MATCH the current order rather than to
            -- replace it.
            select transaction_date, filing_date, executive, title, action, shares,
                   price_per_share, total_value, rule_10b5_1, filing_url
              from insider_trades
             -- ⚠️ BOTH HALVES, OR THE PAGE SHOWS A CORRECTED FILING'S OLD NUMBERS. Excluding
             -- amendments alone leaves the superseded original in, which is the version the 4/A came
             -- to replace; every other insider consumer pairs these two predicates.
             --
             -- ⚠️ AND THE FREE END-OF-DAY BOUNDARY, WHICH THIS STATEMENT DID NOT APPLY FOR MONTHS.
             -- Both halves of the amendment rule and the cutoff now come from ONE definition
             -- (visibleRowPredicate in ticker-insiders.mjs) rather than being written out here.
             -- Measured on the live table at the moment of the change: 790 filings across 212
             -- tickers sat past the Free boundary, and 494 of them were inside the five rows this
             -- subquery publishes — NVDA, PANW, REGN, MET, CRWD, NET, RBLX among them, which is to
             -- say the leak was concentrated on the most-crawled symbols. /api/insiders withheld
             -- those same rows from the same anonymous visitor on the same afternoon.
             --
             -- The predicate is placed INSIDE the limited subselect, before the close lookup, so the
             -- plan still seeks five rows and the lateral join still runs five times. Nothing about
             -- the shape of this read changed.
             where ticker = any($3::text[]) and ${visibleRowPredicate(4)}
             order by filing_date desc, transaction_date desc
             limit 5
          ) t
          -- ⚠️ left join, SO A SECURITY WE HOLD NO LICENSED CLOSE FOR STILL PUBLISHES ITS FILINGS.
          -- An inner join here would silently drop every insider row for any ticker outside the
          -- licensed candle set. A null close means the comparison cannot be made, which the view
          -- treats as unknown rather than as a failure.
          left join lateral (
            select c.close from ticker_daily_candles c
             where c.ticker = any($3::text[]) and c.source = any(${LICENSED_CANDLE_SOURCES_SQL})
               and c.date <= t.transaction_date and c.close > 0
             order by c.date desc limit 1
          ) ref on true
         -- Re-stated after the join because a lateral join does not promise to preserve the inner
         -- order. Same keys as the subselect, so the five rows keep the order they were chosen in.
         order by t.filing_date desc, t.transaction_date desc
      ) r) as insider_recent,

    (select to_jsonb(r) from (
        -- The stored action vocabulary is BUY / SELL / OTHER, upper case. Matched case-insensitively
        -- rather than against a literal, because a mismatch here is silent: every count comes back
        -- zero and a page reports "35 trades, 0 buys, 0 sells" without anything failing.
        select count(*)::int                                          as trades,
               count(*) filter (where upper(w.action) = 'BUY')::int   as buys,
               count(*) filter (where upper(w.action) = 'SELL')::int  as sells,
               -- OTHER covers grants, option exercises and gifts. They are real Form 4 rows and are
               -- counted in the trades total, but they are not purchases or sales and must not move a net.
               --
               -- ── ⚠️ AND NEITHER MAY A FIGURE THAT CANNOT BE TRUE ───────────
               --
               -- Measured over a year of open-market purchases, SIX filings carried $13.27bn of
               -- stated value against $15.87bn for all 16,561 reconcilable rows — so this sum was
               -- decided by a handful of rows rather than by the market. One Form 4 states 3,149,470
               -- shares at $3,149.47 on a stock that closed at $4.76, which is $9.9bn of "insider
               -- buying" on a microcap, and its own footnotes describe a warrant exercise. Another
               -- is Toyota's ordinary share price set against our ADS close, a 1:10 unit mismatch
               -- where neither number is wrong. See insider-price-sanity.mjs for all five causes.
               --
               -- ⚠️ is true, NOT is not false. A row we cannot compare — no stated price, or no
               -- licensed close for that date — is UNKNOWN, and unknown rows keep counting. Only a
               -- comparison that was made and failed drops out of the sum.
               -- ── ⚠️ null, NOT ZERO, WHEN NOTHING RECONCILABLE IS LEFT ─────
               --
               -- Subtracting the withheld rows leaves a sum of nothing, and a sum of nothing is 0,
               -- which reads as "purchases and sales balanced out" — the opposite of "we cannot
               -- say". Wynn Resorts is the case that showed it: all 21 of its market-coded sales in
               -- the window are written call options priced at a $3.72-$7.36 PREMIUM against an
               -- $82.85 share close, so every one is withheld and the honest answer is that this
               -- window has no statable net. Twelve pages behaved this way, including ASX, which is
               -- the best-ranking query in the Search Console baseline.
               --
               -- The condition is deliberately narrow: there WERE market transactions, and not one
               -- of them survived. A window with no purchases or sales at all keeps returning 0
               -- exactly as before, because that genuinely is a net of zero.
               case
                 when count(*) filter (where upper(w.action) in ('BUY', 'SELL')) > 0
                  and count(*) filter (where upper(w.action) in ('BUY', 'SELL')
                                         and w.irreconcilable is not true) = 0
                   then null
                 else sum(case when w.irreconcilable is true    then  0
                               when upper(w.action) = 'BUY'     then  w.total_value
                               when upper(w.action) = 'SELL'    then -w.total_value
                               else 0 end)
               end::numeric                                           as net,
               -- ⚠️ PUBLISHED, BECAUSE A SILENT EXCLUSION IS ITS OWN MISSTATEMENT. The buys and
               -- sells counts still include these filings — they happened, and the page still lists
               -- them — so without this number a reader sees "4 buys" over a net that only three of
               -- them add up to. The view turns it into a sentence; see PRICE_IRRECONCILABLE_NOTE.
               -- ⚠️ BUY AND SELL ONLY, OR THE NUMBER OVERSTATES ITSELF. A grant, option exercise or
               -- gift contributes nothing to the net whatever its price says, so an irreconcilable
               -- OTHER row is not a filing "the net excludes" — it was never in it. Counting those
               -- gave LONA 2 withheld against 1 purchase, a sentence no reader could reconcile.
               count(*) filter (where w.irreconcilable is true
                                  and upper(w.action) in ('BUY', 'SELL'))::int as value_withheld,
               max(w.filing_date)::text                               as latest
          from (
            select t.action, t.total_value, t.filing_date,
                   -- ⚠️ BUY AND SELL ONLY, AND THAT CONDITION IS THE RULE, not a shortcut because
                   -- other actions do not reach the net anyway. A Form 4's price column holds a
                   -- STRIKE on an exercise and a grant price on an award, and both are meant to sit
                   -- far from the market — Musk's Tesla exercise is $23.34 against a $404.66 close.
                   -- Judging those rows withheld $7.09bn that was genuinely paid. Mirrors
                   -- isMarketPriced in insider-price-sanity.mjs, which the view applies per row.
                   case
                     when upper(t.action) not in ('BUY', 'SELL') then null
                     when t.price_per_share > 0 and ref.close > 0
                       and (t.price_per_share / ref.close > ${MAX_RECONCILABLE_PRICE_RATIO}
                            or t.price_per_share / ref.close < 1.0 / ${MAX_RECONCILABLE_PRICE_RATIO})
                       then true
                     when t.price_per_share > 0 and ref.close > 0 then false
                     else null
                   end as irreconcilable
              from insider_trades t
              -- left join for the same reason as insider_recent: no licensed close must never mean
              -- no insider history.
              left join lateral (
                select c.close from ticker_daily_candles c
                 where c.ticker = any($3::text[]) and c.source = any(${LICENSED_CANDLE_SOURCES_SQL})
                   and c.date <= t.transaction_date and c.close > 0
                 order by c.date desc limit 1
              ) ref on true
             where t.ticker = any($3::text[])
               -- ⚠️ THE SAME BOUNDARY AS insider_recent ABOVE, AND GATING ONE WITHOUT THE OTHER
               -- WOULD BE WORSE THAN GATING NEITHER. This subquery publishes 'latest', the newest
               -- filing date we hold — the single most direct statement of a filing a free visitor
               -- may not see yet — and counts that the page prints over the rows insider_recent
               -- lists. Two different predicates would put "61 transactions" above a list that
               -- cannot contain them and a "latest filing" date matching nothing on the page.
               and ${visibleRowPredicate(4, 't')}
               and t.filing_date > (current_date - $2::int)
          ) w
      ) r) as insider_summary,

    (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
        select transaction_date::text as transaction_date,
               disclosure_date::text  as disclosure_date,
               representative, member_slug, party, state, chamber, action, amount_range
          from congress_trades
         where ticker = any($3::text[])
         order by transaction_date desc
         limit 5
      ) r) as congress,

    -- READ FROM THE EXISTING ROLLUP, never recomputed. See the note under this statement.
    (select to_jsonb(r) from (
        -- ⚠️ shares_out TRAVELS WITH THE PERCENTAGE, AND IT DID NOT BEFORE. The page published
        -- "Percent of shares outstanding 80.57%" with neither the numerator's denominator nor any
        -- way for a reader to check it. The rollup withholds this column and the ratio TOGETHER
        -- whenever the denominator is arithmetically impossible, so where one is present both are,
        -- and publishing both is what turns a figure into a calculation somebody can verify.
        select as_of_quarter::text as as_of_quarter, filer_count, inst_shares, inst_value,
               shares_out, ownership_pct, updated_at
          from ticker_institutional_ownership where ticker = any($3::text[])
         order by (ticker = $1) desc limit 1
      ) r) as institutions,

    -- Canonical events only: cluster_id is null is ONE row per real-world story, which is the whole
    -- point of the engine. TWO columns leave this subquery. The other thirty-three describe our
    -- pipeline — which feed found it, how many found it, when we received it, how it was deduped,
    -- enriched and scored — and are not selected at all, so nothing downstream can publish them by
    -- accident. the summary column is excluded for the same reason it was stripped from the wire payload:
    -- audited live it carried "(Source: Bloomberg)" and, once, a slab of a publisher's raw markup.
    (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
        select headline,
               to_char(published_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as published_at
          from primary_events
         where tickers && $3::text[]
           and cluster_id is null
           and display_ready
           and headline is not null
         -- ⚠️ THE HEADLINE IS A TIEBREAK, NOT DECORATION, AND THIS WAS ALREADY BROKEN.
         --
         -- "order by published_at desc limit 5" alone is NOT deterministic. Coca-Cola carries four
         -- events stamped 2026-12-02 14:00:00 and they straddle the cut, so two consecutive runs
         -- of the IDENTICAL statement returned the last two rows in opposite orders — measured,
         -- before this change and unrelated to it. A cached page could therefore be rebuilt with
         -- its news block reshuffled, or with a different fifth story, for no reason a reader or a
         -- crawler could see. It also made "this rewrite changed nothing" untestable, which is how
         -- it was found. Any total order will do; the headline is the one column already selected.
         order by published_at desc, headline
         limit 5
      ) r) as news,

    (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
        select report_date::text as report_date,
               to_char(filed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as filed_at,
               items, filing_url
          from eightk_filings
         where ticker = any($3::text[])
         order by filed_at desc
         limit 3
      ) r) as filings,

    -- ⚠️ source = LICENSED_CANDLE_SOURCES, WHICH THIS READ DID NOT HAVE. The clause is the one from
    -- lib/licensing/providers.mjs, imported rather than retyped. Measured today the table is 100%
    -- 'tiingo_split_adj' across 7,781,532 rows and 14,489 tickers, so nothing changes on the live
    -- site — and that is exactly the condition under which this is worth adding, because the
    -- Polygon rows it would have published were on disk and readable for weeks after the fetcher
    -- was deleted. the source column on this table was introduced as a CONVENTION discriminator and forty
    -- readers took it without a second thought; a read gate that only exists where somebody
    -- remembered it is not a gate. See the write-gate-is-not-a-read-gate note in providers.mjs.
    (select to_jsonb(r) from (
        select date::text as date, close, volume
          from ticker_daily_candles
         where ticker = any($3::text[]) and source = any(${LICENSED_CANDLE_SOURCES_SQL})
         order by date desc, (ticker = $1) desc limit 1
      ) r) as candle,

    -- ── THE COMPLETED-SESSION PERFORMANCE WINDOW ──────────────────────────────
    --
    -- ⚠️ EVERY FIGURE HERE IS TWO LICENSED CLOSES AND THE TWO DATES THEY FALL ON. There is no quote,
    -- no last sale and no intraday value anywhere in it — which is what makes it publishable in
    -- shared, cached HTML served to guests and crawlers under the closing-basis rule.
    --
    -- ⚠️ AND THE ROW NUMBER IS THE SESSION COUNT, NOT A CALENDAR OFFSET. rn = 22 is "22 completed
    -- sessions ago", which is what a month of trading is; subtracting 30 days would land on a
    -- holiday or a weekend and silently fall through to whatever close came next. The date of the
    -- baseline travels with the number so the reader is never asked to assume which day it was.
    --
    -- row_number() is computed over the whole series before ORDER BY/LIMIT at this level, and both
    -- orderings are date desc, so rn 1..N are exactly the N most recent sessions.
    (select to_jsonb(r) from (
        -- ⚠️ ONE ROW PER SESSION, AND THIS IS WHERE A NAIVE UNION WOULD HAVE BROKEN THE ARITHMETIC.
        -- Six of the alias groups carry candles under BOTH spellings — BRK-B holds 1,291 sessions
        -- and BRK.B holds 810, overlapping on 810 of them. Reading ticker = any(...) without
        -- deduplicating would put the same session in bars twice, and rn is not a date: rn = 22
        -- would then mean ELEVEN completed sessions, so "1 month" would report a fortnight's
        -- change under a month's label. Every figure in this subquery is derived from rn.
        --
        -- distinct on (date) is sound here because the two spellings AGREE: measured across all
        -- 2,395 overlapping sessions in the six affected groups, zero disagreeing closes and a
        -- maximum difference of 0. They are the same Tiingo series written under two keys. The
        -- canonical spelling still wins the tie, so the choice is deterministic rather than
        -- whichever row the planner reached first.
        with sessions as (
          select distinct on (date) date, close, high, low, volume
            from ticker_daily_candles
           where ticker = any($3::text[]) and source = any(${LICENSED_CANDLE_SOURCES_SQL})
           order by date desc, (ticker = $1) desc
        ),
        bars as (
          select date, close, high, low, volume,
                 row_number() over (order by date desc) as rn
            from sessions
           order by date desc
           limit ${HISTORY_SESSIONS}
        )
        select
          (select count(*)::int from bars)                        as sessions,
          (select date::text from bars where rn = 1)              as as_of,
          (select close      from bars where rn = 1)              as last_close,
          (select date::text from bars where rn = 2)              as prev_date,
          (select close      from bars where rn = 2)              as prev_close,
          (select date::text from bars where rn = 6)              as w1_date,
          (select close      from bars where rn = 6)              as w1_close,
          (select date::text from bars where rn = 22)             as m1_date,
          (select close      from bars where rn = 22)             as m1_close,
          (select date::text from bars where rn = 64)             as m3_date,
          (select close      from bars where rn = 64)             as m3_close,
          (select date::text from bars order by rn desc limit 1)  as first_date,
          (select close      from bars order by rn desc limit 1)  as first_close,
          -- The range is taken from the session HIGHS and LOWS, not from closes, because that is
          -- what "52-week high" means everywhere else it is published. Both carry their own date.
          (select max(high) from bars)                            as high,
          (select min(low)  from bars)                            as low,
          (select date::text from bars order by high desc, date desc limit 1) as high_date,
          (select date::text from bars order by low  asc,  date desc limit 1) as low_date,
          (select round(avg(volume)) from bars where rn <= 21)    as avg_volume_21d
      ) r) as history,

    -- ⚠️ THE GATE THAT DECIDES WHETHER A RETURN MAY BE SHOWN AT ALL, read here rather than
    -- rediscovered. ticker_price_quality records where a symbol's series stops describing the same
    -- security on both sides — a reused ticker (FIG closes at 23.83 as one company and opens at
    -- 115.50 as Figma), a reverse split that was never applied through the history (LAZR steps
    -- 0.1884 → 50.60 and rendered one congressional trade as +23,169.6%), or a sub-penny series
    -- whose percentages are quote granularity. lib/price-continuity.mjs owns the rule; the view
    -- model applies it to each baseline date with returnBlocked().
    (select to_jsonb(r) from (
        select usable, reason, last_break::text as last_break
          from ticker_price_quality where ticker = any($3::text[])
         order by (ticker = $1) desc limit 1
      ) r) as price_quality,

    -- ── SEC-DERIVED FUNDAMENTALS, AND THE PROVENANCE GATE IS IN THE WHERE CLAUSE ───────────────
    --
    -- ⚠️ source = 'sec' IS NOT A FILTER FOR TIDINESS. 362 of the 7,134 rows in this table predate
    -- the licensing work and were Polygon-derived with a NULL source; they are not servable, and
    -- 'sec' is the only value that is. /api/ticker has read this table under exactly this clause
    -- since the fundamentals work landed — what was missing is that the SERVER-RENDERED page, the
    -- one a crawler and an AI fetcher actually read, carried none of it.
    --
    -- Every value is one TTM window of filed facts, and ttm_end_date is the period it describes.
    -- A fundamental is as of a filing, never as of now, so the date is published beside the number
    -- rather than left to be assumed — showing stale revenue as current revenue is the specific
    -- thing this page is not allowed to do.
    (select to_jsonb(r) from (
        select ttm_end_date::text as ttm_end_date,
               eps_diluted_ttm, eps_basic_ttm, revenue_ttm_sec, net_income_ttm, gross_profit_ttm,
               operating_cash_flow, capex, free_cash_flow,
               assets, liabilities, equity, cash, total_debt,
               gross_margin, oper_margin, net_margin, roe, roa,
               current_ratio, debt_equity,
               rev_growth_ttm, eps_growth_ttm,
               gross_profit_basis, total_debt_basis
          from screener_fundamentals
         where ticker = any($3::text[]) and source = 'sec'
         order by (ticker = $1) desc limit 1
      ) r) as fundamentals,

    (select to_jsonb(r) from (
        select settlement_date::text as settlement_date, short_int_shares, days_to_cover, avg_daily_volume
          from short_interest where ticker = any($3::text[])
         order by settlement_date desc, (ticker = $1) desc limit 1
      ) r) as short_interest,

    -- ── OTHER COMPANIES IN THE SAME CLASSIFICATION ────────────────────────────
    --
    -- ⚠️ ZERO. That was the measured count of links to another company on every one of 11,801
    -- ticker URLs — the page that is 97% of our crawlable surface was a leaf of the link graph, and
    -- a crawler arriving on one could reach no research about any other security from it.
    --
    -- ⚠️ AND THIS IS A CLASSIFICATION, NOT A COMPARISON OR A RECOMMENDATION. The industry is the
    -- SIC-derived classification this page ALREADY publishes two lines higher in its own About
    -- table; listing the other securities carrying it states a fact about our classification and
    -- nothing about whether these companies are alike, substitutable or worth buying. The heading
    -- says exactly that. Nothing is scored, ranked by quality or described as a peer group.
    --
    -- Four conditions, each one load-bearing:
    --   a NAME, or the link is a bare symbol and the page behind it is noindex anyway;
    --   a MARKET CAP, which is also the ordering — see the note on the ORDER BY below;
    --   an EXCHANGE we hold, which is what keeps foreign ordinaries and unclassified lines out;
    --   the SAME ASSET TYPE, so an ETF lists ETFs and a common stock lists common stocks. Without
    --     it, every S&P 500 tracker would list its own constituents' competitors.
    -- Industry where we hold one, sector as the fallback, and nothing at all when we hold neither.
    (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
        select p.ticker, p.company, p.market_cap
          from screener_stocks p
          -- ⚠️ A SUBQUERY, NOT A JOIN PREDICATE, because s.ticker = any(...) could match both
          -- spellings and silently double every peer row. One self row, canonical preferred.
          join (select * from screener_stocks where ticker = any($3::text[])
                 order by (ticker = $1) desc limit 1) s on true
         -- Excludes every spelling of THIS security, so an alias cannot be listed as its own peer.
         where p.ticker <> all($3::text[])
           and p.company is not null
           and p.market_cap > 0
           and p.exchange is not null
           and lower(coalesce(p.asset_type, '')) = lower(coalesce(s.asset_type, ''))
           and (case when s.industry is not null then p.industry = s.industry
                     else s.sector is not null and p.sector = s.sector end)
         -- ⚠️ NEAREST IN SIZE, NOT LARGEST, AND THE REASON IS MEASURED. Largest-first returned the
         -- SAME eight names — LLY, JNJ, ABBV, MRK, ABT, PFE, VRTX, BMY — for every one of the
         -- Pharmaceutical Preparations tickers, so a micro cap and a mega cap carried an identical
         -- block of links. That is the duplicated-across-thousands-of-pages failure in miniature,
         -- and it also sends every page's links to the same eight destinations.
         --
         -- Log distance, because market caps span nine orders of magnitude: on a linear scale
         -- "nearest" from a $130M company is simply the smallest row in the industry, while on a log
         -- scale it is the company of comparable size. A symbol we hold no market cap for has no
         -- distance to measure, so the CASE yields null for every row, nulls last flattens them, and
         -- the fallback ordering takes over. Still an ORDER, not a judgement: nothing here says these
         -- companies are comparable in any sense other than the two facts printed beside them.
         order by case when s.market_cap > 0
                       then abs(ln(p.market_cap) - ln(s.market_cap)) end asc nulls last,
                  p.market_cap desc
         limit 8
      ) r) as peers
`;

// WHY THE 13F FIGURE COMES FROM A ROLLUP.
//
// The audit clocked count(*) + sum(value) over fund_holdings at 342ms and flagged it as the one query
// that gets worse under success. Re-measured for this change, that number was network: the same
// aggregate executes in 25ms on the server for AAPL, and 7ms scoped to the latest quarter through
// the existing idx_fund_holdings_qoq partial index. The 342ms was a laptop-to-Neon round trip.
//
// It is still not what runs here, because a finished rollup already exists. ticker_institutional
// _ownership carries quarter, filer count, shares, value and ownership percent for 14,162 symbols,
// keyed by primary key, and reads in under a millisecond. Using it means no schema change, no new
// index, no new institutional subsystem and no per-request aggregation over a 9.2M-row table — the
// smallest reliable option available. A symbol with no rollup row simply reports no institutional
// data; there is no expensive fallback scan.

/**
 * Raw rows for one already-uppercased symbol. Throws on database failure; the caller catches.
 *
 * ⚠️ READS UNDER EVERY SPELLING OF THE SECURITY, NOT JUST THE ONE ASKED FOR.
 *
 * The SEC-derived ingests write SEC's hyphen convention (BRK-B) while the market ingests write the
 * exchange's dot (BRK.B), so one security's research was split across two keys and neither page
 * had all of it: BRK-B held the 8-K filings and 1,291 sessions, BRK.B held the insider trades, the
 * congressional trades, the institutional rollup and 810 sessions. Both URLs were indexable, and
 * on a day when one series had a row the other did not they showed DIFFERENT closing prices for
 * the same security.
 *
 * $1 stays the canonical spelling and decides every tie; $3 is the whole group. For the ~21,300
 * symbols with no alias the group is one element and the plan is what it always was — which is
 * asserted, row for row, by verify-ticker-alias-consolidation.
 *
 * ⚠️ NOTHING IS MOVED, COPIED OR REWRITTEN. This is a read-time union, so every row keeps its own
 * table, its own `source` column and therefore its own licensing gate — the clauses above still
 * filter per row. A merge done by migration would have had to decide which provenance survived.
 */
async function fetchRaw(symbol, cutoff) {
  const rows = await conn().query(BUNDLE_SQL,
    [canonicalSymbol(symbol), INSIDER_WINDOW_DAYS, aliasGroup(symbol), cutoff ?? null]);
  const row = rows?.[0];
  if (!row) return null;
  return {
    identity: row.identity ?? null,
    master: row.master ?? null,
    meta: row.meta ?? null,
    insiderRecent: row.insider_recent ?? [],
    insiderSummary: row.insider_summary ?? null,
    insiderWindowDays: INSIDER_WINDOW_DAYS,
    congress: row.congress ?? [],
    institutions: row.institutions ?? null,
    news: row.news ?? [],
    filings: row.filings ?? [],
    candle: row.candle ?? null,
    history: row.history ?? null,
    priceQuality: row.price_quality ?? null,
    fundamentals: row.fundamentals ?? null,
    shortInterest: row.short_interest ?? null,
    peers: row.peers ?? [],
  };
}

/**
 * The ticker SEO bundle.
 *
 * Two halves, deliberately separated:
 *   .public       the whitelisted view model — finished facts, safe to serialize into HTML
 *   .eligibility  internal coverage state that feeds the indexability rule — NEVER serialized
 *
 * Nothing here renders anything. This step builds the boundary; the shell that consumes it is a later
 * change, and until then the only caller is the verification suite.
 *
 * Returns null when we hold nothing or a read failed. A server-rendered page must degrade to "no
 * extra content" rather than fail, so the failure path is silent to the caller and loud in the logs.
 */
export async function getTickerBundle(symbol, cutoff = eodCutoffIso('free')) {
  const sym = String(symbol || '').toUpperCase();
  if (!sym) return null;
  let raw;
  try {
    raw = await fetchRaw(sym, cutoff);
  } catch (err) {
    // Never let a database error upward: the message names tables and columns, and an SSR caller
    // would be holding it at render time.
    console.error('[ticker-seo] bundle failed', err?.message || err);
    return null;
  }
  if (!raw) return null;
  const view = buildPublicView(sym, raw);
  return { public: view, eligibility: buildEligibility(view) };
}
