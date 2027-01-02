// ONE COMMAND THAT ANSWERS "IS THIS SAFE TO RELEASE". `npm run verify:release`
//
// ⚠️ THIS EXISTS BECAUSE DEFECTS WERE BEING FOUND BY THE OWNER, AFTER RELEASE, ONE AT A TIME. Every
// suite it runs already existed; what did not exist was a single command, a grouping that says what
// each group protects, and an honest distinction between "the code regressed" and "a scheduled
// production job has not run yet". Those two were being reported as the same red line, which is how a
// suite becomes something people stop reading.
//
// ── THE FOUR KINDS OF CHECK, KEPT APART ─────────────────────────────────────
//
//   fixture      pure functions and fixed inputs. No database, no network. Deterministic for ever.
//   integration  real SQL against a DISPOSABLE Postgres, including the write paths.
//   live         bounded READ-ONLY queries against production, to catch data-shaped defects.
//   production   the state of scheduled jobs. NOT a code check — reported separately and never
//                allowed to fail a release on its own, because a pending cron is not a regression.
//
// A release gate that conflates the last of those with the first three is a gate that goes red for
// reasons nobody can act on, and then gets ignored.
//
// Usage:
//   npm run verify:release                  everything available
//   npm run verify:release -- --group=2     one group
//   npm run verify:release -- --kind=fixture        deterministic only, no database at all
//   npm run verify:release -- --fast        the pull-request subset
//   TEST_DATABASE_URL=… npm run verify:release      enables the integration group
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Read a KEY=value env file without a shell. Values may contain `&`, `#` and spaces. */
function parseEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m || /^\s*#/.test(line)) continue;
    out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=')[1];
const has = (n) => process.argv.includes(`--${n}`);
const ONLY_GROUP = arg('group');
const ONLY_KIND = arg('kind');
// 'fixture' means deterministic AND needing nothing configured. The build has its own kind because it
// needs a Clerk key; ask for it explicitly with --kind=build or get it from a full run.
const FAST = has('fast');
const HOOK = './scripts/lib/node-resolve-hook.mjs';
const DB_HOOK = './scripts/lib/disposable-db-hook.mjs';

// ⚠️ `fast` IS A PROPERTY OF THE CHECK, NOT A SEPARATE LIST. One registry; the pull-request subset is
// a filter over it, so a check cannot be in the comprehensive run and silently missing from the quick
// one, or exist in neither.
const CHECKS = [
  // ── 1. BUILD AND CODE INTEGRITY ───────────────────────────────────────────────────────────────
  // ⚠️ THE BUILD IS NOT CREDENTIAL-FREE, AND CALLING IT A FIXTURE WAS WRONG. Next needs a Clerk
  // publishable key at build time, so on a checkout with no .env.build.local it fails — which is what
  // made the CI run red while reporting the group as "no database, no vendor, no credentials". A check
  // that needs configuration must say so, or its absence looks like a code defect. Its own kind, run
  // whenever the environment file exists.
  { group: 1, kind: 'build', fast: true, name: 'build', label: 'production build compiles',
    cmd: ['npx', 'next', 'build'], env: 'build', needsEnvFile: '.env.build.local' },
  { group: 1, kind: 'live', fast: true, name: 'stale-candles-sql',
    label: 'the shipped staleness SQL parses and executes', script: 'verify-stale-candles-sql.mjs' },
  { group: 1, kind: 'fixture', fast: true, name: 'academy',
    label: 'all Academy lessons, sources, links, video publication gate and structured data', script: 'verify-academy.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'ops-recovery',
    label: 'market-wide successor coverage and insider alert failure recovery', script: 'verify-ops-recovery.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'stale-candles-workload',
    label: 'indexed staleness query preserves full results in a partial archive and retains coverage alarm', script: 'verify-stale-candles-workload.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'seed-failure-classes',
    label: 'vendor refusals classify, no database needed', script: 'verify-seed-failure-classes.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'eod-pacing',
    label: 'append workers overlap latency without exceeding licensed pacing or deadline', script: 'verify-eod-pacing.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'neon-institution-session-workload',
    label: 'actual SQL preserves institutional evidence and bounded session counts, including sparse archives', script: 'verify-neon-institution-session-workload.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'structure-pending-read',
    label: 'coalesce only pending identical structure reads without caching settled rows', script: 'verify-structure-pending-read.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'trusted-floor-workload',
    label: 'trusted news floor SQL preserves canonical row updates', script: 'verify-trusted-floor-workload.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'structure-public-presentation',
    label: 'full market structure is identical across all public access levels', script: 'verify-structure-presentation.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'structure-egress',
    label: 'HLC-only consensus structure preserves full evidence family and public OHLCV loader', script: 'verify-structure-egress.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'neon-candle-workload',
    label: 'disjoint candle projections preserve consumer rows and snapshot cron freshness', script: 'verify-neon-candle-workload.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'neon-prewarm',
    label: 'lower scheduled database prewarm work without losing chart coverage or entitlement gates', script: 'verify-neon-prewarm.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'neon-cost-snapshot',
    label: 'read-only query attribution with reset-aware exact deltas and no raw query text', script: 'verify-neon-cost-snapshot.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'scoped-feed-state',
    label: 'poll only selected feed-state keys and use a single SEC projection row', script: 'verify-scoped-feed-state.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'indexed-press-evidence',
    label: 'indexed news evidence preserves the original selection, time window, sort and limit', script: 'verify-indexed-press-evidence.mjs', pure: true },
  { group: 1, kind: 'fixture', fast: true, name: 'wire-maintenance-policy',
    label: 'preserve fresh news maintenance and backlog recovery without duplicate quiet sweeps', script: 'verify-wire-maintenance-policy.mjs', pure: true },

  { group: 2, kind: 'fixture', fast: true, name: 'institution-clock',
    label: 'retrospective 13F breadth, licensed reactions and completed-session technicals', script: 'verify-institution-clock.mjs', pure: true },

  // ── 2. FINANCIAL DATA INTEGRITY ───────────────────────────────────────────────────────────────
  { group: 2, kind: 'live', fast: true, name: 'insider-net-parity',
    label: 'one insider eligibility and sign rule, every surface', script: 'verify-insider-net-parity.mjs' },
  { group: 2, kind: 'live', fast: true, name: 'insider-price-sanity',
    label: 'irreconcilable figures withheld, exercises never judged', script: 'verify-insider-price-sanity.mjs' },
  { group: 2, kind: 'live', fast: true, name: 'economic-identity',
    label: 'one economic transaction counted once, none merged wrongly', script: 'verify-economic-identity.mjs' },
  // ⚠️ THE DAY, NOT THE FILING. TSM files thirty Form 4s on one date; this proves all thirty are
  // ingested whole, attributed to one issuer, kept apart by the duplicate rule and served to a reader.
  // ⚠️ ONE RSI. The screener's column and the chart's line were two formulas disagreeing by up to
  // 18.93 points on the most-traded symbols; this proves they are now one function.
  { group: 2, kind: 'live', fast: true, name: 'indicator-authority',
    label: 'the screener column is the number the chart draws', script: 'verify-indicator-authority.mjs' },
  // ⚠️ THE SQL AND THE JS ARE ONE RULE. The duplicate rule had two implementations and only one was
  // corrected; the JS went on merging twelve independent directors while every fixture tested the SQL.
  // ⚠️ THE EVIDENCE THE DUPLICATE RULE NEEDS, AND THAT ITS ABSENCE COSTS NO FILING — which matters
  // because this release deploys the code BEFORE the migration.
  { group: 2, kind: 'integration', fast: false, name: 'reporting-owners',
    label: 'the reporting-owner set is recorded and never fails an ingest',
    script: 'verify-reporting-owners.mjs' },
  { group: 2, kind: 'integration', fast: false, name: 'econ-parity',
    label: 'the SQL and the JS duplicate rule answer identically', script: 'verify-econ-parity.mjs',
  },
  { group: 2, kind: 'live', fast: true, name: 'same-day-accessions',
    label: 'a day of many Form 4s is ingested and served whole', script: 'verify-same-day-accessions.mjs' },
  { group: 2, kind: 'fixture', fast: true, name: 'screener-fiscal-quality',
    label: 'Filed capital, operating EBITDA, ROIC and same-filing EPS comparisons', script: 'verify-screener-fiscal-quality.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'screener-debt-evidence',
    label: 'Filed debt and financing lease scope; reject ambiguous amounts', script: 'test-fiscal-debt-evidence.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'screener-recovery-evidence',
    label: 'Exact filing recovery, stale anchors, source mutations and preferred claims', script: 'test-fiscal-recovery.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'screener-disjoint-recovery',
    label: 'Reviewed disjoint term and lease scope; inclusive totals and exact source guards', script: 'test-fiscal-disjoint-recovery.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'screener-recovery-writes',
    label: 'Only additive reviewed updates; atomic transaction and changed snapshot refusal', script: 'test-write-reviewed-debt.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'screener-annual-metrics',
    label: 'Fiscal revenue growth and price/free-cash-flow provenance', script: 'verify-screener-annual-metrics.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'fundamental-supplement',
    label: 'SEC fiscal-period, issuer and missing-data repair', script: 'verify-fundamental-supplement.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'market-cap-authority',
    label: 'issuer classes, ADR ratios, completed closes, split checks and screener/heatmap parity', script: 'verify-market-cap-authority.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'history-repair-guards',
    label: 'bounded vendor history recovery, identity and provenance guards', script: 'verify-history-repair.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'performance-metrics',
    label: 'YTD, beta, extremes and quote fields from known inputs', script: 'verify-performance-metrics.mjs', pure: true },
  { group: 2, kind: 'fixture', fast: true, name: 'volume-staleness',
    label: 'stale volume policy across consecutive rebuilds', script: 'verify-volume-staleness.mjs', pure: true },
  { group: 2, kind: 'live', fast: false, name: 'session-volume',
    label: 'relative volume denominators', script: 'verify-session-volume.mjs' },
  { group: 2, kind: 'live', fast: false, name: 'screener-coverage',
    label: 'screener column coverage', script: 'verify-screener-coverage.mjs' },
  { group: 2, kind: 'integration', fast: false, name: 'rebuild-write-path',
    label: 'the real rebuild write path, disposable Postgres', script: 'verify-rebuild-write-path.mjs', db: true },

  // ── 3. PRODUCT CONSISTENCY ────────────────────────────────────────────────────────────────────
  { group: 3, kind: 'fixture', fast: true, name: 'home-breadth-symbol-change',
    label: 'real breadth SQL uses completed sessions and verified successors still alarm', script: 'verify-home-breadth-and-symbol-change.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'home-market-etfs',
    label: 'market tiles display the exact listed ETF used for quotes and charts', script: 'verify-home-market-etfs.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'screener-source-policy',
    label: 'No unsourced short-interest filter, rank or payload', script: 'test-screener-source-policy.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'screener-layout',
    label: 'data-backed columns, sort parity, custom layout and exact ticker list', script: 'verify-screener-layout.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'screener-evidence',
    label: 'screener evidence uses stored values and active cutoffs', script: 'verify-screener-evidence.mjs', pure: true },
  { group: 3, kind: 'live', fast: true, name: 'discovery-links',
    label: 'every Market Discovery destination returns its panel rows', script: 'verify-discovery-links.mjs' },
  { group: 3, kind: 'live', fast: true, name: 'screen-links',
    label: 'preset round trips, research routes, malformed links', script: 'verify-screen-links.mjs' },
  { group: 3, kind: 'live', fast: false, name: 'saved-screen-lifecycle',
    label: 'saved screens keep their ranking', script: 'verify-saved-screen-lifecycle.mjs' },
  { group: 3, kind: 'live', fast: false, name: 'near-zero-distance',
    label: 'exact-zero distance filters', script: 'verify-near-zero-distance.mjs' },
  { group: 3, kind: 'fixture', fast: true, name: 'market-identity-auth',
    label: 'Exact off-board identities, safe sign-in destinations and preview authentication navigation', script: 'verify-market-identity-auth.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'research-workspace',
    label: 'Exact ratio inputs, archived observation arithmetic, list ownership, portfolio grouping and news filters', script: 'verify-research-workspace.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'earnings-portfolio-watchlist',
    label: 'Reporting-date truth, account-scoped watchlist preferences and complete hypothetical portfolio history', script: 'verify-earnings-portfolio-watchlist.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'ticker-research-history',
    label: 'exact-period statements, source links, technical calculations and SEC cache guards', script: 'verify-ticker-research-history.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'calendar-portfolio-alerts',
    label: 'Official schedules, estimated earnings, recorded portfolio math and customizable alerts', script: 'verify-calendar-portfolio-alerts.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'portfolio-activity-postgres',
    label: 'Private ledger and holding atomicity in disposable Postgres', script: 'verify-portfolio-activity-postgres.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'market-research-expansion',
    label: 'Exact SEC series holdings, FINRA rankings, factor maps, licensed chart discovery and bounded archive comparisons', script: 'verify-market-research-expansion.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'charting-and-comparison',
    label: 'bounded chart layouts, account-isolated preferences, exact common-session returns and filed statements', script: 'verify-charting-and-comparison.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'chart-account-isolation',
    label: 'chart drawing and settings separation for resolved accounts', script: 'verify-chart-account-isolation.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'chart-bar-cache',
    label: 'bounded daily candle cache, entitlement-sensitive intraday refusal', script: 'verify-chart-bar-cache.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'chart-symbol-change',
    label: 'symbol and account response race guards, correct drawing scope', script: 'verify-chart-symbol-change.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'chart-data-boundary',
    label: 'daily chart licenses, completed sessions and disclosure completeness', script: 'verify-chart-data-boundary.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'evidence-markers',
    label: 'all visible insider buy and sell labels, public-time placement, and verified amounts', script: 'verify-evidence-markers.mjs', pure: true },
  { group: 3, kind: 'fixture', fast: true, name: 'evidence-visibility',
    label: 'default evidence labels and working hide/show controls', script: 'verify-evidence-visibility.mjs', pure: true },
  { group: 3, kind: 'live', fast: true, name: 'chart-insider-attribution',
    label: 'no arrow attributes another person\'s purchase', script: 'verify-chart-insider-attribution.mjs' },
  { group: 3, kind: 'live', fast: false, name: 'chart',
    label: 'chart bounds, chronology, returns', script: 'verify-chart.mjs' },
  { group: 3, kind: 'live', fast: false, name: 'screener-screens',
    label: 'the seven research screens', script: 'verify-screener-screens.mjs' },

  // ── 4. PIPELINE RELIABILITY ───────────────────────────────────────────────────────────────────
  { group: 4, kind: 'integration', fast: false, name: 'seed-queue-fairness',
    label: 'every waiting symbol is reached; dead symbols back off', script: 'verify-seed-queue-fairness.mjs', db: true },
  { group: 4, kind: 'integration', fast: false, name: 'seed-new-tickers',
    label: 'a verified symbol seeds its own history', script: 'verify-seed-new-tickers.mjs', db: true, vendor: true },
  { group: 4, kind: 'live', fast: true, name: 'pipelines',
    label: 'every tracked job has a schedule and a heartbeat', script: 'verify-pipelines.mjs' },
  { group: 4, kind: 'fixture', fast: true, name: 'launch-integrity',
    label: 'pricing, public access, alert eligibility and disclosure dates', script: 'verify-launch-integrity.mjs', pure: true },
  { group: 4, kind: 'live', fast: false, name: 'evidence-consensus-audit',
    label: 'consensus board access and publication', script: 'verify-evidence-consensus-audit.mjs' },
  { group: 4, kind: 'live', fast: false, name: 'insider-officer-role',
    label: 'officer role resolution and relation flags', script: 'verify-insider-officer-role.mjs' },
  { group: 4, kind: 'live', fast: false, name: 'monitoring',
    label: '/api/health reports per-job state', script: 'verify-monitoring.mjs' },

  // ── 5. SEO AND PUBLIC PAGE INTEGRITY ──────────────────────────────────────────────────────────
  { group: 5, kind: 'live', fast: true, name: 'llms-txt',
    label: 'llms.txt and the sitemap inventory agree', script: 'verify-llms-txt.mjs' },
  { group: 5, kind: 'fixture', fast: true, name: 'filing-research',
    label: 'published research arithmetic, sources, canonical URLs, sitemap, AI directory and RSS agree', script: 'verify-filing-research.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'market-wide-search-growth',
    label: 'Universe-wide stock answers, original disclosure statistics, cutoff-safe insider report, evidence and discoverability', script: 'verify-market-wide-search-growth.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'organic-recovery',
    label: 'Organic discovery recovery, dated quotes, SEC item co-report study and exclusion cohorts', script: 'verify-organic-recovery.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'distribution-evidence',
    label: 'All canonical distribution links, actual AI source comparisons, weekly purchase graphic', script: 'verify-distribution-evidence.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'distribution-assets',
    label: 'Stock-wide public disclosure graphics, weekly buying and issuer activity distribution', script: 'verify-distribution-assets.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'acquisition-nine',
    label: 'All-stock source-linked disclosure RSS, weekly report and original article', script: 'verify-acquisition-nine.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'visibility-roadmap',
    label: 'Independent homepage streams, public directory discovery, tool methodology and missing-data truth', script: 'verify-visibility-roadmap.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'sitewide-growth',
    label: 'Public ticker summaries, source-linked guides, current research and discovery paths', script: 'verify-sitewide-growth.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'growth-master',
    label: 'Consolidated nine-stage growth coverage, public citations, feature distribution and source arithmetic', script: 'verify-growth-master.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'search-intents',
    label: 'Whole ticker search intent inventory, real public facts, feature routing and measured query opportunities', script: 'verify-search-intents.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'equity-eligibility',
    label: 'All named stock/ADR profiles, canonical coverage, unsupported symbol guard', script: 'verify-equity-eligibility.mjs', pure: true },
  { group: 5, kind: 'live', fast: true, name: 'equity-eligibility-live',
    label: 'Whole actual equity inventory, eligibility parity and bounded real page bundles (read-only)', script: 'verify-equity-eligibility-live.mjs', server: true },
  { group: 5, kind: 'fixture', fast: true, name: 'discovery-reconciliation',
    label: 'Editorial discovery, citation identity and full ticker reconciliation', script: 'verify-discovery-reconciliation.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'pro-benefits',
    label: 'Shared free research and ad-only upsell claims', script: 'verify-pro-benefits.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'recommendation-visibility',
    label: 'Direct AI recommendation cohort and current public research pricing claims', script: 'verify-recommendation-visibility.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'growth-followup',
    label: 'All-ticker acquisition queue, measured AI panel and public sharing campaigns', script: 'verify-growth-followup.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'growth-ops',
    label: 'Universal alphabetical coverage, SEC topic dataset, measured organic acquisition and bot-log reporting', script: 'verify-growth-ops.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'universe-research',
    label: 'Market-wide search observatory, industry cohorts, stock comparisons and historical SEC evidence', script: 'verify-universe-research.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'market-wide-catalysts',
    label: '7,000-symbol event dossiers, original news, crosslinks, evidence and targeted refresh', script: 'verify-market-wide-catalysts.mjs', pure: true },
  { group: 5, kind: 'fixture', fast: true, name: 'organic-growth',
    label: 'coverage-aware stock metadata, public research sitemap and crawl directives', script: 'verify-organic-growth.mjs', pure: true },
  { group: 5, kind: 'live', fast: false, name: 'rooms-ssr',
    label: 'every indexable room server-renders its rows', script: 'verify-rooms-ssr.mjs' },
  { group: 5, kind: 'live', fast: false, name: 'impact',
    label: 'impact tiers and 8-K ordering', script: 'verify-impact.mjs' },

  // ── 6. USER EXPERIENCE ────────────────────────────────────────────────────────────────────────
  { group: 6, kind: 'fixture', fast: true, name: 'news-presentation',
    label: 'public news preserves headlines, filings, ticker filters and publisher text',
    script: 'verify-news-presentation.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'news-media',
    label: 'publisher images are genuine and unavailable images fall back to text',
    script: 'verify-news-media.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'news-ticker-filter',
    label: 'news ticker search and trending filters preserve matches',
    script: 'verify-news-ticker-filter.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'index-membership',
    label: 'dated benchmark membership, class grouping, cache isolation and preferred exclusion', script: 'verify-index-membership.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'heatmap-classification',
    label: 'affirmative equity classification and shared health population', script: 'verify-heatmap-classification.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'heatmap-layout',
    label: 'heatmap windows, geometry and eligible universe', script: 'verify-heatmap.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'heatmap-sector-summary',
    label: 'sector aggregation and missing data', script: 'verify-sector-summary.mjs', pure: true },
  { group: 6, kind: 'fixture', fast: true, name: 'heatmap-presentation',
    label: 'equal-weight tiles, constituent ordering and entitlement parity', script: 'verify-heatmap-presentation.mjs', pure: true },
  { group: 6, kind: 'preview', fast: false, name: 'heatmap-index-api',
    label: 'served benchmark members, coverage, unique companies and preferred exclusion', script: 'verify-heatmap-index-api.mjs', needsEnv: 'PREVIEW_URL' },
  { group: 6, kind: 'preview', fast: false, name: 'heatmap-interaction-browser',
    label: 'heatmap sizing, drilldown and mobile constituent interaction', script: 'verify-heatmap-interaction-browser.mjs', needsEnv: 'PREVIEW_URL' },
  // ⚠️ THE PREVIEW IN A REAL BROWSER. Overflow needs layout and a signup gate needs rendered text;
  // neither is visible to a fetch of the HTML. Takes the preview URL in PREVIEW_URL.
  { group: 6, kind: 'preview', fast: false, name: 'screener-evidence-browser',
    label: 'screener evidence drawer on desktop and mobile',
    script: 'verify-screener-evidence-browser.mjs', needsEnv: 'PREVIEW_URL' },
  { group: 6, kind: 'preview', fast: false, name: 'preview-viewports',
    label: 'the preview fits 1920/1440/1366/768/390 and gates no research',
    script: 'verify-preview-viewports.mjs', needsEnv: 'PREVIEW_URL' },
  // ⚠️ EVERY VIEW AT EVERY WINDOW, BECAUSE THE WINDOW DECIDES THE CACHE KEY. Three /api/insiders views
  // answered 500 for every window but `30d`, and `30d` is the one window production keeps warm — so a
  // single-window check, and a fully green gate, saw nothing. Needs a deployment, like the sweep above.
  { group: 6, kind: 'preview', fast: false, name: 'insiders-api',
    label: 'every /api/insiders view answers at every supported window',
    script: 'verify-insiders-api.mjs', needsEnv: 'PREVIEW_URL' },
  // Render the critical interactive controls during the PR gate, including private workspace fixtures.
  { group: 6, kind: 'live', fast: true, name: 'render',
    label: 'pages render their controls and states', script: 'verify-render.mjs' },

  // ── 7. BILLING AND ALERT DELIVERY (from PR #14) ───────────────────────────────────────────────
  //
  // ⚠️ IN THE GATE, NOT BESIDE IT. PR #14 shipped two suites and nothing ran them automatically —
  // which is the same gap this whole file exists to close. Both are already isolated by design: the
  // first touches no network, credential or database, and the second runs an in-process Postgres
  // (@electric-sql/pglite, a devDependency — no service, no container, no subscription).
  //
  // ⚠️ AND THEY ARE `fast`. Ad-free parity is the product's only paid promise and alert delivery is
  // the thing a subscriber notices first; both run in under two seconds, so there is no argument for
  // deferring them to the expensive tier.
  { group: 7, kind: 'fixture', fast: true, name: 'ad-free-delivery',
    label: 'ad parity, webhook replay, checkout, queue caps', script: 'verify-ad-free-delivery.mjs', pure: true },
  { group: 7, kind: 'fixture', fast: true, name: 'ad-free-postgres',
    label: 'alert recovery and pagination, in-process Postgres', script: 'verify-ad-free-postgres.mjs', pure: true },
];

// ⚠️ PRODUCTION JOB STATE IS REPORTED, NOT GATED. A scheduled run that has not happened yet is not a
// regression in the code under review, and failing a release for it trains everyone to pass `--force`.
const PRODUCTION_WATCH = [
  { job: 'fear-greed', note: 'daily 09:20 UTC; the 2026-12-19 run failed BEFORE the panel-cache fix landed at 16:35 UTC' },
  { job: 'eod-seed', note: 'new in this release; first verdict arrives with the next eod-append invocation' },
  { job: 'screener-staleness', note: 'new in this release; first verdict arrives with the next 08:30 UTC rebuild' },
];

const want = (c) => (!ONLY_GROUP || String(c.group) === ONLY_GROUP)
  && (!ONLY_KIND || c.kind === ONLY_KIND)
  && (!FAST || c.fast)
  && (c.script ? existsSync(`scripts/${c.script}`) : true);

const run = (cmd, args, env) => new Promise((resolve) => {
  const t0 = Date.now();
  const child = spawn(cmd, args, { shell: true, env: { ...process.env, ...env } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => resolve({ code, out, ms: Date.now() - t0 }));
});

const GROUPS = {
  1: 'BUILD AND CODE INTEGRITY', 2: 'FINANCIAL DATA INTEGRITY', 3: 'PRODUCT CONSISTENCY',
  4: 'PIPELINE RELIABILITY', 5: 'SEO AND PUBLIC PAGE INTEGRITY', 6: 'USER EXPERIENCE',
  7: 'BILLING AND ALERT DELIVERY',
};

const results = [];
const skipped = [];
let lastGroup = null;

for (const c of CHECKS.filter(want)) {
  if (c.group !== lastGroup) { console.log(`\n═══ ${c.group}. ${GROUPS[c.group]} ═══`); lastGroup = c.group; }
  // ⚠️ A CHECK THAT CANNOT RUN IS REPORTED AS SKIPPED, NEVER AS PASSED. The integration group needs a
  // disposable database and the vendor group needs a key; silently treating their absence as success
  // is how a CI run goes green having tested nothing.
  if (c.db && !process.env.TEST_DATABASE_URL) {
    skipped.push([c.name, 'TEST_DATABASE_URL is not set — disposable Postgres required']);
    console.log(`  SKIP  ${c.label}  (no disposable database)`);
    continue;
  }
  // ⚠️ THE KEY IS READ FROM THE FILE THE CHILD WILL BE GIVEN, not from this process. The first run
  // skipped the vendor check for want of a key that .env.local had all along — the child gets it via
  // --env-file, so gating on the PARENT's environment reported a capable check as unrunnable.
  if (c.needsEnvFile && !existsSync(c.needsEnvFile)) {
    skipped.push([c.name, `${c.needsEnvFile} is absent — this check needs build-time configuration`]);
    console.log(`  SKIP  ${c.label}  (no ${c.needsEnvFile})`);
    continue;
  }
  // ⚠️ A CHECK THAT NEEDS A URL NOBODY SUPPLIED HAS NOT FAILED. preview-viewports needs a deployment
  // to point at; without PREVIEW_URL it reported FAILING next to real defects, which is the same
  // mistake as the build calling itself credential-free — a configuration gap wearing a defect's coat.
  if (c.needsEnv && !process.env[c.needsEnv] && !parseEnvFile('.env.local')[c.needsEnv]) {
    skipped.push([c.name, `${c.needsEnv} is not set — this check needs a deployment to point at`]);
    console.log(`  SKIP  ${c.label}  (no ${c.needsEnv})`);
    continue;
  }
  if (c.vendor && !process.env.TIINGO_API_KEY && !parseEnvFile('.env.local').TIINGO_API_KEY) {
    skipped.push([c.name, 'TIINGO_API_KEY is not set — this check calls the real feed']);
    console.log(`  SKIP  ${c.label}  (no vendor key)`);
    continue;
  }

  let r;
  if (c.cmd) {
    // ⚠️ THE BUILD'S ENVIRONMENT IS PARSED HERE, NOT SOURCED BY A SHELL. `set -a && . ./.env.build.local`
    // is how a person runs it, and it fails under cmd.exe — the first run of this reported
    // "Environment variable -a not defined" and called that a BUILD FAILURE, which is the worst kind of
    // false red: it blames the code for the harness. Parsing the file keeps it platform-independent.
    // DATABASE_URL in particular contains an `&`, which is why shell sourcing was never safe here.
    r = await run(c.cmd[0], c.cmd.slice(1), parseEnvFile('.env.build.local'));
  } else {
    const hook = c.db ? DB_HOOK : c.server ? './scripts/lib/server-stub-hook.mjs' : HOOK;
    const envFile = c.pure ? '' : '--env-file=.env.local';
    r = await run('node', [`--import ${hook}`, envFile, `scripts/${c.script}`].filter(Boolean), {});
  }
  const tail = r.out.split('\n').filter((l) => l.trim() && !/MODULE_TYPELESS|Reparsing|To eliminate|trace-warnings/.test(l)).pop() || '';
  results.push({ ...c, code: r.code, ms: r.ms, tail: tail.trim().slice(0, 90) });
  console.log(`  ${r.code === 0 ? 'PASS' : 'FAIL'}  ${c.label}  (${(r.ms / 1000).toFixed(0)}s)  ${tail.trim().slice(0, 70)}`);
  // Always surface actual production archive coverage, even if the query/code test passes.
  for (const line of r.out.split('\n').filter(l => l.startsWith('PRODUCTION COVERAGE '))) console.log(`    ${line}`);
  // A bare pass/fail count hid the failed render assertion in CI. Print bounded named failures,
  // not entire subprocess output (which may contain unrelated operational details).
  if (r.code !== 0) for (const line of r.out.split('\n').filter(l => /^\s*FAIL\s+/.test(l)).slice(0,12)) {
    console.log(`    ${line.trim().slice(0,240)}`);
  }
}

// ── The verdict ─────────────────────────────────────────────────────────────────────────────────
const failed = results.filter((r) => r.code !== 0);
console.log(`\n═══ RESULT ═══`);
for (const [k, label] of Object.entries(GROUPS)) {
  const g = results.filter((r) => String(r.group) === k);
  if (!g.length) continue;
  const bad = g.filter((r) => r.code !== 0);
  console.log(`  ${k}. ${label.padEnd(32)} ${g.length - bad.length}/${g.length}${bad.length ? `  FAILING: ${bad.map((b) => b.name).join(' ')}` : ''}`);
}
if (skipped.length) {
  console.log(`\n  not run (${skipped.length}) — these are NOT passes:`);
  for (const [n, why] of skipped) console.log(`    ${n.padEnd(26)} ${why}`);
}
console.log('\n  ── production job state (reported, never gating) ──');
for (const p of PRODUCTION_WATCH) console.log(`    ${p.job.padEnd(20)} ${p.note}`);
console.log('\n  A pending scheduled run is not a code regression. Check /api/health for the live verdict.\n');

if (failed.length) {
  console.log(`  ${failed.length} CHECK(S) FAILED:`);
  for (const f of failed) console.log(`    ${f.name.padEnd(26)} ${f.tail}`);
  console.log();
}
process.exit(failed.length ? 1 : 0);


