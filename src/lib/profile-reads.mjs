// ─────────────────────────────────────────────────────────────────────────────
// THE READ BEHIND A PUBLIC MANAGER OR MEMBER PROFILE.
//
// /institutions/[slug] and /politicians/[slug] served 63 and 64 crawlable words to Googlebot — the
// nav, the footer and a loading skeleton — because every fact on both pages arrived in a mount
// effect. This module is the server-side half of the fix: it reads the rows, hands them to the pure
// builders in profile-seo.mjs, and returns one plain object that is identical for every visitor,
// which is the property that lets the route be cached at all.
//
// ⚠️ APP CODE MUST IMPORT THIS THROUGH profile-seo.server.mjs, which adds the cache and the
// server-only guard. It is kept import-light — the driver, the entitlement rule and two pure
// modules — for the same reason ticker-seo.mjs is: the verify suite runs it under plain Node and
// measures the real queries against the real database, with no Next runtime to stand up.
//
// ⚠️ EVERY READ IS GATED TO THE FREE END-OF-DAY BOUNDARY, AND THE CUTOFF IS A REQUIRED ARGUMENT.
// These two datasets are freshness-gated products: /api/congress-trades applies
// `inserted_at <= cutoff` to every non-Pro caller and /api/institutions applies the same rule to
// fund_filings through ffRel. Server-rendered HTML is read by everyone including every crawler, so
// it carries the logged-OUT view by definition — a caller that forgot the cutoff would publish the
// Pro dataset to an anonymous CDN. It is not defaulted, so forgetting it is a crash and not a leak.
//
// ⚠️ AND THE ROW CAP IS THE EXISTING LOGIN FUNNEL, NOT A NEW ONE. An anonymous caller of
// /api/institutions?slug= already receives at most ten rows of any array (publicCap), and an
// anonymous caller of /api/congress-trades already receives at most ten transaction rows with the
// remainder as a locked count — while both compute their AGGREGATES over the whole matching set.
// This module publishes exactly that: the same ten rows, the same locked count, the same whole-set
// totals. Nothing is unlocked and nothing new is withheld.
import { neon } from '@neondatabase/serverless';
import { buildFundView, buildMemberView } from './profile-seo.mjs';

let client = null;
const conn = () => (client ||= neon(process.env.DATABASE_URL));

// The logged-out row cap, from the module that owns it. Never retyped here: /api/congress-trades
// states the same number as its own FREE_PREVIEW_ROWS, and verify-profile-seo.mjs asserts that the
// two have not drifted apart.
import { PUBLIC_ROWS } from './public-rows.mjs';

export { PUBLIC_ROWS };

const one = (rows) => (Array.isArray(rows) ? rows[0] : null) || null;

// A slug reaches this module straight from the URL. Both tables are read through bound parameters,
// so this is not the injection guard — it is a cheap refusal to spend a round trip on a string that
// cannot be one of our slugs, which is most of what a crawler of a stale link sends.
const FUND_SLUG = /^[a-z0-9][a-z0-9.-]{0,78}$/;
// Bioguide ids: one letter then six digits. congress_trades.member_slug holds nothing else.
const MEMBER_SLUG = /^[A-Z][0-9]{6}$/;

export const isFundSlug = (s) => FUND_SLUG.test(String(s ?? ''));
export const isMemberSlug = (s) => MEMBER_SLUG.test(String(s ?? ''));

/**
 * Of a list of raw symbols, the ones our research universe actually holds a page for.
 *
 * ⚠️ PROVEN, NOT GUESSED, AND THE MEASUREMENT IS WHY. A 13F carries whatever the manager typed, and
 * the spellings do not agree with ours: institutions.stock_ticker holds BRK-B while screener_stocks
 * holds BRK.B, so Berkshire's own profile linked to a hyphen URL that is a second, duplicate copy
 * of the dotted page. The obvious repair — rewrite a trailing -X to .X — is wrong: the next 185
 * rows are UTF-R, GAB-R and CELG-R, rights lines that exist in NEITHER spelling, and the rule would
 * have manufactured a dead link for every one of them.
 *
 * So the question is asked of the universe instead of inferred from the string. Both spellings of
 * each candidate are offered and only what comes back may be linked. One query, no array binding —
 * a bound array renders as any(($1)) through this driver and throws, which is a trap this codebase
 * has already paid for once, so the list travels as one delimited string and is split in Postgres.
 */
async function servableSymbols(raw) {
  const cand = new Set();
  for (const r of raw) {
    const s = String(r ?? '').trim().toUpperCase();
    // A comma would split one candidate into two; nothing else about the value is trusted either.
    if (!s || !/^[A-Z0-9.\-/]{1,12}$/.test(s)) continue;
    cand.add(s);
    if (s.includes('-')) cand.add(s.replace(/-/g, '.'));
    if (s.includes('/')) cand.add(s.replace(/\//g, '.'));
  }
  if (!cand.size) return [];
  try {
    const rows = await conn()`
      select ticker from screener_stocks
       where ticker = any(string_to_array(${[...cand].join(',')}, ','))`;
    return rows.map((r) => r.ticker);
  } catch { return []; }
}

// ═══════════════════════════════════════════════════════════════════════════
// MANAGER
// ═══════════════════════════════════════════════════════════════════════════

async function readFund(slug, cutoff) {
  const sql = conn();
  const identity = one(await sql`
    select cik, slug, name, featured_label, manager, category, stock_ticker
      from institutions where slug = ${slug} limit 1`);
  if (!identity?.cik) return null;
  const cik = identity.cik;

  // Every filing we hold for this filer, newest first, under the free boundary. Ordered by quarter
  // and then by filing date, so an amendment supersedes the original it amends — the same rule the
  // curated directory applies.
  const filings = await sql`
    select quarter::text as quarter, filed_date::text as filed_date, accession,
           total_value, holdings_count
      from fund_filings
     where cik = ${cik} and inserted_at <= ${cutoff}::timestamptz
     order by quarter desc, filed_date desc nulls last
     limit 12`;
  if (!filings.length) return { identity, latest: null };

  const latest = filings[0];
  const prior = filings[1] || null;

  const span = one(await sql`
    select count(*)::int as quarters, min(quarter)::text as first_quarter
      from fund_filings where cik = ${cik} and inserted_at <= ${cutoff}::timestamptz`);

  // ⚠️ STOCK POSITIONS ONLY. A put and the underlying shares are different positions and 13F reports
  // both in the same table; mixing them into one "largest holdings" list presents a hedge as a
  // conviction. Options are summarised separately below, at notional value, as what they are.
  const holdings = await sql`
    select ticker, issuer, shares, value
      from fund_holdings
     where cik = ${cik} and quarter = ${latest.quarter}::date and coalesce(put_call, '') = ''
     order by value desc nulls last
     limit ${PUBLIC_ROWS}`;

  const options = one(await sql`
    select count(*) filter (where put_call = 'Call')::int as call_count,
           count(*) filter (where put_call = 'Put')::int  as put_count,
           coalesce(sum(value) filter (where put_call = 'Call'), 0) as call_value,
           coalesce(sum(value) filter (where put_call = 'Put'), 0)  as put_value
      from fund_holdings
     where cik = ${cik} and quarter = ${latest.quarter}::date and coalesce(put_call, '') <> ''`);

  // ⚠️ THE DENOMINATOR FOR CONCENTRATION, AND THE REASON IT IS NOT total_value. Scion's filing
  // reports $1.38B, of which $1.10B is puts and $214M calls — so measuring its four largest STOCK
  // positions against the filing total produced "its 4 largest reported positions account for 4.9%
  // of that reported value", which reads as a diversified book and is the opposite of what the
  // filing shows. Concentration is a statement about the stock positions, so it is measured against
  // the stock positions, and the sentence says so.
  const stocks = one(await sql`
    select count(*)::int as positions, coalesce(sum(value), 0) as value
      from fund_holdings
     where cik = ${cik} and quarter = ${latest.quarter}::date and coalesce(put_call, '') = ''`);

  // ⚠️ NO PRIOR FILING MEANS NO ACTIVITY, AND THIS GUARD IS THE WHOLE POINT. A full join against an
  // empty prior quarter reports EVERY current position as newly opened — which for Berkshire would
  // publish "29 positions that did not appear in the prior filing" about a manager whose prior
  // filing we simply do not hold. Absence is absence: the view gets null and the page says so.
  let activity = null;
  if (prior) {
    const counts = one(await sql`
      with c as (select cusip, coalesce(put_call, '') pc, sum(shares) shares
                   from fund_holdings where cik = ${cik} and quarter = ${latest.quarter}::date
                  group by 1, 2),
           p as (select cusip, coalesce(put_call, '') pc, sum(shares) shares
                   from fund_holdings where cik = ${cik} and quarter = ${prior.quarter}::date
                  group by 1, 2)
      select count(*) filter (where p.cusip is null)::int as opened,
             count(*) filter (where c.cusip is null)::int as closed,
             count(*) filter (where p.cusip is not null and c.cusip is not null
                                and c.shares > p.shares * 1.001)::int as increased,
             count(*) filter (where p.cusip is not null and c.cusip is not null
                                and c.shares < p.shares * 0.999)::int as reduced,
             count(*) filter (where p.cusip is not null and c.cusip is not null
                                and c.shares between p.shares * 0.999 and p.shares * 1.001)::int as held
        from c full join p on p.cusip = c.cusip and p.pc = c.pc`);
    const topOpened = await sql`
      with c as (select cusip, coalesce(put_call, '') pc, max(ticker) ticker, max(issuer) issuer, sum(value) value
                   from fund_holdings where cik = ${cik} and quarter = ${latest.quarter}::date
                  group by 1, 2),
           p as (select distinct cusip, coalesce(put_call, '') pc
                   from fund_holdings where cik = ${cik} and quarter = ${prior.quarter}::date)
      select c.ticker, c.issuer, c.value from c
        left join p on p.cusip = c.cusip and p.pc = c.pc
       where p.cusip is null order by c.value desc nulls last limit 5`;
    const topClosed = await sql`
      with p as (select cusip, coalesce(put_call, '') pc, max(ticker) ticker, max(issuer) issuer, sum(value) value
                   from fund_holdings where cik = ${cik} and quarter = ${prior.quarter}::date
                  group by 1, 2),
           c as (select distinct cusip, coalesce(put_call, '') pc
                   from fund_holdings where cik = ${cik} and quarter = ${latest.quarter}::date)
      select p.ticker, p.issuer, p.value as prior_value from p
        left join c on c.cusip = p.cusip and c.pc = p.pc
       where c.cusip is null order by p.value desc nulls last limit 5`;
    activity = { ...(counts || {}), topOpened, topClosed };
  }

  const linkable = await servableSymbols([
    ...holdings.map((h) => h.ticker),
    ...(activity?.topOpened || []).map((r) => r.ticker),
    ...(activity?.topClosed || []).map((r) => r.ticker),
    identity.stock_ticker,
  ]);

  return {
    identity,
    latest,
    prior,
    history: filings.slice(0, 8),
    quartersOnFile: span?.quarters ?? filings.length,
    firstQuarter: span?.first_quarter ?? null,
    topHoldings: holdings,
    stockPositions: stocks?.positions ?? null,
    stockValue: stocks?.value ?? null,
    // The funnel's own arithmetic: what the filer reported, minus what an anonymous caller is shown.
    holdingsLockedCount: Math.max(0, (Number(latest.holdings_count) || 0) - holdings.length),
    activity,
    options,
    linkable,
  };
}

/** The public view of one 13F manager, or null. Uncached — see profile-seo.server.mjs. */
export async function fundProfile(slug, cutoff) {
  if (!isFundSlug(slug)) return null;
  if (!cutoff) throw new Error('fundProfile: the free end-of-day cutoff is required');
  const raw = await readFund(String(slug), cutoff);
  return raw ? buildFundView(raw) : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// MEMBER
// ═══════════════════════════════════════════════════════════════════════════

async function readMember(slug, cutoff) {
  const sql = conn();
  // ⚠️ GATED ON inserted_at, WHICH IS THE RULE /api/congress-trades STATES IN ITS OWN COMMENT:
  // congressional filings arrive weeks after the trade, so gating on transaction_date would hide
  // legitimate historical research while still leaking a disclosure ingested this morning.
  const identity = one(await sql`
    select member_slug, max(representative) as name, max(party) as party, max(state) as state,
           max(district) as district, max(chamber) as chamber, count(*)::int as trades
      from congress_trades
     where member_slug = ${slug} and inserted_at <= ${cutoff}::timestamptz
     group by member_slug`);
  if (!identity?.name) return null;

  const stats = one(await sql`
    select count(distinct ticker)::int as tickers,
           count(*) filter (where action = 'BUY')::int as buys,
           count(*) filter (where action = 'SELL')::int as sells,
           min(transaction_date)::text as first_tx,
           max(transaction_date)::text as last_tx,
           max(disclosure_date)::text as last_disclosure,
           percentile_cont(0.5) within group (order by filing_lag_days)::int as median_lag,
           max(filing_lag_days)::int as max_lag,
           -- ⚠️ TWO DIFFERENT NUMBERS, BECAUSE ONE FILING CARRIES MANY TRANSACTIONS. A periodic
           -- transaction report lists every trade in its period under ONE disclosure date, so
           -- counting rows past the deadline and calling them 'disclosures' overstates the number
           -- of late FILINGS by a factor of hundreds. Measured: A000383 has 701 transactions past
           -- the deadline and they sit on a handful of reports covering one week of March. Both
           -- are published, each named for what it counts.
           count(*) filter (where filing_lag_days > 45)::int as late_transactions,
           count(distinct disclosure_date) filter (where filing_lag_days > 45)::int as late_filings,
           -- ⚠️ A DISCLOSURE DATED BEFORE ITS TRANSACTION IS A BROKEN SOURCE ROW, not a lag of
           -- zero. Measured: 7 rows site-wide, where filing_lag_days was clamped to 0 while the
           -- two dates differ by as much as 320 days. The count travels with the view so the page
           -- can say so rather than publishing an impossible gap.
           count(*) filter (where disclosure_date < transaction_date)::int as date_conflicts,
           coalesce(sum(amount_min), 0) as volume_min,
           coalesce(sum(amount_max), 0) as volume_max
      from congress_trades
     where member_slug = ${slug} and inserted_at <= ${cutoff}::timestamptz`);

  // ⚠️ TEN ROWS, WHICH IS FREE_PREVIEW_ROWS IN /api/congress-trades. The same funnel, not a new one.
  const recent = await sql`
    select ticker, asset_description, amount_range, action, type, owner,
           transaction_date::text as transaction_date, disclosure_date::text as disclosure_date,
           filing_lag_days, link
      from congress_trades
     where member_slug = ${slug} and inserted_at <= ${cutoff}::timestamptz
     order by transaction_date desc nulls last, id desc
     limit ${PUBLIC_ROWS}`;

  const topTickers = await sql`
    select ticker, count(*)::int as n,
           count(*) filter (where action = 'BUY')::int as buys,
           count(*) filter (where action = 'SELL')::int as sells,
           max(transaction_date)::text as last_tx
      from congress_trades
     where member_slug = ${slug} and ticker is not null and trim(ticker) <> ''
       and inserted_at <= ${cutoff}::timestamptz
     group by ticker
     order by n desc, ticker asc
     limit 8`;

  return {
    identity,
    stats,
    recent,
    recentLockedCount: Math.max(0, (Number(identity.trades) || 0) - recent.length),
    topTickers,
    linkable: await servableSymbols([
      ...topTickers.map((t) => t.ticker),
      ...recent.map((r) => r.ticker),
    ]),
  };
}

/** The public view of one member of Congress, or null. Uncached — see profile-seo.server.mjs. */
export async function memberProfile(slug, cutoff) {
  if (!isMemberSlug(slug)) return null;
  if (!cutoff) throw new Error('memberProfile: the free end-of-day cutoff is required');
  const raw = await readMember(String(slug), cutoff);
  return raw ? buildMemberView(raw) : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// WHAT MAY BE ADVERTISED IN THE SITEMAP
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ NOT TEN THOUSAND MANAGERS. The registry holds 10,014 and 9,887 have a filing, but a sitemap is
// a set of claims about which URLs are worth a crawl, and this site has already measured what
// happens when 5,085 of those claims are thin: a large body of near-empty pages is a site-wide
// quality signal, not a neutral one. The curated list is the editorial statement we can defend —
// managers chosen by hand, each resolving to a 13F we hold in full — and it is the same list
// /institutions publishes as a server-rendered directory, so the file and the page cannot disagree
// about which managers we stand behind.
//
// Expansion is a coverage-and-demand question rather than a code question: the next tranche should
// be chosen from profiles that actually earn impressions, which needs Search Console.

/** Members with enough disclosed, dated history to be worth a crawl. */
export async function memberSitemapRows(cutoff, minTrades) {
  if (!cutoff) throw new Error('memberSitemapRows: the free end-of-day cutoff is required');
  const sql = conn();
  const rows = await sql`
    select member_slug, max(disclosure_date)::text as last_disclosure
      from congress_trades
     where member_slug is not null and representative is not null
       and member_slug ~ '^[A-Z][0-9]{6}$'
       and inserted_at <= ${cutoff}::timestamptz
     group by member_slug
    having count(*) >= ${minTrades}
       and count(*) filter (where transaction_date is not null) > 0`;
  return rows.map((r) => ({ slug: r.member_slug, lastModified: r.last_disclosure }));
}
