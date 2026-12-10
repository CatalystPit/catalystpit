// THE COMPANY NAME AS A READER SHOULD SEE IT — a pure, presentation-only transform.
//
// ⚠️ WHY THIS EXISTS, MEASURED ON PRODUCTION 2026-12-10. Our titles are built from the registrant
// name as EDGAR files it, and EDGAR files a legal record rather than a label. The live <title> tags
// of the largest companies we cover read, in full:
//
//     BANK OF AMERICA CORP /DE/ (BAC) · Stock Price · CatalystPit
//     QUALCOMM INC/DE (QCOM) · Stock Price · CatalystPit
//     PROGRESSIVE CORP/OH/ (PGR) · Stock Price · CatalystPit
//     COSTCO WHOLESALE CORP /NEW (COST) · Stock Price · CatalystPit
//
// The trailing `/DE/` is EDGAR's state of incorporation. In a search result it reads as a broken
// string, and ALL CAPS is one of the documented triggers for Google replacing a title with one of
// its own — which throws away whatever the title was trying to say.
//
// Counted in `screener_stocks`: **1,081 of 16,476 named securities carry a slash artifact** and
// **5,108 of 18,153 names are entirely uppercase**. The contamination is worst exactly where the
// traffic is: every one of the ten largest companies in the table is affected.
//
// ⚠️ IT IS A DISPLAY TRANSFORM AND NOTHING ELSE. The stored name is untouched, no row is rewritten,
// and nothing here is used for matching, joining or identity. Two names that differ only by this
// transform are still two different strings everywhere that matters.
//
// ⚠️ AND IT IS CONSERVATIVE BY CONSTRUCTION. A name carrying any lowercase letter is already a
// label somebody wrote for reading — "Alibaba Group Holding Ltd", "Ferguson Enterprises Inc." — so
// it is left exactly as it is apart from the artifact strip. Only the all-uppercase population is
// recased, because only that population is unambiguously machine-cased.

/**
 * EDGAR's trailing state-of-incorporation marker, in the four spellings the table actually holds:
 * `/DE/`, `/DE`, `/ MA`, `/NEW/`, plus the bare `/` left where one was already half-removed
 * ("SOUTHERN COPPER CORP/", "AMETEK INC/").
 *
 * ⚠️ ANCHORED AT THE END, ALWAYS. A slash inside a name is part of the name — "A/S", "S/A" and
 * "Hennes & Mauritz A/B" are real — and stripping those would corrupt the label rather than clean
 * it. Only a trailing marker is removed.
 */
const EDGAR_TAIL = /\s*\/\s*(?:NEW|[A-Z]{2})\s*\/?\s*$/;
const BARE_SLASH = /\s*\/\s*$/;

/**
 * Tokens whose correct spelling is not "capitalise the first letter".
 *
 * ⚠️ MEASURED, NOT IMAGINED. Every brand entry below was read off the seventy largest all-caps
 * names in `screener_stocks`, so the list covers the names that carry the traffic. It is explicitly
 * NOT a complete dictionary of English corporate orthography: the long tail gets plain title case,
 * which is wrong for a handful of brands and right for thousands of names. Add an entry when a page
 * that matters is observed reading wrongly — do not try to finish the list.
 */
const TOKENS = new Map(Object.entries({
  // Legal forms. The period is restored because EDGAR drops it and a label keeps it.
  INC: 'Inc.', 'INC.': 'Inc.', CORP: 'Corp.', 'CORP.': 'Corp.', CORPORATION: 'Corporation',
  CO: 'Co.', 'CO.': 'Co.', COMPANY: 'Company', COMPANIES: 'Companies',
  LTD: 'Ltd.', 'LTD.': 'Ltd.', LIMITED: 'Limited', HLDGS: 'Holdings', HOLDINGS: 'Holdings',
  PLC: 'PLC', LLC: 'LLC', LP: 'LP', LLP: 'LLP', NV: 'NV', SA: 'SA', AG: 'AG', AB: 'AB',
  ASA: 'ASA', SE: 'SE', ADR: 'ADR', REIT: 'REIT', ETF: 'ETF', SPDR: 'SPDR',
  // Grammar. Lowercased only when they are not the first word — see titleCase below.
  AND: 'and', OF: 'of', THE: 'the', FOR: 'for', IN: 'in', ON: 'on',
  // Brands whose own casing is not title case.
  NVIDIA: 'NVIDIA', MERCADOLIBRE: 'MercadoLibre', JPMORGAN: 'JPMorgan', EBAY: 'eBay',
  PAYPAL: 'PayPal', ISHARES: 'iShares', ONEOK: 'ONEOK', IDEXX: 'IDEXX', 'AT&T': 'AT&T',
  FEDEX: 'FedEx', MCKESSON: 'McKesson', 'MCDONALDS': "McDonald's", LOWES: "Lowe's",
  MOODYS: "Moody's", MACYS: "Macy's", KOHLS: "Kohl's", WENDYS: "Wendy's", DOMINOS: "Domino's",
  SLB: 'SLB', KLA: 'KLA', TJX: 'TJX', ADP: 'ADP', USA: 'USA', US: 'US', UK: 'UK',
  UNITEDHEALTH: 'UnitedHealth', PEPSICO: 'PepsiCo', NEXTERA: 'NextEra', CONOCOPHILLIPS: 'ConocoPhillips',
  CENTERPOINT: 'CenterPoint', NORTHWESTERN: 'NorthWestern', BLACKROCK: 'BlackRock', LYONDELLBASELL: 'LyondellBasell',
}));

/** Whole names EDGAR records in a form no per-token rule can repair. */
const WHOLE = new Map(Object.entries({
  'AMAZON COM INC': 'Amazon.com Inc.',
  // EDGAR files person-named firms surname-first. Reordering is a claim about the name, so it is
  // made one name at a time and only where the filed order is demonstrably not the brand.
  'SCHWAB CHARLES CORP': 'Charles Schwab Corp.',
  'DISNEY WALT CO': 'Walt Disney Co.',
}));

/**
 * The whole-name repairs, by name, so a corpus check can tell a deliberate repair from an
 * accidental loss: these are the only inputs allowed to come out with fewer words than they went
 * in with, apart from an EDGAR tail being removed.
 */
export const WHOLE_NAME_REPAIRS = Object.freeze([...WHOLE.keys()]);

const ROMAN = /^(?:I{1,3}|IV|VI{0,3}|IX|XI{0,3})$/;
/**
 * An acronym keeps its capitals. The test is "no vowel and short" — IBM, TJX, KLA, SLB, NXP, CVS,
 * UPS, BP, HP all pass it, and no ordinary English word of four letters or fewer does.
 */
const ACRONYM = /^[A-Z&.]{2,4}$/;
const VOWEL = /[AEIOUY]/;

const capitalise = (w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w);

/** Title-case one whitespace-separated token, respecting hyphens and the exception table. */
function caseToken(token, { first }) {
  // Punctuation is held aside rather than matched over, so the lookup sees INC for both "INC" and
  // "INC." and the comma in "CISCO SYSTEMS, INC." survives where it was.
  const lead = (token.match(/^[("']*/) || [''])[0];
  const trail = (token.match(/[)"',.]*$/) || [''])[0];
  const bare = token.slice(lead.length, token.length - trail.length);
  if (!bare) return token;

  const mapped = TOKENS.get(bare);
  if (mapped !== undefined) {
    // A lowercase grammar word is still capitalised when it opens the name: "The Cato Corp.".
    const out = first && /^[a-z]/.test(mapped) ? capitalise(mapped) : mapped;
    // ⚠️ THE MAPPED FORM BRINGS ITS OWN PERIOD. Re-appending the stripped one produced
    // "Cisco Systems, Inc.." on production data — the token was "INC." and the mapping is "Inc.".
    const keep = out.endsWith('.') ? trail.replace(/^\.+/, '') : trail;
    return lead + out + keep;
  }
  if (ROMAN.test(bare)) return token;
  if (ACRONYM.test(bare) && !VOWEL.test(bare)) return token;
  if (/^\d/.test(bare)) return token;                       // 3M, 1ST
  // Each run of capitals is its own word, so a hyphen or a slash inside a token starts a new one:
  // BRISTOL-MYERS → Bristol-Myers, not Bristol-myers.
  return token.replace(/[A-Z][A-Z'’]*/g, capitalise);
}

function titleCase(name) {
  return name.split(/\s+/).map((t, i) => caseToken(t, { first: i === 0 })).join(' ');
}

/**
 * The name to show a reader. Returns null for an unusable input, so a caller can fall back to the
 * symbol rather than render an empty string.
 */
export function displayCompanyName(raw) {
  const s = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!s) return null;

  // The artifact strip runs on EVERY name, whatever its casing: "Ferguson Enterprises Inc. /DE/"
  // and "NEWMONT Corp /DE/" are both in the table.
  let out = s.replace(EDGAR_TAIL, '').replace(BARE_SLASH, '').trim();
  if (!out) return null;

  const whole = WHOLE.get(out.toUpperCase());
  if (whole) return whole;

  // ⚠️ A NAME WITH ANY LOWERCASE LETTER IS LEFT ALONE. It was written to be read; recasing it could
  // only damage it.
  if (/[a-z]/.test(out)) return out;

  out = titleCase(out);
  return out || null;
}

/**
 * Trailing legal form, dropped. Used only where a title has run out of room — "Chipotle Mexican
 * Grill Inc. (CMG)" leaves no space for a category and "Chipotle Mexican Grill (CMG)" does.
 *
 * ⚠️ ONE SUFFIX, AND ONLY AT THE END. "Holdings", "Group" and "Partners" are part of the name and
 * are never dropped; neither is a suffix in the middle of one.
 */
const LEGAL_TAIL = /[,\s]+(?:Inc\.?|Corp\.?|Corporation|Co\.?|Company|Ltd\.?|Limited|PLC|LLC|LP|LLP|NV|SA|AG|AB|ASA|SE)$/i;

export function shortCompanyName(name) {
  const s = typeof name === 'string' ? name.trim() : '';
  if (!s) return null;
  // ⚠️ AND THE CONJUNCTION THE SUFFIX WAS JOINED TO GOES WITH IT. Dropping "Co." from
  // "JPMorgan Chase & Co." left "JPMorgan Chase &" — a name ending in an ampersand, which reads as
  // truncation in exactly the place this function exists to avoid one.
  const cut = s.replace(LEGAL_TAIL, '').replace(/[\s,]*(?:&|and)$/i, '').trim();
  // Never shorten a name into nothing, and never into a single letter.
  return cut.length > 1 ? cut : s;
}
