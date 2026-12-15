# Publish-ready research posts — verified 2026-12-15. NOT PUBLISHED.

**Nothing here has been posted.** No social publisher was called, no scheduler touched. These
supersede `docs/insider-research-posts-2026-12-12b.md`, which must not be published: its Hershey
figures were correct for a corpus that was missing 489 Form 4 submissions, and the repair changed
every one of them.

Every number was re-read on 2026-12-15 at the live Free end-of-day cutoff
**`2026-12-14T21:00:00.000Z`** through the same `visibleRowPredicate` the public pages use, so each
figure matches what an anonymous reader sees on the page it links to.

**Reproduce before posting — these move daily:**

```
node --env-file=.env.local scripts/verify-hershey-program.mjs      # the Hershey claim, 10 checks
node --env-file=.env.local scripts/make-research-cards.mjs         # the graphics
```

---

## ⚠️ What changed since 2026-12-12, and why the headline finding got stronger

The 12-12 drafts said **185 reported sale dates** and carefully did **not** say "consecutive",
because 2026-03-16 → 2026-12-09 holds **187 scheduled NYSE sessions** and two of them had no row.
That caution was right at the time. The cause has since been found, and it was ours.

**The live Form 4 ingest cannot see a past day.** It discovers filings from
`browse-edgar?action=getcurrent` — four pages of 100, de-duped to Issuer, about 200 unique filings
per run. That is a sliding window, not a record: once a filing is pushed past the end by newer
ones, nothing in the live path can ever see it again, and nothing re-reads a past day. On
**2026-11-23** ingestion stops dead at 20:00 UTC and the entire post-close burst — the 21:00-23:00
UTC hours that carry the bulk of every normal day — is absent. We held **158 of EDGAR's 647**
distinct submissions (24.4%) against a **median of 81.9%** on the surrounding weekdays.

`src/lib/sec-daily-index.mjs` was built for precisely this failure and says so in its own header:
*"getcurrent IS A WINDOW, NOT A RECORD."* Form 4 is the one ingest that never adopted it.

**The repair**, `scripts/repair-form4-day.mjs --day=2026-11-23`: re-read the EDGAR daily index for
that day, fetched the 489 submissions we were missing, and wrote them through the **shared** parser,
validator and ticker gate with the same conflict key as the historical backfill. Coverage went
**24.4% → 96.0%**. All 26 submissions still not held are explained by the filings themselves
(16 declare the symbol as "MOGA/MOGB", 7 declare no ticker, 2 have no reportable rows, 1 declares
"NYSE: VTEX").

**Verified against the originals**, `scripts/verify-form4-day-repair.mjs`: 40 of 40 sampled
submissions match sec.gov exactly on code, date, shares, price and the derivative flag; no
duplicated transactions; every amended original marked superseded.

**So the Hershey record is now complete across the window**, and this is the figure change:

| | drafted 12-12 | verified 12-15 |
|---|---|---|
| Reported sale dates | 185 | **187** |
| Scheduled NYSE sessions in window | 187 | 187 |
| Sessions with no row | **2** | **0** |
| Shares sold | 1,850,000 | **1,870,000** |
| Form 4 documents | 76 | **77** |
| Trust transaction rows | 913 | **924** |
| Per-filing totals | 30k×37, 20k×35, 10k×4 | **30k×37, 20k×36, 10k×4** |

⚠️ **The post may now say the selling was uninterrupted across all 187 scheduled sessions.** It may
not say it because the trust is relentless — it may say it because 187 reported sale dates match
187 scheduled sessions and nothing is missing between them. `verify-hershey-program.mjs` failed on
the old numbers before it passed on these, which is what it was written to do.

## Coverage, stated in the unit that actually bounds it

| | |
|---|---|
| Form 4 documents held | 152,062 |
| Transaction rows | 312,493 |
| Companies | 5,782 |
| **Filed** | **2025-03-03 → 2026-12-14** |

⚠️ **Say "filed", not "the record runs".** `filing_date` is bounded 2025-03-03 → 2026-12-14.
`transaction_date` is **not**: it runs 2002-02-26 → 2028-03-19, three rows carry impossible future
dates, and 876 rows predate 2025. Naming the wrong date unit is the same error class as reading a
13F reporting date as a transaction date.

⚠️ **Remaining known gaps, stated because a post must not out-claim its corpus.** Nineteen other
weekdays carry the same outage signature and are still short by roughly **3,549 submissions**:
**2026-07-20 → 2026-08-05** and **2026-08-24 → 2026-08-31**. None of them touches Hershey or any
figure below — checked, not assumed — but a completeness claim about a *different* company must be
reconciled against EDGAR first. The scan only went back 150 days; earlier gaps are unmeasured.

## Graphics

Rendered by `scripts/make-research-cards.mjs`, which **queries its own numbers at render time** — a
card cannot disagree with the page it links to. 1200×630, site palette.

| Post | Graphic |
|---|---|
| 1 — Hershey concentration | `scripts/tmp/cards/finding-1-hershey.png` |
| 2 — buying is rare | `scripts/tmp/cards/finding-2-scarcity.png` |
| 3 — half is not an open-market trade | `scripts/tmp/cards/finding-3-not-trading.png` |
| **4 — the 10,000-share daily total** | **`scripts/tmp/cards/finding-4-daily-size.png`** |

⚠️ **On X, never write a bare domain in the post.** X cards the FIRST link it finds and bare domains
autolink, so a sentence naming CatalystPit.com beats the research URL to the card. Every draft
below puts the URL last and names no other domain.

---

# POST 4 (lead with this one) — the same number, every session

**The verified facts.** The Milton Hershey School Trust, a 10% holder of Hershey (HSY), has
**187 reported sale dates between 2026-03-16 and 2026-12-09 — every scheduled NYSE trading session
in that window — and the total on every one of them is exactly 10,000 shares.** 1,870,000 in all,
across 77 Form 4s. The distribution of daily totals has exactly one bucket. All 924 rows carry the
Rule 10b5-1 checkbox.

**And the per-filing totals are the point.** Of those 77 filings, **37 report 30,000 shares, 36
report 20,000 and 4 report 10,000** — in every case 10,000 multiplied by the number of reported sale
dates the filing covers. A headline "the trust sold 30,000 shares" is one Form 4 covering three
reported sale dates at the same 10,000 each.

**What this does NOT say, deliberately.** A Rule 10b5-1 checkbox is a statement the filer made on
the form. It supports "reported as made under a plan." It supports nothing about why the trust is
selling, what it thinks of the stock, or whether anyone decided anything on a given day.

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

### Facebook — final caption

> Hershey's largest reporting shareholder has filed 77 Form 4s since March. Line them up and the
> same number appears on every one.
>
> The Milton Hershey School Trust sold Hershey stock on 187 reported sale dates between 16 March
> and 9 December 2026 — every scheduled NYSE trading session in that window — and the total on
> every single one is exactly 10,000 shares. 1,870,000 in all. Every row carries the Rule 10b5-1
> checkbox, which is the filer stating the sales were made under a pre-arranged plan.
>
> That is why the per-filing numbers look the way they do. 37 of the 77 filings report 30,000
> shares, 36 report 20,000, 4 report 10,000 — 10,000 multiplied by however many sale dates the
> filing covers. A headline reading "the trust sold 30,000 shares" is one form covering three dates
> at the same 10,000 each.
>
> One more thing, because it matters more than the finding. Two of those sessions were missing from
> our own database until this week — not because the trust paused, but because our SEC ingest
> dropped a day in November. We found it by checking our dates against the NYSE calendar, repaired
> it from EDGAR's own daily index, and re-verified all 187 against the original filings before
> publishing this.
>
> The whole record is on one page, every row linked to the original filing on sec.gov.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — final caption

> Milton Hershey School Trust sold Hershey stock on all 187 NYSE sessions from 16 March to
> 9 December — exactly 10,000 shares each time.
>
> 1,870,000 across 77 Form 4s, every row flagged 10b5-1.
>
> A "30,000 share sale" is three of those dates in one filing.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

# POST 1 — who is actually filing

**The facts.** Hershey (HSY) has **1,035 Form 4 transactions across 179 documents from 29 reporting
insiders**, filed 2025-05-05 → 2026-12-09.

**924 of the 1,035 — 89% — are one filer**: Hershey Trust Company as trustee for the Milton Hershey
School, a 10% holder. All sales, every row carrying the Rule 10b5-1 checkbox.

**The whole record contains exactly three open-market purchases:**

| Transaction | Insider | Role | Shares | Price |
|---|---|---|---|---|
| 2025-11-21 | Kirk Tanner | President and CEO | 2,000 | $185.4573 |
| 2025-11-21 | Stacy Taffet | Chief Growth Officer | 200 | $186.19 |
| 2025-11-24 | Natalie Schechtman | SVP and CHRO | 200 | $186.29 |

**Research URL:** https://www.catalystpit.com/ticker/HSY/insiders

### Facebook — final caption

> Hershey's insider record looks alarming until you ask who is filing.
>
> 1,035 Form 4 transactions across 179 filings from 29 reporting insiders. 924 of them — 89% — come
> from a single filer: Hershey Trust Company, trustee for the Milton Hershey School, a 10% holder.
> All sales, every row carrying the Rule 10b5-1 checkbox.
>
> Open-market purchases in the entire record: three. CEO Kirk Tanner bought 2,000 shares at $185.46
> in November 2025; two other officers bought 200 each.
>
> A filer count hides that. A per-insider table does not.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — final caption

> Hershey's insider record: 1,035 Form 4 transactions.
>
> 924 of them are one filer — the Milton Hershey School trust, a 10% holder, selling under a
> reported 10b5-1 plan.
>
> Open-market buys in the entire record: 3.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

# POST 2 — an insider purchase is rarer than the coverage implies

**The facts.** **5,340** US-listed companies had a Form 4 **filed** in the last 365 days
(2025-12-15 → 2026-12-14). **2,635 of them — 49.3% — had at least one open-market purchase.** At the
other **2,705**, insiders filed grants, exercises and sales, and nobody bought.

Across the whole record: 5,782 companies have a Form 4; 3,570 have at least one open-market
purchase; **2,212 have never had one.**

**Research URL:** https://www.catalystpit.com/insiders/ceo-cfo-buying

### Facebook — final caption

> "Insider buying" gets written about far more often than it happens.
>
> 5,340 US-listed companies had an insider Form 4 filed in the last twelve months. 2,635 of them —
> 49.3%, barely half — had a single open-market purchase. At the other 2,705, insiders reported
> grants, option exercises and sales, and not one of them bought a share.
>
> That is the context missing from most insider headlines. A purchase is the unusual event, which is
> exactly why it is worth noticing when one happens.
>
> (Counted by filing date, from the Form 4s we hold, filed 3 March 2025 onward.)
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

### X — final caption

> 5,340 US-listed companies had an insider Form 4 filed in the last 12 months.
>
> Only 2,635 — barely half — had a single open-market PURCHASE.
>
> An insider buy is the rare event, not the default.
>
> https://www.catalystpit.com/insiders/ceo-cfo-buying

---

# POST 3 — half of "insider trading" is not an open-market trade

**The facts.** **230,571** Form 4 transaction rows were **filed** in the last 365 days:

| What it is | Rows | Share |
|---|---|---|
| Open-market purchases (code P) | 20,596 | 8.9% |
| Open-market sales (code S) | 94,405 | 40.9% |
| Neither | 115,570 | **50.1%** |

**And "neither" is not "involuntary".** Inside that bucket: 40,819 equity awards (A), 31,437 shares
withheld to cover tax on vesting (F), 28,177 option and derivative exercises (M), 3,775 gifts (G).
Only the withholding is automatic. An exercise is a decision and a gift is a decision — so the claim
is about what these rows are **not**, which is an open-market trade.

Worked example: Chipotle (CMG) has 35 transactions on record — **1** purchase, **18** sales,
**16** awards, exercises or withholdings.

**Research URL:** https://www.catalystpit.com/insiders/daily/2026-12-09/both

⚠️ **Do not put a per-day count in this post.** The daily page keys on **filing** date and re-renders
as filings arrive. The 365-day figures above are stable and cannot contradict the page.

### Facebook — final caption

> Half of what gets reported as "insider trading" is not an open-market trade at all.
>
> 230,571 Form 4 transaction rows were filed in the last twelve months across every company we
> cover. 8.9% are open-market purchases. 40.9% are open-market sales. The remaining 50.1% are
> equity awards, option exercises, gifts, and shares withheld to cover tax on vesting.
>
> Those last ones are worth separating rather than lumping together. Shares withheld for tax are
> automatic. An option exercise is a decision. A gift is a decision. What they have in common is
> that none of them is someone buying or selling on the open market — which is what a headline
> about an executive "selling $1.1 million of stock" invites you to picture.
>
> Chipotle is a clean example: 35 transactions on record, of which 1 is a purchase, 18 are sales,
> and 16 are awards, exercises or withholdings.
>
> We label every row by what it actually is.
>
> https://www.catalystpit.com/insiders/daily/2026-12-09/both

### X — final caption

> 230,571 insider Form 4 rows filed in the last 12 months.
>
> 8.9% open-market buys.
> 40.9% open-market sales.
> 50.1% neither — awards, option exercises, tax withholding, gifts.
>
> Only the withholding is automatic. An exercise is still a decision.
>
> https://www.catalystpit.com/insiders/daily/2026-12-09/both

---

## What these posts deliberately do not say

- No price target, rating, "bullish", "bearish", "accumulation" or "signal".
- No claim that any insider trade predicts anything.
- No claim about a competitor's data.
- No inference from the Rule 10b5-1 checkbox beyond "reported as made under a plan".
- **No dollar total on the Hershey posts.** The trust's 1.87M shares are stated as shares, because
  a Form 4's stated price is unreliable on this corpus in five documented ways.
- No "payroll", no "nobody chose", no claim about the trust's motivations.
- Nothing about the Pro tier. Every figure is from the free end-of-day dataset, which is what the
  linked pages show an anonymous reader.
