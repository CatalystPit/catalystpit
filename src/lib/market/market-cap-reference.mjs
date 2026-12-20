// SEC filing-derived share-count evidence. Not fixed capitalizations.
// Each leg maps to an exact traded security; never infer class ratios from ticker suffixes.
// Reviewed 2026-12-20. See docs/market-cap-authority.md.
export const CAP_REFERENCE = [
  {
    "cik": 1564708,
    "tickers": [
      "NWS",
      "NWSA"
    ],
    "accession": "0001564708-26-000250",
    "filingDate": "2026-11-05",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1564708/000156470826000250/nws-20260930_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "NWSA",
        "shares": 358254762,
        "asOf": "2026-10-30",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "NWS",
        "shares": 178920372,
        "asOf": "2026-10-30",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 920760,
    "tickers": [
      "LEN",
      "LEN.B"
    ],
    "accession": "0001628280-26-064557",
    "filingDate": "2026-10-02",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/920760/000162828026064557/len-20260831_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "LEN",
        "shares": 207876222,
        "asOf": "2026-08-31",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "LEN.B",
        "shares": 30024017,
        "asOf": "2026-08-31",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1650107,
    "tickers": [
      "CCEP"
    ],
    "accession": "0001650107-26-000029",
    "filingDate": "2026-03-13",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1650107/000165010726000029/cce-20251231_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "CCEP",
        "shares": 449086551,
        "asOf": "2025-12-31",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 1468522,
    "tickers": [
      "FER"
    ],
    "accession": "0001628280-26-011789",
    "filingDate": "2026-02-25",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1468522/000162828026011789/fer-20251231_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "FER",
        "shares": 720626181,
        "asOf": "2025-12-31",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 1181412,
    "tickers": [
      "SPCX"
    ],
    "accession": "0001628280-26-066880",
    "filingDate": "2026-10-22",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1181412/000162828026066880/spcx-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "SPCX",
        "shares": 8246541218,
        "asOf": "2026-10-15",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "SPCX",
        "shares": 5334522491,
        "asOf": "2026-10-15",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1046179,
    "tickers": [
      "TSM"
    ],
    "accession": "0001628280-26-025362",
    "filingDate": "2026-04-16",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1046179/000162828026025362/tsm-20251231_htm.xml",
    "basis": "ads-implied",
    "legs": [
      {
        "ticker": "TSM",
        "shares": 25932524521,
        "asOf": "2025-12-31",
        "member": null,
        "sharesPerQuote": 5
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 1783879,
    "tickers": [
      "HOOD"
    ],
    "accession": "0001783879-26-000167",
    "filingDate": "2026-10-28",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1783879/000178387926000167/hood-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "HOOD",
        "shares": 793425151,
        "asOf": "2026-10-21",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "HOOD",
        "shares": 107066126,
        "asOf": "2026-10-21",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1737806,
    "tickers": [
      "PDD"
    ],
    "accession": "0001104659-26-050727",
    "filingDate": "2026-04-29",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1737806/000110465926050727/pdd-20251231x20f_htm.xml",
    "basis": "ads-implied",
    "legs": [
      {
        "ticker": "PDD",
        "shares": 5693585848,
        "asOf": "2025-12-31",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 4
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 1713445,
    "tickers": [
      "RDDT"
    ],
    "accession": "0001713445-26-000116",
    "filingDate": "2026-10-30",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1713445/000171344526000116/rddt-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "RDDT",
        "shares": 146942127,
        "asOf": "2026-10-28",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "RDDT",
        "shares": 46151604,
        "asOf": "2026-10-28",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1973239,
    "tickers": [
      "ARM"
    ],
    "accession": "0001973239-26-000097",
    "filingDate": "2026-05-26",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1973239/000197323926000097/arm-20260331_htm.xml",
    "basis": "ads-implied",
    "legs": [
      {
        "ticker": "ARM",
        "shares": 1064055252,
        "asOf": "2026-03-31",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 14693,
    "tickers": [
      "BF.A",
      "BF.B"
    ],
    "accession": "0000014693-26-000059",
    "filingDate": "2026-12-03",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/14693/000001469326000059/bfb-20261031_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "BF.A",
        "shares": 168480849,
        "asOf": "2026-11-30",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "BF.B",
        "shares": 290383416,
        "asOf": "2026-11-30",
        "member": "us-gaap:NonvotingCommonStockMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 48465,
    "tickers": [
      "HRL"
    ],
    "accession": "0000048465-26-000071",
    "filingDate": "2026-12-03",
    "form": "10-K",
    "source": "https://www.sec.gov/Archives/edgar/data/48465/000004846526000071/hrl-20261025_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "HRL",
        "shares": 550380112,
        "asOf": "2026-11-29",
        "member": "us-gaap:CommonStockMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 849395,
    "tickers": [
      "CRH"
    ],
    "accession": "0000849395-26-000013",
    "filingDate": "2026-10-29",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/849395/000084939526000013/crh-20260930_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "CRH",
        "shares": 665230751,
        "asOf": "2026-10-19",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1513845,
    "tickers": [
      "NBIS"
    ],
    "accession": "0001104659-26-052948",
    "filingDate": "2026-04-30",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1513845/000110465926052948/nbis-20251231x20f_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "NBIS",
        "shares": 219465088,
        "asOf": "2025-12-31",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "NBIS",
        "shares": 33551883,
        "asOf": "2025-12-31",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 1957132,
    "tickers": [
      "SN"
    ],
    "accession": "0001957132-26-000056",
    "filingDate": "2026-11-04",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1957132/000195713226000056/sharkninja-20260930_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "SN",
        "shares": 140911501,
        "asOf": "2026-10-29",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 100493,
    "tickers": [
      "TSN"
    ],
    "accession": "0000100493-26-000079",
    "filingDate": "2026-11-16",
    "form": "10-K",
    "source": "https://www.sec.gov/Archives/edgar/data/100493/000010049326000079/tsn-20261003_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "TSN",
        "shares": 274521161,
        "asOf": "2026-10-31",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "TSN",
        "shares": 70009005,
        "asOf": "2026-10-31",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1001250,
    "tickers": [
      "EL"
    ],
    "accession": "0001001250-26-000060",
    "filingDate": "2026-11-02",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1001250/000100125026000060/el-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "EL",
        "shares": 247823116,
        "asOf": "2026-10-26",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "EL",
        "shares": 114507344,
        "asOf": "2026-10-26",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1652044,
    "tickers": [
      "GOOG",
      "GOOGL"
    ],
    "accession": "0001652044-26-000084",
    "filingDate": "2026-10-29",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1652044/000165204426000084/goog-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "GOOGL",
        "shares": 5888000000,
        "asOf": "2026-10-21",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "GOOGL",
        "shares": 827000000,
        "asOf": "2026-10-21",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "GOOG",
        "shares": 5579000000,
        "asOf": "2026-10-21",
        "member": "goog:CapitalClassCMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1324424,
    "tickers": [
      "EXPE"
    ],
    "accession": "0001324424-26-000062",
    "filingDate": "2026-11-05",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1324424/000132442426000062/expe-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "EXPE",
        "shares": 113050852,
        "asOf": "2026-10-23",
        "member": "us-gaap:CommonStockMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "EXPE",
        "shares": 5523452,
        "asOf": "2026-10-23",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1561550,
    "tickers": [
      "DDOG"
    ],
    "accession": "0001628280-26-070292",
    "filingDate": "2026-11-04",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1561550/000162828026070292/ddog-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "DDOG",
        "shares": 337307033,
        "asOf": "2026-10-28",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "DDOG",
        "shares": 23735512,
        "asOf": "2026-10-28",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1571996,
    "tickers": [
      "DELL"
    ],
    "accession": "0001571996-26-000054",
    "filingDate": "2026-12-08",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1571996/000157199626000054/dell-20261030_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "DELL",
        "shares": 305575956,
        "asOf": "2026-12-01",
        "member": "us-gaap:CommonClassCMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "DELL",
        "shares": 276744341,
        "asOf": "2026-12-01",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "DELL",
        "shares": 41211855,
        "asOf": "2026-12-01",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1751008,
    "tickers": [
      "APP"
    ],
    "accession": "0001751008-26-000069",
    "filingDate": "2026-11-04",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1751008/000175100826000069/app-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "APP",
        "shares": 301258000,
        "asOf": "2026-10-31",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "APP",
        "shares": 30064000,
        "asOf": "2026-10-31",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1067983,
    "tickers": [
      "BRK.A",
      "BRK.B"
    ],
    "accession": "0001193125-26-452412",
    "filingDate": "2026-11-09",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1067983/000119312526452412/brka-20260930_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "BRK.A",
        "shares": 480476,
        "asOf": "2026-10-28",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "BRK.B",
        "shares": 1403805594,
        "asOf": "2026-10-28",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 922621,
    "tickers": [
      "ERIE"
    ],
    "accession": "0001628280-26-068274",
    "filingDate": "2026-10-29",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/922621/000162828026068274/erie-20260930_htm.xml",
    "basis": "class-conversion-estimate",
    "legs": [
      {
        "ticker": "ERIE",
        "shares": 46189068,
        "asOf": "2026-10-23",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "ERIE",
        "shares": 2542,
        "asOf": "2026-10-23",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 0.0004166666666666667
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 2128626,
    "tickers": [
      "VYLR"
    ],
    "accession": "0002128626-26-000012",
    "filingDate": "2026-11-12",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/2128626/000212862626000012/vylr-20260930_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "VYLR",
        "shares": 667303030,
        "asOf": "2026-11-05",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1321655,
    "tickers": [
      "PLTR"
    ],
    "accession": "0001321655-26-000048",
    "filingDate": "2026-11-03",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1321655/000132165526000048/pltr-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "PLTR",
        "shares": 2306705341,
        "asOf": "2026-10-26",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "PLTR",
        "shares": 101787133,
        "asOf": "2026-10-26",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "PLTR",
        "shares": 1005000,
        "asOf": "2026-10-26",
        "member": "pltr:CommonClassFMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 937966,
    "tickers": [
      "ASML"
    ],
    "accession": "0001628280-26-011378",
    "filingDate": "2026-02-25",
    "form": "20-F",
    "source": "https://www.sec.gov/Archives/edgar/data/937966/000162828026011378/asml-20251231_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "ASML",
        "shares": 385417665,
        "asOf": "2025-12-31",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 400
  },
  {
    "cik": 1413447,
    "tickers": [
      "NXPI"
    ],
    "accession": "0001413447-26-000059",
    "filingDate": "2026-10-27",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1413447/000141344726000059/nxpi-20260927_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "NXPI",
        "shares": 252052988,
        "asOf": "2026-10-24",
        "member": null,
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1075124,
    "tickers": [
      "TRI"
    ],
    "accession": "0001193125-26-094222",
    "filingDate": "2026-03-05",
    "form": "40-F",
    "source": "https://www.sec.gov/Archives/edgar/data/1075124/000119312526094222/tri-20251231_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "TRI",
        "shares": 444962490,
        "asOf": "2025-12-31",
        "member": "ifrs-full:OrdinarySharesMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 400,
    "excluded": "Preference shares and special founders share, not ordinary common equity."
  },
  {
    "cik": 1050446,
    "tickers": [
      "MSTR"
    ],
    "accession": "0001050446-26-000060",
    "filingDate": "2026-11-02",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1050446/000105044626000060/mstr-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "MSTR",
        "shares": 402714357,
        "asOf": "2026-10-25",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "MSTR",
        "shares": 19640250,
        "asOf": "2026-10-25",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 63754,
    "tickers": [
      "MKC",
      "MKC.V"
    ],
    "accession": "0000063754-26-000329",
    "filingDate": "2026-10-01",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/63754/000006375426000329/mkc-20260831_htm.xml",
    "basis": "listed-common-equity",
    "legs": [
      {
        "ticker": "MKC.V",
        "shares": 14522864,
        "asOf": "2026-08-31",
        "member": "us-gaap:CommonStockMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "MKC",
        "shares": 254541615,
        "asOf": "2026-08-31",
        "member": "us-gaap:NonvotingCommonStockMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150
  },
  {
    "cik": 1326801,
    "tickers": [
      "META"
    ],
    "accession": "0001628280-26-066773",
    "filingDate": "2026-10-22",
    "form": "10-Q",
    "source": "https://www.sec.gov/Archives/edgar/data/1326801/000162828026066773/meta-20260930_htm.xml",
    "basis": "class-equivalent-estimate",
    "legs": [
      {
        "ticker": "META",
        "shares": 2214472367,
        "asOf": "2026-10-16",
        "member": "us-gaap:CommonClassAMember",
        "sharesPerQuote": 1
      },
      {
        "ticker": "META",
        "shares": 341768886,
        "asOf": "2026-10-16",
        "member": "us-gaap:CommonClassBMember",
        "sharesPerQuote": 1
      }
    ],
    "maxAgeDays": 150,
    "validBefore": "2027-01-19"
  }
];
export const CAP_REFERENCE_TICKERS = new Set(CAP_REFERENCE.flatMap(r => r.tickers));
