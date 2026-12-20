-- COVERAGE FOR insider_net_90d.
--
-- ⚠️ ADDITIVE AND NULLABLE, SO IT IS SAFE TO APPLY BEFORE THE CODE THAT WRITES IT. Every existing row
-- reads null, which means "not yet measured" rather than "nothing withheld"; the next nightly rebuild
-- fills every row it writes. Nothing reads these columns until a surface chooses to.
--
-- ⚠️ AND IT IS SAFE TO LEAVE IN PLACE IF THE CODE IS ROLLED BACK. A reverted rebuild simply stops
-- updating them and they hold their last values; nothing depends on them being fresh. Dropping them is
-- the separate statement at the bottom, and it loses nothing that is not recomputed nightly.
--
-- Why two columns and not one: the net leaves a figure out for two different reasons, and a reader
-- being told "3 filings excluded" cannot act on it without knowing whether those filings were
-- unreconcilable (we cannot state their value) or duplicate disclosures of a transaction already in
-- the total (we can, and did, once).
ALTER TABLE screener_stocks ADD COLUMN IF NOT EXISTS insider_value_withheld integer;
ALTER TABLE screener_stocks ADD COLUMN IF NOT EXISTS insider_econ_duplicates integer;

-- Rollback:
--   ALTER TABLE screener_stocks DROP COLUMN IF EXISTS insider_value_withheld;
--   ALTER TABLE screener_stocks DROP COLUMN IF EXISTS insider_econ_duplicates;
