# Publish-ready research posts — verified 2026-12-12. NOT PUBLISHED.

**Nothing here has been posted.** No social publisher was called, no scheduler touched.
These supersede `docs/insider-research-posts-2026-12-11.md`, which must not be published:
every one of its three findings had drifted, and one of its figures could not be
reproduced at all. The corrections are listed at the bottom.

Every number was re-read on 2026-12-12 at the live Free end-of-day cutoff
**`2026-12-11T21:00:00.000Z`** through the same `visibleRowPredicate` the public pages
use, so each figure matches what an anonymous reader sees on the page it links to.

**Reproduce before posting — numbers move daily:**

```
node --env-file=.env.local scripts/tmp/final-numbers.mjs      # every figure below
node --env-file=.env.local scripts/make-research-cards.mjs    # the graphics
```

## Coverage, stated in the unit that actually bounds it

| | |
|---|---|
| Form 4 documents held | 151,031 |
| Transaction rows | 310,266 |
| Companies | 5,768 |
| **Filed** | **2025-03-03 → 2026-12-11** |

⚠️ **Say "filed", not "the record runs".** `filing_date` is bounded 2025-03-03 → 2026-12-11.
`transaction_date` is **not**: it runs 2002-02-26 → 2028-03-19, because a Form 4 can report
an old transaction late, and three rows carry impossible future dates (PRCH 2028-03-19,
GIC 2027-09-03, BGDE 2026-12-24). 876 rows predate 2025. Naming the wrong date unit is the
same error class as reading a 13F reporting date as a transaction date.

## Graphics

Rendered by `scripts/make-research-cards.mjs`, which **queries its own numbers at render
time** — a card cannot disagree with the page it links to. 1200×630, site palette.

| Post | Graphic |
|---|---|
| 1 — Hershey concentration | `scripts/tmp/cards/finding-1-hershey.png` |
| 2 — buying is rare | `scripts/tmp/cards/finding-2-scarcity.png` |
| 3 — half is not trading | `scripts/tmp/cards/finding-3-not-trading.png` |
| 4 — the daily program | `scripts/tmp/cards/finding-4-daily-program.png` |

Attach the PNG manually. Only `/insiders/daily/<day>/<type>` has its own `opengraph-image`;
the other destinations fall back to the generic site card, so the PNG is what gives the post
a picture worth stopping for.

⚠️ **On X, never write a bare domain in the post.** X cards the FIRST link it finds and bare
domains autolink, so a sentence naming CatalystPit.com beats the research URL to the card.
Every draft below puts the URL last and names no other domain.

---

## POST 4 (lead with this one) — a sale that is not a sale

**The facts.** The Milton Hershey School Trust, a 10% holder of Hershey (HSY), has sold
**exactly 10,000 shares on every single trading day for 185 trading days**, from
2026-03-16 to 2026-12-09. **1,850,000 shares.** Every row is marked as made under a Rule
10b5-1 plan. The distribution of daily sale sizes has exactly one bucket — there is not a
single exception in 185 days.

**Why this is worth posting, and it is the strongest thing we hold.** Trade coverage in
2026 reported these as discrete events — "the trust sold 30,000 shares" — and outlets
disagreed on the dates and amounts. They are not events. They are three days of a
mechanical daily program that has not varied once. A reader who sees one Form 4 in
isolation cannot tell those apart; the full filing history is the only thing that can,
and that is exactly the gap this page fills.

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

### Facebook

> The Milton Hershey School Trust has sold Hershey stock on 185 consecutive trading days.
>
> Not 185 decisions. The same 10,000 shares, every single trading day, from 16 March to
> 9 December 2026 — 1,850,000 shares in total, without one exception. Every row is marked
> as executed under a pre-arranged Rule 10b5-1 plan.
>
> This matters because the sales have been written up as discrete events: "the trust sold
> 30,000 shares." Three days of an unvarying program is a different fact from a decision to
> sell, and you cannot tell which you are looking at from a single filing.
>
> The whole record is on one page, every row linked to the original filing on sec.gov.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — 251 characters as X counts a URL (23)

> The Milton Hershey School Trust has sold Hershey stock on 185 straight trading days.
>
> Exactly 10,000 shares. Every day. No exceptions. 1,850,000 total, all under a 10b5-1 plan.
>
> Reported as "a 30,000 share sale." It's three days of a program.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

## POST 1 — who is actually filing

**The facts.** Hershey (HSY) has **1,024 Form 4 transactions across 178 documents from 29
reporting insiders**, filed 2025-05-05 → 2026-12-09.

**913 of the 1,024 — 89% — are one filer**: Hershey Trust Company as trustee for the
Milton Hershey School, a 10% holder. All sales, all under a 10b5-1 plan.

**The whole record contains exactly three open-market purchases:**

| Transaction | Insider | Role | Shares | Price |
|---|---|---|---|---|
| 2025-11-21 | Kirk Tanner | President and CEO | 2,000 | $185.4573 |
| 2025-11-21 | Stacy Taffet | Chief Growth Officer | 200 | $186.19 |
| 2025-11-24 | Natalie Schechtman | SVP and CHRO | 200 | $186.29 |

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

### Facebook

> Hershey's insider record looks alarming until you ask who is filing.
>
> 1,024 Form 4 transactions across 178 filings from 29 reporting insiders. 913 of them —
> 89% — come from a single filer: Hershey Trust Company, trustee for the Milton Hershey
> School, a 10% holder. All sales, all under a pre-arranged Rule 10b5-1 plan. That is an
> endowment diversifying on a schedule, not executives heading for the door.
>
> Open-market purchases in the entire record: three. CEO Kirk Tanner bought 2,000 shares at
> $185.46 in November 2025; two other officers bought 200 each.
>
> A filer count hides that. A per-insider table does not.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — 242 characters

> Hershey's insider record: 1,024 Form 4 transactions.
>
> 913 of them are one filer — the Milton Hershey School trust, a 10% holder, selling under
> a 10b5-1 plan.
>
> Open-market buys in the entire record: 3.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

## POST 2 — an insider purchase is rarer than the coverage implies

**The facts.** In the last 365 days, **5,310** US-listed companies had an insider Form 4
transaction. Only **2,575 of them — 48.5% — had a single open-market purchase.** At the
other **2,735**, insiders filed grants, exercises and sales, and nobody bought.

Across the whole record: 5,768 companies have a Form 4; 3,550 have at least one
open-market purchase; **2,218 have never had one.**

**Research URL:** https://www.catalystpit.com/insiders/ceo-cfo-buying

### Facebook

> "Insider buying" gets written about far more often than it happens.
>
> In the last twelve months, 5,310 US-listed companies had at least one insider Form 4
> transaction on file. Fewer than half — 2,575 — had a single open-market purchase. At the
> other 2,735, insiders reported grants, option exercises and sales, and not one of them
> bought a share.
>
> That is the context missing from most insider headlines. A purchase is the unusual event,
> which is exactly why it is worth noticing when one happens.
>
> (From the Form 4 filings we hold, filed 3 March 2025 onward.)
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

### X — 236 characters

> 5,310 US-listed companies had an insider Form 4 filed in the last 12 months.
>
> Only 2,575 — fewer than half — had a single open-market PURCHASE.
>
> An insider buy is the rare event, not the default.
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

---

## POST 3 — half of "insider trading" is not trading

**The facts.** Over the last 365 days the publishable record holds **226,637 Form 4
transaction rows**:

| What it is | Rows | Share |
|---|---|---|
| Open-market purchases | 19,678 | 8.7% |
| Open-market sales | 93,387 | 41.2% |
| Grants, option exercises, gifts, tax withholding | 113,572 | **50.1%** |

Worked example: Chipotle (CMG) has 35 transactions on record — **1** purchase, **18** sales,
**16** grants, exercises or withholdings.

**Research URL:** https://www.catalystpit.com/insiders/daily/2026-12-09/both

⚠️ **Do not put a per-day count in this post.** The daily page keys on **filing** date and
re-renders as filings arrive: on 2026-12-09 the raw figures were 162 buys / 398 sells while
the cached page title read "160 purchases, 394 sales". The 365-day figures above are stable
and cannot contradict the page. If you want a day in the text, re-read it first.

### Facebook

> Half of what gets reported as "insider trading" is not trading at all.
>
> The last twelve months hold 226,637 Form 4 transaction rows across every company we cover.
> 8.7% are open-market purchases. 41.2% are open-market sales. The remaining 50.1% — just
> over half — are grants, option exercises, gifts and shares withheld to cover tax on
> vesting awards. Nobody chose to buy or sell those.
>
> It is why a headline about an executive "selling $1.1 million of stock" so often turns out
> to be a payroll event. Chipotle is a clean example: 35 transactions on record, of which 1
> is a purchase, 18 are sales, and 16 are grants, exercises or withholdings.
>
> We label every row by what it actually is.
>
> https://www.catalystpit.com/insiders/daily/2026-12-09/both

### X — 247 characters

> 226,637 insider Form 4 transaction rows in the last 12 months.
>
> 8.7% open-market buys.
> 41.2% open-market sales.
> 50.1% grants, option exercises, gifts and tax withholding — nobody chose to trade those.
>
> Half of "insider selling" is payroll.
>
> https://www.catalystpit.com/insiders/daily/2026-12-09/both

---

## What changed from the 2026-12-11 drafts, and why they must not be published

| Figure | Drafted 12-11 | Verified 12-12 |
|---|---|---|
| Companies with any Form 4 | 5,764 | **5,768** |
| Companies with any open-market buy | 3,545 | **3,550** |
| 365d: companies with a Form 4 | 5,326 | **5,310** |
| 365d: companies with a purchase | 2,617 (49%) | **2,575 (48.5%)** |
| 365d: total rows | 228,432 | **226,637** |
| 365d: purchases | 20,394 (8.9%) | **19,678 (8.7%)** |
| 365d: sales | 94,396 (41.3%) | **93,387 (41.2%)** |
| 365d: not a trade | 113,642 (49.7%) | **113,572 (50.1%)** |
| HSY trust sale window start | 2026-03-18 | **2026-03-16** |
| HSY first transaction | 2025-05-05 | filed 2025-05-05 (transaction 2025-05-02) |

⚠️ **One drafted figure was dropped because it could not be reproduced.** The 12-11 draft
claimed "of the 94,396 sales, 7,742 (8.2%) were filed by 10% holders rather than by officers
or directors." Neither available definition yields it: **13,913 (14.9%)** of open-market
sales carry a 10% owner flag, and **5,953 (6.4%)** are by a 10% holder who is neither an
officer nor a director. 7,742 is not either number. It is not used in any post above, and it
must not be reinstated without a query that produces it.

## What these posts deliberately do not say

- No price target, rating, "bullish", "bearish", "accumulation" or "signal".
- No claim that any insider trade predicts anything.
- No claim about a competitor's data.
- **No dollar total on the Hershey posts.** The trust's 1.85M shares are stated as shares,
  because a Form 4's stated price is unreliable on this corpus in five documented ways.
- Nothing about the Pro tier. Every figure is from the free end-of-day dataset, which is
  what the linked pages show an anonymous reader.
