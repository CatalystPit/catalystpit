// FILING LINKS — an accession to the filing a reader can open.
//
// ⚠️ ITS OWN MODULE SO TWO CALLERS CAN SHARE IT WITHOUT A CYCLE. The Consensus board build needs it
// (consensus/board.mjs) and so do Pit Scan's cross-source views (scan/cross-source-data.js), and
// that file reads the published board — so putting the helper there would have the board builder
// importing a module that imports the board builder.


/**
 * Primary-source links for the accessions the families cite.
 *
 * ⚠️ RESOLVED, NEVER CONSTRUCTED FROM A PATTERN. An EDGAR archive URL needs the filer's CIK as well
 * as the accession, and we already store the finished URL on the row that produced the evidence —
 * eightk_filings.filing_url and insider_trades.filing_url. Building a URL from a template would
 * invent links that 404 for any filer whose CIK we guessed wrong, on a surface whose whole promise
 * is that the reader can go and check.
 */
export async function sourceLinks(db, sql, accessions) {
  const list = [...new Set((accessions || []).filter(Boolean))].slice(0, 400);
  if (!list.length) return new Map();
  const arr = `{${list.join(',')}}`;
  const res = await db.execute(sql`
    select accession, ticker, filing_url, '8-K' as kind from eightk_filings
     where accession = any(${arr}::text[]) and filing_url is not null
    union all
    select accession, ticker, filing_url, 'Form 4' as kind from insider_trades
     where accession = any(${arr}::text[]) and filing_url is not null`);
  const out = new Map();
  for (const r of (res.rows ?? res)) {
    if (!out.has(r.accession)) out.set(r.accession, { url: r.filing_url, kind: r.kind, ticker: r.ticker });
  }
  return out;
}
