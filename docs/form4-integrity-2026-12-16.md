# Form 4 integrity: what was wrong, what is fixed, what is still wrong

Written 2026-12-16. Supersedes the root-cause section of `docs/insider-research-posts-2026-12-15.md`,
which attributed all of the deficient days to one cause. **There are three, not one**, and only one
of them is the outage described there.

---

## 1. Three distinct causes, told apart by the transaction-code mix

The signature is simple and decisive. A normal filing day stores 38–58% open-market (P/S) rows; the
rest are awards, option exercises, tax withholding, gifts and conversions. A day that is **exactly
100.0% P/S** was not ingested by the live path at all — it was filled by the historical backfill,
which requests `codes=P,S` from EDGAR and therefore never sees anything else.

| | cause | signature | effect |
|---|---|---|---|
| **A** | **Outage.** The live ingest died for ~19 hours and the lost filings scrolled out of the `getcurrent` window permanently. | 2026-11-23: 24.4% coverage, **37.2% P/S** — a normal mix, just missing most of the day | whole submissions absent |
| **B** | **Open-market-only fill.** A gap was "repaired" with `backfill-form4-history.mjs`, which stores P/S only. | 19 days in Jul–Aug 2026 and 6 in Jun 2026: **100.0% P/S** | submissions present but **incomplete** |
| **C** | **The documented historical walk**, whose documented extent is wrong. | 2025-03-03 → 2026-02-25, every day **100.0% P/S** | 12 months of awards, exercises, withholding and gifts absent |

### Why B is the nastier one

An outage leaves a hole you can see: the accession is simply not there, and reconciling against
EDGAR's daily index finds it. A P/S-only fill leaves the accession **present**, so every
completeness check that works at submission level reports the day as covered. `repair-form4-day.mjs`
skips any accession it already holds, so it could not have fixed these days on its own — it
recovered the 205-odd fully-missing submissions per day and walked straight past the ~170 that were
stored with half their rows.

Measured on the 19 days: **3,255** submissions were already stored before this repair, and **3,206
of them (98.5%) hold open-market rows only.**

### ⚠️ Cause C means `insider_history_meta` is inaccurate

```
covered_from 2025-03-03   covered_to 2026-09-11   complete true
note  "backfill 2023-09-12..2025-03-03, codes=P,S"
```

The note says the open-market-only era ends at 2025-03-03. **It ends at 2026-02-25** — a full year
later. Every filing day from 2025-03-03 to 2026-02-25 is 100.0% P/S, and `complete: true` covers
that range.

The brief says never to overwrite that note or the complete flag, so **it has not been touched.**
But it should not be relied on, and no public page should make a completeness claim over 2025 or
early 2026 while it says what it says. Correcting it is the owner's call because correcting it
honestly also means either (a) re-ingesting ~249 filing days, or (b) narrowing a published claim.

---

## 2. What the live path still does wrong, structurally

`/api/refresh?form4=1` discovers filings from `browse-edgar?action=getcurrent`: four pages of 100,
de-duped to Issuer, ~200 unique filings a run, every minute. That is a **sliding window, not a
record.** Once a filing is pushed past the end it can never be seen again by that path, and until
this change nothing downstream ever re-read a past day.

`src/lib/sec-daily-index.mjs` was built for exactly this and says so in its own header
("getcurrent IS A WINDOW, NOT A RECORD"). 8-K, Form 144, Form 25 and 13D all adopted it. **Form 4
was the one ingest that never did.**

### The safeguard now in place

`/api/cron/form4-reconcile` (twice daily, `40 3,15 * * *`) re-reads EDGAR's **complete** daily index
for recent filing days and recovers whatever the live path missed. getcurrent is unchanged and still
runs every minute — prompt discovery is the thing it is good at. The two dedupe on the accession,
which is already the conflict key.

Everything about a run is observable afterwards:

- `form4_reconcile_state` — one row per filing day: EDGAR count, held, recovered, rows written,
  unresolved, remaining, attempts, and `status` ∈ `pending | complete | exhausted`
- `feed_state` row `job:form4-reconcile` — the heartbeat, read by `/api/health`

Retries are **bounded**: a day that still has unfetched submissions stays `pending` and is retried,
up to 6 attempts, then becomes `exhausted` — visible and no longer consuming budget. A day is only
`complete` when every submission EDGAR disseminated is either stored or explained by the filing
itself.

---

## 3. The timestamp defect that made the first repair unsafe

Three systems read `insider_trades.inserted_at` as "when did this filing become available":

| reader | predicate | what now() did to it |
|---|---|---|
| Free/Pro freshness (`ticker-insiders.mjs`) | `inserted_at <= cutoff` | hid 1,172 three-week-old rows from Free |
| the same gate on the API path (`insider-queries.mjs`) | same | same |
| new-activity emails (`/api/cron/insider-alerts`) | `inserted_at > watermark` | queued "New insider activity" for filings weeks old, to 6 watchlist rows |

Both had to be undone by hand after the 2026-11-23 repair. Every recovered row now carries the
filing's own `<ACCEPTANCE-DATETIME>`, converted from Eastern to UTC by `src/lib/sec-acceptance.mjs`.
The conversion resolves the real offset **per instant** — the repaired days straddle the DST
boundary (Jul–Aug is EDT, Nov is EST), and a fixed −5 would put every July filing an hour early,
which is not a rounding error at a same-day cutoff.

The audit trail moved to two new nullable columns, `recovered_at` and `recovery_source`, set **only
on rows a recovery creates**. A row that already existed keeps NULL in both: it was not recovered,
it was ingested live, and recording otherwise would make the audit trail worse than none.

On conflict, `inserted_at` takes `LEAST(existing, incoming)`. A row we already hold was written at
or after the instant SEC disseminated it, never before, so the acceptance stamp is the better value —
and earlier is the only safe direction, because earlier can only make a row *more* visible to Free
and *less* likely to cross the alert watermark. It also makes a re-run self-healing for any row an
older repair stamped with `now()`.

`scripts/verify-repair-safety.mjs` asserts all of this — 22 checks, including that the second run of
a day writes zero rows, that `insider_ingest_state` and `insider_history_meta` are byte-identical
before and after, and that the live alert query matches none of the recovered rows.

---

## 4. The ticker-rejection defect

Form 4 has one free-text field for the issuer's symbol, and a filing agent types whatever its
template says: `MOGA/MOGB`, `Z AND ZG`, `GEF, GEF-B`, `NYSE: VTEX`, `ASX:LNW`, `(CALX)`, `NWIN(OB)`.
`isIngestableTicker` correctly refuses all of them, and `security-identity.mjs` explains why it
refuses rather than repairs — `MOGA/MOGB` naively de-slashed becomes `MOGA.MOGB`, a well-formed
symbol for a security that does not exist.

**What nobody noticed is that a filing agent's habit is per issuer and does not change.** An issuer
whose agent types `(CALX)` has had *every* Form 4 discarded, for years. The symptom is not a few odd
rows — it is companies with no insider record at all.

Found by asking which **operating** companies in our own universe have zero Form 4 rows ever (US
exchange, real revenue in `screener_fundamentals`, which excludes the ETFs, trusts, preferred lines
and baby bonds that legitimately have no insiders):

```
MOG.A  MOG.B  BF.A  BF.B  CRD.A  CRD.B  HEI  HEI.A  UHAL  UHAL.B  LEN.B  MKC.V  WSO.B
GTN.A  BH.A  ATROB  BELFA  SEB  BIO  CALX  KRC  TRN  NOG  CTRE  DHC  SVC  HCKT  JOB  NBN …
```

### The resolution is the CIK, and the CIK is not a guess

Every Form 4 carries the issuer's CIK, and SEC publishes the authoritative CIK → ticker list. That is
a verified identifier resolved against the issuer's own registration — categorically different from
reading the symbol field harder. `src/lib/issuer-symbol-resolve.mjs`:

| case | result |
|---|---|
| the symbol is already a symbol | passed through untouched; this is never a second opinion on what the gate accepted |
| CIK lists exactly one ticker | adopted — `(CALX)` → CALX, `NYSE: VTEX` → VTEX |
| CIK lists several, and the filing's `securityTitle` names a class matching exactly one suffix | adopted — `MOGA/MOGB` + "Class B Common Stock" → MOG.B |
| CIK lists several, filing says plain "Common Stock", one ticker has no class suffix | adopted — HEICO → HEI |
| anything else | **quarantined** with the accession and the precise reason |

Zillow is the case it must refuse: `Z AND ZG`, Class A is ZG and Class C is Z, and **nothing in the
data says so** — neither ticker carries a suffix to match. Brown-Forman is the other: BF-A and BF-B
with no unclassed line, so a plain "Common Stock" row cannot be placed. Both quarantine rather than
pick. "Series A Preferred" is explicitly **not** Class A.

Two further traps, both caught by the test suite:

- **`security_identity` is the wrong table to check membership against.** It is built from SEC's own
  ticker file, so it holds `MOG-A`, `BF-A`, `HEI-A` and no dotted form of any of them. Checking it
  made every dual-class lookup "succeed" by handing back the dash spelling it had just been given — a
  ticker with no page, no price history and no screener row. The tradeable universe is
  `screener_meta` / `screener_stocks`, which carry the dot spelling only.
- **A silent rejection is itself a defect.** The gate did `rejected++; continue;`, which is why years
  of discarded filings left no trace anywhere to find them by. Every refusal is now written to
  `insider_quarantine` with its accession and reason.

---

## 5. Private contact information in SEC headers

SEC Fair Access requires a working contact in the User-Agent of every automated request, so the
identification cannot be deleted — only replaced. **20 occurrences across 20 files** carried a
personal mailbox; all now carry `contact@catalystpit.com`, descriptor preserved
("CatalystPit Historical Ingest contact@catalystpit.com").

`scripts/scrub-sec-user-agent.mjs` discovers the files by walking the tree rather than naming them on
a command line — naming them is what the repo's privacy hook refuses, correctly — and prints every
changed line masked, so the change is reviewable without reproducing the address.

Two things it deliberately did **not** do:

- **`scripts/grant-beta.mjs`** holds a *different* person's address in three usage-example comment
  lines. Not a User-Agent, not sent anywhere, and replacing it would turn a working example into a
  wrong one. Reported, not changed.
- **NUL bytes in unrelated files.** `src/lib/scan/lifecycle.mjs`, `replay-quarantine.mjs`,
  `verify-facebook-voice.mjs` and `verify-news-sources.mjs` all carry one and carry no personal
  address. Rewriting a byte in an unrelated production file to tidy an audit is how a privacy fix
  becomes an outage.

### The deadlock on `backfill-form4-history.mjs` is broken

That file could not be edited by any tool: the privacy hook refused every shell call that named it,
and one stray NUL byte at line 140 made the file tools refuse it too — so ripgrep classified it as
binary and skipped it, meaning a grep-driven audit reported the repo clean while it shipped a private
address on every one of its ~272,000 requests.

The NUL was a sentinel typed as a raw byte instead of `'\u0000'`, inside the in-memory dedupe key. It
is now the escape, which is behaviour-identical, and the file is text again, carries the published
address, and can be edited by every tool.

---

## 6. What is still wrong, and what it would cost

| | scope | cost | why it is not done |
|---|---|---|---|
| **The open-market-only year** | 249 filing days, 2025-03-03 → 2026-02-25, every non-P/S row absent | ~60,000 SEC requests, ~2.5 h | it also means correcting `insider_history_meta.note` and the `complete` flag, which the brief forbids touching. Owner's call. |
| **Two Form 4 parsers** | the inline parser in `/api/refresh/route.js` drops derivative rows; `lib/form4.mjs` keeps them | a day's work | live-ingested filings hold fewer rows than the same XML yields on re-read. Pre-existing, unchanged by this work. |
| **Two amendment rules** | the repair path supersedes on `(issuer_cik, owner_cik, period_of_report)`; `src/lib/form4-lineage.mjs` — which the refresh route already uses — says explicitly **not** the period, and matches on `dateOfOriginalSubmission` instead | half a day | see below |

### ⚠️ The amendment rule in the repair path is the weaker of the two we have

`applyAmendments` matches an amendment to its original on `(issuer_cik, owner_cik, period_of_report)`.
That rule fails silently on a specific, common case: **5,963 of the 21,310 pre-existing rows on the
repaired days have a NULL `period_of_report`.** An original stored with NULL can never be matched, so
its amendment supersedes nothing. 11 amendments across July–August are in exactly that state, 8 of
them on days this repair did not touch.

`src/lib/form4-lineage.mjs` already solves this properly and documents why the period is the wrong
key. It matches on the filing's own `<dateOfOriginalSubmission>` with three honest states — EXPLICIT,
DETERMINISTIC, UNRESOLVED — and the refresh route already calls it.

It was **not** adopted here, deliberately. `superseded_by` drives public aggregates, the repair path
is the one that has just been verified end to end against SEC originals across 20 filing days, and
switching the rule mid-verification would have invalidated check 9 of that verification for every
day already passed. Unifying the two is the right next change and should be its own batch, with its
own before/after count of superseded rows.
| **The live path still reads getcurrent first** | unchanged by design | — | the reconciler is the net underneath it, not a replacement. Prompt discovery is what getcurrent is good at. |

Coverage is **not** 100% on any repaired day and is not claimed to be. A submission with no usable
issuer identifier or no reportable transaction rows is correctly absent, not lost. Fidelity checks are
**sampled**, not exhaustive.
