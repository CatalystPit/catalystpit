-- Additive/nullable. Apply once to production with owner authorization
-- BEFORE deployment; neither preview requests nor cron execute this migration.
ALTER TABLE screener_fundamentals
  ADD COLUMN IF NOT EXISTS fiscal_ev_adjustment double precision,
  ADD COLUMN IF NOT EXISTS capital_fiscal_year_end date,
  ADD COLUMN IF NOT EXISTS eps_fiscal_year_end date;
ALTER TABLE screener_stocks
  ADD COLUMN IF NOT EXISTS capital_fiscal_year_end date,
  ADD COLUMN IF NOT EXISTS eps_fiscal_year_end date;
-- Roll back code before dropping these columns; keeping nullable columns is safe.
