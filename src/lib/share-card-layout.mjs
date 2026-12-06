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

/** Vertical anchors, so the drawing code never adds up magic numbers inline. */
export const Y = Object.freeze({
  wordmark: 118,
  kicker: 150,
  headline: 300,
  dateLine: 352,
  summary: 404,
  stats: 470,
  statsH: 170,
  listHead: 700,
  listTop: 744,
  rowH: 96,
  note: 1172,
});

/**
 * How many top rows fit between the list head and the disclosure note.
 *
 * ⚠️ COMPUTED, NOT TYPED. The row height and the note's position both moved twice while this was
 * being built, and a hardcoded 5 would have silently drawn the fifth row through the disclaimer.
 */
export const maxRows = (rowH = Y.rowH) => Math.max(1, Math.floor((Y.note - 24 - Y.listTop) / rowH));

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

/** Which top list a kind leads with, and whether it shows both. */
export function listPlan(kind) {
  if (kind === 'buys') return [{ side: 'buys', title: 'LARGEST REPORTED PURCHASES', rows: maxRows() }];
  if (kind === 'sells') return [{ side: 'sells', title: 'LARGEST REPORTED SALES', rows: maxRows() }];
  // Both: three of each, so neither side is represented by a single line.
  return [
    { side: 'buys', title: 'LARGEST REPORTED PURCHASES', rows: 3 },
    { side: 'sells', title: 'LARGEST REPORTED SALES', rows: 3 },
  ];
}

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
