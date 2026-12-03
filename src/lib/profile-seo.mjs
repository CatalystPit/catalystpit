// ─────────────────────────────────────────────────────────────────────────────
// WHAT A PUBLIC MANAGER OR MEMBER PROFILE MAY STATE, AND IN WHAT WORDS.
//
// /institutions/[slug] and /politicians/[slug] carried inbound research links from this site's own
// pages and served 63 and 64 crawlable words to Googlebot — the nav, the footer and a loading
// skeleton, because every fact on both pages arrived in a mount effect. This module turns the rows
// we already hold into server-renderable English, and it is the only place that decides how a 13F
// or a STOCK Act disclosure may be described.
//
// PURE. One import, of the formatters that already refuse to manufacture a figure out of an
// absence. No database, no React, no network, no clock — every date comes from a row.
//
// ── FIVE RULES, AND EACH ONE IS A SENTENCE THIS MODULE REFUSES TO WRITE ─────
//
// 1. A FIGURE WITHOUT ITS PERIOD IS NOT PUBLISHED. Every value carries the quarter it describes and
//    the date it was disclosed, as two separate facts, because they are weeks apart.
//
// 2. A 13F IS A QUARTER-END SNAPSHOT, NEVER A CURRENT POSITION AND NEVER A TRANSACTION. The words
//    "holds", "owns" and "bought" are not used. A manager "reported holding X as of <quarter end>",
//    and a quarter-over-quarter change is "a larger reported position", not a purchase — the
//    manager may have been assigned shares, received them in a merger, or traded in and out twice
//    inside the quarter. This is the standing rule about never presenting old holdings as current
//    transactions, enforced in the vocabulary rather than trusted to the reader.
//
// 3. A CONGRESSIONAL DISCLOSURE IS A RANGE, AND MAY NOT BE THE MEMBER'S OWN ACCOUNT. The STOCK Act
//    requires a band ("$1,001 - $15,000"), so the band is what is printed; `amount_mid` exists in
//    the table and is never rendered as the amount. `owner` is published whenever it says anything
//    other than the member themselves, because a spouse's trade attributed to a Senator is a
//    different claim.
//
// 4. ABSENCE IS ABSENCE. A dataset we hold nothing for produces no sentence at all — never
//    "no insider buying" and never a zero presented as a finding.
//
// 5. THE LOGGED-OUT ROW CAP IS A FUNNEL, NOT THE DATASET. Ten rows is what an anonymous caller of
//    /api/institutions and /api/congress-trades already receives, so ten rows is what these pages
//    publish — and the count withheld is stated, so the page never implies ten is all there is.
//    The aggregates are computed over the WHOLE matching set, which is exactly what those two
//    endpoints already return to an anonymous caller.
// ─────────────────────────────────────────────────────────────────────────────
import { dayLong, money, count } from './ticker-research.mjs';
// ⚠️ THE SYMBOL GRAMMAR, BECAUSE A 13F CARRIES WHATEVER THE MANAGER TYPED. 61,698 of 17.2m holding
// rows are not exchange symbols: 'BRK/A' is slash notation for a share class, 'EA*' a footnote
// marker, 'BAC 7.25 PERP L' a preferred line. Berkshire's own stock_ticker is stored as 'BRK-B',
// which our URLs spell BRK.B. Every ticker link on these pages goes through this, so a link we
// publish either resolves to a real ticker page or is not published at all.
import { resolveFilerSymbol } from './ticker-symbol.mjs';

export { dayLong, money, count };

const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const num = (v) => (blank(v) || !Number.isFinite(Number(v)) ? null : Number(v));
const text = (v) => (blank(v) ? null : String(v).trim());

const plural = (n, one, many) => `${count(n)} ${Number(n) === 1 ? one : many}`;
const oxford = (parts) => {
  const p = parts.filter(Boolean);
  if (p.length <= 1) return p[0] || '';
  if (p.length === 2) return `${p[0]} and ${p[1]}`;
  return `${p.slice(0, -1).join(', ')} and ${p[p.length - 1]}`;
};

// ⚠️ FILER NAMES ARE FILED IN BLOCK CAPITALS. "CHILTON CAPITAL MANAGEMENT LLC" shouted in a search
// result reads as scraped data. The same treatment generateMetadata already applies, moved here so
// the heading, the title and the prose cannot disagree about a manager's name. A name already in
// mixed case is left exactly as filed.
// INC and CO are deliberately NOT in this set: 'Berkshire Hathaway INC' mid-sentence is the
// shouting this function exists to remove, and 'Inc' is how the name is written everywhere else.
const KEEP = new Set(['LLC', 'LP', 'LLP', 'PLC', 'NA', 'SA', 'AG', 'LTD', 'USA', 'US', 'UK',
  'AB', 'NV', 'BV', 'SE', 'KG', 'II', 'III', 'IV']);
export function titleCaseName(name) {
  const s = String(name || '').trim();
  if (!s || s !== s.toUpperCase()) return s;
  return s.split(/\s+/).map((w) => {
    const bare = w.replace(/[^A-Z]/g, '');
    if (KEEP.has(bare)) return w;
    return w.charAt(0) + w.slice(1).toLowerCase();
  }).join(' ');
}

/**
 * The name without a leading honorific, for use after a title.
 *
 * ⚠️ 'Representative Hon. Ed Case' is what the raw column gives, because the House clerk files the
 * honorific as part of the name and the Senate does not. The honorific is dropped only where a
 * title is being prepended; the page's own heading keeps the name exactly as filed.
 */
export const withoutHonorific = (name) => String(name || '')
  .replace(/^\s*(Hon|Mr|Mrs|Ms|Dr|Rep|Sen)\.\s+/i, '').trim();

/**
 * A ticker as a URL we will actually serve, or null.
 *
 * Two gates, and both are needed. The GRAMMAR first: slash notation is the same security under a
 * different convention, so BRK/A becomes BRK.A, while 'EA*', 'BAC 7.25 PERP L' and '2655957D' are a
 * footnote marker, a preferred line and a vendor id, and no URL exists for any of them. Then the
 * UNIVERSE: `servable` is the set of symbols the read proved we hold a page for, offered in both
 * spellings, so a stored 'BRK-B' resolves to the dotted page the rest of the site uses and a rights
 * line like 'UTF-R' — which exists in neither spelling — gets no link at all.
 *
 * ⚠️ WITH NO `servable` LIST THE GRAMMAR ALONE DECIDES, which is the old behaviour and is how a
 * clickable row came to lead to a 404. Every caller inside this module passes the list.
 */
export function linkSymbol(raw, servable) {
  const sym = resolveFilerSymbol(raw);
  if (!sym) return null;
  if (!servable) return sym;
  if (servable.has(sym)) return sym;
  // The stored spelling was not it; try the dotted form of the same security.
  const dotted = sym.replace(/-/g, '.');
  return dotted !== sym && servable.has(dotted) ? dotted : null;
}

/** The SEC's own index page for one accession — the primary document, not our copy of it. */
export function edgarFilingUrl(cik, accession) {
  const c = text(cik);
  const a = text(accession);
  if (!c || !a) return null;
  return `https://www.sec.gov/Archives/edgar/data/${c}/${a.replace(/-/g, '')}/${a}-index.htm`;
}

/** Every 13F a filer has on EDGAR, which is the citation for "we hold N quarters". */
export const edgarFilerUrl = (cik) => (text(cik)
  ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${text(cik)}&type=13F&dateb=&owner=include&count=40`
  : null);

// ═══════════════════════════════════════════════════════════════════════════
// INSTITUTIONAL MANAGER
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Shape one manager's rows into the object the page and its metadata both read.
 *
 * ⚠️ `verified` IS THE INDEXABILITY GATE, and it is deliberately stricter than "the slug resolved".
 * The registry holds 10,014 managers; a row with a name and no filing behind it is exactly the thin
 * page this work is not allowed to publish. Verified means: a named filer, and at least one 13F on
 * file whose period, disclosure date and reported total we actually hold.
 */
export function buildFundView(raw) {
  if (!raw || !raw.identity) return null;
  const id = raw.identity;
  // The symbols the read PROVED we hold a page for. Nothing is linked that is not in here.
  const servable = new Set(Array.isArray(raw.linkable) ? raw.linkable : []);
  const cik = text(id.cik);
  const secName = text(id.name);
  const label = titleCaseName(text(id.featured_label) || secName || '');
  if (!label) return null;

  const fil = (f) => (!f ? null : {
    quarterEnd: text(f.quarter),
    disclosed: text(f.filed_date),
    accession: text(f.accession),
    positions: num(f.holdings_count),
    reportedValue: num(f.total_value),
    filingUrl: edgarFilingUrl(cik, f.accession),
  });

  const latest = fil(raw.latest);
  const prior = fil(raw.prior);
  const history = (Array.isArray(raw.history) ? raw.history : []).map(fil).filter((f) => f && f.quarterEnd);

  const holdings = (Array.isArray(raw.topHoldings) ? raw.topHoldings : []).map((h) => ({
    ticker: text(h.ticker),
    // ⚠️ A ROW WITHOUT A SERVABLE SYMBOL IS STILL A REAL POSITION. 'Bending Spoons Spa' arrives with
    // no ticker at all and 'BRK/A' arrives in slash notation; the issuer and the figures are
    // published either way, and only the LINK is withheld. A clickable row that leads to a 404 was
    // the old behaviour and it is worse than plain text.
    href: (() => { const t = linkSymbol(h.ticker, servable); return t ? `/ticker/${encodeURIComponent(t)}` : null; })(),
    issuer: titleCaseName(text(h.issuer) || ''),
    shares: num(h.shares),
    value: num(h.value),
  })).filter((h) => h.issuer || h.ticker);

  // ⚠️ AGAINST THE STOCK POSITIONS, NOT THE FILING TOTAL, AND THE DIFFERENCE IS NOT COSMETIC.
  // Scion's filing reports $1.38B of which $1.10B is puts, so measuring its four largest STOCK
  // positions against the filing total gave "its 4 largest reported positions account for 4.9% of
  // that reported value" — which reads as a diversified book and is the opposite of what the filing
  // shows. Concentration is a claim about the stock positions, so the denominator is the stock
  // positions, it comes from the same table in the same quarter, and the sentence names it.
  //
  // The sanity bound stays: a top-ten sum larger than the total it is a share of means the two
  // numbers do not describe the same thing, and then neither is published as a ratio.
  const stockValue = num(raw.stockValue);
  const topSum = holdings.reduce((s, h) => s + (h.value || 0), 0);
  const topShare = stockValue && stockValue > 0 && holdings.length && topSum > 0
    && topSum <= stockValue * 1.02
    ? Math.min(100, (topSum / stockValue) * 100) : null;

  const a = raw.activity || null;
  const activity = a && (num(a.opened) !== null || num(a.closed) !== null) ? {
    opened: num(a.opened), increased: num(a.increased), reduced: num(a.reduced), closed: num(a.closed),
    held: num(a.held),
    topOpened: (Array.isArray(a.topOpened) ? a.topOpened : []).map((r) => ({
      ticker: text(r.ticker), issuer: titleCaseName(text(r.issuer) || ''), value: num(r.value),
    })).filter((r) => r.ticker || r.issuer),
    topClosed: (Array.isArray(a.topClosed) ? a.topClosed : []).map((r) => ({
      ticker: text(r.ticker), issuer: titleCaseName(text(r.issuer) || ''), priorValue: num(r.prior_value ?? r.priorValue),
    })).filter((r) => r.ticker || r.issuer),
  } : null;

  const opt = raw.options || null;
  const options = opt && ((num(opt.call_count) || 0) + (num(opt.put_count) || 0)) > 0 ? {
    calls: num(opt.call_count), puts: num(opt.put_count),
    callValue: num(opt.call_value), putValue: num(opt.put_value),
  } : null;

  return {
    slug: text(id.slug),
    label,
    // Kept beside the display name because they differ and the filing is filed under the second
    // one: a reader checking the primary document needs to recognise the name on it.
    secName: secName && secName !== label ? titleCaseName(secName) : null,
    cik,
    manager: text(id.manager),
    category: text(id.category),
    corporateTicker: text(id.stock_ticker),
    // ⚠️ RESOLVED HERE, NOT WHERE THE LINK IS RENDERED. The stored value is BRK-B and the page we
    // serve is BRK.B, so the href and the label can differ — and both must come from the universe
    // check rather than from the string.
    corporateHref: (() => {
      const t = linkSymbol(id.stock_ticker, servable);
      return t ? `/ticker/${encodeURIComponent(t)}` : null;
    })(),
    corporateSymbol: linkSymbol(id.stock_ticker, servable),
    latest,
    prior,
    history,
    quartersOnFile: num(raw.quartersOnFile),
    firstQuarter: text(raw.firstQuarter),
    holdings,
    holdingsLockedCount: num(raw.holdingsLockedCount) || 0,
    stockPositions: num(raw.stockPositions),
    stockValue,
    topShare,
    activity,
    options,
    edgarUrl: edgarFilerUrl(cik),
    // ⚠️ THE GATE. A named filer with a dated 13F behind it, and nothing less.
    verified: !!(latest && latest.quarterEnd && latest.disclosed && latest.reportedValue !== null),
  };
}

/** The dated answer a manager profile opens with, as independent sentences. */
export function fundSummary(v) {
  if (!v || !v.verified) return [];
  const out = [];
  const q = dayLong(v.latest.quarterEnd);
  const d = dayLong(v.latest.disclosed);

  // Identity. Only the parts the row carries; a missing manager or category drops out.
  const who = [v.manager ? `managed by ${v.manager}` : null, v.category ? `in our ${v.category} group` : null]
    .filter(Boolean);
  out.push(`${v.label} is an institutional investment manager that files Form 13F-HR with the`
    + ` U.S. Securities and Exchange Commission${v.secName ? `, filed under the registrant name ${v.secName}` : ''}`
    + `${who.length ? `, ${oxford(who)}` : ''}.`);

  // The filing itself: period and disclosure date as two separate facts.
  const bits = [
    v.latest.positions !== null ? plural(v.latest.positions, 'reported position', 'reported positions') : null,
    v.latest.reportedValue !== null ? `${money(v.latest.reportedValue)} in reported market value` : null,
  ].filter(Boolean);
  out.push(`In its most recent 13F-HR, ${v.label} reported holding ${oxford(bits)} as of ${q}`
    + `${d ? `, disclosed to the SEC on ${d}` : ''}.`);

  // Quarter over quarter, in the filer's own reported total — labelled as a change in what was
  // REPORTED, which is the only thing two filings can be compared on.
  if (v.prior?.reportedValue !== null && v.prior?.quarterEnd && v.latest.reportedValue !== null) {
    const pv = v.prior.reportedValue;
    const lv = v.latest.reportedValue;
    const dir = lv > pv ? 'higher' : lv < pv ? 'lower' : 'unchanged';
    const delta = pv > 0 ? Math.abs((lv - pv) / pv) * 100 : null;
    out.push(`That is ${dir === 'unchanged' ? 'unchanged from' : `${delta !== null ? `${delta.toFixed(1)}% ` : ''}${dir} than`}`
      + ` the ${money(pv)} it reported as of ${dayLong(v.prior.quarterEnd)}`
      + `${v.prior.positions !== null ? ` across ${plural(v.prior.positions, 'position', 'positions')}` : ''}.`);
  }

  // Concentration, named for the denominator it actually uses.
  if (v.topShare !== null && v.holdings.length) {
    out.push(`Its ${v.holdings.length} largest reported stock positions account for`
      + ` ${v.topShare.toFixed(1)}% of the ${money(v.stockValue)} it reported in stock positions`
      + `${v.stockPositions ? ` across ${plural(v.stockPositions, 'holding', 'holdings')}` : ''}.`);
  }

  // ⚠️ "LARGER" AND "SMALLER", NOT "BOUGHT" AND "SOLD". Rule 2.
  if (v.activity) {
    const parts = [
      v.activity.opened ? `${plural(v.activity.opened, 'position', 'positions')} that did not appear in the prior filing` : null,
      v.activity.increased ? `${plural(v.activity.increased, 'larger reported position', 'larger reported positions')}` : null,
      v.activity.reduced ? `${plural(v.activity.reduced, 'smaller reported position', 'smaller reported positions')}` : null,
      v.activity.closed ? `${plural(v.activity.closed, 'position', 'positions')} present in the prior filing and absent from this one` : null,
    ].filter(Boolean);
    if (parts.length) {
      out.push(`Comparing the two filings line by line gives ${oxford(parts)}. A difference between two`
        + ` quarter-end snapshots is not a trade: the manager may have transacted more than once`
        + ` inside the quarter, or not at all.`);
    }
  }

  // Options are notional and are usually hedges. Said plainly, because a put is not a short thesis.
  if (v.options) {
    const parts = [
      v.options.calls ? `${plural(v.options.calls, 'call position', 'call positions')}${v.options.callValue !== null ? ` worth ${money(v.options.callValue)}` : ''}` : null,
      v.options.puts ? `${plural(v.options.puts, 'put position', 'put positions')}${v.options.putValue !== null ? ` worth ${money(v.options.putValue)}` : ''}` : null,
    ].filter(Boolean);
    if (parts.length) {
      out.push(`The same filing reports ${oxford(parts)}, at notional value. Form 13F carries no strike,`
        + ` expiry or premium, and for many filers these are hedges rather than directional positions.`);
    }
  }

  // How much history we hold — our own coverage, stated as ours.
  if (v.quartersOnFile && v.quartersOnFile > 1 && v.firstQuarter) {
    out.push(`We hold ${plural(v.quartersOnFile, 'quarterly filing', 'quarterly filings')} for this`
      + ` manager, the earliest covering the quarter ended ${dayLong(v.firstQuarter)}.`);
  }
  return out;
}

/** What a reader must understand about a 13F before drawing a conclusion from one. */
export function fundLimits(v) {
  if (!v || !v.verified) return [];
  const out = [
    'Form 13F-HR reports long positions in U.S.-listed equities and certain options at quarter end.'
    + ' Short positions, bonds, cash, commodities, foreign-listed shares and private holdings are not'
    + ' reported on it, so a 13F is a partial view of any manager\'s book.',
    'A 13F is filed up to 45 days after the quarter it describes. Every figure here is the position'
    + ' as of the quarter-end date shown, not a current one, and the manager may have changed it'
    + ' before the filing was even disclosed.',
    'Values are the market values the filer itself reported for that quarter end. They are not'
    + ' revalued to any later price.',
  ];
  if (v.holdingsLockedCount) {
    out.push(`This page shows the ${v.holdings.length} largest reported positions of`
      + ` ${count(v.holdings.length + v.holdingsLockedCount)}. The remaining`
      + ` ${count(v.holdingsLockedCount)} are available with a free account; the totals above are`
      + ' computed over all of them.');
  }
  if (!v.prior) {
    out.push('We hold one quarter for this manager, so no quarter-over-quarter comparison is shown.'
      + ' A single filing cannot say what changed.');
  }
  out.push('An amended filing (13F-HR/A) replaces the original for its quarter. Where both exist we'
    + ' read the most recently filed one, and the disclosure date shown is that filing\'s.');
  return out;
}

/** Internal research reachable from a manager profile — only links we can justify. */
export function fundRelated(v) {
  if (!v) return [];
  const out = [
    { href: '/institutions', label: 'All 13F managers and the curated directory' },
  ];
  // The manager's own largest reported positions are the most useful outbound links on the page,
  // and they are the ones a crawler can follow into our ticker research.
  for (const h of (v.holdings || []).slice(0, 6)) {
    if (!h.href || !h.ticker) continue;
    out.push({ href: h.href, label: `${h.ticker} research and institutional ownership`, ticker: h.ticker });
  }
  if (v.corporateHref && v.corporateSymbol) {
    out.push({ href: v.corporateHref, label: `${v.corporateSymbol} — this filer's own listed shares`, ticker: v.corporateSymbol });
  }
  out.push({ href: '/consensus', label: 'Where institutional filings agree with other evidence' });
  out.push({ href: '/screener', label: 'Screen the market on fundamentals and performance' });
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// MEMBER OF CONGRESS
// ═══════════════════════════════════════════════════════════════════════════

const CHAMBER = { senate: 'Senator', house: 'Representative' };
const CHAMBER_BODY = { senate: 'the U.S. Senate', house: 'the U.S. House of Representatives' };

/**
 * Shape one member's rows into the object the page and its metadata both read.
 *
 * ⚠️ `verified` IS AGAIN THE INDEXABILITY GATE. A member row with a name and a single undated
 * transaction is not research. Verified means: a named member, at least MIN_MEMBER_TRADES disclosed
 * transactions, and a dated transaction and disclosure to show.
 */
export const MIN_MEMBER_TRADES = 3;

export function buildMemberView(raw) {
  if (!raw || !raw.identity) return null;
  const id = raw.identity;
  const servable = new Set(Array.isArray(raw.linkable) ? raw.linkable : []);
  const name = text(id.name);
  if (!name) return null;

  const chamber = text(id.chamber)?.toLowerCase() || null;
  const trades = num(id.trades) || 0;

  const rows = (Array.isArray(raw.recent) ? raw.recent : []).map((r) => ({
    ticker: text(r.ticker),
    asset: text(r.asset_description),
    // ⚠️ THE BAND, NEVER THE MIDPOINT. Rule 3.
    amountRange: text(r.amount_range),
    action: text(r.action),
    type: text(r.type),
    // Published whenever it is not the member's own account, and omitted when it says nothing.
    owner: (() => { const o = text(r.owner); return o && !/^self$/i.test(o) ? o : null; })(),
    transacted: text(r.transaction_date),
    disclosed: text(r.disclosure_date),
    // ⚠️ A DISCLOSURE DATED BEFORE ITS TRANSACTION IS A BROKEN SOURCE ROW, NOT A LAG OF ZERO. The
    // stored column clamps those to 0, which publishes "disclosed the same day" about a filing
    // whose two dates differ by as much as 320 days. Measured: 7 such rows site-wide. Where the
    // dates contradict each other the lag is withheld; both dates are still shown, as filed.
    lagDays: (() => {
      const n = num(r.filing_lag_days);
      if (n === null) return null;
      const t = text(r.transaction_date);
      const d = text(r.disclosure_date);
      if (t && d && d < t) return null;
      return n;
    })(),
    sourceUrl: /^https?:\/\//.test(String(r.link || '')) ? text(r.link) : null,
  })).filter((r) => r.transacted || r.disclosed);

  const top = (Array.isArray(raw.topTickers) ? raw.topTickers : []).map((t) => ({
    ticker: text(t.ticker),
    // Only a symbol our own URL grammar will serve becomes a link; the rest stay as plain text.
    href: (() => { const x = linkSymbol(t.ticker, servable); return x ? `/ticker/${encodeURIComponent(x)}` : null; })(),
    trades: num(t.n), buys: num(t.buys), sells: num(t.sells),
    lastTransacted: text(t.last_tx),
  })).filter((t) => t.ticker && t.trades);

  const s = raw.stats || {};
  return {
    slug: text(id.member_slug),
    name,
    title: chamber ? CHAMBER[chamber] || null : null,
    chamberBody: chamber ? CHAMBER_BODY[chamber] || null : null,
    party: text(id.party),
    state: text(id.state),
    district: text(id.district),
    trades,
    tickers: num(s.tickers),
    buys: num(s.buys),
    sells: num(s.sells),
    firstTransacted: text(s.first_tx),
    lastTransacted: text(s.last_tx),
    lastDisclosed: text(s.last_disclosure),
    medianLagDays: num(s.median_lag),
    maxLagDays: num(s.max_lag),
    // ⚠️ THE STOCK ACT'S OWN DEADLINE IS 45 DAYS, AND THESE ARE TWO DIFFERENT COUNTS. One periodic
    // transaction report lists every trade in its period under a single disclosure date, so the
    // number of late TRANSACTIONS and the number of late FILINGS differ by a factor of hundreds —
    // measured, one member has 701 transactions past the deadline sitting on a handful of reports
    // covering one week of March. Publishing the first as "701 late disclosures" would be a far
    // stronger claim about a named person than the record supports. Both are published, each named
    // for exactly what it counts, with the deadline stated beside them.
    lateTransactions: num(s.late_transactions),
    lateFilings: num(s.late_filings),
    // How many rows carry a disclosure date earlier than their own transaction date. The page says
    // so rather than printing an impossible gap.
    dateConflicts: num(s.date_conflicts),
    // The reported range of the whole matching set, as a RANGE. Never summed to a point estimate.
    volumeMin: num(s.volume_min),
    volumeMax: num(s.volume_max),
    recent: rows,
    recentLockedCount: num(raw.recentLockedCount) || 0,
    topTickers: top,
    verified: !!(name && trades >= MIN_MEMBER_TRADES && rows.length && (rows[0].transacted || rows[0].disclosed)),
  };
}

/** The dated answer a member profile opens with. */
export function memberSummary(v) {
  if (!v || !v.verified) return [];
  const out = [];
  const where = [v.party, v.state].filter(Boolean).join('-');

  out.push(`${v.title ? `${v.title} ${withoutHonorific(v.name)}` : v.name}${where ? ` (${where})` : ''} discloses stock`
    + ` transactions under the Stock Act${v.chamberBody ? `, as a member of ${v.chamberBody}` : ''}.`
    + ` We hold ${plural(v.trades, 'reported transaction', 'reported transactions')}`
    + `${v.tickers ? ` across ${plural(v.tickers, 'security', 'securities')}` : ''}`
    + `${v.firstTransacted && v.lastTransacted ? `, transacted between ${dayLong(v.firstTransacted)} and ${dayLong(v.lastTransacted)}` : ''}.`);

  if (v.buys !== null || v.sells !== null) {
    const parts = [
      v.buys ? plural(v.buys, 'purchase', 'purchases') : null,
      v.sells ? plural(v.sells, 'sale', 'sales') : null,
    ].filter(Boolean);
    const other = Math.max(0, v.trades - (v.buys || 0) - (v.sells || 0));
    if (other) parts.push(`${plural(other, 'other transaction', 'other transactions')} (exchanges and transfers)`);
    if (parts.length) out.push(`Those break down as ${oxford(parts)}.`);
  }

  // ⚠️ A RANGE, PRESENTED AS A RANGE. Summing the bands gives a floor and a ceiling and nothing in
  // between; the midpoint column in our table is never rendered as an amount.
  if (v.volumeMin !== null && v.volumeMax !== null && v.volumeMax > 0) {
    out.push(`The Stock Act requires an amount band rather than an exact figure, so the reported`
      + ` total can only be given as a range: between ${money(v.volumeMin)} and ${money(v.volumeMax)}`
      + ` across all ${count(v.trades)} transactions.`);
  }

  if (v.lastDisclosed) {
    out.push(`The most recent disclosure we hold was filed on ${dayLong(v.lastDisclosed)}`
      + `${v.recent[0]?.transacted ? `, covering a transaction dated ${dayLong(v.recent[0].transacted)}` : ''}.`);
  }

  if (v.medianLagDays !== null) {
    out.push(`The median gap between a transaction and its disclosure is`
      + ` ${plural(v.medianLagDays, 'day', 'days')}`
      + `${v.maxLagDays !== null ? `, and the longest in this set is ${plural(v.maxLagDays, 'day', 'days')}` : ''}.`
      + ` The Stock Act sets a 45-day deadline for reporting a transaction.`);
    // ⚠️ TRANSACTIONS AND FILINGS, COUNTED SEPARATELY AND NAMED SEPARATELY. See the note on
    // lateTransactions in buildMemberView: one report covers many trades, so these two numbers are
    // not interchangeable and the larger one is not a count of late filings.
    if (v.lateTransactions) {
      out.push(`${plural(v.lateTransactions, 'of these transactions was', 'of these transactions were')}`
        + ` disclosed more than 45 days after the transaction date`
        + `${v.lateFilings ? `, across ${plural(v.lateFilings, 'filing', 'separate filings')}` : ''}`
        + `. A single periodic transaction report covers every trade in its period, so one late`
        + ` report can account for many late transactions.`);
    }
  }
  if (v.dateConflicts) {
    out.push(`${plural(v.dateConflicts, 'disclosure in this set carries', 'disclosures in this set carry')}`
      + ` a filing date earlier than the transaction it reports. Both dates are shown as filed and`
      + ` no gap is calculated for those rows.`);
  }

  if (v.topTickers.length) {
    const names = v.topTickers.slice(0, 5)
      .map((t) => `${t.ticker} (${plural(t.trades, 'transaction', 'transactions')})`);
    out.push(`The securities appearing most often in these disclosures are ${oxford(names)}.`);
  }
  return out;
}

/** What a reader must understand about a STOCK Act disclosure. */
export function memberLimits(v) {
  if (!v || !v.verified) return [];
  const out = [
    'The Stock Act requires members of Congress to report a transaction within 45 days, in an amount'
    + ' band rather than an exact figure. Every amount on this page is the band the member reported;'
    + ' no exact value exists in the public filing.',
    'A transaction date and a disclosure date are different dates, and they can be weeks apart. Both'
    + ' are shown for every row, and the gap between them is the member\'s own filing lag.',
    'Disclosures cover accounts held by the member, their spouse and their dependent children. Where'
    + ' a filing names the owner as someone other than the member, this page says so on the row.',
  ];
  if (v.recentLockedCount) {
    out.push(`This page shows the ${v.recent.length} most recent of ${count(v.trades)} transactions.`
      + ` The remaining ${count(v.recentLockedCount)} are available with a free account; the totals`
      + ' above are computed over all of them.');
  }
  out.push('A disclosed transaction is not evidence of wrongdoing, and many are made by a managed'
    + ' account or a blind trust without the member\'s involvement. Nothing here is a trading signal.');
  out.push('Our coverage begins with the earliest disclosure we have ingested for this member, shown'
    + ' above. An earlier transaction may exist in the official record without appearing here.');
  return out;
}

/** Internal research reachable from a member profile. */
export function memberRelated(v) {
  if (!v) return [];
  const out = [{ href: '/politicians', label: 'All congressional trading disclosures' }];
  for (const t of (v.topTickers || []).slice(0, 6)) {
    if (!t.href) continue;
    out.push({ href: t.href, label: `${t.ticker} research, insider and congressional activity`, ticker: t.ticker });
  }
  out.push({ href: '/insiders', label: 'Form 4 insider transactions' });
  out.push({ href: '/consensus', label: 'Where congressional disclosure agrees with other evidence' });
  return out;
}

/** The official chamber source for a member's filings — the primary record, not our copy. */
export function memberSourceUrl(v) {
  if (!v) return null;
  const row = (v.recent || []).find((r) => r.sourceUrl);
  if (!row) return null;
  return /efdsearch\.senate\.gov/.test(row.sourceUrl)
    ? 'https://efdsearch.senate.gov/search/'
    : 'https://disclosures-clerk.house.gov/PublicDisclosure';
}
