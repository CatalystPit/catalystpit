-- READ-ONLY CI ROLE: THE RESEARCH TABLES THE GATE AND THE BUILD NEED.
--
-- ⚠️ THIS IS NOT A MIGRATION AND MUST NOT BE RUN BY drizzle-kit. It is a privilege grant, approved by
-- the owner on 2026-12-20 and EXECUTED against production the same day. It is kept here so the exact
-- statement is reviewable and repeatable rather than living in a terminal's scrollback.
--
-- ⚠️ THIS FILE RECORDS WHAT WAS ACTUALLY GRANTED, NOT WHAT WAS FIRST PROPOSED. The proposal listed 30
-- tables; four of them are not in the executed grant and two tables it never named are:
--
--   evidence_alerts, evidence_alerts_sent, evidence_alert_subs   withheld — alert DELIVERY, which
--       carries subscriber identity and send history. The gate's billing-and-alert suites exercise
--       the delivery path against a disposable database, so they never needed production rows.
--   cik_now                                                     DOES NOT EXIST. Granting on a
--       missing relation aborts the whole statement, so the proposal as written would not have run.
--   ticker_price_quality, ticker_price_breaks                   added — the price-continuity tables
--       the build reads when it prerenders the rooms.
--
-- A grant file that describes a different grant from the one in force is worse than no file: it is a
-- document someone will trust. Verified against the live role after execution — 43 tables, SELECT
-- only.
--
-- ── WHY IT WAS NEEDED ───────────────────────────────────────────────────────
--
-- `catalystpit_ci_readonly` was created with SELECT on 14 tables. Two consequences, both real:
--
--   the production BUILD could not prerender the research rooms, so /politicians came back with more
--   "Loading." placeholders than the measured ceiling of 3 and verify-rooms-ssr failed — the assertion
--   that exists because nine of twelve indexable rooms once served column headings and no rows;
--
--   verify-impact could not read what it checks.
--
-- ⚠️ THE THIRD FAILURE, rebuild-write-path, WAS ALREADY FIXED AND NEEDED NO GRANT. The mirror read
-- information_schema, which lists only what a role holds a grant on, so it saw 14 of 88 tables and
-- silently built a test database missing 48 of them. It now reads pg_catalog, which is readable by
-- PUBLIC and does not filter by privilege: structure for all 88 tables, SELECT on none of them. That
-- is why this list is 28 tables and not 48.
--
-- ── WHAT IS DELIBERATELY NOT HERE ───────────────────────────────────────────
--
-- No default privileges: a table added by a future migration is NOT covered, on purpose. The gate will
-- say so loudly rather than quietly gaining access to something nobody reviewed.
--
-- And these stay unreadable because the gate has no business in them:
--
--   billing_events, conversion_events, signup_events        commercial
--   portfolios, portfolio_positions, watchlist,             a reader's own holdings
--   watchlist_lists, watchlist_events, watchlist_events_state, screener_saved
--   pit_profiles, pit_posts, pit_messages, pit_notifications,  user content and private messages
--   pit_follows, pit_post_comments, pit_post_likes,
--   pit_message_reactions, pit_reports
--   evidence_alerts, evidence_alerts_sent,                  alert delivery and its subscribers
--   evidence_alert_subs
--   anthropic_usage, social_deliveries,                     operational
--   social_channel_activation, x_post_candidates,
--   fb_post_candidates, chart_shares, alerts,
--   terminal_stations, playing_with_neon
--
-- ⚠️ AND NOTHING HERE GRANTS A WRITE. The role holds zero INSERT, UPDATE, DELETE, TRUNCATE or DDL
-- privileges and this does not add one. Verified before and after: "non-SELECT privileges: NONE".

GRANT SELECT ON
  institutions,
  institution_heatmap,
  institution_heatmap_meta,
  primary_events,
  security_identity,
  sec_xbrl_facts,
  schedule13d_filings,
  fear_greed_daily,
  fear_greed_panel_daily,
  congress_filings,
  congress_ticker_prices,
  insider_people,
  market_breadth,
  ticker_canonical,
  security_asset_type,
  insider_history_meta,
  research_daily_split_adjusted,
  ticker_split_factor,
  ticker_price_quality,
  ticker_price_breaks,
  cusip_map,
  sec_filer_type,
  form144_filings,
  occ_options_volume,
  fund_qoq,
  fund_filing_scale,
  ticker_issuer,
  ticker_float
TO catalystpit_ci_readonly;

-- Separately approved and applied 2026-12-20: raw fund_holdings was already
-- readable. The materialized breadth summary needed SELECT for reconciliation.
GRANT SELECT ON public.fund_holdings_breadth TO catalystpit_ci_readonly;

-- Confirm afterwards — the second query must return no rows:
--
--   select count(*) from information_schema.table_privileges
--    where grantee = 'catalystpit_ci_readonly' and privilege_type = 'SELECT';   -- expect 43
--
--   select distinct privilege_type from information_schema.table_privileges
--    where grantee = 'catalystpit_ci_readonly' and privilege_type <> 'SELECT';  -- expect 0 rows
--
-- ── ROLLBACK ────────────────────────────────────────────────────────────────
--
-- REVOKE SELECT ON <the same list> FROM catalystpit_ci_readonly;
--
-- REVOKE SELECT ON public.fund_holdings_breadth FROM catalystpit_ci_readonly; 
-- The role returns to its original 14 tables. Nothing else is affected: no data is altered by granting
-- or revoking a read privilege, and the role has never been able to write.
