// Filing-bound source evidence; never reuse for another accession or fiscal year.
export const NOTE_SCOPE_PACKETS = Object.freeze([
  {
    "ticker": "DUK",
    "cik": 1326160,
    "accn": "0001326160-26-000014",
    "start": "2025-01-01",
    "end": "2025-12-31",
    "opening": "2024-12-31",
    "source": [
      {
        "url": "https://www.sec.gov/Archives/edgar/data/1326160/000132616026000014/duk-20251231_htm.xml",
        "sha256": "110de462d71bcb1f42738b75c327f98bd9caa04603b555f35753855607c14fff"
      },
      {
        "url": "https://www.sec.gov/Archives/edgar/data/1326160/000132616026000014/duk-20251231_cal.xml",
        "sha256": "d21f87fc9364a2671fec2c63911a4b579f7f4bb6dce69b965705385b8f530064"
      },
      {
        "url": "https://www.sec.gov/Archives/edgar/data/1326160/000132616026000014/duk-20251231_pre.xml",
        "sha256": "69cc7491978bc64412b9db93502b7fdb9389b502c30ef83015b17dcd50a35341"
      },
      {
        "url": "https://www.sec.gov/Archives/edgar/data/1326160/000132616026000014/duk-20251231.xsd",
        "sha256": "94b4f3d82195bc6ff874d1e10671ac18bc995278b93b00bff567312f7ba6fb8b"
      }
    ],
    "filing": "https://www.sec.gov/Archives/edgar/data/1326160/000132616026000014/duk-20251231.htm",
    "scope": "term-inclusive-finance-leases-and-short-borrowings",
    "review": "Consolidated balance sheet p.76, note 6 lease classifications pp.167-168, note 7 debt schedules pp.169-170. Finance lease liabilities are included in the current and noncurrent term debt lines. Short-term notes and CP are a single component; do not add CP again. Preferred carrying amount sits inside parent equity. Current and other noncurrent face rows are complete, in statement order. All manual amounts in USD millions.",
    "balance": {
      "closing": {
        "current": [
          5223,
          2624,
          975,
          922,
          7104,
          579,
          1271,
          84,
          2265
        ],
        "otherNoncurrent": [
          12377,
          9046,
          15682,
          1033,
          396,
          969,
          170,
          1889
        ],
        "currentTotal": 21047,
        "otherTotal": 41562,
        "termNoncurrent": 80108,
        "preferredCarrying": 973,
        "equityComponents": [
          973,
          1,
          45614,
          5056,
          198
        ],
        "noncontrolling": 1177
      },
      "opening": {
        "current": [
          5436,
          3584,
          851,
          854,
          4349,
          650,
          1421,
          132,
          2080
        ],
        "otherNoncurrent": [
          11424,
          9338,
          14521,
          957,
          434,
          894,
          271,
          1551
        ],
        "currentTotal": 19357,
        "otherTotal": 39390,
        "termNoncurrent": 76340,
        "preferredCarrying": 973,
        "equityComponents": [
          973,
          1,
          45494,
          3431,
          228
        ],
        "noncontrolling": 1129
      }
    },
    "facts": [
      {
        "concept": "{http://fasb.org/us-gaap/2025}DepreciationDepletionAndAmortization",
        "tag": "DepreciationDepletionAndAmortization",
        "period": "annual",
        "value": 7704000000,
        "contexts": [
          [
            "c-1",
            "f-489",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
        "tag": "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
        "period": "annual",
        "value": 5712000000,
        "contexts": [
          [
            "c-1",
            "f-256",
            "-6"
          ],
          [
            "c-1",
            "f-10548",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}IncomeTaxExpenseBenefit",
        "tag": "IncomeTaxExpenseBenefit",
        "period": "annual",
        "value": 642000000,
        "contexts": [
          [
            "c-1",
            "f-259",
            "-6"
          ],
          [
            "c-1",
            "f-3290",
            "-6"
          ],
          [
            "c-1",
            "f-10367",
            "-6"
          ],
          [
            "c-1",
            "f-10646",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}OperatingIncomeLoss",
        "tag": "OperatingIncomeLoss",
        "period": "annual",
        "value": 8626000000,
        "contexts": [
          [
            "c-1",
            "f-241",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}Assets",
        "tag": "Assets",
        "period": "closing",
        "value": 195736000000,
        "contexts": [
          [
            "c-28",
            "f-403",
            "-6"
          ],
          [
            "c-28",
            "f-3329",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}CashAndCashEquivalentsAtCarryingValue",
        "tag": "CashAndCashEquivalentsAtCarryingValue",
        "period": "closing",
        "value": 245000000,
        "contexts": [
          [
            "c-28",
            "f-352",
            "-6"
          ],
          [
            "c-28",
            "f-2787",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}DebtAndCapitalLeaseObligations",
        "tag": "DebtAndCapitalLeaseObligations",
        "period": "closing",
        "value": 89836000000,
        "contexts": [
          [
            "c-28",
            "f-5771",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}FinanceLeaseLiabilityCurrent",
        "tag": "FinanceLeaseLiabilityCurrent",
        "period": "closing",
        "value": 55000000,
        "contexts": [
          [
            "c-28",
            "f-5492",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}FinanceLeaseLiabilityNoncurrent",
        "tag": "FinanceLeaseLiabilityNoncurrent",
        "period": "closing",
        "value": 521000000,
        "contexts": [
          [
            "c-28",
            "f-5505",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LiabilitiesCurrent",
        "tag": "LiabilitiesCurrent",
        "period": "closing",
        "value": 21047000000,
        "contexts": [
          [
            "c-28",
            "f-427",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebt",
        "tag": "LongTermDebt",
        "period": "closing",
        "value": 87212000000,
        "contexts": [
          [
            "c-28",
            "f-8167",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebtAndCapitalLeaseObligations",
        "tag": "LongTermDebtAndCapitalLeaseObligations",
        "period": "closing",
        "value": 80108000000,
        "contexts": [
          [
            "c-28",
            "f-5791",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebtCurrent",
        "tag": "LongTermDebtCurrent",
        "period": "closing",
        "value": 7104000000,
        "contexts": [
          [
            "c-28",
            "f-417",
            "-6"
          ],
          [
            "c-28",
            "f-5783",
            "-6"
          ],
          [
            "c-28",
            "f-5920",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebtNoncurrent",
        "tag": "LongTermDebtNoncurrent",
        "period": "closing",
        "value": 80108000000,
        "contexts": [
          [
            "c-28",
            "f-431",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}ShortTermBorrowings",
        "tag": "ShortTermBorrowings",
        "period": "closing",
        "value": 2624000000,
        "contexts": [
          [
            "c-28",
            "f-409",
            "-6"
          ],
          [
            "c-28",
            "f-5779",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}StockholdersEquity",
        "tag": "StockholdersEquity",
        "period": "closing",
        "value": 51842000000,
        "contexts": [
          [
            "c-28",
            "f-478",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "tag": "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "period": "closing",
        "value": 53019000000,
        "contexts": [
          [
            "c-28",
            "f-482",
            "-6"
          ],
          [
            "c-28",
            "f-755",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}Assets",
        "tag": "Assets",
        "period": "opening",
        "value": 186343000000,
        "contexts": [
          [
            "c-29",
            "f-404",
            "-6"
          ],
          [
            "c-29",
            "f-3442",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}CashAndCashEquivalentsAtCarryingValue",
        "tag": "CashAndCashEquivalentsAtCarryingValue",
        "period": "opening",
        "value": 314000000,
        "contexts": [
          [
            "c-29",
            "f-353",
            "-6"
          ],
          [
            "c-29",
            "f-2792",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}DebtAndCapitalLeaseObligations",
        "tag": "DebtAndCapitalLeaseObligations",
        "period": "opening",
        "value": 84273000000,
        "contexts": [
          [
            "c-29",
            "f-5867",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}FinanceLeaseLiabilityCurrent",
        "tag": "FinanceLeaseLiabilityCurrent",
        "period": "opening",
        "value": 46000000,
        "contexts": [
          [
            "c-29",
            "f-5555",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}FinanceLeaseLiabilityNoncurrent",
        "tag": "FinanceLeaseLiabilityNoncurrent",
        "period": "opening",
        "value": 524000000,
        "contexts": [
          [
            "c-29",
            "f-5572",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LiabilitiesCurrent",
        "tag": "LiabilitiesCurrent",
        "period": "opening",
        "value": 19357000000,
        "contexts": [
          [
            "c-29",
            "f-428",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebt",
        "tag": "LongTermDebt",
        "period": "opening",
        "value": 80689000000,
        "contexts": [
          [
            "c-29",
            "f-8169",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebtAndCapitalLeaseObligations",
        "tag": "LongTermDebtAndCapitalLeaseObligations",
        "period": "opening",
        "value": 76340000000,
        "contexts": [
          [
            "c-29",
            "f-5890",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebtCurrent",
        "tag": "LongTermDebtCurrent",
        "period": "opening",
        "value": 4349000000,
        "contexts": [
          [
            "c-29",
            "f-418",
            "-6"
          ],
          [
            "c-29",
            "f-5882",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}LongTermDebtNoncurrent",
        "tag": "LongTermDebtNoncurrent",
        "period": "opening",
        "value": 76340000000,
        "contexts": [
          [
            "c-29",
            "f-432",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}ShortTermBorrowings",
        "tag": "ShortTermBorrowings",
        "period": "opening",
        "value": 3584000000,
        "contexts": [
          [
            "c-29",
            "f-410",
            "-6"
          ],
          [
            "c-29",
            "f-5875",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}StockholdersEquity",
        "tag": "StockholdersEquity",
        "period": "opening",
        "value": 50127000000,
        "contexts": [
          [
            "c-29",
            "f-479",
            "-6"
          ]
        ]
      },
      {
        "concept": "{http://fasb.org/us-gaap/2025}StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "tag": "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "period": "opening",
        "value": 51256000000,
        "contexts": [
          [
            "c-29",
            "f-483",
            "-6"
          ],
          [
            "c-29",
            "f-720",
            "-6"
          ]
        ]
      }
    ]
  }
]);
