import { db } from '../../../../lib/db';
import { isRenderableTicker, firstRenderable } from '../../../../lib/security-identity.mjs';
import { rankByImpact } from '../../../../lib/impact';
import { insiderTrades, congressTrades } from '../../../../lib/schema';
// ⚠️ ONE RULE FOR INSIDER DOLLARS — the homepage card publishes a cluster total and tiebreaks on it.
import { gatedTradesSql, sideTotalSql, valueWithheldSql } from '../../../../lib/insider-price-sanity.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../../../../lib/licensing/providers.mjs';
import { and, eq, inArray, desc, sql } from 'drizzle-orm';

export const runtime = 'nodejs';
export const maxDuration = 60;

const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const CRON_SECRET = process.env.CRON_SECRET;
const KV_BASE = 'https://powerful-grouper-86116.upstash.io';
const SNAPSHOT_TTL = 24 * 60 * 60;   // 24h — survives nights/weekends; rebuilt every ~15 min

async function kvGet(key) {
  try {
    const r = await fetch(`${KV_BASE}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    if (!r.ok) return null;
    const d = await r.json();
    if (!d?.result) return null;
    try { return JSON.parse(d.result); } catch { return d.result; }
  } catch { return null; }
}
async function kvSet(key, value, ttl) {
  await fetch(`${KV_BASE}/set/${encodeURIComponent(key)}?ex=${ttl}`, {
    method: 'POST', headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'text/plain' }, body: value,
  });
}

const fmtVal = (n) => {
  const v = Number(n);
  if (!v || isNaN(v)) return '—';
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toLocaleString('en-US')}`;
};

// Insider teaser: recent open-market P/S, value floor (≥$100k, relax $25k), capped 10.
async function buildInsiders() {
  const rows = await db.select({
    ticker: insiderTrades.ticker, executive: insiderTrades.executive, title: insiderTrades.title,
    action: insiderTrades.action, totalValue: insiderTrades.totalValue, filingDate: insiderTrades.filingDate,
  }).from(insiderTrades)
    .where(and(inArray(insiderTrades.action, ['BUY', 'SELL']), sql`insider_trades.superseded_by IS NULL`))
    .orderBy(desc(insiderTrades.filingDate), desc(insiderTrades.totalValue))
    .limit(40);
  const hi = rows.filter(r => Number(r.totalValue) >= 100000);
  const pick = hi.length >= 5 ? hi : rows.filter(r => Number(r.totalValue) >= 25000);
  return pick.slice(0, 10);
}

// Cluster buys: ≥3 distinct insiders, same ticker, 30d.
async function buildClusters() {
  // ⚠️ RANKED ON PEOPLE FIRST, WHICH IS WHY THIS ONE IS NOT CURRENTLY WRONG — and exactly why it was
  // worth fixing anyway. Measured on the live table, the top three are TSM (32 people), SPG (11) and
  // MTDR (10), so no unreconcilable figure reaches the card today. But the dollar total is PUBLISHED
  // on the homepage beside the count, and it is the tiebreak: the moment two tickers tie on people,
  // the order is decided by a figure that may be a warrant exercise misread by a factor of a thousand.
  // A latent version of the defect is still the defect.
  //
  // A cluster counts DISTINCT INSIDERS, so a superseded original and its correction are one person
  // counted twice — it inflates the buyer count as well as the dollar total.
  const r = await db.execute(sql`
    select w.ticker,
           count(distinct w.executive)::int as buyers,
           ${sql.raw(sideTotalSql('w', 'BUY'))} as "totalValue",
           ${sql.raw(valueWithheldSql('w'))}::int as "valueWithheld",
           max(w.transaction_date) as "lastBuy"
      from (${sql.raw(gatedTradesSql({
    since: `current_date - interval '30 days'`,
    sources: LICENSED_CANDLE_SOURCES_SQL,
    where: `and upper(t.action) = 'BUY'`,
  }))}) w
     group by w.ticker
    having count(distinct w.executive) >= 3
     order by count(distinct w.executive) desc, ${sql.raw(sideTotalSql('w', 'BUY'))} desc
     limit 5`);
  return (r.rows ?? r).map((x) => ({
    ticker: x.ticker, buyers: Number(x.buyers), totalValue: Number(x.totalValue),
    valueWithheld: Number(x.valueWithheld) || 0, lastBuy: x.lastBuy,
  }));
}

// Congress teaser: 3 newest trades (flat feed, mirrors /api/politicians?view=feed).
//
// ⚠️ "NEWEST" MEANS NEWEST DISCLOSED, AND THE CARD MUST SAY SO. This ordered by transactionDate,
// which is both a point-in-time violation — a member's trade is not news until it is disclosed,
// often 30-45 days later — and the reason the homepage led with an impossible row: SONY /
// Hon. Steve Cohen carries a transaction date of 2026-12-26 against a disclosure of 2026-02-09,
// a trade dated ten months AFTER it was disclosed. Sorting by transaction date floated that
// future date to the top of the public homepage.
//
// So: order and display by disclosure, and refuse rows whose dates cannot both be true. The bad
// row is left untouched in the table — this filters what we publish, it does not edit the source.
async function buildCongress() {
  return db.select({
    ticker: congressTrades.ticker, representative: congressTrades.representative, party: congressTrades.party,
    state: congressTrades.state, memberSlug: congressTrades.memberSlug, action: congressTrades.action,
    amountRange: congressTrades.amountRange, transactionDate: congressTrades.transactionDate,
    disclosureDate: congressTrades.disclosureDate,
  }).from(congressTrades)
    .where(sql`${congressTrades.ticker} is not null      -- matched, ticker-linked rows only
      and ${congressTrades.disclosureDate} is not null
      and ${congressTrades.disclosureDate} <= current_date
      and (${congressTrades.transactionDate} is null
           or ${congressTrades.transactionDate} <= ${congressTrades.disclosureDate})`)
    .orderBy(sql`${congressTrades.disclosureDate} desc nulls last`, desc(congressTrades.id))
    // ⚠️ THIS LIMIT IS THE HOMEPAGE'S ROW COUNT, NOT THE FETCH IN CatalystPit.jsx. When a snapshot
    // exists the component reads snap.congress and never calls /api/politicians at all, so the
    // table showed three rows no matter what the client asked for. Eight, for six displayed rows
    // plus margin: isRenderableTicker still runs on the way to the table and can drop a symbol
    // this query's `ticker is not null` accepted. Order and date semantics above are unchanged.
    .limit(8);
}

// NEVER WHITE: if there's no enriched news, synthesize headlines from real filings.
// Same gate as the cards: every headline here is titled with a ticker and links to /ticker/<sym>,
// so an unlisted issuer would render "NONE: …" and link to a page that cannot exist.
function storyFallback(insiders) {
  return insiders.filter(i => (i.action === 'BUY' || i.action === 'SELL') && isRenderableTicker(i.ticker)).slice(0, 5).map(i => ({
    title: `${i.ticker}: ${i.executive || 'Insider'} ${i.action === 'BUY' ? 'bought' : 'sold'} ${fmtVal(i.totalValue)}`,
    source: 'SEC Form 4', published: null, category: 'SEC', ticker: i.ticker, summary: '', image_url: null,
    url: `/ticker/${i.ticker}`,
  }));
}

// ⚠️ EVERY CARD HERE IS BUILT AROUND A LISTED SECURITY, SO EVERY CARD MUST NAME ONE.
//
// This selector used to take topBuys[0] and topBuys[1] unconditionally. It put
// "NONE · $9.8M · LIBERTY MUTUAL HOLDING CO INC." on the homepage: Form 4 carries an
// issuerTradingSymbol field, an unlisted issuer's filer types "NONE" into it, we stored the filing
// verbatim, and nothing between that row and the card ever asked whether the symbol was a symbol.
// The security was 5C Lending Partners Corp, a non-traded fund; Liberty Mutual was the 10% owner
// doing the buying, which is why the card was showing a buyer's name beside a non-ticker.
//
// firstRenderable keeps the existing ranking exactly — value for buys, recency for Congress — and
// walks DOWN it until it finds a candidate that can actually be identified. An ineligible candidate
// is skipped, never blanked: a card that hides the symbol while still featuring the event makes the
// same false claim more quietly. If nothing qualifies the card is omitted, and the UI's designed
// empty state is what a genuinely empty day looks like.
function buildCatalysts(insiders, clusters, congress) {
  const topBuys = insiders.filter(i => i.action === 'BUY').sort((a, b) => Number(b.totalValue) - Number(a.totalValue))
    .filter((i) => isRenderableTicker(i.ticker));
  const out = [];
  if (topBuys[0]) out.push({ kind: 'BUY', label: 'LARGEST OPEN-MARKET BUY', sym: topBuys[0].ticker, line: `${topBuys[0].executive || 'Insider'} bought`, value: fmtVal(topBuys[0].totalValue), date: topBuys[0].filingDate });
  const cluster = firstRenderable(clusters);
  if (cluster) out.push({ kind: 'BUY', label: 'CLUSTER BUY · 30D', sym: cluster.ticker, line: `${cluster.buyers} insiders bought`, value: fmtVal(cluster.totalValue), date: cluster.lastBuy });
  const cong = firstRenderable(congress);
  // The date on this card is the DISCLOSURE date — when the trade became public, which is the only
  // date a reader can act on. buildCongress already refuses rows where the two dates contradict.
  if (cong) out.push({ kind: cong.action === 'BUY' ? 'BUY' : cong.action === 'SELL' ? 'SELL' : 'OTHER', label: 'LATEST CONGRESS TRADE', sym: cong.ticker, line: `${cong.representative} ${cong.action === 'BUY' ? 'bought' : cong.action === 'SELL' ? 'sold' : 'traded'}`, value: cong.amountRange || '—', date: cong.disclosureDate });
  if (topBuys[1]) out.push({ kind: 'BUY', label: 'OPEN-MARKET BUY', sym: topBuys[1].ticker, line: `${topBuys[1].executive || 'Insider'} bought`, value: fmtVal(topBuys[1].totalValue), date: topBuys[1].filingDate });
  return out;
}

export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  if (!isVercelCron && request.headers.get('authorization') !== `Bearer ${CRON_SECRET}`)
    return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const startedAt = new Date().toISOString();
  const failed = [];
  const safe = async (label, fn, fallback) => {
    try { return await fn(); }
    catch (e) { console.error(`[pit_snapshot] ${label} failed: ${e.message}`); failed.push({ [label]: e.message }); return fallback; }
  };

  const [insiders, clusters, congress, storiesRaw] = await Promise.all([
    safe('insiders', buildInsiders, []),
    safe('clusters', buildClusters, []),
    safe('congress', buildCongress, []),
    safe('stories',  () => kvGet('catalystpit:top_stories'), null),
  ]);

  // ⚠️ RANK BEFORE SLICING, WITH THE SAME DESK THE NEWS PAGE USES.
  //
  // This took `.slice(0, 12)` off catalystpit:top_stories in whatever order the enrichment
  // happened to write it, and the homepage renders element 0 as its hero. Meanwhile /api/news
  // ranked the identical pool with impactOf. Two surfaces, one pool, two rules — so the News page
  // led with FOMC minutes while the front door led with "I have $125,000 in credit-card debt…".
  //
  // Ranking here means the snapshot itself is ordered, so every reader of pit_snapshot inherits
  // it rather than each one re-deciding. The slice keeps 12, exactly as before; only the order
  // it slices from has changed.
  const hasNews = Array.isArray(storiesRaw) && storiesRaw.length > 0;
  const stories = hasNews ? rankByImpact(storiesRaw).slice(0, 12) : storyFallback(insiders);
  const catalysts = buildCatalysts(insiders, clusters, congress);

  const snapshot = { generatedAt: startedAt, stories, catalysts, insiders, congress, earnings: [] };
  await safe('kv_write', () => kvSet('catalystpit:pit_snapshot', JSON.stringify(snapshot), SNAPSHOT_TTL), null);

  const summary = { generatedAt: startedAt, stories: stories.length, catalysts: catalysts.length,
    insiders: insiders.length, congress: congress.length,
    storiesSource: hasNews ? 'news' : 'filings-fallback', failed };
  console.log(`[pit_snapshot] ${JSON.stringify(summary)}`);
  return Response.json(summary, { status: failed.length ? 207 : 200 });
}
