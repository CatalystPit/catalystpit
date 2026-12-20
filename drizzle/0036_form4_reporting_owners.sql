-- EVERY REPORTING OWNER ON A FORM 4, NOT JUST THE ONE WE COULD BE SURE OF.
--
-- ⚠️ WHY. The economic-duplicate rule needs positive evidence of common beneficial ownership, and
-- `insider_trades.owner_cik` is that evidence — but it is deliberately NULL on a joint filing.
-- form4.mjs stores a CIK only when a submission names exactly one reporting owner, because taking the
-- first on a joint filing would staple owner A's identity to owner B's transactions, undetectably.
-- That null is honest and must stay.
--
-- The cost of it: Medline's 2026-11-23 secondary was filed across separate accessions because EDGAR
-- caps a submission at ten reporting persons, every filer is an entity, and every accession is a joint
-- filing. So the rule can only answer "cannot tell", and about $1.98bn of double-counting stays in the
-- published figure, flagged rather than corrected.
--
-- ⚠️ THE PARSER ALREADY COMPUTES THE SET AND DISCARDS IT. form4.mjs:197 reads every <rptOwnerCik> and
-- returns them as `meta.ownerCiks`; nothing persists it. This table is where it goes, and it is BETTER
-- evidence than one CIK would be: two accessions that name a reporting person in common share an owner,
-- which is exactly the question the rule asks, and twelve directors with disjoint sets provably do not.
--
-- ADDITIVE AND SEPARATE. No column of insider_trades is altered, no row is rewritten, nothing is
-- deleted. A deployment that writes this table and a rule that ignores it are both correct, so the
-- write can ship and be observed before anything reads it.

CREATE TABLE IF NOT EXISTS form4_reporting_owners (
  accession   text NOT NULL,
  owner_cik   text NOT NULL,
  owner_name  text,
  -- Which pass wrote the row, so a backfill from our archive is distinguishable from live ingest.
  source      text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (accession, owner_cik)
);

-- The rule asks "which accessions name this owner", so the reverse direction needs an index too.
CREATE INDEX IF NOT EXISTS form4_reporting_owners_owner_idx
  ON form4_reporting_owners (owner_cik, accession);

-- ── ROLLBACK ────────────────────────────────────────────────────────────────
--
-- DROP INDEX IF EXISTS form4_reporting_owners_owner_idx;
-- DROP TABLE IF EXISTS form4_reporting_owners;
--
-- ⚠️ NOTHING ELSE IS NEEDED, AND THAT IS THE POINT OF KEEPING IT SEPARATE. insider_trades is never
-- touched at any stage, so there is no data to restore. With the table gone the duplicate rule falls
-- back to the single-owner evidence it has today and Medline returns to flagged-uncertain, which is
-- where it is now — the rollback state is the current state.

-- ── READ-ONLY CI ROLE ───────────────────────────────────────────────────────
--
-- ⚠️ THE CI ROLE MUST BE ABLE TO SELECT FROM THIS, or the gate's evidence assertions silently lose
-- their subject. If the role was created with ALTER DEFAULT PRIVILEGES this is already handled; if it
-- was granted table by table, it needs:
--
--   GRANT SELECT ON form4_reporting_owners TO <ci_readonly_role>;
--
-- SELECT only. The role has no business writing here or anywhere.
