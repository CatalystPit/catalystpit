# Search Console baseline — 28 November to 1 December 2026

The first real Google Search Console export for catalystpit.com. Every later export is compared
against this file. Nothing in it is modelled, estimated or inferred from keyword tools: where a
figure is derived rather than reported, it says so and shows the arithmetic.

## ⚠️ Two kinds of number live in this file, and they must not be mixed

**OFFICIAL** — exactly what Search Console reported, unmodified. These are the figures to quote,
to compare against, and to put in front of anyone else. They are in the first two sections.

**DIAGNOSTIC** — figures *derived* by arithmetic from the official ones to isolate a segment. They
are useful for deciding where to look and are **not** Search Console metrics. Every one of them is
labelled DERIVED and shows its working. Never report a derived figure as the site's performance.

## The reported numbers (OFFICIAL)

| | |
|---|---|
| Impressions | 3,233 |
| Clicks | 3 |
| CTR | 0.09% |
| Average position | 13.9 |
| Impressions from ticker pages | 3,221 of 3,233 (99.6%) |
| Ticker URLs appearing in the Pages report | 607 |
| Research hubs with meaningful impressions | none |

Four days. Treat every number below as a direction, not a measurement.

## DERIVED — the device decomposition, and why it changes what to work on

Average position is impression-weighted, so the device split can be decomposed exactly:

```
total      3,233 impressions @ 13.9    →  44,938.7 position-impressions
tablet     1,189 impressions @ 3.97    →   4,720.3
                                          ─────────
desktop + mobile = 3,233 − 1,189 = 2,044 impressions @ (44,938.7 − 4,720.3) / 2,044 = 19.7
```

**DERIVED: desktop and mobile together average position 19.7 — the middle of page two.** The
official site-wide figure is 13.9; 19.7 is what remains once the tablet segment is removed, and it
is the number that describes what a desktop or mobile searcher sees.

Two consequences, and they set the priorities:

1. **DERIVED: non-tablet CTR is 3 / 2,044 = 0.147%**, against the official 0.09% site-wide. At
   position ~20 that is low but unremarkable — page two earns very little by design. On this
   evidence the pressing problem is **ranking position, not click-through**, so rewriting titles
   and descriptions across the corpus would be optimising the wrong variable.
2. **Tablet is 36.8% of impressions at position 3.97 with zero clicks.** That is a large share at
   a position profile very different from the other devices.

   ⚠️ **No claim is made here about what the tablet traffic is.** It has not been established
   whether it is ordinary users, a particular query set, a particular country, a search surface,
   or something else, and the summary figures cannot settle it. Calling it artificial, automated
   or fake would be an assertion the data does not support. What *can* be said from the arithmetic
   is narrow: the tablet segment ranks far better and converts far worse than the rest, which
   means it is a **different population of queries** rather than the same queries behaving
   differently on a different device.

Because most of the good-position, zero-click volume sits inside that segment, CTR work aimed at
those positions should wait until the Queries × Device export says what the segment actually is.

## High-priority pages, as reported

| Page | Impressions | Position | Clicks | What was found |
|---|---|---|---|---|
| /ticker/AXXA | 159 | 5.34 | 0 | EXXE Group, an OTC shell. **Now `noindex`** under the thin-ticker rule shipped before this export. These impressions are gone by design and will not recur. |
| /ticker/BH-A | 104 | 4.66 | 0 | Biglari Holdings Class A. Three real defects, all now fixed or recorded — see below. |
| /ticker/RTX | 68 | 8.29 | 1 | 1.5% CTR at position 8.3 is **normal for that position**. Not a defect. |
| /ticker/XLE | 60 | 10.30 | 0 | Bottom of page one. A ranking position, not a snippet problem. |
| /ticker/RKLB | 44 | 8.43 | 0 | As above. |
| /ticker/NIO | 39 | 7.79 | 0 | As above. |

## High-priority queries, as reported

| Query | Impressions | Position | Clicks | Read |
|---|---|---|---|---|
| biglari holdings | 101 | 3.52 | 0 | Company-name query landing on the Class A page. The genuine CTR failure in this export. |
| asx | 38 | 1.26 | 0 | Our page is ASE Technology Holding (NYSE). Searchers almost certainly want the Australian Securities Exchange. **Zero clicks is the correct outcome** — this is unqualified international demand and must not be optimised for. |
| xle | 35 | 8.09 | 0 | Page-one bottom. |
| pcy | 27 | 4.22 | 0 | Invesco Emerging Markets Sovereign Debt ETF. |
| rklb stock | 25 | 7.44 | 0 | Page-one bottom. |

All five are **non-branded**. No branded query appears, which is expected: the site has no brand
demand yet, so effectively 100% of this traffic is cold discovery.

## Segmentation still missing

The export supplied summary figures, not the CSVs, so three of the splits requested could only be
partly done. To complete the baseline, pull from Search Console → Performance → Search results,
**Date range 2026-11-28 to 2026-12-01**, and export:

1. **Queries × Device** — the one that resolves the tablet block. If tablet queries match
   desktop's, it is a measurement artifact; if they are a distinct set, it is a surface or
   geography effect.
2. **Pages × Device** — whether the 1,189 tablet impressions concentrate on a handful of URLs.
3. **Countries** — splits domestic from international. Expect "asx" to be Australian.
4. **Search appearance** — confirms whether any of this is a rich result rather than a blue link.

## Open question: the tablet segment

**OFFICIAL: 1,189 impressions, position 3.97, zero clicks — 36.8% of all impressions.**

**The cause is not established and must not be asserted.** Nothing has been ruled out. In
particular, do not describe this traffic as artificial, automated, bot or fake: no evidence
collected so far distinguishes those from an ordinary audience on a surface we have not
identified, and a wrong characterisation here would send the next round of work in the wrong
direction.

One site-side explanation can be set aside on mechanism rather than on evidence: a device-specific
rendering fault cannot produce it, because click-through is decided on the results page before any
visit, so nothing we serve reaches that decision.

**The single export that resolves it is Queries × Device.** If the tablet queries match desktop's,
the segment is a reporting or attribution effect; if they are a distinct set, it is a surface or
geography effect and the queries themselves will say which. Pull that before forming a theory.

## Comparing the next export against this one

Compare in this order. The first two matter; the third is the one that will look best and mean
least.

1. **Clicks, and non-tablet clicks separately.** The goal is qualified clicks and the ad
   impressions and revenue behind them, not impressions.
2. **Desktop + mobile average position**, decomposed as above. This, not the headline figure, is
   what human searchers see. Baseline: **19.7**.
3. Impressions. Easy to grow and worth little on its own.

Also check: whether any research hub has entered the Pages report at all, and whether the number
of ticker URLs receiving impressions has moved from **607**.

## ⚠️ Why the next export is not a clean comparison

- The export **ends 1 December**. Everything deployed on 2 and 3 December — the ticker-template
  CLS fix, the server-rendered research expansion — is invisible to it.
- **AXXA and roughly 7,900 other thin ticker URLs were removed from the sitemap and set to
  `noindex`** before this window. The sitemap went from 19,791 ticker URLs to 11,845. Impressions
  will fall as those drop out, and that fall is the rule working, not a regression. Judge the next
  export on clicks and on non-tablet position, not on impression volume.
- Indexing is recent. Hub pages are indexable, carry real rows, and are linked from every one of
  the 11,845 ticker pages — nothing technical is holding them back. They are new and competing for
  head terms. That is a time-and-authority problem, not a bug to fix.

## What was changed in response to this export

Deliberately small. Four days of data does not justify touching 11,845 pages.

1. **A market capitalisation is withheld where the page's own 13F total disproves the share count
   it rests on.** Found by auditing the ranking pages: /ticker/BH published a $74.95M
   capitalisation on 206,864 shares outstanding while reporting that 113 institutions hold
   2,073,044 shares worth $708.63M. /ticker/MA reports 122,530,193 shares outstanding against
   897,221,132 held. The ratio keeps being published with both of its inputs and its existing
   "not a verified ownership share" note; only the single figure with no visible inputs is
   withheld, and the page says why.
2. **Descriptions shorter than 90 characters now name the price history the page holds.** BH-A's
   was 48 characters — "Biglari Holdings Inc. (BH-A). Latest SEC filings." — on a page ranking
   4.66. Pages already carrying a venue clause measure 98+ and are untouched.

## What was found and deliberately not changed

- **Share-class URLs resolving under two spellings — RESOLVED, see below.**
- **No share class carries identity data.** BH-A, BRK-A, BRK-B, HEI-A, LEN-B, CWEN-A, GEF-B,
  BIO-B, UHAL-B, MOG-A, MOG-B, CRD-A — none has a `screener_stocks` row, so none has an exchange,
  sector, industry or market cap. This is what makes their descriptions degenerate. Partly
  mitigated by the consolidation below (the canonical dotted spelling does have a row); the
  remaining gap is data, not code.
- **Share-class labelling in titles was considered and rejected.** Naming BH-A as "Class A" would
  help disambiguate it from BH in the results page, but the symbol alone cannot distinguish a
  common share class from a preferred line: PBR.A, GNT.B and OPP.A are preferred series, not
  Class A/B common. Labelling a preferred as a share class is a financial misstatement, so nothing
  is inferred from the suffix.
- **"asx" at position 1.26.** Unqualified international demand for a different institution.
  Optimising for it would buy impressions that cannot convert.

---

## Follow-up, 2026-12-04: the duplicate share-class URLs are resolved

Shipped as `564ca09c` (consolidation) then `5c3273c9` (redirect), deliberately in that order.

**19 verified alias pairs, 1 left alone.** Classification came from three authorities that had to
agree, never from the spelling: the venues' own symbol directory (`nasdaqtrader:symdir`), CUSIP,
and price agreement on overlapping sessions. Every dotted spelling is a listed security with a
CUSIP; no hyphen spelling appears in any symbol directory or resolves to a CUSIP. Across the six
pairs holding candles under both spellings — 2,395 overlapping sessions — there were **zero**
disagreeing closes.

PHXE-P / PHXE.P is **UNPROVEN** and untouched: no symbol directory under either spelling, no CUSIP
on either side, no price history to compare. Unproven is a verdict, not a gap.

**The earlier note in this file said the two spellings carried different closing prices.** That was
accurate as observed and imprecise as diagnosis: the two series agree exactly where they overlap,
and the difference seen on 2026-12-03 was staleness — the dotted series started later and was
briefly a row behind. The research split was real; the price disagreement was a symptom of it.

What this does and does not change for search:

- The duplicate is gone: one indexable URL per security, 308 from the other, and the sitemap
  advertises 11,841 ticker URLs with **zero** alias spellings.
- `/ticker/BH-A` — 104 impressions at position 4.66, the second-highest page in this baseline —
  now 308s to `/ticker/BH.A`. **Expect its impressions to migrate, not vanish.** Judge the pair
  together in the next export; a drop on BH-A alone is the redirect working.
- No ranking improvement should be expected from this. It is a correctness and duplication fix.

