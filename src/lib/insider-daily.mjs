// ── DAILY INSIDER ACTIVITY: THE RULES ─────────────────────
//
// Pure, so the day arithmetic, the dollar formatting and the caption text can be tested without a
// database, a browser or a React tree. The SQL half lives in insider-queries.mjs
// (insiderDailyActivity); the drawing half in components/InsiderShareCard.jsx. Both import from
// here so there is one definition of what "today" means and one of how a figure is written.
//
// ── ⚠️ FIVE THINGS MEASURED BEFORE ANY OF THIS WAS WRITTEN ─────────────────
//
// 1. "TODAY" IS OFTEN EMPTY, AND THAT IS CORRECT. Measured 2026-12-06 (a Sunday): the ET calendar
//    date is 2026-12-06 and the newest filing_date in the table is 2026-12-04. EDGAR does not
//    accept filings at the weekend, so Today and Yesterday both hold nothing and the honest answer
//    is to say so and name the latest day that does. Relabelling Friday's filings as "today's"
//    would be the easy lie here, so DAY_MODES.latest is a SEPARATE mode with its own label rather
//    than a fallback that silently rewrites the one the reader picked.
//
// 2. current_date IS NOT THE EASTERN DATE. The database runs UTC: between 19:00 and 23:59 ET every
//    day, `current_date` is already tomorrow. Every day boundary here is
//    `(now() at time zone 'America/New_York')::date`, and the client computes its labels with
//    Intl in the same zone — see etToday below.
//
// 3. THE FREE END-OF-DAY CUTOFF HIDES MOST OF THE NEWEST FILING DAY, BECAUSE OF WHEN FORM 4s
//    ARRIVE. On filing_date 2026-12-04 there are 473 open-market transaction lines; 79 of them
//    were ingested before that session's 16:00 ET close, which is the instant eodCutoffIso() binds
//    a Free or anonymous caller to. The rest arrived between 16:00 and 21:46 ET, because a Form 4
//    is due two business days after the trade and filers submit after the bell. So a Free caller
//    asking for the latest filing day is looking at ~17% of it. That is not a bug to route around
//    — the gate is the product — but a total presented without it is a false total, so the payload
//    carries `withheld` and the UI says the number out loud.
//
// 4. THE BAD DOLLARS CAN OUTWEIGH THE GOOD ONES. On 2026-12-04, open-market BUY lines whose
//    price_per_share reconciles against the licensed close total $21,684,864 across 87 lines.
//    Two lines that FAIL that check claim $31,441,167 between them — more than the other 87
//    combined — and seven more carry no usable price while still claiming $2,888,013. A naive
//    "today's insider buying = $56.0M" would therefore be 61% composed of figures our own
//    price-sanity rule rejects. Only reconciled lines are summed; the rest are counted and
//    disclosed. See insider-price-sanity.mjs for the five ways price_per_share is wrong.
//
// 5. ONE TRANSACTION CAN ARRIVE AS TWO FILINGS. Claritev (CTEV) on 2026-12-04 holds two Form 4s
//    from "ARES MANAGEMENT LLC", accessions 0001104659-26-134821 and -134824, ingested 61 seconds
//    apart, each reporting 200,000 shares at $4,100,000 on 2026-12-02. Affiliated entities report
//    the same underlying shares separately, and owner_cik is NULL on both so it cannot arbitrate.
//    Over the last 30 days: 82 such groups, 92 surplus lines. Summing them would double-count the
//    money and showing them would look like a rendering bug, so an identical
//    (action, ticker, insider, transaction date, shares, value) quintuple collapses to one line
//    and the number collapsed is published.
//
// ⚠️ AND NONE OF THIS EXCLUDES 10% OWNERS. The largest lines on a normal day belong to private
// equity sponsors distributing — TPG, Ares, Saba, "BSIV Hold 101, LP" — and they are Section 16
// insiders whose filings are the real record. Dropping them would be a silent editorial filter on
// a page that claims to show the day. Each line carries its ROLE instead, so a reader can tell a
// sponsor unwinding from a chief executive buying.

// ⚠️ THE ONE IMPORT, AND IT IS THE HOUSE STYLE. caption-style.mjs is itself pure and
// import-free, so this module stays testable without a database, a browser or a React tree —
// and the dash rule lives in one place rather than in every sentence that could reintroduce it.
import { captionDate, captionTransaction, cleanCaption } from './caption-style.mjs';

/** The three daily modes, in the order they appear in the UI. */
export const DAY_MODES = Object.freeze(['today', 'yesterday', 'latest']);

export const DAY_MODE_LABEL = Object.freeze({
  today: 'Today',
  yesterday: 'Yesterday',
  latest: 'Latest filing day',
});

/** The three shareable cuts of a day. */
export const SHARE_KINDS = Object.freeze(['buys', 'sells', 'both']);

export const SHARE_KIND_LABEL = Object.freeze({
  buys: 'Insider Buys',
  sells: 'Insider Sells',
  both: 'Insider Buy & Sell Activity',
});

/**
 * ⚠️ THE DEFAULT DATE BASIS FOR A DAILY VIEW IS **FILED**, AND THE ROOM'S DEFAULT IS TRADED.
 *
 * A Form 4 is due two business days after the transaction, so "today" by TRANSACTION date is a
 * set that mostly has not been filed yet and will keep growing for two more days — on 2026-12-04,
 * of 473 lines filed that day only a minority were traded that day. A reader asking "what was
 * disclosed today" is asking about the filing date, and a daily post that moves after publication
 * is worse than no post. So selecting a day switches the basis to Filed; flipping it back to
 * Traded is one click and is a different, legitimate question.
 */
export const DAILY_DEFAULT_BASIS = 'filing';

export const DATE_BASIS_LABEL = Object.freeze({ filing: 'Filed', trade: 'Traded' });

/** ISO yyyy-mm-dd for a Date, in a named zone. No dependency, no drift from the SQL side. */
export function zonedDateIso(d = new Date(), timeZone = 'America/New_York') {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
  return `${p.year}-${p.month}-${p.day}`;
}

/** Today in New York, as the database computes it. */
export const etToday = (now = new Date()) => zonedDateIso(now);

/** The ET wall clock, for "as of" lines. 24-hour, because a card is read without context. */
export function etClock(d = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
}

/**
 * yyyy-mm-dd → "Friday 4 December 2026".
 *
 * ⚠️ PARSED AS UTC NOON, NEVER AS A LOCAL DATE. `new Date('2026-12-04')` is midnight UTC, which in
 * New York is 19:00 on 2026-12-03 — so a naive toLocaleDateString renders every day one day early
 * for every reader west of Greenwich. Noon has no such edge in any zone this site serves.
 */
export function dayLabel(iso, { weekday = true } = {}) {
  const s = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(`${s}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', ...(weekday ? { weekday: 'long' } : {}),
    day: 'numeric', month: 'long', year: 'numeric',
  }).format(d);
}

/** "4 Dec 2026" — the compact form, for a card where space is the constraint. */
export function dayLabelShort(iso) {
  const s = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date(`${s}T12:00:00Z`));
}

/**
 * A dollar figure, or an em dash.
 *
 * ⚠️ null AND 0 ARE DIFFERENT ANSWERS AND MUST NEVER RENDER THE SAME. null means "we hold no
 * figure we can stand behind for this" — every line unpriced, or every line failing the
 * reconciliation check. 0 would be a claim that insiders bought nothing, which is a statement
 * about the market rather than about our data. This is the same rule the cluster and CEO/CFO
 * aggregates follow, and the cluster payload shipped a `0` for an unstatable total before it was.
 */
export function fmtUsd(v) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(a >= 1e10 ? 1 : 2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `${sign}$${Math.round(a / 1e3)}K`;
  return `${sign}$${Math.round(a).toLocaleString('en-US')}`;
}

/** A share count. Fractions survive: a DRIP or an ESPP line is genuinely 12.3456 shares. */
export function fmtShares(v) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  if (n > 0 && n < 1000 && !Number.isInteger(n)) {
    return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  return Math.round(n).toLocaleString('en-US');
}

/** Plural without a library and without "1 companies". */
export const plural = (n, one, many = `${one}s`) => `${Number(n || 0).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;

/**
 * THE HEADLINE A CARD CARRIES, derived from the payload rather than typed into the drawing code.
 *
 * ⚠️ IT NAMES THE DAY, NEVER "TODAY". A graphic outlives the moment it was made: posted on Monday,
 * a card reading "TODAY'S INSIDER BUYS" is false, and it is false in a way nobody can check from
 * the image. The date is in the headline block, every time, with the weekday — which is also how a
 * reader spots that a Monday card covers Friday's filings.
 */
export function shareHeadline(kind) {
  return (SHARE_KIND_LABEL[kind] || SHARE_KIND_LABEL.both).toUpperCase();
}

/**
 * The one-line finding, in words, from the day's figures. Used as the card's subtitle and as the
 * first line of the caption, so the picture and the text cannot disagree.
 *
 * Every branch states what is actually known:
 *   - a reconciled total when one exists;
 *   - the line and company counts, which are always knowable;
 *   - nothing at all about direction, magnitude or what it implies.
 */
export function shareSummary(d, kind) {
  if (!d || !d.day) return 'No filings available for this day.';
  const b = d.buys || {}, s = d.sells || {};
  const buyPart = `${plural(b.lines || 0, 'purchase')} by ${plural(b.insiders || 0, 'insider')} at ${plural(b.companies || 0, 'company', 'companies')}`;
  const sellPart = `${plural(s.lines || 0, 'sale')} by ${plural(s.insiders || 0, 'insider')} at ${plural(s.companies || 0, 'company', 'companies')}`;
  if (kind === 'buys') {
    if (!b.lines) return 'No open-market insider purchases were reported for this day.';
    return b.reconciledValue != null
      ? `${buyPart}, ${fmtUsd(b.reconciledValue)} across the lines whose price we can corroborate.`
      : `${buyPart}. No dollar total is published: no line's price could be corroborated.`;
  }
  if (kind === 'sells') {
    if (!s.lines) return 'No open-market insider sales were reported for this day.';
    return s.reconciledValue != null
      ? `${sellPart}, ${fmtUsd(s.reconciledValue)} across the lines whose price we can corroborate.`
      : `${sellPart}. No dollar total is published: no line's price could be corroborated.`;
  }
  if (!b.lines && !s.lines) return 'No open-market insider transactions were reported for this day.';
  return `${buyPart}; ${sellPart}.`;
}

/**
 * A READY-TO-POST CAPTION.
 *
 * ⚠️ IT CLAIMS ONLY WHAT THE PAYLOAD CONTAINS, and it is built from the same object the graphic is
 * drawn from, so a caption cannot quote a figure the image does not show. No ticker is presented
 * as a recommendation, nothing is forecast, no cashtags are stuffed: the tags are the two that
 * describe the content.
 *
 * ⚠️ AND IT SAYS WHICH DATE IT MEANS. "Filed" and "traded" are different days for most of this
 * data — see DAILY_DEFAULT_BASIS — so the caption names the basis in the same breath as the date.
 */
export function shareCaption(d, kind, url) {
  if (!d || !d.day) return '';
  const basis = d.dateField === 'filing' ? 'Filed with the SEC on' : 'Transacted on';
  const lines = [];
  // ⚠️ A COLON, NOT A LONG DASH. See lib/caption-style.mjs: the em dash is the tell that a machine
  // wrote the sentence, and a reader who notices it stops trusting the figures beside it.
  lines.push(`${shareHeadline(kind)}: ${basis} ${captionDate(d.day)}`);
  lines.push('');
  lines.push(shareSummary(d, kind));
  const top = kind === 'sells' ? (d.top?.sells || []) : (d.top?.buys || []);
  if (top.length) {
    lines.push('');
    lines.push(kind === 'sells' ? 'Largest reported sales:' : 'Largest reported purchases:');
    for (const t of top.slice(0, 5)) {
      // ⚠️ fmtUsd, NOT A HAND-ROLLED '$' + number, so a caption can never put a figure beside a
      // ticker that the graphic shows as unknown. captionTransaction does the punctuation and the
      // casing: SEC filings carry the reporting person in capitals, which reads as shouting.
      lines.push(`• ${captionTransaction({
        value: fmtUsd(t.value), ticker: t.ticker, name: t.executive, role: t.role,
      })}`);
    }
  }
  if (d.withheld > 0) {
    lines.push('');
    // ⚠️ THE VERB AGREES WITH THE COUNT. This read "…lines filed that day is available", which
    // production duly posted in a caption: "393 further transaction lines filed that day is
    // available on CatalystPit Pro". plural() gets the noun right and nothing was getting the verb.
    lines.push(`${plural(d.withheld, 'further transaction line')} filed that day ${d.withheld === 1 ? 'is' : 'are'} available on CatalystPit Pro. Free access ends at the previous session close.`);
  }
  lines.push('');
  lines.push('Source: SEC Form 4 filings. Dollar figures cover only lines whose price could be corroborated against the session close. Not investment advice.');
  if (url) { lines.push(''); lines.push(url); }
  return cleanCaption(lines.join('\n'));
}

/** The research URL a share should point at — the filtered view, reproducible by anyone. */
export function shareUrl(origin, { mode, kind, day, dateField }) {
  const base = `${String(origin || '').replace(/\/$/, '')}/insiders`;
  const q = new URLSearchParams();
  if (mode && DAY_MODES.includes(mode)) q.set('day', mode);
  else if (day) q.set('day', day);
  if (kind && SHARE_KINDS.includes(kind) && kind !== 'both') q.set('type', kind);
  if (dateField === 'trade') q.set('basis', 'trade');
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** A filename a human can find again in their Downloads folder. */
export function shareFilename(d, kind) {
  const day = String(d?.day || '').slice(0, 10) || 'latest';
  return `catalystpit-insider-${kind}-${day}.png`;
}
