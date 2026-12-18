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
d204a69  Assert the research layer's purity by its promise, not by its import count
cafefdf  Withhold a per-share figure that contradicts the earnings it divides
eeedf01  Correct the CUSIP: Nasdaq recorded the change the 8-K said would not happen
0ee7fce  Document the AOMC correction
1a21560  Prove the precedence guard against the live row
8f7c64a  Suppress the fourth copy of the pre-merger share count
17e235e  Fix the second stale name path: company search
3047295  Name the predecessor behind AOMC's pre-merger financials
e0460c8  Bump the ticker bundle shape so the AOMC correction actually reaches readers
03428bd  Correct AOMC after the merger, and stop the pipeline reverting it nightly
```

All pushed to `origin/main` and live.

## 9. The +$5.05 EPS beside the −$31M net loss — investigated and resolved

### CORRECTED: my earlier statement that no reader was affected was wrong

The first version of this section said *"No P/E is published for AOMC (measured: zero occurrences on the
live page), so nothing wrong is currently reaching a reader through it."* Both halves were wrong. The
measurement was taken on the server-rendered HTML, where the P/E is not printed; the stat grid is
client-rendered from `/api/ticker`, and that endpoint was answering:

```
"peTTM": 1.3743,  "peBasis": "epsDiluted",  "epsTTM": 5.05,  "epsBasicTTM": 5.03
```

And the EPS was never gated behind the P/E at all. The SSR prose put the contradiction in **one
sentence**: *"For the twelve months ended September 30, 2026, filings report revenue of $232,012, net
income of −$31.0M, diluted earnings per share of $5.05 and free cash flow of −$8.9M."* The research
table printed `Diluted EPS (TTM) 5.05` and `Basic EPS (TTM) 5.03`, and the Screener answered
`"pe": 1.3683`.

### Where each figure comes from, exactly

| | concept | period | source | verdict |
|---|---|---|---|---|
| net income | `us-gaap:NetIncomeLoss` | TTM to 2026-09-30 | four quarters, three filed + one derived | **correct** |
| diluted EPS | `us-gaap:EarningsPerShareDiluted` | TTM to 2026-09-30 | four quarters, one of them an artefact | **artefact** |
| basic EPS | `us-gaap:EarningsPerShareBasic` | same | same route | **artefact** |

The TTM window is Q4-2025 … Q3-2026. The quarters, from `sec_xbrl_facts`:

```
epsDiluted  2025-10-01 → 2025-12-31   +7.23   sec:xbrl-derived-q4   accn 0001193125-26-134584
epsDiluted  2026-01-01 → 2026-03-31   −0.04   sec:xbrl-frames       accn 0001193125-26-219739
epsDiluted  2026-04-01 → 2026-06-30   −0.16   sec:xbrl-frames       accn 0001193125-26-344788
epsDiluted  2026-07-01 → 2026-09-30   −1.98   sec:xbrl-frames       accn 0001193125-26-443747
                                      ─────
                                      +5.05   ← the published figure, to the last cent

netIncome   2025-10-01 → 2025-12-31   −17,406,046   sec:xbrl-derived-q4
netIncome   2026-01-01 → 2026-03-31      +347,346
netIncome   2026-04-01 → 2026-06-30    −9,309,787
netIncome   2026-07-01 → 2026-09-30    −4,642,891
                                      ───────────
                                      −31,011,378   ← also the published figure, to the dollar
```

**The +7.23 "quarter" is the whole defect.** There is no Q4 10-Q for any company, so Q4 is derived as
`annual − (Q1+Q2+Q3)`. For AOMC:

- the **1-for-25 reverse split took effect 2026-10-28**, and the 10-Q filed 2026-11-02 **restated the
  prior per-share periods onto the new basis** — the September 2025 quarter went from **−0.31 to −7.86**;
- the annual it is subtracted from is the **FY2025 10-K's −1.10, filed 2026-03-31 and therefore
  pre-split**;
- so `−1.10 − (0.01 − 0.48 − 7.86) = +7.23` — a quarter carrying the sign of the *restatement* rather
  than of the business, large enough to swamp three real loss quarters.

Basic EPS takes the identical route: `−1.10 − (0.08 − 0.48 − 7.86) = +7.16`, and `+7.16 + 0.01 − 0.16
− 1.98 = +5.03`.

**Dollar-denominated facts are immune** — a split does not change net income — which is why
`net_income_ttm` was right throughout, and why the contradiction is detectable from stored data alone.

### Predecessor versus successor

Not the cause here, but worth stating because the question was asked. The accounting acquirer is Legacy
AOM, whose statements the 8-K incorporates separately; these figures are **Odyssey's**, for a period
ending ten weeks before closing. The reverse-acquisition presentation will replace them at the next
annual report. The page already names the predecessor (§3). No post-merger capital structure is mixed
into them: market cap is suppressed, so P/S, P/B and every EV multiple are withheld with it.

### Reconciled? No. Suppressed.

The EPS **cannot** be put on a single basis from the published facts. The 2026 Q1 and Q2 figures
(−0.04, −0.16) are themselves pre-split, Q3 is post-split, and the FY2025 annual is pre-split. Making
them comparable means multiplying by a split factor, and **a split factor is exactly what frames data
does not carry** — the same wall `computeMarketCap` already refuses to climb. So, per instruction:
**suppressed, with the source records preserved.**

`sec_xbrl_facts` is untouched: 11 `epsDiluted`, 11 `epsBasic` and 11 `netIncome` rows for AOMC,
2024-03-31 to 2026-09-30, exactly as before. The figure returns on its own when the issuer files an
annual report on the new basis.

### The fix is a guard, not a value

`checkPerShareAgainstEarnings` in `lib/sec/xbrl-facts.mjs`, applied inside `deriveFundamentals` **before
anything downstream sees the EPS** — so the published figure, the P/E built on it and the TTM growth
pair all withhold together. Two refusals, both **arithmetic impossibilities rather than heuristics**:

- **A net loss cannot produce a positive EPS.** `NetIncomeLoss` is attributable to the parent, and the
  only adjustment between it and the EPS numerator — preferred dividends — *subtracts*. The rule is
  asymmetric on purpose: a **profit** with a negative EPS is left alone, because that is what a
  preferred dividend looks like.
- **`|net income / EPS|` is the share count the pair implies.** Below `MIN_CREDIBLE_SHARES` (10,000)
  that is not a listed company's share count, it is the split factor showing through. Same floor and
  same reasoning as the market-capitalisation gate, and the suite asserts the two constants agree.

### Verified live

```
/ticker/AOMC   SSR: "revenue of $232,012, net income of -$31.0M and free cash flow of -$8.9M"
                    ← the EPS clause is gone from the sentence
               'Diluted EPS (TTM)'  absent     'Basic EPS (TTM)'  absent
               '5.05' absent / '5.03' absent   (the one '5.05' left on the page is a CSS contrast note)
/api/ticker    epsTTM null · epsBasicTTM null · peTTM null · peBasis null
               netIncomeTTM -31,011,378 · revenueTTM 232,012 · equity -46,207,960 · netMargin -13,366.28
/api/screener  pe null · peg null · ps null · pb null · pCash null · evSales null · evEbitda null
               marketCap null · sharesOut null · floatShares null · company "American Ocean Minerals Corporation"
```

**A fifth copy, found the same way as the fourth.** The ticker page and the ticker API were both clean
while `/api/screener?ticker=AOMC` still answered `"pe": 1.3683` — `screener_stocks` computes and stores
its own P/E as `price / eps_ttm`. Suppressing `eps_ttm` makes the nightly rebuild recompute it as null,
but the stored value survives until that runs, so it was cleared directly. `/api/ticker` also holds a
30-minute Upstash entry (`catalystpit:ticker:AOMC:metric`); that one key was dropped so the endpoint
re-read the corrected row immediately rather than serving the withdrawn figure for another half hour.
Bundle shape **v9** for the same reason v8 was needed.

### ⚠️ This is not one symbol, and the rest is not yet cleared

Measured market-wide on the live table:

| | |
|---|---|
| securities publishing a **positive trailing EPS beside a trailing net loss** | **227** |
| …of which the EPS is above $1 | 166 |
| the largest such figure, live on `/ticker/VTIX` right now | **"Diluted EPS (TTM) 24528227.17"**, beside a $26.2M net loss |
| derived-Q4 per-share facts in the store | 16,723 across 4,547 tickers |
| figures the two guards withhold | **232 diluted of 4,102, 245 basic of 4,195** (~5.7%) |

AOMC and OMEX were cleared directly and verified above. **The other ~230 are still live.** The guard is
deployed, and the nightly fundamentals ingest (07:50 UTC) re-derives every row market-wide and will
write them null without further action — that is the designed path and needs nothing run by hand. A
bulk `UPDATE` to bring it forward was declined by this environment's permission gate; say the word and
it takes one command.

Sanity checks on the half that must *not* be suppressed: Seaboard (`SEB`, $575.79), NVR ($362.02) and
White Mountains (`WTM`, $375.30) all survive both guards, as does any loss-maker with a negative EPS and
any profitable company whose preferred dividends push EPS negative.

### Recommended, not implemented

A third test would catch the remainder: compare the implied share count against the cover-page count and
refuse a wide divergence. `BBOT` at −$1,232.23 implies 139,205 shares, `SLXN` at −$655.78 implies 20,173
— the sign agrees and the floor is cleared, so both pass while being wrong by a split factor. Separating
those from a genuinely high-priced share needs **a tunable tolerance**, which is a judgement rather than
an impossibility, and heavy dilution moves a weighted-average share count legitimately. Not smuggled in
with the certainties.

## 10. Scope

- No website rebuild. No pricing, Stripe, AdSense, Tiingo or StatsNext changes. No SEO audit.
- No vendor contacted. Nothing published, nothing sent.
- No historical filings deleted. No company duplicated.
- The exchange-directory name source is **recommended, not implemented** — see §2.
- The implied-versus-cover-page share count test is **recommended, not implemented** — see §9.
- No financial calculation was rebuilt. The EPS change adds two refusals to the existing derivation;
  no formula, selector or concept chain was altered, and no figure was restated.
