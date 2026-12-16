# Form 4 range repair — 2026-07-20:2026-08-05,2026-08-24:2026-08-31

Run 2026-12-16T01:52:33.217Z

| day | EDGAR subs | already held | recovered | rows written | amendments / superseded | rejected | quarantined | gaps left | verified |
|---|---:|---:|---:|---:|---:|---:|---:|---:|:--:|
| 2026-07-20 | 312 | 310 | **0** | 0 | 0 / 0 | 0 | 0 | 0 | ✓ |
| 2026-07-21 | 250 | 91 | **146** | 253 | 16 / 33 | 0 | 0 | 9 | **✗** |
| 2026-07-22 | 267 | 82 | **171** | 311 | 4 / 7 | 0 | 0 | 1 | ✓ |
| 2026-07-23 | 271 | 77 | **176** | 292 | 6 / 1 | 0 | 1 | 2 | **✗** |
| 2026-07-24 | 315 | 84 | **190** | 298 | 4 / 1 | 27 | 1 | 27 | ✓ |
| 2026-07-27 | 283 | 89 | **179** | 308 | 1 / 1 | 1 | 0 | 1 | ✓ |
| 2026-07-28 | 429 | 96 | **305** | 559 | 9 / 0 | 12 | 0 | 10 | **✗** |
| 2026-07-29 | 346 | 146 | **188** | 369 | 3 / 2 | 0 | 1 | 7 | **✗** |
| 2026-07-30 | 366 | 130 | **219** | 382 | 3 / 2 | 0 | 0 | 1 | **✗** |
| 2026-07-31 | 345 | 152 | **183** | 462 | 5 / 1 | 0 | 0 | 7 | **✗** |
| 2026-08-03 | 559 | 162 | **388** | 722 | 8 / 1 | 2 | 4 | 4 | **✗** |
| 2026-08-04 | 930 | 268 | **643** | 1142 | 1 / 8 | 0 | 2 | 6 | ✓ |
| 2026-08-05 | 741 | 358 | **320** | 456 | 12 / 2 | 4 | 1 | 51 | **✗** |
| 2026-08-24 | 671 | 330 | **326** | 530 | 12 / 1 | 0 | 2 | 7 | **✗** |
| 2026-08-25 | 518 | 238 | **271** | 706 | 17 / 3 | 0 | 2 | 1 | ✓ |
| 2026-08-26 | 481 | 262 | **198** | 481 | 11 / 12 | 17 | 3 | 15 | **✗** |
| 2026-08-27 | 442 | 199 | **237** | 582 | 9 / 7 | 0 | 1 | 2 | **✗** |
| 2026-08-28 | 394 | 190 | **181** | 322 | 6 / 2 | 28 | 3 | 20 | **✗** |
| 2026-08-31 | 384 | 194 | **187** | 425 | 2 / 0 | 0 | 1 | 1 | **✗** |
| **total** | **8304** | **3458** | **4508** | **8600** | **129 / 84** | **91** | **22** | **172** | **6/19** |

**Recovered coverage:** 3458 of 8304 submissions held before
(41.6%) → 7966 after
(95.9%).

**Remaining exceptions, as the filings themselves explain them:**

- none

⚠️ Coverage is **not** 100% and is not claimed to be. A submission with no usable issuer symbol or
no reportable transaction rows is correctly absent, not lost. Fidelity is **sampled** (--n=6 per
day), not exhaustive.

⚠️ 5 filing(s) could not be fetched — re-run those days.

## Per-day verification output

### 2026-07-20

```
Form 4 day repair, 2026-07-20

  PASS  EDGAR published a Form 4 index for this day  — 312 distinct submissions
  stored 310 of 312 (99.4%), quarantined 5, neither 0
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

All checks passed. Fidelity is SAMPLED (6 of 310 stored submissions).
```

### 2026-07-21

```
Form 4 day repair, 2026-07-21

  PASS  EDGAR published a Form 4 index for this day  — 250 distinct submissions
  stored 237 of 250 (94.8%), quarantined 5, neither 9
       9  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
     MISMATCH 0001352573-26-000012
       SEC has, we lost      : M|2026-07-20|10132|66.47|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 5 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-07-22

```
Form 4 day repair, 2026-07-22

  PASS  EDGAR published a Form 4 index for this day  — 267 distinct submissions
  stored 253 of 267 (94.8%), quarantined 14, neither 1
       1  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

All checks passed. Fidelity is SAMPLED (6 of 253 stored submissions).
```

### 2026-07-23

```
Form 4 day repair, 2026-07-23

  PASS  EDGAR published a Form 4 index for this day  — 271 distinct submissions
  stored 253 of 271 (93.4%), quarantined 16, neither 2
       1  UNEXPLAINED — has storable rows
       1  no reportable rows
  FAIL  every submission we do not hold is explained by the filing itself
     MISMATCH 0001769628-26-000327
       SEC has, we lost      : C|2026-07-21|107692|0|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 5 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

2 CHECK(S) FAILED.
```

### 2026-07-24

```
Form 4 day repair, 2026-07-24

  PASS  EDGAR published a Form 4 index for this day  — 315 distinct submissions
  stored 274 of 315 (87.0%), quarantined 15, neither 27
       7  symbol "WLY, WLYB" not ingestable
      20  symbol "BFA, BFB" not ingestable
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

All checks passed. Fidelity is SAMPLED (6 of 274 stored submissions).
```

### 2026-07-27

```
Form 4 day repair, 2026-07-27

  PASS  EDGAR published a Form 4 index for this day  — 283 distinct submissions
  stored 268 of 283 (94.7%), quarantined 16, neither 1
       1  symbol "SMX; SMXWW" not ingestable
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

All checks passed. Fidelity is SAMPLED (6 of 268 stored submissions).
```

### 2026-07-28

```
Form 4 day repair, 2026-07-28

  PASS  EDGAR published a Form 4 index for this day  — 429 distinct submissions
  stored 401 of 429 (93.5%), quarantined 18, neither 10
       1  symbol "BIO BIO.B" not ingestable
       2  no reportable rows
       1  UNEXPLAINED — has storable rows
       6  symbol "1314152" not ingestable
  FAIL  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-07-29

```
Form 4 day repair, 2026-07-29

  PASS  EDGAR published a Form 4 index for this day  — 346 distinct submissions
  stored 334 of 346 (96.5%), quarantined 5, neither 7
       6  no reportable rows
       1  UNEXPLAINED — has storable rows
  FAIL  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-07-30

```
Form 4 day repair, 2026-07-30

  PASS  EDGAR published a Form 4 index for this day  — 366 distinct submissions
  stored 349 of 366 (95.4%), quarantined 17, neither 1
       1  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
     MISMATCH 0001193125-26-326111
       SEC has, we lost      : M|2026-07-28|5000|15.51|false  M|2026-07-28|5000|15.6|false
     MISMATCH 0001335761-26-000013
       SEC has, we lost      : F|2026-07-28|23099|550.81|false  M|2026-07-28|10905|165.41|false  M|2026-07-28|23206|197.87|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 4 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-07-31

```
Form 4 day repair, 2026-07-31

  PASS  EDGAR published a Form 4 index for this day  — 345 distinct submissions
  stored 335 of 345 (97.1%), quarantined 6, neither 7
       6  no reportable rows
       1  UNEXPLAINED — has storable rows
  FAIL  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-08-03

```
Form 4 day repair, 2026-08-03

  PASS  EDGAR published a Form 4 index for this day  — 559 distinct submissions
  stored 550 of 559 (98.4%), quarantined 11, neither 4
       2  no reportable rows
       1  symbol "NYSE:XYF" not ingestable
       1  symbol "NYSE: XYF" not ingestable
  PASS  every submission we do not hold is explained by the filing itself
     MISMATCH 0001437749-26-025491
       SEC has, we lost      : M|2026-07-30|1822|15.06|false  M|2026-07-31|20678|15.06|false
     MISMATCH 0001628280-26-052031
       SEC has, we lost      : M|2026-08-03|2500|1.01|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 4 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-08-04

```
Form 4 day repair, 2026-08-04

  PASS  EDGAR published a Form 4 index for this day  — 930 distinct submissions
  stored 911 of 930 (98.0%), quarantined 15, neither 6
       6  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

All checks passed. Fidelity is SAMPLED (6 of 911 stored submissions).
```

### 2026-08-05

```
Form 4 day repair, 2026-08-05

  PASS  EDGAR published a Form 4 index for this day  — 741 distinct submissions
  stored 678 of 741 (91.5%), quarantined 19, neither 51
      40  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
     MISMATCH 0001193125-26-335002
       SEC has, we lost      : M|2026-08-03|27000|5.2|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 5 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  FAIL  every amended original on this day is marked superseded  — 2 unmarked

2 CHECK(S) FAILED.
```

### 2026-08-24

```
Form 4 day repair, 2026-08-24

  PASS  EDGAR published a Form 4 index for this day  — 671 distinct submissions
  stored 656 of 671 (97.8%), quarantined 12, neither 7
       7  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
     MISMATCH 0001628280-26-058695
       SEC has, we lost      : A|2026-08-20|362068|0|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 5 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-08-25

```
Form 4 day repair, 2026-08-25

  PASS  EDGAR published a Form 4 index for this day  — 518 distinct submissions
  stored 509 of 518 (98.3%), quarantined 8, neither 1
       1  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

All checks passed. Fidelity is SAMPLED (6 of 509 stored submissions).
```

### 2026-08-26

```
Form 4 day repair, 2026-08-26

  PASS  EDGAR published a Form 4 index for this day  — 481 distinct submissions
  stored 460 of 481 (95.6%), quarantined 7, neither 15
       7  no reportable rows
       1  symbol "ASX:LNW" not ingestable
       6  symbol "1314152" not ingestable
       1  symbol "NYSE: VTEX" not ingestable
  PASS  every submission we do not hold is explained by the filing itself
     MISMATCH 0001193125-26-368713
       SEC has, we lost      : C|2026-08-24|571237|0|false  J|2026-08-25|571237|0|false
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  FAIL  no sampled submission contradicts the SEC original  — 5 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-08-27

```
Form 4 day repair, 2026-08-27

  PASS  EDGAR published a Form 4 index for this day  — 442 distinct submissions
  stored 436 of 442 (98.6%), quarantined 5, neither 2
       2  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  FAIL  every amended original on this day is marked superseded  — 3 unmarked

1 CHECK(S) FAILED.
```

### 2026-08-28

```
Form 4 day repair, 2026-08-28

  PASS  EDGAR published a Form 4 index for this day  — 394 distinct submissions
  stored 371 of 394 (94.2%), quarantined 5, neither 20
      13  symbol "(SIRI)" not ingestable
       3  no reportable rows
       3  symbol "NYSE: VTEX" not ingestable
       1  UNEXPLAINED — has storable rows
  FAIL  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  PASS  every amended original on this day is marked superseded  — 0 unmarked

1 CHECK(S) FAILED.
```

### 2026-08-31

```
Form 4 day repair, 2026-08-31

  PASS  EDGAR published a Form 4 index for this day  — 384 distinct submissions
  stored 381 of 384 (99.2%), quarantined 3, neither 1
       1  no reportable rows
  PASS  every submission we do not hold is explained by the filing itself
  PASS  sampled submissions re-read from sec.gov  — 6 of 6 requested
  PASS  no sampled submission contradicts the SEC original  — 6 of 6 clean
  PASS  no duplicated transactions on this filing_date  — none
  FAIL  every amended original on this day is marked superseded  — 2 unmarked

1 CHECK(S) FAILED.
```
