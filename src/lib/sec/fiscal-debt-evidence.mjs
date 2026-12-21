// Exact original filing evidence, issue #41. Do not infer missing components or carry a review into a new filing.
// 24 linkbase-verified scopes, 27 manually resolved periods; recorded source URLs and exact dollar amounts.
export const FISCAL_DEBT_EVIDENCE = [
  {
    "ticker": "PM",
    "cik": 1413329,
    "accn": "0001628280-26-005939",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 168000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 3533000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 3701000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1413329/000162828026005939/pm-20251231_htm.xml",
    "proofHash": "daf33caa6e43c79856deac8abf9204c6d9376cd2c179f48dc79490a1b1a714fa",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "IDXX",
    "cik": 874716,
    "accn": "0000874716-26-000038",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 398000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 74995000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 472995000,
    "source": "https://www.sec.gov/Archives/edgar/data/874716/000087471626000038/idxx-20251231_htm.xml",
    "proofHash": "f157814cec0db8051b2bb9e948a01735df2786355c1a988933625d426d4acc6a",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "IDXX",
    "cik": 874716,
    "accn": "0000874716-26-000038",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 250000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 167787000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 417787000,
    "source": "https://www.sec.gov/Archives/edgar/data/874716/000087471626000038/idxx-20251231_htm.xml",
    "proofHash": "f157814cec0db8051b2bb9e948a01735df2786355c1a988933625d426d4acc6a",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "ACMR",
    "cik": 1680062,
    "accn": "0001628280-26-013231",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 74041000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 35082000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 109123000,
    "source": "https://www.sec.gov/Archives/edgar/data/1680062/000162828026013231/R3.htm",
    "reason": "Distinct balance sheet short-term borrowings and current long-term borrowings (notes 8, 10)."
  },
  {
    "ticker": "ACMR",
    "cik": 1680062,
    "accn": "0001628280-26-013231",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 32814000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 44472000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 77286000,
    "source": "https://www.sec.gov/Archives/edgar/data/1680062/000162828026013231/R3.htm",
    "reason": "Distinct balance sheet short-term borrowings and current long-term borrowings (notes 8, 10)."
  },
  {
    "ticker": "AMCR",
    "cik": 1748790,
    "accn": "0001748790-26-000022",
    "end": "2026-06-30",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 135000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 15000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 150000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1748790/000174879026000022/amcr-20260630_htm.xml",
    "proofHash": "f10146c31f290c4ae7bb4243c02c562c998ce730b06d9982c97ab9eff6d354b8",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "AMCR",
    "cik": 1748790,
    "accn": "0001748790-26-000022",
    "end": "2025-06-30",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 116000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 141000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 257000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1748790/000174879026000022/amcr-20260630_htm.xml",
    "proofHash": "f10146c31f290c4ae7bb4243c02c562c998ce730b06d9982c97ab9eff6d354b8",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "FIS",
    "cik": 1136893,
    "accn": "0001136893-26-000013",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 2729000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 1284000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 4013000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1136893/000113689326000013/fis-20251231_htm.xml",
    "proofHash": "856cc244c093704a34074ca88dd030caf12d53e3dc19e69c4ac0a9215f97b9b6",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "AXON",
    "cik": 1069183,
    "accn": "0001628280-26-011360",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 80552000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 80552000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 80552000,
    "source": "https://www.sec.gov/Archives/edgar/data/1069183/000162828026011360/axon-20251231.htm",
    "reason": "One current net notes payable line; debt note less current portion is the same figure."
  },
  {
    "ticker": "AMAT",
    "cik": 6951,
    "accn": "0001628280-26-078645",
    "end": "2026-10-25",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 1299000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 1200000000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 1299000000,
    "source": "https://www.sec.gov/Archives/edgar/data/6951/000162828026078645/amat-20261025.htm",
    "reason": "Balance sheet short-term debt already includes current note maturity and commercial paper; Note 8 discloses 1200m gross current notes, $100m commercial paper, $5233m carrying noncurrent debt. Current and noncurrent face sum to $6532m, not $7732m."
  },
  {
    "ticker": "ASUR",
    "cik": 884144,
    "accn": "0001628280-26-012270",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 4344000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 4344000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 4344000,
    "source": "https://www.sec.gov/Archives/edgar/data/884144/000162828026012270/asur-20251231.htm",
    "reason": "Single current carrying notes payable line; gross 4834k less 490k debt issue costs; same debt note current portion."
  },
  {
    "ticker": "PAYX",
    "cik": 723531,
    "accn": "0001193125-26-307785",
    "end": "2025-05-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 18600000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 399800000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 418400000,
    "source": "https://www.sec.gov/Archives/edgar/data/723531/000119312526307785/payx-20260531.htm",
    "reason": "Separate current carrying debt and short-term debt on consolidated balance sheet."
  },
  {
    "ticker": "CVS",
    "cik": 64803,
    "accn": "0000064803-26-000010",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 2119000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 3624000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 5743000000,
    "source": "https://www.sec.gov/Archives/edgar/data/64803/000006480326000010/cvs-20251231_htm.xml",
    "proofHash": "9c7820499a9b181a15cd23941d0a4f94cb6a8e9cd9f9ec45069ed64560b98b5c",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "D",
    "cik": 715957,
    "accn": "0001193125-26-063120",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 2457000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 2409000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 4866000000,
    "source": "https://www.sec.gov/Archives/edgar/data/103682/000119312526063120/d-20251231.htm",
    "reason": "Same jointly filed accession; Dominion Energy consolidated balance sheet separately presents securities due within one year and short-term debt."
  },
  {
    "ticker": "D",
    "cik": 715957,
    "accn": "0001193125-26-063120",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 2500000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 1725000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 4225000000,
    "source": "https://www.sec.gov/Archives/edgar/data/103682/000119312526063120/d-20251231.htm",
    "reason": "Same jointly filed accession; Dominion Energy consolidated balance sheet separately presents securities due within one year and short-term debt."
  },
  {
    "ticker": "CPRI",
    "cik": 1530721,
    "accn": "0001530721-26-000047",
    "end": "2026-03-28",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 14000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 14000000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 14000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1530721/000153072126000047/cpri-20260328.htm",
    "reason": "Short-term financing program reported as single balance sheet short-term debt line; debt commitments table reports same amounts, distinct long-term debt."
  },
  {
    "ticker": "CPRI",
    "cik": 1530721,
    "accn": "0001530721-26-000047",
    "end": "2025-03-29",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 24000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 24000000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 24000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1530721/000153072126000047/cpri-20260328.htm",
    "reason": "Short-term financing program reported as single balance sheet short-term debt line; debt commitments table reports same amounts, distinct long-term debt."
  },
  {
    "ticker": "FE",
    "cik": 1031296,
    "accn": "0001031296-26-000046",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 325000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 723000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 1048000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1031296/000103129626000046/fe-20251231_htm.xml",
    "proofHash": "6bc940d924195c43f04c61e95888db58dfbf51651f504b45357b98415b09fa85",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "FE",
    "cik": 1031296,
    "accn": "0001031296-26-000046",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 550000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 977000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 1527000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1031296/000103129626000046/fe-20251231_htm.xml",
    "proofHash": "6bc940d924195c43f04c61e95888db58dfbf51651f504b45357b98415b09fa85",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "CURV",
    "cik": 1792781,
    "accn": "0001792781-26-000007",
    "end": "2026-01-31",
    "period": "closing",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 31020000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 16144000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 47164000,
    "source": "https://www.sec.gov/Archives/edgar/data/1792781/000179278126000007/thi-20260131_htm.xml",
    "proofHash": "e5fde59bb0ad5461e640769989a347bd139f5f29995aeebf558b3f2f0b35405e",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "GIS",
    "cik": 40704,
    "accn": "0001628280-26-046466",
    "end": "2026-05-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 68400000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 1053600000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 1122000000,
    "source": "https://www.sec.gov/Archives/edgar/data/40704/000162828026046466/gis-20260531_htm.xml",
    "proofHash": "336385e18bf863d12b0d1ef39b65bee869c9a78eb67e4c5bdf7dd86d80fb690b",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "GPRE",
    "cik": 1309402,
    "accn": "0001309402-26-000019",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 33584000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 3924000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 37508000,
    "source": "https://www.sec.gov/Archives/edgar/data/1309402/000130940226000019/gpre-20251231_htm.xml",
    "proofHash": "a29f432c9bfc8c737629cd80e5803a607e0edc9d41d3f75e556d1deb4add506d",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "DCI",
    "cik": 29644,
    "accn": "0000029644-26-000085",
    "end": "2025-07-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 31200000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 6700000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 37900000,
    "source": "https://www.sec.gov/Archives/edgar/data/29644/000002964426000085/dci-20260731_htm.xml",
    "proofHash": "0c6b0fad4acb110669265533af3a4c5b922b3a2f6672bb32da6bb18e0b999586",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "HD",
    "cik": 354950,
    "accn": "0001628280-26-019436",
    "end": "2026-02-01",
    "period": "closing",
    "short": {
      "tag": "CommercialPaper",
      "value": 4464000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 4967000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 9431000000,
    "source": "https://www.sec.gov/Archives/edgar/data/354950/000162828026019436/hd-20260201_htm.xml",
    "proofHash": "89732e71000da94af2721894fe495a11039f6f5759282520f0204960668dfcd7",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "HD",
    "cik": 354950,
    "accn": "0001628280-26-019436",
    "end": "2025-02-02",
    "period": "opening",
    "short": {
      "tag": "CommercialPaper",
      "value": 316000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 4582000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 4898000000,
    "source": "https://www.sec.gov/Archives/edgar/data/354950/000162828026019436/hd-20260201_htm.xml",
    "proofHash": "89732e71000da94af2721894fe495a11039f6f5759282520f0204960668dfcd7",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "OGE",
    "cik": 1021635,
    "accn": "0001193125-26-055414",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 469300000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 32400000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 501700000,
    "source": "https://www.sec.gov/Archives/edgar/data/1021635/000119312526055414/oge-20251231.htm",
    "reason": "Consolidated OGE Energy balance separately presents short-term debt and long-term debt due within one year."
  },
  {
    "ticker": "IRDM",
    "cik": 1418819,
    "accn": "0001418819-26-000009",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 3402000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 3402000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 3402000,
    "source": "https://www.sec.gov/Archives/edgar/data/1418819/000141881926000009/irdm-20251231.htm",
    "reason": "Short-term secured debt face and term-loan debt note current portion are identical; same obligation."
  },
  {
    "ticker": "EIX",
    "cik": 827052,
    "accn": "0000827052-26-000012",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 2390000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 1928000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 4318000000,
    "source": "https://www.sec.gov/Archives/edgar/data/827052/000082705226000012/eix-20251231_htm.xml",
    "proofHash": "335fead6b8b559ceacbbe2166cec13eea6c91de8074fb38bc616d4da2582cfef",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "EIX",
    "cik": 827052,
    "accn": "0000827052-26-000012",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 998000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 2049000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 3047000000,
    "source": "https://www.sec.gov/Archives/edgar/data/827052/000082705226000012/eix-20251231_htm.xml",
    "proofHash": "335fead6b8b559ceacbbe2166cec13eea6c91de8074fb38bc616d4da2582cfef",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "JBSS",
    "cik": 880117,
    "accn": "0001193125-26-356919",
    "end": "2026-06-25",
    "period": "closing",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 33615000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 6052000,
      "unit": "USD"
    },
    "mode": "additional",
    "current": 39904000,
    "source": "https://www.sec.gov/Archives/edgar/data/880117/000119312526356919/jbss-20260625.htm",
    "reason": "Separate revolving credit facility and net current term debt; separate bank overdraft also appears in financing cash flows.",
    "extra": 237000,
    "noncurrent": 43567000
  },
  {
    "ticker": "JBSS",
    "cik": 880117,
    "accn": "0001193125-26-356919",
    "end": "2025-06-26",
    "period": "opening",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 57584000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 941000,
      "unit": "USD"
    },
    "mode": "additional",
    "current": 58819000,
    "source": "https://www.sec.gov/Archives/edgar/data/880117/000119312526356919/jbss-20260625.htm",
    "reason": "Separate revolving credit facility and net current term debt; separate bank overdraft also appears in financing cash flows.",
    "extra": 294000,
    "noncurrent": 14564000
  },
  {
    "ticker": "LHX",
    "cik": 202058,
    "accn": "0000202058-26-000015",
    "end": "2025-01-03",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 515000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 640000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 1155000000,
    "source": "https://www.sec.gov/Archives/edgar/data/202058/000020205826000015/hrs-20260102.htm",
    "reason": "Note on commercial paper confirms 515m outstanding in short-term debt; debt note shows 640m separate current carrying long-term debt including finance leases."
  },
  {
    "ticker": "LII",
    "cik": 1069202,
    "accn": "0001069202-26-000028",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "CommercialPaper",
      "value": 226000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 18300000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 244300000,
    "source": "https://www.sec.gov/Archives/edgar/data/1069202/000106920226000028/lii-20251231_htm.xml",
    "proofHash": "06d38475e2672677bb168a16e3612637154f82aa468ec7a256b885cf2c9148d2",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "MOD",
    "cik": 67347,
    "accn": "0001104659-26-066795",
    "end": "2026-03-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 7500000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 43900000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 51400000,
    "source": "https://www.sec.gov/Archives/edgar/data/67347/000110465926066795/mod-20260331x10k_htm.xml",
    "proofHash": "f89aab27e7519e33d97fdc395e4670c830f819b5095e56af23b5e8f9c1e8f071",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "MOD",
    "cik": 67347,
    "accn": "0001104659-26-066795",
    "end": "2025-03-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 9300000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 44800000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 54100000,
    "source": "https://www.sec.gov/Archives/edgar/data/67347/000110465926066795/mod-20260331x10k_htm.xml",
    "proofHash": "f89aab27e7519e33d97fdc395e4670c830f819b5095e56af23b5e8f9c1e8f071",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "OC",
    "cik": 1370946,
    "accn": "0001370946-26-000067",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 50000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 435000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 485000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1370946/000137094626000067/oc-20251231_htm.xml",
    "proofHash": "c60b8af3513c2d579d912d6a1033dc2fc1f94ecfa87350d3db8a66c43888f500",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "NTWK",
    "cik": 1039280,
    "accn": "0001493152-26-044483",
    "end": "2026-06-30",
    "period": "closing",
    "short": {
      "tag": "LoansPayableCurrent",
      "value": 8107703,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 8187170,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 8187170,
    "source": "https://www.sec.gov/Archives/edgar/data/1039280/000149315226044483/form10-k.htm",
    "reason": "Schedule of loans and finance leases shows current loans subtotal already included in combined current carrying loans and lease obligations."
  },
  {
    "ticker": "NTWK",
    "cik": 1039280,
    "accn": "0001493152-26-044483",
    "end": "2025-06-30",
    "period": "opening",
    "short": {
      "tag": "LoansPayableCurrent",
      "value": 8226206,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 8240061,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 8240061,
    "source": "https://www.sec.gov/Archives/edgar/data/1039280/000149315226044483/form10-k.htm",
    "reason": "Schedule of loans and finance leases shows current loans subtotal already included in combined current carrying loans and lease obligations."
  },
  {
    "ticker": "PCYO",
    "cik": 276720,
    "accn": "0001104659-26-129690",
    "end": "2026-08-31",
    "period": "closing",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 2164000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 2164000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 2164000,
    "source": "https://www.sec.gov/Archives/edgar/data/276720/000110465926129690/pcyo-20260831x10k.htm",
    "reason": "Debt note and balance face same current carrying maturities; also outstanding 432,513 preferred shares with $0.4m liquidation preference, requiring separate existing-policy EV exclusion.",
    "preferredClaim": true
  },
  {
    "ticker": "PCYO",
    "cik": 276720,
    "accn": "0001104659-26-129690",
    "end": "2025-08-31",
    "period": "opening",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 411000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 411000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 411000,
    "source": "https://www.sec.gov/Archives/edgar/data/276720/000110465926129690/pcyo-20260831x10k.htm",
    "reason": "Debt note and balance face same current carrying maturities; also outstanding 432,513 preferred shares with $0.4m liquidation preference, requiring separate existing-policy EV exclusion."
  },
  {
    "ticker": "PSMT",
    "cik": 1041803,
    "accn": "0001041803-26-000039",
    "end": "2026-08-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 1861000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 64591000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 66452000,
    "source": "https://www.sec.gov/Archives/edgar/data/1041803/000104180326000039/psmt-20260831_htm.xml",
    "proofHash": "e541b2f7ff08aeae77d23b28c8fef0d628560923a98456dfcb1da4dd27cf151e",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "RDNT",
    "cik": 790526,
    "accn": "0001628280-26-013337",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 25424000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 25424000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 25424000,
    "source": "https://www.sec.gov/Archives/edgar/data/790526/000162828026013337/rdnt-20251231.htm",
    "reason": "Same current notes payable face and total debt note current portions; no distinct second current debt line."
  },
  {
    "ticker": "RDNT",
    "cik": 790526,
    "accn": "0001628280-26-013337",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 24692000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 24692000,
      "unit": "USD"
    },
    "mode": "overlap",
    "current": 24692000,
    "source": "https://www.sec.gov/Archives/edgar/data/790526/000162828026013337/rdnt-20251231.htm",
    "reason": "Same current notes payable face and total debt note current portions; no distinct second current debt line."
  },
  {
    "ticker": "RDNW",
    "cik": 1596961,
    "accn": "0001596961-26-000015",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "NotesPayableCurrent",
      "value": 218400000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 400000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 218800000,
    "source": "https://www.sec.gov/Archives/edgar/data/1596961/000159696126000015/rdnw-20251231.htm",
    "reason": "Separate inventory floor-plan notes payable and current term debt on consolidated face and in separate debt notes."
  },
  {
    "ticker": "SO",
    "cik": 92122,
    "accn": "0000092122-26-000006",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 722000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 6220000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 6942000000,
    "source": "https://www.sec.gov/Archives/edgar/data/92122/000009212226000006/so-20251231.htm",
    "reason": "Parent consolidated face lists securities due within one year and notes payable separately."
  },
  {
    "ticker": "SO",
    "cik": 92122,
    "accn": "0000092122-26-000006",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 1338000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 4718000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 6056000000,
    "source": "https://www.sec.gov/Archives/edgar/data/92122/000009212226000006/so-20251231.htm",
    "reason": "Parent consolidated face lists securities due within one year and notes payable separately."
  },
  {
    "ticker": "VST",
    "cik": 1692819,
    "accn": "0001692819-26-000006",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 1800000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 1201000000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 3001000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1692819/000169281926000006/vistra-20251231_htm.xml",
    "proofHash": "0981cd6184be4e9d6becab1e6dfed2ba3e15cc8fc228923aa1edb384cf943465",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "TROX",
    "cik": 1530804,
    "accn": "0001530804-26-000006",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 51000000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 39000000,
      "unit": "USD"
    },
    "mode": "additional",
    "current": 140000000,
    "source": "https://www.sec.gov/Archives/edgar/data/1530804/000153080426000006/trox-20251231.htm",
    "reason": "Separate short-term debt and current term debt inclusive of finance leases. Separate 50m inventory financing arrangement carries financing charges recorded in interest expense; Note on inventory financing and note on long-term debt corroborate carrying amounts.",
    "extra": 50000000,
    "noncurrent": 3132000000
  },
  {
    "ticker": "VFC",
    "cik": 103379,
    "accn": "0000103379-26-000030",
    "end": "2025-03-29",
    "period": "opening",
    "short": {
      "tag": "ShortTermBorrowings",
      "value": 11916000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtAndCapitalLeaseObligationsCurrent",
      "value": 540579000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 552495000,
    "source": "https://www.sec.gov/Archives/edgar/data/103379/000010337926000030/vfc-20260328_htm.xml",
    "proofHash": "9d170af012667f3673cfecc9644d5f1e73809b050bfc4cf6c553d47d36af10f3",
    "reason": "Distinct positive sibling components under reconciled current-liability subtotal in filed instance and presentation/calculation linkbases; run 50728454363."
  },
  {
    "ticker": "TBCH",
    "cik": 1493761,
    "accn": "0001193125-26-104436",
    "end": "2025-12-31",
    "period": "closing",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 29383000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 8571000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 37954000,
    "source": "https://www.sec.gov/Archives/edgar/data/1493761/000119312526104436/R4.htm",
    "reason": "Consolidated face distinct revolving credit facility and current term loan, reconciled to current liabilities."
  },
  {
    "ticker": "TBCH",
    "cik": 1493761,
    "accn": "0001193125-26-104436",
    "end": "2024-12-31",
    "period": "opening",
    "short": {
      "tag": "LinesOfCreditCurrent",
      "value": 49412000,
      "unit": "USD"
    },
    "maturity": {
      "tag": "LongTermDebtCurrent",
      "value": 1250000,
      "unit": "USD"
    },
    "mode": "distinct",
    "current": 50662000,
    "source": "https://www.sec.gov/Archives/edgar/data/1493761/000119312526104436/R4.htm",
    "reason": "Consolidated face distinct revolving credit facility and current term loan, reconciled to current liabilities."
  }
];
