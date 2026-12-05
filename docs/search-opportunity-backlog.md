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
| 2 | **Insider cluster buys** (3+ insiders, one issuer, 30 days) | `insiderscreener.com/en/screener/cluster_buys` ranks and is **paywalled above Plus**; `gurufocus.com/insider/ceo` is **premium**; `hedgefollow.com/insider-cluster-buys.php`; plus four Apify scrapers built for it. Dedicated URLs = real demand; paywalls = a reachable gap | We already compute it. 50 issuers at ≥3 distinct insiders in 30d; `cluster_insiders_10d` precomputed on every row. The view is **explicitly public** (not auth-gated, unlike row views) | ⏳ **NEXT** — exists as client state at `/insiders` with no URL, no HTML, no title |
| 3 | **CEO and CFO purchases** | `hedgefollow.com/ceo-cfo-insider-buys.php` and `benzinga.com/sec/insider-trades/search/ceo_cfo_purchases_above_25k` both hold dedicated URLs | `/insiders` has a `ceo` view with a CEO/CFO title predicate. 465 "Chief Executive Officer" + 161 "CEO" + 132 "Chief Financial Officer" open-market buys in 90d | Not started. ⚠️ This is a **row view, so auth-gated** — a crawler sees 10 rows. Needs a public-aggregate shape first |
| 4 | **Cross-evidence agreement — insider *and* institutional accumulation** | **The strongest gap found.** No data page ranks; only Insider Monkey / Yahoo / MarketBeat prose. Insider Monkey's own piece says the signal "gets stronger when institutional buying lines up" — the exact thing `/consensus` computes | `/consensus` exists, is server-rendered and cached, and publishes agreement *and* conflict | Not started. Page exists but its title ("Pit Consensus · Evidence Alignment and Conflict") names our product, not the search |
| 5 | **Material SEC filings today / why a stock moved** | Weakest SERP of the eight: SEC.gov definitions, Wikipedia, and one scanner on a `duckdns.org` host | `eightk_filings`, `primary_events`, `/scan`, `/markets`. Item-level 8-K data | Not started |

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
