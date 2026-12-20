# Two ingestion corrections, and the backfill plan for each

Neither is executed. Both change `insider_trades`, which is production data, and the standing rule is
that nothing writes to it without the owner's approval. This document is what that approval would be
given against.

Both defects share a shape worth naming: **the row was kept, so nothing was ever red.** A gap detector
counts filings, and these filings are all present. What is wrong is a field inside them.

---

## 1. Issuer symbols that are not symbols

### What is wrong

`issuerTradingSymbol` is typed by the filer. `src/lib/form4.mjs:166` upper-cases and trims it, screens
it against `PLACEHOLDER_SYMBOLS`, and stores whatever survives. **499 rows across 26 distinct values
are not symbols:**

| stored value | rows | what it is |
|---|---|---|
| `Z AND ZG` | 230 | two tickers joined by a word |
| `WLY, WLYB` · `GEF, GEF-B` · `LEN, LEN.B` | 145 | two tickers in one field |
| `{}` (eight issuers) | 41 | a stringified empty object |
| `1314152` | 24 | a CIK |
| `VHAI OTC` · `FTW U` · `CLBR U` · `MSF A` | 23 | a venue or class suffix after a space |
| `NASDAQ:DHC` · `NYSE: SCS` | 11 | exchange-prefixed |
| `&QUOT;OMEX&QUOT;` | 8 | HTML entities for the quotes around it |
| `LLYVA/K` · `UONE/UONEK` · `SMX; SMXWW` | 12 | several classes, various separators |
| `[NONE]` · `[NONE` · `(NUGN` | 6 | punctuation and placeholders |

**Why it matters, and why it is not merely cosmetic:** nothing will ever look up `GEF, GEF-B`. Those
filings are invisible on the issuer's page while still counting in every market-wide aggregate — so the
market total includes transactions no reader can reach, and the issuer's page under-reports. The
`{}` rows are worse: eight different issuers share one meaningless key.

### The correction

`issuer_cik` is captured and reliable. Resolved against SEC's own `company_tickers.json`:

- **446 of 499 rows (89%), 18 of 26 cases, resolve.**
- **53 rows (7 cases) do not** — the CIK is absent from SEC's index, usually a recent or delisted shell.

⚠️ **But 10 of the 18 resolve to SEVERAL symbols**, because the issuer has several share classes:
`GEF → GEF/GEF-B`, `LEN → LEN/LEN-B`, `{} (cik 25475) → CRD-A/CRD-B`, `LLYVA/K → LLYVA/LLYVB/LLYVK`.
A Form 4 covering two classes genuinely covers both, and the transaction's own `security_title` says
which. **Picking one would replace a visibly wrong value with an invisibly wrong one**, which is the
worse failure: nobody audits a field that looks fine.

So the correction has three outcomes, not one:

Measured by `scripts/backfill-issuer-symbols.mjs --dry-run`, which writes nothing:

| case | rows | action |
|---|---|---|
| CIK resolves to one symbol, or `security_title` names the class | **121** | rewrite `ticker` |
| CIK resolves to several and the class is ambiguous | **325** | **leave as filed, keep the flag** |
| CIK absent from SEC's index | **53** | **leave as filed, keep the flag** |

⚠️ **The ambiguous bucket is the larger one, and deliberately so.** 230 of those 325 rows are Zillow's
`Z AND ZG`: the filings say Class C, and Zillow's Class C trades as `Z` while `ZG` is Class A — a
mapping no suffix rule can derive, because neither symbol carries a class suffix. 55 more are
`WLY, WLYB` with the same shape. These need a per-issuer decision from the owner, which is precisely
why they are listed individually in the dry run rather than folded into a total.

The ratchet in `verify-same-day-accessions` would move **499 → 378**, and 378 is then a reviewed,
documented residue rather than an unexamined one.

### Provenance

A new nullable column, `ticker_as_filed`, holds the original string on every row the backfill touches.
No existing value is destroyed; the raw SEC document is already retained and is unaffected. A row whose
`ticker_as_filed` is non-null is one we corrected, and the pair is auditable for ever.

### Sequence

1. Parser fix in `form4.mjs` so **no new row is created wrong**: resolve by CIK when the raw symbol
   fails `^[A-Z][A-Z0-9.-]{0,9}$`, record `ticker_as_filed`, leave `ticker` null rather than guess
   when ambiguous. Ship and observe for one ingestion cycle.
2. Dry run `scripts/backfill-issuer-symbols.mjs --dry-run`, which **writes nothing** and emits the
   per-row before/after for review.
3. Owner reviews that output. The ambiguous and unresolved rows are listed explicitly, not summarised.
4. Backfill in one transaction, `ticker_as_filed` populated, against a restore point.
5. `verify-same-day-accessions` ratchet drops from 499 to whatever remains, and the remainder is the
   documented, reviewed residue.

### Rollback

`update insider_trades set ticker = ticker_as_filed, ticker_as_filed = null where ticker_as_filed is
not null` restores every original value exactly. The column is additive and nullable, so the schema
change itself needs no rollback.

---

## 2. Reporting-owner identity on joint filings

### What is wrong — and what is deliberately right

2,400 rows (0.9%) carry no `owner_cik`, and **this is not a parsing bug.** `form4.mjs:197` reads every
`<rptOwnerCik>` in the document and stores one only when there is exactly one:

```js
const ownerCik = ownerCiks.length === 1 ? ownerCiks[0] : null;
```

On a joint filing — several reporting owners on one submission — taking the first would staple owner
A's identity to owner B's transactions, and nothing downstream could detect it. The null is the honest
answer and must stay.

**But it is now load-bearing in a way it was not when it was written.** The economic-duplicate rule
needs positive evidence of common beneficial ownership, and `owner_cik` is the evidence. Where it is
absent the rule can only answer "cannot tell", so Medline's 2026-11-23 secondary — every filer an
entity, every accession a joint filing — is retained and flagged rather than corrected. **About
$1.98bn of double-counting stays in the published figure, disclosed rather than silently present.**

### The correction

Store the **set**, not a guess. A new table:

```sql
create table if not exists form4_reporting_owners (
  accession   text not null,
  owner_cik   text not null,
  owner_name  text,
  primary key (accession, owner_cik)
);
```

The parser already extracts `ownerCiks` as an array and discards it. Writing it costs one insert per
filing and changes no existing column.

**This yields the evidence directly, and better than a single CIK would:** two accessions whose owner
sets intersect share a reporting person, which is exactly what the duplicate rule asks. A group filing
by four Carlyle vehicles and its paired filing become provably one economic transaction — and twelve
directors, whose sets are disjoint, provably are not.

### Sequence

1. Add the table and write to it on ingest. **No change to `insider_trades`, no backfill required for
   new filings.** Observe one cycle.
2. Backfill historic accessions. ⚠️ **"A read of our own archive, no SEC refetch" was wrong — there is
   no archive.** Measured: of 162,670 accessions, 162,005 already carry an `owner_cik`, which IS the
   complete owner set for a single-owner filing, so those insert from our own rows with no network.
   Only the **665** joint filings needed a document re-read, at the reconciler's existing pacer.
   Executed 2026-12-20: 164,748 rows (162,005 + 2,743), 3 documents unretrievable.
3. Extend `economicRankSql` with a fourth evidence tier: owner sets intersect → one transaction. The
   parity harness gains fixtures for it, and `isOneEconomicTransaction` gains the same tier, because
   the two are tested for identical verdicts.
4. ⚠️ **MEDLINE DOES NOT FLIP, AND STEP 4 AS WRITTEN WAS WRONG.** The backfill ran; the evidence says
   its accessions name **no reporting person in common**, because each submission names a different
   layer of one ownership chain (the partnership, its GP, the manager, the parent) rather than the same
   people twice. Affiliation by chain of control is not affiliation by shared signatory, and only the
   second is what this tier tests. Medline's assertion therefore stays "flagged uncertain", and
   `verify-ownership-evidence` now guards that it stays — see docs/release-sequence.md, stage 5c, for
   the measured owner sets. The tier still earns its place: 47 groups merge on evidence
   ($160,624,158 of double counting) and 100 move from "cannot tell" to a stated independence.

### Rollback

Drop `form4_reporting_owners`. Nothing in `insider_trades` is touched at any point, so there is nothing
to restore; the duplicate rule falls back to the evidence it has today and MDLN returns to flagged.

---

## What neither plan does

- **Neither deletes or overwrites a raw SEC document.** Both corrections are derived-field work.
- **Neither guesses.** Where the evidence is ambiguous the row keeps its filed value and its flag; the
  residue is reported, not quietly absorbed.
- **Neither runs automatically.** Both backfills are scripts the owner invokes after reading a dry run.
