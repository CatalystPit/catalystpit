// EVIDENCE TIMELINE — the same engine, at a different granularity.
//
// What Changed asks "what should I know about this company right now", and answers with a DIGEST:
// eleven Form 4s filed over three weeks collapse into "11 insiders bought $2.6M". That is the right
// shape for a list a trader reads top-down.
//
// A chart asks a different question — "when did evidence enter the market, against this price" —
// and a digest cannot answer it, because the eleven filings happened on different days and a single
// marker would have to pick one. So this module emits evidence at each distinct PUBLIC MOMENT.
//
// ⚠️ THIS IS A GRANULARITY, NOT A SECOND OPINION. Every classification rule is imported from
// resolve.js: what counts as an open-market purchase, which 8-K item codes are material and how
// material, which PIT column is the public clock. If those rules were restated here, the timeline
// and What Changed would drift apart the first time either was edited, and the same filing would
// mean two different things on the same page.
//
// ── CONTEXT IS COMPUTED AS OF THE EVENT, NOT AS OF NOW ──────────────────────
//
// "First officer open-market purchase in 842 days" is a claim about the moment it happened. For a
// marker eight months back, the honest version measures the gap from the purchases BEFORE IT, with
// `now` set to that filing's own date. Computing it from today would describe the chart's past
// using the present's knowledge, which is the same class of error as placing a congressional trade
// on its transaction date.

import { sql } from 'drizzle-orm';
import { insiderBuyFacts, insiderSellFacts, sharedEventDay, eventClock, chartInsiderGroup, chartSaleGroups } from './insider-facts.mjs';
import { db } from '../db';
import { gatedTradesSql } from '../insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../licensing/providers.mjs';
import { congressDisclosureSide } from './congress-facts.mjs';
import { FAMILY, DIRECTION, collectEvidence } from './model.mjs';
import { firstInContext, burstContext, implausibleBreadth, breadthChangeContext } from './history.mjs';
import { rankEvidence } from './rank.mjs';
import { attachReactions } from './reaction-data';
import { comparableInstitutionDay } from './institution-clock.mjs';
import {
  coverageBoundaries, quarterDisclosureDates, BREADTH_QUARTERS, BREADTH_LOOKBACK_DAYS,
  HISTORY_WINDOW_DAYS, ITEM_TO_TYPE, OPEN_MARKET_BUY,
  quarterLabel, isoDay, usdLabel,
} from './resolve';

const DAY = 86_400_000;
const rows = (res) => res?.rows ?? res ?? [];
const ms = (d) => (d == null ? null : new Date(d).getTime());

/** The widest span the timeline will resolve, matching the engine's own bounded history. */
export const MAX_RANGE_DAYS = HISTORY_WINDOW_DAYS;

// ── insiders, one item per filing date ───────────────────────────────────────

async function insiderTimeline(ticker, { from, to, coverage, chart = false }) {
  // Use the existing market-wide price and economic-identity gates with the
  // original bounded filing-date/ticker predicate. Bind the ticker through
  // Drizzle, never concatenate a symbol into raw SQL.
  const gated = gatedTradesSql({
    since: "'-infinity'::date", sources: SRC,
    where: `and t.ticker = __CP_TICKER_BIND__ and t.filing_date >= (current_date - make_interval(days => ${MAX_RANGE_DAYS})) ${chart
      ? "and t.transaction_code in ('P','S') and coalesce(t.is_derivative,false)=false and t.shares > 0"
      : 'and t.total_value > 0'}`,
    columns: `, t.transaction_code, t.title, t.filing_date, t.accession, t.filing_url, t.owner_cik,
       t.price_per_share, t.shares,
       t.rule_10b5_1 as planned,
       coalesce(t.is_derivative, false) as derivative,
       coalesce(t.is_officer, false) as officer,
       coalesce(t.is_director, false) as director`,
  });
  const pieces = gated.split('__CP_TICKER_BIND__');
  if (pieces.length !== 2) throw new Error('insider timeline ticker binding missing');
  const res = await db.execute(sql`
    select action, transaction_code, total_value, executive, title, filing_date, accession, filing_url,
           transaction_date, price_per_share, shares, planned, derivative, officer, director, owner_cik,
           irreconcilable, econ_dup, econ_uncertain
      from (${sql.raw(pieces[0])}${ticker}${sql.raw(pieces[1])}) g
     order by filing_date asc, accession asc, transaction_date asc
     ${sql.raw(chart ? '' : 'limit 4000')}`);
  const all = rows(res).filter(x => x.econ_dup !== true);
  if (!all.length) return [];

  const isBuy = (x) => x.transaction_code === OPEN_MARKET_BUY && !x.derivative;
  const buys = all.filter(isBuy);
  const cov = coverage[FAMILY.INSIDER] ?? null;

  // Group by the public moment. filing_date has day resolution, so a day IS the moment.
  const byDay = new Map();
  for (const x of all) {
    const d = isoDay(x.filing_date);
    if (!d) continue;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(x);
  }

  const out = [];
  for (const [day, items] of byDay) {
    const t = ms(day);
    if (t == null || t < from || t > to) continue;

    const dayBuys = chartInsiderGroup(items.filter(isBuy));
    // The chart is a disclosure history, not the digest's discretionary signal filter.
    // Keep plan statuses separate, including unknown; do not call routine grants sales.
    const saleGroups = chart ? Object.entries(chartSaleGroups(items))
      : [['discretionary', chartInsiderGroup(items.filter((x) => x.action === 'SELL' && !x.planned))]];

    if (dayBuys.length) {
      const officer = dayBuys.find((x) => x.officer);
      const buyers = [...new Set(dayBuys.map((x) => x.executive).filter(Boolean))];
      const value = dayBuys.reduce((s, x) => s + Number(x.total_value || 0), 0);

      // AS OF THIS FILING: everything comparable strictly before it.
      const priorBuys = buys.filter((x) => (ms(x.filing_date) ?? 0) < t);
      let context = officer
        ? firstInContext({
          priorTimes: priorBuys.filter((x) => x.officer).map((x) => ms(x.filing_date)),
          coverageStart: cov, now: t, noun: 'officer open-market purchase',
        })
        : null;
      if (!context) {
        context = firstInContext({
          priorTimes: priorBuys.map((x) => ms(x.filing_date)),
          coverageStart: cov, now: t, noun: 'insider open-market purchase',
        });
      }
      if (!context) {
        // A burst is measured backwards from this filing, not from today.
        context = burstContext({
          times: buys.filter((x) => (ms(x.filing_date) ?? 0) <= t).map((x) => ms(x.filing_date)),
          windowDays: 30, now: t, noun: 'open-market purchases',
        });
      }

      const cluster = buyers.length >= 3;
      out.push({
        ticker, family: FAMILY.INSIDER,
        type: cluster ? 'insider_cluster_buy' : officer ? 'insider_officer_buy' : 'insider_buy',
        subtype: officer?.title || dayBuys[0].title || null,
        direction: DIRECTION.POSITIVE,
        materiality: cluster ? 0.85 : officer ? 0.80 : 0.65,
        quality: (officer || dayBuys[0].director) ? 0.95 : 0.85,
        publicTime: day,
        // The transaction date when every purchase filed that day shares one; null when not.
        eventTime: eventClock(sharedEventDay(dayBuys), day),
        source: 'sec_form4', sourceId: dayBuys[0].accession,
        url: dayBuys[0].filing_url || null,
        summary: cluster
          ? `${buyers.length} insiders bought ${usdLabel(value) || 'shares'} on the open market`
          : officer
            ? `${officer.title || 'Officer'} open-market purchase${usdLabel(value) ? ` of ${usdLabel(value)}` : ''}`
            : `Insider open-market purchase${usdLabel(value) ? ` of ${usdLabel(value)}` : ''}`,
        // ⚠️ THE SHARED BUILDER, NOT A SECOND COPY. This block used to omit leadRoleValue and
        // topBuyerValue — the exact fields highSignificance() reads — so a CEO's $10.0M purchase
        // could never be promoted on the chart this resolver feeds, while the same filing was
        // promoted everywhere resolve.js fed. One builder, one answer.
        facts: insiderBuyFacts(dayBuys),
        context,
      });
    }

    for (const [salePlan, daySells] of saleGroups) {
      if (!daySells.length || (!chart && daySells.length < 2)) continue;
      const sellers = [...new Set(daySells.map((x) => x.executive).filter(Boolean))];
      const facts = insiderSellFacts(daySells);
      const planText = salePlan === 'planned' ? ' under a 10b5-1 plan'
        : salePlan === 'unknown' ? ' (trading-plan status unknown)' : ' outside a 10b5-1 plan';
      const who = sellers.length ? `${sellers.length} insider${sellers.length > 1 ? 's' : ''}` : 'Insider activity';
      out.push({
        ticker, family: FAMILY.INSIDER, type: `insider_${salePlan}_sell`,
        direction: DIRECTION.NEGATIVE, materiality: salePlan === 'discretionary' ? 0.55 : 0.50, quality: 0.90,
        publicTime: day,
        eventTime: eventClock(sharedEventDay(daySells), day),
        source: 'sec_form4', sourceId: daySells[0].accession,
        url: daySells[0].filing_url || null,
        summary: sellers.length ? `${who} sold ${facts.totalValueLabel || 'shares'}${planText}`
          : `Insider sale of ${facts.totalValueLabel || 'shares'}${planText}`,
        facts: { ...facts, salePlan },
        context: null,
      });
    }
  }
  return out;
}

// ── catalysts, one item per 8-K ──────────────────────────────────────────────

async function catalystTimeline(ticker, { from, to, coverage }) {
  const res = await db.execute(sql`
    select items, coalesce(material, false) as material, filed_at, accession, report_date,
           filing_url, primary_doc_url
      from eightk_filings
     where ticker = ${ticker}
       and filed_at >= (now() - make_interval(days => ${MAX_RANGE_DAYS}))
     order by filed_at asc
     limit 2000`);
  const all = rows(res);
  if (!all.length) return [];

  const codesOf = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,\s]+/)).map((s) => String(s).trim()).filter(Boolean);
  const specOf = (f) => codesOf(f.items).map((c) => ITEM_TO_TYPE[c]).filter(Boolean)
    .sort((a, b) => b.materiality - a.materiality)[0] || null;

  const out = [];
  for (const f of all) {
    const t = ms(f.filed_at);
    if (t == null || t < from || t > to) continue;
    const spec = specOf(f);
    if (!spec) continue;                       // unmapped item codes produce nothing, by design

    const priorSame = all.filter((x) => (ms(x.filed_at) ?? 0) < t && specOf(x)?.type === spec.type);
    out.push({
      ticker, family: FAMILY.CATALYST, type: spec.type, subtype: codesOf(f.items).join(','),
      direction: spec.direction, materiality: spec.materiality, quality: 0.95,
      // filed_at is a real timestamptz, so an intraday chart can place this to the minute.
      publicTime: f.filed_at,
      eventTime: f.report_date || null,
      source: 'sec_8k', sourceId: f.accession,
      url: f.primary_doc_url || f.filing_url || null,
      summary: spec.label,
      facts: { items: codesOf(f.items), material: f.material },
      context: firstInContext({
        priorTimes: priorSame.map((x) => ms(x.filed_at)),
        coverageStart: coverage[FAMILY.CATALYST] ?? null, now: t,
        noun: `${spec.label.toLowerCase()} filing`,
      }),
    });
  }
  return out;
}

// ── congress, one item per disclosure date ───────────────────────────────────

async function congressTimeline(ticker, { from, to, coverage }) {
  const res = await db.execute(sql`
    select action, amount_range, member_slug, representative, party, chamber, state,
           disclosure_date, transaction_date, link
      from congress_trades
     where ticker = ${ticker}
       and disclosure_date >= (current_date - make_interval(days => ${MAX_RANGE_DAYS}))
     order by disclosure_date asc
     limit 2000`);
  const all = rows(res);
  if (!all.length) return [];

  const byDay = new Map();
  for (const x of all) {
    const d = isoDay(x.disclosure_date);
    if (!d) continue;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(x);
  }

  const out = [];
  for (const [day, items] of byDay) {
    const t = ms(day);
    if (t == null || t < from || t > to) continue;

    const members = [...new Set(items.map((x) => x.member_slug || x.representative).filter(Boolean))];
    const newest = items[0];
    const disclosedSide = congressDisclosureSide(items);
    const labelRepresentative = members.length === 1 && items.every(x => x.representative && x.representative === newest.representative) ? newest.representative : null;
    const prior = all.filter((x) => (ms(x.disclosure_date) ?? 0) < t);
    const transactionDay = sharedEventDay(items);
    const transactionClock = eventClock(transactionDay, day);
    const disclosedTransactionDate = transactionClock ? transactionDay : null;

    out.push({
      ticker, family: FAMILY.CONGRESS,
      type: members.length > 1 ? 'congress_multi' : 'congress_disclosure',
      subtype: newest.chamber || null,
      direction: disclosedSide === 'buy' ? DIRECTION.POSITIVE : disclosedSide === 'sell' ? DIRECTION.NEGATIVE
        : disclosedSide === 'mixed' ? DIRECTION.MIXED : DIRECTION.UNKNOWN,
      materiality: members.length > 1 ? 0.65 : 0.55,
      quality: 0.60,
      // ⚠️ THE DISCLOSURE DATE IS THE PUBLIC CLOCK. transaction_date is carried as eventTime for the
      // detail panel and is never the marker's position.
      publicTime: day,
      eventTime: transactionClock,
      source: 'congress',
      sourceId: `${newest.member_slug || newest.representative}|${day}|${ticker}`,
      url: newest.link || null,
      summary: `${members.length > 1 ? members.length + ' members of Congress' : labelRepresentative || 'A member of Congress'} disclosed ${disclosedSide === 'buy' ? (items.length === 1 ? 'a buy' : 'buys') : disclosedSide === 'sell' ? (items.length === 1 ? 'a sale' : 'sales') : disclosedSide === 'mixed' ? 'buys and sales' : 'trades'}`,
      facts: {
        members: members.length, transactions: items.length, disclosedSide, labelRepresentative,
        representative: newest.representative || null, chamber: newest.chamber || null,
        party: newest.party || null, state: newest.state || null,
        amountRange: newest.amount_range || null,
        transactionDate: disclosedTransactionDate,
        disclosureDate: day,
        disclosureLagDays: disclosedTransactionDate
          ? Math.round((t - ms(disclosedTransactionDate)) / DAY) : null,
      },
      context: firstInContext({
        priorTimes: prior.map((x) => ms(x.disclosure_date)),
        coverageStart: coverage[FAMILY.CONGRESS] ?? null, now: t,
        noun: 'congressional disclosure for this ticker',
      }),
    });
  }
  return out;
}

// ── institutions, one item per quarter's disclosure ──────────────────────────

async function institutionTimeline(ticker, { from, to, now }) {
  // The final quarterly snapshot is retrospective. Its reference is the later
  // observed filing date across both compared quarters, not the median or trade date.
  const [res, disclosure] = await Promise.all([
    db.execute(sql`
      -- fund_holdings_breadth — the precomputed summary, see scripts/migrate-fund-breadth.mjs.
      -- Identical result, validated across all 123,692 (ticker,quarter) pairs with zero mismatches.
      -- An empty put_call is BAKED INTO the summary, which is why that filter is gone here.
      -- ⚠️ breadth::bigint IS LOAD-BEARING. count(distinct cik) is bigint and the driver returns it as a
      -- STRING (6198 quoted); the summary column is integer and returns a NUMBER. Without the cast the
      -- row shape changes and a strict comparison downstream silently changes behaviour. Measured.
      select quarter, breadth::bigint as breadth
        from fund_holdings_breadth
       where ticker = ${ticker}
         and quarter >= (current_date - make_interval(days => ${BREADTH_LOOKBACK_DAYS}))
       order by quarter asc
       limit ${BREADTH_QUARTERS}`),
    quarterDisclosureDates({ now }),
  ]);
  const series = rows(res).map((x) => ({
    quarter: x.quarter,
    breadth: Number(x.breadth || 0),
    filed: disclosure.get(isoDay(x.quarter))?.disclosedAt ?? null,
    filers: disclosure.get(isoDay(x.quarter))?.filers ?? null,
  }));
  if (series.length < 2) return [];

  const out = [];
  for (let i = 1; i < series.length; i++) {
    const cur = series[i], prev = series[i - 1];
    const comparisonDay = comparableInstitutionDay(prev, cur);
    const t = ms(comparisonDay);
    if (t == null || t < from || t > to) continue;
    // Resolution artifacts are suppressed here exactly as in the digest — the guard is shared.
    if (implausibleBreadth(prev.breadth, cur.breadth)) continue;

    const priorChanges = [];
    for (let j = 1; j < i; j++) {
      const ref = comparableInstitutionDay(series[j-1], series[j]);
      if (ref && ref <= comparisonDay) priorChanges.push(series[j].breadth - series[j - 1].breadth);
    }
    const change = breadthChangeContext({ from: prev.breadth, to: cur.breadth, priorChanges });
    if (!change) continue;

    out.push({
      ticker, family: FAMILY.INSTITUTION, type: 'institution_breadth_change',
      subtype: quarterLabel(cur.quarter),
      direction: change.delta > 0 ? DIRECTION.POSITIVE : DIRECTION.NEGATIVE,
      materiality: change.unusual ? 0.60 : 0.45,
      quality: 0.80,
      // BOTH CLOCKS. The marker sits on the disclosure; the quarter end lives in the detail.
      publicTime: comparisonDay,
      eventTime: cur.quarter,
      referencePeriod: quarterLabel(cur.quarter),
      source: 'sec_13f', sourceId: `13f|${ticker}|${isoDay(cur.quarter)}`,
      url: null,
      summary: change.text,
      facts: {
        quarter: quarterLabel(cur.quarter), quarterEnd: isoDay(cur.quarter),
        breadthFrom: prev.breadth, breadthTo: cur.breadth, delta: change.delta,
        unusual: change.unusual, basis: change.reason,
        disclosedAt: comparisonDay, dateBasis: 'latest_observed_quarter_filing',
      },
      context: change.note ? { text: change.note, unusual: true } : null,
    });
  }
  return out;
}

// ── public interface ─────────────────────────────────────────────────────────

/**
 * Evidence for a ticker across a time range, at public-moment granularity.
 *
 * Every item passes the same integrity gates and the same dedupe as the digest, because it goes
 * through collectEvidence — so quarantined, future-dated, NONE-ticker and PIT-violating rows can no
 * more reach the chart than they can reach the list.
 */
export async function tickerEvidenceRange(ticker, { from, to, now = Date.now(), chart = false } = {}) {
  const symbol = String(ticker || '').toUpperCase();
  const toMs = to == null ? now : new Date(to).getTime();
  const fromMs = from == null ? toMs - 365 * DAY : new Date(from).getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
    return { ticker: symbol, evidence: [], failedFamilies: [], quarantined: [], range: null };
  }
  // Bounded on the server, not trusted from the client: an unbounded range is an unbounded query.
  const floor = now - MAX_RANGE_DAYS * DAY;
  const lo = Math.max(fromMs, floor);
  const coverage = await coverageBoundaries({ now });

  const families = [
    ['insider', insiderTimeline],
    ['catalyst', catalystTimeline],
    ['congress', congressTimeline],
    ['institution', institutionTimeline],
  ];
  const settled = await Promise.allSettled(
    families.map(([, fn]) => fn(symbol, { from: lo, to: toMs, coverage, now, chart })),
  );

  const raw = [];
  const failed = [];
  settled.forEach((s, i) => {
    if (s.status === 'fulfilled') raw.push(...(s.value || []));
    else failed.push({ family: families[i][0], error: String(s.reason?.message || s.reason) });
  });

  const { evidence, quarantined } = collectEvidence(raw, { now });
  // Reaction is attached AFTER integrity and dedupe, so nothing quarantined can carry a price
  // history, and a deduped pair cannot produce two reaction paths for one filing.
  const ranked = await attachReactions(symbol, rankEvidence(evidence, { now }), { now });
  return {
    ticker: symbol,
    evidence: ranked,
    failedFamilies: failed,
    quarantined: quarantined.map((q) => ({ reason: q.reason, detail: q.detail })),
    range: { from: new Date(lo).toISOString(), to: new Date(toMs).toISOString() },
    calculatedAt: new Date(now).toISOString(),
  };
}

