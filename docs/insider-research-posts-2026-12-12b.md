# Publish-ready research posts — corrected 2026-12-12. NOT PUBLISHED.

**Nothing here has been posted.** No social publisher was called, no scheduler touched, no
outreach sent. These supersede `docs/insider-research-posts-2026-12-12.md`, which must not be
published: its Hershey post claimed 185 **consecutive** trading days, and that claim is false.
What changed and why is at the bottom.

Every figure was re-read on 2026-12-12 at the live Free end-of-day cutoff
**`2026-12-14T21:00:00.000Z`** through the same `visibleRowPredicate` the public pages use, so
each one matches what an anonymous reader sees on the page it links to.

```
node --env-file=.env.local scripts/tmp/final-numbers-v2.mjs    # every figure below
node --env-file=.env.local scripts/verify-hershey-program.mjs      # the calendar reconciliation
node --env-file=.env.local scripts/make-research-cards.mjs     # the four graphics
```

---

## ⚠️ The calendar reconciliation, because it changed what we are allowed to say

The earlier draft said the Milton Hershey School Trust sold "on 185 consecutive trading days."
The database proves no such thing. It proves **185 distinct transaction dates, each totalling
exactly 10,000 shares.** Consecutiveness is a separate claim about the exchange calendar, and it
was never tested.

**2026-03-16 to 2026-12-09 contains 187 scheduled NYSE sessions** — weekdays less six full
closures: Good Friday (Apr 3), Memorial Day (May 25), Juneteenth (Jun 19), the observed
Independence Day (Jul 3), Labor Day (Sep 7) and Thanksgiving (Nov 26). Nov 27 and Dec 24 are
early closes, which are sessions, not closures.

**The two sessions with no row are 2026-11-19 (Thu) and 2026-11-20 (Fri).** They are not an
exchange closure, and they are not a pause in the trust's selling:

> **Form 4 accession `0000950142-26-003141`, filed 2026-11-23, is on EDGAR and is absent from our
> database.** It reports 10,000 shares on 2026-11-19 (five price tiers: 450 + 1,101 + 1,190 +
> 2,786 + 4,473) and 10,000 on 2026-11-20 (83 + 4,364 + 814 + 849 + 3,484 + 406), reporting owner
> `HERSHEY TRUST CO TRUSTEE IN TRUST FOR MILTON HERSHEY SCHOOL`, `isTenPercentOwner = 1`,
> `aff10b5One = 1`.
> https://www.sec.gov/Archives/edgar/data/47111/000095014226003141/es260858081_4-hsy.xml

**This is an ingestion defect of ours, and it is not confined to one filing.** EDGAR's daily index
holds 1,334 Form 4 submissions for 2026-11-23; we hold 158 documents filed that day. Every
neighbouring day sits at 39–44% of EDGAR's count; 2026-11-23 is at 11.8%.

| filing_date | Form 4s on EDGAR | documents we hold | coverage |
|---|---|---|---|
| 2026-11-17 | 2,088 | 927 | 44.4% |
| 2026-11-18 | 1,556 | 685 | 44.0% |
| 2026-11-19 | 1,216 | 512 | 42.1% |
| 2026-11-20 | 1,203 | 525 | 43.6% |
| **2026-11-23** | **1,334** | **158** | **11.8%** |
| 2026-11-24 | 1,366 | 540 | 39.5% |
| 2026-11-25 | 1,132 | 437 | 38.6% |
| 2026-11-27 | 546 | 225 | 41.2% |

(The ~40% baseline is expected — EDGAR's count is every issuer, ours is our ticker universe. The
11.8% is not.)

**Consequences for publication, in order:**

1. **"Consecutive" and "every trading day" are removed from the post and the graphic.** Even
   though the primary filing shows the selling was in fact uninterrupted, the page the post links
   to shows 185 dates and 1,850,000 shares. A post may not out-claim the page behind it.
2. The post states **185 reported sale dates, each totalling exactly 10,000 shares**, which is
   true of the page, true of the database and true of EDGAR.
3. **The backfill is a separate decision and not part of this batch.** Re-ingesting 2026-11-23
   would move the HSY page to 187 dates / 1,870,000 shares and would also restore ~380 other
   companies' filings. Patching one filing by hand would leave a selectively repaired record,
   which is worse than a knowably incomplete one.

---

## ⚠️ Which date a "last 365 days" figure counts from

The earlier drafts said "the last twelve months" while the queries used `transaction_date`. Those
are different windows, and the gap was real: measured on the same day, the
transaction-date window held 19 fewer companies and 2,253 fewer rows than the filing-date one.

**Every rolling-year figure below, and on every graphic, now uses `filing_date`,** window
**2025-12-15 → 2026-12-14.** Three reasons, all checkable:

- **It is bounded, so the window is complete.** Our record runs 2025-03-03 → 2026-12-14, so a
  365-day filing window sits wholly inside it. `transaction_date` runs 2002-02-26 → 2028-03-19:
  three rows carry impossible future dates, 876 predate our coverage, and the recent end is
  structurally incomplete because a trade made yesterday is filed tomorrow.
- **It is the unit the pages key on**, so a caption cannot disagree with its destination.
- **It is what we can honestly describe**: filings we hold, filed in a stated window.

Captions, graphic headings and queries now all say *filed*.

## Coverage

| | |
|---|---|
| Form 4 documents held | 151,608 |
| Transaction rows | 311,334 |
| Companies | 5,778 |
| **Filed** | **2025-03-03 → 2026-12-14** |

## Graphics

Rendered by `scripts/make-research-cards.mjs`, which **queries its own numbers at render time** —
a card cannot disagree with the page it links to. 1200×630, site palette. The card builder now
refuses to render a footnote longer than 102 characters, because at 136 the footnote overprinted
the wordmark and the card still looked fine as a thumbnail.

| Post | Graphic |
|---|---|
| 1 — Hershey concentration | `scripts/tmp/cards/finding-1-hershey.png` |
| 2 — buying is rare | `scripts/tmp/cards/finding-2-scarcity.png` |
| 3 — half is not an open-market trade | `scripts/tmp/cards/finding-3-not-trading.png` |
| **4 — the 10,000-share daily total** | **`scripts/tmp/cards/finding-4-daily-size.png`** |

⚠️ **On X, never write a bare domain in the post.** X cards the FIRST link it finds and bare
domains autolink, so a sentence naming CatalystPit.com beats the research URL to the card. Every
draft below puts the URL last and names no other domain.

---

# POST 4 (lead with this one) — the same number, filing after filing

**The verified facts.** The Milton Hershey School Trust, a 10% holder of Hershey (HSY), has
**185 reported sale dates between 2026-03-16 and 2026-12-09, and the total on every one of them
is exactly 10,000 shares** — 1,850,000 in all, across 76 Form 4s. The distribution of daily
totals has exactly one bucket. Every row carries the Rule 10b5-1 checkbox.

**And the per-filing totals are the point.** Of those 76 filings, **37 report 30,000 shares, 35
report 20,000 and 4 report 10,000** — in every case 10,000 multiplied by the number of reported
sale dates the filing covers. A headline "the trust sold 30,000 shares" is one Form 4 covering
three reported sale dates at the same 10,000 each.

**What this does NOT say, deliberately.** A Rule 10b5-1 checkbox is a statement the filer made on
the form. It supports "reported as made under a plan." It supports nothing about why the trust is
selling, what it thinks of the stock, or whether anyone decided anything on a given day.

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

### Facebook — final caption

> Hershey's largest reporting shareholder has filed 76 Form 4s since March. Line them up and the
> same number appears on every one.
>
> The Milton Hershey School Trust has 185 reported sale dates between 16 March and 9 December
> 2026, and the total on every single one is exactly 10,000 shares — 1,850,000 in all. Every row
> carries the Rule 10b5-1 checkbox, which is the filer stating the sales were made under a
> pre-arranged plan.
>
> That is why the per-filing numbers look the way they do. 37 of the 76 filings report 30,000
> shares, 35 report 20,000, 4 report 10,000 — 10,000 multiplied by however many sale dates the
> filing covers. A headline reading "the trust sold 30,000 shares" is one form covering three
> dates at the same 10,000 each.
>
> You cannot see that in a single filing. The whole record is on one page, every row linked to the
> original filing on sec.gov.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — final caption (266 characters, counting the URL as X does, at 23)

> The Milton Hershey School Trust: 185 reported sale dates since March, and the total on every one
> of them is exactly 10,000 Hershey shares. 1,850,000 across 76 Form 4s, every row flagged
> Rule 10b5-1.
>
> A "30,000 share sale" is one filing covering three of those dates.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

# POST 1 — who is actually filing

**The facts.** Hershey (HSY) has **1,024 Form 4 transactions across 178 documents from 29
reporting insiders**, filed 2025-05-05 → 2026-12-09.

**913 of the 1,024 — 89% — are one filer**: Hershey Trust Company as trustee for the Milton
Hershey School, a 10% holder. All are sales; all 913 carry the Rule 10b5-1 checkbox.

**The whole record contains exactly three open-market purchases:**

| Transaction | Insider | Role | Shares | Price |
|---|---|---|---|---|
| 2025-11-21 | Kirk Tanner | President and CEO | 2,000 | $185.4573 |
| 2025-11-21 | Stacy Taffet | Chief Growth Officer | 200 | $186.19 |
| 2025-11-24 | Natalie Schechtman | SVP and CHRO | 200 | $186.29 |

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

### Facebook

> Hershey's insider record reads differently once you ask who is filing.
>
> 1,024 Form 4 transactions across 178 filings from 29 reporting insiders. 913 of them — 89% —
> come from one filer: Hershey Trust Company, trustee for the Milton Hershey School, a 10% holder.
> All sales, every row carrying the Rule 10b5-1 checkbox. The other 28 insiders account for the
> remaining 111 rows between them.
>
> Open-market purchases in the entire record: three. CEO Kirk Tanner bought 2,000 shares at
> $185.46 in November 2025; two other officers bought 200 each.
>
> A filing count hides that. A per-insider table does not.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X

> Hershey's insider record: 1,024 Form 4 transactions.
>
> 913 of them are one filer — the Milton Hershey School trust, a 10% holder, every row flagged
> Rule 10b5-1.
>
> Open-market buys in the entire record: 3.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

# POST 2 — an insider purchase is rarer than the coverage implies

**The facts.** **5,336** US-listed companies had a Form 4 **filed** in the last 365 days
(2025-12-15 → 2026-12-14). **2,627 of them — 49.2% — had at least one open-market purchase.** At
the other **2,709**, insiders filed grants, exercises and sales, and nobody bought.

Across the whole record: 5,778 companies have a Form 4; 3,562 have at least one open-market
purchase; **2,216 have never had one.**

**Research URL:** https://www.catalystpit.com/insiders/ceo-cfo-buying

### Facebook

> "Insider buying" gets written about more often than it happens.
>
> 5,336 US-listed companies had an insider Form 4 filed in the last twelve months. 2,627 of them —
> 49.2%, fewer than half — had a single open-market purchase. At the other 2,709, insiders
> reported grants, option exercises and sales, and not one of them bought a share on the market.
>
> That is the context missing from most insider headlines. A purchase is the unusual event, which
> is exactly why it is worth noticing when one happens.
>
> (From the SEC Form 4 filings we hold, filed 3 March 2025 onward.)
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

### X

> 5,336 US-listed companies had an insider Form 4 filed in the last 12 months.
>
> 2,627 — fewer than half — had a single open-market PURCHASE.
>
> An insider buy is the rare event, not the default.
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

---

# POST 3 — half of "insider trading" is not an open-market trade

**The facts.** 229,412 Form 4 transaction rows were **filed** in the last 365 days:

| What it is | Rows | Share |
|---|---|---|
| Open-market purchases (code P) | 20,486 | 8.9% |
| Open-market sales (code S) | 94,130 | 41.0% |
| Neither | 114,796 | **50.0%** |

**And "neither" is not "involuntary".** Inside that bucket: 40,628 equity awards (A), 31,310
shares withheld to cover tax on vesting (F), 27,875 option and derivative exercises (M), 3,755
gifts (G), plus conversions and dispositions to the issuer. Only F is unambiguously automatic. An
exercise is a decision; a gift is a decision. The honest statement is what these rows are **not** —
an open-market buy or sell — not a claim about anyone's volition.

Worked example: Chipotle (CMG) has 35 transactions on record — **1** purchase, **18** sales,
**16** neither.

**Research URL:** https://www.catalystpit.com/insiders/daily/2026-12-09/both

⚠️ **Do not put a per-day count in this post.** The daily page keys on **filing** date and
re-renders as filings arrive: on 2026-12-09 the raw figures were 162 buys / 398 sells while the
cached page title read "160 purchases, 394 sales". The 365-day figures above are stable and
cannot contradict the page. If you want a day in the text, re-read it first.

### Facebook

> Half of what gets reported as "insider trading" is not an open-market trade at all.
>
> 229,412 Form 4 transaction rows were filed in the last twelve months across every company we
> cover. 8.9% are open-market purchases. 41.0% are open-market sales. The remaining 50.0% are
> equity awards, shares withheld to cover tax when an award vests, option exercises, gifts and
> conversions — none of them a purchase or a sale on the open market.
>
> It is why a headline about an executive "selling $1.1 million of stock" so often turns out to be
> a vesting event with tax withheld. Chipotle is a clean example: 35 transactions on record, of
> which 1 is a purchase, 18 are sales, and 16 are neither.
>
> We label every row by what it actually is.
>
> https://www.catalystpit.com/insiders/daily/2026-12-09/both

### X

> 229,412 insider Form 4 rows filed in the last 12 months.
>
> 8.9% open-market buys.
> 41.0% open-market sales.
> 50.0% neither — awards, option exercises, tax withholding on vesting, gifts.
>
> Half of "insider trading" isn't a trade.
>
> https://www.catalystpit.com/insiders/daily/2026-12-09/both

---

## What changed from the 2026-12-12 drafts

| | Was | Now |
|---|---|---|
| HSY window claim | "185 consecutive trading days", "every single trading day" | **"185 reported sale dates", no consecutiveness claim** |
| HSY framing | "Not 185 decisions", "a mechanical daily program that has not varied once" | removed — the filings do not evidence intent |
| HSY card headline | "NOT A SALE. A PROGRAM." / "10,000 shares a day" | **"REPORTED SALES UNDER A RULE 10b5-1 PLAN" / "Exactly 10,000 shares"** |
| Post 1 framing | "an endowment diversifying on a schedule, not executives heading for the door" | removed — a motive we cannot source |
| 10b5-1 wording | "all under a 10b5-1 plan" | **"every row carries the Rule 10b5-1 checkbox"** |
| Rolling-year basis | `transaction_date`, captioned as filings | **`filing_date`, captioned as filings** |
| 365d companies filed | 5,310 | **5,336** |
| 365d with a purchase | 2,575 (48.5%) | **2,627 (49.2%)** |
| 365d rows | 226,637 | **229,412** |
| 365d purchases / sales / neither | 19,678 / 93,387 / 113,572 | **20,486 / 94,130 / 114,796** |
| 365d "neither" share | 50.1%, called payroll | **50.0%, itemised by code, not called payroll** |
| Post 3 claim | "Nobody chose to buy or sell those" / "Half of insider selling is payroll" | removed — only F (13.6% of rows) is automatic |

The figure dropped from the 2026-12-11 drafts stays dropped: "7,742 (8.2%) of sales by 10%
holders" is neither 13,913 (14.9%, any 10% flag) nor 5,953 (6.4%, strict), and must not be
reinstated without a query that produces it.

## What these posts deliberately do not say

- No price target, rating, "bullish", "bearish", "accumulation" or "signal".
- No claim that any insider trade predicts anything.
- No claim about anyone's motive, including the trust's.
- No claim about a competitor's data.
- **No dollar total on the Hershey posts.** The 1.85M shares are stated as shares, because a
  Form 4's stated price is unreliable on this corpus in five documented ways.
- Nothing about the Pro tier. Every figure is from the free end-of-day dataset, which is what the
  linked pages show an anonymous reader.
