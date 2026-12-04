// TWO SPELLINGS, ONE SECURITY — THE VERIFIED LIST, AND NOTHING INFERRED FROM A SPELLING.
//
// /ticker/BRK.B and /ticker/BRK-B were both HTTP 200, both self-canonical, both indexable, both
// titled "BERKSHIRE HATHAWAY INC". They are the same security reached two ways, and the research
// was split between them: the SEC-derived datasets land under the hyphen (SEC's own convention in
// Form 4, 8-K and Schedule 13D) while the market datasets land under the dot.
//
// ⚠️ THE HYPHEN IS NOT A SHARE CLASS AND THIS TABLE IS NOT A STRING RULE.
//
// Normalising every hyphen to a dot would be catastrophic. ANG-PD, ATH-PA, BHR-PD, CDR-PB, ICR-PA
// and CFTR-PRA are PREFERRED series; KCA-UN is units; ACHR.WS is warrants; GAB.RT is rights. Each
// is a separate security with its own price, its own dividend and its own claim on the company,
// and merging one into its common stock would publish one security's facts under another's name.
// None of them appears below, because none of them has a separator-variant we also hold.
//
// ⚠️ AND CIK WOULD NOT HAVE BEEN ENOUGH EITHER. CIK identifies the ISSUER, not the security:
// BRK.A and BRK.B share CIK 1067983 and are emphatically not the same thing. A CIK match is
// necessary and nowhere near sufficient.
//
// ── HOW EACH ROW WAS ESTABLISHED ────────────────────────────────────────────────────────────────
//
// Three independent authorities had to agree, and the audit refuses to emit a row unless they do:
//
//   1. THE OFFICIAL EXCHANGE SYMBOL DIRECTORY. The dot spelling appears in security_asset_type —
//      sourced from nasdaqtrader:symdir, the venues' own published symbol file — with an
//      instrument description. The hyphen spelling appears in it NOWHERE. The exchanges do not
//      list a security called "BRK-B"; they list "BRK.B — Berkshire Hathaway Inc. New Common
//      Stock". The hyphen form is an artefact of SEC filing text, not a listed instrument.
//   2. CUSIP, the security-level identifier. Every dot spelling resolves to one; no hyphen
//      spelling resolves to any.
//   3. PRICE, where both carry history. Across the six pairs holding candles under both spellings
//      — 2,395 overlapping sessions — there were ZERO disagreeing closes and a maximum difference
//      of 0. Price can only ever REFUTE an alias, never establish one, so it is the check and not
//      the basis.
//
// PHXE-P / PHXE.P is deliberately ABSENT. Phoenix Energy One, LLC appears in no symbol directory
// under either spelling, resolves to no CUSIP on either side, and has no price history to compare.
// The evidence to decide is missing, which is not the same as the pair being distinct — so it is
// left alone rather than rounded to either answer. UNPROVEN is a verdict, not a gap.
//
// Regenerate and re-verify with:
//     node --env-file=.env.local scripts/audit-share-class-aliases.mjs --check
//
// ⚠️ `node --env-file`, NOT `set -a; . ./.env.local`. The connection string ends in
// "...&channel_binding=require"; bash reads the unquoted `&` as a control operator, backgrounds the
// assignment, and leaves DATABASE_URL EMPTY — which reads as "no database access" and is not.

/**
 * canonical (the exchange-listed spelling) → the alias spellings we also hold rows under.
 *
 * `cusip` and `listedAs` are the symbol directory's own words, carried here so a reader can check
 * the claim without a database. Nothing in this file is derived from the shape of the strings.
 */
export const ALIAS_GROUPS = Object.freeze({
  'BF.A':   { aliases: ['BF-A'],   cusip: '115637100', listedAs: 'Brown Forman Inc Class A Common Stock' },
  'BF.B':   { aliases: ['BF-B'],   cusip: '115637209', listedAs: 'Brown Forman Inc Class B Common Stock' },
  'BH.A':   { aliases: ['BH-A'],   cusip: '08986R408', listedAs: 'Biglari Holdings Inc. Class A Common Stock' },
  'BIO.B':  { aliases: ['BIO-B'],  cusip: '090572108', listedAs: 'Bio-Rad Laboratories, Inc. Class B  Common Stock' },
  'BRK.A':  { aliases: ['BRK-A'],  cusip: '084670108', listedAs: 'Berkshire Hathaway Inc. Common Stock' },
  'BRK.B':  { aliases: ['BRK-B'],  cusip: '084670702', listedAs: 'Berkshire Hathaway Inc. New Common Stock' },
  'CRD.A':  { aliases: ['CRD-A'],  cusip: '224633206', listedAs: 'Crawford & Company Common Stock' },
  'CRD.B':  { aliases: ['CRD-B'],  cusip: '224633107', listedAs: 'Crawford & Company Common Stock' },
  'GEF.B':  { aliases: ['GEF-B'],  cusip: '397624206', listedAs: 'Greif, Inc. Corporation Class B Common Stock' },
  'GTN.A':  { aliases: ['GTN-A'],  cusip: '389375205', listedAs: 'Gray Media, Inc. Class A Common Stock' },
  'HEI.A':  { aliases: ['HEI-A'],  cusip: '422806208', listedAs: 'Heico Corporation Common Stock' },
  'LEN.B':  { aliases: ['LEN-B'],  cusip: '526057302', listedAs: 'Lennar Corporation Class B' },
  'MKC.V':  { aliases: ['MKC-V'],  cusip: '579780107', listedAs: 'McCormick & Company, Incorporated Common Stock' },
  'MOG.A':  { aliases: ['MOG-A'],  cusip: '615394202', listedAs: 'Moog Inc. Class A Common Stock' },
  'MOG.B':  { aliases: ['MOG-B'],  cusip: '615394301', listedAs: 'Moog Inc. Class B Common Stock' },
  // ⚠️ A PREFERRED LINE, AND IT BELONGS HERE. PBR-A and PBR.A are two spellings of ONE instrument —
  // the preferred ADS — so consolidating them is correct. What would be wrong is folding either
  // into PBR, the common ADS: different CUSIP, different price, different security. The rule below
  // cannot do that, because PBR and PBR.A are not separator-variants of each other.
  'PBR.A':  { aliases: ['PBR-A'],  cusip: '71654V101', listedAs: 'Petroleo Brasileiro S.A. Petrobras American Depositary Shares representing Preferred Shares' },
  'TAP.A':  { aliases: ['TAP-A'],  cusip: '60871R100', listedAs: 'Molson Coors Beverage Company Class A Common Stock' },
  'UHAL.B': { aliases: ['UHAL-B'], cusip: '023586506', listedAs: 'U-Haul Holding Company Series N Non-Voting Common Stock' },
  'WSO.B':  { aliases: ['WSO-B'],  cusip: '942622101', listedAs: 'Watsco, Inc. Class B Common Stock' },
});

/**
 * Pairs the audit examined and could NOT classify, kept so the absence is visible as a decision.
 * Never merged, never redirected. Listed here so a later run can tell "we looked and could not
 * tell" from "we never looked".
 */
export const UNPROVEN_PAIRS = Object.freeze([
  { symbols: ['PHXE-P', 'PHXE.P'], why: 'in no symbol directory under either spelling, no CUSIP on either side, and no price history to compare' },
]);

// alias → canonical, built once from the table above.
const TO_CANONICAL = new Map();
for (const [canonical, { aliases }] of Object.entries(ALIAS_GROUPS)) {
  for (const a of aliases) TO_CANONICAL.set(a, canonical);
}

/** True when this exact spelling is a verified alias of some other symbol. */
export const isAliasSymbol = (s) => TO_CANONICAL.has(String(s ?? '').toUpperCase());

/** True when this exact spelling is the canonical one for a group. */
export const isCanonicalSymbol = (s) =>
  Object.hasOwn(ALIAS_GROUPS, String(s ?? '').toUpperCase());

/**
 * The spelling this security should be served and advertised under.
 *
 * ⚠️ RETURNS THE INPUT UNCHANGED FOR EVERYTHING NOT IN THE TABLE, including every preferred,
 * warrant, unit and right. A symbol it has never heard of is not guessed at.
 */
export function canonicalSymbol(symbol) {
  const s = String(symbol ?? '').toUpperCase();
  return TO_CANONICAL.get(s) ?? s;
}

/**
 * Every spelling whose rows belong to this security, canonical FIRST.
 *
 * This is what the bundle query reads under, so a page shows one security's whole research no
 * matter which table a given dataset happened to be written into. Order matters: the canonical
 * spelling wins any single-row read, which is why it is first.
 */
export function aliasGroup(symbol) {
  const canonical = canonicalSymbol(symbol);
  const group = ALIAS_GROUPS[canonical];
  return group ? [canonical, ...group.aliases] : [canonical];
}

/** Everything that must never be advertised in the sitemap, because something else represents it. */
export const ALL_ALIAS_SPELLINGS = Object.freeze([...TO_CANONICAL.keys()].sort());
