// ── HOUSE STYLE FOR EVERY GENERATED CAPTION ────────────────────────────────
//
// One rule set, applied by the insider card, the chart card and every platform shaping step, so a
// caption reads like a financial desk wrote it rather than like a machine produced it.
//
// ── ⚠️ NO EM DASHES, NO EN DASHES ──────────────────────────────────────────
//
// The tell is the long dash. "INSIDER SELLS — filed with the SEC on Friday, 4 December 2026" is
// recognisably generated text, and a reader who notices that stops trusting the figures beside it.
// Colons, commas and full stops carry the same structure and read as ordinary writing:
//
//   INSIDER SELLS: Filed with the SEC on Friday, December 4, 2026
//   $2.02M TDY: Smith Michael T (Director)
//
// Ordinary hyphens are untouched — they belong in dates, tickers (BRK-B) and hyphenated names.
//
// ⚠️ THE GENERATORS WRITE IT CORRECTLY AND cleanCaption IS THE NET. Fixing only the call sites
// would last until the next sentence somebody adds, which is why this is a rule rather than an
// edit: every caption leaves through captionFor, and captionFor runs this.
//
// Pure: no DOM, no imports.

/** U+2014 EM DASH and U+2013 EN DASH. The two that must never reach a caption. */
export const LONG_DASHES = '—–';

const LONG_DASH_CLASS = `[${LONG_DASHES}]`;

/**
 * Replace the long dashes with punctuation that means the same thing.
 *
 * ⚠️ SPACED AND UNSPACED DASHES ARE DIFFERENT PUNCTUATION MARKS. " — " joins two clauses, so it
 * becomes a comma; an unspaced one is almost always a range or a compound, so it becomes a hyphen.
 * Collapsing both to one replacement produced "3 Dec, 4 Dec" for a date range.
 */
export function stripLongDashes(text) {
  return String(text ?? '')
    .replace(new RegExp(`\\s*${LONG_DASH_CLASS}\\s*(?=\\n)`, 'g'), '')   // trailing on a line: drop
    .replace(new RegExp(`\\s+${LONG_DASH_CLASS}\\s+`, 'g'), ', ')        // clause joiner: comma
    .replace(new RegExp(LONG_DASH_CLASS, 'g'), '-');                     // range or compound: hyphen
}

/** True when a string still carries one. Used by the guard and by the suite. */
export const hasLongDash = (text) => new RegExp(LONG_DASH_CLASS).test(String(text ?? ''));

/**
 * The final pass every caption goes through.
 *
 * Also tidies what the dash removal leaves behind: doubled commas, a comma before a full stop,
 * trailing spaces, and more than one blank line.
 */
export function cleanCaption(text) {
  return stripLongDashes(text)
    .replace(/,\s*,/g, ',')
    .replace(/,\s*\./g, '.')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * yyyy-mm-dd → "Friday, December 4, 2026".
 *
 * ⚠️ THE AMERICAN ORDER, IN A CAPTION, FOR AN AMERICAN MARKET. The cards render "4 December 2026"
 * and keep doing so — they are graphics and are not being changed — but a post about SEC filings
 * reads to its audience in the order that audience writes dates.
 *
 * ⚠️ PARSED AT UTC NOON, for the reason insider-daily.mjs records: new Date('2026-12-04') is
 * midnight UTC, which is the evening of the 3rd in New York, so a naive parse dates every caption
 * one day early.
 */
export function captionDate(iso, { weekday = true } = {}) {
  const s = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', ...(weekday ? { weekday: 'long' } : {}),
    month: 'long', day: 'numeric', year: 'numeric',
  }).format(new Date(`${s}T12:00:00Z`));
}

/**
 * Tokens that stay exactly as filed, because they are not words.
 *
 * Entity suffixes and generational markers. Anything here is left alone whatever its case.
 */
const KEEP_EXACT = new Set([
  'II', 'III', 'IV', 'V', 'VI', 'VII',          // generational numerals, not words
  'MD', 'PHD', 'CPA', 'CFA',                    // post-nominals
]);

/**
 * Words that mean the filer is an ENTITY rather than a person.
 *
 * Entity suffixes, and the nouns that only appear in firm names. Checked against the whole string,
 * not token by token.
 */
const ENTITY_MARKERS = /\b(LLC|L\.L\.C|LP|L\.P|LLLP|LLP|PLC|INC|CORP|CO|LTD|LIMITED|TRUST|FUND|FUNDS|PARTNERS|PARTNERSHIP|HOLDINGS?|CAPITAL|MANAGEMENT|ADVISORS?|ADVISERS?|GROUP|VENTURES?|ASSOCIATES|GMBH|S\.A|SA|N\.V|NV|AG|AB|ASA|PTE|PTY|BANK|BANCORP|SCSP|S\.A\.R\.L)\b/i;

const lowerFirstUpper = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/**
 * A filed name, cased for reading.
 *
 * SEC filings carry a reporting PERSON in capitals — "SMITH MICHAEL T", "CAMPANELLI JOSEPH P" —
 * which in a caption reads as shouting. Those are lowered. Everything else is left exactly as
 * filed.
 *
 * ⚠️ AN ENTITY'S NAME IS NEVER RECASED, AND THAT IS A DELIBERATE TRADE. There is no reliable way
 * to tell an acronym from a short surname: "TPG" and "GP" must stay capitals while "ARES" and
 * "SAM" should not, and they are the same shape. A length threshold was tried and produced both
 * "Tpg Gp A, LLC" and "Walton SAM JR" depending on where it was set. So the question asked is the
 * one that can actually be answered — does this name carry an entity marker (LLC, LP, Capital,
 * Holdings, Partners, Bank…)? — and an institution keeps the name the SEC has on file. The cost
 * is that "ARES MANAGEMENT LLC" stays in capitals in a caption, which is at least what the filing
 * says; mangling a firm's name every single day is the worse of the two errors.
 *
 * ⚠️ AND A NAME THAT IS ALREADY MIXED CASE IS NEVER TOUCHED. "Cannon-Brookes Michael" and
 * "Japan Post Holdings Co., Ltd." arrive correctly cased and must leave that way — only ALL-CAPS
 * tokens are candidates at all.
 */
export function captionName(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (ENTITY_MARKERS.test(s)) return s;
  return s.split(/(\s+)/).map((tok) => {
    if (/^\s+$/.test(tok) || !tok) return tok;
    // Split a hyphenated or apostrophised token so each part is judged on its own.
    return tok.split(/([-'’])/).map((part) => {
      if (!/^[A-Z][A-Z.]*$/.test(part)) return part;        // not an all-caps word: leave it
      const bare = part.replace(/[.,]+$/, '');
      const trail = part.slice(bare.length);
      if (KEEP_EXACT.has(bare)) return part;
      if (bare.replace(/\./g, '').length < 2) return part;  // a middle initial stays an initial
      return lowerFirstUpper(bare) + trail;
    }).join('');
  }).join('');
}

/**
 * "$2.02M TDY: Smith Michael T (Director)" — one line of a largest-transactions list.
 *
 * ⚠️ THE COLON REPLACES THE DASH AND THE ROLE KEEPS ITS BRACKETS. Figure, ticker, who, what they
 * are: the order a market report uses, with nothing added to it.
 */
export function captionTransaction({ value, ticker, name, role }) {
  const who = captionName(name);
  const bits = [value, ticker].filter(Boolean).join(' ');
  if (!who) return bits;
  return `${bits}: ${who}${role ? ` (${captionName(role)})` : ''}`;
}
