import { pgTable, serial, text, integer, boolean, doublePrecision, date, timestamp, uniqueIndex, index, primaryKey } from 'drizzle-orm/pg-core';

export const insiderTrades = pgTable('insider_trades', {
  id:               serial('id').primaryKey(),
  ticker:           text('ticker').notNull(),
  company:          text('company'),
  executive:        text('executive'),
  title:            text('title'),
  transactionCode:  text('transaction_code'),
  action:           text('action').notNull(),
  shares:           doublePrecision('shares').notNull().default(0),
  pricePerShare:    doublePrecision('price_per_share').notNull().default(0),
  totalValue:       doublePrecision('total_value').notNull().default(0),
  sharesOwnedAfter: doublePrecision('shares_owned_after'),
  securityTitle:    text('security_title'),
  transactionDate:  date('transaction_date', { mode: 'string' }),
  filingDate:       date('filing_date',      { mode: 'string' }).notNull(),
  accession:        text('accession').notNull(),
  filingUrl:        text('filing_url'),
  // Form 4 interpretation layer (raw transaction_code is NEVER replaced — this sits on top):
  rule10b5_1:       boolean('rule_10b5_1'),                  // true=disclosed 10b5-1 plan, false=explicitly not, null=not disclosed
  footnotes:        text('footnotes'),                       // filer footnote text (traceability)
  // Insider Conviction — computed by src/lib/conviction.server.js (server-only). ONLY the
  // publishable result is stored: score, band, approved tags. No weight, threshold or
  // intermediate factor is ever persisted, so nothing proprietary can leak via an API row.
  conviction:       doublePrecision('conviction'),           // 0–100, null when not an eligible open-market purchase
  convictionBand:   text('conviction_band'),                 // LOW | MODERATE | HIGH | VERY HIGH | EXTREME
  convictionTags:   text('conviction_tags'),                 // JSON array of approved display tags
  convictionAt:     timestamp('conviction_at', { withTimezone: true }),
  // Form 4 provenance captured by lib/form4.mjs (see drizzle/0007).
  issuerCik:        text('issuer_cik'),
  ownerCik:         text('owner_cik'),
  periodOfReport:   date('period_of_report', { mode: 'string' }),
  formType:         text('form_type'),
  isAmendment:      boolean('is_amendment').default(false),
  supersededBy:     text('superseded_by'),
  // ── amendment lineage (drizzle/0031) ──────────────────────────────────────
  // `amends_accession` existed in the database but not here, so nothing could write it through
  // drizzle. The other two are the audit trail: WHAT the SEC said, and HOW the link was decided.
  amendsAccession:  text('amends_accession'),
  // <dateOfOriginalSubmission> verbatim — the only lineage fact a Form 4/A states about itself.
  origSubmissionDate: date('orig_submission_date', { mode: 'string' }),
  // EXPLICIT | DETERMINISTIC | UNRESOLVED. Kept so a consumer can tell a resolved lineage from an
  // unresolved one, and so nothing downstream can mistake a missing link for a decided one.
  amendLinkBasis:   text('amend_link_basis'),
  ownershipType:    text('ownership_type'),                  // 'D' direct | 'I' indirect
  isDerivative:     boolean('is_derivative').default(false),
  // Precomputed historical context (scripts/build-insider-context.mjs). These are FACTS
  // from the filing history, not model internals — safe to expose.
  ctxComputedAt:       timestamp('ctx_computed_at', { withTimezone: true }),
  isFirstOmBuy:        boolean('is_first_om_buy'),
  prevOmBuyDate:       date('prev_om_buy_date', { mode: 'string' }),
  monthsSincePrevBuy:  doublePrecision('months_since_prev_buy'),
  omBuys12m:           integer('om_buys_12m'),
  omBuysTotal:         integer('om_buys_total'),
  ownershipIncreasePct: doublePrecision('ownership_increase_pct'),
  isRepeatBuyer:       boolean('is_repeat_buyer'),
  clusterInsiders10d:  integer('cluster_insiders_10d'),
  // subsequent stock performance since the trade (% from transaction price to close at +1d/1w/1m/6m).
  // Fixed once each horizon elapses; a horizon still in the future stays null until then.
  perf1d:           doublePrecision('perf_1d'),
  perf1w:           doublePrecision('perf_1w'),
  perf1m:           doublePrecision('perf_1m'),
  perf6m:           doublePrecision('perf_6m'),
  perfPricedAt:     timestamp('perf_priced_at', { withTimezone: true }),
  // ⚠️ FOR A RECOVERED ROW THIS IS THE SEC DISSEMINATION INSTANT, NOT THE WRITE TIME. The Free/Pro
  // freshness gate and the insider-alerts watermark both read it as "when did this filing become
  // available", and letting it default to now() on a repair hides weeks-old filings from Free and
  // emails every watcher about them. A recovery supplies it from <ACCEPTANCE-DATETIME>; see
  // src/lib/sec-acceptance.mjs and src/lib/form4-write.mjs.
  insertedAt:       timestamp('inserted_at', { withTimezone: true }).notNull().defaultNow(),
  // When a repair actually wrote the row, and which repair. NULL on every live-ingested row — this
  // is the audit trail insertedAt can no longer carry.
  recoveredAt:      timestamp('recovered_at', { withTimezone: true }),
  recoverySource:   text('recovery_source'),
}, (t) => ({
  uqTxn: uniqueIndex('uq_insider_txn').on(
    t.accession, t.transactionDate, t.transactionCode,
    t.securityTitle, t.shares, t.pricePerShare, t.sharesOwnedAfter,
  ),
  idxTicker:           index('idx_insider_ticker').on(t.ticker),
  idxFilingDate:       index('idx_insider_filing_date').on(t.filingDate),
  idxTickerFilingDate: index('idx_insider_ticker_filing').on(t.ticker, t.filingDate),
  idxTransactionDate:  index('idx_insider_transaction_date').on(t.transactionDate),
  idxActionFiling:     index('idx_insider_action_filing').on(t.action, t.filingDate),
}));

export const eightkFilings = pgTable('eightk_filings', {
  id:            serial('id').primaryKey(),
  ticker:        text('ticker').notNull(),
  company:       text('company'),
  cik:           text('cik').notNull(),
  items:         text('items'),                          // CSV of item codes, e.g. "2.02,9.01"
  material:      boolean('material').notNull().default(false),
  primaryDocUrl: text('primary_doc_url'),
  filingUrl:     text('filing_url'),                     // EDGAR index page
  reportDate:    date('report_date', { mode: 'string' }),
  accession:     text('accession').notNull(),
  filedAt:       timestamp('filed_at', { withTimezone: true }).notNull(),
  insertedAt:    timestamp('inserted_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqAcc:        uniqueIndex('uq_eightk_accession').on(t.accession),
  idxFiledAt:   index('idx_eightk_filed_at').on(t.filedAt),
  idxMaterial:  index('idx_eightk_material_filed').on(t.material, t.filedAt),
  idxTicker:    index('idx_eightk_ticker').on(t.ticker),
}));

export const congressTrades = pgTable('congress_trades', {
  id:               serial('id').primaryKey(),
  txHash:           text('tx_hash').notNull(),            // sha256 synthetic dedup key

  chamber:          text('chamber').notNull(),            // 'senate' | 'house'

  // member identity — raw from FMP feed
  firstName:        text('first_name'),
  lastName:         text('last_name'),
  representative:   text('representative'),                // full display name
  // member identity — resolved from roster (denormalized, not per-request)
  memberSlug:       text('member_slug'),                  // bioguide id, else name-slug; null if unmatched
  party:            text('party'),
  state:            text('state'),                         // 2-letter
  district:         text('district'),                      // raw "NJ07" / ""

  // asset + transaction
  ticker:           text('ticker'),                        // null when blank / non-equity
  assetDescription: text('asset_description'),
  assetType:        text('asset_type'),
  owner:            text('owner'),                          // Self | Spouse | Joint | ''
  type:             text('type'),                           // raw "Sale" | "Purchase" | ...
  action:           text('action').notNull(),               // normalized BUY | SELL | EXCHANGE | OTHER
  amountRange:      text('amount_range'),                   // raw "$1,001 - $15,000"
  amountMin:        doublePrecision('amount_min'),
  amountMax:        doublePrecision('amount_max'),           // null if open-ended
  amountMid:        doublePrecision('amount_mid'),           // midpoint → volume/sort

  transactionDate:  date('transaction_date', { mode: 'string' }),
  disclosureDate:   date('disclosure_date',  { mode: 'string' }).notNull(),
  filingLagDays:    integer('filing_lag_days'),             // disclosure - transaction
  capGainsOver200:  boolean('cap_gains_over_200'),           // house only
  comment:          text('comment'),
  link:             text('link'),                            // source filing URL

  // enrichment — return-since-trade
  priceAtTrade:     doublePrecision('price_at_trade'),       // Tiingo EOD raw close on/near txn date (immutable once set)
  priceAtTradeDate: date('price_at_trade_date', { mode: 'string' }),  // actual trading day used
  enrichedAt:       timestamp('enriched_at', { withTimezone: true }),

  // enrichment — OPTION return (real Polygon option-contract prices; leveraged, not the underlying's move)
  optionOcc:        text('option_occ'),                      // OCC symbol resolved from strike/expiry/type
  optionPriceAtTrade: doublePrecision('option_price_at_trade'), // option close near txn date
  optionCurrentPrice: doublePrecision('option_current_price'), // option latest close (or settlement if expired)
  optionPricedAt:   timestamp('option_priced_at', { withTimezone: true }), // when priced; also set on a miss (occ='' → skip)

  insertedAt:       timestamp('inserted_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqTx:        uniqueIndex('uq_congress_tx').on(t.txHash),
  idxMember:   index('idx_congress_member').on(t.memberSlug),
  idxDisclose: index('idx_congress_disclosure').on(t.disclosureDate),
  idxTicker:   index('idx_congress_ticker').on(t.ticker),
  idxTxnDate:  index('idx_congress_txn_date').on(t.transactionDate),
}));

export const congressTickerPrices = pgTable('congress_ticker_prices', {
  ticker:       text('ticker').primaryKey(),
  currentPrice: doublePrecision('current_price'),           // Finnhub /quote latest
  asOfDate:     date('as_of_date', { mode: 'string' }),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── Congress filing watermark (official-source ingest, Phase 4) ───────────────
// One row per PTR document seen from the OFFICIAL sources (House Clerk PDFs +
// Senate eFD). Makes backfill + nightly ingest idempotent and bounded: a doc is
// fetched/parsed once, then skipped. `status` distinguishes parsed vs scanned
// (House image PDFs / Senate paper — need OCR, deferred) vs error/empty.
export const congressFilings = pgTable('congress_filings', {
  id:         serial('id').primaryKey(),
  chamber:    text('chamber').notNull(),                    // 'house' | 'senate'
  docId:      text('doc_id').notNull(),                     // House DocID | Senate report UUID
  year:       integer('year'),                             // filing year (House index year)
  filerName:  text('filer_name'),
  filingType: text('filing_type'),                         // House FilingType ('P'), 'ptr', …
  filingDate: date('filing_date', { mode: 'string' }),
  format:     text('format'),                              // 'efiled' | 'scanned' | 'html' | 'paper'
  status:     text('status').notNull().default('pending'), // pending | parsed | scanned | error | empty
  txnCount:   integer('txn_count').default(0),
  url:        text('url'),
  error:      text('error'),
  firstSeen:  timestamp('first_seen', { withTimezone: true }).notNull().defaultNow(),
  parsedAt:   timestamp('parsed_at', { withTimezone: true }),
}, (t) => ({
  uqDoc:      uniqueIndex('uq_congress_filing').on(t.chamber, t.docId),
  idxStatus:  index('idx_congress_filing_status').on(t.status),
}));

// Permanent cache of daily EOD candles for the ticker price chart (1M+ timeframes).
// Daily OHLCV. Past dates are immutable — once stored, never re-fetched; only today's row is
// refreshed post-close. The composite PK (ticker, date) btree serves the sole query: range scan per
// ticker ordered by date.
//
// ⚠️ THIS TABLE HOLDS TWO ADJUSTMENT CONVENTIONS, and `source` is the only thing that says which.
//
// The comment here previously read "SPLIT/DIVIDEND-ADJUSTED ... mapped from Tiingo adj* fields",
// which was true of 4% of the rows:
//
//   source='polygon'  95.7% of rows, 13,383 tickers, 2023-09-13 onward
//                     SPLIT-ADJUSTED ONLY (Polygon `adjusted=true`). Distributions are NOT removed,
//                     so an ex-dividend date shows its real drop.
//   source='tiingo'    4.3% of rows, 142 tickers, deep history
//                     TOTAL RETURN (Tiingo adjClose). Splits AND distributions removed.
//
// Where a ticker holds both, the series CHANGES MEANING mid-stream and inserts a move that never
// happened — measured at 9.88% on KO, 8.89% on JNJ, 8.19% on PG, 2.34% on MSFT, across 18
// boundaries on 16 tickers. ticker_price_breaks does not catch these: it looks for sustained 4x
// level shifts and an adjustment seam is one to ten percent. See research/price-seam-audit.mjs and
// research/price-seam-definitive.mjs for the audit, and src/lib/price-semantics.mjs for which
// convention each use case requires and why.
//
// ── THE CONTRACT NOW: ONE CONVENTION, SPLIT-ADJUSTED ────────────────────────
//
// Both Tiingo writers were fixed at the source: /api/chart-daily and /api/ticker now convert RAW +
// splitFactor through market/candles.mjs (tiingoDailyToCanonical) and write 'tiingo_split_adj'.
// assertCanonicalCandles() rejects the retired 'tiingo' value, so a writer cannot reintroduce the
// total-return basis without deleting the guard.
//
//   'polygon'           SPLIT-ADJUSTED (Polygon adjusted=true). Canonical.
//   'tiingo_split_adj'  SPLIT-ADJUSTED, derived from Tiingo RAW x splitFactor. Canonical.
//   'tiingo'            RETIRED — total return. Being repaired; no writer emits it.
//
// Split-adjusted means distributions are NOT removed, so an ex-dividend date still shows its real
// drop. That is the correct basis for a trader-facing level: it is the price that actually printed,
// restated only for share-count changes.
export const tickerDailyCandles = pgTable('ticker_daily_candles', {
  ticker:  text('ticker').notNull(),
  date:    date('date', { mode: 'string' }).notNull(),
  // SPLIT-ADJUSTED for every canonical source. Never Tiingo adj* (total return).
  open:    doublePrecision('open').notNull(),
  high:    doublePrecision('high').notNull(),
  low:     doublePrecision('low').notNull(),
  close:   doublePrecision('close').notNull(),
  // Split-adjusted too: raw volume x the same split factor, so dollar volume stays consistent.
  volume:  doublePrecision('volume').notNull().default(0),
  // Provenance AND convention discriminator. The default is deliberately a canonical value so a
  // row inserted without an explicit source cannot land on the retired basis.
  source:  text('source').notNull().default('tiingo_split_adj'),
}, (t) => ({
  pk: primaryKey({ columns: [t.ticker, t.date] }),
}));

// Verdict on whether a ticker's daily series is continuous enough to measure a return across.
// Written by scripts/scan-price-breaks.mjs; see src/lib/price-continuity.mjs for what counts as a
// break and why. `lastBreak` is the whole rule at query time: a return anchored on or before it
// spans a break (a reused symbol, an unadjusted reverse split) and must be shown as unavailable.
export const tickerPriceQuality = pgTable('ticker_price_quality', {
  ticker:     text('ticker').primaryKey(),
  usable:     boolean('usable').notNull().default(true),
  reason:     text('reason'),                                 // null | 'sub_penny' | 'too_many_breaks'
  lastBreak:  date('last_break', { mode: 'string' }),
  breakCount: integer('break_count').notNull().default(0),
  bars:       integer('bars'),
  level:      doublePrecision('level'),
  scannedAt:  timestamp('scanned_at', { withTimezone: true }).notNull().defaultNow(),
});

// FINRA bi-monthly consolidated short interest (consolidatedShortInterest API).
// One row per (settlement_date, ticker). changePercent + prevShortIntShares come
// straight from the feed, so the tab's "change from prior period" needs no compute.
// ETFs ARE included in this dataset (SPY/QQQ confirmed) — not an empty-state case.
export const shortInterest = pgTable('short_interest', {
  settlementDate:    date('settlement_date', { mode: 'string' }).notNull(),
  ticker:            text('ticker').notNull(),
  shortIntShares:    doublePrecision('short_int_shares'),       // currentShortPositionQuantity
  prevShortIntShares: doublePrecision('prev_short_int_shares'), // previousShortPositionQuantity
  avgDailyVolume:    doublePrecision('avg_daily_volume'),       // averageDailyVolumeQuantity
  daysToCover:       doublePrecision('days_to_cover'),          // daysToCoverQuantity
  changePercent:     doublePrecision('change_percent'),         // changePercent (feed-provided)
  marketCenter:      text('market_center'),                     // marketClassCode
  issueName:         text('issue_name'),
  source:            text('source').notNull().default('finra'),
}, (t) => ({
  pk:           primaryKey({ columns: [t.settlementDate, t.ticker] }),
  idxTicker:    index('idx_short_interest_ticker').on(t.ticker),
  idxSettlement: index('idx_short_interest_settlement').on(t.settlementDate),
}));

// Free-float share counts (FMP /stable/shares-float, SEC-sourced). Lazily filled
// by /api/short-interest on first view of a ticker, refreshed when stale (~30d).
// floatShares is the correct denominator for "% of float" (excludes restricted/insider
// shares); 0/null when FMP has no float (e.g. ETFs) → UI renders "—".
export const tickerFloat = pgTable('ticker_float', {
  ticker:            text('ticker').primaryKey(),
  floatShares:       doublePrecision('float_shares'),
  outstandingShares: doublePrecision('outstanding_shares'),
  freeFloatPct:      doublePrecision('free_float_pct'),
  source:            text('source').notNull().default('fmp'),
  updatedAt:         timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Per-user watchlist: association of Clerk user → ticker → when added.
// Static membership only (v1) — no price/notes/ordering columns; prices are
// fetched live by the workspace (M5), not stored here. The unique (user_id,
// ticker) index is BOTH the idempotency guard (a user can't add the same
// symbol twice — INSERT ... ON CONFLICT DO NOTHING) AND the user-lookup index:
// its leading user_id column backs the hot query "all tickers for this user".
export const watchlist = pgTable('watchlist', {
  id:       serial('id').primaryKey(),
  userId:   text('user_id').notNull(),       // Clerk user ID — row owner
  ticker:   text('ticker').notNull(),        // uppercase symbol (enforced in API)
  listId:   integer('list_id'),              // which named list (null → user's default, backfilled lazily)
  position: integer('position'),             // user drag-order within the list (null → sort by addedAt)
  addedAt:  timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqUserTicker: uniqueIndex('uq_watchlist_user_ticker').on(t.userId, t.ticker),
}));

// Named watchlists (multiple = Pro perk). A user's tickers each belong to one list (v1: a ticker
// lives in exactly one list; adding it elsewhere moves it). is_default = the list the ticker-page ★
// and legacy surfaces (homepage/Terminal) read/write.
export const watchlistLists = pgTable('watchlist_lists', {
  id:        serial('id').primaryKey(),
  userId:    text('user_id').notNull(),
  name:      text('name').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  position:  integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxUser: index('idx_watchlist_lists_user').on(t.userId),
}));

// ── 13F institutional holdings (Institutions feature) ────────────────────────
// One row per reported position, per manager (CIK), per quarter. `ticker` resolved from
// `cusip` at ingest (OpenFIGI, best-effort/bounded) — null until resolved; `issuer` (from the
// filing) is always present so the UI never renders blank. `value` normalized to whole USD
// (13F reported value in $thousands before 2023, whole dollars after — ingestion handles it).
export const fundHoldings = pgTable('fund_holdings', {
  id:         serial('id').primaryKey(),
  cik:        text('cik').notNull(),
  quarter:    date('quarter', { mode: 'string' }).notNull(),   // period-of-report end (e.g. 2025-06-30)
  cusip:      text('cusip').notNull(),
  ticker:     text('ticker'),
  issuer:     text('issuer'),
  cls:        text('class').notNull().default(''),             // title of class
  shares:     doublePrecision('shares'),
  value:      doublePrecision('value'),                        // USD market value (whole dollars)
  putCall:    text('put_call').notNull().default(''),          // 'Put' | 'Call' | ''
  filedDate:  date('filed_date', { mode: 'string' }),
  accession:  text('accession'),                               // filing accession (amendment supersession)
  insertedAt: timestamp('inserted_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uq:        uniqueIndex('uq_fund_holding').on(t.cik, t.quarter, t.cusip, t.cls, t.putCall),
  idxFundQ:  index('idx_fund_holdings_cik_quarter').on(t.cik, t.quarter),
  idxTicker: index('idx_fund_holdings_ticker').on(t.ticker),
  // ⚠️ THE QUARTER COLUMN IS PART OF THE KEY, NOT A PAYLOAD. Both evidence engines start their
  // institution read with `max(quarter) where ticker = $1`, which (ticker) alone cannot answer from
  // the index — it becomes a heap scan of every row for that ticker on a 17.9M-row table. See
  // drizzle/0032_fund_holdings_ticker_quarter.sql.
  idxTickerQuarter: index('idx_fund_holdings_ticker_quarter').on(t.ticker, t.quarter),
  idxCusip:  index('idx_fund_holdings_cusip').on(t.cusip),
}));

// ── The Pit — Pro members' live chat (community feature) ─────────────────────
// One row per message. Identity (username/avatar/tier) is SNAPSHOTTED at post time so
// history renders correctly even if a user later changes their name or lapses from Pro.
// Reads are open to everyone; posting is Pro/Elite-only, enforced in /api/pit/messages.
// `deleted` is a soft-delete flag (admin moderation) — deleted rows are filtered from reads.
export const pitMessages = pgTable('pit_messages', {
  id:        serial('id').primaryKey(),
  userId:    text('user_id').notNull(),                    // Clerk user ID (author)
  username:  text('username').notNull(),                   // display name at post time
  handle:    text('handle'),                               // author @handle at post time (→ /u/handle)
  avatarUrl: text('avatar_url'),                           // Clerk imageUrl at post time
  tier:      text('tier'),                                 // 'pro' | 'elite' at post time
  body:      text('body').notNull(),                       // sanitized message text
  deleted:   boolean('deleted').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxCreated: index('idx_pit_messages_created').on(t.createdAt),
}));

// ── Community profiles (Phase 2) ─────────────────────────────────────────────
// One row per user — the social identity layer on top of Clerk. Auto-created with a default
// handle on first activity; users then customize. `handle` is the public URL key (/u/handle).
// `showWatchlist` is opt-in: a profile only exposes the user's watchlist when they enable it.
export const pitProfiles = pgTable('pit_profiles', {
  userId:        text('user_id').primaryKey(),          // Clerk user ID
  handle:        text('handle').notNull(),              // unique public @handle (lowercased)
  displayName:   text('display_name'),
  bio:           text('bio'),
  avatarUrl:     text('avatar_url'),                    // defaults to Clerk imageUrl
  xHandle:       text('x_handle'),                      // optional link to their X
  igHandle:      text('ig_handle'),                     // optional link to their Instagram
  showWatchlist: boolean('show_watchlist').notNull().default(false),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqHandle: uniqueIndex('uq_pit_profiles_handle').on(t.handle),
}));

// Reactions on chat messages (👍❤️🔥 …). One row per (message, user, emoji). Any signed-in user.
export const pitMessageReactions = pgTable('pit_message_reactions', {
  messageId: integer('message_id').notNull(),
  userId:    text('user_id').notNull(),
  emoji:     text('emoji').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk:     primaryKey({ columns: [t.messageId, t.userId, t.emoji] }),
  idxMsg: index('idx_pit_reactions_msg').on(t.messageId),
}));

// ── Notifications (Phase 4) — one row per event delivered to a recipient ──
// type: 'follow' | 'like' | 'comment'. Actor identity snapshotted for rendering without a join.
export const pitNotifications = pgTable('pit_notifications', {
  id:          serial('id').primaryKey(),
  userId:      text('user_id').notNull(),          // recipient
  actorUserId: text('actor_user_id'),
  actorName:   text('actor_name'),
  actorHandle: text('actor_handle'),
  actorAvatar: text('actor_avatar'),
  type:        text('type').notNull(),
  postId:      integer('post_id'),
  excerpt:     text('excerpt'),
  read:        boolean('read').notNull().default(false),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxUser: index('idx_pit_notifs_user').on(t.userId, t.createdAt),
}));

// ── Follows (Phase 3) — directed edges: follower → following (both Clerk user IDs) ──
export const pitFollows = pgTable('pit_follows', {
  followerId:  text('follower_id').notNull(),
  followingId: text('following_id').notNull(),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk:          primaryKey({ columns: [t.followerId, t.followingId] }),
  idxFollowing: index('idx_pit_follows_following').on(t.followingId),
}));

// ── Feed posts (Phase 3) — persistent "thoughts", Facebook/StockTwits style ──
// Author identity is snapshotted (like chat) so the feed renders even if a profile changes.
// likeCount is denormalized off pit_post_likes for cheap sorting/display.
export const pitPosts = pgTable('pit_posts', {
  id:           serial('id').primaryKey(),
  userId:       text('user_id').notNull(),
  handle:       text('handle'),
  username:     text('username').notNull(),
  avatarUrl:    text('avatar_url'),
  body:         text('body').notNull(),
  imageUrl:     text('image_url'),                                  // optional attached picture
  likeCount:    integer('like_count').notNull().default(0),
  commentCount: integer('comment_count').notNull().default(0),
  deleted:      boolean('deleted').notNull().default(false),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxCreated: index('idx_pit_posts_created').on(t.createdAt),
  idxUser:    index('idx_pit_posts_user').on(t.userId),
}));

// One reaction per user per post (Facebook-style — pk on post+user). `emoji` is the chosen
// reaction (defaults to 👍); pit_posts.like_count = total reactions on the post.
export const pitPostLikes = pgTable('pit_post_likes', {
  postId:    integer('post_id').notNull(),
  userId:    text('user_id').notNull(),
  emoji:     text('emoji').notNull().default('👍'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.postId, t.userId] }),
}));

// Comments on feed posts. Author identity resolved live from profiles at read time (snapshot kept
// as fallback). commentCount on pit_posts is denormalized off this table.
export const pitPostComments = pgTable('pit_post_comments', {
  id:        serial('id').primaryKey(),
  postId:    integer('post_id').notNull(),
  userId:    text('user_id').notNull(),
  handle:    text('handle'),
  username:  text('username').notNull(),
  avatarUrl: text('avatar_url'),
  body:      text('body').notNull(),
  deleted:   boolean('deleted').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxPost: index('idx_pit_comments_post').on(t.postId),
}));

// Message reports (any signed-in user can flag; admin reviews). Kept separate from
// messages so a message can accrue multiple reports without mutating the row.
export const pitReports = pgTable('pit_reports', {
  id:             serial('id').primaryKey(),
  messageId:      integer('message_id').notNull(),
  reporterUserId: text('reporter_user_id').notNull(),
  reason:         text('reason'),
  createdAt:      timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxMessage: index('idx_pit_reports_message').on(t.messageId),
}));

// Per-manager, per-quarter filing summary — powers the list + latest-quarter lookups without
// scanning holdings. total_value = 13F portfolio value (long US positions only), whole dollars.
export const fundFilings = pgTable('fund_filings', {
  cik:           text('cik').notNull(),
  quarter:       date('quarter', { mode: 'string' }).notNull(),
  filedDate:     date('filed_date', { mode: 'string' }),
  accession:     text('accession'),
  totalValue:    doublePrecision('total_value'),
  holdingsCount: integer('holdings_count'),
  insertedAt:    timestamp('inserted_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.cik, t.quarter] }),
}));

// ── Stock Screener universe ──────────────────────────────────────────────────
// One denormalized row per screenable US ticker. The screener queries THIS table only
// (never external APIs per keystroke). Populated by lib/screener-data.js rebuild():
//  - proprietary signal cols (insider/congress/13F/consensus/8-K/news) from our own tables
//  - price/volume/technical cols computed from ticker_daily_candles (our warmed set)
//  - short interest / float from short_interest + ticker_float
//  - descriptive/valuation/growth/quality cols stay NULL until a bulk provider is ingested
//    (Finviz-foundation filters render "coming soon" while null).
export const screenerStocks = pgTable('screener_stocks', {
  ticker:        text('ticker').primaryKey(),
  company:       text('company'),
  // descriptive (mostly provider-fed — null until a feed lands)
  exchange:      text('exchange'),
  sector:        text('sector'),
  industry:      text('industry'),
  // The SIC code the sector is DERIVED from. Retained so classification can be replayed when the
  // taxonomy improves, instead of requiring a full vendor re-fetch. See market-taxonomy.mjs.
  sicCode:   integer('sic_code'),
  country:       text('country'),
  assetType:     text('asset_type'),          // 'stock' | 'etf'
  marketCap:     doublePrecision('market_cap'),
  ipoDate:       date('ipo_date', { mode: 'string' }),
  // price / volume (from candles — our warmed set)
  price:         doublePrecision('price'),
  changePct:     doublePrecision('change_pct'),
  volume:        doublePrecision('volume'),
  avgVol:        doublePrecision('avg_vol'),
  relVol:        doublePrecision('rel_vol'),
  floatShares:   doublePrecision('float_shares'),
  sharesOut:     doublePrecision('shares_out'),
  shortFloat:    doublePrecision('short_float'),
  daysToCover:   doublePrecision('days_to_cover'),
  dividendYield: doublePrecision('dividend_yield'),
  beta:          doublePrecision('beta'),
  // technical (computed from candles)
  rsi14:         doublePrecision('rsi14'),
  sma20:         doublePrecision('sma20'),
  sma50:         doublePrecision('sma50'),
  sma200:        doublePrecision('sma200'),
  hi52:          doublePrecision('hi52'),
  lo52:          doublePrecision('lo52'),
  atr14:         doublePrecision('atr14'),
  perf1w:        doublePrecision('perf_1w'),
  perf1m:        doublePrecision('perf_1m'),
  perf3m:        doublePrecision('perf_3m'),
  perf6m:        doublePrecision('perf_6m'),
  perfYtd:       doublePrecision('perf_ytd'),
  perf1y:        doublePrecision('perf_1y'),
  perf3y:        doublePrecision('perf_3y'),
  perf5y:        doublePrecision('perf_5y'),
  // valuation / growth / quality / ownership (provider — null until a feed lands)
  pe:            doublePrecision('pe'),
  forwardPe:     doublePrecision('forward_pe'),
  peg:           doublePrecision('peg'),
  ps:            doublePrecision('ps'),
  pb:            doublePrecision('pb'),
  evEbitda:      doublePrecision('ev_ebitda'),
  epsGrowthTtm:  doublePrecision('eps_growth_ttm'),
  revGrowthTtm:  doublePrecision('rev_growth_ttm'),
  roe:           doublePrecision('roe'),
  grossMargin:   doublePrecision('gross_margin'),
  netMargin:     doublePrecision('net_margin'),
  debtEquity:    doublePrecision('debt_equity'),
  insiderOwnPct: doublePrecision('insider_own_pct'),
  instOwnPct:    doublePrecision('inst_own_pct'),
  // additional Polygon-computed fundamentals (self-created via ALTER)
  evSales:       doublePrecision('ev_sales'),
  pCash:         doublePrecision('p_cash'),
  pFcf:          doublePrecision('p_fcf'),
  fcfFiscalYearEnd: date('fcf_fiscal_year_end', { mode: 'string' }),
  revenueFiscalYearEnd: date('revenue_fiscal_year_end', { mode: 'string' }),
  capitalFiscalYearEnd: date('capital_fiscal_year_end', { mode: 'string' }),
  epsFiscalYearEnd: date('eps_fiscal_year_end', { mode: 'string' }),
  roa:           doublePrecision('roa'),
  operMargin:    doublePrecision('oper_margin'),
  currentRatio:  doublePrecision('current_ratio'),
  quickRatio:    doublePrecision('quick_ratio'),
  ltDebtEquity:  doublePrecision('lt_debt_equity'),
  epsGrowthQoq:  doublePrecision('eps_growth_qoq'),
  salesGrowthQoq:doublePrecision('sales_growth_qoq'),
  epsGrowth3y:   doublePrecision('eps_growth_3y'),
  salesGrowth3y: doublePrecision('sales_growth_3y'),
  epsGrowth5y:   doublePrecision('eps_growth_5y'),
  salesGrowth5y: doublePrecision('sales_growth_5y'),
  epsGrowthThisYr: doublePrecision('eps_growth_this_yr'),
  roic:          doublePrecision('roic'),
  payoutRatio:   doublePrecision('payout_ratio'),
  // Polygon-computed quote/technical extras (self-created via ALTER)
  changeFromOpen:doublePrecision('change_from_open'),
  gap:           doublePrecision('gap'),
  volatility:    doublePrecision('volatility'),
  high20d:       doublePrecision('high20d'),
  high50d:       doublePrecision('high50d'),
  allTimeHigh:   doublePrecision('all_time_high'),
  candlestick:   text('candlestick'),                     // latest detected candle pattern
  pattern:       text('pattern'),                         // latest detected chart pattern (heuristic)
  // ── proprietary Catalyst Pit signals (AVAILABLE NOW) ──
  insiderNet90d:    doublePrecision('insider_net_90d'),   // sum(buys)-sum(sells) $ over 90d
  insiderBuyers90d: integer('insider_buyers_90d'),        // distinct execs buying, 90d
  // ⚠️ THE COVERAGE OF insider_net_90d, SO A PARTIAL TOTAL CAN SAY SO. The net withholds the dollar
  // value of a filing whose stated price cannot be reconciled with our close, and excludes a further
  // disclosure of a transaction already counted. Without this column a reader sees a net with no way
  // to know it covers four of five filings — a silent exclusion is its own misstatement.
  //
  // Additive and nullable: an existing row reads null until the next rebuild writes it, and null here
  // means 'not yet measured', never 'nothing withheld'.
  insiderValueWithheld: integer('insider_value_withheld'),  // filings whose dollars the net left out
  insiderEconDuplicates: integer('insider_econ_duplicates'), // further disclosures of counted trades
  insiderBuy90d:    boolean('insider_buy_90d').default(false),
  insiderSell90d:   boolean('insider_sell_90d').default(false),
  congressNet90d:   doublePrecision('congress_net_90d'),
  congressBuy90d:   boolean('congress_buy_90d').default(false),
  fundNetQoq:       integer('fund_net_qoq'),              // 13F accumulating - reducing funds
  consensusScore:   integer('consensus_score'),           // Pit Consensus (bull) score
  hasMaterial8k:    boolean('has_material_8k').default(false),
  newsRecent:       boolean('news_recent').default(false),
  newsCategory:     text('news_category'),                 // most-recent 8-K catalyst category
  breakingToday:    boolean('breaking_today').default(false),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxSector:    index('idx_screener_sector').on(t.sector),
  idxMcap:      index('idx_screener_mcap').on(t.marketCap),
  idxConsensus: index('idx_screener_consensus').on(t.consensusScore),
  idxInsiderBuy: index('idx_screener_insider_buy').on(t.insiderBuy90d),
  idxPrice:     index('idx_screener_price').on(t.price),
}));

// Persistent per-ticker reference data from Polygon ticker-details (market cap / sector / exchange /
// asset type / shares). Separate table so it SURVIVES the screener_stocks clean-rebuild; the rebuild
// reads it to fill the descriptive columns. Populated by /api/cron/screener-meta (bounded, accumulates).
export const screenerMeta = pgTable('screener_meta', {
  ticker:    text('ticker').primaryKey(),
  marketCap: doublePrecision('market_cap'),
  sector:    text('sector'),
  industry:  text('industry'),
  sicCode:   integer('sic_code'),
  exchange:  text('exchange'),
  assetType: text('asset_type'),
  country:   text('country'),
  sharesOut: doublePrecision('shares_out'),
  annualDividend: doublePrecision('annual_dividend'),
  ipoDate:   date('ipo_date', { mode: 'string' }),
  // The security's own name. It is the only source here that names ETFs, and it feeds
  // security_identity at the LOWEST precedence — a name its owner filed always outranks it.
  name:      text('name'),
  /**
   * WHERE THIS ROW'S VALUES CAME FROM.
   *
   * ⚠️ NULLABLE WITH NO DEFAULT, AND THAT IS THE DESIGN. 15,947 rows predate the provenance audit and
   * record nothing; every one of them was Polygon. A default would stamp them with an origin nobody
   * verified, which is precisely the fake provenance that makes a second audit impossible. NULL means
   * UNKNOWN, stays UNKNOWN, and is not servable — see servableMetaSource in lib/licensing/providers.mjs.
   *
   * ⚠️ AND IT MUST BE DECLARED HERE, NOT ONLY IN THE DATABASE. The column was added by an ALTER in
   * ensureScreenerTables and left out of this definition, so drizzle silently dropped it from the insert
   * column list: 896 rows were written by the SEC pipeline and every one landed with a NULL source,
   * which the read gate then correctly refused to serve. The job reported success, the data was right,
   * and the field the whole gate depends on was quietly absent.
   */
  source:    text('source'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// THE SECURITY MASTER: one canonical display name per ticker, for the whole product.
//
// Company identity used to be derived inside the screener rebuild from SEC filings alone, so any
// security that files neither a Form 4 nor an 8-K — closed-end funds, ETFs, ADRs, preferred lines —
// had no name at all, and the Dividend Calendar (largely a board of funds) showed "—" for 3,343
// tickers. Resolved once here instead, with a documented precedence; see security-identity.mjs.
export const securityIdentity = pgTable('security_identity', {
  ticker:    text('ticker').primaryKey(),
  name:      text('name').notNull(),
  source:    text('source').notNull(),     // form4 | registrant | sec_ticker | provider
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Persistent fundamentals from Polygon Financials (SEC statements). Stores price-INDEPENDENT computed
// values + raw inputs (epsTtm/revenueTtm/equity/debt/cash/ebitda); the rebuild derives price-dependent
// ratios (P/E, P/S, P/B, EV/*) nightly with fresh price. Separate table → survives the clean-rebuild.
export const screenerFundamentals = pgTable('screener_fundamentals', {
  ticker:        text('ticker').primaryKey(),
  // Ingest bookkeeping, not data. A provider that returns nothing for a symbol is recorded here so
  // the backfill queue moves past it and retries later, instead of re-asking every single day.
  attempts:      integer('attempts').default(0),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
  epsTtm:        doublePrecision('eps_ttm'),
  revenueTtm:    doublePrecision('revenue_ttm'),
  equity:        doublePrecision('equity'),
  totalDebt:     doublePrecision('total_debt'),
  cash:          doublePrecision('cash'),
  ebitda:        doublePrecision('ebitda'),
  fiscalEvAdjustment: doublePrecision('fiscal_ev_adjustment'),
  grossMargin:   doublePrecision('gross_margin'),
  operMargin:    doublePrecision('oper_margin'),
  netMargin:     doublePrecision('net_margin'),
  roe:           doublePrecision('roe'),
  roa:           doublePrecision('roa'),
  currentRatio:  doublePrecision('current_ratio'),
  quickRatio:    doublePrecision('quick_ratio'),
  debtEquity:    doublePrecision('debt_equity'),
  ltDebtEquity:  doublePrecision('lt_debt_equity'),
  epsGrowthTtm:  doublePrecision('eps_growth_ttm'),
  revGrowthTtm:  doublePrecision('rev_growth_ttm'),
  epsGrowthQoq:  doublePrecision('eps_growth_qoq'),
  salesGrowthQoq:doublePrecision('sales_growth_qoq'),
  epsGrowth3y:   doublePrecision('eps_growth_3y'),
  salesGrowth3y: doublePrecision('sales_growth_3y'),
  epsGrowth5y:   doublePrecision('eps_growth_5y'),
  salesGrowth5y: doublePrecision('sales_growth_5y'),
  epsGrowthThisYr: doublePrecision('eps_growth_this_yr'),
  roic:          doublePrecision('roic'),
  /**
   * WHERE THIS ROW'S VALUES CAME FROM.
   *
   * ⚠️ DECLARED HERE AS WELL AS IN THE DATABASE, because the omission has already cost this codebase a
   * day. screener_meta.source was added by an ALTER and left out of its drizzle definition, so drizzle
   * silently dropped it from the insert column list: 896 rows were written by a pipeline that set it, every
   * one landed NULL, and the read gate then correctly refused to serve all of them. The job reported
   * success and the values were right. A provenance column the application cannot write is worse than no
   * column, because the gate reading it looks like it is working.
   *
   * ⚠️ AND NULLABLE WITH NO DEFAULT. 4,477 rows predate this work and were Polygon-derived; they keep a
   * NULL source, are not servable, and are not stamped with an origin nobody verified.
   */
  source:        text('source'),
  /** The period end of the trailing-twelve-month window these values describe. */
  ttmEndDate:    date('ttm_end_date', { mode: 'string' }),
  /**
   * ── THE SEC-DERIVED SURFACE ────────────────────────────────────────────────
   *
   * ⚠️ DECLARED HERE FOR THE REASON THE source COMMENT ABOVE GIVES. These columns are created by an
   * ALTER in scripts/ingest-sec-fundamentals.mjs, and a column drizzle does not know about is a column
   * drizzle silently drops from every insert and select it builds — which is exactly how 896 rows were
   * once written with a NULL provenance by a pipeline that set it.
   */
  revenueTtmSec:  doublePrecision('revenue_ttm_sec'),
  netIncomeTtm:   doublePrecision('net_income_ttm'),
  epsDilutedTtm:  doublePrecision('eps_diluted_ttm'),
  epsBasicTtm:    doublePrecision('eps_basic_ttm'),
  assets:         doublePrecision('assets'),
  liabilities:    doublePrecision('liabilities'),
  assetsCurrent:  doublePrecision('assets_current'),
  liabilitiesCurrent: doublePrecision('liabilities_current'),
  inventory:      doublePrecision('inventory'),
  grossProfitTtm: doublePrecision('gross_profit_ttm'),
  /** 'reported' when the filer tagged GrossProfit, 'revenue-less-cost' when it was derived. */
  grossProfitBasis: text('gross_profit_basis'),
  /** 'noncurrent+current', or 'LongTermDebt-inclusive' when one tag already covered both halves. */
  totalDebtBasis: text('total_debt_basis'),
  operatingCashFlow: doublePrecision('operating_cash_flow'),
  capex:          doublePrecision('capex'),
  freeCashFlow:   doublePrecision('free_cash_flow'),
  fcfFiscalYearEnd: date('fcf_fiscal_year_end', { mode: 'string' }),
  revenueFiscalYearEnd: date('revenue_fiscal_year_end', { mode: 'string' }),
  capitalFiscalYearEnd: date('capital_fiscal_year_end', { mode: 'string' }),
  epsFiscalYearEnd: date('eps_fiscal_year_end', { mode: 'string' }),
  peBasis:        text('pe_basis'),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Alert rules (per user) — the centralized alert engine. type drives evaluation; threshold is the
// numeric trigger (null for event alerts like news/halt). One-shot by default (active→false on fire).
export const alerts = pgTable('alerts', {
  id:             serial('id').primaryKey(),
  userId:         text('user_id').notNull(),
  symbol:         text('symbol'),
  type:           text('type').notNull(),          // price_above|price_below|change_above|change_below|rvol_above|volume_above|news|halt|scan_new
  threshold:      doublePrecision('threshold'),
  note:           text('note'),
  config:         text('config'),                  // JSON for scan_new alerts: { filters, seen:[tickers] }
  active:         boolean('active').notNull().default(true),
  lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
  createdAt:      timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxUserAlerts:  index('idx_alerts_user').on(t.userId),
  idxActiveAlerts: index('idx_alerts_active').on(t.active),
}));

// Terminal Stations — account-backed saved workspaces (so they follow the user across devices).
// Reuses the existing {x,y,w,h,color} layout format; layout/visible are JSON blobs. Built-in presets
// live in code (not stored per user) — only custom stations are persisted here.
export const terminalStations = pgTable('terminal_stations', {
  id:         serial('id').primaryKey(),
  userId:     text('user_id').notNull(),
  name:       text('name').notNull(),
  isDefault:  boolean('is_default').notNull().default(false),
  sourceType: text('source_type').default('custom'),   // 'custom' | 'preset'
  presetKey:  text('preset_key'),
  layout:     text('layout'),                           // JSON { id: {x,y,w,h,color} }
  visible:    text('visible'),                          // JSON [panelId]
  settings:   text('settings'),                         // JSON (reserved for panel-specific prefs)
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxStationUser: index('idx_stations_user').on(t.userId),
}));

// Saved screeners (logged-in users). filters/columns are JSON blobs (the filter set + view + columns).
export const screenerSaved = pgTable('screener_saved', {
  id:        serial('id').primaryKey(),
  userId:    text('user_id').notNull(),
  name:      text('name').notNull(),
  filters:   text('filters'),                 // JSON string of active filters
  sortBy:    text('sort_by'),
  sortDir:   text('sort_dir'),
  view:      text('view'),
  columns:   text('columns'),                 // JSON string of custom column keys
  scope:     text('scope').default('screener'),  // 'screener' (full page) | 'terminal' (Terminal scanner)
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxUser: index('idx_screener_saved_user').on(t.userId),
}));

// Auto-discovered 13F filer registry (institutions + congress expansion, Phase 2). One row per CIK
// that has filed a 13F-HR, discovered from SEC's quarterly full-index — no curated list. The existing
// ~57 curated funds are flagged via featured_label/slug so their pages stay prominent.
export const institutions = pgTable('institutions', {
  cik:              text('cik').primaryKey(),               // unpadded numeric string (matches fund_holdings.cik)
  name:             text('name'),
  slug:             text('slug'),
  featuredLabel:    text('featured_label'),                 // curated display label when featured, else null
  manager:          text('manager'),
  category:         text('category'),
  stockTicker:      text('stock_ticker'),                   // set when the filer's CIK = a listed stock → "Corporate Portfolio"
  firstSeenQuarter: date('first_seen_quarter', { mode: 'string' }),
  lastQuarter:      date('last_quarter', { mode: 'string' }),
  filingCount:      integer('filing_count').default(0),
  lastAttemptAt:    timestamp('last_attempt_at', { withTimezone: true }),   // ingest attempted, success or not
  updatedAt:        timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idxInstSlug: index('idx_institutions_slug').on(t.slug),
}));

// ── Precomputed 13F-reported institutional ownership per ticker (Phase 3) ──────
// Nightly aggregate: for each ticker, sum COMMON-stock shares across every fund's
// LATEST filed quarter (puts/calls excluded), ÷ shares outstanding. `asOfQuarter`
// is the most recent quarter among contributors. NOT total ownership — 13F is long
// US-listed positions from >$100M managers only, filed up to 45 days after quarter-end.
export const tickerInstitutionalOwnership = pgTable('ticker_institutional_ownership', {
  ticker:       text('ticker').primaryKey(),
  asOfQuarter:  date('as_of_quarter', { mode: 'string' }),
  instShares:   doublePrecision('inst_shares'),          // Σ common shares, latest filed per fund
  instValue:    doublePrecision('inst_value'),           // Σ reported USD value (common only)
  filerCount:   integer('filer_count'),                  // distinct funds holding common
  sharesOut:    doublePrecision('shares_out'),           // snapshot used for the ratio
  ownershipPct: doublePrecision('ownership_pct'),        // instShares / sharesOut * 100
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── Shared security-resolution layer (institutions + congress expansion, Phase 1) ──
// Durable CUSIP → ticker map (promotes the old KV cache to Postgres so it's queryable + reusable).
export const cusipMap = pgTable('cusip_map', {
  cusip:      text('cusip').primaryKey(),
  ticker:     text('ticker'),                             // null while unresolved
  status:     text('status').notNull().default('unresolved'),  // 'resolved' | 'unresolved' | 'manual'
  confidence: text('confidence'),                         // 'high' | 'medium' | 'low'
  source:     text('source'),                             // 'openfigi' | 'manual' | 'kv'
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Unresolved / ambiguous securities to reconcile (CUSIPs OpenFIGI can't map, or asset-name matches).
// A resolution here writes back to cusip_map so future filings auto-resolve.
export const securityReviewQueue = pgTable('security_review_queue', {
  id:             serial('id').primaryKey(),
  kind:           text('kind').notNull(),                 // 'cusip' | 'name'
  key:            text('key').notNull(),                  // the CUSIP or normalized asset/issuer name
  context:        text('context'),                        // issuer / example description for the human reviewer
  occurrences:    integer('occurrences').notNull().default(1),
  status:         text('status').notNull().default('open'),  // 'open' | 'resolved' | 'ignored'
  resolvedTicker: text('resolved_ticker'),
  firstSeen:      timestamp('first_seen', { withTimezone: true }).notNull().defaultNow(),
  lastSeen:       timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt:     timestamp('resolved_at', { withTimezone: true }),
}, (t) => ({
  uqReview:   uniqueIndex('uq_review_kind_key').on(t.kind, t.key),
  idxRvStatus: index('idx_review_status').on(t.status),
}));

// ── POINT-IN-TIME FUNDAMENTALS ───────────────────────────────────────────────
//
// screener_stocks is a clean-rebuild snapshot: DELETEd and rewritten nightly, one `updated_at` for
// every row, so it holds exactly one historical observation — the present. Valuation, margins,
// growth and market cap therefore have no past to research and no provider sells us ours back.
//
// This table is the history, accumulating from the day it was created. Written by the nightly
// rebuild, read by nothing in production — the research harness under research/ is its only
// eventual consumer. Rows are written only when a ticker's payload CHANGES, because fundamentals
// update quarterly and a dense daily copy would be ~550MB a year of identical rows; see
// fundamental-snapshot.js for why market cap is excluded from that test.
export const securityFundamentalSnapshot = pgTable('security_fundamental_snapshot', {
  ticker:     text('ticker').notNull(),
  asOf:       date('as_of', { mode: 'string' }).notNull(),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
  company:    text('company'),
  sector:     text('sector'),
  industry:   text('industry'),
  exchange:   text('exchange'),
  country:    text('country'),
  assetType:  text('asset_type'),
  ipoDate:    date('ipo_date', { mode: 'string' }),
  marketCap:  doublePrecision('market_cap'),
  sharesOut:  doublePrecision('shares_out'),
  floatShares: doublePrecision('float_shares'),
  epsTtm:     doublePrecision('eps_ttm'),
  revenueTtm: doublePrecision('revenue_ttm'),
  equity:     doublePrecision('equity'),
  totalDebt:  doublePrecision('total_debt'),
  cash:       doublePrecision('cash'),
  ebitda:     doublePrecision('ebitda'),
  pe:         doublePrecision('pe'),
  ps:         doublePrecision('ps'),
  pb:         doublePrecision('pb'),
  evSales:    doublePrecision('ev_sales'),
  evEbitda:   doublePrecision('ev_ebitda'),
  dividendYield: doublePrecision('dividend_yield'),
  payoutRatio: doublePrecision('payout_ratio'),
  roe:        doublePrecision('roe'),
  roa:        doublePrecision('roa'),
  roic:       doublePrecision('roic'),
  grossMargin: doublePrecision('gross_margin'),
  operMargin: doublePrecision('oper_margin'),
  netMargin:  doublePrecision('net_margin'),
  debtEquity: doublePrecision('debt_equity'),
  ltDebtEquity: doublePrecision('lt_debt_equity'),
  currentRatio: doublePrecision('current_ratio'),
  quickRatio: doublePrecision('quick_ratio'),
  epsGrowthTtm: doublePrecision('eps_growth_ttm'),
  revGrowthTtm: doublePrecision('rev_growth_ttm'),
  epsGrowthQoq: doublePrecision('eps_growth_qoq'),
  salesGrowthQoq: doublePrecision('sales_growth_qoq'),
  epsGrowth3y: doublePrecision('eps_growth_3y'),
  salesGrowth3y: doublePrecision('sales_growth_3y'),
  epsGrowth5y: doublePrecision('eps_growth_5y'),
  salesGrowth5y: doublePrecision('sales_growth_5y'),
  epsGrowthThisYr: doublePrecision('eps_growth_this_yr'),
  instOwnPct: doublePrecision('inst_own_pct'),
  shortFloat: doublePrecision('short_float'),
  source:     text('source').notNull().default('screener_rebuild'),
}, (t) => ({
  pk: primaryKey({ columns: [t.ticker, t.asOf] }),
  idxAsOf: index('idx_fund_snapshot_asof').on(t.asOf),
}));

// One row per capture. With change-only writes, "nothing changed today" and "the job did not run"
// would otherwise be the same absence of rows — this is how coverage is audited rather than inferred.
export const securitySnapshotRun = pgTable('security_snapshot_run', {
  asOf:       date('as_of', { mode: 'string' }).primaryKey(),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
  considered: integer('considered').notNull().default(0),
  written:    integer('written').notNull().default(0),
  source:     text('source').notNull().default('screener_rebuild'),
});

// ── EVIDENCE ALERTS ──────────────────────────────────────────────────────────
// "Tell me when something meaningful becomes publicly knowable about this ticker."
//
// The two unique indexes below are the product guarantees, held in Postgres rather than in the
// worker: one subscription per person per ticker, and one alert per person per real-world event.
// See lib/alerts/evidence-alert-store.js, which also creates these idempotently at runtime
// (the pattern lib/alerts.js and lib/notifications.js already use).
export const evidenceAlertSubs = pgTable('evidence_alert_subs', {
  id:        serial('id').primaryKey(),
  userId:    text('user_id').notNull(),
  ticker:    text('ticker').notNull(),
  enabled:   boolean('enabled').notNull().default(true),
  // ⚠️ THE POINT-IN-TIME WATERMARK, AND IT IS NOT createdAt. Re-enabling starts the clock again so
  // a person who turns alerts back on today is not handed months of backlog.
  enabledAt: timestamp('enabled_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqSub:     uniqueIndex('uq_evidence_alert_sub').on(t.userId, t.ticker),
  idxTicker: index('idx_evidence_alert_subs_ticker').on(t.ticker),
}));

export const evidenceAlerts = pgTable('evidence_alerts', {
  id:         serial('id').primaryKey(),
  userId:     text('user_id').notNull(),
  ticker:     text('ticker').notNull(),
  // The Evidence Engine's own canonical identity for the event. This column is what makes one
  // press release that also becomes a wire item and an SEC filing exactly one alert.
  evidenceId: text('evidence_id').notNull(),
  family:     text('family').notNull(),        // catalyst | insider | institution | congress
  title:      text('title').notNull(),         // the family's display name
  detail:     text('detail').notNull(),        // the engine's own factual summary, unedited
  url:        text('url'),
  // ⚠️ WHEN THE MARKET COULD HAVE KNOWN — never the transaction, trade or quarter-end date.
  publicTime: timestamp('public_time', { withTimezone: true }).notNull(),
  read:       boolean('read').notNull().default(false),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqAlert:  uniqueIndex('uq_evidence_alert').on(t.userId, t.evidenceId),
  idxUser:  index('idx_evidence_alerts_user').on(t.userId, t.createdAt),
}));
