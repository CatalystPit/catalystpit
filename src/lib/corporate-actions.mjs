// VERIFIED CORPORATE ACTIONS, AND WHY THEY LIVE IN THE REPOSITORY RATHER THAN IN A TABLE.
//
// ⚠️ A MERGER BREAKS EVERY AUTOMATED IDENTITY SOURCE WE HAVE AT ONCE, AND ALL OF THEM FAIL QUIET.
//
// Measured on 2026-12-17, eight days after the Odyssey/AOM merger closed, the live ticker page for
// AOMC was headed "Odyssey Marine Exploration Inc." and reported "a market capitalisation of $16.5M
// and 2,347,568 shares outstanding". Every one of those values was produced by a pipeline that was
// working exactly as designed:
//
//   NAME        security_identity resolves from Form 4 → registrant → sec_ticker → provider. All four
//               route through EDGAR's CONFORMED registrant name, and EDGAR still served
//               "ODYSSEY MARINE EXPLORATION INC" for CIK 798528 — including on Form 4s filed
//               2026-12-15 and 2026-12-16, six days after the name change. EDGAR updates a conformed
//               name on the registrant's next cover-page-bearing filing, not on an 8-K.
//   SHARES      screener_meta.shares_out is dei:EntityCommonStockSharesOutstanding, newest `end`
//               first. The newest fact SEC holds is 2,347,568 as of 2026-10-29, from the 10-Q filed
//               2026-11-02 — post-reverse-split and PRE-merger. There is no newer cover page, and
//               there will not be one until the FY2026 10-K.
//   MARKET CAP  shares_out × the last licensed close. Correct arithmetic on a denominator that is
//               ~13.7x too small, which is worse than no number at all because it looks like one.
//
// So this is not a vendor defect and not a bug to fix in the ingests: it is a 40-day hole between a
// corporate action taking legal effect and the primary sources catching up. Nothing automated can
// close it, because the authoritative fact simply has not been published yet.
//
// ⚠️ IT IS A DECLARATIVE LIST IN GIT, NOT A DATABASE TABLE, AND THAT IS THE POINT. These are facts a
// human read out of a filing. In git they are reviewable, attributable, diffable and impossible to
// change without a commit; in a table they would be one UPDATE away from silent. applyCorporateActions
// runs as the LAST step of every rebuildScreener, so the nightly pipeline re-asserts them after it has
// finished writing — which is what stops stale pre-merger metadata from winning again tomorrow.
//
// ⚠️ EVERY FIELD CARRIES THE FILING IT CAME FROM. A correction with no cited source is just a
// different unsourced number.

/**
 * One entry per security whose automated identity is known to be wrong, with its evidence.
 *
 * `shares`/`marketCap` are DELIBERATELY ABSENT as publishable values. See sharesNote.
 */
export const CORPORATE_ACTIONS = [
  {
    ticker: 'AOMC',
    action: 'renamed',
    effectiveDate: '2026-12-09',
    // 8-K cover: "AMERICAN OCEAN MINERALS CORPORATION (Exact name of registrant as specified in its
    // charter) (f/k/a Odyssey Marine Exploration, Inc.)" — and the S-8 filed two days later repeats it.
    // This is the registrant naming itself, which outranks EDGAR's lagging conformed name.
    name: 'American Ocean Minerals Corporation',
    formerName: 'Odyssey Marine Exploration, Inc.',
    formerTicker: 'OMEX',
    // ⚠️ THE CUSIP DID CHANGE, AND THE 8-K SAYS OTHERWISE. Nasdaq Equity Corporate Actions Alert
    // ECA2026-922 sets out the change explicitly — "Current CUSIP: 676118300 / New CUSIP: 028710101",
    // marketplace effective date Thursday, December 10, 2026 — while the 8-K filed the day before
    // closing states "The CUSIP number for the common stock is expected to remain the same."
    //
    // The 8-K's sentence is a forward-looking expectation and it was wrong. The notice is the
    // marketplace's own record of the action it carried out, published on the closing date, and both
    // post-closing Schedule 13 cover pages (13D/A 0000902664-26-004833 and the 13G/A filed the same
    // day) carry 028710101. An earlier draft of this record took the 8-K at its word and recorded the
    // new CUSIP "without claiming the merger changed it" — that qualification was itself the error.
    cusip: '028710101',
    formerCusip: '676118300',
    // ⚠️ SUPPRESSED, NOT REPLACED, AND THIS IS THE WHOLE JUDGEMENT CALL IN THIS FILE.
    //
    // The obvious "fix" is to write 32,162,338 — the figure the post-closing Schedule 13D/A cites.
    // It is not written here, because it does not survive being checked:
    //
    //   · EDGAR full-text search for "32,162,338" over December 2026 returns exactly ONE document:
    //     that 13D/A. The issuer has filed the number nowhere.
    //   · Inside the 13D/A it is a BENEFICIAL-OWNERSHIP DENOMINATOR, attributed ("as provided by the
    //     Issuer") and qualified ("assumes the exercise of the Tranche 3 Warrants"). A Rule 13d-3
    //     denominator is not a cover-page outstanding-share count and is not interchangeable with one.
    //   · The independent Schedule 13G/A filed the same day is only CONSISTENT with it, not
    //     corroborating: 360,329 shares reported as "1.1% of the class" admits any denominator from
    //     roughly 31.3M to 34.3M. Two Seas' 633,711 at "2.0%" admits 30.9M to 32.5M. The overlap
    //     contains 32,162,338 and a great deal else.
    //   · The 8-K itself states no post-closing share count. Its only percentage (79.7%) is expressly
    //     computed "assuming full conversion of all Series H preferred shares", so it cannot be
    //     inverted into an outstanding count either.
    //
    // A share count is the denominator of the market capitalisation we print as a fact. Swapping a
    // number that is 13.7x wrong for one that is probably right is still publishing a figure we cannot
    // source, and this codebase already refuses that trade in MIN_CREDIBLE_SHARES. So both the count
    // and the capitalisation are withheld until the issuer files a cover page, at which point the
    // existing SEC ingest picks it up with no change here.
    suppressShares: true,
    sharesCandidate: 32162338,
    sharesCandidateNote: 'Schedule 13D/A 2026-12-11 (0000902664-26-004833), "as provided by the Issuer" '
      + 'and assuming exercise of the Tranche 3 Warrants. A Rule 13d-3 denominator, not a cover-page figure. '
      + 'Recorded for audit; NOT published.',
    // ⚠️ THE ISSUER'S OWN WORDS FROM ITEM 8.01, NOT THE DESCRIPTION WE WERE SENT. The complaint
    // described AOMC as "a deep-sea critical minerals platform"; the filings do not use that phrase,
    // and "Pacific Critical Minerals, Inc." is in fact the entity Odyssey's Mexican interest was spun
    // OUT to, which makes the phrase actively misleading as a summary of what AOMC now holds.
    business: 'Following the merger completed on 9 December 2026, the company’s business consists of the '
      + 'business of American Ocean Minerals Corporation (the Delaware subsidiary acquired in the merger) and its '
      + 'subsidiaries, together with the assets Odyssey retained after the Non-Core Asset Transactions — '
      + 'including its interest in CIC Limited held through Odyssey Marine Minerals LLC, its interests in '
      + 'Ocean Minerals, LLC, and its marine services activities.',
    // SIC 4400 is a real, current regulatory fact about the registrant. It is also eight days stale as
    // a description of the business, and the page prints it in a slot that reads as a description.
    classificationNote: 'SEC assigns this registrant SIC code 4400 (Water Transportation). That is the '
      + 'classification on file for the pre-merger registrant and has not been updated since the merger; it is '
      + 'a regulatory code, not a description of the current business.',
    // ⚠️ THE FINANCIALS ON THIS PAGE ARE THE PREDECESSOR'S, AND NOTHING SAID SO.
    //
    // screener_fundamentals carries revenue of $232,012 and a net loss of $31.0M for the twelve months
    // to 2026-09-30 under the ticker AOMC. Those are Odyssey's results: the period closed ten weeks
    // before the merger, and the accounting acquirer is Legacy AOM, whose own audited statements the
    // 8-K incorporates separately. The existing data note dates them correctly ("they describe that
    // period and not today") but attributes them to "this company", which after a reverse merger is
    // the wrong company.
    //
    // Nothing is deleted and no figure is restated. The period is right, the filings are real, and a
    // reader comparing them to a post-merger share price needs to know they belong to the predecessor
    // — which is the whole of what this sentence does. No valuation multiple is published from them:
    // market cap is suppressed above, so P/S and every EV multiple are withheld with it.
    financialsNote: 'Financial figures for periods ending before 9 December 2026 are those of the '
      + 'predecessor, Odyssey Marine Exploration, Inc., and do not reflect the merged business or its '
      + 'post-merger capital structure. The accounting acquirer in the merger was American Ocean Minerals '
      + 'Corporation (the Delaware subsidiary), whose own financial statements are filed separately.',
    evidence: [
      'https://www.sec.gov/Archives/edgar/data/798528/000119312526493784/d191698d8k.htm',
      'https://www.sec.gov/Archives/edgar/data/798528/000090266426004833/primary_doc.xml',
      'https://www.nasdaqtrader.com/TraderNews.aspx?id=ECA2026-922',
    ],
    note: 'Merger closed 2026-12-09; renamed from Odyssey Marine Exploration, Inc. the same day; began '
      + 'trading as AOMC 2026-12-10. A 1-for-25 reverse stock split took effect 2026-10-28 (split-adjusted '
      + 'trading from 2026-10-29), so pre-November share figures are not comparable without adjustment.',
  },
  {
    ticker: 'OMEX',
    action: 'retired',
    effectiveDate: '2026-12-10',
    successorTicker: 'AOMC',
    // The predecessor's own CUSIP, named as "Current CUSIP" by ECA2026-922 and replaced by AOMC's
    // 028710101 on the same effective date. Recorded so the retired side of the action is complete.
    cusip: '676118300',
    successorCusip: '028710101',
    // ⚠️ RETIREMENT IS ASSERTED FROM EVIDENCE, NEVER INFERRED FROM STALENESS. The tempting rule was
    // "a security_asset_type row the symbol directory stopped refreshing is delisted" — OMEX's row was
    // last seen 2026-12-09 and AOMC's refreshed this morning, which looks conclusive. It is not:
    // 62 rows are stale by that test and still listed, among them Organon (OGN) and Stem (STEM).
    // Retiring on that rule would have delisted 62 live securities to fix one dead one.
    //
    // What actually establishes it: the 8-K says trading moves to AOMC on 2026-12-10, Nasdaq published
    // the symbol replacement, and our own licensed candles stop at 2026-12-09 for OMEX while AOMC
    // continues from 2026-12-10 — a successor trading on the days the predecessor does not.
    retire: true,
    suppressShares: true,
    evidence: [
      'https://www.sec.gov/Archives/edgar/data/798528/000119312526493784/d191698d8k.htm',
      'https://www.nasdaqtrader.com/TraderNews.aspx?id=ECA2026-922',
    ],
    note: 'Replaced by AOMC on 2026-12-10. Price history, Form 4s and filings under OMEX are PRESERVED '
      + 'and nothing here deletes them — only the active screener_stocks row is removed, which is the '
      + 'same thing rebuildScreener’s own prune does to any delisted symbol.',
  },
  {
    ticker: 'OMSW', action: 'renamed', effectiveDate: '2026-12-08',
    name: 'Ohmyswift Limited', formerName: 'Ohmyhome Limited', formerTicker: 'OMH',
    assetType: 'Stock', cusip: 'G6S44B103', formerCusip: 'G6S38M131',
    evidence: [
      'https://www.sec.gov/Archives/edgar/data/1944902/000121390026126674/ea031428401ex99-1.htm',
      'https://www.nasdaqtrader.com/TraderNews.aspx?id=ECA2026-910',
    ],
    note: 'Class A ordinary shares began trading as OMSW on December 8, 2026. No predecessor prices are copied.',
  },
  {
    ticker: 'OMH', action: 'retired', effectiveDate: '2026-12-08',
    successorTicker: 'OMSW', cusip: 'G6S38M131', successorCusip: 'G6S44B103', retire: true,
    evidence: [
      'https://www.sec.gov/Archives/edgar/data/1944902/000121390026126674/ea031428401ex99-1.htm',
      'https://www.nasdaqtrader.com/TraderNews.aspx?id=ECA2026-910',
    ],
    note: 'Nasdaq replaced OMH with OMSW; preserve the historical ticker and its original evidence.',
  },
  // Same common stock and CIK, new exchange symbol. Never copy predecessor candles to ENGY.
  {
    ticker: 'ENGY', action: 'renamed', effectiveDate: '2026-12-22',
    name: 'Expion Energy, Inc.', formerTicker: 'XPON', assetType: 'Stock',
    evidence: [
      'https://www.sec.gov/Archives/edgar/data/1894954/000190359626000463/xpon_8k.htm',
      'https://investors.expion360.com/node/8557/pdf',
      'https://www.nasdaqtrader.com/Trader.aspx?from=05%2F21%2F2024&id=nasdaq-security-status-updates&page=331',
    ],
    note: 'Common stock began trading under ENGY on December 22, 2026; CIK and CUSIP unchanged. Seed only its own licensed history.',
  },
  {
    ticker: 'XPON', action: 'retired', effectiveDate: '2026-12-22',
    successorTicker: 'ENGY', retire: true,
    evidence: [
      'https://www.sec.gov/Archives/edgar/data/1894954/000190359626000463/xpon_8k.htm',
      'https://investors.expion360.com/node/8557/pdf',
      'https://www.nasdaqtrader.com/Trader.aspx?from=05%2F21%2F2024&id=nasdaq-security-status-updates&page=331',
    ],
    note: 'Replaced by ENGY on December 22, 2026. Preserve all XPON history; ENGY remains a missing-successor alarm until licensed data arrives.',
  },
];

/**
 * Overlay the verified list onto a {ticker, name} symbol list, in place of whatever it was built from.
 *
 * ⚠️ THIS EXISTS BECAUSE SEARCH DOES NOT READ THE SECURITY MASTER AT ALL.
 *
 * /api/symbol-search builds its index straight from SEC's company_tickers.json, which is the stalest
 * source in the building: measured on 2026-12-17, eight days after the merger, it listed BOTH 'AOMC'
 * and 'OMEX' and titled both of them "Odyssey Marine Exploration Inc". So correcting
 * security_identity, screener_meta and screener_stocks fixed every ticker page and left the search box
 * answering "ODYSSEY MARINE EXPLORATION INC" for AOMC, offering the retired OMEX as a live result, and
 * returning nothing at all for "american ocean" — the name the company actually has.
 *
 * Pure and synchronous, so it costs the search path one pass over a list it has already built.
 */
export function applyCorporateActionsToSymbolList(list) {
  if (!Array.isArray(list) || !list.length) return list;
  const byTicker = new Map(CORPORATE_ACTIONS.map((a) => [a.ticker, a]));
  const present = new Set(list.map(row => String(row?.ticker || '').toUpperCase()));
  const out = [];
  for (const row of list) {
    const t = String(row?.ticker || '').toUpperCase();
    const a = byTicker.get(t);
    // A retired symbol is dropped from autocomplete rather than renamed. Its ticker page still exists
    // and still serves the historical record — this only stops the search box offering a symbol that
    // no longer trades as though a reader could still buy it.
    if (a?.retire) continue;
    out.push(a?.name ? { ...row, ticker: t, name: a.name } : row);
  }
  for (const a of CORPORATE_ACTIONS) {
    if (a.name && a.formerTicker && present.has(a.formerTicker) && !present.has(a.ticker))
      out.push({ ticker: a.ticker, name: a.name });
  }
  return out;
}

/** The record for one symbol, or null. Case-insensitive. */
export function corporateActionFor(symbol) {
  const t = String(symbol || '').toUpperCase();
  return CORPORATE_ACTIONS.find((a) => a.ticker === t) || null;
}

/**
 * Re-assert every verified corporate action over whatever the pipeline just wrote.
 *
 * Idempotent and order-independent: it is a set of absolute statements, not a diff, so running it
 * twice changes nothing the second time. Takes the db handle rather than importing one so the
 * verification suite can drive it against the same connection it inspects.
 *
 * ⚠️ IT NEVER TOUCHES ticker_daily_candles, insider_trades, filings_8k OR ANY OTHER HISTORICAL TABLE.
 * Retiring a symbol means removing it from the ACTIVE universe. The predecessor's price history and
 * filings are the record of a company that genuinely existed and traded, and deleting them to tidy up
 * a symbol change would destroy exactly the audit trail that makes the correction checkable.
 */
export async function applyCorporateActions(db, sql) {
  const applied = [];
  for (const a of CORPORATE_ACTIONS) {
    const t = a.ticker;
    const did = { ticker: t, action: a.action, changes: [] };

    if (a.name) {
      // All three name surfaces, because all three are read independently: identityOf prefers the
      // master, the Screener reads its own copy, and screener_meta feeds the provenance-gated read.
      const r1 = await db.execute(sql`
        insert into security_identity (ticker, name, source, updated_at)
        select ${t}, ${a.name}, 'corporate_action', now()
        where exists (select 1 from screener_stocks where ticker = ${t})
           or exists (select 1 from security_identity where ticker = ${t})
        on conflict (ticker) do update set name = excluded.name, source = excluded.source, updated_at = now()
        where security_identity.name is distinct from excluded.name or security_identity.source is distinct from excluded.source`);
      const r2 = await db.execute(sql`
        update screener_stocks set company = ${a.name}
         where ticker = ${t} and company is distinct from ${a.name}`);
      const r3 = await db.execute(sql`
        update screener_meta set name = ${a.name}
         where ticker = ${t} and name is distinct from ${a.name}`);
      const n = (r1.rowCount ?? 0) + (r2.rowCount ?? 0) + (r3.rowCount ?? 0);
      if (n) did.changes.push(`name->${a.name} (${n} rows)`);
    }

    if (a.suppressShares) {
      // ⚠️ BOTH TABLES, BECAUSE BOTH ARE SERVED. identityOf withholds the capitalisation once the
      // share count is gone, but the Screener reads screener_stocks.market_cap directly and the peer
      // query ranks on it — so a market cap left behind here would still be printed and still be ranked.
      const r1 = await db.execute(sql`
        update screener_meta set shares_out = null, market_cap = null
         where ticker = ${t} and (shares_out is not null or market_cap is not null)`);
      // ⚠️ screener_stocks CARRIES ITS OWN shares_out, AND MISSING IT COST A ROUND TRIP TO PRODUCTION.
      // After the first deploy the ticker page was clean and /api/screener?ticker=AOMC still answered
      // `"sharesOut":2347568` — a FOURTH copy of the pre-merger count, in the table the Screener reads
      // directly rather than through screener_meta's provenance gate. float_shares goes with it: a float
      // is a subset of an outstanding count we have just withdrawn, so it cannot be left standing alone.
      const r2 = await db.execute(sql`
        update screener_stocks set market_cap = null, shares_out = null, float_shares = null
         where ticker = ${t} and (market_cap is not null or shares_out is not null or float_shares is not null)`);
      const n = (r1.rowCount ?? 0) + (r2.rowCount ?? 0);
      if (n) did.changes.push(`shares+market cap suppressed (${n} rows)`);
    }

    if (a.retire) {
      // The active-universe row only. This is what drops a retired symbol out of the Screener, out of
      // company search, and out of every page's peer list — the peer subquery requires a
      // screener_stocks row with market_cap > 0, so there is no second place to also edit.
      const r = await db.execute(sql`delete from screener_stocks where ticker = ${t}`);
      if (r.rowCount) did.changes.push(`retired from active universe (${r.rowCount} row)`);
    }

    if (did.changes.length) applied.push(did);
  }
  return applied;
}
