// ═══════════════════════════════════════════════════════════════════════════
//  WHAT KIND OF SECURITY IS THIS TICKER?
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ WHY THIS EXISTS. screener_meta.asset_type had fallen to 297 populated rows out of 18,056,
// because the nightly meta fetcher returns `assetType: null` — the SEC and Tiingo sources it reads
// carry no instrument type — and the upsert wrote that null over the stored label. The retired
// provider that used to supply it is gone and is not coming back.
//
// ⚠️ AND THE ANSWER IS READ FROM A LISTING VENUE, NOT INFERRED FROM A TICKER. The exchanges publish
// what each listed symbol actually is. www.nasdaqtrader.com is already an approved data host (it is
// where trade halts come from), the file is free, public and carries no redistribution restriction,
// and it states the instrument in words:
//
//   Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot|Test Issue|…
//   Y|A|Agilent Technologies, Inc. Common Stock|N| |N|100|N|…
//   Y|AAA|Alternative Access First Priority CLO Bond ETF|P| |Y|100|N|…
//
// 13,309 symbols across every US venue (Nasdaq, NYSE, NYSE American, NYSE Arca, Cboe BZX, IEX), with
// the venue's OWN `ETF` flag. That is an assertion by the listing exchange, not a guess by us.
//
// ── MEASURED BEFORE IT WAS TRUSTED ──────────────────────────────────────────────────────────────
//
// The retired provider's surviving labels were kept as a HELD-OUT CHECK — never as an input, because
// their provenance is exactly what the read gate refuses. Against 5,784 overlapping labels this
// classifier agrees on 5,766 and disagrees on 18, which is 99.69%. Every disagreement was read:
//
//   TPEI  "MicroSectors -3x Short Taiwan ETNs"              provider ETF    → ETN, and it IS an ETN
//   IMPPP "Imperial Petroleum 8.75% Series A Cumulative…"   provider Stock  → PFD, and it IS preferred
//   RAND  "Rand Capital Corporation - Closed End Fund"      provider Stock  → CEF, and it says so
//
// In most of the 18 the provider was wrong. That is the point of checking rather than copying.
//
// ⚠️ AND SILENCE IS A RESULT. A symbol whose name carries no instrument word returns null, not
// 'Stock'. "Do not assume a ticker is a stock simply because no classification exists" is the rule,
// and `corroborateCommon` below is the only way a bare company name becomes equity — by a SEPARATE
// fact, that the issuer files 10-K/10-Q with the SEC.

/** The vocabulary. Kept compatible with what the Screener, its filter and its suites already read. */
export const SECURITY_TYPES = Object.freeze([
  'Stock', 'ETF', 'ETN', 'CEF', 'ADRC', 'PFD', 'WARRANT', 'UNIT', 'RIGHT', 'NOTE',
]);

/** Types that are an ownership stake in an operating company — what a stock screen is about. */
export const EQUITY_TYPES = Object.freeze(new Set(['Stock', 'ADRC']));

// ⚠️ WORD BOUNDARIES, NOT SUBSTRINGS, AND THIS IS NOT STYLE. `includes('unit')` matches "United
// Airlines" and `includes('right')` matches "Wright". The first version of this classified United
// Airlines Holdings as a UNIT, and the held-out check is what caught it.
const WARRANT = /\bwarrants?\b/i;
const RIGHT = /\brights?\b/i;
const UNIT = /\bunits?\b/i;
const ETN = /\betns?\b|\bexchange[- ]traded notes?\b|\betracs\b/i;
const ADR = /\bamerican depositary\b|\badrs?\b|\badss?\b|\bdepositary receipts?\b|\bnew york registry shares?\b/i;
const PFD = /\bpreferred\b|\bpfd\b|\bdepositary shares?\b/i;
// Listed baby bonds and subordinated notes are a real instrument on these venues and are not equity.
// ⚠️ "BONDS" ALONE IS NOT HERE, DELIBERATELY. "BlackRock Core Bond Trust" and "BlackRock Municipal
// Bond Trust" are closed-end funds that hold bonds, and a bare \bbonds?\b would reclassify 26 of
// them as debt. The two phrases below name a security that IS debt and cannot occur in a fund's
// name: "Entergy Louisiana, Inc. Collateral Trust Mortgage Bonds" was being filed as a fund.
const NOTE = /\bsubordinated\b|\bdebentures?\b|\bnotes? due\b|\b(fixed|senior|junior)[- ]rate notes?\b|%\s+notes?\b|\bbaby bonds?\b|\bmortgage bonds?\b|\bcollateral trust\b/i;
const COMMON = /\bcommon stock\b|\bcommon shares?\b|\bordinary shares?\b|\bshares? of beneficial interest\b/i;
const CEF = /\bclosed[- ]end fund\b/i;
const FUNDISH = /\bfund\b|\btrust\b/i;

/**
 * Classify one row of an exchange symbol directory.
 *
 * @param {{name: string, etf: string, test: string}} rec  one parsed directory row
 * @returns {{type: string|null, reason: string}}
 */
export function classifyListedSecurity(rec) {
  const name = String(rec?.name || '').trim();
  if (!name) return { type: null, reason: 'no-security-name' };
  if (String(rec?.test || '').toUpperCase() === 'Y') return { type: null, reason: 'test-issue' };

  // ⚠️ THE VENUE'S OWN ETF FLAG OUTRANKS EVERY WORD IN THE NAME. Exchange-traded products carry
  // "Units", "Rights" and "Trust" inside their legal names — "Simplify Exchange Traded Funds", "…
  // Units of Beneficial Interest" — and reading the name first misfiled 117 of them as UNIT, RIGHT
  // or ETN. The flag is what the listing venue asserts the instrument to be; the name is marketing
  // plus legal boilerplate. An ETN is the one split worth making inside the flag, because an ETN is
  // an unsecured debt obligation rather than a fund, and its name says so.
  if (String(rec?.etf || '').toUpperCase() === 'Y') {
    return ETN.test(name) ? { type: 'ETN', reason: 'etf-flag+etn-name' } : { type: 'ETF', reason: 'etf-flag' };
  }

  // ⚠️ UNIT BEFORE WARRANT. A SPAC unit is named "Units, each consisting of one share of Class A
  // common stock and one-half of one redeemable warrant" — it contains the word warrant and is not
  // a warrant. Warrant-first filed those as warrants.
  if (UNIT.test(name)) return { type: 'UNIT', reason: 'name' };
  if (WARRANT.test(name)) return { type: 'WARRANT', reason: 'name' };
  if (RIGHT.test(name)) return { type: 'RIGHT', reason: 'name' };
  if (ETN.test(name)) return { type: 'ETN', reason: 'name' };
  if (CEF.test(name)) return { type: 'CEF', reason: 'name' };
  // ⚠️ ADR BEFORE PREFERRED. "American Depositary Shares" contains "Depositary Shares", which is
  // also how a preferred depositary share is named. Preferred-first filed ADRs as preferred.
  if (ADR.test(name)) return { type: 'ADRC', reason: 'name' };
  if (PFD.test(name)) return { type: 'PFD', reason: 'name' };
  if (NOTE.test(name)) return { type: 'NOTE', reason: 'name' };
  if (COMMON.test(name)) return { type: 'Stock', reason: 'name' };
  // ⚠️ "Fund" IS A FUND WORD. "Trust" IS A NAME. Both end up here, and they are not the same
  // strength of evidence: a closed-end fund really is usually called "… Fund" or "… Income Trust",
  // but so is a REIT — "Starwood Property Trust, Inc." carries no instrument suffix at all and was
  // classified a closed-end fund, as were a trust-preferred ("Dillard's Capital Trust I") and a
  // utility's collateral trust mortgage bonds ("Entergy Louisiana … Collateral Trust").
  //
  // So a bare "Trust" is returned as WEAK: a real signal, but one that must lose to the fact that
  // the issuer files 10-K and 10-Q as an operating company. Of the 93 it produced, 67 said "Fund"
  // or "Closed End Fund" outright and are unaffected.
  if (/\bfund\b/i.test(name)) return { type: 'CEF', reason: 'name-fund' };
  if (FUNDISH.test(name)) return { type: 'CEF', reason: 'name-trust', weak: true };
  return { type: null, reason: 'no-instrument-word' };
}

/**
 * ⚠️ THE ONLY ROUTE FROM A BARE COMPANY NAME TO "Stock", AND IT NEEDS A SECOND FACT.
 *
 * 262 listed symbols carry no instrument word at all — "Advance Auto Parts Inc.", "Accel
 * Entertainment, Inc." Those are common stock, and guessing so would be right most of the time,
 * which is precisely why it is not allowed: the brief says a ticker is not a stock merely because
 * nothing says otherwise, and "right most of the time" is how a preferred line or a listed note
 * gets screened as equity.
 *
 * The second fact is the issuer's own filing behaviour. A filer that submits 10-K and 10-Q is a
 * domestic operating company, and a domestic operating company's listed line — once warrants,
 * units, rights, preferreds and notes have already been excluded above by name — is its common
 * equity. 20-F/40-F means a foreign private issuer, whose US line is an ADR or ordinary share.
 *
 * This is corroboration, not inference: `filerType` comes from sec_filer_type, which records the
 * forms SEC says the CIK actually files.
 *
 * ⚠️ AND IT IS VALID ONLY FOR A SYMBOL THE EXCHANGE DIRECTORY ALREADY DESCRIBED. The filer type is a
 * fact about the ISSUER, not about this ticker — a warrant's issuer files 10-Ks exactly like its
 * common stock does. Applied to OTC symbols, where no directory names the instrument, it produced
 * the worst errors the held-out check found:
 *
 *   GWHWW "ESS Tech, Inc."            a WARRANT, called Stock    26 more like it
 *   XRPNU "Armada Acquisition Corp."  a UNIT,    called Stock    12 more
 *   HVIIR "ONE Nuclear Energy Inc."   a RIGHT,   called Stock     8 more
 *
 * In each case `security_identity` holds the issuer's name with no instrument word, the issuer files
 * 10-Ks, and the conclusion "therefore this ticker is common stock" is false. `requireListed` makes
 * the precondition explicit rather than leaving it to the caller to remember: on a LISTED symbol the
 * directory would have named a warrant "… Warrant", so silence there really does mean the ordinary
 * line. Off-exchange, silence means we do not know, and we say so.
 */
export function corroborateCommon({ filerType, listed = false, requireListed = true }) {
  if (requireListed && !listed) return { type: null, reason: 'not-listed-no-instrument-evidence' };
  if (filerType === 'domestic') return { type: 'Stock', reason: 'sec-forms-10k10q' };
  if (filerType === 'foreign') return { type: 'ADRC', reason: 'sec-forms-20f40f' };
  return { type: null, reason: 'no-filer-evidence' };
}

/**
 * Classify from a company name alone, for symbols absent from every exchange directory — OTC.
 *
 * ⚠️ DELIBERATELY NARROWER THAN THE LISTED CLASSIFIER. There is no venue flag here, so there is no
 * authority to distinguish an ETF from a mutual fund, and no "Common Stock" suffix convention to
 * lean on: an OTC name is just the issuer's name plus whatever the filing used. It therefore answers
 * only where the name names the instrument, and returns null for everything else. Measured against
 * the retired provider's OTC labels, the rules it does apply agree 96.4% of the time.
 */
export function classifyFromName(name) {
  const s = String(name || '').trim();
  if (!s) return { type: null, reason: 'no-name' };
  // ⚠️ "WTS" AND "RTS", NOT "WT" AND "RT". The two-letter forms are ordinary words in a fund's name:
  // "ISHARES $ FLT RT BD UCIT" is a floating-RATE bond fund, and the bare `RT` rule classified it as
  // a subscription right. The 13F classifier in security-class.mjs carries the same warning.
  if (/\bwts\b/i.test(s) || WARRANT.test(s)) return { type: 'WARRANT', reason: 'otc-name' };
  if (/\brts\b/i.test(s) || RIGHT.test(s)) return { type: 'RIGHT', reason: 'otc-name' };
  if (UNIT.test(s) || /\bunt\b/i.test(s)) return { type: 'UNIT', reason: 'otc-name' };
  if (ETN.test(s)) return { type: 'ETN', reason: 'otc-name' };
  if (/\betf\b/i.test(s)) return { type: 'ETF', reason: 'otc-name' };
  if (ADR.test(s) || /\bunsp\/adr\b|\bgdr\b/i.test(s)) return { type: 'ADRC', reason: 'otc-name' };
  if (PFD.test(s) || /\bprf\b/i.test(s)) return { type: 'PFD', reason: 'otc-name' };
  if (CEF.test(s)) return { type: 'CEF', reason: 'otc-name' };
  return { type: null, reason: 'otc-no-instrument-word' };
}

/**
 * Parse a Nasdaq Trader symbol directory file.
 *
 * ⚠️ THE LAST LINE IS NOT A SYMBOL. The file ends with "File Creation Time: …|||||", which parses
 * into a record whose symbol is empty and whose fields are blank — a row that would be stored as a
 * security if nothing dropped it.
 */
export function parseSymbolDirectory(text) {
  const out = new Map();
  const lines = String(text || '').split(/\r?\n/);
  if (!lines.length) return out;
  const header = lines[0].split('|');
  const col = (n) => header.indexOf(n);
  const iSym = col('Symbol'), iName = col('Security Name'), iEx = col('Listing Exchange');
  const iEtf = col('ETF'), iTest = col('Test Issue');
  if (iSym < 0 || iName < 0) return out;
  for (const line of lines.slice(1)) {
    if (!line || !line.includes('|') || line.startsWith('File Creation')) continue;
    const f = line.split('|');
    const sym = (f[iSym] || '').trim();
    if (!sym) continue;
    out.set(sym, {
      name: (f[iName] || '').trim(),
      exchange: iEx >= 0 ? (f[iEx] || '').trim() : '',
      etf: iEtf >= 0 ? (f[iEtf] || '').trim() : '',
      test: iTest >= 0 ? (f[iTest] || '').trim() : '',
    });
  }
  return out;
}

/** The listing venue codes the directory uses, for a readable exchange column. */
export const VENUE = Object.freeze({
  Q: 'NASDAQ', N: 'NYSE', A: 'NYSE American', P: 'NYSE Arca', Z: 'Cboe BZX', V: 'IEX',
});
