// ── THE RESEARCH LAYER OF A TICKER PAGE: PROSE, LINKS AND LIMITS ────────────
//
// Pure functions over the public view model from ticker-seo-view.mjs. No database, no network, no
// environment. Same reason as that file: the thing worth testing here is what the page
// SAYS, and a test that can only run inside Next tests nothing.
//
// ⚠️ ONE IMPORT, AND IT KEEPS THAT PROMISE RATHER THAN BREAKING IT. This header used to end "no
// imports". corporate-actions.mjs is a static list of facts read out of SEC filings plus one function
// that takes a db handle as an argument — it opens no connection, reads no environment and fetches
// nothing, so importing it costs none of the three properties the rule exists to protect. The rule was
// never about the count of import statements; it was about this file staying runnable in a bare Node
// process, which it still is.
import { corporateActionFor } from './corporate-actions.mjs';
//
// ── ⚠️ WHAT THIS IS FOR, AND WHAT IT IS FORBIDDEN TO BE ─────────────────────
//
// Measured on production at 65b6f7c6 as Googlebot, across a fixed cohort: a median of 294 crawlable
// words, THIRTEEN internal links of which every single one was the site nav and footer, ZERO links
// to another company, and ZERO h2 elements on 11,811 indexable URLs — 97% of our crawlable surface.
// The datasets were there; what was missing was any sentence stating what they say, any heading
// structure, and any path from one company to another.
//
// ⚠️ AND THE BRIEF'S PROHIBITION IS THE DESIGN CONSTRAINT: no filler, no generic paragraph, no
// keyword stuffing, no identical text repeated across thousands of tickers. So:
//
//   1. EVERY SENTENCE IS MADE OF FACTS WE HOLD, AND A SENTENCE WITH A MISSING FACT IS NOT WRITTEN.
//      There is no template with blanks in it. Each sentence below is produced by its own function
//      which returns null the moment a value it needs is absent — so a page with insider filings and
//      nothing else gets exactly one sentence, and that is the honest length of the answer.
//   2. NO INTERPRETATION, NO JUDGEMENT, NO FORECAST. The verbs are closed, reported, filed,
//      disclosed, held. Not "suggests", not "signals", not "strong", not "undervalued", not
//      "outperformed". A fact and an opinion about the fact are different things and only one of
//      them is ours to publish.
//   3. A DATE IS THE DATE ITS OWN SOURCE PUBLISHES. A Form 4 transaction date is not its filing
//      date; a congressional transaction date is not its disclosure date; a 13F quarter end is not
//      the day it was filed. Where both exist both are printed, labelled.
//   4. NOTHING IS DERIVED WHOSE INPUTS THE PAGE DOES NOT ALSO SHOW. Every percentage in the prose
//      appears in a table below it with both of its endpoints and both of their dates.
//   5. THE TEXT VARIES BECAUSE THE DATA VARIES. Two pages share a sentence only where the same
//      fact is true of both, and the numbers and names in it are that company's own.

// ── formatting ──────────────────────────────────────────────────────────────
// Deliberately in this file rather than imported from the component: a sentence is only assertable
// in a test if the test can produce the same string, and that means the formatting has to be pure
// and here. The component formats the TABLES; this formats the PROSE.

/**
 * ⚠️ Number('') IS 0, AND 0 IS FINITE. An empty string arriving from a driver formatted as "$0.00" —
 * a fact manufactured out of an absence, which is the single thing every formatter here exists to
 * refuse. Null, undefined, an empty or whitespace string and a non-number are all nothing.
 */
const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
  || !Number.isFinite(Number(v));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DD' → 'December 2, 2026'. UTC-pinned by construction — it never builds a Date. */
export function dayLong(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  if (!m) return null;
  const mo = Number(m[2]);
  if (!(mo >= 1 && mo <= 12)) return null;
  return `${MONTHS[mo - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** A dollar figure at the scale a reader can hold: $466.8B, $12.7M, $1,234. Never a bare 1e9. */
export function money(n) {
  if (blank(n)) return null;
  const v = Number(n);
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1e12) return `${sign}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${sign}$${Math.round(a).toLocaleString('en-US')}`;
  return `${sign}$${a.toFixed(2)}`;
}

/** A share price: two decimals above a dollar, four below, because a sub-penny close is a real one. */
export function price(n) {
  if (blank(n)) return null;
  const v = Number(n);
  return `$${Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(4)}`;
}

/** A signed percentage, two decimals. 0 is "unchanged" to the caller, not "+0.00%". */
export function pct(n) {
  if (blank(n)) return null;
  const v = Number(n);
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

/** A plain integer with thousands separators. */
export function count(n) {
  if (blank(n)) return null;
  return Math.round(Number(n)).toLocaleString('en-US');
}

const plural = (n, one, many) => `${count(n)} ${Number(n) === 1 ? one : many}`;

/** "a, b and c" — the list form the sentences use. */
const oxford = (parts) => (parts.length <= 1 ? (parts[0] || '')
  : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

// ── one sentence per dataset ────────────────────────────────────────────────
//
// Each returns a finished sentence or null. None of them knows about the others, which is what makes
// the paragraph's length the honest length of what we hold rather than a layout decision.

/** Who this is: the name, the symbol, the venue, the classification, the size. */
function identitySentence(v) {
  const id = v?.identity;
  const sym = v?.symbol;
  if (!id || !sym) return null;
  const name = id.companyName;
  if (!name) return null;
  // Two clauses with different grammar, so they are assembled rather than list-joined: an oxford
  // join produced "trades as AAPL on NASDAQ and classified in Electronic Computers", and dropping
  // the comma produced "trades as CLYD classified in Pharmaceutical Preparations".
  const venue = id.exchange ? ` on ${id.exchange}` : '';
  const cls = id.industry ? `, classified in ${id.industry}`
    : id.sector ? `, in the ${id.sector} sector` : '';
  const lead = `${name} trades as ${sym}${venue}${cls}.`;
  const size = [];
  if (id.marketCap != null) size.push(`a market capitalisation of ${money(id.marketCap)}`);
  if (id.sharesOutstanding != null) size.push(`${count(id.sharesOutstanding)} shares outstanding`);
  // ⚠️ "reports" rather than "has": the share count is a filed figure as of a cover page, and the
  // capitalisation is that figure times our last licensed close. Neither is a live measurement.
  return size.length ? `${lead} It reports ${oxford(size)}.` : lead;
}

/**
 * A verified corporate action, in the issuer's own terms.
 *
 * ⚠️ THIS EXISTS BECAUSE THE CLASSIFICATION SLOT READS AS A DESCRIPTION AND IS NOT ONE.
 *
 * identitySentence prints ", classified in Water Transportation" for AOMC, which is a true statement
 * about SEC's SIC file and a false impression of a company whose business is now seabed minerals. The
 * honest repair is not to delete the code — it is a real, current regulatory fact, and inventing a
 * replacement industry from no licensed source would be worse — but to say in the same paragraph what
 * the code is and what the business is, sourced to the filing.
 *
 * ⚠️ AND IT READS THE LIST DIRECTLY RATHER THAN TAKING A VIEW-MODEL FIELD. The corporate-action record
 * is a static import, so threading it through buildPublicView would add a field to the serialized
 * public view that carries no information the page cannot already look up. Fewer moving parts, and the
 * provenance stays in one file.
 */
function corporateActionSentences(v) {
  const a = corporateActionFor(v?.symbol);
  if (!a) return [];
  const out = [];
  if (a.action === 'retired' && a.successorTicker) {
    out.push(`${v.symbol} was replaced by ${a.successorTicker} on ${dayLong(a.effectiveDate)} and no longer trades. `
      + `The price history and filings below are the historical record under the former symbol.`);
  }
  if (a.business) out.push(a.business);
  if (a.classificationNote) out.push(a.classificationNote);
  // Only where the page actually prints financials. A predecessor caveat on a page with no figures to
  // qualify is noise, and this paragraph's whole rule is that a sentence with nothing to say is not written.
  if (a.financialsNote && v?.fundamentals) out.push(a.financialsNote);
  return out;
}

/** The last completed session, and the one before it. Never a quote. */
function closeSentence(v) {
  const p = v?.performance;
  const m = v?.market;
  const asOf = p?.asOf || m?.asOf;
  const last = m?.lastClose;
  if (!asOf || last == null) return null;
  const day = dayLong(asOf);
  const d1 = (p?.changes || []).find((c) => c.key === 'd1');
  const vol = m.volume != null ? ` on ${count(m.volume)} shares` : '';
  if (!d1) return `The last completed session closed at ${price(last)} on ${day}${vol}.`;
  // ⚠️ A MAGNITUDE, NOT A SIGNED PERCENTAGE. pct() adds a leading + for a positive number, and the
  // direction word is already in the sentence: this produced "down +0.07%".
  const mag = `${Math.abs(d1.pct).toFixed(2)}%`;
  const move = d1.pct === 0 ? 'unchanged from'
    : `${d1.pct > 0 ? 'up' : 'down'} ${mag} from`;
  return `The last completed session closed at ${price(last)} on ${day}${vol}, `
    + `${move} ${price(d1.fromClose)} on ${dayLong(d1.fromDate)}.`;
}

/** The longer dated comparisons and the window range. */
function performanceSentence(v) {
  const p = v?.performance;
  if (!p) return null;
  if (p.unavailableNote) return p.unavailableNote;
  const longer = (p.changes || []).filter((c) => c.key !== 'd1');
  const parts = longer.map((c) => `${pct(c.pct)} over ${c.label} (${c.sessions} sessions, from ${dayLong(c.fromDate)})`);
  const range = p.range && p.range.high != null && p.range.low != null
    ? `Across the last ${p.range.sessions} completed sessions the price has traded between `
      + `${price(p.range.low)} and ${price(p.range.high)}`
      + `${p.range.highDate ? `, the high falling on ${dayLong(p.range.highDate)}` : ''}.`
    : null;
  if (!parts.length) return range;
  // ⚠️ "the close has moved" — a statement about two closes, with no agent and no cause. Nothing
  // here says WHY, because nothing in the data says why.
  const moves = `Measured between completed closes, the price has moved ${oxford(parts)}.`;
  return range ? `${moves} ${range}` : moves;
}

/** The insider window, with its third bucket. */
function insiderSentence(v) {
  const w = v?.insiders?.window;
  if (!w || !w.trades) return null;
  const buckets = [`${plural(w.buys, 'purchase', 'purchases')}`, `${plural(w.sells, 'sale', 'sales')}`];
  // ⚠️ GRANTS, EXERCISES AND GIFTS ARE NAMED, NOT HIDDEN IN A TOTAL. Rafael Holdings files four
  // transactions in its window of which none is a purchase or a sale; "4 transactions, 0 buys,
  // 0 sells" reads as our fault, and the third bucket is the actual answer.
  if (w.other) buckets.push(`${count(w.other)} other transactions (grants, option exercises or gifts)`);
  const net = w.netValue != null && (w.buys || w.sells)
    ? ` Purchases and sales net to ${money(w.netValue)}.` : '';
  // ⚠️ WHEN THE NET LEAVES A FILING OUT, THE SENTENCE SAYS SO IN THE SAME BREATH. The counts above
  // include every Form 4 in the window; the net excludes any whose stated price per share this
  // security's own closing price contradicts by more than an order of magnitude. One filing claimed
  // 3,149,470 shares at $3,149.47 of a stock that closed at $4.76 — $9.9bn of "insider buying" on a
  // microcap — and six such rows carried $13.27bn against $15.87bn for every reconcilable purchase
  // in a year. Leaving them in made the net meaningless; taking them out silently would make the
  // counts and the net contradict each other with nothing to explain it.
  //
  // ⚠️ AND IT DOES NOT SAY THE FILING IS WRONG. Among the causes are Toyota's ordinary-share price
  // set against our ADS close, where neither number is in error, and at least one case where OUR
  // close is the implausible one. "Cannot be reconciled" is the whole claim.
  // ⚠️ TWO DIFFERENT SENTENCES, BECAUSE "the net excludes one filing" AND "there is no net" ARE NOT
  // THE SAME STATEMENT. Where every market transaction in the window was withheld the net is null
  // rather than zero, and saying it "excludes" them would imply a figure that does not exist.
  // The shared half: why a figure was set aside. Written to stand after either opening below, and
  // to blame neither side — our own close is the implausible one in at least one known case.
  // ⚠️ THE VERB AGREES WITH ITS SUBJECT, which is the filing count and not always plural. "1 filing
  // that state a price" is the kind of sentence that makes a page read as machine output, on the
  // exact surface this release exists to make quotable.
  const because = (verb) => `${verb} a price per share that differs from this security’s `
    + 'closing price by more than tenfold, so the two cannot describe the same instrument, '
    + 'currency or unit';
  const asFiled = ' The filings themselves remain listed, as filed.';
  const n = w.netValueExcludedFilings;
  const excluded = n > 0
    ? (w.netValue == null
      // Every market transaction in the window went. There is no total, and calling the empty sum
      // zero would read as "purchases and sales balanced out".
      ? ` No net is stated for this window, because all ${count(n)} of its purchases and sales `
        + `${because('state')} — leaving nothing to total.${asFiled}`
      // Some went. The net is real, and the sentence says what it leaves out.
      : ` That net leaves out ${plural(n, 'filing', 'filings')} that `
        + `${because(n === 1 ? 'states' : 'state')}.${asFiled}`)
    : '';
  const latest = w.latestFilingDate ? ` The most recent was filed on ${dayLong(w.latestFilingDate)}.` : '';
  return `Company insiders filed ${plural(w.trades, 'Form 4 transaction', 'Form 4 transactions')} `
    + `over the last ${w.windowDays} days: ${oxford(buckets)}.${net}${excluded}${latest}`;
}

/** The 13F aggregate, with the quarter it describes. */
function institutionsSentence(v) {
  const i = v?.institutions;
  if (!i || !i.holders) return null;
  const bits = [];
  if (i.shares != null) bits.push(`${count(i.shares)} shares`);
  if (i.value != null) bits.push(`${money(i.value)}`);
  // ⚠️ THE DENOMINATOR IS IN THE SENTENCE WITH THE QUOTIENT. "80.57% of shares outstanding" is a
  // number nobody can check; "80.57% of the 14,594,180,000 shares outstanding in our data" is the
  // same number with its own working shown, and it also makes clear whose share count it is.
  // ⚠️ THE PERCENTAGE IS NEVER STATED WITHOUT ITS DENOMINATOR, because the view model only publishes
  // the two together — see the note on institutionsOf. There is no branch for one without the other.
  if (i.ownershipPercent != null && i.ownershipDenominator != null) {
    bits.push(`${i.ownershipPercent.toFixed(2)}% of the ${count(i.ownershipDenominator)} shares outstanding in our data`);
  }
  const quarter = i.asOfQuarter ? ` for the quarter ended ${dayLong(i.asOfQuarter)}` : '';
  // ⚠️ "reported holding", PAST TENSE AND AS OF A QUARTER END. A 13F is a snapshot of positions on
  // the last day of a quarter, filed up to 45 days later. It is not a transaction and not a current
  // holding, and presenting it as either is a standing prohibition on this product.
  return `${plural(i.holders, 'institutional manager', 'institutional managers')} reported holding `
    + `${v.symbol} in 13F filings${quarter}${bits.length ? `, totalling ${oxford(bits)}` : ''}.`;
}

/** The most recent congressional disclosure, with BOTH of its dates. */
function congressSentence(v) {
  const rows = v?.congress?.recent || [];
  if (!rows.length) return null;
  const t = rows[0];
  const who = t.member;
  if (!who) return null;
  const seat = [t.party, t.state && `${t.state}`].filter(Boolean).join(', ');
  const act = t.action ? t.action.toLowerCase() : 'transaction';
  const size = t.amountRange ? ` of ${t.amountRange}` : '';
  const traded = t.transactionDate ? `traded on ${dayLong(t.transactionDate)}` : null;
  const disclosed = t.disclosedDate ? `disclosed on ${dayLong(t.disclosedDate)}` : null;
  const when = [traded, disclosed].filter(Boolean).join(' and ');
  // ⚠️ "LISTED BELOW", NOT "IN TOTAL". The bundle takes the five most recent disclosures, so the
  // count is what this page shows and saying "in total" would make it a claim about the whole
  // history — which is on /politicians, and is the reason that link exists.
  const more = rows.length > 1
    ? ` ${plural(rows.length, 'disclosure', 'disclosures')} naming ${v.symbol} are listed below.` : '';
  return `The most recent congressional disclosure naming ${v.symbol} is a ${act}${size} by `
    + `${who}${seat ? ` (${seat})` : ''}${when ? `, ${when}` : ''}.${more}`;
}

/** The TTM window of filed facts. */
function fundamentalsSentence(v) {
  const f = v?.fundamentals;
  if (!f || !f.ttmAsOf) return null;
  const bits = [];
  if (f.revenueTtm != null) bits.push(`revenue of ${money(f.revenueTtm)}`);
  if (f.netIncomeTtm != null) bits.push(`net income of ${money(f.netIncomeTtm)}`);
  if (f.epsDilutedTtm != null) bits.push(`diluted earnings per share of ${money(f.epsDilutedTtm)}`);
  if (f.freeCashFlow != null) bits.push(`free cash flow of ${money(f.freeCashFlow)}`);
  if (!bits.length) return null;
  // ⚠️ THE PERIOD IS IN THE SENTENCE, NOT A FOOTNOTE. A trailing-twelve-month figure ending in
  // June is not this company's performance today, and a page that implies otherwise is showing
  // stale revenue as current revenue.
  return `For the twelve months ended ${dayLong(f.ttmAsOf)}, filings report ${oxford(bits)}.`;
}

/** The latest 8-K on file, by its own item numbers. */
function filingSentence(v) {
  const rows = v?.filings?.recent || [];
  const f = rows.find((r) => r.reportDate || r.filedAt);
  if (!f) return null;
  const when = f.reportDate ? dayLong(f.reportDate) : dayLong(String(f.filedAt).slice(0, 10));
  if (!when) return null;
  const codes = f.items || [];
  const items = codes.length
    ? ` under ${codes.length === 1 ? 'Item' : 'Items'} ${oxford(codes)}` : '';
  return `The most recent Form 8-K on file reports events of ${when}${items}.`;
}

/** FINRA short interest, with its settlement date and its cadence. */
function shortSentence(v) {
  const s = v?.shortInterest;
  if (!s || s.shares == null) return null;
  const cover = s.daysToCover != null ? `, ${s.daysToCover.toFixed(2)} days to cover` : '';
  const when = s.settlementDate ? ` as of the ${dayLong(s.settlementDate)} settlement date` : '';
  return `FINRA reports ${count(s.shares)} shares held short${cover}${when}.`;
}

/**
 * The declared annual dividend, and the yield only where a licensed close supports one.
 *
 * ⚠️ "DECLARED" AND "TRAILING", NEVER "PAYS" OR "WILL PAY". The figure is the annual rate per share
 * as last recorded; it is not a schedule, not a forecast, and a company that declared it last
 * quarter may not declare the next one. The yield is stated against the close it was computed from,
 * with that close's own date, so the two cannot drift apart in a reader's head — the same rule the
 * performance table follows.
 */
function dividendSentence(v) {
  const d = v?.dividend;
  if (!d || blank(d.perShareAnnual)) return null;
  const rate = money(d.perShareAnnual);
  if (!rate) return null;
  const name = v?.identity?.companyName || v?.symbol;
  const y = !blank(d.yieldPct) && d.yieldBasisClose && d.yieldBasisDate
    ? `, a yield of ${Number(d.yieldPct).toFixed(2)}% against the ${price(d.yieldBasisClose)} close on`
      + ` ${dayLong(d.yieldBasisDate)}`
    : '';
  return `${name} has a declared annual dividend of ${rate} per share${y}. That is the trailing`
    + ` declared rate, not a forecast or a payment schedule.`;
}

/**
 * THE DATED ANSWER: the sentences this page can actually support, in a fixed order.
 *
 * ⚠️ FIXED ORDER, NOT RANKED. A page whose sentence order changed with its values would read
 * differently on each regeneration for no reason a reader could follow, and the order below is the
 * order the questions are asked in: who is this, what did it close at, how has it moved, who is
 * buying or selling, who owns it, what has it filed, what is it worth, what is sold short.
 *
 * @returns {{ sentences: string[], asOf: string|null }}
 */
export function researchSummary(view) {
  const sentences = [
    identitySentence(view),
    // Immediately after the identity, because it qualifies the identity: the name, the symbol and the
    // classification printed above all changed or went stale on one date, and a reader who gets to the
    // closing price before learning that has already been misled.
    ...corporateActionSentences(view),
    closeSentence(view),
    performanceSentence(view),
    insiderSentence(view),
    institutionsSentence(view),
    congressSentence(view),
    fundamentalsSentence(view),
    dividendSentence(view),
    filingSentence(view),
    shortSentence(view),
  ].filter((s) => typeof s === 'string' && s.trim().length > 0);
  return {
    sentences,
    // The freshest completed-session date on the page, which is what "as of" means for the answer
    // as a whole. Null where we hold no price history, rather than today's date standing in for it.
    asOf: view?.performance?.asOf || view?.market?.asOf || null,
  };
}

// ── related research, justified by this ticker's own data ───────────────────
//
// ⚠️ THE JUSTIFICATION IS THE POINT. A block of the same five links on 11,811 pages is the
// duplicated boilerplate the brief forbids, and it is also useless: a crawler learns nothing from a
// link whose anchor text is identical everywhere. Every entry below is conditional on a dataset this
// page actually carries, and its description carries this company's own numbers.
//
// ⚠️ AND THE MEMBER PAGES ARE THE ONLY PER-ENTITY LINKS WE CAN HONESTLY MAKE. congress_trades
// carries member_slug, which is the identifier of a real /politicians/[slug] page, and a member who
// filed a disclosure naming this ticker is demonstrably relevant to it.
//
// ⚠️ ONE EXCEPTION NOW EXISTS, AND THIS COMMENT USED TO DENY IT. It read "there is no per-ticker
// route on /insiders, /institutions or /news to link to", which was true when it was written and
// is no longer: /ticker/[symbol]/insiders renders for every security clearing 15 Form 4 filings
// from 3 distinct insiders. It is passed in rather than inferred here, because whether that page
// EXISTS is a database question and this module is a pure function of the view.
//
// /institutions and /news still have no per-ticker route, so those remain room links with a stated
// reason rather than invented deep links that would 404 or land on an unfiltered view.

/**
 * @returns {{ href: string, title: string, detail: string }[]}
 */
/**
 * @param {object}  view
 * @param {object}  [o]
 * @param {boolean} [o.insidersPage]  true only when /ticker/<sym>/insiders actually renders. The
 *                                    caller resolves it against the database; a link drawn on a
 *                                    guess would point at a URL that redirects straight back here.
 */
export function relatedResearch(view, { insidersPage = false } = {}) {
  const out = [];
  const sym = view?.symbol;
  if (!sym) return out;

  const w = view.insiders?.window;

  // ⚠️ FIRST, BECAUSE IT IS THE ONLY PER-TICKER RESEARCH PAGE WE HAVE. The canonical page
  // prints five insider transactions; that page prints the full filing history and a per-insider
  // rollup that exists nowhere here. Ordering is the only signal we can give a crawler about
  // which of these links is the deep one.
  if (insidersPage) {
    out.push({
      href: `/ticker/${sym}/insiders`,
      title: `${sym} insider trading: every Form 4 filing`,
      detail: w?.trades
        ? `The complete Form 4 record for ${sym}, filing by filing and insider by insider, with `
          + `every transaction linked to sec.gov. This page shows five; `
          + `${plural(w.trades, "transaction", "transactions")} were filed in the last `
          + `${w.windowDays} days alone.`
        : `The complete Form 4 record for ${sym}, filing by filing and insider by insider, with `
          + `every transaction linked to sec.gov.`,
    });
  }

  if (w?.trades) {
    out.push({
      href: '/insiders',
      title: 'Insider trading tracker',
      detail: `Every Form 4 we hold, across the market — ${sym} contributed `
        + `${plural(w.trades, 'transaction', 'transactions')} in the last ${w.windowDays} days.`,
    });
  }

  const inst = view.institutions;
  if (inst?.holders) {
    out.push({
      href: '/institutions',
      title: '13F institutional research',
      detail: `Manager-by-manager 13F filings and quarter-over-quarter changes. `
        + `${count(inst.holders)} managers reported ${sym}`
        + `${inst.asOfQuarter ? ` for the quarter ended ${dayLong(inst.asOfQuarter)}` : ''}.`,
    });
  }

  const members = [];
  for (const t of view.congress?.recent || []) {
    if (t.memberSlug && t.member && !members.some((m) => m.slug === t.memberSlug)) {
      members.push({ slug: t.memberSlug, name: t.member, action: t.action, date: t.disclosedDate });
    }
  }
  for (const m of members) {
    out.push({
      href: `/politicians/${encodeURIComponent(m.slug)}`,
      title: m.name,
      detail: `Every STOCK Act disclosure we hold for this member`
        + `${m.date ? `, including the ${sym} ${String(m.action || 'transaction').toLowerCase()} disclosed on ${dayLong(m.date)}` : ''}.`,
    });
  }
  if (members.length) {
    out.push({
      href: '/politicians',
      title: 'Congressional stock trading',
      detail: `All disclosures we hold, by member and by company — ${sym} appears in `
        + `${plural(view.congress.recent.length, 'disclosure', 'disclosures')} shown on this page.`,
    });
  }

  if ((view.news?.recent || []).length) {
    out.push({
      href: '/news',
      title: 'Market news and catalysts',
      detail: `First-party event coverage. The most recent story naming ${sym} is dated `
        + `${dayLong(String(view.news.recent[0].publishedAt).slice(0, 10)) || 'below'}.`,
    });
  }

  if ((view.filings?.recent || []).length) {
    out.push({
      href: '/scan',
      title: 'Pit Scan',
      detail: `Completed-session boards built from filings, insider activity and disclosures — the `
        + `same 8-K stream this page's filings come from.`,
    });
  }

  // ⚠️ CONSENSUS IS OFFERED ONLY WHERE THERE IS MORE THAN ONE KIND OF EVIDENCE ON THE PAGE, because
  // that is what the product does: it looks for independent sources agreeing on the same name. On a
  // page with one dataset it would be a link to an idea rather than to research about this company.
  const kinds = [w?.trades, inst?.holders, (view.congress?.recent || []).length,
    (view.filings?.recent || []).length, (view.news?.recent || []).length].filter(Boolean).length;
  if (kinds >= 2) {
    out.push({
      href: '/consensus',
      title: 'Pit Consensus',
      detail: `Where independent evidence sources agree on the same company. This page carries `
        + `${kinds} kinds of evidence for ${sym}.`,
    });
  }

  const id = view.identity;
  if (id?.industry || id?.sector) {
    out.push({
      href: '/screener',
      title: 'Stock screener',
      detail: `Filter the whole universe on the same fundamentals and technicals`
        + `${id.industry ? `, including the ${id.industry} classification ${sym} carries` : ''}.`,
    });
  }

  return out;
}

// ── the limits of what is on the page ──────────────────────────────────────
//
// ⚠️ A CAVEAT WITH NO DATASET BEHIND IT IS NOISE, AND WORSE THAN NOISE: it trains a reader to skip
// the ones that matter. Every note below is conditional on the section it qualifies actually being
// rendered, so a page with no 13F aggregate never explains 13F lag.

/**
 * @returns {{ key: string, text: string }[]}
 */
export function dataNotes(view) {
  const out = [];
  const add = (key, text) => out.push({ key, text });

  if (view?.performance || view?.market) {
    add('closing-basis',
      'Every price on this page is a completed-session close from our licensed daily series. There '
      + 'is no quote, no last sale and no intraday value anywhere in it, and each percentage names '
      + 'the two closes and the two dates it was computed from.');
  }
  if ((view?.performance?.changes || []).length) {
    add('session-counts',
      'Comparison baselines are counted in completed sessions rather than calendar days, so a '
      + 'baseline is always a real close on a real date rather than a weekend or a holiday.');
  }
  if (view?.performance?.unavailableNote) {
    add('price-continuity', view.performance.unavailableNote);
  }
  if (view?.insiders?.window || (view?.insiders?.recent || []).length) {
    add('form-4-lag',
      'A Form 4 is filed up to two business days after the transaction it reports, so the '
      + 'transaction date and the filing date differ and both are shown. Amended filings and '
      + 'superseded originals are excluded.');
  }
  if (view?.institutions) {
    add('13f-quarter',
      'A 13F reports positions held on the last day of a quarter and may be filed up to 45 days '
      + 'after it. The figures here are that quarter-end snapshot, not current holdings and not '
      + 'transactions. Coverage of the most recent quarter is still incomplete while filings '
      + 'arrive, so a manager count can rise after this page was built.');
    /**
     * ⚠️ A RATIO ABOVE 100% IS EXPLAINED, NOT CLAMPED, AND NOT EXPLAINED AWAY EITHER.
     *
     * 1,652 of 8,697 published ratios are above 100%. Two things produce that and we cannot tell
     * which from the filings alone: managers who share voting authority over the same shares each
     * report them, which legitimately sums past the share count — and a share count that does not
     * cover every class, which is a fault in the denominator. Mastercard reads 729% against a
     * 122,530,193 share count, and that is the second case, not the first.
     *
     * Capping at 100% would publish a number no filing supports; silently showing 729% as a
     * verified ownership percentage would present a questionable calculation as a fact. So the page
     * publishes both inputs, names both possible causes, and claims neither.
     */
    if (view.institutions.ownershipPercent != null && view.institutions.ownershipPercent > 100) {
      add('13f-over-100',
        'The reported 13F total above is larger than the share count we hold for this security, so '
        + 'the percentage exceeds 100%. Two things can cause that and the filings alone do not say '
        + 'which: managers sharing voting authority over the same shares each report them, and a '
        + 'share count that does not cover every share class. The figure is shown with both of its '
        + 'inputs rather than capped, and it should not be read as a verified ownership share. Any '
        + 'market capitalisation on this page is derived from that same share count — where the gap '
        + 'is too large for shared voting authority to explain it, none is shown at all.');
    }
    // ⚠️ AND THE ABSENCE IS EXPLAINED TOO, which is the half a reader otherwise reads as a gap in
    // the filings rather than a limit on what we may publish.
    if (view.institutions.ownershipUnavailable === 'denominator-not-servable') {
      add('13f-no-ratio',
        'No ownership percentage is shown for this security. The share count we would have divided '
        + 'by comes from a source we are not cleared to redistribute, and dividing by it would '
        + 'publish that figure indirectly. The reported holdings, the manager count and the quarter '
        + 'are Form 13F facts and are shown in full.');
    }
    // ⚠️ THE CAPITALISATION IS THE ONE FIGURE A READER CANNOT CHECK. The ratio above is shown with
    // both of its inputs, so an implausible one is visibly implausible; a market capitalisation is
    // a single number that reads as a fact. Where the 13F total has just disproved the share count
    // it was derived from, it is withheld — and the reason is stated rather than left as a gap.
    if (view.institutions.marketCapWithheld) {
      add('market-cap-withheld',
        'No market capitalisation is shown for this security. The managers above report holding '
        + 'several times more shares than the share count we hold says exist, which usually means '
        + 'that count covers one share class while the holdings cover more than one. A '
        + 'capitalisation multiplied out from a partial share count would understate the company '
        + 'by the same factor, so it is withheld rather than shown or estimated. The share count '
        + 'itself is still shown above, as the stated denominator of the percentage.');
    }
    if (view.institutions.ownershipUnavailable === 'no-denominator') {
      add('13f-no-ratio',
        'No ownership percentage is shown for this security: at least one manager reports holding '
        + 'more shares than our share count says exist, so one of the two numbers is wrong and we '
        + 'cannot tell which. Nothing has been capped or estimated in its place.');
    }
    if (view.institutions.builtAt) {
      add('13f-rollup-lag',
        'The 13F aggregate above is rebuilt every six hours while filings are ingested hourly, so '
        + 'for up to one rebuild it can be a filing behind the primary documents linked on this page.');
    }
  }
  if ((view?.congress?.recent || []).length) {
    add('stock-act-lag',
      'STOCK Act disclosures are filed up to 45 days after the transaction, and the amount is a '
      + 'band chosen by the filer rather than an exact value. The transaction date and the '
      + 'disclosure date are both shown and are not the same fact.');
  }
  if (view?.fundamentals?.ttmAsOf) {
    const basis = [];
    if (view.fundamentals.grossProfitBasis === 'revenue-less-cost') basis.push('gross profit is derived as revenue less cost of revenue rather than taken from a tagged value');
    if (view.fundamentals.totalDebtBasis === 'LongTermDebt-inclusive') basis.push('total debt comes from a single tag that already covers both halves');
    add('ttm-period',
      `Financial figures are the trailing twelve months ending ${dayLong(view.fundamentals.ttmAsOf)}, `
      + 'taken from this company\'s own SEC filings. They describe that period and not today'
      + (basis.length ? `; for this filer, ${oxford(basis)}` : '') + '.');
  }
  if (view?.shortInterest) {
    add('short-cadence',
      'Short interest is reported by FINRA twice a month for a settlement date, not continuously, '
      + 'and the figure shown is the most recent settlement we hold.');
  }
  if (view?.identity && view.identity.marketCap == null && view.identity.sharesOutstanding == null) {
    add('no-share-count',
      'We hold no share count for this security that we can vouch for, so no market capitalisation '
      + 'is published. Nothing has been estimated in its place.');
  }
  if ((view?.peers || []).length) {
    add('classification',
      'Companies listed as carrying the same classification are grouped by the SIC-derived industry '
      + 'in our own data. That is a classification, not a statement that these businesses are '
      + 'comparable, substitutable or similarly valued.');
  }
  return out;
}

// ── the tables ──────────────────────────────────────────────────────────────

/**
 * Performance rows for rendering: label, session count, percentage, and BOTH endpoints.
 *
 * ⚠️ THE BASELINE CLOSE AND ITS DATE TRAVEL WITH THE PERCENTAGE, in the table, on the page. That is
 * rule 4 above made concrete: a reader can recompute every number here from two values we printed.
 */
export function performanceRows(view) {
  const p = view?.performance;
  if (!p) return [];
  return (p.changes || []).map((c) => ({
    key: c.key,
    label: c.label,
    sessions: c.sessions,
    pct: c.pct,
    fromDate: c.fromDate,
    fromClose: c.fromClose,
  }));
}

/**
 * The dividend rows, as its OWN section rather than a row inside the fundamentals.
 *
 * ⚠️ AND THAT PLACEMENT IS THE WHOLE POINT. fundamentalGroups returns an empty list without an SEC
 * fundamentals row, and 64% of eligible ticker pages have none — so a dividend folded in there
 * would be invisible on exactly the thin pages it exists to strengthen. Measured: 2,858 symbols
 * carry a servable declared rate, and a large share of them are the income names that have little
 * else on the page.
 *
 * Each row is [label, value, kind], the same contract performanceRows and fundamentalGroups use, so
 * the renderer needs no new formatter.
 */
export function dividendRows(view) {
  const d = view?.dividend;
  if (!d || blank(d.perShareAnnual)) return [];
  const rows = [['Declared annual dividend, per share', d.perShareAnnual, 'money']];
  if (!blank(d.yieldPct)) {
    rows.push(['Yield against the last licensed close', d.yieldPct, 'pct']);
    // The basis is published beside the ratio so the two cannot be read apart.
    if (!blank(d.yieldBasisClose)) rows.push(['Close the yield is computed from', d.yieldBasisClose, 'money']);
  }
  return rows;
}

/**
 * Fundamental rows, grouped the way a filing is: what it earned, what it owns, what it returns.
 *
 * Each row is [label, value, kind] where kind tells the renderer how to format — 'money', 'pct',
 * 'ratio', 'eps'. No row is emitted for a null, so a group with nothing in it does not appear and a
 * heading is never drawn over an empty list.
 */
export function fundamentalGroups(view) {
  const f = view?.fundamentals;
  if (!f) return [];
  const g = (title, rows) => {
    const kept = rows.filter(([, v]) => v !== null && v !== undefined);
    return kept.length ? { title, rows: kept } : null;
  };
  return [
    g('Results', [
      ['Revenue (TTM)', f.revenueTtm, 'money'],
      ['Gross profit (TTM)', f.grossProfitTtm, 'money'],
      ['Net income (TTM)', f.netIncomeTtm, 'money'],
      ['Diluted EPS (TTM)', f.epsDilutedTtm, 'eps'],
      ['Basic EPS (TTM)', f.epsBasicTtm, 'eps'],
      ['Revenue growth (TTM, year over year)', f.revGrowthTtm, 'pct'],
      ['EPS growth (TTM, year over year)', f.epsGrowthTtm, 'pct'],
    ]),
    g('Cash flow', [
      ['Operating cash flow (TTM)', f.operatingCashFlow, 'money'],
      ['Capital expenditure (TTM)', f.capex, 'money'],
      ['Free cash flow (TTM)', f.freeCashFlow, 'money'],
    ]),
    g('Balance sheet', [
      ['Total assets', f.assets, 'money'],
      ['Total liabilities', f.liabilities, 'money'],
      ['Shareholders equity', f.equity, 'money'],
      ['Cash and equivalents', f.cash, 'money'],
      ['Total debt', f.totalDebt, 'money'],
      ['Debt to equity', f.debtEquity, 'ratio'],
      ['Current ratio', f.currentRatio, 'ratio'],
    ]),
    g('Margins and returns', [
      ['Gross margin', f.grossMargin, 'pct'],
      ['Operating margin', f.operMargin, 'pct'],
      ['Net margin', f.netMargin, 'pct'],
      ['Return on equity', f.roe, 'pct'],
      ['Return on assets', f.roa, 'pct'],
    ]),
  ].filter(Boolean);
}
