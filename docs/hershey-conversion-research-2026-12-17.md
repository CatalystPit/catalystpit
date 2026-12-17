# Research story 2 — The Hershey trust topped up its sellable stock

**Status: VERIFIED, NOT PUBLISHED.** `scripts/verify-hershey-conversion.mjs` — 10/10 PASS, 2026-12-17.
Nothing here has been posted or sent.

---

## The finding

The Milton Hershey School Trust has been selling Hershey (HSY) common stock at **exactly 10,000
shares per NYSE session**. By **11 December 2026** the balance it reports on its own Form 4 lines had
fallen to **176,119 shares** — about **18 sessions** of selling at its own rate.

On **14 December 2026** the trust converted **2,000,000 shares of Class B Common Stock into 2,000,000
shares of Common Stock**, share for share. Its reported common balance went to **2,176,119**. It
resumed selling 10,000 shares the same day, and again on 15 and 16 December.

`2,000,000 ÷ 10,000 = 200 sessions` of capacity at the current rate.

## Why it is a story

The first Hershey finding was that the selling is metronomic — 189 sale dates, 189 scheduled
sessions, 10,000 shares every time. This one shows the **mechanism behind it**: the programme was
roughly three weeks from running out of sellable common stock, and the trust refilled the tank from
its Class B holding rather than pausing.

That is visible only if you read the balance the filer reports on each line, which is why nobody
covers it. The sale filings and the conversion filing are separate documents; the connection is the
running balance.

## Every number, and where it comes from

| Fact | Value | Source |
|---|---|---|
| Common balance reported 11 Dec | 176,119 | last line, accession `0000950142-26-003272` |
| Conversion date | 2026-12-14 | `0000950142-26-003293`, accepted 2026-12-15 18:05:07 ET |
| Class B converted | 2,000,000 (disposed) | derivative leg, SEC XML |
| Common received | 2,000,000 (acquired) | non-derivative leg, code **C** |
| Common balance after | 2,176,119 | conversion line |
| Class B still held | 52,612,012 | derivative leg, SEC XML |
| Sales since | 10,000 on 14, 15 and 16 Dec | `0000950142-26-003303` |

Arithmetic check: `176,119 + 2,000,000 = 2,176,119`. Exact, no rounding.

The filer's own footnote: *"On December 14, 2026, the Reporting Person converted 2,000,000 shares of
Class B Common Stock, $1.00 par value, of The Hershey Company, into 2,000,000 shares of Common
Stock, $1.00 par value."* Class B is *"convertible share-for-share into common stock … at any time,
and without payment other than for the fact of conversion. There is no expiration date."*

## What this story may NOT say

- **Not a forecast.** "200 sessions of capacity" is division, not a plan. The trust has disclosed no
  future volume, and the Rule 10b5-1 checkbox is not such a disclosure.
- **Nothing about HSY stock.** No view, no implication, no "what it means for shareholders".
- **No governance narrative.** Class B carries enhanced voting rights and 2,000,000 of 52,612,012 is
  3.7% of the remaining B stake, but we have not researched Hershey's voting structure to the
  standard needed to write about control, so we do not write about control.
- **Not "the trust is dumping".** It is a share-for-share conversion of stock it already owned.

## Data defect this surfaced — report, do not bury

Our database stored **one of the filing's two legs**. The Class B derivative leg is absent, because
the inline Form 4 parser in `/api/refresh/route.js` drops derivative rows while `lib/form4.mjs` (used
by the repair and reconcile paths) keeps them.

Measured 2026-12-17:

- **194 of 207** code-C conversion filings since 2026-11-01 hold **no derivative leg at all**. Every
  one came from the live ingest path.
- `acquired_disposed` is **NULL on 33,365 of 35,682** rows since 2026-11-01.
- Derivative rows stored since 2026-11-01: live ingest **297**, repair/reconcile **1,007**.

The daily-index reconciler **cannot heal this**: it recovers submissions we do not hold, and these
submissions *are* held — the same "present but incomplete" shape as the `codes=P,S` days, which is
exactly what `--refetch-held` was written for.

**Recommended next integrity task:** route `/api/refresh` through `lib/form4.mjs` + `form4-write.mjs`
so one parser serves every path, then `--refetch-held` the affected C filings. Not done — it changes
the live ingest path and is the owner's call.
