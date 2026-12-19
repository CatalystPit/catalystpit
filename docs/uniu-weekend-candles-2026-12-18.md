# UNIU — scoped twice, and the second scoping overturned the first

Written 2026-12-18. **Revised 2026-12-19 after the owner's instruction to "verify their meaning"
before deleting or filtering anything. Verifying it broke three claims in the first version of this
document, including the one the whole thing was built on.**

The first version said UNIU was a NAV-priced fund that does not trade on an exchange, and concluded
that its weekend bars were a vendor artifact on a non-traded instrument. **That premise is wrong.**

---

## 1. Every claim this document has made, and which survived

| Claim | Version | Status |
|---|---|---|
| "~20 bogus rows since at least 2026-09-26" | 1st report | ❌ wrong — 264 bars from **2026-03-18**, 73 on weekends |
| "one bogus bar every Saturday and Sunday" | 1st report | ❌ wrong — both days, not weekly |
| "a NAV-style mark on a non-exchange-traded fund" | 1st doc | ❌ **wrong — UNIU is listed on the NYSE** |
| "weekend pricing is not a property of its security type" | 1st doc | ✅ holds, but for a different reason |
| "the volume figures are not share counts" | 1st doc | ✅ holds |
| "48 of 276,993 rows are fractional, essentially all UNIU's" | 1st doc | ❌ **wrong — 1,208 symbols have fractional volume, AAPL among them** |
| "UNIU is the only symbol with a weekend bar" | 1st doc | ✅ holds — 1 of ~14,100 |

Two of those were measured over a 30-day window and reported as if they described the table. That is
the same error as the first report's row count, made a second time.

## 2. What UNIU actually is

RiverNorth announced the **RiverNorth Long Prime Unicorn Fund I, Inc. (UNIU)** in July 2026, paired
with a short counterpart **UNID**. Both are closed-end funds tracking the Prime Unicorn 30 Index,
**offered at $20.00 per share** with a 100-share minimum, and reported as trading **on the NYSE**.

So it is an exchange-listed closed-end fund, not a non-traded NAV vehicle. Its bars having real
intraday ranges — 261 of 264 have a genuine high/low spread — is consistent with that and
inconsistent with the first version of this document.

**The correct classification is CEF.** It is absent from `security_asset_type` because it is absent
from `nasdaqtraded.txt`, so `classifyFromName` was asked instead, and that function requires the
literal phrase "closed-end fund" — which the registrant name "RiverNorth Long Prime Unicorn Fund I,
Inc." does not contain. It returned null, correctly, by its own documented rule that a name with no
instrument word yields silence rather than a guess. 4,990 symbols in `screener_stocks` are in that
state. **The classifier is not the defect.**

## 3. ⚠️ THE SERIES WE HOLD CANNOT BE THIS FUND'S

This is the finding that replaces the first diagnosis, and it is a provenance question, not a
calendar one.

| | RiverNorth's UNIU | The series in `ticker_daily_candles` |
|---|---|---|
| Exists from | announced July 2026 | **first bar 2026-03-18** — four months earlier |
| Share price | **offered at $20.00** | ranges **$2.398 – $10.225**, never near $20 |
| Trading days | NYSE sessions | **73 weekend bars**, plus 2026-07-04 and 07-05 |
| Paired fund UNID | launched alongside it | **no bars at all** |

A series that began four months before the fund was announced, never trades within a factor of two
of its offering price, prints on Saturdays, Sundays and Independence Day, and has no counterpart for
the sibling fund, is not that fund's price history.

What it *is* remains unidentified. A UNIU crypto token was searched for and not found, so that
hypothesis is unsupported rather than confirmed. The honest statement is that **the prices and the
company name reach this row from two different sources with nothing checking they describe the same
instrument** — `company` comes from SEC's ticker file via `security_identity`, the bars come from the
market-data vendor, and the only thing joining them is the four characters `UNIU`.

That is the same failure class as the Form 4 note in `/api/refresh`: *"a well-formed symbol can still
belong to somebody else."*

## 4. What is reaching users

`screener_stocks` carries a full technical profile for UNIU, rebuilt nightly
(`updated_at 2026-12-18T08:30:11Z`):

```
price 3.84   rsi14 33.73   atr14 0.3316   volatility 77.22
candlestick "Hammer"   pattern "Channel Down"
company "RiverNorth Long Prime Unicorn Fund I, Inc."
```

RSI, ATR, a candlestick name and a chart pattern, computed over a series whose subject is unknown,
printed beside the name of a fund it probably does not describe. UNIU is in `screener_stocks` but
**not** in `screener_meta` (0 rows), which is itself a sign it never passed through the tradeable
universe the rest of the pipeline uses.

Impact is bounded: every aggregate reader is session-quorum gated, so 264 rows on one symbol never
moved a total. The exposure is the ticker page and the screener row for UNIU itself.

## 5. ⚠️ WHAT MUST NOT BE BUILT, AND WHY IT CHANGED

**Still not a calendar filter.** Dropping Saturday and Sunday would leave a series that still begins
before the fund existed and still trades at a fifth of its offer price. It would make the row look
correct without making it correct, which is worse than leaving it visibly odd.

**And not the indicator suppression as first scoped, either.** The first version proposed suppressing
derived technicals "where the series cannot support them", on the theory that these were NAV marks
with no intraday range. They have an intraday range. A gate built on that premise would not fire.

**Nor a gate on the missing asset type.** 4,990 symbols have no classification, most of them
legitimately — gating technicals on a known equity type would blank thousands of real stocks to fix
one row.

## 6. The correction, as scoped — an owner decision, nothing built

Ordered, narrowest first:

1. **Decide what the series is.** This is the only question that matters and it is a provenance
   question about the market-data vendor, which standing instructions put off-limits without
   approval. The cheapest test: ask the vendor's ticker-details endpoint what IT thinks UNIU is, and
   compare to SEC's registrant. If they disagree, the join is wrong and so are ~4,990 others
   potentially.
2. **If the series is not this fund's: the row leaves, it is not patched.** Deleting bars is
   warranted here in a way no calendar filter ever was — but only once step 1 answers, and only with
   the owner's say-so.
3. **If the series IS this fund's** (which the evidence above argues against): classify it CEF, and
   suppress candlestick and pattern, which are claims about intraday trading that a weekend bar
   contradicts. The bars themselves stay.
4. **Independently of UNIU: one symbol in ~14,100 has a weekend bar at all.** That is a cheap,
   general integrity check worth having as an assertion, because it fires on exactly this shape of
   contamination and nothing else.

**Explicitly not doing:** adding a trading-day test to `src/lib/market/eod-append.mjs:152`. That line
filters `String(b.time).slice(0, 10) <= through` and is correct for what it is asked to do. A
calendar gate there would apply to ~14,100 symbols to address one, and would discard genuine weekend
data the first time a weekend-trading instrument is added.

## 7. Verification trail

```sql
-- every symbol holding a weekend bar, all time
select ticker, count(*), min(date), max(date) from ticker_daily_candles
 where extract(dow from date) in (0,6) group by 1 order by 2 desc;
-- -> UNIU, 73, 2026-03-21, 2026-12-13.  One row returned.

-- ⚠️ THE CLAIM THIS REFUTED, which the first version of this document asserted
select count(distinct ticker) from ticker_daily_candles where volume <> floor(volume);
-- -> 1208, including AAPL (8,416 fractional bars) and NVDA (2,168).
--    Fractional volume is a property of the vendor's whole feed, NOT a UNIU tell.

-- intraday range: the premise the first version got wrong
select count(*) filter (where open=high and high=low and low=close), count(*)
  from ticker_daily_candles where ticker = 'UNIU';
-- -> 3 of 264 flat.  These are not NAV marks.

-- the sibling fund
select count(*) from ticker_daily_candles where ticker = 'UNID';   -- -> 0
```

Nothing was written, deleted or scheduled. No cron was changed. The EOD pipeline is healthy and was
not touched.
