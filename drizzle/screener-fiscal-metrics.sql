-- Explicit, additive, idempotent migration. Apply with owner authorization
-- before deploying fiscal metrics. Preview requests must not apply this DDL.
ALTER TABLE screener_stocks ADD COLUMN IF NOT EXISTS p_fcf DOUBLE PRECISION;
ALTER TABLE screener_stocks ADD COLUMN IF NOT EXISTS fcf_fiscal_year_end DATE;
ALTER TABLE screener_stocks ADD COLUMN IF NOT EXISTS revenue_fiscal_year_end DATE;
ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS fcf_fiscal_year_end DATE;
ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS revenue_fiscal_year_end DATE;
