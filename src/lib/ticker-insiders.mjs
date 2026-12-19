// PER-TICKER INSIDER RESEARCH — the data behind /ticker/[symbol]/insiders.
//
// App code must import this through ticker-insiders.server.mjs, whose 'server-only' guard fails the
// BUILD if a client component ever pulls it in. This unguarded file exists so the verification
// scripts can exercise real symbols against the live database under plain Node, which is the same
// split, for the same reason, as ticker-seo.mjs / ticker-seo.server.mjs.
//
// ── ⚠️ WHY A SEPARATE PAGE IS JUSTIFIED AT ALL, MEASURED ────────────────────
//
// The canonical ticker page renders FIVE insider filings. That is a hard LIMIT 5 in BUNDLE_SQL, plus
// a 180-day count window. Measured against the live corpus: CRWV has 5,048 Form 4 filings, UTHR
// 3,623, DELL 3,548 across 27 insiders, HSY 1,024 across 29. Five rows out of a thousand is not a
// preview of that research, it is a rounding error, and the rest of it reached a reader only through
// a CLIENT-FETCHED tab (/api/insiders?ticker=) that no crawler executes.
//
// So this is not a second page saying what the first one says. It is the first crawlable statement of
// data the site already holds, aimed at the query family the brief names — "[ticker] insider
// trading", "[company] insider buys", "[ticker] Form 4 transactions", "[company] CEO stock
// purchases" — and the per-insider rollup below does not exist anywhere on the canonical page in any
// form.
//
// ⚠️ AND IT IS GATED ON HAVING SOMETHING TO SAY. Thresholds are in this file and the sitemap, the
// route and the verify suite all read them from here. 3,589 of 19,679 named symbols qualify; the
// other 16,090 have no such URL and never get one, because a page per symbol regardless of record is
// precisely the thin-page explosion this must not become.
//
// ── ⚠️ WHAT MAY BE PUBLISHED, WHICH IS NOT EVERYTHING WE HOLD ───────────────
//
// Free is the end-of-day research product; Pro buys FRESHNESS, not depth. This page is public HTML
// read by everyone, so it passes the FREE cutoff on inserted_at and can never show a filing our own
// anonymous visitor cannot see. That is the rule insider-queries.mjs records for a server-rendered
// public page and rooms-server.mjs already applies via freeCutoff(); honouring it here is what keeps
// this from being both a paywall hole and cloaking.
//
// ⚠️ THE COLUMN IS inserted_at, NOT filing_date, for the reason /api/insiders documents: filing_date
// is the SEC's date and says nothing about when we processed anything. Gating on it would hide
// historical research and leak backfilled rows at the same time.
//
// NO PAID VENDOR CALLS, no fetch of any kind — same hard constraint as ticker-seo.mjs. This sits on
// the critical path of a crawled HTML response.
import { neon } from '@neondatabase/serverless';
import { aliasGroup, isAliasSymbol } from './ticker-alias.mjs';
import { valueIsIrreconcilable } from './insider-price-sanity.mjs';

let client = null;
const conn = () => (client ||= neon(process.env.DATABASE_URL));

/**
 * ⚠️ THE JUSTIFICATION THRESHOLD, AND IT IS A PAGE-EXISTENCE RULE RATHER THAN A QUALITY SCORE.
 *
 * The canonical page shows five filings and no per-person breakdown at all. These two numbers are
 * what make a separate URL carry something the canonical one does not:
 *
 *   MIN_FILINGS  15   three times what the canonical page prints, so the history is a history
 *   MIN_INSIDERS  3   a per-insider table of one person is a list, not a table
 *
 * Measured over named symbols: 15/3 qualifies 3,589 and 25/5 qualifies 2,797. The looser pair is
 * chosen because the distinct content is the ROLLUP, which becomes meaningful at three people, and
 * because 15 filings is already triple the canonical page's depth.
 */
export const INSIDER_SUBPAGE_MIN_FILINGS = 15;
export const INSIDER_SUBPAGE_MIN_INSIDERS = 3;

/** How many individual filings the page prints. The total is always stated, cap or no cap. */
export const INSIDER_SUBPAGE_ROW_CAP = 100;

/**
 * THREE ANSWERS, NOT TWO — the same discipline the soft-404 fix put on symbolExistence(), and for
 * the same reason.
 *
 *   'enough'      the read ran and this symbol clears the threshold
 *   'thin'        the read ran and it does not
 *   'unresolved'  the read could not run
 *
 * ⚠️ A FAILED READ MUST NOT BE 'thin'. The route turns 'thin' into a PERMANENT redirect, which is a
 * claim that this URL should not exist. Collapsing a database incident into that claim would retire
 * ~3,589 indexed URLs because a query timed out, which is exactly what happened on 2026-12-10 when
 * ticker_institutional_ownership held zero rows for six hours. 'unresolved' is routed to a
 * TEMPORARY redirect instead, so an outage costs nothing permanent.
 */
export const INSIDER_PAGE_ENOUGH = 'enough';
export const INSIDER_PAGE_THIN = 'thin';
export const INSIDER_PAGE_UNRESOLVED = 'unresolved';

/**
 * ⚠️ WHICH ROWS THIS PAGE MAY COUNT, AS ONE DEFINITION USED BY ALL THREE QUERIES.
 *
 * The page model, the sitemap list and the canonical page's link gate each ask a different question
 * of the same set, and if their predicates drift the symptoms are silent and ugly: a sitemap
 * advertising a URL the route redirects away, or a canonical page linking to a sub-page that
 * redirects straight back to it. Taking the parameter index as an argument is what lets one string
 * serve three different statements, because this driver numbers parameters positionally.
 *
 * ⚠️ BOTH AMENDMENT HALVES, OR A CORRECTED FILING PUBLISHES ITS OLD NUMBERS. Excluding amendments
 * alone leaves the superseded original in, which is the version the 4/A came to replace; every
 * other insider consumer on the site pairs these two predicates for the same reason.
 *
 * ⚠️ AND THE CUTOFF IS PART OF IT, not bolted on by each caller. This is public HTML, so the free
 * end-of-day boundary is not an option a caller may forget — a caller that forgets it publishes the
 * Pro dataset, which is the exact failure congress-overview.mjs documents beside its own cutoff
 * parameter.
 */
/**
 * @param {number} cutoffParam  positional index of the cutoff parameter in the caller's statement
 * @param {string} [alias]      table alias to qualify the COLUMNS with, e.g. 'i' — never a guess:
 *                              the three column names are listed here, so a caller cannot
 *                              accidentally qualify coalesce() and get
 *                              'schema "i" does not exist' from the planner.
 */
export function visibleRowPredicate(cutoffParam, alias = '') {
  const q = alias ? alias + '.' : '';
  const p = '$' + cutoffParam + '::timestamptz';
  return [
    q + 'is_amendment is not true',
    "coalesce(" + q + "superseded_by, '') = ''",
    '(' + p + ' is null or ' + q + 'inserted_at <= ' + p + ')',
  ].join(' and ');
}

// ONE ROUND TRIP, FOUR INDEPENDENT READS — the argument BUNDLE_SQL makes. Under a crawl the choice
// is four HTTP requests and four connections per render, or one.
//
// $1 is the alias group (every spelling of this security), $2 the free cutoff instant, $3 the row
// cap. Reading the GROUP and not the symbol is not a refinement: BRK-B holds the 8-K filings and
// 1,291 sessions while BRK.B holds the insider trades, so a per-symbol read publishes an empty page
// for one of the two URLs a reader can land on.
//
// Dates are cast to text in SQL so no driver timezone can shift a filing date across a day boundary.
export const INSIDER_PAGE_SQL = `
  with visible as (
    select *
      from insider_trades
     where ticker = any($1::text[])
       -- The amendment rule and the free end-of-day boundary, from the one shared definition.
       and ${visibleRowPredicate(2)}
  ),
  -- ⚠️ WHAT THE CUTOFF IS HOLDING BACK, SO THE PAGE CAN SAY SO INSTEAD OF LOOKING STALE.
  --
  -- The cutoff filtered newer filings out silently, and on 2026-12-19 that produced a page our own
  -- research contradicted: six Berkshire purchases of DAL were filed on the 18th and ingested at
  -- 01:55Z on the 19th — after Friday's close — so a signed-out reader's table stopped at 13
  -- November while the homepage and a published article discussed the December buying. The gate was
  -- working exactly as designed; the page just had no way to mention it.
  --
  -- Worse over a weekend: the next Free visibility is the NEXT session close, so Friday-evening
  -- filings stay hidden until Monday 21:00Z — about 68 hours of looking like we have no data.
  --
  -- ⚠️ IT COUNTS, IT DOES NOT LEAK. Only a count and the newest filing DATE cross this boundary —
  -- never an executive, a size or a dollar figure. "Six filings are held until Monday" is the
  -- disclosure; the filings themselves stay Pro until the session closes, exactly as before. Same
  -- table, same alias group, same index, so this is one more aggregate on a read already happening.
  --
  -- ⚠️ A TRANSACTION ROW IS NOT A FILING, AND THIS COUNTED ROWS. The first version of this said
  -- "6 newer filings are not shown here" for DAL. All six rows carry ONE accession,
  -- 0001193125-26-503585 — a single Form 4 reporting six transactions across 2026-12-16..18. That
  -- is the identical error totals.documents was added in v3 to fix, where every title said
  -- "N Form 4 Filings" over a row count and overstated HSY by 5.8x. Made twice now, so both numbers
  -- are carried and the surface states which is which.
  withheld as (
    select count(distinct accession)::int as filings,
           count(*)::int                  as transactions,
           max(filing_date)::text         as newest
      from insider_trades
     where ticker = any($1::text[])
       and $2::timestamptz is not null
       and inserted_at > $2::timestamptz
  )
  select
    (select to_jsonb(w) from withheld w) as withheld,
    (select to_jsonb(r) from (
        select count(*)::int                                                  as filings,
               -- ⚠️ A TRANSACTION ROW IS NOT A FILING, AND THE TITLES SAID IT WAS. One Form 4
               -- carries as many transaction lines as the insider reported that day, so the count
               -- above is rows and not documents. Measured: HSY's 1,024 rows are 178 Form 4
               -- documents, DELL's 3,548 are 295, NVDA's 752 are 119, AAPL's 120 are 50. A title
               -- reading "3,548 Form 4 Filings" overstated the filing count twelvefold — in the one
               -- line Google prints — so the document count is read here and the words downstream
               -- now use whichever number they mean.
               count(distinct filing_url)::int                                as documents,
               count(distinct executive)::int                                 as insiders,
               count(*) filter (where action = 'BUY')::int                    as buys,
               count(*) filter (where action = 'SELL')::int                   as sells,
               count(*) filter (where action not in ('BUY','SELL')
                                   or action is null)::int                     as other,
               min(filing_date)::text                                          as first_filing,
               max(filing_date)::text                                          as last_filing,
               count(*) filter (where filing_date >= current_date - 90)::int    as filings_90d,
               count(*) filter (where filing_date >= current_date - 365)::int   as filings_365d,
               count(*) filter (where action = 'BUY'
                                  and filing_date >= current_date - 365)::int   as buys_365d,
               count(*) filter (where action = 'SELL'
                                  and filing_date >= current_date - 365)::int   as sells_365d
          from visible
      ) r) as totals,

    -- PER-INSIDER ROLLUP — the block that exists nowhere on the canonical page.
    --
    -- ⚠️ SHARE COUNTS ONLY, NO DOLLAR TOTALS, AND THAT IS DELIBERATE. A Form 4's stated price is
    -- wrong five distinct ways on this corpus (insider-price-sanity.mjs) and the per-row rule that
    -- withholds a contradicted value needs a reference close PER ROW. Summing values here would
    -- either reintroduce the figures that audit withdrew or require a second, differently-shaped
    -- version of that rule. Share counts are what the filing itself asserts and are never a product
    -- of a contradicted price, so they publish as stated.
    (select coalesce(jsonb_agg(r order by r.filings desc, r.executive), '[]'::jsonb) from (
        select executive,
               -- The newest title this person filed under: titles change, and the current one is
               -- what a reader is asking about.
               (array_agg(title order by filing_date desc nulls last))[1]       as title,
               count(*)::int                                                    as filings,
               count(*) filter (where action = 'BUY')::int                      as buys,
               count(*) filter (where action = 'SELL')::int                     as sells,
               coalesce(sum(shares) filter (where action = 'BUY'), 0)::float8    as shares_bought,
               coalesce(sum(shares) filter (where action = 'SELL'), 0)::float8   as shares_sold,
               max(filing_date)::text                                            as last_filing,
               bool_or(is_officer)                                               as is_officer,
               bool_or(is_director)                                              as is_director,
               bool_or(is_ten_pct_owner)                                         as is_ten_pct
          from visible
         where executive is not null and executive <> ''
         group by executive
      ) r) as by_insider,

    -- THE FILING LIST. ref_close travels with each row so the price-sanity rule can be applied in
    -- JS exactly as the canonical page applies it.
    (select coalesce(jsonb_agg(r order by r.filing_date desc, r.transaction_date desc), '[]'::jsonb) from (
        select t.transaction_date::text as transaction_date,
               t.filing_date::text      as filing_date,
               t.executive, t.title, t.action, t.shares, t.price_per_share,
               t.total_value, t.rule_10b5_1, t.filing_url, t.security_title,
               ref.close as ref_close
          from (select * from visible order by filing_date desc, transaction_date desc limit $3::int) t
          -- ⚠️ LEFT JOIN, so a security we hold no licensed close for still publishes its filings.
          -- An inner join would silently drop every row for any ticker outside the licensed candle
          -- set. A null close means the comparison cannot be made, which is unknown, not a failure.
          left join lateral (
            select c.close from ticker_daily_candles c
             where c.ticker = any($1::text[]) and c.close > 0 and c.date <= t.transaction_date
             order by c.date desc limit 1
          ) ref on true
      ) r) as filings,

    -- ── ⚠️ OTHER COMPANIES' INSIDER HISTORIES — THE LINK THAT MAKES THIS A NETWORK ──────────
    --
    -- ⚠️ MEASURED: NOT ONE OF THESE 3,585 PAGES WAS REACHABLE FROM ANOTHER ONE. Every sub-page
    -- linked to its own canonical ticker page and to the three insider hubs, so the set was a star
    -- with one hub per leaf rather than a connected body of research. And the single parent is a
    -- page the real Googlebot fetched ONCE in the 24 hours to 2026-12-11T16:26Z — measured from the
    -- CDN request log, with our own spoofed verification traffic separated out by edge region. A
    -- leaf whose only inbound link sits on a page that is crawled once a day is, in practice, an
    -- orphan.
    --
    -- ⚠️ AND IT IS A CLASSIFICATION, NOT A PEER GROUP OR A COMPARISON. Exactly the basis, and the
    -- wording, the canonical page's peers block already uses: the SIC-derived industry we already
    -- publish, nearest in size by LOG market cap, same asset type. Nothing is scored, nothing is
    -- called comparable and no insider activity is characterised. The heading says what the
    -- ordering is.
    --
    -- Four things keep this from being link padding:
    --   · every destination is a page that EXISTS — the same 15-filing / 3-insider gate this very
    --     query applies to the subject symbol, so no link can land on a 308 back to a ticker page;
    --   · nearest in size, not largest, for the reason ticker-seo.mjs measured at length: ordering
    --     by size returned the SAME eight mega caps for every ticker in an industry, which is one
    --     identical block of links repeated across thousands of pages;
    --   · at most six, labelled with the actual filing and insider counts, so the link says what is
    --     behind it;
    --   · alias spellings are dropped in JS below, because BRK-B is not in the sitemap and its
    --     sub-page redirects.
    --
    -- Cost, measured on the live database: 40 candidates then a lateral count each, 47-200ms cold
    -- and ~50ms warm. It rides the page's existing six-hour cache, so that is once per symbol per
    -- window, not once per reader.
    (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
        select c.ticker, c.company, g.filings, g.insiders
          from (
            select p.ticker, p.company, p.market_cap,
                   abs(ln(p.market_cap) - ln(s.market_cap)) as dist
              from screener_stocks p
              -- A subquery rather than a join predicate: ticker = any(group) can match BOTH
              -- spellings of an aliased security and silently double every row.
              join (select * from screener_stocks where ticker = any($1::text[])
                     order by (ticker = $4) desc limit 1) s on true
             where p.ticker <> all($1::text[])
               and p.company is not null and p.market_cap > 0 and p.exchange is not null
               and lower(coalesce(p.asset_type, '')) = lower(coalesce(s.asset_type, ''))
               and (case when s.industry is not null then p.industry = s.industry
                         else s.sector is not null and p.sector = s.sector end)
             order by abs(ln(p.market_cap) - ln(s.market_cap))
             limit 40
          ) c
          join lateral (
            select count(*)::int as filings, count(distinct i.executive)::int as insiders
              from insider_trades i
             where i.ticker = c.ticker
               -- THE SAME SHARED PREDICATE as the page itself, so a link cannot be offered to a
               -- page the free cutoff has emptied.
               and ${visibleRowPredicate(2, 'i')}
          ) g on true
         where g.filings >= ${INSIDER_SUBPAGE_MIN_FILINGS}
           and g.insiders >= ${INSIDER_SUBPAGE_MIN_INSIDERS}
         -- Nearest in size among those that qualify, carrying the distance out of the inner
         -- query rather than re-deriving it: the inner limit picks the 40 nearest CANDIDATES, and
         -- this picks the 6 nearest that actually have a page.
         order by c.dist
         limit 6
      ) r) as peers,

    -- Identity, so the page can print a company name in its heading without a second round trip.
    (select to_jsonb(r) from (
        select coalesce(nullif(s.name, ''), nullif(sc.company, '')) as name, sc.exchange
          from (select 1) z
          left join security_identity s on s.ticker = any($1::text[]) and coalesce(s.name,'') <> ''
          left join screener_stocks  sc on sc.ticker = any($1::text[])
         limit 1
      ) r) as identity
`;

const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const int = (v) => (v === null || v === undefined ? null : Math.trunc(Number(v)) || 0);
const str = (v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };

/** SEC links only. A filing_url is published only when it points at sec.gov. */
function secUrl(v) {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s, 'https://www.sec.gov');
    return u.hostname.endsWith('sec.gov') ? u.toString() : null;
  } catch { return null; }
}

/**
 * One filing as the Form 4 states it, with the dollar figure withheld where this security's own
 * close contradicts it. Identical rule, identical reasons, as the canonical page's insiderTrade() —
 * valueIsIrreconcilable takes the ACTION because an option exercise is struck at terms set years
 * earlier and is not transacted at a market price.
 */
function filingRow(row) {
  const irreconcilable = valueIsIrreconcilable(row.action, row.price_per_share, row.ref_close);
  return {
    transactionDate: str(row.transaction_date),
    filedDate: str(row.filing_date),
    person: str(row.executive),
    role: str(row.title),
    action: str(row.action),
    securityTitle: str(row.security_title),
    shares: num(row.shares),
    pricePerShare: irreconcilable ? null : num(row.price_per_share),
    value: irreconcilable ? null : num(row.total_value),
    valueWithheld: irreconcilable,
    planned10b5_1: row.rule_10b5_1 === true ? true : row.rule_10b5_1 === false ? false : null,
    filingUrl: secUrl(row.filing_url),
  };
}

function insiderRow(row) {
  return {
    person: str(row.executive),
    role: str(row.title),
    filings: int(row.filings) ?? 0,
    buys: int(row.buys) ?? 0,
    sells: int(row.sells) ?? 0,
    sharesBought: num(row.shares_bought) ?? 0,
    sharesSold: num(row.shares_sold) ?? 0,
    lastFiling: str(row.last_filing),
    isOfficer: row.is_officer === true,
    isDirector: row.is_director === true,
    isTenPctOwner: row.is_ten_pct === true,
  };
}

/**
 * The public insider-research model for one symbol, plus whether it earns a URL.
 *
 * @param {string}  symbol         canonical, uppercase
 * @param {?string} cutoff         ISO instant — the FREE cutoff for this public page
 * @returns {Promise<{status: string, public: ?object}>}
 */
export async function getTickerInsiderPage(symbol, cutoff) {
  const sym = String(symbol || '').toUpperCase();
  if (!sym) return { status: INSIDER_PAGE_THIN, public: null };

  let row;
  try {
    const group = aliasGroup(sym);
    const res = await conn().query(INSIDER_PAGE_SQL,
      [group, cutoff ?? null, INSIDER_SUBPAGE_ROW_CAP, sym]);
    row = (res?.rows ?? res ?? [])[0];
  } catch (err) {
    // ⚠️ NEVER LET A DATABASE ERROR UPWARD: the message names tables and columns and an SSR caller
    // would be holding it at render time. And it must read 'unresolved', never 'thin' — see above.
    console.error('[ticker-insiders] read failed', err?.message || err);
    return { status: INSIDER_PAGE_UNRESOLVED, public: null };
  }
  if (!row) return { status: INSIDER_PAGE_UNRESOLVED, public: null };

  const totals = row.totals || {};
  const filings = int(totals.filings) ?? 0;
  const insiders = int(totals.insiders) ?? 0;

  if (filings < INSIDER_SUBPAGE_MIN_FILINGS || insiders < INSIDER_SUBPAGE_MIN_INSIDERS) {
    return { status: INSIDER_PAGE_THIN, public: null };
  }

  const rows = (row.filings || []).map(filingRow);
  const byInsider = (row.by_insider || []).map(insiderRow);
  const ident = row.identity || {};

  // ⚠️ ALIAS SPELLINGS DROPPED HERE, NOT IN SQL. BRK-B is a real row in screener_stocks and clears
  // the gate, but it is deliberately absent from the sitemap and its sub-page permanently redirects
  // to the dotted form — so linking it would send a crawler to a 308 and a reader to a bounce. The
  // canonical-spelling rule lives in ticker-alias.mjs; this reads it rather than restating it.
  const peers = (row.peers || [])
    .map((p) => ({
      symbol: str(p.ticker),
      name: str(p.company),
      filings: int(p.filings) ?? 0,
      insiders: int(p.insiders) ?? 0,
    }))
    .filter((p) => p.symbol && p.symbol !== sym && !isAliasSymbol(p.symbol) && p.filings > 0);

  return {
    status: INSIDER_PAGE_ENOUGH,
    public: {
      symbol: sym,
      name: str(ident.name),
      exchange: str(ident.exchange),
      // ⚠️ DISCLOSED, NOT SUPPRESSED. Null when nothing is held (and always for Pro, which has no
      // cutoff), so the surface renders the line only when there is something true to say.
      withheld: (int(row.withheld?.filings) ?? 0) > 0
        ? {
          // Form 4 DOCUMENTS, the number a reader means by "filings".
          filings: int(row.withheld.filings),
          // The transaction rows inside them. Always >= filings, and the two are not interchangeable.
          transactions: int(row.withheld.transactions) ?? 0,
          newestFiling: str(row.withheld.newest),
        }
        : null,
      totals: {
        filings,
        // How many distinct Form 4 documents those transaction rows came from. Always <= filings.
        documents: int(totals.documents) ?? 0,
        insiders,
        buys: int(totals.buys) ?? 0,
        sells: int(totals.sells) ?? 0,
        other: int(totals.other) ?? 0,
        firstFiling: str(totals.first_filing),
        lastFiling: str(totals.last_filing),
        filings90d: int(totals.filings_90d) ?? 0,
        filings365d: int(totals.filings_365d) ?? 0,
        buys365d: int(totals.buys_365d) ?? 0,
        sells365d: int(totals.sells_365d) ?? 0,
      },
      byInsider,
      filings: rows,
      // Other companies carrying the same classification that ALSO have an insider history deep
      // enough to have a page. A classification and a record count — not a comparison.
      peers,
      // Stated so the page never implies it is showing everything when it is not.
      rowCap: INSIDER_SUBPAGE_ROW_CAP,
      showing: rows.length,
      // How many printed rows had a dollar figure withheld, carried so the page can say why rather
      // than leaving an empty cell. The convention the canonical page's netValueExcludedFilings set.
      valueWithheldRows: rows.filter((r) => r.valueWithheld).length,
    },
  };
}


/**
 * DOES THIS SYMBOL HAVE AN INSIDER SUB-PAGE? — the cheapest possible form of that question.
 *
 * The canonical ticker page needs this and nothing else: one boolean, to decide whether to render
 * a crawlable link. It must not pay for the full page model to find out, because 16,090 of 19,679
 * named symbols do NOT qualify and would run a four-part aggregate on every first render to learn
 * that they do not. This is one index-scan count instead.
 *
 * ⚠️ IT IS THE SAME TWO CONSTANTS AND THE SAME SHARED PREDICATE, which is the whole point. A
 * gate that answered differently from the route would put a link on the canonical page to a URL
 * that redirects straight back to it — a crawl loop we would have built on purpose.
 *
 * ⚠️ AND IT IS TRI-STATE, for the reason every other gate in this file is. A failed read must
 * not be reported as "no page": that would silently strip ~3,565 internal links during an
 * incident, which is how a database blip becomes an orphaned set of indexed URLs.
 */
export async function tickerInsiderGate(symbol, cutoff) {
  const sym = String(symbol || '').toUpperCase();
  if (!sym) return INSIDER_PAGE_THIN;
  try {
    const res = await conn().query(`
      select count(*)::int as filings, count(distinct executive)::int as insiders
        from insider_trades
       where ticker = any($1::text[]) and ${visibleRowPredicate(2)}
    `, [aliasGroup(sym), cutoff ?? null]);
    const r = (res?.rows ?? res ?? [])[0] || {};
    return (Number(r.filings) >= INSIDER_SUBPAGE_MIN_FILINGS
      && Number(r.insiders) >= INSIDER_SUBPAGE_MIN_INSIDERS)
      ? INSIDER_PAGE_ENOUGH : INSIDER_PAGE_THIN;
  } catch (err) {
    console.error('[ticker-insiders] gate failed', err?.message || err);
    return INSIDER_PAGE_UNRESOLVED;
  }
}

/**
 * EVERY SYMBOL THAT EARNS AN INSIDER SUB-PAGE — the sitemap's set, by construction.
 *
 * ⚠️ IT IS THE SAME TWO THRESHOLDS getTickerInsiderPage() APPLIES, asked once in bulk instead of
 * once per symbol. The sitemap and the route must not be able to disagree about which of these URLs
 * exist: advertising one the route permanently redirects away is a wasted crawl that teaches Google
 * to trust the file less. Deriving both from the constants above is what makes that a property
 * rather than a promise, and verify-ticker-insiders.mjs proves they agree on a live sample.
 *
 * The name join is the same gate indexableSymbols() applies, for the same reason: a page with no
 * company name is not a research page however many filings sit behind it.
 */
export async function insiderSubpageSymbols({ cutoff = null, limit = 50000 } = {}) {
  const SHAPE = /^[A-Z][A-Z0-9.-]{0,9}$/;
  try {
    const res = await conn().query(`
      select i.ticker, count(*)::int as filings, count(distinct i.executive)::int as insiders,
             max(i.filing_date)::text as last_filing
        from insider_trades i
        join security_identity s on s.ticker = i.ticker and coalesce(s.name, '') <> ''
       -- The same shared definition the page query uses, aliased onto i.
       where ${visibleRowPredicate(1, 'i')}
       group by i.ticker
      having count(*) >= $2::int and count(distinct i.executive) >= $3::int
       order by i.ticker
    `, [cutoff ?? null, INSIDER_SUBPAGE_MIN_FILINGS, INSIDER_SUBPAGE_MIN_INSIDERS]);
    // ⚠️ A REAL lastmod OR NONE — the rule the sitemap already follows for its ticker rows. The
    // newest Form 4 date IS the date this page's substantive content last changed, which is what
    // the field is supposed to mean. The canonical page's lastmod would overstate it, because that
    // one also moves on an 8-K, a congressional disclosure or a news item this page never renders.
    const today = new Date().toISOString().slice(0, 10);
    const DATE = new RegExp('^\\d{4}-\\d{2}-\\d{2}$');
    return (res?.rows ?? res ?? [])
      .map((r) => ({ ticker: String(r.ticker ?? ''), lastFiling: String(r.last_filing ?? '') }))
      .filter((r) => SHAPE.test(r.ticker))
      // A stored date in the future would advertise a modification that has not happened.
      .map((r) => (DATE.test(r.lastFiling) && r.lastFiling <= today ? r : { ticker: r.ticker, lastFiling: null }))
      .slice(0, limit);
  } catch (err) {
    // ⚠️ EMPTY, NOT A WIDER GUESS. Unlike indexableSymbols(), there is no safe superset here: every
    // candidate URL either clears a measured threshold or is a page the route redirects away. A
    // sitemap briefly missing these rows costs a re-crawl; one advertising thousands of redirects
    // costs trust in the file.
    console.error('[ticker-insiders] insiderSubpageSymbols failed', err?.message || err);
    return [];
  }
}

/**
 * THE INSIDER DIRECTORY — the per-company research pages, ordered two ways, for the hub to link.
 *
 * ⚠️ WHY THIS EXISTS, AND IT IS A MEASURED GAP RATHER THAN A TIDINESS ONE.
 *
 * Measured 2026-12-11 on production: `/insiders` — the research surface the real Googlebot fetches
 * MOST often, twice a day against roughly one ticker page a day — carried ZERO links to any of the
 * 3,565 `/ticker/<sym>/insiders` pages. Their only parent was their own canonical ticker page, one
 * of 11,991 sharing that one-a-day budget. See scripts/measure-search-discovery.mjs.
 *
 * ⚠️ AND BE HONEST ABOUT WHAT A LINK BLOCK CAN DO. The sitemap already DISCOVERED all 3,565 URLs,
 * and Google fetched /sitemap-insiders.xml the day it was submitted. Discovery is not the
 * constraint; the crawl BUDGET is. Internal links from a crawled page do not enlarge that budget —
 * they change which URLs it is spent on. That is why this returns a short, ordered shortlist and
 * not all 3,565: at this crawl rate, concentrating priority on the deepest records is the point,
 * and a 3,565-link page would spread it evenly and read as a link dump to a reader and a crawler
 * alike.
 *
 * Two orderings, each one a thing a reader would actually want:
 *   recent  — newest Form 4 on file. Rotates as filings arrive, so the set walks the corpus over
 *             time rather than pinning the same 60 URLs forever.
 *   deepest — most distinct Form 4 DOCUMENTS. Not transaction rows: see totals.documents and the
 *             5.8x/12x overstatement that naming the wrong unit produced on 3,565 titles.
 *
 * Every row has already cleared the same 15-filings/3-insiders gate the route enforces, through the
 * same shared predicate, so no link here can be answered with a 308.
 */
export async function insiderDirectory({ cutoff = null, recent = 60, deepest = 60 } = {}) {
  const SHAPE = /^[A-Z][A-Z0-9.-]{0,9}$/;
  try {
    const res = await conn().query(`
      select i.ticker, s.name,
             count(*)::int as transactions,
             count(distinct i.filing_url)::int as documents,
             count(distinct i.executive)::int as insiders,
             max(i.filing_date)::text as last_filing
        from insider_trades i
        join security_identity s on s.ticker = i.ticker and coalesce(s.name, '') <> ''
       where ${visibleRowPredicate(1, 'i')}
       group by i.ticker, s.name
      having count(*) >= $2::int and count(distinct i.executive) >= $3::int
    `, [cutoff ?? null, INSIDER_SUBPAGE_MIN_FILINGS, INSIDER_SUBPAGE_MIN_INSIDERS]);

    const today = new Date().toISOString().slice(0, 10);
    const isYmd = (v) => typeof v === 'string' && v.length === 10 && v[4] === '-' && v[7] === '-' && !Number.isNaN(Date.parse(v));
    const rows = (res?.rows ?? res ?? [])
      .map((r) => ({
        symbol: String(r.ticker ?? ''),
        name: String(r.name ?? ''),
        transactions: Number(r.transactions) || 0,
        documents: Number(r.documents) || 0,
        insiders: Number(r.insiders) || 0,
        lastFiling: isYmd(String(r.last_filing ?? '')) && String(r.last_filing) <= today
          ? String(r.last_filing) : null,
      }))
      // An alias spelling is a 308 to its canonical twin; linking one would advertise a redirect.
      .filter((r) => SHAPE.test(r.symbol) && !isAliasSymbol(r.symbol) && r.name && r.documents > 0);

    const byRecent = [...rows]
      // A row with no usable date cannot be ordered by recency; it is still eligible for `deepest`.
      .filter((r) => r.lastFiling)
      .sort((a, b) => (a.lastFiling < b.lastFiling ? 1 : a.lastFiling > b.lastFiling ? -1
        : b.documents - a.documents || a.symbol.localeCompare(b.symbol)))
      .slice(0, Math.max(0, recent));

    // Disjoint from `recent`, so the block shows 120 DIFFERENT companies rather than repeating a
    // URL twice on one page.
    const taken = new Set(byRecent.map((r) => r.symbol));
    const byDepth = rows
      .filter((r) => !taken.has(r.symbol))
      .sort((a, b) => b.documents - a.documents || b.insiders - a.insiders
        || a.symbol.localeCompare(b.symbol))
      .slice(0, Math.max(0, deepest));

    return { total: rows.length, recent: byRecent, deepest: byDepth };
  } catch (err) {
    // ⚠️ EMPTY, NEVER PARTIAL, AND THE HUB MUST RENDER WITHOUT IT. Same rule as
    // insiderSubpageSymbols: a link to a page that may redirect is worse than no link, and a hub
    // that 500s because a directory query timed out would cost the one surface Google does crawl.
    console.error('[ticker-insiders] insiderDirectory failed', err?.message || err);
    return { total: 0, recent: [], deepest: [] };
  }
}
