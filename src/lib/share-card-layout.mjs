// ── THE SHARE CARD'S GEOMETRY AND PALETTE, AS DATA ─────────────────────────
//
// Separated from the drawing code because canvas cannot be exercised in plain Node, and because
// every number here is a decision somebody will want to check: a 1080x1350 frame, where the
// headline sits, how many rows fit, what the brand's greens actually are.
//
// ⚠️ THE PALETTE IS LITERAL HEX, AND THE APP'S IS NOT. lib/cp-tokens.mjs defines every colour as
// `var(--cp-green,#1E5C38)` so the site themes from one place — and a CSS variable is meaningless
// to a canvas 2D context, which would silently paint transparent black. Reading the computed value
// instead would be worse than useless: a reader in dark mode would export a DARK card, so the same
// day's activity would reach Instagram in two different liveries depending on who pressed the
// button. A brand graphic is not a themed surface. These values are the LIGHT theme's, which is
// the brand's, copied deliberately and kept in step by verify-insider-share-card.
export const CARD = Object.freeze({
  // Instagram portrait. Also what Facebook renders at full width in-feed, and X crops to a 16:9
  // preview from the TOP, which is why nothing below the headline block is load-bearing.
  W: 1080,
  H: 1350,
  pad: 64,

  // Brand, from cp-tokens' light values.
  navBg: '#1E5C38',       // the header and footer band, and the brand green
  green: '#1E5C38',
  greenMid: '#2A7848',
  greenOnDark: '#5AB87A', // the wordmark's "Pit" on the dark band
  greenLight: '#E8F5EE',
  greenBorder: '#A8CEB8',
  bg: '#F5F6F3',
  white: '#FFFFFF',
  ink: '#0C1410',
  text: '#1A2018',
  muted: '#5A6458',
  dim: '#8A9088',
  border: '#E0E2DC',
  red: '#A83030',
  redLight: '#FAEAEA',
  gold: '#7A5818',

  // Fonts as loaded by the root layout's Google Fonts stylesheet. Cormorant Garamond carries the
  // wordmark (italic 700 is the "Pit" half, and the stylesheet does request 1,700); DM Sans
  // everything else.
  serif: "'Cormorant Garamond', Georgia, serif",
  sans: "'DM Sans', system-ui, sans-serif",

  headerH: 196,
  footerH: 150,
});

/**
 * Vertical anchors, so the drawing code never adds up magic numbers inline.
 *
 * ⚠️ THESE NUMBERS WERE WRONG AND ONLY THE IMAGE SHOWED IT. The first version gave each row 96px
 * and started the lists at 744, which fits five rows on a one-sided card and 636px of content into
 * 428px on the two-sided one. Rendered against production, the combined card drew its last two
 * sales THROUGH the disclosure note and then through the footer band. Every unit assertion passed:
 * the arithmetic was self-consistent and the geometry was never compared with the frame. The
 * section-fitting rule below is derived from these anchors for that reason, and the suite now
 * asserts that what listPlan asks for actually fits.
 */
export const Y = Object.freeze({
  wordmark: 112,
  kicker: 144,
  headline: 268,
  dateLine: 314,
  summary: 358,
  summaryLine: 34,
  stats: 432,
  statsH: 150,
  listHead: 616,
  listTop: 656,
  // A two-line row: identity and value on the first, person and dates on the second. The first
  // version gave each row three lines and 96px, which is what put the content over the edge.
  rowH: 64,
  sectionHead: 44,
  sectionGap: 16,
  note: 1090,
  noteLine: 25,
});

/** The vertical space the top lists may occupy, between the list head and the disclosure note. */
export const listSpace = () => Y.note - 24 - Y.listTop;

/**
 * How many rows fit, given how many SECTIONS share the space.
 *
 * ⚠️ COMPUTED FROM THE FRAME, NEVER TYPED. Each section costs a heading and a gap before its first
 * row, so two sections do not get half of what one gets — they get half of what is left after
 * twice the chrome. A hardcoded 3-per-side is exactly the number that overflowed.
 */
export function rowsPerSection(sections = 1, rowH = Y.rowH) {
  const chrome = sections * (Y.sectionHead + Y.sectionGap);
  const per = (listSpace() - chrome) / Math.max(1, sections);
  return Math.max(1, Math.floor(per / rowH));
}

/** How many rows a single-sided card shows. */
export const maxRows = (rowH = Y.rowH) => rowsPerSection(1, rowH);

/**
 * Split a day's figures into the stat tiles a given card kind shows.
 *
 * ⚠️ A TILE WITH NO FIGURE STILL SHOWS, AND SAYS SO. Dropping the Sales tile from a buys-and-sells
 * card because the sell total could not be reconciled would make the card claim the day held no
 * selling. The tile renders with an em dash and its line count, which is the true statement:
 * we know how many sales were reported and we cannot stand behind a dollar figure for them.
 */
export function statTiles(d, kind) {
  const b = d?.buys || {}, s = d?.sells || {};
  const buy = { label: 'PURCHASES', lines: b.lines || 0, value: b.reconciledValue ?? null,
    priced: b.reconciledLines || 0, tone: 'green' };
  const sell = { label: 'SALES', lines: s.lines || 0, value: s.reconciledValue ?? null,
    priced: s.reconciledLines || 0, tone: 'red' };
  if (kind === 'buys') return [buy];
  if (kind === 'sells') return [sell];
  return [buy, sell];
}

/**
 * Which top list a kind leads with, and how many rows each gets.
 *
 * ⚠️ THE TWO-SIDED CARD GETS FEWER ROWS PER SIDE, AND THE NUMBER IS DERIVED. A combined card has
 * to pay for two headings and show two subjects in the space one subject had; asking for the same
 * three each is what drew the last sales through the footer. Fewer rows, both sides present, and
 * the totals above them are the whole day either way.
 */
export function listPlan(kind, max = DAILY_TOP_N) {
  if (kind === 'buys') return [{ side: 'buys', title: 'LARGEST REPORTED PURCHASES', rows: Math.min(max, rowsPerSection(1)) }];
  if (kind === 'sells') return [{ side: 'sells', title: 'LARGEST REPORTED SALES', rows: Math.min(max, rowsPerSection(1)) }];
  const n = Math.min(max, rowsPerSection(2));
  return [
    { side: 'buys', title: 'LARGEST REPORTED PURCHASES', rows: n },
    { side: 'sells', title: 'LARGEST REPORTED SALES', rows: n },
  ];
}

/** The top-list length the server query produces; a card can show this many at most. */
export const DAILY_TOP_N = 5;

/** The height a plan actually occupies, so the suite can prove it clears the notes. */
export const planHeight = (plan) => plan.reduce(
  (h, s) => h + Y.sectionHead + Y.sectionGap + s.rows * Y.rowH, 0,
);

/**
 * The disclosure line a card must carry, built from the payload.
 *
 * ⚠️ IT IS NOT BOILERPLATE AND IT IS NOT OPTIONAL. Three facts about these figures cannot be seen
 * in them: that only lines whose price corroborates against the licensed session close are summed,
 * that identical duplicate lines were collapsed, and that a Free account's day stops at the
 * previous session close. Each sentence appears only when it is true of THIS day, so the card never
 * carries a caveat about something that did not happen.
 */
export function cardNotes(d, kind) {
  const out = [];
  const b = d?.buys || {}, s = d?.sells || {};
  const refused = (kind === 'sells' ? 0 : (b.irreconcilableLines || 0) + (b.unpricedLines || 0))
                + (kind === 'buys' ? 0 : (s.irreconcilableLines || 0) + (s.unpricedLines || 0));
  out.push('Totals cover only transaction lines whose price reconciles against the licensed session close.');
  if (refused > 0) {
    out.push(`${refused} further line${refused === 1 ? '' : 's'} carried no usable price and ${refused === 1 ? 'is' : 'are'} excluded from the totals.`);
  }
  if (d?.collapsedLines > 0) {
    out.push(`${d.collapsedLines} duplicate line${d.collapsedLines === 1 ? '' : 's'} counted once.`);
  }
  if (d?.withheld > 0) {
    // The verb agrees with the count, like the sentences above it — the caption shipped
    // "393 … lines filed that day is available" to production before this was noticed.
    out.push(`${d.withheld} further line${d.withheld === 1 ? ' is' : 's are'} available on CatalystPit Pro.`);
  }
  return out;
}

/** A person or entity name shortened without losing who it is. */
export function shortName(s, max = 28) {
  const t = String(s || '').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}

/**
 * A title reduced to the role a reader needs.
 *
 * ⚠️ THE ROLE IS ON EVERY ROW BECAUSE THE BIGGEST LINES ARE NOT OFFICERS. On a normal day the
 * largest reported sales belong to private-equity sponsors distributing stock — "TPG GP A, LLC",
 * "BSIV Hold 101, LP", "Refo SCSp" — and the largest purchase on 2026-12-04 was Ares Management,
 * a 10% owner. They are Section 16 insiders and their filings are the record, so they are not
 * filtered out; but a card that showed only names would read as though chief executives were
 * buying and selling at that scale. The role is how a reader tells the difference.
 */
export function shortRole(title, max = 22) {
  const t = String(title || '').trim();
  if (!t) return '';
  // Take the first comma-separated clause: "CEO, Co-Founder" -> "CEO".
  const first = t.split(/[,;]/)[0].trim();
  return shortName(first || t, max);
}
