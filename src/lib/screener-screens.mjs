// ── RUNNING THE PUBLISHED SCREENS ON THE SERVER ────────────────────────────
//
// lib/screener-presets.mjs holds WHAT each screen asks and WHY it is legal to publish. This file
// runs them, and it exists so that the prose on the page and the rows under it come out of the same
// condition objects. See that file's PUBLIC_SCREENS header for the five rules; two of them are
// enforced here rather than merely documented:
//
//   RULE 2 — the ranking answers the screen's own question. Every screen names its own sort, and
//   the ordering below is the route's own rule, imported rather than restated: SORT_MAP for the
//   column, `nulls last` in BOTH directions, and the ticker tiebreak that keeps a tie stable.
//
//   RULE 3 — an empty screen and a broken screen are different answers. A screen that matched
//   nothing returns `rows: []` with `total: 0`, which the page renders as "nothing matched today".
//   A screen whose query threw returns null and is omitted entirely, because that is a fact about
//   us and not about the market.
//
// ── ⚠️ NULLS LAST, IN BOTH DIRECTIONS, AND THIS IS NOT A DETAIL ────────────
//
// Postgres orders NULLS FIRST on DESC and drizzle's desc() adds no NULLS clause, so every
// descending numeric sort this screener offered once returned a first page that was 100% nulls —
// the default view buried its own ranking under 14,828 empty rows. A null is "we do not know", and
// an unknown must never outrank a known value in a ranking view. Here it would be worse than in the
// interactive screener: six blank rows published as the answer to "which stocks are oversold".
//
// ── ⚠️ AND ONE QUERY PER SCREEN, NOT TWO ───────────────────────────────────
//
// The count comes from `count(*) over()`, which Postgres computes over the full result set BEFORE
// the limit is applied — so "6 of 412 matching" costs the same round trip as the six rows. Seven
// screens is then seven queries per revalidation window, not fourteen, and none of them per
// request: the page is statically regenerated every five minutes.
import { db } from './db.js';
import { screenerStocks } from './schema.js';
import { and, asc, sql } from 'drizzle-orm';
import { buildConds, SORT_MAP } from './screener-filters.js';
import { isProAggregateField } from './screener-entitlement.mjs';
import { PUBLIC_SCREENS, screenConditions } from './screener-presets.mjs';

/** Only the fields the page renders. Named, so a new column cannot arrive in the HTML by default. */
const FIELDS = {
  ticker: screenerStocks.ticker,
  company: screenerStocks.company,
  sector: screenerStocks.sector,
  industry: screenerStocks.industry,
  marketCap: screenerStocks.marketCap,
  price: screenerStocks.price,
  changePct: screenerStocks.changePct,
  volume: screenerStocks.volume,
  relVol: screenerStocks.relVol,
  rsi14: screenerStocks.rsi14,
  perf1m: screenerStocks.perf1m,
  perf3m: screenerStocks.perf3m,
  roe: screenerStocks.roe,
  netMargin: screenerStocks.netMargin,
  revGrowthTtm: screenerStocks.revGrowthTtm,
  pe: screenerStocks.pe,
};

/**
 * ⚠️ THE GUARD THAT MAKES RULE 5 STRUCTURAL RATHER THAN A PROMISE IN A COMMENT.
 *
 * A crawler is always a non-Pro caller, and /api/screener refuses a gated filter or sort to one. A
 * screen published here that used either would show a result the API would decline to the same
 * visitor a second later — the cached page and the live request disagreeing about entitlement.
 *
 * So a screen naming a gated field is DROPPED rather than corrected: silently rewriting its sort
 * would publish a list under a criteria sentence that no longer describes it.
 *
 * @returns {string|null} why the screen is ineligible, or null if it is fine
 */
export function ineligibleReason(screen) {
  // The MERGED conditions, not the bare preset: a floor could in principle introduce a gated key,
  // and a guard that checks a different object from the one the query runs is not a guard.
  const filters = screenConditions(screen);
  if (!filters) return `no preset named "${screen?.name}"`;
  for (const k of Object.keys(filters)) {
    if (isProAggregateField(k)) return `filters by the Pro aggregate field ${k}`;
  }
  if (isProAggregateField(screen.sort)) return `sorts by the Pro aggregate field ${screen.sort}`;
  for (const c of screen.columns || []) {
    if (isProAggregateField(c)) return `displays the Pro aggregate field ${c}`;
  }
  if (!SORT_MAP[screen.sort]) return `sorts by ${screen.sort}, which is not a whitelisted column`;
  return null;
}

/**
 * Run one screen.
 * @returns {Promise<{rows: object[], total: number}|null>} null on any failure (rule 3)
 */
async function runScreen(screen, { limit }) {
  try {
    const conds = buildConds(screenConditions(screen));
    // A screen with no compilable condition would return the whole universe under a criteria
    // sentence promising a filter. That is worse than returning nothing, so it returns nothing.
    if (!conds.length) return null;
    const where = conds.length === 1 ? conds[0] : and(...conds);
    const sortCol = SORT_MAP[screen.sort];
    const dirSql = screen.dir === 'asc' ? sql`asc` : sql`desc`;
    const rows = await db
      .select({ ...FIELDS, total: sql`count(*) over()`.mapWith(Number) })
      .from(screenerStocks)
      .where(where)
      .orderBy(sql`${sortCol} ${dirSql} nulls last`, asc(screenerStocks.ticker))
      .limit(limit);
    // ⚠️ AN EMPTY RESULT IS AN ANSWER AND IT REACHES THE PAGE AS ONE. count(*) over() produces no
    // row at all when nothing matched, so the total has to be 0 explicitly rather than undefined —
    // and `rows: []` with `total: 0` is what the page renders as "nothing matched", distinct from
    // the null this function returns when the query itself failed.
    if (!rows.length) return { rows: [], total: 0 };
    const total = rows[0].total ?? rows.length;
    return {
      rows: rows.map(({ total: _t, ...r }) => r),
      total,
    };
  } catch {
    return null;
  }
}

/**
 * Every eligible published screen, with its rows, its count and its criteria.
 *
 * @param {{limit?: number}} opts rows per screen
 * @returns {Promise<{screens: object[], updatedAt: string|null, universe: number|null}|null>}
 */
export async function runPublicScreens({ limit = 6 } = {}) {
  const eligible = [];
  const skipped = [];
  for (const s of PUBLIC_SCREENS) {
    const why = ineligibleReason(s);
    if (why) skipped.push({ slug: s.slug, why });
    else eligible.push(s);
  }
  if (skipped.length) {
    // Logged rather than thrown: a screen becoming ineligible is a configuration fact worth seeing
    // in the build output, and it must not take the other six down with it.
    console.warn(`[screener-screens] skipped ${skipped.length}: ${skipped.map((s) => `${s.slug} (${s.why})`).join('; ')}`);
  }
  if (!eligible.length) return null;

  const [results, meta] = await Promise.all([
    Promise.all(eligible.map((s) => runScreen(s, { limit }))),
    // ⚠️ THE ONE DATE THIS PAGE CAN HONESTLY PUBLISH, AND IT IS NOT A SESSION DATE. screener_stocks
    // carries updated_at — when the row was last rebuilt — and no column saying which trading
    // session its price came from. Labelling a rebuild timestamp as a market date would be
    // confusing one clock for another, which is a standing prohibition here, so the page says
    // "rebuilt" and says it of the rebuild.
    db.select({
      updatedAt: sql`max(${screenerStocks.updatedAt})`,
      universe: sql`count(*)`.mapWith(Number),
    }).from(screenerStocks).catch(() => [{}]),
  ]);

  const screens = [];
  for (let i = 0; i < eligible.length; i += 1) {
    const r = results[i];
    if (!r) continue;                     // rule 3 — a failed query is omitted, not shown as empty
    const s = eligible[i];
    screens.push({
      slug: s.slug,
      name: s.name,
      heading: s.heading,
      question: s.question,
      criteria: s.criteria,
      columns: s.columns,
      sort: s.sort,
      dir: s.dir,
      // ⚠️ THE CONDITIONS TRAVEL WITH THE SCREEN, AND LEAVING THEM OUT WAS A SHIPPED BUG. This
      // projection originally omitted `extra`, so screenHref — called on this object, not on the
      // PUBLIC_SCREENS entry — re-derived the conditions without the tradability floor. Production
      // served a criteria sentence promising a 100,000-share floor beside a link that applied none.
      // Carrying the exact object the query used removes the second computation entirely.
      filters: screenConditions(s),
      total: r.total,
      rows: r.rows,
    });
  }
  if (!screens.length) return null;

  const m = meta?.[0] || {};
  const iso = m.updatedAt ? new Date(m.updatedAt).toISOString() : null;
  return {
    screens,
    updatedAt: Number.isNaN(Date.parse(iso)) ? null : iso,
    universe: Number.isFinite(m.universe) ? m.universe : null,
  };
}
