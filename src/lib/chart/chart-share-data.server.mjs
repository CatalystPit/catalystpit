// THE FACTS A CHART SHARE CARD IS BUILT FROM, READ ONCE, SERVER-SIDE.
//
// ⚠️ ONE READER FOR THE PAGE AND THE IMAGE, because they are two requests for the same card and a
// second query is how a title comes to state a price the picture does not. The route calls this;
// the opengraph-image calls this; both get the same object.
//
// ⚠️ END-OF-DAY ONLY, AND THAT IS NOT A SIMPLIFICATION. An Open Graph image is fetched by a
// crawler with no session and then shown to everyone who sees the post, so it may carry nothing
// that is not public. Last close and the previous close are the EOD research product; intraday and
// real-time are the paid one and must never reach a public cache.
//
// ⚠️ AND THE SPARKLINE IS OUR OWN LICENSED CANDLES. ticker_daily_candles, restricted to the
// licensed source list, which is the same gate every other dollar figure on this site passes.
import { db } from '../db.js';
import { sql } from 'drizzle-orm';
import { LICENSED_CANDLE_SOURCES_SQL } from '../licensing/providers.mjs';
import { getTickerBundle } from '../ticker-seo.mjs';

/** How many sessions the sparkline draws. One trading year, which reads at card size. */
export const SPARK_SESSIONS = 250;

/**
 * Daily closes for the sparkline, newest last.
 *
 * ⚠️ BOUNDED AND SOURCE-GATED. A share URL is a public surface, so the query is a single indexed
 * read with a hard limit and the licensed-source predicate; it can never become a way to pull an
 * arbitrary amount of price history out of the database.
 */
async function closes(symbol) {
  try {
    const res = await db.execute(sql`
      select date, close from (
        select c.date, c.close
          from ticker_daily_candles c
         where c.ticker = ${symbol}
           and c.source = any(${sql.raw(LICENSED_CANDLE_SOURCES_SQL)})
           and c.close > 0
         order by c.date desc
         limit ${sql.raw(String(SPARK_SESSIONS))}
      ) t order by date asc`);
    return (res.rows ?? res).map((r) => Number(r.close)).filter((n) => Number.isFinite(n) && n > 0);
  } catch { return []; }
}

/**
 * Everything the card needs, or null when the symbol is not one we hold research for.
 *
 * `price` mirrors what the modal's card shows: the last close, the change from the previous close,
 * and the date the close belongs to. The 1-day change comes from the SAME performance block the
 * ticker page renders, so the card and the page cannot disagree about the move.
 */
export async function chartShareFacts(symbol) {
  const sym = String(symbol || '').toUpperCase();
  const [bundle, series] = await Promise.all([
    getTickerBundle(sym).catch(() => null),
    closes(sym),
  ]);
  if (!bundle?.public) return null;
  const p = bundle.public;
  const last = Number(p.market?.lastClose);
  const d1 = (p.performance?.changes || []).find((c) => c.key === 'd1') || null;
  const prev = d1 && Number.isFinite(Number(d1.fromClose)) ? Number(d1.fromClose) : null;

  return {
    symbol: sym,
    company: p.identity?.companyName || null,
    exchange: p.identity?.exchange || null,
    asOf: p.market?.asOf || p.performance?.asOf || null,
    // ⚠️ null, NEVER 0, when there is no close to state. The card renders a dash and omits the
    // change rather than drawing a flat line through zero.
    price: Number.isFinite(last) && last > 0 ? {
      last,
      prev,
      change: prev != null ? last - prev : null,
      pct: d1 && Number.isFinite(Number(d1.pct)) ? Number(d1.pct) : null,
      from: d1?.fromDate || null,
    } : null,
    series,
  };
}
