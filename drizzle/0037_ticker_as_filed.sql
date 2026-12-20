-- THE VALUE A SYMBOL CORRECTION REPLACED, KEPT BESIDE THE CORRECTION.
--
-- ⚠️ ADDITIVE AND NULLABLE. Every existing row reads NULL, which means "this row's ticker has never
-- been rewritten" — not "it was filed empty". Nothing reads this column; it exists so backfill 5b can
-- be undone exactly, by a statement that needs no record of what it did:
--
--     update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null
--      where ticker_as_filed is not null;
--
-- ⚠️ AND IT IS ALSO THE IDEMPOTENCE KEY. A row with a non-null ticker_as_filed has already been
-- corrected; 5b skips it. Without that, a second run would overwrite the preserved original with the
-- corrected value and the rollback above would restore the correction instead of undoing it.
--
-- ── WHAT "AS FILED" MEANS HERE, PRECISELY ───────────────────────────────────
--
-- It holds THE VALUE THIS TABLE HELD before the correction, which is not always the text the filer
-- typed. For the 40 rows 5b corrects first, the stored value is the string '{}' — not a filing agent's
-- typo but an artifact of our own: resolveIssuerSymbol did not await its universe lookup, so a Promise
-- reached the insert and was serialised as an empty object (see PR #17). The filer's actual
-- <issuerTradingSymbol> for those filings is recoverable from the retained document via the accession,
-- and from insider_quarantine for the rows that were quarantined rather than written.
--
-- The column is named for the common case and documented for this one, rather than named for this one.
ALTER TABLE insider_trades ADD COLUMN IF NOT EXISTS ticker_as_filed text;

-- Only the corrected rows carry a value, so a partial index is the whole population.
CREATE INDEX IF NOT EXISTS insider_trades_ticker_as_filed_idx
  ON insider_trades (ticker_as_filed) WHERE ticker_as_filed IS NOT NULL;

-- ── ROLLBACK ────────────────────────────────────────────────────────────────
--
-- Undo the data, keep the column:
--   UPDATE insider_trades SET ticker = ticker_as_filed, ticker_as_filed = NULL
--    WHERE ticker_as_filed IS NOT NULL;
--
-- Remove the column as well (loses the record of what was replaced — run the UPDATE first):
--   DROP INDEX IF EXISTS insider_trades_ticker_as_filed_idx;
--   ALTER TABLE insider_trades DROP COLUMN IF EXISTS ticker_as_filed;
