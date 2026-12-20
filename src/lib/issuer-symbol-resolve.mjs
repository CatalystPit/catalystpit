// RESOLVE A FORM 4's ISSUER TO A REAL TICKER — BY CIK, NEVER BY REPAIRING THE STRING.
//
// ── ⚠️ THE DEFECT THIS EXISTS FOR ──────────────────────────────────────────
//
// Form 4 has one free-text field for the issuer's symbol, and a filing agent types into it
// whatever its template says. Measured in production, the strings that are not one bare symbol:
//
//     "MOGA/MOGB"   "Z AND ZG"   "GEF, GEF-B"   "NYSE: VTEX"   "ASX:LNW"   "(CALX)"   "NWIN(OB)"
//
// isIngestableSymbol correctly refuses all of them, and src/lib/security-identity.mjs explains
// why it refuses rather than repairs: unwrapping "(CALX)" is a guess dressed as a parse, and
// "MOGA/MOGB" naively de-slashed becomes "MOGA.MOGB", a well-formed symbol for a security that
// does not exist.
//
// What nobody noticed is that a filing agent's habit is PER ISSUER and does not change. So an
// issuer whose agent types "(CALX)" has had every one of its Form 4s discarded, for years. The
// symptom is not a few odd rows; it is companies with no insider record at all. Found by asking
// which operating companies in our own universe have ZERO Form 4 rows ever:
//
//     MOG.A  MOG.B  BF.A  BF.B  CRD.A  CRD.B  HEI  HEI.A  UHAL  UHAL.B  LEN.B  MKC.V  WSO.B
//     GTN.A  BH.A  ATROB  BELFA  SEB  BIO  CALX  KRC  TRN  NOG  CTRE  DHC  SVC  HCKT …
//
// ── ⚠️ THE RESOLUTION IS THE CIK, AND THE CIK IS NOT A GUESS ────────────────
//
// Every Form 4 carries the issuer's CIK, and SEC publishes the authoritative CIK -> ticker list at
// https://www.sec.gov/files/company_tickers.json. That is a verified identifier resolved against
// the issuer's own registration — categorically different from reading the symbol field harder.
//
// ── ⚠️ A DUAL-CLASS ISSUER IS NOT RESOLVED BY PICKING ONE ───────────────────
//
// cikTickerMap() in sec-daily-index.mjs keeps only the FIRST ticker per CIK, "the class the market
// quotes". For an 8-K that is fine — the filing is about the company. For a Form 4 it is not: the
// transaction is in a specific share class, and assigning Moog's Class B sales to MOG.A would be
// inventing a fact about a real security. So this module reads ALL classes for the CIK and matches
// the one the filing itself names in securityTitle:
//
//     "Class A Common Stock"  + {MOG.A, MOG.B}  -> MOG.A      verified
//     "Common Stock"          + {HEI, HEI.A}    -> HEI        verified (the unclassed line)
//     "Class A Common Stock"  + {Z, ZG}         -> REJECTED   Zillow's classes carry no suffix;
//                                                             Class A is ZG and Class C is Z, and
//                                                             nothing in the data says so
//
// An unresolved filing is quarantined with its accession and the precise reason, never dropped.
// That is the other half of the defect: the gate rejected silently, so three years of discarded
// filings left no trace anywhere to find them by.

import { isIngestableSymbol } from './ticker-symbol.mjs';

/** Why a filing could not be attributed. Stored verbatim as insider_quarantine.reason. */
export const RESOLVE_REJECT = Object.freeze({
  CIK_MISSING: 'SYMBOL_UNRESOLVED_NO_CIK',
  CIK_NOT_LISTED: 'SYMBOL_UNRESOLVED_CIK_NOT_LISTED',
  NOT_IN_UNIVERSE: 'SYMBOL_UNRESOLVED_NOT_IN_UNIVERSE',
  AMBIGUOUS: 'SYMBOL_UNRESOLVED_AMBIGUOUS_SHARE_CLASS',
});

/**
 * The share-class designator a security title names, or '' when it names none.
 *
 * ⚠️ "Series" IS NOT "Class". A preferred series ("Series A Preferred Stock") is a different
 * security from Class A common, and treating the two as the same letter would attribute preferred
 * transactions to a common share class. Only an explicit class designator counts.
 */
export function classOf(securityTitle) {
  const s = String(securityTitle || '').toUpperCase();
  const m = s.match(/\bCLASS\s+([A-Z])\b/) || s.match(/\bCOMMON\s+STOCK[, ]+([A-Z])\s*$/);
  return m ? m[1] : '';
}

/** The class suffix of a ticker as either spelling writes it: MOG.A / MOG-A -> 'A'; HEI -> ''. */
export function suffixOf(ticker) {
  const m = String(ticker || '').toUpperCase().match(/[.-]([A-Z]{1,2})$/);
  return m ? m[1] : '';
}

/**
 * Attribute one Form 4 row to a ticker.
 *
 * @param {object}   a
 * @param {string}   a.rawSymbol      issuerTradingSymbol exactly as filed
 * @param {string}   a.issuerCik      the issuer CIK from the filing (leading zeros optional)
 * @param {string}   a.securityTitle  the row's security title
 * @param {Map<string,Array<{ticker:string}>>} a.cikClasses  CIK -> every ticker SEC lists for it
 * @param {(t:string)=>(string|null|Promise<string|null>)} a.inUniverse  returns the spelling WE hold
 *                                    for a SEC ticker, or null when we hold no such security.
 *                                    Membership is checked, never assumed: a ticker SEC lists that we
 *                                    do not carry has no page to attribute a transaction to.
 *                                    ⚠️ MAY BE ASYNC — see `hold` below.
 * @returns {Promise<{ticker:string, basis:string} | {reject:string, detail:string}>}
 */
export async function resolveIssuerSymbol({ rawSymbol, issuerCik, securityTitle, cikClasses, inUniverse }) {
  // ⚠️ THE LOOKUP IS AWAITED, AND NOT AWAITING IT CORRUPTED PRODUCTION DATA FOR FOUR DAYS.
  //
  // This function was synchronous and used `inUniverse(t)` as a value. Two of its four callers pass a
  // pre-warmed synchronous map, so they were fine. The Form 4 RECONCILER passes
  // `makeUniverseLookup(query)`, which is `async function inUniverse(...)` — so `ours` was a PROMISE.
  // A promise is truthy, so the resolver reported success, the reconciler pushed the row with
  // `ticker: <Promise>`, and the driver serialised it the way JSON.stringify serialises a promise:
  //
  //     ticker = '{}'
  //
  // 41 rows written between 2026-12-16 and 2026-12-19 carry that, every one of them a filing whose
  // symbol the recovery path existed to repair. The row's shares, dates, person and accession are all
  // correct; only the ticker is the empty object — so these are filings attributed to no company.
  //
  // Making the resolver async is the fix that leaves every caller correct: `await` on a plain value is
  // the value, so the two synchronous-map callers are unaffected, and both production call sites
  // already awaited this function. The guard below makes the class impossible rather than this
  // instance unlikely — a lookup that answers with anything but a string or null is a wiring mistake,
  // and a wiring mistake must not be able to become a ticker.
  const hold = async (secTicker) => {
    const v = await inUniverse(secTicker);
    if (v !== null && v !== undefined && typeof v !== 'string') {
      throw new TypeError(`resolveIssuerSymbol: inUniverse must answer with a string or null, got ${typeof v}`
        + ` for ${JSON.stringify(secTicker)}. A thenable here becomes the ticker '{}'.`);
    }
    return v ?? null;
  };
  // 1. A symbol that is already a symbol is never second-guessed. This function only ever runs on
  //    what the existing gate refused, and must not become a second opinion on what it accepted.
  if (isIngestableSymbol(rawSymbol)) return { ticker: String(rawSymbol).trim().toUpperCase(), basis: 'filed' };

  const cik = String(issuerCik ?? '').replace(/^0+/, '');
  if (!cik) return { reject: RESOLVE_REJECT.CIK_MISSING, detail: `symbol ${JSON.stringify(rawSymbol)} and no issuer CIK` };

  const classes = cikClasses.get(cik) || [];
  if (!classes.length) {
    return { reject: RESOLVE_REJECT.CIK_NOT_LISTED,
      detail: `CIK ${cik} is not in SEC company_tickers.json; filed symbol ${JSON.stringify(rawSymbol)}` };
  }

  // 2. One listed ticker for the CIK: unambiguous, whatever the filer typed.
  if (classes.length === 1) {
    const ours = await hold(classes[0].ticker);
    if (!ours) {
      return { reject: RESOLVE_REJECT.NOT_IN_UNIVERSE,
        detail: `CIK ${cik} resolves to ${classes[0].ticker}, which is not in our security universe` };
    }
    return { ticker: ours, basis: 'cik-unique' };
  }

  // 3. Several classes: the filing has to say which one, and the tickers have to distinguish them.
  const want = classOf(securityTitle);
  const matches = classes.filter((c) => suffixOf(c.ticker) === want);
  const resolved = (await Promise.all(matches.map(async (c) => ({ sec: c.ticker, ours: await hold(c.ticker) }))))
    .filter((x) => x.ours);

  if (resolved.length === 1) return { ticker: resolved[0].ours, basis: want ? 'cik-class' : 'cik-primary' };

  return {
    reject: RESOLVE_REJECT.AMBIGUOUS,
    detail: `CIK ${cik} has ${classes.length} listed classes (${classes.map((c) => c.ticker).join(', ')}); `
      + `security title ${JSON.stringify(securityTitle || '')} indicates class ${want ? `"${want}"` : '(none)'}, `
      + `which matches ${resolved.length} of them`,
  };
}
