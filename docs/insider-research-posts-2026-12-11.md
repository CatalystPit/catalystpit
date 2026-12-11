# Three shareable insider findings — drafted 2026-12-11, NOT PUBLISHED

**Nothing here has been posted.** No social publisher was called, no scheduler was
touched. These are drafts for approval, as the brief requires.

Every number below was read from `insider_trades` at the Free end-of-day cutoff
(`2026-12-10T21:00:00Z`), excluding amendments and superseded originals — i.e. exactly
the dataset the public pages publish, so a reader who clicks through sees the same
figures. The publishable record runs **2025-03-03 to 2026-12-10**, and every claim below
is scoped to it rather than to all time.

## ⚠️ Which graphic each post will actually show

Only one insider surface has its own share card: `/insiders/daily/<day>/<type>`, whose
`opengraph-image` route renders the day's figures from the same query the page uses.

| URL | og:image |
|---|---|
| `/insiders/daily/2026-12-10/both` | its own per-day card ✅ |
| `/insiders/ceo-cfo-buying` | the generic site card |
| `/insiders/cluster-buys` | the generic site card |
| `/ticker/HSY/insiders` | the generic site card |

So **Finding 3 is the one that cards properly**; Findings 1 and 2 will show the
CatalystPit wordmark. Options, in order of cost: post Finding 3 first and hold the other
two until the sub-pages get their own `opengraph-image` route; or attach a manual image;
or post them as-is and accept the generic card. That is a decision, not a blocker.

⚠️ **On X, do not write a bare domain anywhere in the post.** X cards the FIRST link it
finds and bare domains autolink, so a sentence naming CatalystPit.com beats the research
URL to the card. The drafts below put the URL last and name no other domain.

---

## Finding 1 — Hershey's insider record is almost entirely one trust

**The facts.** In the record we publish, Hershey (HSY) has **1,024 Form 4 transactions
across 178 filings from 29 reporting insiders**, dated 2025-05-05 to 2026-12-09.

**913 of those 1,024 transactions — 89% — are a single filer**: Hershey Trust Company, as
trustee for the Milton Hershey School, a 10% holder. They are all sales, totalling
**1,850,000 shares between 2026-03-18 and 2026-12-09**, and every one is marked as made
under a Rule 10b5-1 plan.

**The whole record contains exactly three open-market purchases**, all in November 2025,
2,400 shares between them:

| Filed | Transaction | Insider | Role | Shares | Price | Form 4 |
|---|---|---|---|---|---|---|
| 2025-11-25 | 2025-11-21 | Kirk Tanner | President and CEO | 2,000 | $185.4573 | [sec.gov](https://www.sec.gov/Archives/edgar/data/47111/0000047111-25-000184.txt) |
| 2025-11-25 | 2025-11-21 | Stacy Taffet | Chief Growth Officer | 200 | $186.19 | [sec.gov](https://www.sec.gov/Archives/edgar/data/47111/0000047111-25-000186.txt) |
| 2025-11-26 | 2025-11-24 | Natalie Schechtman | SVP and CHRO | 200 | $186.29 | [sec.gov](https://www.sec.gov/Archives/edgar/data/47111/0000047111-25-000189.txt) |

Newest transaction on the page: 2026-12-09, Hershey Trust, 1,708 shares
([Form 4](https://www.sec.gov/Archives/edgar/data/47111/000095014226003246/0000950142-26-003246-index.htm)).

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

**Why it is worth posting:** it is the distinction a filer count hides. "29 insiders, 950
sales" sounds like management leaving; one trust administering an endowment under a
pre-set plan is a different fact, and the per-insider table is where you can see which
it is.

### Facebook draft

> Hershey's insider record looks alarming until you ask who is filing.
>
> Across the Form 4s we publish — 1,024 transactions in 178 filings since May 2025 — 913
> of them come from one filer: Hershey Trust Company, trustee for the Milton Hershey
> School, a 10% holder. All sales, 1.85 million shares between 18 March and 9 December
> 2026, every one under a pre-arranged Rule 10b5-1 plan. That is an endowment selling on
> a schedule, not executives heading for the door.
>
> Open-market purchases in the entire record: three. All in November 2025. CEO Kirk
> Tanner bought 2,000 shares at $185.46; Chief Growth Officer Stacy Taffet and SVP/CHRO
> Natalie Schechtman each bought 200.
>
> Every row links to the original filing on sec.gov, so you can check it rather than take
> our word for it.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X draft (252 characters as X counts them, a URL being 23)

> Hershey's insider record: 1,024 Form 4 transactions since May 2025.
>
> 913 of them are one filer — the Milton Hershey School trust, a 10% holder, selling 1.85M
> shares under a 10b5-1 plan.
>
> Open-market buys in the whole record: 3.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

## Finding 2 — an open-market insider purchase is rarer than the coverage implies

**The facts.** Of **19,679 named securities** in our security master:

- **5,764** have at least one Form 4 transaction in the publishable record;
- **3,545** of those have at least one open-market purchase;
- **2,219** have none at all — insiders filed, and not one of them bought.

Narrow it to the last 365 days and it is starker: **5,326** symbols have a Form 4
transaction in that year, and only **2,617 of them (49%)** have a single open-market
purchase. For the other **2,709**, no insider bought a share on the open market in
twelve months.

⚠️ Scope, which the post states: this is the record we hold, which begins 2025-03-03. It
is not a claim that no insider ever bought.

**Research URL:** https://www.catalystpit.com/insiders/ceo-cfo-buying

### Facebook draft

> "Insider buying" gets written about far more often than it happens.
>
> We hold Form 4 records for 5,764 US-listed companies. In the last twelve months, 5,326
> of them had at least one insider transaction on file — and fewer than half, 2,617, had
> a single open-market purchase. At the other 2,709, insiders reported grants, option
> exercises and sales, and nobody bought.
>
> That is the context missing from most insider headlines: a purchase is the unusual
> event, which is exactly why it is worth noticing when one happens.
>
> (Figures from our published Form 4 record, which starts 3 March 2025.)
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

### X draft (263 characters as X counts them)

> 5,326 US-listed companies had an insider Form 4 filed in the last 12 months.
>
> Only 2,617 of them — fewer than half — had a single open-market PURCHASE.
>
> An insider buy is the rare event, not the default. Which is why it is worth watching.
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

---

## Finding 3 — about half of all "insider trading" is not trading

**The facts.** Over the last 365 days, across every company we cover, the publishable
record holds **228,432 Form 4 transaction rows**:

| What it is | Rows | Share |
|---|---|---|
| Open-market purchases | 20,394 | 8.9% |
| Open-market sales | 94,396 | 41.3% |
| Grants, option exercises, gifts, tax withholding | 113,642 | **49.7%** |

Of the 94,396 sales, **7,742 (8.2%)** were filed by 10% holders rather than by officers
or directors.

Worked example on one page: Chipotle (CMG) has 35 transactions on record — **1** purchase,
**18** sales and **16** grants, exercises or withholdings.

**Research URL:** https://www.catalystpit.com/insiders/daily/2026-12-10/both
(title: "Insider Buy & Sell Activity: 45 purchases, 42 sales · December 10, 2026" — and
this page has its own share card)

### Facebook draft

> Half of what gets reported as "insider trading" is not trading at all.
>
> Across every company we cover, the last twelve months hold 228,432 Form 4 transaction
> rows. Only 8.9% are open-market purchases. 41.3% are open-market sales. The remaining
> 49.7% — almost exactly half — are grants, option exercises, gifts and shares withheld
> to cover tax on vesting awards. Nobody chose to buy or sell those.
>
> It is why a headline about an executive "selling $1.1 million of stock" so often turns
> out to be a payroll event. Chipotle is a clean example: 35 transactions on record, of
> which 1 is a purchase, 18 are sales and 16 are grants, exercises or withholdings.
>
> We label every row by what it actually is.
>
> https://www.catalystpit.com/insiders/daily/2026-12-10/both

### X draft (264 characters as X counts them)

> 228,432 insider Form 4 transaction rows in the last 12 months.
>
> 8.9% open-market buys.
> 41.3% open-market sales.
> 49.7% grants, option exercises, gifts and tax withholding — nobody chose to trade those.
>
> Half of "insider selling" is payroll.
>
> https://www.catalystpit.com/insiders/daily/2026-12-10/both

---

## What these drafts deliberately do not say

- No price target, rating, "bullish", "bearish", "accumulation" or "signal".
- No claim that any insider's trade predicts anything.
- No claim about a competitor's data.
- No dollar total on the Hershey post: the trust's 1.85M shares are stated as shares,
  because a Form 4's stated price is unreliable on this corpus in five documented ways and
  our own rule withholds a value the company's closing price contradicts. Share counts
  are what the filing asserts.
- Nothing about the Pro tier. Every figure is from the free, end-of-day dataset, which is
  what the linked pages show an anonymous reader.

## How to reproduce every number here

```
node --env-file=.env.local scripts/tmp/findings.mjs       # findings 1-3 (scratch)
node --env-file=.env.local scripts/measure-ticker-coverage.mjs   # the universe counts
```

`scripts/tmp/` is gitignored; the queries are reproduced in this file's tables and in the
commit message for `bc4dd53a`.
