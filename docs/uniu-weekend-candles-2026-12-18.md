# UNIU weekend candles — scoped, not yet corrected

Written 2026-12-18, after the owner asked for this to be recorded as a targeted data-quality
correction with the instruction: **"Confirm its security type and applicable trading calendar before
filtering. Preserve legitimate weekend bars for instruments that trade on weekends."**

That instruction was the right one, and following it changed the conclusion. **The calendar filter I
proposed must not be built.** It would have been the wrong fix for the wrong diagnosis, and the two
figures I reported alongside it were both wrong.

---

## 1. What I reported, and what is actually true

| | Reported earlier today | Measured |
|---|---|---|
| Rows affected | "~20 bogus rows" | **73 rows** |
| Earliest | "at least 2026-09-26" | **2026-03-21** |
| Pattern | "one bogus bar every Saturday and Sunday" | Both days, but **not weekly** — 73 rows across ~39 weekends |
| Characterisation | a weekend bar bleeding into an equity's history | a **NAV-style mark on a non-exchange-traded fund** |

The row count and the start date came from a short sample window, stated as if it were the whole
table. The characterisation was a guess dressed as a finding.

## 2. Security type: confirmed, and it is not a stock

```
security_identity:  UNIU  "RiverNorth Long Prime Unicorn Fund I, Inc."  source = sec_ticker
screener_stocks:    company = "RiverNorth Long Prime Unicorn Fund I, Inc."
                    asset_type = NULL
                    exchange   = NULL
```

UNIU is a **registered fund holding pre-IPO ("unicorn") positions**, not listed common stock. Its
symbol reached us from SEC's ticker file, which is why we have a name and nothing else: **we hold no
asset type and no exchange for it at all.** Both columns are NULL, so no part of this codebase can
currently tell a fund of this kind apart from an operating company.

That NULL is the actual defect. Everything below is a symptom of it.

## 3. Trading calendar: the weekend rows are NOT a property of its security type

This is the assertion that had to be checked before any filter, and it fails.

If weekend pricing followed from "prices by NAV rather than by trade", the other NAV-priced funds in
the same table would show it too. They do not:

| Symbol | Name | Bars | Weekend bars |
|---|---|---|---|
| **UNIU** | RiverNorth Long Prime Unicorn Fund I, Inc. | 264 | **73** |
| ABNFX | Bond Fund of America Class F-2 | 1,245 | 0 |
| ACMVX | Mid Cap Value Fund Investor Class | 1,270 | 0 |
| AEF | abrdn Emerging Markets ex-China Fund, Inc. | 2,254 | 0 |
| ACP | abrdn Income Credit Strategies Fund | 1,302 | 0 |
| ADX | Adams Diversified Equity Fund, Inc. | 328 | 0 |
| *(10 more funds sampled)* | | | 0 |

**UNIU is the only symbol in `ticker_daily_candles` with a weekend row. Not the only fund — the only
symbol.** 73 weekend rows in the table; all 73 are UNIU's.

So these are not legitimate weekend bars for a weekend-trading instrument, and they are not a general
property of funds. They are a vendor artifact on exactly one symbol.

## 4. Why a trading-calendar filter is still the wrong correction

Two reasons, either one sufficient.

**It would not be a narrow filter.** UNIU's weekday coverage is just as irregular as its weekend
coverage — 60 days to 2026-12-18:

```
Sun 7   Mon 8   Tue 6   Wed 9   Thu 6   Fri 8   Sat 5      (and gaps: no Tue 12-08, Thu 12-10,
                                                             Thu 12-17, Fri 12-18)
```

A seven-days-a-week symbol with holes on weekdays is not a symbol with a weekend bug. Dropping
Saturday and Sunday leaves 41 marks spread unevenly across the week and calls the result a daily
candle series.

**The volume figures are not share counts.** UNIU's volume is fractional — `5303.52`, `7116.16`,
`361.04`. In the last 30 days, 48 of 276,993 rows in the whole table have a fractional volume, and
essentially all of them are UNIU's. A share count cannot be fractional. Whatever this column holds for
UNIU, it is not shares traded, and a date filter does not touch it.

## 5. What is actually reaching users

`screener_stocks` carries a **complete technical profile** for UNIU, rebuilt nightly (`updated_at
2026-12-18T08:30:11Z`):

```
rsi14 33.73   sma20 4.3857   sma50 5.7409   sma200 5.0535   atr14 0.3316
volatility 77.22   beta -0.0353   candlestick "Hammer"   pattern "Channel Down"
perf_3m -57.73   all_time_high -62.44
```

RSI, moving averages, ATR, a candlestick name and a chart pattern, all computed over a series that
mixes weekday marks, weekend marks and fractional volumes on a non-exchange-traded fund. **"Hammer"
is a statement about intraday trading that did not occur.**

Impact is small but not zero: every reader of this table is session-quorum gated, so 73 rows on one
symbol never moved an aggregate. The exposure is the **ticker page and the screener row for UNIU
itself**, which present fund NAV marks with the furniture of an equity.

## 6. The correction, as scoped — needs an owner decision, nothing is built

Not a calendar filter. The ordered options, narrowest first:

1. **Classify it.** Populate `asset_type` / `exchange` for SEC-ticker-sourced symbols that no exchange
   directory confirms. This is the root cause and it is shared with the share-class and exchange-
   directory work already open in the backlog. Nothing else can be decided cleanly before it.
2. **Decide whether UNIU belongs in an equities screener at all.** If it does not, it leaves the
   universe and items 3 and 4 become moot. This is the owner's call, not a code question.
3. **If it stays: suppress derived technicals where the series cannot support them** — pattern,
   candlestick, ATR, and the moving averages — rather than deleting source rows. The marks are what
   the vendor sent; the inferences drawn from them are ours, and ours are the wrong ones.
4. **Only then, if anything remains:** consider the 73 rows. Deleting vendor data is the last step,
   not the first, and on this evidence it may not be warranted at all.

**Explicitly not doing:** adding a trading-day test to `src/lib/market/eod-append.mjs:152`. That line
filters `String(b.time).slice(0, 10) <= through` and is correct for what it is asked to do. A
trading-calendar gate there would apply to all ~14,100 symbols to address 73 rows on one, and would
silently discard genuine weekend data the first time a weekend-trading instrument is added.

## 7. Verification trail

```sql
-- every symbol holding a weekend bar, all time
select ticker, count(*), min(date), max(date) from ticker_daily_candles
 where extract(dow from date) in (0,6) group by 1 order by 2 desc;
-- -> UNIU, 73, 2026-03-21, 2026-12-13.  One row returned.

-- fractional volume across the table
select count(*) filter (where volume <> floor(volume)), count(*)
  from ticker_daily_candles where date > current_date - 30;
-- -> 48 of 276,993
```

Nothing was written, deleted or scheduled. No cron was changed. The EOD pipeline itself is healthy and
was not touched: `ticker_daily_candles` held 14,098 rows for 2026-12-17 and the `eod-append` heartbeat
read status 200 with 0 consecutive failures at the time of this investigation.
