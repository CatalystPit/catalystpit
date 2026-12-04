# Search Console baseline — 28 November to 1 December 2026

The first real Google Search Console export for catalystpit.com. Every later export is compared
against this file. Nothing in it is modelled, estimated or inferred from keyword tools: where a
figure is derived rather than reported, it says so and shows the arithmetic.

## The reported numbers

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

## ⚠️ The headline average position is an artifact — read this before acting on anything

Average position is impression-weighted, so the device split can be decomposed exactly:

```
total      3,233 impressions @ 13.9    →  44,938.7 position-impressions
tablet     1,189 impressions @ 3.97    →   4,720.3
                                          ─────────
desktop + mobile = 3,233 − 1,189 = 2,044 impressions @ (44,938.7 − 4,720.3) / 2,044 = 19.7
```

**Desktop and mobile searchers see us at average position 19.7 — the middle of page two.**
Tablet averages 3.97 and produced zero clicks from 1,189 impressions.

Two consequences, and they set the whole strategy:

1. **The real CTR is 3 / 2,044 = 0.147%, not 0.09%.** At position ~20 that is low but ordinary —
   page two earns almost nothing by design. The site does not have a click-through problem that
   titles and descriptions can fix. It has a position problem.
2. **Tablet is 36.8% of all impressions.** For a finance site, tablet is normally 2–4%. A block
   this large, at a position profile four times better than every other device, producing zero
   clicks across 1,189 impressions, is not an ordinary human population. Its cause is **not
   established** — see the open question below. It is also where most of the "high position, zero
   clicks" mystery lives, which means those pages are probably not being seen by the people the
   position implies.

Do not chase CTR on the good positions until the tablet block is explained. They may be the same
number.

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

## Open question: the tablet block

**1,189 impressions, position 3.97, zero clicks, 36.8% of all impressions. Cause not established.**

What is ruled out: nothing yet. What the data alone supports is that the tablet population ranks
far better and converts far worse than every other device, which is a different query set rather
than the same queries behaving differently.

No site-side cause was found. A device-specific rendering fault could not produce this: CTR is
decided on the results page, before any visit, so nothing we serve affects it.

Do not assume a cause. Pull Queries × Device first.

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

- **Share-class URLs resolve under two spellings.** `/ticker/BRK.B` and `/ticker/BRK-B` are both
  HTTP 200, both self-canonical, both indexable, and they carry **different data and different
  closing prices** ($575.96 against $574.46 on the same day). The same split affects BH-A/BH.A,
  HEI-A/HEI.A, LEN-B/LEN.B and others; indexability flips between spellings (BRK.A is indexed,
  BRK-A is not). Only 4 sitemap entries are affected today, but any dual-class symbol is reachable
  both ways. **Not fixed here** because every available fix is wrong in a different way: either
  direction of redirect consolidates onto whichever page happens to hold less data, and the
  correct fix — reading both spellings' rows under one canonical symbol — is a data-layer change
  that cannot be verified from this environment, which has no database credentials.
- **No share class carries identity data.** BH-A, BRK-A, BRK-B, HEI-A, LEN-B, CWEN-A, GEF-B,
  BIO-B, UHAL-B, MOG-A, MOG-B, CRD-A — all have no exchange, sector, industry or market cap,
  because none has a `screener_stocks` row. This is what makes their descriptions degenerate. The
  fix is data, not code.
- **Share-class labelling in titles was considered and rejected.** Naming BH-A as "Class A" would
  help disambiguate it from BH in the results page, but the symbol alone cannot distinguish a
  common share class from a preferred line: PBR.A, GNT.B and OPP.A are preferred series, not
  Class A/B common. Labelling a preferred as a share class is a financial misstatement, so nothing
  is inferred from the suffix.
- **"asx" at position 1.26.** Unqualified international demand for a different institution.
  Optimising for it would buy impressions that cannot convert.
