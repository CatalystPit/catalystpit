# Catalyst Pit — 14-day distribution and search-visibility execution plan

Opened 2026-12-16. Builds on `docs/search-opportunity-backlog.md` (Batches 1–4, 2026-12-04 → 12-10)
and `docs/search-console-owner-checklist.md`. **Nothing in those is restarted.** This plan adds the
distribution operation that the backlog's shipped pages have never had, and it is organised around
one measurement that changes the priority order.

---

## The finding that reorganises the plan

Measured from the Vercel CDN request log, last 168 hours, distinct URLs — not requests, not
impressions, not estimates:

| who fetched `/ticker/[symbol]` | distinct URLs |
|---|---:|
| **AI answer engines** (OAI-SearchBot, PerplexityBot, ClaudeBot, ChatGPT-User) | **5,101** |
| Bingbot | 2,157 |
| **Googlebot** (smartphone + desktop) | **237** |

And the same for the deep insider pages: AI engines **3,577** distinct URLs, Googlebot **146**.

Against that, confirmed human referrals over the same 7 days:

| source | visitors |
|---|---:|
| Facebook | 155 |
| Google | 51 |
| X | 3 |
| Bing | 1 |
| **ChatGPT / Perplexity / Claude** | **0** |

**So: the machines that read this site most are the ones sending it the fewest people, and Google —
the channel all the prior SEO work was aimed at — crawls 237 ticker pages a week out of ~19,800.**
Facebook, which no SEO work touched, delivers 74% of all referred visitors.

Two things follow, and they set the plan:

1. **Short-run visitors will come from distribution, not from search.** 210 referred visitors a
   week cannot reach 500 through a crawl budget of 237 pages. It can through the one channel that
   demonstrably converts.
2. **The AI surface is already won on crawl and lost on citation.** 8,065 OAI-SearchBot hits and 637
   `ChatGPT-User` fetches (a real person asked, and ChatGPT went and read our page) produced zero
   referral sessions. That is not an access problem — every one of those fetches got a 200.

### ⚠️ What is unavailable, and stays labelled unavailable

| | status |
|---|---|
| Google impressions, clicks, CTR, position, per-query | **Owner CSV export only.** The property is DNS-verified with no API credentials. Latest export: through 2026-12-07 — 22,376 impressions, 8 clicks, 0.036% CTR. |
| Google AI Overviews / AI Mode impressions and clicks | **Unavailable.** Not broken out in the export we have. |
| Bing organic clicks and AI Performance citations | **Unavailable — the property does not exist.** 10 minutes of owner time to create. Bingbot crawls 9× more ticker pages than Googlebot and we can see none of the outcome. |
| Whether ChatGPT / Gemini / Claude / Grok actually cite us | **Unobserved.** `citationsObserved` stays empty until one is seen. The crawl is evidence of reading, not of citation. |
| Whether a crawled page was indexed | Search Console Page Indexing only. |

No ranking, impression or citation figure in this plan is estimated. Where a number is absent, the
row says so.

---

## Days 1–3 · Ship the one story that is ready, and make a click countable

**The first research story is finished and verified** (`docs/insider-research-posts-2026-12-16.md`):
the Milton Hershey School Trust sold Hershey stock on **189 reported sale dates — every scheduled
NYSE session from 16 March to 11 December — exactly 10,000 shares each time; 1,890,000 shares across
78 Form 4s, every row carrying the Rule 10b5-1 checkbox.** Headline, methodology, source citations,
destination (`/ticker/HSY/insiders`), Facebook and X captions and the evidence-derived graphic are
all drafted. It is **awaiting approval and nothing has been published or sent.**

⚠️ **The figures moved twice in four days** — 185 → 187 when we repaired our own missing filing day,
then 187 → 189 when the trust filed again on 14 December. The verifier's window now resolves to the
latest reported sale date at run time rather than a hardcoded one, and the rule for this story is:
**re-run it on the morning of posting and use what it prints.** A reporter who checks EDGAR and
finds a bigger number than the post claims will discount everything else in it.

| # | action | metric it moves | blocker |
|---|---|---|---|
| 1 | Publish the Hershey story to Facebook, then X 24h later | referred visitors from facebook / x | **owner approval** |
| 2 | Send the corrected reporter email (`docs/hershey-outreach-pitch-2026-12-15.md`) to one outlet, one send, no follow-up | earned editorial references | **owner approval** |
| 3 | Add an **AI-referral row to the weekly audience report** that is broken out per engine instead of lumped, and record it in `docs/audience-history.jsonl` | AI-driven referral sessions | none — I can do this |
| 4 | Create the Bing Webmaster Tools property and submit both sitemaps | Bing organic clicks, AI Performance citations | **owner, 10 minutes** |

Action 3 matters more than it looks. Today a chatgpt.com referral would land in a combined
`AI chatgpt/perplexity` bucket. If the first one ever arrives we need to know *which* engine sent
it, because that tells us which one cites and therefore which one to write for.

## Days 4–7 · Make the pages AI engines read worth citing

The engines read 5,101 ticker pages a week. They cite none. The testable hypothesis is **not** that
they can't reach us — it's that a page of rows answers no question in a form a model will quote. The
backlog's Batch 4 found the same thing for Google: a page whose only promise was the price got 4,530
impressions and zero clicks.

| # | action | why this and not something else |
|---|---|---|
| 5 | On `/ticker/[symbol]/insiders`, lead with one **sentence of settled fact** above the table — "X reported N insider transactions across M Form 4 filings from K insiders; the most recent was …". | A quotable sentence with named units is what a citation is made of. The data is already on the page; only its form is missing. This is the page AI engines fetch 3,577 distinct copies of per week. |
| 6 | Publish the **methodology and sourcing statement** as its own indexable page, linked from every research page: where the data comes from, the `2025-03-03` coverage boundary, the open-market-only region, the dissemination-time rule. | Priority 4 asks for editorial transparency. We now have something unusually credible to be transparent *about* — including a repair we found and fixed ourselves. Competitors with four irreconcilable holder counts cannot write this page. |
| 7 | Fix the crawl waste the log shows: 33 Ahrefs 404s and 13 crawler-served 404s on `/ticker/[symbol]`, and the dotted-class 308 chain | 41.9% of Googlebot's crawl on this site went to static assets and 12.7% to `robots.txt`; only 45.2% reached an HTML page. With 237 pages of budget, waste is expensive. |

## Days 8–11 · Two more stories, from the datasets the backlog says are unexploited

Two original research stories a week, source-verified, is the standing commitment. The candidates are
**not** invented — they are the Tier 2 backlog items where we hold data and the SERP was observed to
be weak, now re-ranked by what a *story* can carry rather than what a page can rank for:

| story | the dataset | the evidence that it is a gap |
|---|---|---|
| **The issuers whose insider filings nobody has ever published** | the 18 operating companies whose Form 4s were discarded for an unreadable symbol and have just been recovered | observed: `/ticker/MOG.A/insiders`, `HEI`, `BF.A`, `CALX`, `KRC`, `BIO`, `TRN` and 11 more all returned **308 — no insider page at all** on 2026-12-16. We are about to be the only site with this |
| **Cluster buys: 3+ insiders, one issuer, 30 days** | already live at `/insiders/cluster-buys` | `insiderscreener.com` ranks for it and is **paywalled**; `gurufocus.com/insider/ceo` is **premium**. A free, verifiable version is a reachable gap |
| **Congress trades filed late** | computed in the `/politicians` panels | `campaignlegal.org` and `notus.org` cover STOCK Act violations editorially — i.e. journalists already want this and have no data source |

Day 8 picks one, writes it to the same standard as Hershey (headline, citations, methodology,
destination, captions, evidence-derived graphic, outreach targets) and holds it for approval.

## Days 12–14 · Measure, and decide on evidence

| # | action |
|---|---|
| 8 | Run `measure-audience.mjs 7 --record` and `measure-search-discovery.mjs 168`, and answer the weekly question in one table |
| 9 | Re-observe the 10 backlog queries on Google and Bing and record *who ranks*, not estimated volume |
| 10 | If published stories moved referred visitors, schedule two more. **If they did not, change the channel — do not write more pages.** |

---

## The 10 research questions this is measured against

From the backlog's live SERP observations (2026-12-04), kept because each was observed, not guessed.
Competitor set: Finviz, Fintel, TipRanks, InsiderScreener, HedgeFollow, MarketBeat.

1. stocks with insider **and** institutional buying — *no data page ranks at all; listicles only*
2. insider cluster buys — *incumbent paywalled*
3. CEO / CFO insider purchases — *dedicated competitor URLs exist*
4. insider buying today (Form 4) — *SERP said "the most recent results are from late October"*
5. material SEC 8-K filings today / why a stock moved — *SEC.gov definitions and a `duckdns.org` host*
6. congress stock trades, by member — *six weak incumbents, no fortress*
7. late / STOCK Act violation filings — *covered editorially, no data source*
8. ex-dividend dates this week — *a ranking page still shows the literal `{{weekStart}}`*
9. 13F quarter-over-quarter position changes — *newest competitor coverage observed was 03/31/2026*
10. institutional ownership of a ticker — *four competitors, four irreconcilable holder counts*

Our appearance against these is **currently unmeasured on Bing** (no property) and **measurable on
Google only through an owner export**. Days 12–14 re-observe them manually, which is the one method
available that invents nothing.

---

## Genuine blockers, stated once

1. **Search Console API credentials** — a Google Cloud service account with the Search Console API
   enabled, added as a full user. Without it, every impression, CTR, position and query figure needs
   a manual CSV export. *Alternative that needs no credentials: commit the CSV exports.*
2. **Bing Webmaster Tools property does not exist.** Bingbot crawls 2,157 distinct ticker pages a
   week and we can see nothing of the result. 10 minutes.
3. **Approval to publish the Hershey story and send one reporter email.** Both finished, both held.
4. **No keyword tool**, and none is being bought without approval. Volumes stay absent rather than
   estimated.

Items 1, 2 and 4 do not block days 1–14: everything above is either measurable from the CDN log and
Web Analytics, or is content work. Only item 3 blocks an actual publication.

---

## The weekly answer, this week

> **HOW MANY REAL PEOPLE DID CATALYST PIT ATTRACT, WHERE DID THEY COME FROM, HOW MANY RETURNED, AND
> HOW MUCH ADVERTISING REVENUE DID THEY GENERATE?**

| | 7 days to 2026-12-16 | source |
|---|---|---|
| Unique visitors | **338** | Vercel Web Analytics |
| Page views | 611 | Vercel Web Analytics |
| Pages per visitor | 1.81 | *below the ~2.0 that would mean people read a second page* |
| **Confirmed referral visitors** | **210** | Facebook 155 · Google 51 · X 3 · Bing 1 |
| AI-driven referral sessions | **0** | no chatgpt / perplexity / claude referrer in 7 days |
| Returning visitors | **unavailable** | Web Analytics does not break out return visits here |
| Nonbranded organic clicks | **unavailable** | Search Console export only; last export showed 8 clicks total, ≥4 branded |
| Ad-supported pageviews | 654 HTML page requests | CDN log |
| **AdSense page RPM and revenue** | **unavailable** | AdSense dashboard, owner access only. No code-placed ad units are live — every ad on production is an Auto ad |
| Earned editorial references | **0** | no outreach has been sent |

Against the first milestone of **500 qualified weekly visitors**: 210 confirmed referred, 338 total.
The gap is ~160–290 visitors a week, and on this evidence the only channel that has ever closed a gap
like it on this site is Facebook.
