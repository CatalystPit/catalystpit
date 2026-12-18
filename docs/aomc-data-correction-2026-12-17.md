# AOMC data correction — report

Written 2026-12-17. **The complaint was accurate in every particular.** All six reported defects were
reproduced on the live page, traced to source, corrected or suppressed, and verified in production.

Verified independently against the 8-K, the Schedule 13D/A, the Schedule 13G/A, the S-8, SEC's XBRL
company facts, SEC's submissions metadata and Nasdaq's notice before anything was changed.

---

## 1. Root cause

**Nothing was broken. Every pipeline faithfully republished stale primary data, every night.**

A merger breaks all of our identity sources at once, and they all fail quiet:

| Field | Reads | Why it was stale |
|---|---|---|
| Company name | `security_identity` ← Form 4 → registrant → sec_ticker → provider | All four resolve to EDGAR's **conformed registrant name**, which still said `ODYSSEY MARINE EXPLORATION INC` — including on Form 4s filed **2026-12-15 and 12-16**, six days after the name change. EDGAR updates a conformed name on the next cover-page filing, not on the 8-K announcing it. |
| Shares outstanding | `screener_meta.shares_out` ← SEC XBRL `dei:EntityCommonStockSharesOutstanding` | The newest cover-page fact SEC holds is **2,347,568 as of 2026-10-29**, from the 10-Q filed 11-02 — post-reverse-split, **pre-merger**. There is no newer one and will not be until the FY2026 10-K. |
| Market cap | `shares_out × last licensed close` | Correct arithmetic on a denominator **~13.7× too small**. |
| Industry / description | SIC 4400 ← SEC submissions | SEC still has 4400 on file for the registrant. |
| OMEX as an active peer | `screener_stocks` + peer query | The universe still discovered OMEX (it has candles and filings), and the peer query only needs `market_cap > 0`. |

So this is a ~40-day hole between a corporate action taking legal effect and the primary sources
catching up. **No automated source can close it, because the authoritative fact is not yet published.**

**A one-off `UPDATE` would have been reverted by the nightly rebuild.** That is why the fix lives inside
the rebuild.

### A material fact the complaint omitted

**A 1-for-25 reverse stock split took effect 2026-10-28** (split-adjusted trading from 10-29). Every
share figure in this matter has to be read against it: `2,347,568 × 25 = 58,689,200`, which is the
pre-split Odyssey count. Any comparison of pre-November and post-November share figures without that
adjustment is wrong by 25×.

## 2. Actual data source of each incorrect field (requirement H)

**No vendor is responsible. Tiingo supplied none of the incorrect fields** — its only contribution is
the daily close, which was correct throughout (`tiingo_split_adj`, properly split-adjusted; OMEX stops
2026-12-09, AOMC continues from 12-10, which is exactly right).

| Incorrect field | Actual source | `updated_at` |
|---|---|---|
| `security_identity.name` | our Form 4 ingest → EDGAR conformed name | 2026-12-17 08:30 |
| `screener_meta.name` / `.shares_out` / `.market_cap` | `src/lib/sec/run-fundamentals-ingest.mjs` ← SEC XBRL + licensed close | 2026-12-17 07:53 |
| `screener_stocks.company` / `.market_cap` / `.shares_out` | `rebuildScreener` ← the two above | 2026-12-17 08:30 |
| `sic_code` 4400, sector, industry | `src/lib/screener-data.js` ← `data.sec.gov/submissions` | 2026-12-17 07:53 |
| cached page bundle | `unstable_cache`, 6-hour TTL, survives deploys | — |

**No correction report to a vendor is warranted, and none was prepared.** Nothing was sent to anyone.

**We already held the right name and never looked at it.** `security_asset_type`, sourced from the
exchanges' own published symbol directory (`nasdaqtrader:symdir`), carried
`American Ocean Minerals Corporation - Common Stock` for AOMC, refreshed **this morning**. It is not in
the name precedence at all. Promoting it generally is tempting and was **not** done: that file
describes *securities*, not companies (`ETRACS Monthly Pay 2x Leveraged...`), and feeding it into the
name column is the exact bug class that once put `PHARMACEUTICAL PREPARATIONS` under ZTS. Recommended
as a separate, reviewable change — not smuggled into a data repair.

## 3. Fields corrected or suppressed

| Field | Action | Basis |
|---|---|---|
| Company name | **Corrected** → `American Ocean Minerals Corporation` | 8-K cover and S-8 cover: the registrant naming itself |
| Shares outstanding | **SUPPRESSED** | see below |
| Market capitalisation | **SUPPRESSED** | a cap is a share count × a price |
| Float shares | **SUPPRESSED** | a subset of a count just withdrawn |
| SIC 4400 | **Kept, relabelled** | a current regulatory code; now says so |
| Business description | **Added**, in the issuer's own words | 8-K Item 8.01 |
| Pre-merger financials | **Kept, attributed to the predecessor** | period was already right; the owner was not |
| OMEX active row | **Retired** | 8-K Item 8.01, Nasdaq notice, our own candles |

### Why the share count is suppressed rather than replaced

The obvious fix is to write the 13D/A's **32,162,338**. It does not survive checking, and the brief
explicitly warned against copying it:

- **EDGAR full-text search for `"32,162,338"` across December 2026 returns exactly ONE document** — that
  13D/A. The issuer has filed the number nowhere.
- Inside it, the figure is a **Rule 13d-3 beneficial-ownership denominator**, attributed (*"as provided
  by the Issuer"*) and qualified (*"assumes the exercise of the Tranche 3 Warrants"*). That is not a
  cover-page outstanding-share count and is not interchangeable with one.
- The independent 13G/A filed the same day is only **consistent**, not corroborating: 360,329 shares at
  *"1.1% of the class"* admits any denominator from ~31.3M to ~34.3M. Two Seas' 633,711 at *"2.0%"*
  admits ~30.9M to ~32.5M. The overlap contains 32,162,338 and a great deal else.
- The 8-K states **no** post-closing share count. Its only percentage (79.7%) is expressly computed
  *"assuming full conversion of all Series H preferred shares"*, so it cannot be inverted into one.

The count is the denominator of a figure we print as fact. Swapping a number 13.7× wrong for one that
is *probably* right is still publishing a figure we cannot source. It is **recorded in the repository
for audit with its provenance and marked unpublished**, and the page now says: *"We hold no share count
for this security that we can vouch for, so no market capitalisation is published. Nothing has been
estimated in its place."*

**This self-heals.** When the issuer files its next cover page, the existing SEC ingest picks it up with
no code change.

### One claim in the complaint I did not adopt

- **"Current business is a deep-sea critical minerals platform."** No SEC filing uses that phrase, and
  **"Pacific Critical Minerals, Inc." is the entity Odyssey's Mexican interest was spun OUT to** — so
  as a summary of what AOMC now holds it is misleading. The page instead quotes Item 8.01 verbatim.
  (The phrase does appear in the issuer's own press-release headline, which Nasdaq links from
  ECA2026-922: *"…Complete Merger, Creating U.S.-Based Deep-Sea Critical Minerals Platform"*. That is
  where the adviser's wording came from. A press-release headline is still not a filed description,
  and the spun-out entity's name makes the specific phrasing worse, not better.)

### CORRECTED 2026-12-17: the CUSIP did change

An earlier version of this report said the CUSIP *"did not change at the merger"*, on the strength of
the 8-K's sentence *"The CUSIP number for the common stock is expected to remain the same."* **That was
wrong, and the complaint was right.** Nasdaq Equity Corporate Actions Alert ECA2026-922 states the
change explicitly:

```
The details of the name, symbol, & CUSIP changes are as follows:
  Current Company Name & Issue Type : Odyssey Marine Exploration, Inc. Common Stock
  New Company Name & Issue Type     : American Ocean Minerals Corporation Common Stock
  Current CUSIP                     : 676118300
  New CUSIP                         : 028710101
  Current Symbol                    : OMEX          New Symbol: AOMC
  Marketplace Effective Date        : Thursday, December 10, 2026
```

The 8-K's sentence was filed the day before closing and is a forward-looking expectation; the notice is
the marketplace's record of the action it actually carried out, published on the closing date. Both
post-closing Schedule 13 cover pages carry `028710101` (13D/A `0000902664-26-004833`, and the 13G/A
filed the same day). Verified by re-fetching the notice and the 8-K.

`lib/corporate-actions.mjs` now records `cusip: '028710101'` **and** `formerCusip: '676118300'` on AOMC,
the mirror pair on the retired OMEX record, and the reasoning above as a comment. No published surface
displays a CUSIP for a security — the only CUSIPs the site renders are 13F holdings identifiers, which
are a different thing — so this correction is to the record and the documentation, not to a page.
`verify-corporate-actions` now asserts that **a record claiming a CUSIP change cites the
corporate-actions notice**, because an 8-K states an expectation and the notice states what happened.

## 4. Actual live AOMC result (verified in production)

```
TITLE : American Ocean Minerals (AOMC) · Insider Trades · CatalystPit
H1    : AOMC  American Ocean Minerals Corporation
DESC  : American Ocean Minerals Corporation (NASDAQ: AOMC): Latest Form 4 insider trades and market news.

absent   '2,347,568'  -> 0      absent  '$16.48M' -> 0      absent '32,162,338' -> 0
present  'American Ocean Minerals Corporation' -> 13
present  'SIC code 4400 ... a regulatory code, not a description of the current business'
present  'no market capitalisation is published'
present  'are those of the predecessor'
OMEX in peer list -> False       JSON-LD names Odyssey -> False

/api/screener?ticker=AOMC  -> company=American Ocean Minerals Corporation  marketCap=''  sharesOut=''  floatShares=''
/api/screener?ticker=OMEX  -> 0 rows
/api/symbol-search?q=american ocean -> [{"ticker":"AOMC","name":"American Ocean Minerals Corporation"}]
/api/symbol-search?q=OMEX           -> OMEX no longer offered
/ticker/OMEX  -> HTTP 200, "no longer trades", "replaced by AOMC", stale $29.8M cap gone
```

Peers are now RCL, CCL, NCLH, KEX, MATX — still the SIC 4400 link graph, with the company no longer
listed as a peer of itself.

### Two defects found only by checking production, not the database

1. **The cache would have swallowed the whole fix.** `unstable_cache` survives a deploy and had a
   6-hour TTL, so the first deploy shipped the new prose while the name, share count, market cap and
   OMEX peer still came from the cached v7 bundle. Fixed by bumping the shape key to **v8** — the rule
   that file already documents. Without it the correction would have passed every suite and changed
   nothing a reader could see.
2. **A fourth copy of the share count.** After the ticker page was clean,
   `/api/screener?ticker=AOMC` still answered `"sharesOut":2347568`: the Screener reads
   `screener_stocks` directly, which carries its own `shares_out`.
3. **Company search was an entirely separate stale path.** `/api/symbol-search` builds its index from
   SEC's `company_tickers.json` and never reads the security master, so it offered the retired OMEX as
   a live result, named AOMC after its predecessor, and returned **nothing** for "american ocean".

## 5. Treatment of historical OMEX

**Nothing historical was deleted, and the suite asserts it.**

| | before | after |
|---|---|---|
| OMEX daily candles | 321 | **321** |
| OMEX Form 4 rows | 12 | **12** |
| AOMC daily candles | 2,252 | **2,252** |

Only the **active `screener_stocks` row** was removed — the same thing `rebuildScreener`'s own prune
already does to any delisted symbol. That one deletion is what removes OMEX from the Screener, from
company search and from every peer list.

`/ticker/OMEX` still returns **200** and still serves the full historical record, now stating that the
symbol was replaced by AOMC and that what follows is the historical record under the former symbol.
OMEX's own `security_identity` name is left as Odyssey Marine Exploration — that is correct history.

**Retirement was asserted from evidence, never inferred.** The tempting rule — "a symbol directory row
that stopped refreshing is delisted" — looked conclusive and is wrong: **62 rows are stale by that
test and still listed**, among them Organon (OGN) and Stem (STEM). It would have delisted 62 live
securities to fix one dead one.

## 6. How recurrence is prevented (requirement I)

`src/lib/corporate-actions.mjs` holds the verified facts as a **declarative list in git**, each claim
with the filing it came from, re-asserted as the **last step of every `rebuildScreener`** — after the
prune, after the meta upsert, and after the identity refresh. In git they are reviewable and diffable;
in a table they would be one `UPDATE` away from silent.

`IDENTITY_SOURCES` gains **`corporate_action` at the top**. Stored under a source `sourceRank` did not
recognise, the override ranked `+Infinity` and the nightly refresh overwrote the verified name on
**every run** — the rebuild re-asserted it afterwards, so the end state was right and the invariant was
not. That is the green-while-wrong shape that gets found months later.

`scripts/verify-corporate-actions.mjs` — **67 checks, all passing.** It plants the exact stale values
the pipeline produced and asserts they are *corrected again, not obeyed*; it runs
`refreshSecurityIdentity`'s own upsert against the live row and asserts the verified name survives it;
and it asserts the historical tables are untouched.

**Every assertion was mutation-tested, and that caught a bug in my own test**: the OMEX assertion
passed with `retire` flipped to `false`, because an earlier run had already deleted the row — the test
was reading a state it had caused. The precondition is now written immediately before the call.

Also fixed: `scripts/build-security-identity.mjs` calls the same refresh with no rebuild around it and
would have reverted the name **permanently**; it now re-asserts the list too.

## 7. Suites

| | |
|---|---|
| `verify-corporate-actions` | **67 / 67** (new) |
| `verify-security-identity` | **46 / 46** |
| `verify-company-identity` | **190 / 190** |
| `verify-ticker-ssr` | **195 / 195** |
| `verify-screener-integrity` | **fails on a broken local `@clerk/nextjs` install — identically on clean HEAD.** Pre-existing, environmental, confirmed by stashing. |

`verify-company-identity` held a **hard-coded copy** of the precedence, so adding to the single
definition failed it against correct code. It now derives from `IDENTITY_SOURCES` — the same rule the
upsert's rank array already followed.

## 8. Production commits

```
1a21560  Prove the precedence guard against the live row
8f7c64a  Suppress the fourth copy of the pre-merger share count
17e235e  Fix the second stale name path: company search
3047295  Name the predecessor behind AOMC's pre-merger financials
e0460c8  Bump the ticker bundle shape so the AOMC correction actually reaches readers
03428bd  Correct AOMC after the merger, and stop the pipeline reverting it nightly
```

All pushed to `origin/main` and live.

## 9. Adjacent, not fixed — flagged deliberately

`screener_fundamentals` carries **`eps_ttm = +5.05` alongside `net_income_ttm = −$31,011,378`** for
AOMC. A positive EPS beside a $31M net loss cannot both be right. No P/E is published for AOMC
(measured: zero occurrences on the live page), so nothing wrong is currently reaching a reader through
it, and it is **not** caused by the merger handling — it predates it. Out of scope for this brief, and
worth a look: if the sign is a reverse-split artefact it will affect other symbols too.

## 10. Scope

- No website rebuild. No pricing, Stripe, AdSense, Tiingo or StatsNext changes. No SEO audit.
- No vendor contacted. Nothing published, nothing sent.
- No historical filings deleted. No company duplicated.
- The exchange-directory name source is **recommended, not implemented** — see §2.
