// CROSS-SOURCE VIEWS — the data side.
//
// Reads the published Consensus board (never rebuilds it), adds the two things the views need that
// the board does not carry, and hands the rest to the pure module.
//
// ⚠️ A READ NEVER COMPUTES. Same rule as board-payload.js: readPublishedBoard(), never
// rebuildBoard(). A hundred visitors cost what one costs, and no visitor can trigger an evidence
// resolution however many of them arrive.
//
// ⚠️ AND IT CONTAINS NO SUBSCRIBER-SPECIFIC MARKET DATA, WHICH IS WHY IT CAN BE CACHED PUBLICLY.
// Every number here is either a disclosure (SEC, Congress, 13F — public by definition) or a
// completed-session figure from our own daily candles. No quote is fetched, no entitlement is
// resolved, and nothing realtime can reach the cache. See the route's Cache-Control.
import { readPublishedBoard } from '../consensus/refresh';
import { buildCrossViews, crossSourceRow, CROSS_VERSION } from './cross-source.mjs';
import { sourceLinks } from '../sec/filing-links.mjs';

export { sourceLinks };

/** How many sessions of history the relative-volume baseline averages over. */
const RELVOL_BASELINE = 30;
/** A baseline thinner than this is not a baseline; the figure is withheld instead of published. */
const RELVOL_MIN_SESSIONS = 20;

/**
 * Relative volume per ticker, from the daily candles we already store.
 *
 * ⚠️ WHY NOT screener_stocks.rel_vol. That column is populated for 2,442 of 18,056 rows because the
 * nightly rebuild computes technicals for a capped slice of the universe — 31 of the 157 names on
 * the Consensus board. Reading it here would make the figure present or absent for reasons that
 * have nothing to do with the ticker. The board is ~157 names, so computing it directly costs one
 * query (measured: 317ms for all 157) and covers every row.
 *
 * ⚠️ IT IS A COMPLETED-SESSION FIGURE AND THE SESSION TRAVELS WITH IT. Of 157 board tickers, 146
 * had a candle for the last completed session and 11 did not — one was seven weeks old. A 13.8x
 * reading from three weeks ago presented as today's volume would be the exact failure the quote
 * path already guards against, so each row carries its own date and the UI prints it.
 */
export async function relativeVolume(db, sql, tickers) {
  const list = (tickers || []).filter(Boolean);
  if (!list.length) return new Map();
  // ⚠️ A POSTGRES ARRAY LITERAL, NOT A JS ARRAY. `any(${jsArray}::text[])` through drizzle binds the
  // array as a single parameter the driver cannot type, and the query fails — swallowed by the
  // caller's catch into a silently absent column. build-context.mjs builds the same `{A,B,C}`.
  const arr = `{${list.join(',')}}`;
  const res = await db.execute(sql`
    with recent as (
      select ticker, date, volume,
             row_number() over (partition by ticker order by date desc) rn
        from ticker_daily_candles
       where ticker = any(${arr}::text[]) and volume > 0)
    select ticker,
           max(date) filter (where rn = 1)::text as session,
           max(volume) filter (where rn = 1) as last_vol,
           avg(volume) filter (where rn between 2 and ${RELVOL_BASELINE + 1}) as baseline,
           count(*) filter (where rn between 2 and ${RELVOL_BASELINE + 1})::int as sessions
      from recent
     where rn <= ${RELVOL_BASELINE + 1}
     group by ticker`);
  const out = new Map();
  for (const r of (res.rows ?? res)) {
    const base = Number(r.baseline);
    const last = Number(r.last_vol);
    if (!(r.sessions >= RELVOL_MIN_SESSIONS) || !(base > 0) || !(last > 0)) continue;
    out.set(r.ticker, { relVol: Math.round((last / base) * 100) / 100, session: r.session });
  }
  return out;
}

/**
 * Every cross-source view, from one read of the published board.
 *
 * @returns {{version, builtAt, status, views, degraded, message?}}
 */
export async function buildCrossSourcePayload({ limit = 15 } = {}) {
  const { payload, status } = await readPublishedBoard();
  if (!payload) {
    // ⚠️ DEGRADED IS NOT "NOTHING IS HAPPENING". An empty view set served as success would read as
    // a quiet market; it means the evidence board could not be read.
    return {
      version: CROSS_VERSION, status, degraded: true, views: {},
      message: 'The evidence board is unavailable. This is not a statement that nothing is happening.',
    };
  }
  const rows = payload.rows || [];
  const tickers = rows.map((r) => r.ticker).filter(Boolean);

  const [{ db }, { sql }] = await Promise.all([import('../db'), import('drizzle-orm')]);
  // Both are best effort: a missing volume figure or a missing link omits a field, never a row.
  // ⚠️ BEST EFFORT, BUT NEVER SILENT. Both of these failed for a week of development because an
  // array was bound as a JS value instead of a Postgres array literal, and the catch turned a
  // broken query into a column that was simply always absent. A swallowed error that removes
  // information from the page has to say so somewhere.
  const [vol, links] = await Promise.all([
    relativeVolume(db, sql, tickers)
      .catch((e) => { console.log(`[cross-source] relative volume unavailable: ${e.message}`); return new Map(); }),
    sourceLinks(db, sql, rows.flatMap((r) => (r.canonical?.families || []).flatMap((f) => f.refs || [])))
      .catch((e) => { console.log(`[cross-source] source links unavailable: ${e.message}`); return new Map(); }),
  ]);

  const prepared = rows.map((r) => {
    const v = vol.get(r.ticker) || null;
    const refs = (r.canonical?.families || []).flatMap((f) => (f.refs || []).map((a) => ({ family: f.family, accession: a })));
    // ⚠️ ONE LINK PER FORM TYPE, NOT FOUR IDENTICAL ONES. The first pass produced
    // "Form 4 · Form 4 · Form 4 · Form 4" — four undifferentiated links a reader cannot choose
    // between, and the same mistake as counting four filings from one family as four sources. The
    // newest filing of each kind is the one worth opening; everything else is on the ticker page.
    const rowLinks = [];
    for (const { accession } of refs) {
      const hit = links.get(accession);
      if (!hit || rowLinks.some((l) => l.label === hit.kind)) continue;
      rowLinks.push({ label: hit.kind, url: hit.url });
      if (rowLinks.length >= 3) break;
    }
    return crossSourceRow(r, {
      relVol: v?.relVol ?? null,
      relVolSession: v?.session ?? null,
      links: rowLinks,
    });
  }).filter(Boolean);

  return {
    version: CROSS_VERSION,
    status,
    builtAt: payload.builtAt ?? null,
    degraded: false,
    views: buildCrossViews(prepared, { limit }),
  };
}
