# Hershey trust research — final assets for approval

**Nothing has been published and nothing has been sent.** Supersedes
`docs/insider-research-posts-2026-12-15.md`, which must not be posted: its figures are one filing
out of date.

---

## ⚠️ The numbers changed again, and not because of a repair

The 12-15 drafts said **187 reported sale dates, 1,870,000 shares, 77 Form 4s, 16 March → 9
December**. Those were correct when written and verified 10/10 the same day.

On 2026-12-16 the same suite failed four checks. The cause was **not** a data defect: Form 4
accession **`0000950142-26-003272`, filed 2026-12-14**, reports 10,000 shares on each of 2026-12-10
and 2026-12-11. The trust simply kept selling, and our live ingest picked the filing up normally at
21:10 UTC on 14 December.

| | 12-12 draft | 12-15 draft | **now** |
|---|---|---|---|
| Reported sale dates | 185 | 187 | **189** |
| Scheduled NYSE sessions in the window | 187 | 187 | **189** |
| **Sessions with no reported sale** | **2** | 0 | **0** |
| Shares | 1,850,000 | 1,870,000 | **1,890,000** |
| Form 4 documents | 76 | 77 | **78** |
| Trust transaction rows | 913 | 924 | **934** |
| Window ends | 2026-12-09 | 2026-12-09 | **2026-12-11** |
| Per-filing totals | 30k×37, 20k×35, 10k×4 | 30k×37, 20k×36, 10k×4 | **30k×37, 20k×37, 10k×4** |

37×3 + 37×2 + 4×1 = **189 dates**. 1,110,000 + 740,000 + 40,000 = **1,890,000 shares**. Both
reconcile.

**The verifier's window end is no longer hardcoded.** It now resolves to the latest reported sale
date at run time, because a fixed end date turns "the programme continued" into "the suite is
broken" — and the danger in that is someone bumping the expected numbers to make it green without
checking which of the two it was. `--to=` pins it for reproducing a published figure.

`scripts/verify-hershey-program.mjs`: **10 of 10 PASS**, 2026-03-16 → 2026-12-11.

---

# THE STORY — the same number, every session

**The verified facts.** The Milton Hershey School Trust, a 10% holder of Hershey (HSY), has **189
reported sale dates between 2026-03-16 and 2026-12-11 — every scheduled NYSE trading session in
that window — and the total on every one of them is exactly 10,000 shares.** 1,890,000 in all,
across 78 Form 4s. The distribution of daily totals has exactly one bucket. All 934 rows carry the
Rule 10b5-1 checkbox.

**The per-filing totals are the point.** Of those 78 filings, **37 report 30,000 shares, 37 report
20,000 and 4 report 10,000** — in every case 10,000 multiplied by the number of reported sale dates
the filing covers. A headline "the trust sold 30,000 shares" is one Form 4 covering three reported
sale dates at the same 10,000 each.

**What this does NOT say, deliberately.** A Rule 10b5-1 checkbox is a statement the filer made on
the form. It supports "reported as made under a plan." It supports nothing about why the trust is
selling, what it thinks of the stock, or whether anyone decided anything on a given day.

**Methodology.** Every figure is read from the Form 4 filings themselves, as stored in our own
database and checked back against the originals on sec.gov. Session count is the NYSE 2026 calendar;
the six full closures inside the window are 3 Apr, 25 May, 19 Jun, 3 Jul, 7 Sep and 26 Nov, and
27 Nov and 24 Dec are early closes, which are sessions. Ten assertions, any of which fails the suite
in either direction.

**Research destination:** https://www.catalystpit.com/ticker/HSY/insiders

**Graphic:** `scripts/tmp/cards/finding-4-daily-size.png` — regenerated 2026-12-16 from live data,
reading 189 / 10,000 / 1,890,000 / 2026-03-16 to 2026-12-11. The card deliberately does **not** say
"every scheduled session": the generator queries database facts only, and hardcoding a calendar
claim would break the guarantee that a card cannot disagree with the page behind it.

### Facebook — final caption

> Hershey's largest reporting shareholder has filed 78 Form 4s since March. Line them up and the
> same number appears on every one.
>
> The Milton Hershey School Trust sold Hershey stock on 189 reported sale dates between 16 March
> and 11 December 2026 — every scheduled NYSE trading session in that window — and the total on
> every single one is exactly 10,000 shares. 1,890,000 in all. Every row carries the Rule 10b5-1
> checkbox, which is the filer stating the sales were made under a pre-arranged plan.
>
> That is why the per-filing numbers look the way they do. 37 of the 78 filings report 30,000
> shares, 37 report 20,000, 4 report 10,000 — 10,000 multiplied by however many sale dates the
> filing covers. A headline reading "the trust sold 30,000 shares" is one form covering three dates
> at the same 10,000 each.
>
> One more thing, because it matters more than the finding. Two of those sessions were missing from
> our own database until last week — not because the trust paused, but because our SEC ingest
> dropped most of a filing day in November. We found it by checking our dates against the NYSE
> calendar, repaired it from EDGAR's own daily index, and re-verified every date against the
> original filings before publishing this.
>
> The whole record is on one page, every row linked to the original filing on sec.gov.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — final caption · **278 / 280**

> Milton Hershey School Trust sold Hershey stock on all 189 NYSE sessions from 16 March to
> 11 December — exactly 10,000 shares each time.
>
> 1,890,000 across 78 Form 4s, every row flagged 10b5-1.
>
> A "30,000 share sale" is three of those dates in one filing.
>
> https://www.catalystpit.com/ticker/HSY/insiders

⚠️ Counted the way X counts: any URL is 23 characters whatever its real length. ⚠️ **Never write a
bare domain in an X post** — X cards the FIRST link it finds and bare domains autolink, so a
sentence naming CatalystPit.com would beat the research URL to the card.

---

# SECOND POST — who is actually filing

Hold this one for 48 hours after the first. It answers the question the first post provokes.

**The facts.** Hershey (HSY) has **1,045 Form 4 transactions across 180 documents from 29 reporting
insiders**, filed 2025-05-05 → 2026-12-14. **934 of the 1,045 — 89% — are one filer**: Hershey Trust
Company as trustee for the Milton Hershey School, a 10% holder. All sales, every row carrying the
Rule 10b5-1 checkbox.

**The whole record contains exactly three open-market purchases:**

| Transaction date | Insider | Role | Shares | Price |
|---|---|---|---|---|
| 2025-11-21 | Kirk Tanner | President and CEO | 2,000 | $185.4573 |
| 2025-11-21 | Stacy Taffet | Chief Growth Officer | 200 | $186.19 |
| 2025-11-24 | Natalie Schechtman | SVP and CHRO | 200 | $186.29 |

### Facebook — final caption

> Hershey's insider record looks alarming until you ask who is filing.
>
> 1,045 Form 4 transactions across 180 filings from 29 reporting insiders. 934 of them — 89% — come
> from a single filer: Hershey Trust Company, trustee for the Milton Hershey School, a 10% holder.
> All sales, every row carrying the Rule 10b5-1 checkbox.
>
> Open-market purchases in the entire record: three. CEO Kirk Tanner bought 2,000 shares at $185.46
> in November 2025; two other officers bought 200 each.
>
> A filer count hides that. A per-insider table does not.
>
> https://www.catalystpit.com/ticker/HSY/insiders

### X — final caption · **234 / 280**

> Hershey's insider record: 1,045 Form 4 transactions.
>
> 934 of them are one filer — the Milton Hershey School trust, a 10% holder, selling under a
> reported 10b5-1 plan.
>
> Open-market buys in the entire record: 3.
>
> https://www.catalystpit.com/ticker/HSY/insiders

---

## Before posting — the standing checks

1. Re-run `node --env-file=.env.local scripts/verify-hershey-program.mjs`. **If it fails, check
   whether a new filing extended the sequence before changing a single number.** That is what
   happened on 2026-12-16 and the figures above are the result.
2. Re-run `node --env-file=.env.local scripts/make-research-cards.mjs` so the graphic cannot
   disagree with the page.
3. Confirm `/ticker/HSY/insiders` renders the latest accession. The page sits behind a 6-hour
   `unstable_cache`, so a change can take that long to appear.
4. Facebook first, X 24 hours later. One post per finding; no thread.
