# Search acquisition backlog — opened 2026-12-04

The ranked list of organic acquisition opportunities for Catalyst Pit, and the record of which
ones have been implemented. Reprioritised whenever new Search Console or Bing data arrives, or
when a SERP observation here is re-checked and found to have changed.

## ⚠️ What is evidence here, and what is deliberately absent

**Used:**

1. The Search Console baseline for 2026-11-28 → 12-01 (`search-console-baseline-2026-11-28.md`) —
   our only first-party demand data. Four days. 3,233 impressions, 3 clicks.
2. **Live SERP observations**, made 2026-12-04, recorded below with the ranking competitors as
   actually returned. These are observations of *who ranks*, not estimates of how much traffic a
   query has.
3. **Our own database**, queried directly, for whether we genuinely hold the data a query wants.
   Row counts and dates in this file are measured, not assumed.

**NOT used, and not to be invented later:**

- ❌ Keyword search volumes. We have no keyword tool and will not guess numbers.
- ❌ Keyword difficulty scores. Same reason.
- ❌ Estimated traffic or estimated revenue per opportunity.
- ❌ AI citations. None has been observed; `citationsObserved` stays empty until one is.

So opportunities are ranked on **four things we can actually see**: whether the SERP's incumbents
are weak, whether we hold the data, how much work it is, and whether the page exists at all today.
Where a rank is a judgement, it says so.

## The finding that reorganised this list

Every one of the eight SERPs observed on 2026-12-04 failed on **freshness or verifiability**, not
on depth. The search engine's own summaries said, unprompted:

| Query observed | What the SERP produced |
|---|---|
| insider buying today Form 4 | "I couldn't find any insider purchases dated today… the most recent results are from late October" |
| ex-dividend calendar this week | "I didn't find a usable confirmed ex-dividend list for this week"; the one "this week" page **still contains the literal template placeholder `{{weekStart}}`** and ranks anyway |
| sectors led the market today | "I couldn't find a sector breakdown for today"; results dominated by scraped boilerplate on `bausabour.ac.in`, `hvnh.edu.vn`, `mycpd2.moh.gov.my` |
| latest 13F filings | newest coverage was the 03/31/2026 quarter; later filings absent |
| congress stock trades | "the results don't include a verified list of trades from the last few weeks" |
| stocks with insider AND institutional buying | only listicles — Insider Monkey, Yahoo, MarketBeat. **No data page ranks at all** |
| which institutions hold AAPL | four sources, four different holder counts (8, 760, 5,943, "BlackRock first" vs "Vanguard first") |
| why is a stock moving / 8-K | SEC.gov definitions plus one auto-refreshing scanner on a `duckdns.org` host |

**Our data is fresher than the pages ranking above us.** `insider_trades` has filings dated today
(max `filing_date` = 2026-12-04, 309,985 rows); `congress_trades` max disclosure 2026-12-04 across
209 members; `dividend_events` holds 906 announced events over the next 14 days across 841 tickers.

That reframes the whole programme. The gap is not research depth — it is that **our fresh data
mostly has no crawlable URL, no server-rendered HTML, and no title aimed at the question.** Several
of the strongest opportunities below are datasets we already compute and already render, which no
search engine can see.

⚠️ **This is an observation about eight SERPs on one day, not a law.** Incumbents fix stale pages.
Re-check before relying on it again.

---

## Ranked backlog

Rank is judgement, informed by the four visible factors. `Status` is the honest state.

### Tier 1 — we hold the data, the SERP is weak, and the page does not exist in HTML

| # | Opportunity | Evidence observed | What we hold | Status |
|---|---|---|---|---|
| 1 | **Insider dollar figures that can be trusted at all** | Precondition for every insider opportunity below, and for AEO/AIO: Pillar 3 wants "the exact supporting number", Pillar 4 "financial figures with clear units" | Measured: of $177,440,672,205 of insider buy/sell value published across the 180-day ticker window, **$85,760,313,233 (48.3%) came from 361 unreconcilable filings** | ✅ **DONE** `beddad6a` |
| 2 | **Insider cluster buys** (3+ insiders, one issuer, 30 days) | `insiderscreener.com/en/screener/cluster_buys` ranks and is **paywalled above Plus**; `gurufocus.com/insider/ceo` is **premium**; `hedgefollow.com/insider-cluster-buys.php`; plus four Apify scrapers built for it. Dedicated URLs = real demand; paywalls = a reachable gap | We already compute it. 50 issuers at ≥3 distinct insiders in 30d; `cluster_insiders_10d` precomputed on every row. The view is **explicitly public** (not auth-gated, unlike row views) | ✅ **DONE** `d6e71adb` + `c2be412f` · live at /insiders/cluster-buys |
| 3 | **CEO and CFO purchases** | `hedgefollow.com/ceo-cfo-insider-buys.php` and `benzinga.com/sec/insider-trades/search/ceo_cfo_purchases_above_25k` both hold dedicated URLs | `/insiders` has a `ceo` view with a CEO/CFO title predicate. 465 "Chief Executive Officer" + 161 "CEO" + 132 "Chief Financial Officer" open-market buys in 90d | ✅ **DONE** `a0dc2385` · /insiders/ceo-cfo-buying. ⚠️ The auth-gate premise was FALSE — see the Batch 2 record |
| 4 | **Cross-evidence agreement — insider *and* institutional accumulation** | **The strongest gap found.** No data page ranks; only Insider Monkey / Yahoo / MarketBeat prose. Insider Monkey's own piece says the signal "gets stronger when institutional buying lines up" — the exact thing `/consensus` computes | `/consensus` exists, is server-rendered and cached, and publishes agreement *and* conflict | ✅ **DONE** `3abdc40f` · /consensus retitled and the pair server-rendered |
| 5 | **Material SEC filings today / why a stock moved** | Weakest SERP of the eight: SEC.gov definitions, Wikipedia, and one scanner on a `duckdns.org` host | `eightk_filings`, `primary_events`, `/scan`, `/markets`. Item-level 8-K data | ✅ **DONE** `23594496` · /filings/material-8k |

### Tier 2 — the data is there and the page exists, but it is not aimed at the question

| # | Opportunity | Evidence observed | What we hold | Status |
|---|---|---|---|---|
| 6 | **Ex-dividend dates this week** | A ranking page in this SERP **still shows `{{weekStart}}` unrendered**. Nothing authoritative covers the current week | 906 announced events, 841 tickers, next 14 days, confirmed-only (never estimated) — a genuine differentiator against estimated calendars | Not started. `/dividends` exists; it is not scoped or titled for "this week" |
| 7 | **Congress trades by individual member** | Many weak incumbents: `arincen.com`, `chartinglens.com`, `luxalgo.com`, `davemanuel.com`, `businessquant.com`, `snowball-analytics.com`. No fortress | `/politicians/[slug]`, 209 members, disclosures to 2026-12-04, `MIN_MEMBER_TRADES` gate, performance-since-trade | Partly done — routes exist and are in the sitemap. Needs per-member answer-first content |
| 8 | **Sector performance for the last completed session** | SERP is scraped boilerplate on university and government hosts — unusually weak | `/heatmap`, `/markets`, `market_breadth` | Not started |
| 9 | **13F quarter-over-quarter position changes** | Nasdaq and Holdings Channel rank per-ticker ("See Which Recent 13F Filers Hold AAPL"); newest coverage observed was 03/31/2026 | `fund_qoq`, `fund_holdings`, `fund_filings`, `/institutions`, `/institutions/[slug]` | Not started |
| 10 | **Institutional ownership of a given ticker** | Four competitors, four irreconcilable holder counts | Our aggregate is **more rigorous than any of them**: holders, shares, value, and the percentage *always with its denominator* | Already server-rendered on ticker pages. ⚠️ Individual fund positions stay unpublished — that is a deliberate security boundary, not a gap to close |
| 11 | **Form 144 / planned-sale disclosures** | Thin coverage generally | `form144_filings` | Not started |
| 12 | **Schedule 13D activist positions** | Specialist, low-competition | `schedule13d_filings`, `schedule13d_with_prior`, with powers and Item 5(c) | Not started |
| 13 | **Short interest by ticker** | Competitive but shallow | `short_interest` | Not started |
| 14 | **Fear & Greed / market sentiment** | CNN owns the head term outright | `/fear-greed`, 8 components at a real score | ⚠️ Low priority. Head term is unwinnable and the standing rule forbids fitting our score to CNN's |

### Tier 3 — real but harder, or the ceiling is low

| # | Opportunity | Evidence observed | Note |
|---|---|---|---|
| 15 | Free stock screener | Finviz / TradingView dominate; most "free" rivals require signup | Our edge is genuine (no signup, 18,000+ securities, SEC-derived fundamentals) but the head term is a long fight |
| 16 | Biggest gainers / losers today | Commodity data, everyone has it | Low differentiation |
| 17 | Unusual volume | `occ_options_volume`, relative volume in the screener | Moderate |
| 18 | Stock comparison (X vs Y) | Large long tail | ⚠️ `/charts` is **`noindex`** today; symbol comparison shipped at `e45f7d59`. Would need an indexable surface — and that is a product decision, not an SEO one |
| 19 | Earnings calendar / surprises | Crowded | `sec_xbrl_facts` gives provable lineage |
| 20 | Dividend history per ticker | Crowded but deep long tail | Already partly on ticker pages |
| 21 | Insider selling | Lower commercial intent than buying | Have it |
| 22 | Late / STOCK Act violation filings | Niche, genuinely newsworthy; `campaignlegal.org` and `notus.org` cover it editorially | We compute late filings in the `/politicians` panels already |
| 23 | Total return swaps and derivative Form 4s | Very niche | Measured: 596 derivative BUY/SELL filings, 84 tickers, $829M |
| 24 | Research hub discoverability | **0 hub impressions in the baseline** while 3,221 of 3,233 came from ticker pages | Hubs are indexable, carry rows and are linked from all 11,841 ticker pages. Nothing technical is blocking them — a time-and-authority problem |
| 25 | Crypto | `/crypto` is `noindex` and unbuilt | Out of scope |

### Explicitly rejected

- **Dated daily archive pages** (`/insiders/2026-12-03`), the pattern Quiver Quantitative ranks
  with — `/news/Insider+Stock+Purchases:+November+04,+2026` appeared eight times in one SERP. It
  demonstrably works. **Not taken now**, because at one page per day per category it is the
  highest-volume page-generation decision available and the brief forbids mass-producing thin
  pages. Revisit deliberately, with a rule for which dates earn a page, not as a side effect.
- **Share-class labels in titles** — rejected on correctness. PBR.A, GNT.B and OPP.A are preferred
  lines; the suffix cannot distinguish them from BRK.B, and labelling a preferred "Class A" is a
  financial misstatement.
- **Optimising for "asx"** (38 impressions, position 1.26, 0 clicks). Searchers want the Australian
  Securities Exchange; our page is ASE Technology Holding. Zero clicks is the correct outcome.
- **llms.txt and "AI schemas"** — speculative. Not treated as a visibility shortcut.

---

## Batch 1 implementation record

### ✅ #1 — Insider dollar figures that can be trusted · `beddad6a` · deployed and verified live

Found by reading the figures on pages that already rank, per the brief, rather than by auditing.

| Page | Published net insider flow | Now |
|---|---|---|
| /ticker/SPPL | **−$67,189,861,661** on a stock closing at $2.45 | −$1.00 |
| /ticker/LONA | **+$9,919,161,281** on a stock closing at $4.76 | no net statable |
| /ticker/IHT | **−$5,171,449,575** | no net statable |
| /ticker/BRK.A | −$18,442,402 | **+$1,530,374 — the sign was wrong** |
| /ticker/ASX | −$20,441,000 | no net statable |
| /ticker/WYNN | −$12,642,665 | no net statable |

`total_value` was not the defect — it equals `shares × price_per_share` in 9,948 of 9,948 sampled
rows. `price_per_share` is, in five distinct ways: a scale error in the filing (UUU states $5,134
for a $5.13 stock), an ADS unit mismatch (Toyota's ordinary-share price against our ADS close,
exactly 1:10), a currency never recorded (TSM files `2330.TW` in TWD, Bradesco `BBDC4` in BRL), a
non-purchase coded as one (Loop Industries' director restating managed-account positions), and —
in at least one case, RPGL — **our own close being the implausible figure**.

Because we usually cannot tell which, nothing is corrected. The dollar value and the per-share
price are **withheld**, and the page says why in a sentence that blames neither side. The shares,
the person, the role, both dates and the link to the filing all survive.

Two things the first draft got wrong, both caught by running the rule against real pages:

- **A strike is not a market price.** It withheld Musk's 303,960,630 Tesla options at a $23.34
  strike against a $404.66 close — $7.09bn genuinely paid. The gate is now scoped to BUY and SELL.
- **An empty sum is not zero.** Withholding every market row left `net = 0`, which reads as
  "balanced out". It is now null, with its own sentence.

Verified before shipping: **120 of 120** unaffected bundles identical to the committed statement,
the rendered insider list **identical on 152 of 152** tickers, **79 of 4,579** pages touched.
`verify-insider-price-sanity` 103/0 with 30 mutation hooks all red. Confirmed live on production.

### Measured, named, and deliberately not fixed

- **Derivative Form 4s enter the net.** 596 BUY/SELL filings on 84 tickers, $829,379,363 — 0.47%
  of gross stated value. Written call options are priced at a premium, not a share price. The price
  gate catches Wynn's as a side effect, but the proper fix excludes derivatives from the net, which
  also changes the trade *counts*. Its own change.
- **`is_officer` is null on 5,107 of 5,363 open-market buys (95%).** Role filtering must come from
  the `title` text, which is populated on 100% of rows. Any future CEO/CFO surface must not rely on
  the boolean.
- **798 code-P rows state `price_per_share = 0` and `total_value = 0`**, so they count as purchases
  while contributing nothing to a net. Understates buying; not a false figure.
- **One BUY row is dated in the future** (2026-12-24), and `OTHER` rows reach 2028-03-19. Aggregates
  should bound `transaction_date <= current_date`.
- **Duplicate insider rows exist** — Mesoblast shows pairs with identical shares and price. The
  unique index allows it (differing accession or `shares_owned_after`). Unquantified.
- **No share class carries a `screener_stocks` identity row**, so none has an exchange, sector or
  market cap. Partly mitigated by the alias consolidation. A data-ingest gap, not code.

## Batch 2 implementation record

All five Tier-1 opportunities are now implemented and deployed. Three new indexable routes exist
where there were none, and one existing page was re-aimed at a query it already answered.

### ✅ #3 — CEO and CFO purchases · `a0dc2385` · `/insiders/ceo-cfo-buying`

269 issuers qualify over 30 days; the page publishes the 100 most recent, newest purchase first.
1,357 open-market officer purchases over 90 days.

**⚠️ The premise in this backlog's own Tier-1 row was wrong, and a production check caught it.**
This file said the opportunity needed "a public-aggregate shape first" because the row view is
"auth-gated — a crawler sees 10 rows". It is not. `verify-ceo-cfo-live` asked production for
`view=ceo` and got **50 rows and no `lockedCount`**. The ten-row cap had been deliberately removed
long ago — Free is the full paginated end-of-day research product and what Pro buys is freshness —
and the removal left an unconditional bare block returning before the preview path, making
`FREE_PREVIEW_ROWS` unreachable behind **three comments** that still described it. `/api/consensus-board`
carried the same thing: `const FREE_ROWS = 5`, read by nothing. Both dead branches are gone and the
comments now say what the routes do.

The aggregate was still the right thing to build, for the reason that was always load-bearing: the
`/insiders` CEO category is **client state**, so clicking it moves a React variable and never the
URL. A JSON endpoint is not an indexable page. The licensed boundary — `eodCutoffIso` — is untouched
and is now asserted so it cannot rot the same way.

**The role rule is the work.** `lib/insider-officer-role.mjs` replaces a substring test that is
wrong in four measured ways:

| Defect | What it does | Example |
|---|---|---|
| `ILIKE '%CEO%'` | matches a bank | "E.V.P. - ChoiceOne Bank (Sub.)" — ChoiC**EO**ne |
| no "former" test | counts an officer who has left | "EVP & Former CFO" (15 rows), "Former President and CEO" |
| no unit test | counts a division's chief executive | "KFC Division CEO" (40), "CEO of Reinsurance" (7) |
| no CFO half | never matched a CFO at all | — |

The negation is deliberately **not positional**: "Former President and CEO" puts four characters
between the qualifier and the role, so an adjacency test misses it. "Interim" and "acting" are not
negations — those people hold the office now. "CEO & Chairman of the Board" (288 rows) must survive,
so an "of" belonging to a chairmanship does not scope the role.

**One rule, two engines.** The pattern *sources* are shared: bound into Postgres `~*` as parameters
and compiled with `new RegExp(src, 'i')` in the module. The suite runs both over **all 7,573
distinct titles in the table — 0 disagreements.** The construct that could have differed is the
edge guard: under case-insensitive matching `[^a-z]` must exclude `A-Z` in both engines, or
"ChoiceOne" passes one and fails the other.

**Shares obey the price rule too**, which looks wrong until the ADS case: a filed share count can
be correct about ordinary shares and wrong by a factor of ten about the security the row names. The
price ratio is the only available signal that the two are different instruments, so it governs both
columns, and both are **null — never 0** — when nothing reconciles. Five of the 100 issuers have no
statable total; each says which kind of missing it is.

**A row of `insider_trades` is a transaction line, not a filing.** The counted window is **776 lines
inside 485 Form 4s**, and Atlassian's chief executive is 84 lines in 15 filings — a daily programme
split across price tranches. The cluster page's column header said "Filings" over that count; it now
says "Purchases", with "Value" beside it.

### ✅ #4 — Insider *and* institutional accumulation · `3abdc40f` · `/consensus`

The strongest gap found, and **one page rather than two**: a separate URL carrying a twelve-row
subset of the board above it is the duplicate the standing instruction forbids. The page title is
what competes in search, and that is what changed — from "Pit Consensus · Evidence Alignment and
Conflict", which names our module, to "Insider and Institutional Buying · Where the Evidence Agrees
and Conflicts".

`crossSourceAccumulation()` now names the pair, server-rendered directly under the accounting:

- **12 companies** with insider purchases filed *and* a larger reported institutional position than
  the quarter before, out of **49** where both sources have filed anything at all.
- **19 companies** where the two point **opposite** ways — more than agree, and in the same section.
- **1 company (SAIC)** whose raw family states both read positive but whose insider evidence the
  engine judged too slight to call directional: one purchase, 74 days old, against 237 managers.
  Disclosed by name rather than dropped.

Each row carries the Form 4 filing date, the newest accession, the quarter the 13F snapshot is **as
of** (2026-09-30), the day it was disclosed (2026-12-04), and the managers **not yet reported** (19
across the twelve). The prose states that a 13F reports what a manager held at a quarter end, is
filed up to 45 days later, and does not disclose when during the quarter the position changed.

**`familyLean` was comparing the wrong field.** It read `state` against the families' own *lowercase*
vocabulary; a normalised family carries `POSITIVE`/`NEGATIVE`/`MIXED` there and its own word in
`descriptor`. Every normalised family fell through to `mixed`. Measured on the production board:
**`leanUp` and `leanDown` empty on all 96 rows.** The readings were *not* affected — `synthesise`,
`canonicalConsensus` and `familyAuthority` all receive raw families — so what was wrong was
`leanUp`/`leanDown`/`leanMixed`, which the `board` projection drops and `/api/consensus-board` serves
in full. Published, just not drawn. Now 83 rows carry a lean up and 70 a lean down.

### ✅ #5 — Material SEC 8-K filings · `23594496` · `/filings/material-8k`

The weakest SERP of the eight. **122 material filings** on the latest filing day, **26** in a rare
category, **543 filings from 497 companies** over seven days.

**It does not order by materiality**, because 122 of 178 filings are material and `impactOf()` scores
every one of them `high` — three separate surfaces in this codebase had already made that mistake.
The ordering is the item-code partition **imported** from `lib/impact.js`. And an exceptional row
leads with the label that put it there: `classifyItems` returns the *first* item's label, so MDIA
read "Material agreement" while promoted for a debt-trigger event — 5 of the 26.

**The event date and the filing date are separate columns, and the measurement is the page's second
sentence: only 16 of the day's 120 datable filings were filed on the day of the event.** 64 came
within three days, 36 within a week, 4 later — the longest **107 days**, a legitimate catch-up filing
reporting an August event.

**It publishes no price at all**, deliberately. "Why is my stock down" is the search behind much of
this demand and the inference is one sentence away. The page states that a disclosure and a price
move on the same day are two facts about the same day, that an 8-K often confirms a press release
from hours earlier, and where a measured reaction *does* live — split-adjusted, benchmark-relative
against the S&P 500, suppressed where `ticker_price_breaks` says the series stops describing the
same security. That is computed **per ticker**, so a market-wide page of 122 issuers would be 122
candle queries per regeneration *and* would invite the one inference the page may not make.

It also answers *which disclosure categories are represented* — counted for the filing day and the
trailing seven days, so a single busy day cannot read as a trend. Nothing in that SERP states it.

### Found on the way, and fixed

- **`/insiders/cluster-buys` shipped as an orphan.** It went into the sitemap with **nothing on the
  site linking to it**, because the room's category chips are client state and the URL never moves.
  `/insiders` now carries real anchors to both research pages, and `/scan` to the 8-K page.
- **The live Form 4 ingest never wrote the four relation flags.** `/api/refresh` parses `isOfficer`
  and uses it only to derive `title`; it was absent from the inserted row object. `is_officer`,
  `is_director`, `is_ten_pct_owner` and `is_other_relation` are **NULL on all 36,872 rows dated on or
  after 2026-10-01**. Five modules read it — `conviction.server.js` resolves a filer's role with
  `if (row.is_officer)`, and four consensus/evidence readers do `coalesce(is_officer, false)`, which
  cannot tell "the filer said no" from "nobody wrote anything". **Fixed forward.** `is_derivative` is
  *not* in that list and is not broken: the live path parses `<nonDerivativeTable>` only, so `false`
  is the right answer for every row it writes.
- **The cluster payload reported `0` for an unstatable total.** The view already refused to print it;
  `/api/insiders` served it. SelectQuote: five insiders, six filings, all six irreconcilable. Now
  null, with the published order deliberately unchanged.
- **Three over-specified assertions were red or became red on correct code.** One pinned
  `insiderClusterBuys` as the last name in an import list; one required `const rows = full;`, a line
  the projection refactor replaced — it had been failing in a file whose other hundred checks pass,
  which is how a red line stops being read; one asserted the ten-row gate that does not exist.

### Recommended follow-up, not done here

**Backfill the four relation flags on the 36,872 rows.** They are recoverable without re-fetching
anything, because `title` was derived *from* `isOfficer` in the ingest: a title that is not one of
`Director`, `10% Owner` or `Other` can only have come from the `isOfficer` branch. That is a data
migration over a live table and is the owner's call, not a side effect of a parser fix.

### Verification

| Suite | Result |
|---|---|
| `verify-insider-officer-role` | **216 / 0**, 82 mutation hooks all red |
| `verify-material-8k-page` | **76 / 0**, 45 mutation hooks all red |
| `verify-evidence-briefing` | **136 / 0**, 20 new hooks all red |
| `verify-consensus-materialization` | **108 / 0** (was 107/1 on correct code) |
| `verify-impact` | 232 / 0 |
| `verify-insider-cluster-page` | 71 / 0 |
| `verify-insider-price-sanity` | 103 / 0 |
| `verify-consensus-board` · `v1` · `payload` · `synthesis` | 169 / 116 / 74 / 37, all 0 failed |
| `verify-rooms-ssr` · `ticker-urls` · `pro-adfree` · `ad-placement` · `news-media` | 192 / 187 / 122 / 24 / 31, all 0 failed |
| `verify-ceo-cfo-live.ps1` (production) | **55 / 0** |

Pre-existing and **not** introduced by this batch: `verify-insider-integrity` 57/1 and
`verify-pipelines` 199/7 fail identically at `c2be412f`; `verify-commercial-licensing` 86/3 concerns
`api/watchlist`, untouched here.

## What remains unmeasured

- **Rankings and clicks from any of this.** The baseline ends 2026-12-01 and nothing here can be
  judged until a new export arrives. Impressions are not visitors.
- **Queries × Device**, still the one export that explains the 1,189 tablet impressions at position
  3.97 with zero clicks. No claim is made about what that traffic is.
- **AI citations.** None observed. The AI-search question set exists as a fixed yardstick; running
  it is a manual, dated exercise that has not been done.
- **AdSense revenue attributable to organic search.** Only the owner can read the authoritative
  numbers.
- **Bing.** No property exists at all, so AI Performance reporting is unavailable.

---

## Batch 3 record — discovery, and two share surfaces (2026-12-06)

### Priority 1, discovery: what was actually broken

Measured as Googlebot against production, counting `href="…"` occurrences in the **server-rendered
HTML** of ten hub pages (`/`, `/insiders`, `/scan`, `/news`, `/dividends`, `/politicians`,
`/institutions`, `/screener`, `/markets`, `/ticker/AAPL`):

| route | inbound links before | after |
|---|---|---|
| `/dividends` (4,948 words — the largest server-rendered body on the site) | **0** | sitewide |
| `/heatmap` | **0** | sitewide |
| `/fear-greed` | **0** | sitewide |
| `/filings/material-8k` | 1 (from `/scan`) | sitewide + 2 siblings |
| `/insiders/ceo-cfo-buying` | 2 | sitewide + 2 siblings |
| `/insiders/cluster-buys` | 3 (siblings only) | sitewide + 2 siblings |

**The nav was the cause, not an oversight in the pages.** `TopNav`'s `MENU_ONLY` list — Dividends,
Fear & Greed, Heatmap — renders only inside the More panel, which is behind `moreOpen` client
state, so those links exist for a reader with JavaScript and for nobody else. The footer was
already the only sitewide server-rendered link surface we have, and it carried only legal pages:
`/privacy`, `/terms`, `/disclaimer`, `/affiliates` and `/contact` each appeared once on
`/ticker/AAPL`. The legal pages were better connected than the research.

Fixed at `420a497c` with a labelled `<nav>` in the footer holding the six rooms that measured a
deficit. Rooms already in the nav are deliberately not repeated — adding one would be padding,
adding an unlinked one closes a hole. Verified in `.next/server/app/{disclaimer,privacy}.html`.

**Everything else in Priority 1 was already correct** and is recorded here so it is not re-audited:
all four routes answer 200 to a Googlebot user-agent, are `index`, are self-canonical, and appear
in `sitemap.xml` exactly once. `robots.txt` allows all four.

### Still open from the Batch 3 brief

Priorities 2–5 (competitor SERP research, AI-citation testing, Search Console / Bing measurement,
and the next three opportunities) were **not** started — two later briefs took priority. No
ranking, click or AI citation has been observed; the GSC export is still unavailable and no Bing
property exists.

### Daily insider activity and the two share cards

Not a search opportunity, so recorded only for the dataset facts it established:

- `action` is an exact proxy for the SEC code: BUY↔P, SELL↔S, everything else OTHER. It does **not**
  exclude derivatives — 1,154 BUY and 1,329 SELL rows carry `is_derivative`, because a written
  option is still coded P or S.
- The dollars the price rule refuses can exceed the dollars it publishes. 2026-12-04:
  $17,577,593 reconciled across 84 buy lines, $34,329,180 claimed by the lines that fail.
- One transaction can arrive as two filings: 82 identical
  (action, ticker, insider, date, shares, value) groups and 92 surplus lines over 30 days.
- The free end-of-day cutoff hides most of the newest filing day: 473 lines filed on 2026-12-04,
  79 ingested before that session's close.

Commits: `6f54c401`, `a57a9f05`, `ec3fbcc3`, `1db48054`, `0c2ba3fd`.

---

## Batch 4 record — the first click data, and what the results actually said (2026-12-10)

### The data this batch answers to

Search Console through **2026-12-07**: 22,376 impressions, **8 clicks**, 0.036% CTR, at least four
of the eight on the branded query "catalyst pit". ~99% of page-level impressions are ticker pages.
Five of them — CMG (1,425 impressions, position 8.75), MELI (847, 6.86), CATO (773, 5.29),
BABA (768, 7.99), BH-A (717, 2.98) — drew **4,530 impressions and zero clicks**.

Zero is the number that needed explaining. Published CTR curves put ~100 clicks on that cohort.

### What the results said, read on production the same day

| Page | Live `<title>` on 2026-12-10 |
|---|---|
| /ticker/CMG | `CHIPOTLE MEXICAN GRILL INC (CMG) · Stock Price · CatalystPit` |
| /ticker/MELI | `MERCADOLIBRE INC (MELI) · Stock Price · CatalystPit` |
| /ticker/BAC | `BANK OF AMERICA CORP /DE/ (BAC) · Stock Price · CatalystPit` |
| /ticker/QCOM | `QUALCOMM INC/DE (QCOM) · Stock Price · CatalystPit` |
| /ticker/PGR | `PROGRESSIVE CORP/OH/ (PGR) · Stock Price · CatalystPit` |

Three distinct defects, each measured rather than inferred:

1. **Every title's only promise was the price.** `tickerTitle` spends a 62-character budget left to
   right and `Stock Price` was unshifted to the front of the category list, so on any company whose
   name is long the differentiators never fit. **SERP evidence, 2026-12-10:** "CMG stock" returns
   Google's own finance panel, then Yahoo (two country variants), SEC.gov, CNN Money, TradingView,
   Robinhood, Seeking Alpha, M1, Trefis, stockanalysis.com, Morningstar, Nasdaq, Benzinga,
   Stockopedia, Saxo and Barchart — upwards of twenty results, **every one a price quote**. "MELI
   stock" is the same list plus Fidelity, Kraken, eToro and hapi.trade. A result at position 8.75
   repeating what the panel at position zero already said has no reason to be clicked.
2. **The company name was an EDGAR registrant record**, state-of-incorporation suffix included.
   Counted: **1,081 of 16,476** named securities carry a slash artifact, **5,108 of 18,153** names
   are entirely uppercase, and the contamination is worst on the largest companies — every one of
   the ten biggest by market cap. ALL CAPS is also a documented trigger for Google replacing a
   title with one of its own, which would discard whatever the title was trying to say.
3. **The snippet opened with a wrong sector.** "MERCADOLIBRE INC (MELI) on NASDAQ · Industrials."
   `sector` is SIC-derived and 7389 "Services-Business Services, NEC" is a catch-all that puts
   **MercadoLibre and Alibaba in Industrials**. 10,924 of 18,153 rows have no sector at all.

### Shipped · `a0d0d9c3`

`lib/company-name.mjs` (new) strips the EDGAR tail from every name and recases **only** the
all-uppercase population — a name carrying any lowercase letter was written to be read and is left
alone. Price becomes the **last resort** in a title rather than the opening promise, and the legal
form is dropped when that is what buys room for a category. The venue moves into the identity as
`(NASDAQ: MELI)` and the sector leaves the snippet. The dataset clause names the form: "Form 4
insider trades", "13F institutional ownership". The page heading and the JSON-LD read the same
display name, so a reader who clicks "Bank of America Corp." does not land on "BANK OF AMERICA
CORP /DE/".

Live on production, verified 2026-12-10:

| | before | after |
|---|---|---|
| CMG | `CHIPOTLE MEXICAN GRILL INC (CMG) · Stock Price` | `Chipotle Mexican Grill (CMG) · Insider Trades` |
| MELI | `MERCADOLIBRE INC (MELI) · Stock Price` | `MercadoLibre Inc. (MELI) · Insider Trades` |
| CATO | `CATO CORP (CATO) · Stock Price` | `Cato Corp. (CATO) · SEC Filings, News` |
| BABA | `Alibaba Group Holding Ltd (BABA) · Stock Price` | `Alibaba Group Holding (BABA) · Insider Trades` |
| BH.A | `Biglari Holdings Inc. (BH.A) · Stock Price` | `Biglari Holdings Inc. (BH.A) · SEC Filings` |
| BAC | `BANK OF AMERICA CORP /DE/ (BAC) · Stock Price` | `Bank of America Corp. (BAC) · Insider Trades` |

Descriptions, same check: `MercadoLibre Inc. (NASDAQ: MELI): Latest Form 4 insider trades,
congressional trades, SEC filings and market news.`

`verify-company-name` 55/0 over all 16,476 stored names with 8 mutation hooks; `verify-ticker-ssr`
179/0 (was 145/2).

### Found on the way, and fixed · `71e03c6f`

**`ticker_institutional_ownership` held ZERO rows** at 12:14 UTC, against 20,631,670 rows of
`fund_holdings` and 9,920 funds whose newest report period is 2026-09-30. Institutional ownership
is one of the five strengths this brief names, and it was absent from every ticker page and every
snippet while the data behind it was healthy.

The job monitor disagreed: `job:institutions-ownership` read status 200,
`{"tickers":13905,"ms":102402}` — the 00:30 run. The 06:30 run left **no heartbeat at all**,
because the heartbeat is written after the work and the work was killed at the route's 120-second
ceiling. The refresh `DELETE`d the whole table in one statement and `INSERT`ed in another, so a run
killed between them emptied the table and left nothing to say so.

The INSERT is now a data-modifying CTE upserting on the ticker primary key, and the outer DELETE
removes only rows that CTE did not return. A killed run changes nothing. `maxDuration` 120 → 300.
Validated with `EXPLAIN` against the live schema rather than by running it.

### ⚠️ Not yet explained, and what would explain it

**The zero is bigger than the snippet.** A better title cannot take a cohort from 0 to its expected
~100; something is also wrong with *who is seeing these results*.

| Segment | Impressions | Clicks | Avg position |
|---|---|---|---|
| Tablet | 7,500 | 0 | 3.91 |
| US | 6,875 | 7 | 19.44 |
| Everything else | ~15,500 | ~1 | better than 19.44, by arithmetic |

Two observations, neither of them a conclusion:

- **Tablet is 33% of all impressions.** Tablet is a low single-digit share of real search traffic
  in every published breakdown, so this is roughly ten times over-represented — *and* it converts
  at exactly zero from an average position of 3.91.
- **The US ranks worst and clicks best.** Position 19.44 is page two, where few clicks exist at
  all, and it still produced 7 of the 8. The better positions are elsewhere, earning ~1 click
  between them. Every SERP read for this batch returned country-localised incumbents —
  `ca.finance.yahoo.com`, `in.tradingview.com`, `ph.investing.com`, `ng.investing.com`,
  `kr.benzinga.com` — which is consistent with ranking into markets whose searchers have a local
  alternative, but does not establish it.

**The export that settles it:** Search Console → Performance → filter **Device = Tablet**, then
read the **Queries** and **Countries** tabs; and **Query × Country** for the five pages. That names
the queries and the markets. Nothing in this repository can answer it — the GSC property is
DNS-verified with no API credentials ([[catalystpit-search-console-access]]), so this is an export
only the owner can produce.

### Still open

- The research rooms remain at **0 non-branded impressions**; ticker pages already link to all of
  them in server-rendered HTML (measured on /ticker/CMG: cluster-buys 1, ceo-cfo-buying 1,
  material-8k 1, /consensus 3, /insiders 4, /screener 3, /politicians 6). Discovery is now a
  time-and-authority problem, not a linking one.
- **The insider SERP is winnable and stale.** "CMG insider trades Form 4" returns Finviz six times,
  TipRanks and Fintel — TipRanks' own page says the last CMG insider trade was 2026-05-21 and
  Finviz's newest row is 2026-02-06, while `insider_trades` carries filings dated today. A
  per-ticker insider answer aimed at that query is the single best-evidenced next opportunity.
- Priorities 3 and 4 of this brief (device/country attribution, organic engagement and
  ad-supported pageviews) need the exports above and analytics access.

### The ownership outage, closed out (2026-12-10 12:30–13:00 UTC)

| | |
|---|---|
| Table refilled | 12:30:14 UTC, **13,905 rows**, quarter 2026-09-30 |
| Job record | `{"tickers":13905,"classified":0,"ms":98627}`, status 200 at 12:31:40 |
| Sample | AAPL 6,809 filers / 80.3%, BAC 3,980 / 87.8%, NVDA 6,640 / 83.2%, MELI 1,600 / 75.1% |
| Correctly withheld | CATO — 45 filers, ownership_pct NULL, denominator refused |
| Legitimately over 100% | CMG at 104.4%, two managers reporting shared voting authority |

**The pages did not come back with the table, and that was a third defect.** Measured straight
after the refill: /ticker/AAPL, /ticker/CMG and /ticker/MELI each rendered fresh
(`x-vercel-cache: MISS`) with no institutional block and no 13F clause in the description. The
bundle each read was an `unstable_cache` entry written during the six empty hours, with hours of
its window left. No purge endpoint exists and the tag is revalidated from nowhere, so the cache key
is the only lever: `TICKER_BUNDLE_SHAPE` v5 → v6 at `6c44eb5a`.

**And the sitemap had shrunk.** It is a build-time prerender on a 24-hour revalidate, and the build
carrying the refresh fix ran ~10 minutes before the table refilled, so it baked in the reduced
list: **9,352 ticker URLs against 11,910** earlier the same day. The 2,558 missing are the symbols
qualifying through `filer_count >= 20` — a source returning zero rows. `indexableSymbols()` sees
**7,991** again and the next build regenerates the file.

⚠️ **The general shape of this, worth remembering past this incident:** a cache faithfully records
an outage and then outlives it. Fixing the source is not fixing the symptom, and on this site three
separate layers — the six-hour bundle cache, the one-hour page ISR and the twenty-four-hour sitemap
prerender — each need a reason to re-read before a reader sees the repair.

---

## Batch 5 — Soft 404: a 200 for a URL that identifies nothing (2026-12-10)

Search Console reported a **new** reason preventing indexing: **Soft 404**. No API credentials
exist for the property, so the affected-URL list could not be read; the diagnosis below is from
production measurement instead, and the owner's indexing report is still the authoritative check.

**What was ruled out first**, each measured as Googlebot:

| Candidate | Verdict |
|---|---|
| Sitemap ticker pages | All 11,917 carry content — thinnest sampled was TSLVF at 1,815 chars |
| The 20 static rooms | All carry content; thinnest is /contact at 615 |
| `/insiders?day=…&type=…` | Self-canonical to `/insiders`, identical SSR for every day — duplicates, not soft 404 |
| `/insiders/daily/<day>/<type>` | `<meta name="googlebot" content="noindex, follow">` is present and correct |
| `/u/<handle>` | `Disallow: /u/` in robots.txt |
| `/politicians/<unknown>` | Already a real 404 |

**What was left, and it is the defect.** `/ticker/<anything the probe does not know>` answered
**HTTP 200**:

| URL | Status | Body text | What was in it |
|---|---|---|---|
| `/ticker/AHT-D` | 200 | 718 chars | nav, footer, and "Find more names like AHT-D" |
| `/ticker/ACHR.W` | 200 | 720 | same |
| `/ticker/BEI.UN` | 200 | 720 | same |
| `/ticker/BIOCON` | 200 | 720 | same |

No company, no exchange, no figure, no filing — a page about nothing, served as though it existed.
That is Google's definition of a soft 404.

**They are reachable by crawling, which is what makes the set real.** **358 symbols** tagged on
news stories resolve to a `/ticker/` URL that fails the existence probe: preferred shares (AHT-D,
AHT-F), warrants (ACHR.W, BBAI.W), Canadian units (BEI.UN, AGF.B) and foreign ordinaries (BIOCON,
ALOS3). `primary_events` is deliberately **not** one of the six probed sources — a story naming a
string is not evidence we hold a page about it — which is exactly why the two sets differ.

`noindex` was never an answer to this. A crawler has to fetch the page to read the directive, and
what it fetches is a 200 asserting the URL is real.

**The fix, at `cbac8f84`.** The route already computed the answer and ignored it: `isKnownSymbol`
is documented as "true only if the server-rendered page would contain something". It now 404s.

⚠️ **The probe needed a third state before the route could 404 at all.** `isKnownSymbol` collapses
a failed read into `false`, which was right while `false` cost only a robots directive. The moment
`false` means `notFound()`, that collapse turns one database incident into a 404 on ~21,000 ticker
URLs — and Batch 4, hours earlier, was exactly such an incident. `symbolExistence()` returns
`known` / `absent` / `unresolved`, and **only a positive finding of absence 404s**.

**Measured before and after shipping:**

| Check | Result |
|---|---|
| Sitemap URLs that would now 404 | **0 of 11,917** |
| Production sample after deploy | **40/40** sitemap tickers still 200 |
| Known-thin pages kept | TSLVF, CTUY, AGRZ, BRK.B, DE, MELI, CMG all 200 |
| Absent symbols | AHT-D, BEI.UN, BIOCON, ZZZZZ all **404** |
| Dead links introduced on /news | **0 of 44** linked symbols |
| Suites | verify-soft-404 23/0 live, 5 hooks; ticker-cache 89/0, urls 187/0, ssr 180/0 |

**Still open, deliberately not shipped in this batch:**

1. `/institutions/<well-formed but unknown slug>` answers **200** with 566 chars — the same defect
   class. The route's own comment records that this was fixed once for strings failing the slug
   *shape* test, but `not-a-fund` passes the shape. A correct fix has to distinguish an unknown
   slug from a **family roll-up**, which the client renders from a different endpoint, so it needs
   its own measurement rather than a blind gate. No crawl path to arbitrary slugs was found.
2. `/insiders/daily/<market holiday>/<type>` renders "Insider Buys: 0 reported purchases" for days
   with no session (2026-07-04, 2026-11-26). Correctly `noindex` to Google, so it is a content
   question, not an indexing one.
3. **A 404 from a dynamic SSG route serves an empty body** — 77 chars, title only — while an
   unmatched route renders the full branded 404 page. Pre-existing and identical on
   `/politicians/<unknown>`; the status code is right, so this is UX, not SEO.

---

## Batch 6 — The stock-by-stock program: per-ticker insider research (2026-12-11)

The brief's priority is every eligible stock being discoverable for the research we hold about it,
and its first named intent family is insider trading. That is also what Batch 4 recorded as **"the
single best-evidenced next opportunity"**, so the two agree.

### Coverage, measured first (priority 6)

`scripts/measure-ticker-coverage.mjs`, against the live corpus. Every count is restricted to NAMED
symbols, because a page with no company name is not a research page however many rows sit behind it
— the gate `indexableSymbols()` already enforces.

| | |
|---|---|
| `security_identity` rows | 19,679 — all 19,679 carry a name |
| Symbols with a daily candle | 14,506 |
| **Eligible for indexing** (name + ≥1 of five datasets) | **11,991** |

| Dataset | Named symbols | Share |
|---|---|---|
| News / primary events | 8,091 | 41.1% |
| 13F institutional ownership (≥20 filers) | 7,850 | 39.9% |
| Insider Form 4 activity | 5,785 | 29.4% |
| …with at least one PURCHASE on record | 3,585 | 18.2% |
| Material 8-K filings | 4,866 | 24.7% |
| Congressional trades | 1,083 | 5.5% |

Research depth, over the 19,679 named symbols: **7,688 (39.1%) hold none of the five** and are
correctly absent from the sitemap; 5,463 hold one; 1,691 two; 1,237 three; 2,881 four; **719 hold
all five**.

⚠️ **Congressional coverage is the number that decides a later batch.** At 1,083 symbols — 5.5% —
a `/ticker/<sym>/congress` page is justified for a far smaller set than insiders, and most of those
symbols have a handful of disclosures the canonical page already prints in full. That is an
argument against building it by symmetry.

### Why a separate insider page is justified, and not a duplicate

**The canonical ticker page renders five insider filings.** It is a hard `limit 5` in `BUNDLE_SQL`,
plus a 180-day count window. Against the live corpus:

| Symbol | Form 4 filings | Insiders | Shown on the canonical page |
|---|---|---|---|
| CRWV | 5,038 | 14 | 5 |
| UTHR | 3,607 | 14 | 5 |
| DELL | 3,548 | 27 | 5 |
| TEAM | 3,462 | 16 | 5 |
| HSY | 1,024 | 29 | 5 |

Everything past the fifth row reached a reader only through a **client-fetched tab**
(`/api/insiders?ticker=`) that no crawler executes. The per-insider rollup — who filed, under which
role, how many purchases and sales each — exists **nowhere** on the canonical page in any form.

⚠️ **And the `TickerPage.jsx` comment describing that tab was stale.** It reads "Free tier sees the
latest 10; Pro unlocks full depth", which stopped being true when the row gate was removed; the
route's own comments record the branch becoming unreachable dead code. **Rows are ungated for a
ticker drill-down. What Pro buys is FRESHNESS.**

### What the page may publish

`eodCutoffIso('free')`, bound by the server entry point, which **takes no tier at all** — a caller
that could pass its own would cache a Pro-fresh page under a public URL. This is the rule
`insider-queries.mjs` already records for a server-rendered public page and `rooms-server.mjs`
already applies via `freeCutoff()`.

Measured at ship time: **722 rows across 191 tickers** sit past that boundary, so the gate is
holding something back rather than being decorative.

⚠️ **The cutoff is part of the cache key**, because it moves once per session. Keyed by symbol
alone, the entry written at 21:00 Tuesday serves Tuesday's boundary through Thursday — the page
silently stops showing filings that are now public and nothing looks wrong. Same lever, same
reasoning, as the `TICKER_BUNDLE_SHAPE` bump that reached the bundles written during the ownership
outage.

### The threshold

**15 Form 4 filings and 3 distinct insiders**, which qualifies **3,565 of 19,679** named symbols;
the other 16,090 never get the URL. 15 is three times what the canonical page prints, and 3 is
where a per-insider table stops being a list of one. At 25/5 the set would be 2,797.

### The safety property

| Status | Answer | Why |
|---|---|---|
| `enough` | render, index | — |
| `thin` | **308** to `/ticker/<sym>` | positive finding: the URL should not exist |
| `unresolved` | **307** to `/ticker/<sym>` | the read failed; nothing permanent may be claimed |

⚠️ A permanent redirect on an unresolved read would retire 3,565 indexed URLs because a query timed
out. That is the Batch 5 lesson applied before it could bite: on 2026-12-10
`ticker_institutional_ownership` held zero rows for six hours, and a rule reading "no rows means it
should not exist" would have converted that into a sitewide deindexing.

### One definition, three callers

`visibleRowPredicate(cutoffParam, alias)` is read by the page query, the sitemap's bulk query and
the canonical page's link gate. The failure it prevents is silent: a sitemap advertising URLs the
route redirects away, or a canonical page linking to a page that redirects back to it — a crawl
loop built on purpose. Verified on live symbols rather than assumed.

The gate is a separate, cheaper cache than the page model on purpose: 16,090 symbols do not
qualify, and routing those through the full four-part aggregate on first render purely to learn
there is no link to draw would be the expensive way to render nothing.

### What is withheld

The existing price-sanity rule, imported rather than re-implemented. **WYNN withholds 83 of its
newest 100 rows**; in every one the price and the computed value are null and the **share count
survives**, because the filing asserts it directly and it is not a product of a contradicted price.
The per-insider rollup publishes share counts only, for the same reason — summing values there
would need a second, differently-shaped version of that rule.

### Titles are derived from the counts, every time

HSY is **3 buys against 950 sells**; AAPL **0 against 85**; DE **0 against 27**. A template naming
"insider buying" would be false on all three, and false in the one line Google prints. The suite
asserts a zero-buy symbol is never titled as buying, and that no snippet carries "accumulation",
"bullish", "bearish", "pressure", "signal" or "confidence".

### Verification

| Check | Result |
|---|---|
| `verify-ticker-insiders.mjs` | **99/0 live**, 23 mutation hooks each turning exactly one assertion red |
| `verify-ticker-research` | 178/0 |
| ticker-cache / urls / ssr / soft-404 | 89/0 · 187/0 · 180/0 · 14/0 |
| Route is cacheable | `●` SSG in the build, present in `prerender-manifest.json` |
| Page weight | 3.88 kB route, 191 kB first load vs the canonical page's 301 kB |

⚠️ **Two assertions in `verify-ticker-research` pinned `TickerResearch`'s exact prop list and its
exact JSX tag**, so adding one server-resolved prop turned them red on correct code. Both now test
the property they meant to: that the component takes `ssr`, and that its props carry no handler and
no inline function. That suite had already recorded this class of mistake once, against its own
`useState` comment. **It is the fourth occurrence this session** — an absence check that reads raw
source on a codebase whose convention is to write down what was measured will find the banned token
in the explanation of why it is absent. `verify-ticker-insiders` strips comments before every such
check for that reason.

### Found and deliberately NOT changed

1. ⚠️ **The canonical ticker page applies no freshness cutoff to its five insider rows.**
   `BUNDLE_SQL`'s `insider_recent` filters amendments and supersedes, and nothing else — so for the
   191 tickers with rows ingested after the Free cutoff, an anonymous visitor's server-rendered
   page can carry a filing the Free API would withhold. It is at most five rows per page and it is
   **pre-existing**, but it is the same boundary this batch exists to honour. Fixing it means
   touching the bundle every ticker page reads and bumping `TICKER_BUNDLE_SHAPE` to v7, which is a
   change to ~12,000 pages and wants its own batch and its own before-and-after.
2. **`verify-ticker-seo-bundle` fails 2 of 130** — "AAPL institutional model is an aggregate, not
   rows" and "the view model imports exactly one module". Confirmed **pre-existing**: both fail
   identically with this batch's four modified files stashed back to HEAD. The second is another
   over-specified assertion (the module legitimately imports two).
3. **No `/ticker/<sym>/congress` or `/ticker/<sym>/institutions` page.** Congress covers 1,083
   symbols and the canonical page already prints the disclosures in full for most of them;
   institutions is an aggregate the canonical page also already renders. Neither clears the
   "materially differs" test the way the insider record does at `limit 5`.

### Next, in evidence order

1. **Measure the insider pages in the SERP** against the stale competitors Batch 4 found — TipRanks
   said CMG's last insider trade was 2026-05-21 and Finviz's newest row was 2026-02-06, while our
   newest CMG filing is 2026-12-01 and `insider_trades` carries filings dated today. That claim is
   now testable on a page built for the query.
2. **The canonical page's missing cutoff** (item 1 above), as its own batch.
3. **`/ticker/<sym>/institutions`**, but only after measuring whether the canonical page's
   institutional block already satisfies "who owns X" — 7,850 symbols carry a corroborated rollup,
   which is the second-widest dataset we have.
---

## Batch 7 — 2026-12-11 · the entitlement fix, real crawl evidence, and two false counts

Commits `a6fd226f`, `b26015c2`, `e149c510`, `bc4dd53a`. All deployed and verified on production.

### 1. The canonical ticker page was publishing filings the Free tier withholds — FIXED

`BUNDLE_SQL`'s insider block applied the amendment rule and nothing else. Every other insider
consumer gates on the Free end-of-day cutoff; the canonical page was the outlier, and Batch 6
recorded it as deliberately deferred.

Measured at the moment of the change: **790 filings across 212 tickers** sat past the Free boundary,
**494 of them inside the five rows the page prints** — NVDA, PANW, REGN, MET, CRWD, NET, RBLX, HPE,
ANET, ESTC. The leak was concentrated on the most-crawled symbols on the site, which is the shape
`catalystpit-evenly-spaced-sample-misses-megacaps` predicts.

Both halves of the block are gated, not just the list: `insider_summary` publishes `latest`, the
newest filing date we hold, which is the most direct possible statement of a withheld filing. Before
the fix, AAPL's summary said 2026-12-10 over a list topped by 2026-12-03.

The predicate is imported from `ticker-insiders.mjs` — the fifth consumer of one definition. That is
what made the canonical page and the sub-page agree: **13 of 14 measured symbols had a canonical
page naming a NEWER filing than the insider sub-page one click away.** Now 14 of 14 agree, verified
live on 6 symbols.

`TICKER_BUNDLE_SHAPE` → `v7`, and the cutoff instant is an ARGUMENT to the cached function so a new
session is a new key. Default is fail-closed: `getTickerBundle(symbol)` binds the Free cutoff;
passing `null` is the only way to read the whole table.

Five-row performance unchanged — medians over four runs, gated vs ungated: NVDA 168/177ms, HSY
197/194, AAPL 180/138, CRWV 176/173. Network noise.

### 2. ⚠️ GOOGLE IS BARELY CRAWLING THIS SITE, AND OUR OWN TOOLING HID IT

This is the finding that reframes the whole programme. Read from Vercel's CDN request log
(`scripts/measure-search-discovery.mjs`), 24 hours to 2026-12-11T16:26Z:

| Real Googlebot fetched | Count |
|---|---|
| `/robots.txt` | 22 |
| `/` | 4 |
| `/insiders` | 2 |
| `/insiders/daily/[day]/[type]` | 1 |
| `/sitemap.xml` | 1 — at 19:12 on 12-10, BEFORE the sub-pages existed |
| **`/ticker/[symbol]`** | **1** |
| **`/ticker/[symbol]/insiders`** | **0** |

Meanwhile **Mediapartners-Google**, the AdSense crawler, made **591 requests** including 26 ticker
pages. It contributes nothing to the index. Counted together the two read as healthy Google
crawling; they must be counted apart.

⚠️ **64 requests to the new sub-pages carried a Googlebot UA and were OURS.** All 64 inside one
six-minute window on one edge region, because six scripts in this repository deliberately send
`Mozilla/5.0 (compatible; Googlebot/2.1; …)`. Read naively, last night's work looked crawled 48 URLs
deep. It had not been crawled by Google at all. Those scripts now append a `CatalystPit-Verify`
token — the UA still contains `Googlebot/2.1`, so anything that sniffs it behaves identically.

**The edge region is the discriminator that worked**: real Googlebot lands on `cle1` consistently;
our requests land on `iad1`. Vercel's records carry no client IP, so reverse DNS is impossible.

**Who IS crawling the new sub-pages** in those 3.5 hours: Bingbot 80 requests / 80 URLs, GPTBot 91,
OAI-SearchBot 29, PerplexityBot 24. 127 distinct URLs reached a search-index crawler and 144 an AI
answer engine. The AI surfaces found this work the same afternoon it shipped; Google has not.

**Implication for every future SEO claim here:** crawl RATE, not page quality, is the binding
constraint on ~10 clicks. At one ticker page a day, a single pass over 11,991 indexable URLs takes
33 years. Nothing in a title fixes that.

### 3. `/sitemap-insiders.xml` — a measurement instrument, not a discovery fix

3,565 URLs, every one with a real `lastmod`, none in the future, nothing but insider sub-pages.
Listed in `robots.txt` beside the main sitemap. **Additive** — nothing removed from `/sitemap.xml`,
which still holds 15,730 URLs including these.

Its only purpose is that Search Console reports coverage PER SUBMITTED SITEMAP, so this is the only
route to "how many of the 3,565 are indexed" without API credentials. A sitemap index was the tidier
structure and was rejected: a mistake in it de-lists rather than under-reports.

⚠️ **BLOCKED ON THE OWNER: it has to be submitted in Search Console once.** A `robots.txt` line is
not a submission and does not produce the per-file report.

### 4. The 3,585 sub-pages were a star, not a network — FIXED

Measured: not one sub-page was reachable from another. Each linked to its own canonical ticker page
and the three hubs. The single parent is the page Googlebot fetches once a day.

Each page now links to up to six other companies' insider histories — same SIC classification,
nearest by log market cap, same asset type, and **every destination re-passes the 15/3 gate** so no
link can 308. Verified live: 30 distinct destinations across 9 pages, all 200.

**Honest completeness: 2,615 of 3,585 pages (73%) get at least one outbound link.** 811 have no
classification-plus-market-cap row in `screener_stocks`; 159 more have one but no qualifying sibling.
**970 pages remain orphans** — that is the next internal-link item.

### 5. ⚠️ A TRANSACTION ROW IS NOT A FILING, AND 3,565 TITLES SAID IT WAS — FIXED

Surfaced while drafting the shareable findings, which is an argument for drafting them.

| | rows | Form 4 documents | overstated |
|---|---|---|---|
| HSY | 1,024 | 178 | 5.8× |
| DELL | 3,548 | 295 | 12.0× |
| NVDA | 752 | 119 | 6.3× |
| AAPL | 120 | 50 | 2.4× |
| CMG | 35 | 33 | 1.1× |

One Form 4 reports every transaction that day. The body prose was already correct ("3,548 SEC Form 4
insider transactions on record"), so each page disagreed with its own title.

`totals.documents` is now published and every sentence names the number it means. Second fix in the
same family: "from 29 named insiders" → "reporting insiders", because 913 of HSY's 1,024 rows are a
trust. Shape → `v3`.

⚠️ **`totals.filings` KEEPS ITS NAME AND STILL HOLDS A ROW COUNT.** That is where the confusion came
from and it is now only documented, not fixed. Renaming it to `transactions` across the model, the
view and the suite is a mechanical change and a real one; it belongs in its own batch.

### Deliberately not done, with the number that decides it

1. **HSY-style filer concentration is not surfaced in the title or snippet.** 424 of 3,585 pages
   (11.8%) have one filer at ≥50% of their history, 115 at ≥75%, and 151 where a 10% holder is the
   majority. 12% is a case to handle, not a reason to restructure every title. The per-insider
   rollup already separates them and already carries `isOfficer` / `isDirector` / `isTenPctOwner`.
2. **No `opengraph-image` for `/ticker/<sym>/insiders`.** The only insider-specific share card is
   the per-day report's. So a post linking a ticker sub-page cards the generic wordmark — recorded
   in `docs/insider-research-posts-2026-12-11.md`, which is why only one of the three drafts cards
   properly.
3. **`verify-ticker-seo-bundle` fails 2 of 154**, both the over-specified-assertion pattern on
   `ticker-seo-view.mjs` (a pinned key list, a pinned import list). Proved pre-existing by stashing.
   Two more of the same kind were fixed in `verify-ticker-cache` this batch because the change
   touched their lines — one had been green for weeks while the function it named was gone.
4. **`/ticker/<sym>/institutions` and `/congress`** — unchanged from Batch 6's reasoning.

### Next, in evidence order

1. **Submit `/sitemap-insiders.xml` in Search Console** (owner only), then read the per-file
   coverage. That is the first real indexing number this programme will have.
2. **Raise Googlebot's crawl rate**, which is now the measured bottleneck — and understand that
   internal links and `lastmod` only help it PRIORITISE within a budget this small. The honest
   levers are external demand and authority, not markup.
3. **The 970 orphan sub-pages** (item 4 above): the 811 without a classification need a different
   basis than industry — most-active-insider overlap, or the daily report they appear in.
4. **Rename `totals.filings`** to say what it counts.
5. **The 10b5-1 share.** Across HSY's 913 trust rows every one is plan-marked; across the market
   the field is populated well enough to state. A page that separates discretionary from planned
   selling answers a question none of the competing results answered in the Batch 7 SERP check.

---

## Batch 8 — 2026-12-11 (evening) · what the sitemap submission revealed, and two real defects

Commits `3eb69a84`, `f7ac1639`. Both deployed and verified on production.

**Context:** the owner submitted `/sitemap.xml` and `/sitemap-insiders.xml` in Search Console.
Google processed the insider file and discovered all 3,565 URLs. This batch is what that unblocked
and what it did not.

### 1. ⚠️ THE SUBMISSION WORKED, AND IT CHANGED THE DIAGNOSIS

Real Googlebot (`cle1`) fetched `/sitemap-insiders.xml` at **2026-12-11T18:37:52Z**. So:

**Discovery is no longer the constraint. The crawl BUDGET is.** Google now holds all 3,565 URLs
and still fetched **zero** of them, and **one** canonical ticker page, in the 24 hours to 18:40Z.

That distinction decides what is worth building. Internal links, `lastmod` and a second sitemap
help Google *prioritise within* a budget; they do not enlarge it. Any future claim that an on-page
change will move clicks has to survive that.

### 2. Four causes of a low crawl rate, RULED OUT by measurement

Worth recording because each is the usual suspect and each is innocent here:

| Suspected cause | Measured | Verdict |
|---|---|---|
| Slow origin (Google throttles on host latency) | 155–456 ms, `x-vercel-cache: HIT` on repeat, on `/`, `/insiders`, `/ticker/AAPL`, two insider sub-pages | NOT the cause |
| Pages not indexable | `index, follow`, self-canonical, `Dataset` JSON-LD, 6 ld+json blocks on `/ticker/HSY/insiders` | NOT the cause |
| Pages not indexed at all | an independent web index returns our ticker pages **with body content** — WBD "85 Form 4 transactions over the last 180 days", CX, CHGG, V | ticker pages ARE indexed |
| Insider sub-pages blocked | no `/ticker/*/insiders` URL appears in any index yet; they are one day old and Google has crawled none | too new, not blocked |

⚠️ `/ticker/[symbol]/insiders` served **22 of 207** crawler requests as `308` — all either lowercase
spellings or genuinely below-threshold symbols that crawlers guessed by appending `/insiders` to a
ticker URL. `/ticker/BRK.B/insiders` 308s correctly: BRK.B does not clear the 15/3 gate.

### 3. ⚠️ apex → www IS A 307, AND IT IS NOT OURS TO FIX IN CODE

Measured: `https://catalystpit.com/`, `/robots.txt` and `/ticker/AAPL` all answer **307 Temporary
Redirect** to the `www` host. Real Googlebot took that 307 on `/robots.txt` six times in 24 hours.

`vercel domains inspect catalystpit.com` shows the cause: a **project-level domain redirect**,
`catalystpit.com -> www.catalystpit.com`. It is served at the edge before the app runs, so a
`next.config.js` redirect cannot override it, and the CLI exposes no flag for the status code. The
dashboard's "Redirect Status Code" selector is the only lever.

**Honest magnitude: small.** A 307 does not consolidate signals as cleanly as a 308/301, but `www`
is plainly the host Google indexed — 607 ticker URLs drew impressions in the first export, all on
`www`. No apex *page* fetch appears in 24 hours of log, only robots.txt. This is a correctness nit
with a one-click fix, not the 10-click problem. **Do not oversell it.**

### 4. ⚠️ 4,665 TICKER TITLES NAMED NOTHING THE PAGE HELD — FIXED (`3eb69a84`)

Measured by running the real `tickerTitleMeta` over the whole indexable corpus with real coverage
counts: **4,665 of 11,997 (38.9%)** published the company name and nothing else. Cognizant
Technology Solutions (five datasets), Marsh & McLennan, Reinsurance Group of America, Kratos
Defense — all bare, on the one line Google prints.

Not a bug: a budget. `TITLE_BUDGET` is 62, `" · CatalystPit"` takes 14, so name + clause had 48.
"Reinsurance Group of America Inc. (RGA)" is 39 and the shortest clause we publish is 14 more.

The old rule — keep the name, drop the list — was right that a truncated fragment is worse than
none, and wrong that those were the only two options. **The brand suffix is not load-bearing: the
first Search Console export contains ZERO branded queries.** It is now what gets dropped.

```
7,332  unchanged — fit with the brand already
2,176  gained a category clause, brand dropped to pay for it
1,142  still bare — name alone leaves no room for a whole clause
  308  still over budget, every one a registered name longer than 62 on its own
```

A second defect fell out of the same measurement: **1,347 pages published a title that was BOTH
over budget AND named nothing**, the brand pushing the company name itself into truncation.
Dropping it there buys no clause but lets the name survive whole — 1,347 → **308**.

Verified live: `Cognizant Technology Solutions Corp. (CTSH) · Insider Trades` (60),
`Marsh & Mclennan Companies, Inc. (MMC) · Insider Trades` (55),
`Carlyle AlpInvest Private Markets Secondaries Fund (XASIX)` (58, was 72 with the brand),
and AAPL/CMG/HSY unchanged with their brand intact.

⚠️ `absolute` is load-bearing. Without it the root layout's `%s · CatalystPit` template re-appends
the 14 characters the title just spent. Asserted against comment-stripped route source.
verify-ticker-ssr 180 → **195, 0 failed**; six mutations, all biting.

⚠️ **XLE IS STILL BARE AND THAT IS CORRECT.** Its name is 48 characters, so a clause needs 63+
either way. XLE is the page with the best-evidenced demand in the baseline (60 impressions,
position 10.30). Shortening a fund's registered name was rejected for the reason share-class
labelling was: "State Street Energy Select Sector SPDR ETF" cannot be abbreviated by us without
asserting a name the fund does not use.

### 5. ⚠️ THE 3,565 INSIDER PAGES HAD NO PARENT GOOGLE CRAWLS — FIXED (`f7ac1639`)

| Real Googlebot, 24h to 18:40Z | Count |
|---|---|
| `/insiders` | **2** |
| `/ticker/[symbol]` (all 11,991) | **1** |
| `/ticker/[symbol]/insiders` | **0** |

`/insiders` is the research surface Google fetches most often — and it carried **zero** links to
any per-company insider page. Their only parent was their own canonical ticker page, one of 11,991
sharing that one-a-day budget.

The hub now links to the pages it is the hub for: **60 by newest Form 4 + 60 by most distinct Form
4 documents, disjoint, 120 different companies**. The `recent` list ROTATES as filings arrive, so
the set walks the corpus instead of pinning the same 60 URLs forever.

Verified live: 120 links, 120 distinct, **14 of 14 sampled destinations answered 200**, prose reads
"3,565 companies have enough of a record to justify one — at least 15 reported transactions from 3
or more reporting insiders", rows read "164 filings · 2026-12-10" (documents, the right unit).
`verify-rooms-ssr` 192/0 against production.

⚠️ **A shortlist ON PURPOSE, and the reasoning matters more than the number.** Linking all 3,565
would spread crawl priority evenly and read as a dump. At roughly one ticker page a day,
concentrating it on the deepest records *is* the lever.

### 6. The competitive position, from real SERPs rather than assertion

Checked three high-intent queries. The pattern is consistent and it is the strategy:

- **"Hershey HSY insider trading history Form 4 filings"** — every result a raw `sec.gov` XML
  document. No Finviz, no Fintel, no TipRanks, no us.
- **"Carvana CVNA insider trading history all Form 4 transactions by executive"** — nine raw
  `sec.gov` XML files and one StockTitan single-filing page. The engine's own summary concludes:
  *"For a full record, the SEC EDGAR filing index for CIK 0001690820 or a commercial
  insider-tracking database would be needed."* That sentence is the product gap.
- **"best site to track SEC Form 4 insider trading filings by company free"** — Tracefour,
  polytick, quantellect, stockinsider, insiderflow, trabud, pineify. A crowd of thin new vendor
  sites. **Finviz, Fintel and TipRanks did not appear.**

⚠️ **So the head term is a brawl and the long tail is empty.** "insider trading tracker" is
contested by a dozen low-quality sites and the incumbents; **"[company] insider trading history"
has no good incumbent at all** — the best available answer today is unreadable XML. That is the
query class our 3,565 pages answer, and the only one worth competing for first.

What we hold that the thin trackers and the raw filings do not, all already built:
1. Every transaction **typed** — 49.7% of Form 4 rows are grants, exercises, gifts and tax
   withholding, not trades.
2. **Filer concentration** — HSY is 89% one trust. 424 of 3,585 pages have one filer at ≥50%.
3. Price-sanity withholding where a Form 4's stated price is contradicted.

### Deliberately not done, with the reason

1. **No change to the 307.** Not reachable from code; dashboard-only; measured magnitude small.
2. **No Bing Webmaster Tools property** — owner action. Worth noting that Bingbot made **1,322**
   ticker and **143** insider-page requests in 24h against Google's 1 and 0, and Bing feeds
   ChatGPT search, Copilot and DuckDuckGo. It is the largest unmeasured channel we have.
3. **No shortening of long fund names** to win a title clause — see XLE above.
4. **970 insider pages remain orphans** from the peer network (Batch 7 item 4). The 120-link hub
   does not address them; it was not meant to.
5. **`verify-ticker-seo-bundle` still 152/2**, both the over-specified-assertion pattern. Unchanged
   by this batch and re-confirmed at 152/2 after it.

### Next, in evidence order

1. **Read the per-sitemap coverage report in Search Console** now that both files are submitted.
   That is the first real indexed-vs-discovered number this programme will have, and nothing in
   this repository can substitute for it.
2. **Re-run `scripts/measure-search-discovery.mjs` in a week** and compare Googlebot's
   `/ticker/[symbol]/insiders` count against today's **0** and `/ticker/[symbol]` against **1**.
   That is the only way to tell whether the hub links moved crawl priority.
3. **A Bing Webmaster Tools property** — the channel already crawling us hardest.
4. Raise crawl demand, which is authority and external references, not markup.

---

## Batch of 2026-12-18 — the visibility-engine brief, audited rather than implemented

A full programmatic-SEO/GEO brief was reviewed against the codebase. Most of it was already
built; one item was genuinely absent and shipped. Recorded here because the *declines* carry
more information than the build, and each has a measurement behind it.

### Shipped

**`/llms.txt` and `/llms-full.txt`** — `227485b`, live and verified on production (86/86
assertions, all four worked examples resolving). See `lib/llms-directory.mjs`. The live counts
at launch: 12,052 ticker pages, 3,703 insider sub-pages, 156 member profiles, 51 managers.

⚠️ **It is a convention, not a standard, and it is not a ranking claim.** No crawler is known to
require an llms.txt and none of the named AI crawlers documents reading one. The honest case is
that it costs one static response and states our data's limits where an agent will look for
them. Nothing in this repository should claim more than that.

### ⚠️ Declined, and why — four of these would have broken something

1. **Naming AI crawlers in robots.txt.** A named `User-agent` group REPLACES the `*` group for
   that crawler rather than adding to it, so `User-agent: GPTBot` + `Allow: /` with no Disallow
   lines would have handed GPTBot, PerplexityBot and ClaudeBot all ten directives currently
   protecting `/api/`, `/account`, `/portfolio`, `/admin`, `/u/` and `/sign-in`. They are
   ALREADY allowed by `User-agent: *` + `Allow: /`. **Do not revisit this.**
2. **"Zero data behind paywalls."** Contradicts a live Pro tier and the Free end-of-day cutoff
   (473 lines filed, 79 visible). Entitlement untouched; the boundary is now STATED in llms.txt
   so an agent cannot claim we publish everything.
3. **Ad-slot `min-height` to reach CLS 0.00.** The AdSense slot ids are unset in Vercel, so
   every ad on production is an Auto ad injected outside React. A wrapper that places no ad
   cannot reserve space for one. See `catalystpit-no-code-placed-ads-live`.
4. **The `| CatalystPit` title suffix and a `(Month Year)` clause.** The suffix was measured and
   removed — 38.9% of titles named nothing the page held, against zero branded queries. The date
   clause would be a freshness claim the data does not make.
5. **`FAQPage` JSON-LD.** Google restricted FAQ rich results to government and health sites in
   2023, and the content would restate `researchSummary` — the per-page boilerplate
   `relatedResearch` exists to avoid.
6. **`Dataset` / `WebPage` JSON-LD.** No eligible rich result follows from either.
7. **Bidirectional "link equity" cross-linking.** Links created only to move rankings. The
   existing `relatedResearch` links only where this ticker's own data justifies one.

### Queued by the owner, in this order, AFTER the Form 4 parser correction

1. **`BreadcrumbList` JSON-LD** on `/ticker/[symbol]`, `/ticker/[symbol]/insiders` and
   `/politicians/[bioguideId]`. The one structured-data type from the brief that yields an
   eligible result. The insider sub-page is the interesting one: its parent is the ticker page,
   so the trail states a hierarchy that already exists in the URL.
2. **Scope only — does the Form 4 parser already capture `rptOwnerCik`?** If it does,
   `/insider/[cik]-[slug]` can be built on the SEC's own identifier with NO fuzzy name matching,
   which is the one thing that made `/insider/[slug]` indefensible. Decide after scoping; do not
   build. Note that reporting-owner name spellings vary by filing agent — the same habit that
   caused `catalystpit-form4-ticker-rejection` — so the CIK is the whole question.

⚠️ **`/politicians/<SLUG>` IS A BIOGUIDE ID, NOT A NAME SLUG.** `/politicians/nancy-pelosi`
404s; `/politicians/L000571` is Senator Cynthia M Lummis. This cost a dead worked example in a
file written for AI agents, and every offline check passed on it — well-formed, absolute,
canonical host, not disallowed. Only a request could tell. `verify-llms-txt.mjs` now fetches
every example path for exactly this reason.
