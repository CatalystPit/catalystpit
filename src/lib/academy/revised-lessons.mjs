// Companion article content derived from the approved lesson 11–20 production scene plans. These notes are not a verified audio transcription.
export const REVISED_LESSONS = [
  {
    "slug": "how-to-read-financial-statements",
    "title": "How to Read Financial Statements",
    "module": "fundamentals",
    "summary": "Connect the income statement, balance sheet, cash flow statement and equity reconciliation. Work through accounting ratios and a historical Apple annual-report case.",
    "objectives": [
      "Reconstruct the income statement, balance sheet, statement of cash flows and equity reconciliation.",
      "Calculate profitability, liquidity, operating-cycle and cash-generation measures.",
      "Reconcile accounting profit with cash and distinguish historical facts from hypothetical examples."
    ],
    "chapters": [
      {
        "title": "Financial statement architecture",
        "topics": [
          {
            "title": "Four statements, four questions",
            "visual": [
              "Income statement — performance over time",
              "Balance sheet — position at a date",
              "Cash flow — actual movement of cash",
              "Equity — changes in residual claims"
            ],
            "speech": "Start with four statements. The income statement records recognized revenue and expenses over a period. The balance sheet records resources, obligations and residual equity on a specific date. The cash flow statement tracks changes in cash through operating, investing and financing activities. The statement of shareholders' equity reconciles opening and closing equity, including profits, dividends, repurchases, share issuance and other comprehensive income. These statements answer different questions, but they belong to the same reporting entity and must be interpreted together. Notes provide the definitions and detail that the headline tables cannot."
          },
          {
            "title": "Read the filing, not a headline",
            "visual": [
              "10-K — annual statements and notes",
              "10-Q — interim updates",
              "8-K — specified current events",
              "Record date, units and accounting basis"
            ],
            "speech": "Open a company's annual report, the Form ten K for a typical United States public operating company. Start with the business description, risk factors and management's discussion and analysis. Then locate the audited statements and the accompanying notes. Subsequent quarterly reports update portions of that picture, while material developments may appear in a current report. Write down the fiscal period, filing date, currency, units, and whether any figures were revised. A statement with dollars in millions cannot be compared directly with a number expressed in thousands. The reported document, not a chart screenshot, is your authority."
          },
          {
            "title": "Accrual accounting is not cash accounting",
            "visual": [
              "Credit sale $100",
              "Cost of goods $60",
              "Profit before other expenses $40",
              "Cash collected now $0"
            ],
            "speech": "Imagine a manufacturer delivers a product for one hundred dollars on credit, with sixty dollars of inventory cost. Assume recognition criteria are met. Revenue and cost are recognized, so gross profit is forty dollars. But if the customer has not paid, there is no collection yet. Accounts receivable rises by one hundred, inventory falls by sixty, and retained earnings rises by forty before other items and taxes. This simple transaction explains why earnings can precede cash. If collectability deteriorates, an allowance may reduce the carrying amount of receivables and affect income. Always ask what economic event triggered recognition."
          }
        ]
      },
      {
        "title": "Income statements and accrual recognition",
        "topics": [
          {
            "title": "Income statement: build the waterfall",
            "visual": [
              "Revenue $500m",
              "Less cost of sales $300m = gross profit $200m",
              "Less operating expenses $120m = EBIT $80m",
              "Less interest $15m and tax $13m = net income $52m"
            ],
            "speech": "Using our hypothetical manufacturing company, start with five hundred million dollars of sales. Cost of goods sold is three hundred million, producing gross profit of two hundred million. Subtract operating expenses of one hundred twenty million to get eighty million in operating profit. Assume fifteen million of interest expense and thirteen million of income tax. Net income is fifty-two million. These layers answer different questions. Gross profit isolates production and service delivery economics, operating profit incorporates running the business, and bottom-line profit reflects the financing and tax structure. Other nonoperating items can complicate the bridge."
          },
          {
            "title": "Common-size analysis exposes mix",
            "visual": [
              "Gross margin 200 ÷ 500 = 40%",
              "Operating margin 80 ÷ 500 = 16%",
              "Net margin 52 ÷ 500 = 10.4%",
              "Compare same presentation and periods"
            ],
            "speech": "Convert each profit level into a share of sales. Forty percent gross margin, sixteen percent operating margin, and ten point four percent net margin describe different layers of profitability. Now compare a peer that earns five hundred million in revenue and one hundred million in operating profit, but has higher debt expense. Its operating margin is twenty percent, yet net margin may not be superior. Comparing different industries without considering classification and economics can mislead. Common sizing gives a scale-independent diagnostic, but not a universal ranking. Separate changes in volume, pricing, mix and cost when explaining why margins moved."
          },
          {
            "title": "Growth versus operating leverage",
            "visual": [
              "Prior sales $450m",
              "Current sales $500m — 11.1% growth",
              "Prior EBIT $75m",
              "Current EBIT $80m — 6.7% growth"
            ],
            "speech": "Earnings need not grow as rapidly as revenue. Prior sales were four hundred fifty million and profit from operations was seventy-five million. Revenue grew by eleven point one percent to five hundred million, but operating profit grew only six point seven percent. Operating margin fell from sixteen point seven to sixteen percent. Perhaps fixed costs increased ahead of capacity, variable input costs rose, or customers shifted toward lower-margin products. The statements show the result, not proof of which explanation is correct. Look to segment data, expense notes and management commentary; build a quantitative bridge before assigning causes."
          },
          {
            "title": "Revenue recognition: investigate timing",
            "visual": [
              "Recognize when obligations are satisfied",
              "Contract asset versus receivable",
              "Deferred revenue reflects cash before performance",
              "Returns, rebates and principal-agent presentation"
            ],
            "speech": "Revenue analysis begins in the accounting policy notes. For a subscription paid upfront, cash arrives first and revenue may be recognized over time as service is provided. For a product shipped on credit, revenue could precede cash. A contract asset may be conditional on another obligation, while a receivable is generally an unconditional right to consideration except for passage of time. Gross revenue versus net commissions can materially change reported scale and margins. Check changes in refund estimates, discounts, contract liabilities, backlog and performance obligations. Do not automatically treat bookings, billings, backlog and revenue as interchangeable."
          }
        ]
      },
      {
        "title": "Balance sheets, liquidity and capital structure",
        "topics": [
          {
            "title": "Balance sheet and the accounting identity",
            "visual": [
              "Assets $600m",
              "Liabilities $350m",
              "Equity $250m",
              "600 = 350 + 250"
            ],
            "speech": "Assets equal liabilities plus equity. Suppose our fictional business has six hundred million of total assets, three hundred fifty million of liabilities and two hundred fifty million of shareholders' equity. The arithmetic must balance. Equity represents an accounting residual, not the amount shareholders would necessarily receive in a sale or liquidation. Cash, trade receivables and inventory differ fundamentally from goodwill, factories and deferred tax assets. Liabilities include more than debt: payroll obligations, supplier payables, deferred revenue and taxes all matter. Distinguish book classifications, economic obligations and liquidity available to the business."
          },
          {
            "title": "Liquidity: the current ratio and its limits",
            "visual": [
              "Current assets $180m",
              "Current liabilities $150m",
              "Current ratio 1.20x",
              "Cash $45m + receivables $75m = quick proxy 0.80x"
            ],
            "speech": "Our example has one hundred eighty million of current assets and one hundred fifty million of current liabilities, so the current ratio is one point two. A simplified quick ratio using forty-five million in cash and seventy-five million of receivables is point eight times. Neither ratio is a bankruptcy prediction. Inventory might be fast-moving, receivables might be slow or disputed, and contractual credit lines may be unavailable when conditions deteriorate. Evaluate near-term maturities and seasonal cash needs alongside actual collections and supplier terms. Compare ratios across industry peers whose operating cycles resemble one another."
          },
          {
            "title": "Working capital and the cash conversion cycle",
            "visual": [
              "DIO 365 × average inventory ÷ COGS",
              "DSO 365 × average receivables ÷ sales",
              "DPO 365 × average payables ÷ COGS proxy",
              "CCC = DIO + DSO − DPO"
            ],
            "speech": "A simplified operating cycle measures how long capital is tied up. Days inventory outstanding estimates the time inventory remains before sale. Days sales outstanding estimates collection time. Days payable outstanding approximates supplier payment timing; cost of sales is often used as a proxy if purchases are not disclosed. The cash conversion cycle is inventory days plus collection days minus payable days. Use average beginning and ending balances when appropriate; adjust the day count for the period. Seasonal swings, acquisitions, service businesses and differing payment practices can distort the ratios. Negative cycles can reflect favorable prepayment rather than distress."
          },
          {
            "title": "Worked operating-cycle example",
            "visual": [
              "Average inventory $50m ÷ COGS $300m × 365 = 60.8 days",
              "Receivables $75m ÷ revenue $500m × 365 = 54.8",
              "Payables $40m ÷ COGS $300m × 365 = 48.7",
              "CCC = 66.9 days"
            ],
            "speech": "Using average inventory of fifty million, cost of sales of three hundred million, average receivables of seventy-five million, and average payables of forty million, the approximate inventory days are sixty point eight, receivable days fifty-four point eight, and payable days forty-eight point seven. The implied cycle is about sixty-seven days. Now imagine receivables increase while sales are unchanged. Cash tied up in uncollected invoices rises and the cycle lengthens. Before making an adverse judgment, investigate payment terms, customer concentration, a change in mix, and receivables aging. The calculation is a question generator."
          },
          {
            "title": "Debt and capital structure",
            "visual": [
              "Interest-bearing debt $180m",
              "Cash $45m",
              "Simplified net debt $135m",
              "EBIT $80m ÷ interest $15m = 5.33x"
            ],
            "speech": "Gross interest-bearing debt is one hundred eighty million; netting forty-five million of available cash gives simplified net debt of one hundred thirty-five million. Operating profit divided by interest expense is a coverage proxy of five point three three times. The proxy ignores principal repayments, capital expenditures and working capital. Read the debt maturity schedule, fixed versus floating interest exposure, lease obligations, covenants, collateral and liquidity commitments. A company that can pay interest today may face refinancing risk when debt matures. A high cash balance is not always freely distributable due to restrictions or operating requirements."
          }
        ]
      },
      {
        "title": "Cash flows, returns and accounting quality",
        "topics": [
          {
            "title": "Operating cash flow: reconcile from profit",
            "visual": [
              "Net income $52m",
              "Add depreciation $20m and stock compensation $5m",
              "Less receivable increase $12m and inventory increase $8m",
              "Add payable increase $6m = CFO $63m"
            ],
            "speech": "Under a simplified indirect cash flow bridge, start with net income of fifty-two million. Add twenty million of noncash depreciation and five million of stock compensation, subtract twelve million for increased receivables and eight for increased inventory, then add six million for increased payables. This yields sixty-three million of operating cash flow assuming no other adjustments. Adding back stock compensation does not eliminate its economic dilution cost. A working-capital release can make current cash flow temporarily strong even when demand is weakening. Determine whether the reconciliation reflects persistent operations or an unusual timing effect."
          },
          {
            "title": "Investing, financing and free cash flow",
            "visual": [
              "CFO $63m",
              "PP&E capex $30m",
              "Simplified free cash flow $33m",
              "Debt, acquisitions, dividends and buybacks are separate"
            ],
            "speech": "Subtract thirty million of property and equipment expenditures from operating cash flow to get a classroom free cash flow proxy of thirty-three million. This is not necessarily cash available to equity in a discounted cash flow model, nor a standardized accounting measure. An acquisition consumes cash but is often separate from routine capital expenditure. Debt proceeds and repayments typically appear in financing activities, as do distributions and repurchases. Inspect the actual categories and noncash disclosures. A business reporting positive cash from financing may be raising capital to fund operating losses. The direction and source of cash matter together."
          },
          {
            "title": "Cash flow is not the same as value creation",
            "visual": [
              "Asset purchase $30m cash out",
              "Depreciation $20m accounting expense",
              "Distinguish maintenance and growth capex",
              "Assess return on new invested capital"
            ],
            "speech": "Depreciation allocates historical asset cost over estimated useful life, whereas capital expenditure represents current investment. The two need not match. A rapidly growing company may spend more on new capacity than depreciation; an underinvesting business may spend less temporarily. The financial statements rarely provide a perfect split between maintenance and growth investment. Use disclosures, capacity metrics, asset age and industry economics to estimate the range rather than inventing precision. Strong free cash flow can result from deferring required investment. Weak near-term cash flow can reflect valuable reinvestment, but that is a hypothesis requiring evidence about returns."
          },
          {
            "title": "Return on capital and denominator discipline",
            "visual": [
              "EBIT $80m",
              "Tax assumption 25% → NOPAT $60m",
              "Average invested capital $400m",
              "ROIC proxy = 15%"
            ],
            "speech": "A simplified return on invested capital divides after-tax operating profit, sometimes called NOPAT, by average invested capital. Eighty million of operating income times one minus a twenty-five percent tax assumption gives sixty million. Dividing by four hundred million of average invested capital gives fifteen percent. The denominator must match the operating assets used to produce the numerator. Adjusting for excess cash, goodwill, leases or unusual items requires a clear policy. A return sustained above the cost of capital can support value creation; one historical ratio alone cannot establish future returns. Compare over time and document adjustments."
          },
          {
            "title": "Per-share earnings and diluted shares",
            "visual": [
              "Net income available to common $52m",
              "Weighted average basic shares 20m",
              "Basic EPS $2.60",
              "Diluted shares 21m → diluted EPS $2.48"
            ],
            "speech": "If fifty-two million in profit is attributable to common shareholders and weighted average basic shares are twenty million, basic earnings per share is two dollars and sixty cents. Suppose the diluted denominator is twenty-one million under the applicable rules and no numerator adjustment is needed. Diluted earnings per share is about two dollars and forty-eight cents. The weighted average measure is not the current number of shares outstanding. Repurchases may increase EPS even when aggregate income is unchanged; share-based compensation can dilute ownership. Anti-dilutive securities may be excluded depending on profitability and accounting treatment. Read the EPS note."
          },
          {
            "title": "Checkpoint: diagnose two companies",
            "visual": [
              "Company A: earnings +15%, CFO −20%",
              "Company B: earnings +5%, CFO +10%",
              "Neither trend establishes quality alone",
              "What bridge would you inspect?"
            ],
            "speech": "Pause and consider the following. Company A reports profit growth of fifteen percent but operating cash flow fell twenty percent. Company B reports profit growth of five percent while cash flow increased ten percent. Which is higher quality? A professional answer does not jump to a conclusion. Company A may have invested in inventory for a genuine expansion, or it may have revenue recognition and collection problems. Company B may be releasing inventory or stretching payables. Construct each indirect cash reconciliation and examine multi-period conversion, receivable aging, cash terms, and margin movements. Investigate the economics behind the divergence."
          }
        ]
      },
      {
        "title": "Historical case: Apple fiscal 2024",
        "topics": [
          {
            "title": "Historical case: Apple fiscal 2024",
            "visual": [
              "FY ended September 28, 2024",
              "Net sales $391.035bn",
              "Gross profit $180.683bn",
              "Source: Apple 2024 Form 10-K"
            ],
            "speech": "Now apply the framework to a real issuer. Apple's fiscal 2024 annual report covers the year ended September twenty-eighth, 2024. Its net sales were three hundred ninety-one point zero three five billion dollars and gross profit one hundred eighty point six eight three billion. We present original filing figures in billions, converted from the millions used in the statements. This is historical evidence, not current company data or a recommendation. Prior-year revenue was three hundred eighty-three point two eight five billion. Calculate revenue growth and margin independently, and use the filed notes to investigate mix."
          },
          {
            "title": "Apple: growth and sales mix",
            "visual": [
              "FY2023 revenue $383.285bn",
              "FY2024 revenue $391.035bn — +2.02%",
              "Services $85.200bn → $96.169bn — +12.87%",
              "Services share of FY2024 revenue 24.6%"
            ],
            "speech": "Annual revenue increased about two percent. But services sales rose from eighty-five point two billion to ninety-six point one six nine billion, nearly twelve point nine percent. Services represented roughly twenty-four point six percent of total sales in fiscal 2024. Apple's filing reports services gross margin of seventy-three point nine percent versus products gross margin of thirty-seven point two percent. The different margins mean product and service mix can change consolidated profitability independently of overall sales growth. Use the company's revenue categories and its explanations; do not assume every category will retain the same growth or margins."
          },
          {
            "title": "Apple: reconstruct operating profitability",
            "visual": [
              "Gross profit $180.683bn",
              "R&D $31.370bn",
              "SG&A $26.097bn",
              "Operating income $123.216bn — 31.51% margin"
            ],
            "speech": "Subtract thirty-one point three seven billion of research and development and twenty-six point zero nine seven billion of selling, general and administrative expense from gross profit. The resulting operating income is one hundred twenty-three point two one six billion, equivalent to approximately thirty-one point five percent of sales. The calculation explicitly ties to the annual report rather than an unverified ratio on a third-party screen. Separate reported operating income from adjusted measures. Investment in research may affect current expense and future competitive position, but future benefits remain uncertain. Profitability should be analyzed with competitive sustainability, not only a high margin."
          },
          {
            "title": "Apple: balance sheet reconciliation",
            "visual": [
              "Assets $364.980bn",
              "Liabilities $308.030bn",
              "Equity $56.950bn",
              "Current assets $152.987bn ÷ liabilities $176.392bn = 0.87x"
            ],
            "speech": "The closing balance sheet reports three hundred sixty-four point nine eight billion of assets, three hundred eight point zero three billion of liabilities and fifty-six point nine five billion of equity. The last two sum to total assets. Current assets were one hundred fifty-two point nine eight seven billion and current liabilities one hundred seventy-six point three nine two billion. Dividing gives a current ratio of approximately point eight seven times. That alone does not establish an inability to meet obligations. Assess recurring operating cash flow, securities, debt maturities, supplier terms and other commitments before drawing a liquidity conclusion."
          },
          {
            "title": "Apple: cash generation and reinvestment",
            "visual": [
              "Net income $93.736bn",
              "Cash from operations $118.254bn",
              "PP&E payments $9.447bn",
              "Simple CFO less capex $108.807bn"
            ],
            "speech": "The cash flow statement reports net income of ninety-three point seven three six billion and cash generated from operations of one hundred eighteen point two five four billion. Payments for property, plant and equipment were nine point four four seven billion. The simple operating cash flow less capex proxy is one hundred eight point eight zero seven billion. This is not an estimate of intrinsic value or cash freely distributable under all circumstances. Examine noncash adjustments, tax-related items, working capital and acquisition needs. The difference between earnings and operating cash is not explained by depreciation alone."
          },
          {
            "title": "Apple: bridge profit to operating cash",
            "visual": [
              "D&A +$11.445bn",
              "Share compensation +$11.688bn",
              "Other and working-capital net +$1.385bn",
              "CFO − net income = $24.518bn"
            ],
            "speech": "Depreciation and amortization of eleven point four four five billion and share-based compensation of eleven point six eight eight billion account for much of the difference between net income and cash from operations. The remaining cash reconciliation items net to about one point three eight five billion, as calculated from the disclosed totals. Several individual working-capital lines were materially larger than that net number. A small combined figure can conceal large offsetting movements. Stock compensation is a noncash expense in this cash reconciliation but still an economic concern for shareholders. Do not add back every noncash item without understanding what it represents."
          },
          {
            "title": "Detect quality issues without alleging fraud",
            "visual": [
              "Compare receivables to revenue",
              "Investigate inventory and allowances",
              "Trace adjusted measures to reported figures",
              "Review auditor opinion, estimates and related parties"
            ],
            "speech": "An analyst should investigate warning signals, not pronounce a company guilty from ratios. Receivables growing persistently faster than sales can indicate changed customer terms or collection risk. Inventory increasing faster than demand may reveal slow turnover or product transition. Repeated adjustments described as unusual deserve scrutiny. Read critical accounting estimates, impairment tests, related-party disclosures and the auditor's report. A qualified or adverse opinion means something very different from a standard opinion with critical audit matters. A clean audit is not a guarantee against business failure, and comparing accounting figures alone does not replace an understanding of the business."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Applied analyst exercise",
        "visual": [
          "Fictional issuer: sales $800m",
          "COGS $480m, operating expenses $200m, net income $80m",
          "CFO $90m, capex $45m",
          "Assets $700m, liabilities $440m"
        ],
        "speech": "Pause here and build a five-line analyst worksheet. Take the stated sales, cost of sales and expenses and calculate gross profit, operating profit and their margins. Find the net margin using net income of eighty million. Calculate the simple cash flow less capex proxy. Reconstruct shareholders' equity using the balance sheet identity. Finally write a sentence explaining why reported earnings and cash might differ and which disclosure you would inspect. The goal is reproducibility: another analyst must be able to obtain every result from the stated input data and identify your assumptions."
      },
      "solution": {
        "title": "Solution and assessment rubric",
        "visual": [
          "Gross profit $320m — 40%",
          "EBIT $120m — 15%",
          "Net margin 10%, CFO minus capex $45m",
          "Equity $260m — explain quality and sources"
        ],
        "speech": "Gross profit is three hundred twenty million and gross margin forty percent. Operating profit is one hundred twenty million, or fifteen percent of sales. Net margin is ten percent. Operating cash flow minus capital expenditure is forty-five million. Shareholders' equity is two hundred sixty million. Award four points each for the correct profitability bridge, margin calculations, cash-flow proxy, balance-sheet reconciliation and meaningful evidence-based interpretation. To earn full credit on interpretation, explain revenue recognition, working-capital timing or noncash expenses as plausible mechanisms and identify a statement or note to test them. Do not simply declare strong cash flow good."
      }
    },
    "quiz": [
      [
        "What does positive gross profit on a credit sale establish about cash collected?",
        "Nothing by itself.",
        "Accrual revenue can be recorded before settlement; receivables and inventory reconcile the accounting change."
      ],
      [
        "A company has sales of $500m and operating profit of $80m. What is operating margin?",
        "16%.",
        "Divide $80m by $500m on the same fiscal-period basis."
      ],
      [
        "Why must CFO and net income be reconciled?",
        "Operating cash flow reflects noncash adjustments and working-capital movements.",
        "A divergence is an investigative starting point, not proof of fraud."
      ]
    ],
    "tools": [
      [
        "Stock research",
        "/research/stocks"
      ],
      [
        "Stock screener",
        "/screener"
      ]
    ],
    "sourceLinks": [
      {
        "label": "SEC, Beginners' Guide to Financial Statements",
        "href": "https://www.sec.gov/about/reports-publications/beginners-guide-financial-statements"
      },
      {
        "label": "Apple Inc. annual report, FY ended September 28, 2024, accession 0000320193-24-000123, statements and accompanying notes",
        "href": "https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm"
      }
    ],
    "revised": true
  },
  {
    "slug": "stock-valuation-and-fundamental-analysis",
    "title": "Stock Valuation and Fundamental Analysis",
    "module": "fundamentals",
    "summary": "Compare enterprise and equity value, multiples, operating forecasts, discounted cash flow and sensitivity analysis using an applied valuation model.",
    "objectives": [
      "Distinguish equity value, enterprise value and matched valuation multiples.",
      "Construct an FCFF forecast, calculate WACC-based present value and bridge EV to equity.",
      "Test valuation sensitivity and build conditional scenarios rather than single-point targets."
    ],
    "chapters": [
      {
        "title": "Business quality and relative valuation",
        "topics": [
          {
            "title": "Separate business quality and valuation",
            "visual": [
              "Competitive advantage",
              "Revenue durability and margins",
              "Reinvestment and capital returns",
              "Price versus expected future cash flows"
            ],
            "speech": "A business can operate with attractive margins and strong returns on capital while its shares already reflect extremely optimistic expectations. Conversely, a weak business can look cheap because its cash flow is likely to shrink. Evaluate business quality separately from the valuation question. Look at competitive advantage, customer switching costs, regulatory and technology risk, cyclicality, management incentives and the capital required to sustain operations. Translate those characteristics into future sales, margins, investment needs and uncertainty. The analyst's task is to make each assumption explicit, not to simply label attractive companies as bargains."
          },
          {
            "title": "Enterprise versus equity value",
            "visual": [
              "10m common shares × $30 = equity value $300m",
              "Gross debt $90m",
              "Available cash $20m",
              "Simplified enterprise value $370m"
            ],
            "speech": "Imagine a fictional company with ten million outstanding common shares quoted at thirty dollars. Its common equity market value is three hundred million dollars. Adding ninety million of interest-bearing debt and subtracting twenty million of cash gives a simplified enterprise value of three hundred seventy million. The enterprise value represents the market's implied value of operations under this simplified capital structure. In actual analysis consider preferred securities, minority interests, leases, nonoperating investments and restricted cash as applicable. The enterprise-to-equity bridge must be consistent with the cash flows and earnings used in the analysis."
          },
          {
            "title": "Match numerator with denominator",
            "visual": [
              "P/E = equity value ÷ common earnings",
              "EV/EBITDA = enterprise value ÷ EBITDA",
              "EV/revenue pairs operations with sales",
              "Do not mix equity and enterprise claims"
            ],
            "speech": "Price divided by earnings per share corresponds to common equity value divided by common earnings when the share bases are comparable. Enterprise value divided by EBITDA compares the value of operating claims to a before-interest, tax, depreciation and amortization measure. Enterprise value to revenue compares enterprise claims to sales before expenses. Mixing the equity numerator with operating earnings that belong to debt and equity investors can distort comparisons. EBITDA does not measure free cash flow: it leaves out maintenance investment, working capital, taxes and financing. Negative denominators often make simple multiples meaningless."
          },
          {
            "title": "P/E multiples in context",
            "visual": [
              "Quote $30",
              "Trailing diluted EPS $2.00 → 15x",
              "Forward modeled EPS $2.50 → 12x",
              "Forward denominator is an estimate, not a fact"
            ],
            "speech": "If the price is thirty dollars and reported trailing diluted earnings per share are two dollars, the trailing price-to-earnings ratio is fifteen. If next-year earnings are forecast at two dollars and fifty cents, the forward multiple is twelve. That second number rests on a projection. Ensure earnings cover comparable periods, account for unusual items and distinguish reported GAAP from adjusted estimates. A low multiple can reflect expectations of declining earnings, a high required return, or a cycle near its peak. Comparing one firm's trailing multiple with another's forward multiple is generally not meaningful."
          },
          {
            "title": "Historical and normalized earnings",
            "visual": [
              "Reported earnings $20m",
              "One-time gain after tax $6m",
              "Normalized estimate $14m",
              "Equity value $300m → 21.43x normalized"
            ],
            "speech": "Suppose reported common earnings were twenty million but included an identified six-million-dollar after-tax gain on disposal. Removing that gain gives a classroom normalized estimate of fourteen million. Three hundred million in equity value divided by fourteen million gives twenty-one point four three times, compared with fifteen times reported earnings. The adjustment is useful only if the gain is genuinely nonrecurring and other offsetting expenses are incorporated consistently. A company that routinely announces nonrecurring expenses may have costs that are economically recurrent. Always reconcile an adjusted result to the reported measure."
          },
          {
            "title": "EV/EBITDA and capital intensity",
            "visual": [
              "EV $370m",
              "EBITDA $50m → 7.4x",
              "Annual capex $30m",
              "Interest, tax and working capital still matter"
            ],
            "speech": "Seven point four times EBITDA follows from three hundred seventy million of enterprise value divided by fifty million EBITDA. Now compare a software business with a factory business at the same multiple. The plant may require substantially more capital investment to maintain output, while software may expense development differently. The same EBITDA multiple need not imply equal economics. For capital-intensive businesses consider EBIT, cash flow and asset returns. For banks and insurers, debt and interest are central to operations, so conventional enterprise-value multiples often do not translate well; equity-based and sector-specific metrics may be more informative."
          },
          {
            "title": "Build a defensible peer group",
            "visual": [
              "Business model and end markets",
              "Geography and regulation",
              "Growth, risk and profitability",
              "Accounting and fiscal period compatibility"
            ],
            "speech": "Do not select peers only because they share an industry label. Assess revenue streams, customers, distribution, regulation, geographic exposure and maturity. A business with a recurring subscription model may be valued differently than one selling capital equipment in cycles. Compare operating margins, incremental growth, capital intensity and balance-sheet risk. Use the same market observation date and denominator definition. If comparable firms differ materially in profitability or risk, their multiples are evidence to explain, not numbers to average blindly. A useful peer table documents inclusion criteria, exclusions and outliers."
          },
          {
            "title": "Comparable valuation case",
            "visual": [
              "Peer multiples: 6.5x, 7.4x, 8.1x",
              "Median 7.4x",
              "Target EBITDA $50m → EV $370m",
              "Less net debt $70m → equity $300m"
            ],
            "speech": "The three peer enterprise-value-to-EBITDA multiples are six point five, seven point four and eight point one. Median is seven point four. Applying it to fifty million of normalized EBITDA produces a classroom enterprise value of three hundred seventy million. Subtract seventy million of net debt and divide the three-hundred-million-dollar equity value by ten million shares to get thirty dollars per share. At six point five times, simplified equity value would be two hundred fifty-five million, or twenty-five dollars and fifty cents per share. At eight point one times the result is thirty-three dollars and fifty cents. This is a range, not certainty."
          }
        ]
      },
      {
        "title": "Forecast cash flows and discount rates",
        "topics": [
          {
            "title": "Fundamental forecast: operating drivers",
            "visual": [
              "Revenue = volume × realized price, where appropriate",
              "Margin = operating profit ÷ revenue",
              "Taxes and reinvestment determine cash",
              "Use bear, base and bull drivers"
            ],
            "speech": "Build the forecast from business activity. For a manufacturer, revenue may depend on units shipped and realized price. For a subscription business, existing customers, acquisition, churn and revenue per customer matter. Use operating expenses and gross margin to develop operating profit. Translate accrual earnings into cash by considering taxes, fixed investment and operating working capital. Do not simply extend a heroic historical growth rate forever. Document constraints like addressable market, competitive response, capacity and reinvestment. Each scenario needs a coherent path from business assumptions to cash generation."
          },
          {
            "title": "Free cash flow to the firm",
            "visual": [
              "EBIT $40m",
              "Tax rate 25% → NOPAT $30m",
              "Add D&A $10m",
              "Less capex $15m and working capital $5m → FCFF $20m"
            ],
            "speech": "Free cash flow to the firm estimates cash available to capital providers after operating taxes and reinvestment, before debt service. Begin with forty million of operating earnings. Apply an illustrative twenty-five percent operating tax rate; after-tax operating profit is thirty million. Add ten million depreciation and amortization, subtract fifteen million of capital expenditure and five million of incremental operating working capital. Free cash flow to the firm is twenty million. This is distinct from net income and from operating cash flow less capex. Document the exact assumptions for deferred taxes, leases and stock compensation instead of treating the formula as universal."
          },
          {
            "title": "Discounting and opportunity cost",
            "visual": [
              "PV = future cash flow ÷ (1 + r)^t",
              "$110 in one year at 10% → $100",
              "$121 in year two at 10% → $100",
              "Higher required return lowers PV"
            ],
            "speech": "Discounting converts expected future dollars into value today. One hundred ten dollars a year from now has a present value of one hundred dollars at a ten percent discount rate. One hundred twenty-one dollars in two years is also worth one hundred today at that rate. Market value depends on expected magnitude, timing and risk of cash flows. The opportunity cost of capital is not an arbitrary haircut, and future growth is not automatically valuable. Cash delayed into later years receives a smaller present weight. Match the currency, nominal versus real basis, and risk of the discount rate to the modeled cash flows."
          },
          {
            "title": "Cost of equity and WACC",
            "visual": [
              "Example: risk-free 4%, beta 1.2, ERP 5% → cost of equity 10%",
              "Debt cost 6%",
              "25% tax → after-tax debt cost 4.5%",
              "80% equity + 20% debt → WACC 8.9%"
            ],
            "speech": "A classroom capital asset pricing model estimates equity cost as the risk-free rate plus beta multiplied by the equity risk premium. Four percent plus one point two times five percent gives ten percent. Assume pretax debt costs six percent, a twenty-five percent tax rate and deductible interest, yielding a simplified four point five percent after-tax cost. With eighty percent market-value equity weight and twenty percent debt, weighted average cost of capital is eight point nine percent. These are hypothetical inputs, not current market estimates. Beta stability, capital structure, debt risk, tax treatment and country exposure must be scrutinized."
          },
          {
            "title": "Explicit forecast for the DCF",
            "visual": [
              "Year 1 FCFF $20m",
              "Year 2 $22m",
              "Year 3 $24m",
              "Year 4 $26m",
              "Year 5 $28m"
            ],
            "speech": "Our fictional company begins the projection with twenty million in free cash flow to the firm, followed by twenty-two, twenty-four, twenty-six and twenty-eight million across the next four years. These flows are assumed to occur at year-end. Use a ten percent discount rate for this separate simplified teaching model. The forecast may represent revenue growth, margin improvement and required reinvestment, but a professional model would show those line items. Do not discount operating cash flows using only the cost of equity. Because these cash flows precede debt service, the appropriate rate is a compatible firm-wide cost of capital."
          }
        ]
      },
      {
        "title": "DCF, terminal value and sensitivities",
        "topics": [
          {
            "title": "Discount the forecast",
            "visual": [
              "Year 1 $18.18m",
              "Year 2 $18.18m",
              "Year 3 $18.03m",
              "Year 4 $17.76m, Year 5 $17.39m",
              "Total PV $89.54m"
            ],
            "speech": "Discount each year individually using one plus ten percent raised to the year number. The present values are approximately eighteen point one eight, eighteen point one eight, eighteen point zero three, seventeen point seven six, and seventeen point three nine million. Their sum is about eighty-nine point five million. Notice that growing nominal cash flows do not necessarily produce growing present values. If the modeling convention changes to mid-year cash flows, the factors must also change. Check that dates, periods and currency are coherent. Retain full precision until the final display so small rounding differences do not accumulate."
          },
          {
            "title": "Terminal value: a disciplined steady state",
            "visual": [
              "Year 5 FCFF $28m",
              "Long-run growth 2.5%",
              "Year 6 FCFF $28.7m",
              "TV = 28.7 ÷ (10% − 2.5%) = $382.67m"
            ],
            "speech": "We cannot model every future year in detail. Under a constant-growth going-concern approach, terminal value at the end of year five is next year's cash flow divided by discount rate minus perpetual growth. Twenty-eight million multiplied by one point zero two five gives twenty-eight point seven million. Dividing by seven point five percent produces three hundred eighty-two point six seven million at year five. The rate must exceed growth or the formula does not produce a meaningful finite value. The steady-state growth assumption must be consistent with sustainable reinvestment, return on capital and long-run economic constraints."
          },
          {
            "title": "Discount terminal value and calculate EV",
            "visual": [
              "TV at year 5 $382.67m",
              "Discount at 10% for five years → $237.61m",
              "PV explicit flows ≈ $89.54m",
              "EV ≈ $327.15m"
            ],
            "speech": "The terminal value is not already a present value; divide three hundred eighty-two point six seven by one point one to the fifth power. The result is approximately two hundred thirty-seven point six million. Add eighty-nine point five million of present value from the forecast years. The implied enterprise value is roughly three hundred twenty-seven point one million. Most of this estimate comes from the terminal period. That is not automatically a mistake but tells you where uncertainty is concentrated. Long-run operating assumptions and discount rates deserve especially careful examination."
          },
          {
            "title": "Bridge DCF enterprise value to per share",
            "visual": [
              "Enterprise value ≈ $327.15m",
              "Add cash $20m",
              "Subtract debt $90m",
              "Equity ≈ $257.15m ÷ 10m shares = $25.71"
            ],
            "speech": "Convert operating enterprise value to common equity value by adding twenty million in available nonoperating cash and subtracting ninety million of debt under the simplified balance sheet. This produces about two hundred fifty-seven million of equity, or twenty-five dollars and seventy-one cents per share with ten million shares. Compare that to the hypothetical thirty-dollar quote. The difference is conditional on the model and does not imply an inevitable price correction. Check the timing of the share count, dilution, market value of debt where relevant, preferred securities, minority interests and other claims that could affect equity."
          },
          {
            "title": "Sensitivity: WACC and terminal growth",
            "visual": [
              "At 9% / 2%: $28.72 per share",
              "At 10% / 2.5%: $25.71",
              "At 11% / 2%: $20.55",
              "At 10% / 3%: $27.54"
            ],
            "speech": "One model can produce different results without changing the first five operating cash flows. Holding other assumptions constant, a higher discount rate reduces present value and a higher sustainable terminal growth assumption increases it. Compare the discount rate and growth combinations shown, all based on the same projected operating cash flows, cash, debt and share count. A sensitivity table is more honest than a point estimate presented to the cent. The analyst should test combinations that are economically plausible and explain the reasons, not tune assumptions until the model equals today's price."
          }
        ]
      },
      {
        "title": "Reinvestment, expectations and historical evidence",
        "topics": [
          {
            "title": "Growth requires reinvestment",
            "visual": [
              "Growth approximately reinvestment rate × return on capital",
              "NOPAT $40m",
              "Return on incremental capital 12%",
              "Growth 3% implies 25% reinvestment"
            ],
            "speech": "A company cannot generally grow indefinitely without reinvestment. A simplified steady-state relation expresses growth as the reinvestment rate multiplied by return on invested capital. At twelve percent return on incremental capital, sustaining three percent growth implies twenty-five percent reinvestment. If after-tax operating profit is forty million, that means ten million of modeled annual reinvestment. A terminal cash flow assumption that uses high growth with no additional investment deserves skepticism unless supported by the economics. When returns approximate the cost of capital, additional growth may add limited economic value. Distinguish accounting returns from expected incremental returns."
          },
          {
            "title": "Bear, base and bull assumptions",
            "visual": [
              "Bear: volume weakness, margin pressure",
              "Base: moderate growth and investment",
              "Bull: stronger adoption, disciplined costs",
              "Test internally coherent cash paths"
            ],
            "speech": "Build alternative cases with different operating assumptions rather than manipulating only the terminal multiple. A bear case might combine weak volume, lower utilization, margin pressure and tighter financing. A base case might assume modest expansion with reinvestment appropriate to its growth. A bull case could reflect stronger adoption while including the cost of growth. Consider liquidity and solvency if downside scenarios create negative cash flow. Assigning probabilities is a judgment, not a fact; if you choose to probability-weight outcomes, disclose the estimated weights. Avoid confusing the most optimistic outcome with expected value."
          },
          {
            "title": "Reverse DCF: expectations embedded in price",
            "visual": [
              "Market quote $30",
              "Implied equity value $300m",
              "Simplified EV $370m",
              "Ask which cash-flow assumptions support that EV"
            ],
            "speech": "A reverse discounted cash flow starts from the market's enterprise value and asks which assumptions would reproduce it. Here the hypothetical quote of thirty dollars implies three hundred million of equity and three hundred seventy million of simplified enterprise value. Our base case produced a lower value. Rather than conclude the market is wrong, solve for a plausible combination of future sales growth, operating margin, reinvestment and discount rate that reconciles the model with the quote. Compare the implied operating results to industry capacity and competitive conditions. Many combinations can fit the same price, so document the assumption being solved."
          },
          {
            "title": "Historical source: Apple segment economics",
            "visual": [
              "FY2024 products gross margin 37.2%",
              "FY2024 services gross margin 73.9%",
              "FY2024 services sales $96.169bn",
              "Source: Apple 2024 Form 10-K"
            ],
            "speech": "Consider the historical Apple filing we studied in lesson eleven. The company reports fiscal 2024 products gross margin of thirty-seven point two percent and a services margin of seventy-three point nine percent. Services sales were ninety-six point one six nine billion. These reported facts highlight why a consolidated model must consider mix. A hypothetical shift toward services may support margins, but revenue recognition, growth, regulation and costs all affect the result. A professional valuation model would forecast categories and reconcile to consolidated statements. We do not apply a current Apple quote or make a target-price recommendation here."
          },
          {
            "title": "Judgment check: a low multiple",
            "visual": [
              "Peer A 10x earnings, shrinking profits",
              "Peer B 22x, higher expected durable growth",
              "Evaluate financing and return on new capital",
              "Low multiple is not proof of undervaluation"
            ],
            "speech": "Imagine Peer A trading at ten times trailing earnings while profits are expected to decline, and Peer B at twenty-two times earnings with expansion expected. A low multiple alone cannot tell us which is more attractive. The implied market assumptions may differ on future growth, risk, required investment, financing and earning quality. Examine cash conversion, industry structure, concentration, and sensitivity to rate and margin changes. The value argument must be grounded in the gap between plausible outcomes and what is priced, not a simplistic ranking. A risky company can have a high modeled return requirement for a sound economic reason."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Graded valuation exercise",
        "visual": [
          "Equity $240m, debt $80m, cash $20m, 8m shares",
          "Normalized EBITDA $40m, EPS $1.50",
          "Peer EV/EBITDA 6.0x to 8.0x",
          "Compute EV, multiples and implied price range"
        ],
        "speech": "Pause the video and complete a simplified valuation worksheet. Start with two hundred forty million of equity market value, eighty million of debt and twenty million of cash. There are eight million shares, normalized EBITDA of forty million and earnings per share of one dollar fifty. Calculate enterprise value, the implied current quote, price-to-earnings, enterprise-to-EBITDA, and the per-share range produced by peer multiples of six and eight times. Write one assumption about comparison quality and one reason that EBITDA might not accurately represent free cash flow. This is a classroom exercise, not a live trading simulation."
      },
      "solution": {
        "title": "Solution and grading rubric",
        "visual": [
          "EV $300m",
          "Quote $30 and P/E 20x",
          "EV/EBITDA 7.5x",
          "Peer EV $240m–$320m → $22.50–$32.50 per share"
        ],
        "speech": "The simplified enterprise value is three hundred million. Dividing two hundred forty million equity value by eight million shares yields thirty dollars. At one dollar fifty earnings per share, the price-to-earnings ratio is twenty. Three hundred million divided by forty million EBITDA gives seven point five times. Peer valuations generate enterprise values from two hundred forty to three hundred twenty million. Subtract sixty million net debt and divide by eight million shares, to obtain twenty-two dollars fifty through thirty-two dollars fifty. Award four points each for enterprise value, quote and P/E, EV multiple, range, and a meaningful limitations explanation."
      }
    },
    "quiz": [
      [
        "Which cash flows are discounted at WACC in a firm-level DCF?",
        "Free cash flows to the firm (FCFF).",
        "The discount rate and claim represented by cash flow must match."
      ],
      [
        "Equity value is $240m, debt $80m and available cash $20m. Simplified EV?",
        "$300m.",
        "Add debt and subtract available cash from equity market value."
      ],
      [
        "Why must perpetual growth be below WACC?",
        "The steady-state perpetuity formula requires a positive WACC minus growth denominator.",
        "Growth assumptions must also be economically sustainable and supported by reinvestment."
      ]
    ],
    "tools": [
      [
        "Stock research",
        "/research/stocks"
      ],
      [
        "Stock comparison",
        "/research/compare"
      ]
    ],
    "sourceLinks": [
      {
        "label": "Aswath Damodaran, NYU Stern, approaches to valuation",
        "href": "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/lectures/approach.html"
      },
      {
        "label": "Firm cash-flow valuation framework",
        "href": "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/lectures/fcff.html"
      },
      {
        "label": "Terminal value",
        "href": "https://pages.stern.nyu.edu/adamodar/New_Home_Page/littlebook/terminalvalue.htm"
      },
      {
        "label": "Apple fiscal 2024 annual Form 10-K",
        "href": "https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm"
      }
    ],
    "revised": true
  },
  {
    "slug": "earnings-reports-and-stock-catalysts",
    "title": "Earnings Reports and Stock Catalysts",
    "module": "fundamentals",
    "summary": "Interpret earnings releases, GAAP versus adjusted measures, consensus expectations, guidance, event timing and catalyst evidence, including a documented historical Apple case.",
    "objectives": [
      "Identify the release, filing, fiscal period and public-availability time.",
      "Calculate growth, reported-to-adjusted bridges, surprises and relative returns.",
      "Evaluate guidance and catalysts without claiming that a price move proves causality."
    ],
    "chapters": [
      {
        "title": "Original filings and comparison standards",
        "topics": [
          {
            "title": "Where an earnings event appears",
            "visual": [
              "Issuer investor-relations release",
              "8-K and financial exhibit where applicable",
              "Conference call and prepared remarks",
              "Subsequent 10-Q or annual 10-K"
            ],
            "speech": "Start with the original issuer disclosure. A press release may include summarized results, management commentary and tables. A current report on Form eight K may provide the release as an exhibit for a U.S. public company. The quarterly or annual report provides more detailed statements and notes. The conference call may give context and answer questions, but spoken guidance must be dated and attributed, and exact language matters. The reporting calendar can change. Record fiscal period end, release date, time zone, session context and the first time the information was actually accessible. Never infer a timestamp from a date alone."
          },
          {
            "title": "Fiscal period versus publication date",
            "visual": [
              "Quarter ended September 30",
              "Release October 24",
              "Trading observation October 25",
              "Statements refer to the fiscal quarter, not disclosure day"
            ],
            "speech": "Imagine a quarter ended September thirtieth, with results released October twenty-fourth. That disclosure is information about a prior operating period. Price reactions can begin after publication, during a subsequent eligible session, or when related information becomes known earlier. This difference is fundamental in historical studies: you cannot use the quarter-end date as the moment investors knew reported results. Record the actual time and source, including corrections or updates. If you cannot verify the timestamp, disclose the limitation and choose an event definition that does not pretend to know the intraday sequence."
          },
          {
            "title": "Three distinct comparison bases",
            "visual": [
              "Prior-year quarter: business growth",
              "Prior-quarter: sequential change",
              "Consensus or own forecast: expectation surprise",
              "Use the same fiscal and accounting basis"
            ],
            "speech": "There are at least three comparisons. Year-over-year change measures performance relative to a comparable prior-year period. Sequential change compares the immediately preceding reporting period and may be affected by seasonality. Expectation surprise compares a reported result with a forecast that was available before release. The measures answer different questions. A company may report year-over-year growth but disappoint a more optimistic consensus. Conversely, declining revenue could exceed a depressed expectation. Match reported versus adjusted definitions, currencies, share bases and fiscal periods before computing a surprise. Record the snapshot date of any estimate."
          },
          {
            "title": "Revenue and margin bridge",
            "visual": [
              "Prior revenue $500m and gross margin 40%",
              "Current revenue $550m and gross margin 38%",
              "Gross profit $200m → $209m",
              "Revenue +10%",
              "gross profit +4.5%"
            ],
            "speech": "Our fictional issuer grows revenue from five hundred to five hundred fifty million, or ten percent. Gross margin falls from forty to thirty-eight percent. Gross profit increases from two hundred to two hundred nine million, only four point five percent. More revenue did not generate proportional gross profit. Bridge the change: an extra fifty million at the prior margin would produce twenty million incremental gross profit, but the two-percentage-point lower margin on current revenue reduces that by eleven million. The net increase is nine million. Ask whether pricing, product mix, input costs or capacity utilization explain the margin pressure."
          },
          {
            "title": "Operating income and incremental margin",
            "visual": [
              "Prior operating expenses $120m",
              "Current expenses $134m",
              "EBIT $80m → $75m",
              "EBIT margin 16.0% → 13.6%"
            ],
            "speech": "The prior period had one hundred twenty million operating expenses, leaving eighty million operating profit. The current period has one hundred thirty-four million expenses; with two hundred nine million gross profit, operating income is seventy-five million. Revenue rose but operating income fell six point two five percent. Operating margin decreased from sixteen percent to about thirteen point six percent. An incremental operating margin based on profit change divided by incremental revenue is negative ten percent. This tells us incremental revenue was accompanied by higher operating cost and weaker gross margins. It does not establish whether these expenses generate valuable future benefits."
          },
          {
            "title": "EPS bridge and share-count effects",
            "visual": [
              "Prior common earnings $60m / 30m diluted shares = $2.00",
              "Current earnings $58m / 28m shares = $2.07",
              "EPS +3.6%, net income −3.3%",
              "Read the diluted EPS note"
            ],
            "speech": "A hypothetical prior quarter produced sixty million of income attributable to common and thirty million diluted weighted average shares, giving two dollars earnings per share. Current common income falls to fifty-eight million, but diluted shares fall to twenty-eight million. The resulting EPS is about two dollars and seven cents, or roughly three point six percent higher using unrounded values, even though common earnings fell. Share repurchases, equity awards and share count timing can affect the result. Do not infer improving business profitability from EPS growth alone. Reconcile earnings and denominator separately."
          },
          {
            "title": "A surprise is relative to a dated expectation",
            "visual": [
              "Consensus sales $540m",
              "Actual $550m → +$10m / +1.85%",
              "Consensus EPS $2.10",
              "Actual $2.07 → −$0.03 / about −1.43%"
            ],
            "speech": "Suppose the matched pre-release revenue consensus was five hundred forty million dollars and actual revenue was five hundred fifty million. The company exceeded that estimate by ten million, or about one point eight five percent. Assume the consensus diluted EPS, using the same presentation, was two dollars and ten cents, while reported rounded EPS was two dollars and seven cents. The EPS shortfall is three cents, approximately one point four three percent. This is mixed rather than a uniformly strong or weak release. Consensus availability, number of estimates, definition and freshness affect interpretation. A zero or negative baseline makes percentage surprises awkward."
          }
        ]
      },
      {
        "title": "Earnings quality, guidance and estimates",
        "topics": [
          {
            "title": "Quality of earnings: bridge reported to adjusted",
            "visual": [
              "Reported income includes restructuring or tax effect",
              "Adjustment must be clearly identified",
              "Reconcile reported and adjusted measures",
              "Check recurring adjustments and cash consequences"
            ],
            "speech": "The reported measure is your starting point. A company may also provide non-GAAP results excluding certain expenses, taxes, gains or other items. Analyze the reconciliation, not merely the adjusted headline. Identify which item was excluded, whether it affects cash now or later, its recurrence across years, and whether comparable prior-period items were handled consistently. A restructuring charge may reflect real cost. Stock-based compensation may not consume cash at recognition but has economic consequences. Taxes can materially affect EPS without changing the operating revenue story. Distinguish the reported accounting result from management's alternative presentation and from an analyst's independently normalized estimate."
          },
          {
            "title": "Cash generation and earnings quality",
            "visual": [
              "Reported profit $58m",
              "CFO $35m",
              "Receivables increase $18m",
              "Inventory increase $12m",
              "Inspect cash bridge and collection assumptions"
            ],
            "speech": "A fictional company reports fifty-eight million in profit and only thirty-five million of operating cash flow. Increased receivables and inventory absorb cash, and the actual indirect cash flow reconciliation includes other adjustments. Trailing cash flow could decline because customers pay more slowly, capacity is being built, or inventory has accumulated. Review accounts receivable aging if available, allowance policy, inventory management, contractual payment terms and seasonality. One quarter is often insufficient to characterize a conversion trend. Compare multiple quarters and the same seasonal periods. A large profit-to-cash gap deserves investigation; it does not independently prove manipulation."
          },
          {
            "title": "Segment and KPI analysis",
            "visual": [
              "Reported consolidated sales",
              "Product or geography mix",
              "Volume, price, retention or backlog",
              "Match KPI definition and historical series"
            ],
            "speech": "A consolidated earnings report can conceal significant differences across business lines. Analyze segments and material operating metrics that link reported results to business drivers. For a subscription company, churn, recurring revenue and customer growth may matter. For a manufacturer, unit shipments, price realization and capacity utilization may matter more. Read the issuer's definitions: bookings are not necessarily recognized revenue, backlog may have cancellation terms, and adjusted KPIs can change methodology. Do not invent an equivalent comparison when a metric's definition changes. Record whether data is reported, computed from disclosures, estimated by management or not available."
          },
          {
            "title": "Guidance is a conditional forecast",
            "visual": [
              "Old annual guidance $2.00–$2.20 EPS",
              "New $1.70–$1.90",
              "Midpoint $2.10 → $1.80",
              "Midpoint change −14.3%"
            ],
            "speech": "Suppose a fictional company previously guided annual earnings per share to two dollars through two dollars twenty. Its midpoint was two dollars ten. New guidance is one dollar seventy to one dollar ninety, midpoint one dollar eighty. That represents a reduction of about fourteen point three percent. A quarter could exceed expectations while annual guidance is lowered. Ensure the guidance ranges refer to the same fiscal year and accounting definition. Read assumptions about currency, demand, gross margin and unusual charges. Management may not give a new outlook, or may communicate qualitative conditions. Silence is not a numerical forecast."
          },
          {
            "title": "Model revision after the event",
            "visual": [
              "Pre-release revenue forecast $2.2bn",
              "Updated $2.15bn",
              "Pre-release operating margin 16%",
              "Updated 14%",
              "EBIT forecast $352m → $301m"
            ],
            "speech": "Build the revision through drivers, rather than blindly copying a headline. A fictional pre-release model expected two point two billion of sales and a sixteen percent operating margin, giving three hundred fifty-two million operating profit. New evidence leads the analyst to model two point one five billion sales and fourteen percent margin. Implied operating profit is three hundred one million, down fifty-one million or about fourteen point five percent. Map the changes into taxes, reinvestment and cash flow if valuing the company. Distinguish formally issued guidance from the analyst's new assumptions and what evidence justifies them."
          }
        ]
      },
      {
        "title": "Catalysts, event timing and research design",
        "topics": [
          {
            "title": "Identify the catalyst and its transmission",
            "visual": [
              "Event: new material information",
              "Channel: revenue, costs, risk, capital structure or timing",
              "Evidence: original dated disclosure",
              "Effect: conditional scenario, not guaranteed price move"
            ],
            "speech": "A catalyst is a development that can change market expectations. Earnings, guidance, regulation, litigation, product launches, financing, mergers or material customer changes may all matter. But merely finding an event does not establish its magnitude or direction. Write the mechanism: does it change expected revenue, margins, investment, financing or probability of a particular outcome? Separate announcement, regulatory approval, completion and actual economic impact; a merger announcement may not mean completion. Build a scenario with explicit assumptions. The original report establishes what was announced, while our valuation response is an analytical judgment."
          },
          {
            "title": "Event timing and price observation",
            "visual": [
              "After-hours announcement: define eligible session",
              "Pre-event close $50",
              "Next-session close $47",
              "Simple close-to-close return −6%"
            ],
            "speech": "A classroom issuer closes at fifty dollars before an after-hours release. Its next regular-session closing price is forty-seven, implying a simple close-to-close return of negative six percent. The observed return includes all information and market conditions during that interval. If using after-hours quotes, label the venue, time and liquidity context; the next official regular-session close may differ substantially. A delayed chart cannot establish execution at the release. For a backtest, define what observations were available and what prices could plausibly be modeled. Never describe a hypothetical close-based return as an actual achievable trade."
          },
          {
            "title": "Benchmark adjustment: descriptive, not causal",
            "visual": [
              "Stock return −6%",
              "Broad market −2%",
              "Simple market-adjusted return −4 percentage points",
              "More rigorous models estimate normal return separately"
            ],
            "speech": "If the market declined two percent over the same observation window and our fictional stock fell six percent, simple market-adjusted return is negative four percentage points. This is a descriptive comparison, not proof that earnings caused exactly four percentage points of loss. An event study may estimate normal returns using a pre-event estimation window and a market or factor model, then analyze abnormal returns and uncertainty. Results depend on model specification, window choice, confounding announcements and sample selection. Match benchmarks to the security and interval; use consistent price or total returns and investigate sector and macro news."
          },
          {
            "title": "Event-study design and bias",
            "visual": [
              "Choose event and pre-event estimation window",
              "Define return horizon before looking",
              "Include all eligible observations",
              "Avoid look-ahead and overlapping event contamination"
            ],
            "speech": "To conduct an event study, first define eligibility and event time. Use a pre-event period for estimating a benchmark relationship if that is your chosen methodology. Specify the reaction window in advance, such as the first regular session following publication or a multi-session window. Include all eligible events, not only famous winners and losers. Account for repeated events, correlated observations, changes in liquidity, dividends and corporate actions. If multiple material announcements occur together, report the ambiguity. An apparent average abnormal return may depend on a handful of extreme observations. Investigate the distribution, sample size and uncertainty."
          }
        ]
      },
      {
        "title": "Historical disclosure and other event mechanisms",
        "topics": [
          {
            "title": "Historical case: Apple fiscal Q4 2024",
            "visual": [
              "Quarter ended September 28, 2024",
              "Release October 31, 2024",
              "Revenue $94.9bn, +6% YoY as reported",
              "Source: Apple earnings release / SEC exhibit"
            ],
            "speech": "Now examine an actual original earnings release. Apple announced fiscal fourth quarter 2024 results on October thirty-first, 2024, for the quarter ended September twenty-eighth. It stated quarterly revenue of ninety-four point nine billion dollars, up six percent year over year, with diluted earnings per share of ninety-seven cents. This is a historical case using issuer-disclosed figures, not a report of current results. A professional analyst would match each amount to the source table and compare equivalent periods. The release itself provides a useful example of why top-line growth and GAAP net income or EPS can tell different stories."
          },
          {
            "title": "Apple: GAAP versus alternate EPS",
            "visual": [
              "Reported diluted EPS $0.97",
              "Issuer EPS excluding specified charge $1.64",
              "Difference $0.67 per diluted share",
              "Charge relates to European State Aid decision"
            ],
            "speech": "In that release Apple disclosed diluted EPS of ninety-seven cents and stated that excluding a specified one-time charge connected to the reversal of a European court State Aid decision, diluted EPS was one dollar sixty-four. The difference is sixty-seven cents per diluted share. Keep the issuer's alternative measure explicitly labeled; do not silently replace the reported accounting figure. Verify the reconciliation and accompanying tax and legal notes, and assess whether the excluded item has real economic or cash consequences. Effects on underlying operating performance can differ from effects on reported tax expense and shareholders' cash."
          },
          {
            "title": "Apple: interpret mix and margin evidence",
            "visual": [
              "Historical FY2024 services sales $96.169bn",
              "Products gross margin 37.2%",
              "Services gross margin 73.9%",
              "Full-year figures are not quarterly measures"
            ],
            "speech": "The annual report provides additional context: fiscal 2024 services net sales totaled ninety-six point one six nine billion, while services gross margin was seventy-three point nine percent and products gross margin thirty-seven point two percent. These are full-year data, distinct from the quarter's metrics. We can use them to form questions about sales mix and recurring economics, but we must not combine quarterly earnings with an annual margin without appropriate labeling. Read the quarterly financial exhibit for quarterly values; use the annual filing to evaluate longer-term risks and business drivers. This is how primary sources complement one another."
          },
          {
            "title": "What we cannot infer from this release",
            "visual": [
              "No dated pre-release consensus in this case",
              "No verified session-specific price series shown",
              "No claim about cause of price change",
              "No current Apple investment conclusion"
            ],
            "speech": "We deliberately have not supplied a historical consensus snapshot or a price series for the Apple release in this exercise. Therefore we cannot assert whether Apple beat or missed a particular estimate, quantify a market reaction, or attribute a specific price move to the tax charge. The appropriate professional statement is that the company reported the figures shown and disclosed an alternative presentation excluding the specified charge. Further study would require a timestamped estimate archive, verified prices, benchmark returns and other relevant news. Not having sufficient evidence is a legitimate analytical conclusion."
          },
          {
            "title": "Other catalyst: financing and dilution",
            "visual": [
              "Hypothetical company issues 5m shares at $12",
              "Raises $60m before costs",
              "Prior 20m shares → 25m after",
              "Prior holders' proportional fraction becomes 80% of prior fraction"
            ],
            "speech": "An equity issuance can supply capital while reducing existing shareholders' percentage ownership. A fictional company issues five million shares at twelve dollars, raising sixty million before issue costs. Existing twenty million shares become a total of twenty-five million. A holder who does not participate has eighty percent of their prior proportional ownership. The economic impact depends on issue price, transaction costs, the company's capital needs and expected returns on new funds. A financing catalyst is not automatically bearish or bullish. Distinguish actual issued shares from authorization, a shelf registration, or conditional financing that may never be used."
          },
          {
            "title": "Other catalyst: deal or regulatory milestone",
            "visual": [
              "Announcement versus signed agreement",
              "Conditions and approvals",
              "Financing, consideration and timeline",
              "Scenario probability is judgment"
            ],
            "speech": "A merger, regulatory decision or major contract can affect future cash flows and uncertainty. Read the original announcement or filing and distinguish a signed agreement from negotiations. Identify consideration, conditions, financing, required approvals, possible termination provisions and the expected timeline. A reported contract value may depend on milestones, optional orders or future services; it is not necessarily near-term revenue. If examining probabilities of completion, identify them as analyst assumptions, not reported facts. Then test the potential operating and financial outcomes under a completion scenario and a failure scenario, instead of equating an announcement with a realized result."
          },
          {
            "title": "Institutional event note structure",
            "visual": [
              "What changed? quote original evidence",
              "Why it matters: numbers and mechanism",
              "What is priced: forecast comparison if available",
              "What could invalidate the thesis?"
            ],
            "speech": "A disciplined event note begins with the dated source and the specific disclosed change. Next summarize why the event matters financially, with calculated changes to the forecast or valuation assumptions. State the matched expectation basis if available and clearly identify missing estimates. Include a risk section: what could invalidate the interpretation, which follow-up dates matter, and what evidence you need. If the market moved, present the measured return and benchmark as observations, not as a statement of everyone's motive. This concise framework is suitable for analyst review because it is falsifiable, reproducible and explicit about uncertainty."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Graded earnings and catalyst exercise",
        "visual": [
          "Prior sales $400m, EBIT margin 15%",
          "Current sales $440m, EBIT margin 12%",
          "Consensus sales $430m",
          "Share price $25 → $23",
          "Market −2%"
        ],
        "speech": "Pause and analyze this classroom report. Calculate revenue growth, both operating profit levels, the change in operating profit, and the revenue surprise versus the specified matched consensus. Then calculate the simple stock return and market-adjusted return. Identify one question regarding earnings quality or future guidance and write a two-sentence event note. You do not have cash flow, detailed segment information or a timestamped price series beyond the stated closes. Treat those as limitations. The purpose is to separate actual disclosed values, calculations and the hypothesis that would guide further research."
      },
      "solution": {
        "title": "Exercise solution",
        "visual": [
          "Sales +10%",
          "EBIT $60m → $52.8m, −12%",
          "Revenue surprise +2.33%",
          "Stock −8%, simple market-adjusted −6 points"
        ],
        "speech": "Sales increased ten percent. The previous operating profit was sixty million, versus fifty-two point eight million now, a decline of twelve percent. Actual sales exceed the four-hundred-thirty-million estimate by ten million, or about two point three three percent. The stock declined from twenty-five to twenty-three dollars, an eight-percent simple return loss. Relative to the negative two percent market observation, simple market-adjusted return is negative six percentage points. Award four points each for growth, operating profit and change, revenue surprise, stock and benchmark calculations, and a well-qualified event note. Ask which costs or mixes drove the margin pressure."
      }
    },
    "quiz": [
      [
        "What comparison establishes an earnings surprise?",
        "Actual results compared with a documented pre-release expectation on the same basis.",
        "Year-over-year growth and surprise answer different questions."
      ],
      [
        "Sales rise from $400m to $440m while margin falls from 15% to 12%. What happens to EBIT?",
        "It falls from $60m to $52.8m, or 12%.",
        "Sales growth does not ensure improved profitability."
      ],
      [
        "A stock falls 8% while its benchmark falls 2%. What is the simple relative return?",
        "Minus six percentage points.",
        "This arithmetic comparison does not establish causality."
      ]
    ],
    "tools": [
      [
        "Earnings calendar",
        "/earnings-calendar"
      ],
      [
        "Stock catalysts",
        "/catalysts"
      ]
    ],
    "sourceLinks": [
      {
        "label": "Apple, fiscal 2024 fourth-quarter release, October 31, 2024, fiscal quarter ended September 28",
        "href": "https://www.apple.com/newsroom/2024/10/apple-reports-fourth-quarter-results/"
      },
      {
        "label": "Original SEC exhibit 99.1",
        "href": "https://www.sec.gov/Archives/edgar/data/320193/000032019324000120/a8-kex991q4202409282024.htm"
      },
      {
        "label": "Apple fiscal 2024 annual Form 10-K",
        "href": "https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm"
      }
    ],
    "revised": true
  },
  {
    "slug": "insider-trading-and-insider-buying-analysis",
    "title": "Insider Trading and Insider Buying Analysis",
    "module": "disclosures",
    "summary": "Distinguish lawful disclosed transactions from illegal insider trading. Analyze Form 4 codes, ownership, purchase cost and a historical Occidental Petroleum filing.",
    "objectives": [
      "Distinguish lawful disclosed transactions from illegal insider trading and understand Section 16 reports.",
      "Reconstruct Form 4 codes, security classes, direct/indirect holdings and weighted purchase prices.",
      "Evaluate filed evidence with date, footnote, amendment and ownership controls."
    ],
    "chapters": [
      {
        "title": "Transaction law, filing structure and dates",
        "topics": [
          {
            "title": "Lawful transactions versus illegal insider trading",
            "visual": [
              "Public disclosures document reported transactions",
              "Trading on material nonpublic information can violate securities law",
              "Insider status alone does not establish misconduct",
              "Research only publicly available information"
            ],
            "speech": "Corporate directors, officers and certain large shareholders can buy or sell shares, subject to applicable law, reporting rules and issuer policies. The fact that a trade is reported does not itself establish that it was lawful or unlawful. Illegal insider trading involves circumstances governed by securities laws, including certain trading or tipping involving material nonpublic information and a breach of duty. Legal determinations depend on facts and legal standards, not a stock chart. Our research concerns public filings and public company disclosures. Do not speculate about confidential information, infer misconduct, or portray an insider transaction as guaranteed knowledge of future results."
          },
          {
            "title": "Who files Section 16 ownership reports",
            "visual": [
              "Directors and officers",
              "Certain greater-than-10% beneficial owners",
              "Form 3: initial ownership",
              "Forms 4 and 5: specified changes and reporting"
            ],
            "speech": "Section sixteen reporting applies to specified corporate insiders for covered securities, including officers, directors and certain beneficial owners of more than ten percent of a class. Form three generally records the initial report of ownership. Form four reports many changes in beneficial ownership and Form five covers certain annual reporting matters. These are different forms used for different reporting purposes, and there are exceptions and details in the instructions. A ten-percent owner may be an investment entity, rather than an executive. Record the relationship to the issuer instead of describing every reporting owner as a company manager."
          },
          {
            "title": "The important dates and availability",
            "visual": [
              "Transaction date ≠ filing date",
              "Form 4 generally due by second business day, subject to rules",
              "EDGAR acceptance timestamp",
              "Public availability controls historical analysis"
            ],
            "speech": "The Form four instructions generally require filing by the end of the second business day following execution of a reportable transaction, subject to the applicable definitions and reporting rules. An analyst needs both execution date and filing availability. Do not date a public signal to the trade date if the report appeared later. Record the EDGAR acceptance timestamp where available and distinguish filing date, amendment date and transaction date. In a historical return study, the first permissible information time for the public filing is its verified publication or availability time. A late report can be informative, but only from the point it becomes public."
          },
          {
            "title": "Read the issuer and reporting owner",
            "visual": [
              "Issuer name, CIK and ticker",
              "Reporting owner name and CIK",
              "Relationship: director, officer, 10% owner or other",
              "Joint filer and footnotes"
            ],
            "speech": "The issuer and reporting person are distinct entities. Identify the issuer by its name and Central Index Key, and treat the ticker as one identifier that can change. Identify each reporting owner by its own identifier, and read the role boxes. Some reports involve multiple owners or a chain of controlled entities. A parser that grabs the first owner and assigns that identity to every row can create a misleading data set. Preserve joint filing relationships and footnotes. Verify whose beneficial interest is reported, the security class and whether the disclosed position is direct or indirect."
          },
          {
            "title": "Table I versus Table II",
            "visual": [
              "Table I: non-derivative securities",
              "Table II: derivative securities",
              "Underlying share count is not current common ownership",
              "Review conversion or exercise mechanics"
            ],
            "speech": "Form four distinguishes non-derivative and derivative securities. Table one commonly includes common shares and other non-derivative holdings. Table two may include options, warrants, convertible instruments and other derivatives. The number of underlying common shares referenced by an instrument is not necessarily the number of issued common shares presently owned. Read the transaction code, exercise or conversion price, dates, and nature of beneficial ownership. Avoid adding potential shares from a warrant to a current common-share position without a defined dilution or exposure methodology. Different rights, prices and conditions create different economics."
          },
          {
            "title": "Transaction codes: do not flatten categories",
            "visual": [
              "P — open-market or private purchase",
              "S — open-market or private sale",
              "A — grant or award under specified rule",
              "F — withholding or delivery for exercise price or tax"
            ],
            "speech": "The SEC's ownership form codes provide the first classification. Code P describes an open-market or private purchase, and code S an open-market or private sale, for covered securities as specified in the code definitions. Code A can indicate a grant or award under the relevant rule. Code F can indicate securities delivered or withheld in connection with payment of exercise price or tax obligations. These are not all equivalent expressions of investor conviction. An increase in holdings through a compensation award is not necessarily an independent cash purchase. Check the footnotes even when the code appears straightforward."
          },
          {
            "title": "Additional codes and multi-leg transactions",
            "visual": [
              "M — specified exercise or conversion",
              "G — bona fide gift",
              "J — other transaction, review explanation",
              "A/D: acquired or disposed, not a purchase/sale code"
            ],
            "speech": "Code M can relate to the exercise or conversion of a derivative under the specified exemption. Code G indicates a bona fide gift. Code J requires reading the explanation of the transaction. Separately, the acquired or disposed indicator tells whether securities increased or decreased through the row. That indicator is not equivalent to the transaction code. An option exercise may result in a common share acquisition in Table one and a derivative disposal in Table two. Counting both as independent open-market buying doubles the economic signal. Link related rows where the original filing supports linkage rather than guessing from similar dates."
          },
          {
            "title": "Rule 10b5-1 and plan disclosures",
            "visual": [
              "Prearranged trading plans may satisfy conditions for an affirmative defense",
              "Look for reported plan checkbox and adoption date",
              "Do not infer timing motive",
              "Check issuer disclosures and regulatory instructions"
            ],
            "speech": "Rule ten B five dash one provides an affirmative defense framework under specified conditions for certain trading arrangements established before the person becomes aware of material nonpublic information. Amendments created additional requirements and related disclosures, including a checkbox indicating whether a reported transaction was pursuant to an arrangement intended to meet the affirmative-defense conditions. Look for plan information, footnotes and issuer disclosures on adoption or termination. A checkbox alone does not prove all conditions were satisfied. Nor does a missing flag establish illegal trading. Distinguish a report's stated facts from any inference about intent."
          }
        ]
      },
      {
        "title": "Transaction economics and reconciliation",
        "topics": [
          {
            "title": "Worked example: distinguish purchase from award",
            "visual": [
              "Fictional officer P: 10,000 shares × $25 = $250,000",
              "A: 50,000 shares granted",
              "F: 15,000 shares withheld",
              "Cash purchase value is $250,000, not all acquisitions"
            ],
            "speech": "Our hypothetical officer purchases ten thousand common shares at twenty-five dollars, with code P. This is a reported purchase of two hundred fifty thousand dollars based on the stated price and quantity. In the same period the officer receives a fifty-thousand-share grant, and fifteen thousand shares are withheld for tax obligations. It would be erroneous to brand all sixty thousand acquired shares as cash purchases, or to interpret the withheld shares as a discretionary market sale. Keep transaction classes separate and examine the explanatory notes. The net holding change across those rows can be calculated if they refer to the same ownership bucket."
          },
          {
            "title": "Holdings before and after",
            "visual": [
              "Beginning holding 100,000 shares",
              "Purchase +10,000",
              "Grant +50,000 and withholding −15,000",
              "Ending 145,000, net +45%",
              "Purchase relative to beginning = 10%"
            ],
            "speech": "Suppose the officer began with one hundred thousand shares in the same ownership bucket. Adding the ten-thousand purchase and fifty-thousand grant, then subtracting fifteen-thousand withheld shares, yields one hundred forty-five thousand. The total holding rose forty-five percent, while the open-market or private purchase relative to initial direct holdings was ten percent. This illustrates why percent change in holdings and dollar value of qualifying purchases answer different questions. Check reported post-transaction ownership, multiple share classes, direct versus indirect buckets and any intervening changes. Do not mechanically derive prior ownership across unrelated accounts."
          },
          {
            "title": "Aggregate weighted purchase cost",
            "visual": [
              "20,000 shares at $18 = $360,000",
              "30,000 shares at $20 = $600,000",
              "Total 50,000 shares, $960,000",
              "Weighted mean price $19.20"
            ],
            "speech": "Two purchases of twenty thousand shares at eighteen dollars and thirty thousand shares at twenty dollars total fifty thousand shares at an estimated nine hundred sixty thousand dollars consideration before costs. The share-weighted average price is nineteen dollars and twenty cents. The ordinary average of eighteen and twenty is nineteen, which is incorrect for unequal amounts. A filing may report a weighted average price within a range, so shares times price yields an approximate disclosed transaction value, not necessarily exact cents paid. Avoid rounding source prices prematurely and preserve footnotes that describe execution ranges."
          },
          {
            "title": "Direct and indirect ownership",
            "visual": [
              "D: directly reported beneficial holdings",
              "I: indirect ownership through an entity, trust or other relationship",
              "Shared chains can report the same underlying shares",
              "Do not sum without resolving the relationship"
            ],
            "speech": "An insider may hold securities directly or through entities, trusts or family arrangements under relevant beneficial ownership rules. The filing indicates direct or indirect and may explain the ownership in notes. Several reporting persons can have a relationship to the same economic position. The mere presence of three names does not imply three separate purchases. A professional data pipeline keeps original reporting rows, resolves underlying transactions where supported, and retains relationships rather than discarding or multiplying them. If the chain is not clear, flag unresolved ambiguity and do not publish an exact aggregated total without evidence."
          },
          {
            "title": "Amendments and duplicate controls",
            "visual": [
              "Raw key: accession + table + row",
              "Track Form 4/A and corrections",
              "Canonical economic transaction only when evidence supports it",
              "Retain original and amendment lineage"
            ],
            "speech": "A raw filing is not the same thing as a unique economic event. Use accession number, table and row to identify the original record. Follow amendments and corrected filings; an amendment may change amount, date, code, owner or footnotes rather than create a fresh purchase. Preserve source lineage so the analyst can see both original and revised information. Joint filings may share the same reported transaction. Do not deduplicate solely on date and quantity, since genuine separate transactions can match. Normalize issuer identity, share class and owner identity, then decide whether rows represent the same underlying movement."
          }
        ]
      },
      {
        "title": "Interpretation, risk and study design",
        "topics": [
          {
            "title": "Interpret purchases in context",
            "visual": [
              "Dollar size relative to position and issuer",
              "Role and frequency",
              "Transaction economics and source details",
              "No evidence of motive or expected return from transaction alone"
            ],
            "speech": "A purchase can motivate a research question about alignment or capital deployment. Compare it with the person's disclosed ownership and prior transactions, and the issuer's overall size and liquidity. A large absolute purchase by a very large controlling owner may represent a modest relative change. A small purchase by an officer can be proportionally meaningful. Do not infer personal wealth when it is not publicly documented. A purchase could reflect a variety of lawful motivations, and future prices may move against the insider. An analyst should examine business fundamentals, valuation, risk and recent public disclosures before assigning importance to the signal."
          },
          {
            "title": "Sales, liquidity and portfolio constraints",
            "visual": [
              "A sale can be planned, tax-related, diversification or other reasons",
              "Review code, plan flag and footnotes",
              "Distinguish voluntary sales from withholding",
              "No assertion of motive without documented evidence"
            ],
            "speech": "An insider sale is not automatically evidence of pessimism. Owners can have liquidity needs, tax obligations, planned dispositions, or portfolio diversification considerations. Some transactions are disclosed under specific codes and plan details, while the precise personal reason may not be available. Check the filing instead of attaching a story. Examine magnitude relative to the reported position, frequency and any documented plan. An apparent sell cluster may reflect synchronized compensation vesting. It may also involve real discretionary sales. Classify the events accurately and investigate evidence, but do not use a label to declare why an individual acted."
          },
          {
            "title": "Cluster analysis with a defined method",
            "visual": [
              "Window: 30 calendar days after public availability",
              "Distinct eligible reporting owners",
              "Qualifying P transactions only in classroom screen",
              "Resolve joint ownership and related events"
            ],
            "speech": "A cluster screen seeks multiple independent qualifying purchases over a documented window. Define inclusion rules before looking at outcomes: a thirty-calendar-day observation window, qualifying code P transactions on common shares, distinct owners, and original availability dates. Remove or flag shared economic purchases that appear in multiple joint-owner reports. An aggregated dollar count should use reported prices and quantities only when known, and include the calculation basis. Compare the event with an appropriate universe of issuers, since large companies may report transactions more often. Clustering is a research feature, not proof that an event predicts returns."
          },
          {
            "title": "Historical test design",
            "visual": [
              "Point-in-time public disclosure",
              "Eligible universe with delisted names where possible",
              "Benchmark-adjusted returns and costs",
              "Report sample size, dispersion and uncertainty"
            ],
            "speech": "To evaluate whether a public insider signal has predictive value, build a point-in-time data set with transaction, filing and availability dates. Select only data available by the simulated observation time. Include all eligible issuers, including subsequently delisted names where data permits, rather than selecting current survivors. Predefine holding horizon, benchmark, price observation, liquidity assumptions and transaction costs. Analyze outcome distribution, not just the average winner. Control for overlapping observations and multiple testing; findings may not survive different windows or conditions. A historical association does not establish insider motive or guarantee a future result."
          }
        ]
      },
      {
        "title": "Historical case: Occidental Petroleum",
        "topics": [
          {
            "title": "Real filing: Occidental Petroleum",
            "visual": [
              "Issuer: OXY",
              "SEC Form 4 accession 0000950170-24-011524",
              "Earliest transaction February 1, 2024",
              "Joint reporting: Berkshire Hathaway and Warren Buffett"
            ],
            "speech": "Here is a real historical filing. Occidental Petroleum is the issuer, with ticker O X Y. The Form four accession number is shown on screen. The earliest reported transaction is February first, 2024. The joint report identifies Berkshire Hathaway and Warren Buffett among the reporting-owner relationships. The purpose is to read actual ownership data, not to endorse the company. Open the original filing, inspect Table one, review the ownership chain and read the price footnotes. Treat the reported quantities as historical, not today's holdings. This case illustrates why joint-report resolution is essential."
          },
          {
            "title": "Extract the first three common-stock rows",
            "visual": [
              "Feb 1: 1,485,345 shares at $57.3898",
              "Feb 1: 164,232 at $57.9832",
              "Feb 2: 1,246,920 at $57.1428",
              "All three: code P, acquired, indirect"
            ],
            "speech": "The first three reported common-stock purchase rows disclose one million four hundred eighty-five thousand three hundred forty-five shares at fifty-seven point three eight nine eight dollars; one hundred sixty-four thousand two hundred thirty-two shares at a weighted price of fifty-seven point nine eight three two dollars; and one million two hundred forty-six thousand nine hundred twenty shares at fifty-seven point one four two eight dollars. Each of these rows has code P, an acquisition indicator, and indirect ownership. The stated prices are weighted means; the footnotes give transaction ranges. This is a partial subset of the filing, not the full purchase total."
          },
          {
            "title": "Verify selected-row arithmetic",
            "visual": [
              "First 3 rows = 2,896,497 shares",
              "Estimated consideration $166,018,849.56",
              "Weighted average ≈ $57.3171",
              "These rows only, excluding remaining February 5 rows"
            ],
            "speech": "Multiply each quoted weighted-average price by the quantity of its row and add the estimated amounts. For the first three rows only, the selected total is two million eight hundred ninety-six thousand four hundred ninety-seven shares and approximately one hundred sixty-six point zero two million dollars. Dividing by total shares produces a weighted average of roughly fifty-seven point three one seven one dollars. Rounding the filing prices or individual amounts changes the estimate slightly. Two later common-stock purchase rows are also reported for February fifth; our calculation intentionally excludes them. Document your selection so nobody mistakes the subset for the filing total."
          },
          {
            "title": "The filing's ownership chain",
            "visual": [
              "Indirect common stock held through National Indemnity Company",
              "Berkshire ownership chain and Buffett interest explained",
              "Do not multiply shares by reporting-owner count",
              "Separate preferred stock and warrants from common purchases"
            ],
            "speech": "The footnotes explain that the shares are held indirectly through National Indemnity Company, a Berkshire subsidiary, and describe Berkshire's ownership chain and the beneficial interests reported by Warren Buffett. They also explain the effort to avoid double counting positions reported for subsidiaries. A professional analyst should not multiply the common-share purchases by the number of names in the filing. Separate the common-stock purchase rows from reported preferred stock holdings and warrants in Table two. Read the precise ownership qualifiers in the original disclosure; this report does not imply separate identical purchases by every related owner."
          },
          {
            "title": "Evidence note: what the filing proves",
            "visual": [
              "Reported P acquisitions with quantities and weighted prices",
              "Historical indirect holding relationship",
              "No proof of undisclosed motive, valuation or future return",
              "Cite original accession and public availability"
            ],
            "speech": "An accurate evidence note might state that the original joint report disclosed common-stock purchases on specified dates, with recorded quantities and weighted-average prices and an indirect ownership relationship. The analyst can estimate consideration for a defined subset. The report does not establish why a particular owner bought, the market's future response or an intrinsic value. If you have a verified acceptance timestamp, attach it to the observation. If you do not, do not claim a precise moment a market participant could act. This is the distinction between primary-source fact, computed amount and interpretation."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Graded case: reconstruct a filing",
        "visual": [
          "Fictional owner begins 80,000 shares",
          "P: 4,000 at $40 and 6,000 at $42",
          "A grant 10,000",
          "F withholding 3,000",
          "Same direct common-share ownership bucket"
        ],
        "speech": "Complete this classroom case. A reporting owner began with eighty thousand direct common shares. Two code P rows report four thousand shares at forty dollars and six thousand shares at forty-two. A grant added ten thousand shares, and withholding removed three thousand. Under the assumption that the rows belong to the same ownership bucket with no other movements, compute qualifying purchase shares, approximate consideration, weighted average purchase price, closing ownership and purchase size relative to the opening position. Explain why neither the grant nor withholding row should be described as a discretionary open-market purchase or sale."
      },
      "solution": {
        "title": "Solution and graded rubric",
        "visual": [
          "Purchase 10,000 shares",
          "$412,000 estimated value",
          "Weighted price $41.20",
          "Closing shares 97,000",
          "Purchases equal 12.5% of opening holding"
        ],
        "speech": "Qualifying purchases were ten thousand shares. Four thousand times forty is one hundred sixty thousand dollars; six thousand times forty-two is two hundred fifty-two thousand. Total is four hundred twelve thousand dollars with weighted average forty-one dollars twenty. Closing holding is eighty thousand plus ten thousand purchased plus ten thousand granted minus three thousand withheld, or ninety-seven thousand shares. Purchase shares were twelve point five percent of the beginning position. Award four points each for qualifying quantity and consideration, weighted price, closing holding, relative size, and proper classification with an evidence limitation. Do not infer the owner's motive."
      }
    },
    "quiz": [
      [
        "What does Form 4 transaction code P identify?",
        "An open-market or private purchase, subject to the form and its footnotes.",
        "An award, exercise or withholding is not automatically a discretionary purchase."
      ],
      [
        "Four thousand shares bought at $40 and six thousand at $42 have what estimated value?",
        "$412,000; weighted price $41.20.",
        "Sum quantity times reported price, then divide by the 10,000 purchased shares."
      ],
      [
        "What does a reporting owner’s purchase establish about future returns?",
        "No guaranteed return or demonstrated motive.",
        "Use the filing as dated evidence and consider other explanations."
      ]
    ],
    "tools": [
      [
        "Insider disclosures",
        "/insiders"
      ],
      [
        "Insider cluster research",
        "/insiders/cluster-buys"
      ]
    ],
    "sourceLinks": [
      {
        "label": "SEC ownership form codes",
        "href": "https://www.sec.gov/edgar/searchedgar/ownershipformcodes.html"
      },
      {
        "label": "SEC Form 4 instructions",
        "href": "https://www.sec.gov/files/form4.pdf"
      },
      {
        "label": "SEC insider trading arrangements and related disclosures",
        "href": "https://www.sec.gov/resources-small-businesses/small-business-compliance-guides/insider-trading-arrangements-and-related-disclosures"
      },
      {
        "label": "Original Occidental Petroleum Form 4, accession 0000950170-24-011524",
        "href": "https://www.sec.gov/Archives/edgar/data/315090/000095017024011524/xslF345X05/ownership.xml"
      }
    ],
    "revised": true
  },
  {
    "slug": "congressional-stock-trading-analysis",
    "title": "Congressional Stock Trading Analysis",
    "module": "disclosures",
    "summary": "Read original congressional transaction disclosures, model dollar ranges, separate reporting and availability dates, and avoid unsupported claims about motive or returns.",
    "objectives": [
      "Read official House and Senate disclosure records and classify transactions.",
      "Calculate interval bounds instead of inventing exact purchase amounts.",
      "Design point-in-time research without assuming motives, holdings or execution prices."
    ],
    "chapters": [
      {
        "title": "Reporting framework, obligations and dates",
        "topics": [
          {
            "title": "The disclosure framework",
            "visual": [
              "STOCK Act created periodic reporting requirements",
              "House and Senate ethics offices provide guidance",
              "Covered non-excepted transactions over $1,000",
              "Disclosure is distinct from a prohibition or legal finding"
            ],
            "speech": "The STOCK Act established periodic disclosure requirements for specified securities transactions by covered officials. The House and Senate ethics authorities publish reporting guidance and provide access to disclosure systems. Generally, the periodic transaction reporting obligation applies to covered transactions exceeding one thousand dollars in non-excepted securities, subject to the applicable rules. The existence of a report is a disclosure fact, not a determination about whether a particular trade complied with every law or ethics requirement. The purpose here is to study public financial disclosures, not render legal judgments. Consult the applicable official instructions when analyzing specific reporting obligations."
          },
          {
            "title": "Covered persons and ownership labels",
            "visual": [
              "Member, officer or other covered filer",
              "Self, spouse, dependent child and other applicable details",
              "Filer does not always equal account owner",
              "Follow the original owner field and official instructions"
            ],
            "speech": "A periodic transaction report names the filer, but the underlying transaction may relate to a person or ownership category covered by the disclosure system. Read the ownership column and official instructions rather than assuming the named filer personally selected or executed the trade. Do not infer responsibility or motivation from household membership. A disclosure may not provide account identifiers, complete holdings or the identity of an investment manager. Preserve the reported owner category without inventing missing information. If the field is ambiguous or incomplete, qualify your statement. This matters for deduplication, interpretation and responsible public research."
          },
          {
            "title": "Official data sources",
            "visual": [
              "House: Clerk financial disclosure portal and reports",
              "Senate: public financial disclosure system",
              "House Committee on Ethics guidance",
              "Senate Select Committee on Ethics guidance"
            ],
            "speech": "Begin with the official House Clerk financial disclosure portal or the Senate's public financial disclosure system. Download or inspect the actual report using its filing identifier. Read the original row and its context, including filing status, amendments, security description and owner. The ethics committees' guidance explains how covered transactions and deadlines work. Third-party aggregators can help locate records but every high-impact research claim should be traceable back to a source document. Pay attention to portal terms and applicable restrictions on the use of disclosure information. Do not rely on screenshots stripped of source dates and identifiers."
          },
          {
            "title": "Transaction threshold and exceptions",
            "visual": [
              "Covered transactions exceeding $1,000",
              "Not all assets require periodic reports",
              "Certain excepted investment funds can be exempt",
              "A missing PTR is not proof of zero holdings"
            ],
            "speech": "The general periodic reporting threshold of greater than one thousand dollars does not mean every financial asset or every trade is represented in these reports. Official guidance describes excepted investment funds and other exemptions or different reporting treatment. Publicly traded mutual funds and many ETFs may qualify as excepted investment funds under the relevant conditions. A transaction below a threshold, an exception, an unreported or delayed event, or a reporting distinction may affect what appears. The database is an incomplete view of covered disclosed activity. Never interpret an empty search as proof that an official owns nothing or executed no transactions."
          },
          {
            "title": "The deadline has two clocks",
            "visual": [
              "30 days after awareness or qualifying notification",
              "No later than 45 days after transaction",
              "Earlier applicable deadline controls",
              "Read the House or Senate rule for the specific situation"
            ],
            "speech": "The House ethics guidance describes the reporting deadline for covered transactions as the earlier of thirty days after becoming aware of the transaction or forty-five days after the transaction. Senate guidance similarly discusses thirty days after receiving written notification and an outer forty-five-day limit, subject to the applicable rules. This is not simply a universal forty-five-day reporting window. Record the transaction and notification dates shown on the form, if provided. A compliance determination requires the relevant rules and facts; do not automatically allege a violation using an aggregator's date difference."
          },
          {
            "title": "Four dates that must not be confused",
            "visual": [
              "Transaction date",
              "Notification date",
              "Filing or signature date",
              "Verified public availability and ingestion timestamp"
            ],
            "speech": "A transaction date is when the reported purchase or sale occurred. Notification date describes when the filer was notified, as applicable. A report may contain a signature or filing date, which is not necessarily the exact time the public could access the record. The availability timestamp is when the source was verifiably accessible; your ingestion timestamp may be later. For point-in-time research, record all these dates separately. Never backdate a public signal to transaction day. When only calendar dates are known, label that limitation and avoid claims involving an exact intraday delay or hypothetical executable entry."
          }
        ]
      },
      {
        "title": "Asset classification, range mathematics and amendments",
        "topics": [
          {
            "title": "Classify the actual asset and transaction",
            "visual": [
              "Purchase, sale, exchange or reported disposition",
              "Common stock versus options or other securities",
              "Exact security class and issuer",
              "Do not convert contract count to shares without terms"
            ],
            "speech": "Read the asset description and the transaction type recorded in the form. A common-share purchase differs from an option purchase or an exercise. An option's premium, strike, expiration, contract multiplier and underlying exposure may not be fully disclosed; a reported dollar band does not reliably reveal its precise share-equivalent exposure. Some rows describe bonds, Treasury securities, funds, or other instruments rather than operating-company stock. Normalize issuer and security class based on evidence, and keep unknown values explicitly unknown. An issuer name and ticker can change. Do not force an ambiguous instrument into the common-stock category."
          },
          {
            "title": "Dollar ranges are interval data",
            "visual": [
              "Reported band $1,001–$15,000",
              "Actual value within disclosed band, subject to report meaning",
              "Midpoint $8,000.50 is an approximation",
              "Never label midpoint exact transaction value"
            ],
            "speech": "Common financial disclosures use amount ranges rather than exact transaction dollars. A band of one thousand one through fifteen thousand dollars gives lower and upper bounds, not the actual amount. The arithmetic midpoint is eight thousand dollars and fifty cents. That midpoint may be useful as a convention in a model, but it is not evidence that the trade was executed near it. An analyst should preserve both bounds, distinguish a midpoint estimate from a reported amount, and handle exceptionally broad or open-ended categories without inventing a ceiling. A raw report that discloses only a range cannot justify exact dollars or exact share count."
          },
          {
            "title": "Aggregate interval arithmetic",
            "visual": [
              "Three buys each $1,001–$15,000",
              "Sum of lower bounds $3,003",
              "Sum of upper bounds $45,000",
              "Sum of midpoints $24,001.50, proxy only"
            ],
            "speech": "Suppose a classroom disclosure has three distinct qualifying purchases, each in the same one-thousand-one-to-fifteen-thousand-dollar range. The aggregate lower bound is three thousand three dollars; the aggregate upper bound is forty-five thousand. The midpoint convention sums to twenty-four thousand one dollar and fifty cents, because three times eight thousand dollars and fifty cents equals that amount. These are aggregate ranges for the specified rows, not exact total investment. Ensure each row represents a unique transaction and preserve currency, transaction category and amount basis."
          },
          {
            "title": "Net buying is not an exact figure",
            "visual": [
              "Purchases $15,001–$50,000",
              "Sales $1,001–$15,000",
              "Net lower bound $1",
              "Net upper bound $48,999",
              "Bounds do not identify exact flows"
            ],
            "speech": "For one fictional purchase band of fifteen thousand one to fifty thousand and one sale band of one thousand one to fifteen thousand, a conservative interval for net reported purchase minus sale value is purchase lower bound minus sale upper bound through purchase upper bound minus sale lower bound. That yields one dollar to forty-eight thousand nine hundred ninety-nine dollars. This scenario suggests positive net value across those intervals if all assumptions hold, but not an exact amount. Different securities, missing rows, exempt transactions and unknown ownership complicate interpretation. Preserve intervals and distinguish gross activity from net flow."
          },
          {
            "title": "When a net direction is uncertain",
            "visual": [
              "Purchases $1,001–$15,000",
              "Sales $1,001–$15,000",
              "Net interval −$13,999 to +$13,999",
              "Both positive and negative outcomes are possible"
            ],
            "speech": "Now suppose one purchase and one sale each have the one-thousand-one-to-fifteen-thousand range. Subtract the upper sale bound from the lower purchase bound to get negative thirteen thousand nine hundred ninety-nine; subtract the lower sale bound from the upper purchase bound to get positive thirteen thousand nine hundred ninety-nine. The direction of net activity is indeterminate. A midpoint-based net of zero might mask a substantial purchase or sale imbalance. A professional dashboard should represent the ambiguity, avoid false precision, and disclose the treatment of open-ended bands. The existence of both transaction types does not establish divestment or accumulation."
          },
          {
            "title": "Why we cannot infer shares or returns",
            "visual": [
              "Transaction value range is not execution price",
              "Trade price cannot be reconstructed from daily closing quote",
              "Position cost basis and sale pairing unknown",
              "Do not claim exact profit"
            ],
            "speech": "If the report gives an amount range but not quantity or executed price, a historical daily close cannot reconstruct the number of shares bought. The reported transaction could have occurred at a different time or price, and may include instruments with different pricing conventions. Similarly, a later reported sale does not necessarily correspond to the earlier purchase. Cost basis, lots, fees, taxes, other holdings and dividends may be unknown. A modeled return on a public-information strategy can be calculated using explicit assumptions, but it is not the official's realized performance. Never present an exact profit figure from insufficient disclosure data."
          },
          {
            "title": "Amendment-aware source lineage",
            "visual": [
              "Record chamber, filing ID, row index, status",
              "Preserve original and amended versions",
              "De-duplicate verified same event",
              "Do not collapse distinct identical-looking trades"
            ],
            "speech": "A data pipeline should retain the chamber, source filing identifier, document version and raw row index. Compare amendment and original reports before treating a corrected row as new activity. An amendment might update owner, amount, date, classification or asset label; maintain a traceable record of the change and the time the correction became public. Similar transactions on one date may still be distinct. Do not deduplicate solely by name, ticker, date and amount band. Use source lineage, filing status and supporting text. If the evidence is insufficient to resolve overlap, flag the record rather than count it with false confidence."
          },
          {
            "title": "Normalize securities cautiously",
            "visual": [
              "Original asset name and type code",
              "Class, symbol and issuer identity",
              "Ticker changes and corporate actions",
              "Record mapping confidence and unknown fields"
            ],
            "speech": "Search tools often rely on tickers while a disclosure may identify an asset in prose. Keep the original security label, determine the security type and share class, and then match it to a stable issuer or instrument identity. Corporate actions, ticker reuse, changes of name, foreign listings and different share classes can create incorrect mappings. If a report identifies a financial instrument without a clear ticker, do not select the closest-looking issuer and report it as verified. A mapping can be confirmed, provisional or unresolved. Asset-type codes and official source documentation help prevent classification errors."
          }
        ]
      },
      {
        "title": "Historical case: House PTR 20025986",
        "topics": [
          {
            "title": "Historical case: House PTR 20025986",
            "visual": [
              "Filer: Representative Marjorie Taylor Greene",
              "Original House document 20025986",
              "Transaction October 4, 2024",
              "Notification October 7",
              "signed October 8"
            ],
            "speech": "We will use House periodic transaction report number twenty million twenty-five thousand nine hundred eighty-six, filed under Representative Marjorie Taylor Greene, as a historical classroom source. The selected common-stock entries show transaction dates of October fourth, 2024, and notification dates of October seventh. The report's certification is digitally signed October eighth. These are dates as shown in the original document. We have not independently recovered the exact public posting time, so the signature date must not be treated as an intraday release timestamp. The purpose is to demonstrate document interpretation and mathematical aggregation, not political judgment."
          },
          {
            "title": "Read three selected reported purchases",
            "visual": [
              "Applied Materials (AMAT) purchase",
              "Costco Wholesale (COST) purchase",
              "FedEx (FDX) purchase",
              "Each reported $1,001–$15,000, October 4, 2024"
            ],
            "speech": "Among entries in the original House record are purchases of Applied Materials common stock, Costco Wholesale common stock, and FedEx common stock. Each of these three selected rows reports a value band from one thousand one through fifteen thousand dollars, with the transaction date of October fourth, 2024. The form has additional entries that are not included in this subset. The exact executed prices, shares and consideration are not given for these selected rows. Describe them as reported purchases in the stated bands, citing the filing identifier. Avoid assigning more specific dollar values than the document supports."
          },
          {
            "title": "Calculate the historical subset bounds",
            "visual": [
              "AMAT $1,001–$15,000",
              "COST $1,001–$15,000",
              "FDX $1,001–$15,000",
              "Combined selected bounds $3,003–$45,000"
            ],
            "speech": "For the three distinct selected entries, aggregate the documented lower bounds and upper bounds separately. Lower is three thousand three dollars, upper forty-five thousand. A midpoint convention would estimate twenty-four thousand one dollars and fifty cents, but the source does not establish that value. It is also not the full filing total, because other securities appear in the document. When presenting aggregate activity, label the selection criteria and amount convention. A reader must be able to reconstruct which rows were counted. These calculations do not estimate the official's full portfolio, holdings weights or return."
          },
          {
            "title": "A historical filing also contains other asset types",
            "visual": [
              "US Treasury Bill, purchase, $50,001–$100,000",
              "Visa common stock, purchase, $1,001–$15,000",
              "Do not merge stocks and government securities indiscriminately",
              "Apply a documented universe filter"
            ],
            "speech": "The same original report also contains a United States Treasury bill purchase with a reported band of fifty thousand one through one hundred thousand dollars, and a Visa common-stock purchase in the one-thousand-one-to-fifteen-thousand band. Asset classifications matter. A study of common-stock purchases should not arbitrarily include the Treasury bill in stock-flow totals. A broad financial disclosure study might report asset categories separately. In each case, define the universe in advance and retain original labels. Avoid selectively excluding inconvenient rows just to tell a stronger story. The source includes multiple asset types and multiple transactions."
          },
          {
            "title": "Document a fact-limited research conclusion",
            "visual": [
              "Reported specified stock purchases, historical dates and bands",
              "No exact share quantity, price or total portfolio",
              "No documented causal link to policy or future performance",
              "Original filing supplies the evidence"
            ],
            "speech": "A concise factual note can say the House document reported selected purchases of the named securities at the stated value ranges and transaction dates, with notification and signature dates as shown. It can identify additional verification required to establish public availability. It cannot say exactly how much was paid, who made each investment decision when the owner details are not established, whether confidential information was involved, or how profitable the transactions became. Those would require additional evidence and, for legal questions, appropriate authoritative findings. Responsible analysis focuses on disclosed information and distinguishes the analyst's hypothesis from documented facts."
          },
          {
            "title": "Committee and policy research without unsupported claims",
            "visual": [
              "Use public committee membership and legislative records",
              "Align public dates and source documents",
              "Distinguish relevance from a causal link",
              "Never infer access to or use of nonpublic material"
            ],
            "speech": "A policy-related research question may compare publicly available committee roles, legislative events and business exposures of a disclosed issuer. Record each source and its publication time. A relationship between a committee topic and a company's industry is not evidence that any official had or used material nonpublic information. Legislation can have uncertain timing, scope and economic impact, and an official's disclosure may relate to another covered owner. A professional report should explain the publicly documented relationship and its limits, avoid alleging improper conduct, and identify what would need reliable corroboration before a stronger claim could be made."
          }
        ]
      },
      {
        "title": "Point-in-time research and disciplined interpretation",
        "topics": [
          {
            "title": "Construct a point-in-time study",
            "visual": [
              "Event: verified public availability, not trade date",
              "Eligible common-stock universe",
              "Price observation and costs defined in advance",
              "Benchmark, multiple events and data gaps"
            ],
            "speech": "To test a congressional disclosure signal, define the event as the verified availability of a qualifying report. Choose eligible common stocks and identify whether purchases and sales, distinct owner categories or bands are included. Predefine a return horizon and entry or observation convention, benchmark and realistic cost assumptions. Include reports across parties and all eligible outcomes rather than cherry-picking sensational examples. Account for reporting delay, market holidays, multiple reports for the same transaction, delisted companies and benchmark differences. A hypothetical study from transaction date uses information not known through the report at that time and is vulnerable to look-ahead bias."
          },
          {
            "title": "Model return without implying actual execution",
            "visual": [
              "Hypothetical disclosure-date observation $50",
              "20-session ending observation $54",
              "Simple price return +8%",
              "Benchmark +5% → +3 percentage points"
            ],
            "speech": "Assume a fictional public disclosure was verifiably available before a specified observation price of fifty dollars. Twenty eligible sessions later, the stock observation is fifty-four. Its simple price return is eight percent. If a matched benchmark rose five percent, a simple market-adjusted comparison is three percentage points. That tells us how this modeled observation performed, not what the reporting person earned. Execution timing, liquidity, spreads, dividends, costs and taxes can alter the result. The stock could also decline. Apply identical rules to all eligible reports and analyze dispersion, downside and statistical uncertainty."
          },
          {
            "title": "Risk and false discovery",
            "visual": [
              "Do not rank filers by a few selected winners",
              "Large intervals hide dollar allocation",
              "Correlated sector exposures and common news",
              "Test robustness and report unknowns"
            ],
            "speech": "An impressive sequence of selected disclosures may reflect market direction, sector exposure, chance, or selection bias. If you test many names, sectors, holding periods and signal definitions, some will look strong by accident. Separate exploratory work from out-of-sample testing. Compare multiple windows, report sample sizes and uncertainty, and avoid treating incomplete band data as exact portfolio weights. Sector concentration around major news may create correlated results. Public disclosure timing can erase much of an observed transaction-date return before ordinary researchers learn about it. None of these studies can guarantee a profitable future pattern."
          },
          {
            "title": "Professional workflow on Catalyst Pit",
            "visual": [
              "Find disclosed event",
              "Open original House or Senate report",
              "Validate owner, dates, instrument and range",
              "Compare business evidence and preserve source lineage"
            ],
            "speech": "In a research platform such as Catalyst Pit, a congressional trading view should be the starting point, not final proof. Locate the record, open the official disclosure, verify the original security classification, transaction category, date and range. Check the chamber and filing version. Confirm whether a chart shows a transaction date marker or a disclosure-related date and whether the market prices are delayed or historical. Combine the event with public company filings, earnings and valuation evidence as appropriate. Write the distinction between what the document says, what you compute, and what remains uncertain. This produces research that can be independently audited."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Graded disclosure exercise",
        "visual": [
          "Buy A $15,001–$50,000",
          "Buy B $1,001–$15,000",
          "Sale C $1,001–$15,000",
          "Transaction April 3, notification April 5, signed April 20"
        ],
        "speech": "Pause the video. This fictional report gives two distinct purchases and one sale at the bands shown. Compute the aggregate purchase lower and upper bounds. Compute the possible net value interval after subtracting the sale. Calculate calendar days from April third to April twentieth, identifying that the result measures transaction-to-signature gap, not necessarily-public delay. Explain why you cannot infer exact shares or profit. Finally write a neutral two-sentence note that could accompany a research alert. Use the specified data only. Do not invent precise public release time or compliance status."
      },
      "solution": {
        "title": "Exercise solution and rubric",
        "visual": [
          "Purchases $16,002–$65,000",
          "Net interval $1,002–$63,999",
          "Transaction-to-signature gap 17 calendar days",
          "No exact exposure or derived return"
        ],
        "speech": "The aggregate purchase lower bound is sixteen thousand two dollars, upper sixty-five thousand. The net lower bound subtracts the sale upper bound of fifteen thousand, yielding one thousand two. The net upper bound subtracts the sale lower bound of one thousand one, yielding sixty-three thousand nine hundred ninety-nine dollars. April twentieth is seventeen calendar days after April third. This measures transaction to signing, not verified public availability. Award four points each for purchase bounds, net bounds, correctly labeled date interval, explanation of missing exact values, and neutral source-based language. Do not infer actual portfolio profit or political motive."
      }
    },
    "quiz": [
      [
        "Why must the trade date and filing availability date be distinct?",
        "A researcher cannot act on a disclosure before it becomes public.",
        "Conflating these dates creates look-ahead bias."
      ],
      [
        "Purchases of $1,001–$15,000 and $15,001–$50,000 total what interval?",
        "$16,002–$65,000.",
        "Add lower and upper bounds separately; the midpoint is not an observed value."
      ],
      [
        "Can a disclosed dollar range prove an exact number of shares or investment return?",
        "No.",
        "Execution price, share count, costs and subsequent holdings may be unknown."
      ]
    ],
    "tools": [
      [
        "Congressional disclosures",
        "/politicians"
      ],
      [
        "Historical disclosures",
        "/research/historical-disclosures"
      ]
    ],
    "sourceLinks": [
      {
        "label": "House Committee on Ethics PTR calculator",
        "href": "https://ethics.house.gov/periodic-transaction-report-calculator/"
      },
      {
        "label": "Senate Select Committee on Ethics financial disclosure official guidance",
        "href": "https://www.ethics.senate.gov/ethicsrules/financialdisclosure/"
      },
      {
        "label": "House Clerk original PTR #20025986",
        "href": "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2024/20025986.pdf"
      }
    ],
    "revised": true
  },
  {
    "slug": "institutional-ownership-analysis",
    "title": "Institutional Ownership Analysis",
    "module": "disclosures",
    "summary": "Analyze Form 13F, reporting lags, security identity, share-count and market-value changes, shared discretion and a historical Berkshire Hathaway example.",
    "objectives": [
      "Explain Form 13F reporting scope, dates and instrument identity.",
      "Reconcile share changes, price effects, ownership denominators and duplicated discretion.",
      "Interpret historic holdings evidence with corporate actions, amendments and point-in-time limitations."
    ],
    "chapters": [
      {
        "title": "Form 13F structure and point-in-time identity",
        "topics": [
          {
            "title": "Who actually holds or controls securities?",
            "visual": [
              "Asset owner: economic exposure",
              "Investment manager: investment discretion",
              "Custodian: safekeeping",
              "Beneficial owner: legal definition varies"
            ],
            "speech": "Before opening a filing, distinguish four roles. An asset owner bears economic exposure, while a manager may have authority to make investment decisions on behalf of many unrelated clients. A custodian keeps records and safeguards assets, and a nominee may appear as the registered holder. Beneficial ownership has specific legal meanings and depends on the particular rule and instrument. These roles can overlap, but they are not interchangeable. An institutional investment manager reporting a hundred million dollars of shares may be managing client assets, not investing its own money. Never infer an individual portfolio manager's personal wealth or motivation from the firm's reporting line."
          },
          {
            "title": "Why Form 13F exists",
            "visual": [
              "Exchange Act Section 13(f)",
              "Qualifying investment discretion",
              "$100m threshold in reportable securities",
              "Quarterly snapshots"
            ],
            "speech": "Form thirteen F is a periodic disclosure by certain institutional investment managers exercising investment discretion over securities included under section thirteen F. The threshold is at least one hundred million dollars in qualifying securities on the last trading day of any month in a calendar year. Under the rule, the first report is due within forty-five days after that year's end, followed by reports for the first three quarters of the subsequent year. The threshold applies to reportable securities, not necessarily total assets under management. Smaller managers, private holdings and instruments outside that universe may be missing. Consult the current SEC form instructions when interpreting obligations."
          },
          {
            "title": "Two clocks: reporting date and public date",
            "visual": [
              "Quarter end: holdings measurement",
              "Acceptance: information becomes public",
              "Publication latency: days or weeks",
              "Current position: unknown"
            ],
            "speech": "The quarter end measures the reported inventory. The filing acceptance timestamp tells you when that evidence became available to the public through EDGAR. Those dates are not the same. A September thirtieth snapshot published November fourteenth describes an earlier position. It may contain an entire quarter of activity, but it is not a transaction log. In a historical backtest, the September data cannot appear in your information set before November publication. A report released after normal trading hours may not have been actionable until a later eligible session. Treat acceptance timestamps, local time zones and market sessions as distinct fields in your research database."
          },
          {
            "title": "What the form actually reports",
            "visual": [
              "Issuer and class",
              "CUSIP and quantity",
              "Fair market value at quarter end",
              "Discretion and voting authority"
            ],
            "speech": "The information table has identifying fields for the issuer and class of security, including a CUSIP, and a reported fair market value. The amount may be stated in shares or principal, and eligible option positions are identified separately by put or call designation. Investment discretion and voting authority provide different information about the reporting relationships. Start with the raw filing and the applicable instructions, not a ticker-only export. Check whether dollar values are reported in dollars or older thousands-of-dollars conventions. Combining share amounts with principal amounts or options-reference amounts as if they represented identical common shares can create extraordinary false totals."
          },
          {
            "title": "Identify the exact security",
            "visual": [
              "CUSIP + class + instrument",
              "Map ticker as of date",
              "Corporate action history",
              "Preserve source identifier"
            ],
            "speech": "A company can have multiple common classes, preferred securities, convertible instruments and options. Its ticker may change, while a CUSIP may change after a corporate action. Grouping on company name alone can mix different claims and even different issuers. For a reliable comparison, retain the raw issuer name, CUSIP, instrument type and reporting period; map to a point-in-time security identifier. If a company merges, spins off a business or changes class structure, document the mapping explicitly. Do not treat an invalid or missing identifier as proof of zero holdings. That is an unresolved observation, and it belongs in a data-quality queue."
          }
        ]
      },
      {
        "title": "Shares, values, denominators and overlap",
        "topics": [
          {
            "title": "Measure reported shares, not just dollars",
            "visual": [
              "Q1: 1m shares × $40 = $40m",
              "Q2: 1m shares × $50 = $50m",
              "Shares: 0% change",
              "Value: +25%"
            ],
            "speech": "Consider a fictional fund reporting one million shares at a forty-dollar quarter-end price. The position is valued at forty million dollars. In the next quarter it reports the same one million shares at fifty dollars, so the reported market value is fifty million. Its share count has not changed. The twenty-five percent increase in value is entirely attributable to the higher implied mark in this simple example. A heatmap ranking the largest dollar increases would show positive movement, but that would not establish new purchases. Always compare share counts on the same adjusted security basis before interpreting accumulation."
          },
          {
            "title": "Reconstruct the change in value",
            "visual": [
              "Start: 1m × $40 = $40m",
              "End: 1.2m × $50 = $60m",
              "Quantity effect at new price: +$10m",
              "Price effect on old quantity: +$10m"
            ],
            "speech": "Now the same manager reports one point two million shares valued at fifty dollars. Value increased twenty million, or fifty percent, while shares increased twenty percent. An exact two-part bridge uses the old one million shares times the ten-dollar price increase, giving ten million, plus the two hundred thousand share increase valued at the new fifty-dollar mark, giving another ten million. This is a mathematical attribution, not the cash spent on transactions. We do not know intermediate executions or whether shares were received by transfer or a corporate action. A different bridge convention allocates the interaction differently but must reconcile to the same total."
          },
          {
            "title": "Portfolio weight versus ownership percentage",
            "visual": [
              "Stake: $60m",
              "Reported portfolio: $1.2bn",
              "Portfolio weight: 5%",
              "1.2m of 100m shares = 1.2% issuer"
            ],
            "speech": "Two denominators answer different questions. The reported portfolio weight measures the position value relative to the manager's aggregate disclosed table value. Sixty million divided by one point two billion is five percent. The ownership fraction compares the reported quantity with the issuer's relevant outstanding shares. One point two million out of one hundred million gives one point two percent. Neither necessarily describes the manager's complete wealth or voting power. Confirm the issuer share count as of the matching date and class. A reported portfolio can exclude instruments such as cash and nonreportable assets, so name the denominator honestly in every chart."
          },
          {
            "title": "Corporate actions change the denominator",
            "visual": [
              "Pre-split: 500k shares at $100",
              "2-for-1 split: 1m shares at $50",
              "Economic position unchanged at $50m",
              "Normalize to comparable basis"
            ],
            "speech": "Suppose a stock undergoes a two-for-one split between two snapshots. A holding of five hundred thousand shares at one hundred dollars becomes one million shares at fifty dollars, ignoring any price movement. On an unadjusted comparison, the count appears to double, but the economic position has not changed. Compare old holdings transformed to the same share basis as the later report, or the reverse, and document the factor. Splits, stock dividends, mergers, conversions and spin-offs require different treatment. Do not automatically apply a chart provider's total-return adjustment to reported share counts. Use verified corporate-action records."
          },
          {
            "title": "New, increased, reduced and exited",
            "visual": [
              "Previous and current: comparable shares",
              "New: 0 → positive, with coverage confirmed",
              "Increased or reduced: delta",
              "Exit: positive → 0, with caveats"
            ],
            "speech": "Classify holdings only when both snapshots have sufficient coverage. A new position means a previously unreported security now appears, after checking whether the manager and security were reportable in both periods. An increase or reduction is a comparable share-count change. An apparent exit means the earlier position is absent now, but confidential treatment, de minimis reporting exceptions, a change of manager or a mapping failure can explain absence. Distinguish a reported disappearance from a confirmed sale. Use separate states for new, increased, unchanged, reduced, absent and unknown rather than forcing uncertainty into a buy or sell label."
          },
          {
            "title": "Shared discretion and duplicate rows",
            "visual": [
              "Filer identity: CIK",
              "Other-manager identifiers",
              "Same security may span several rows",
              "Never add nested duplicate reports blindly"
            ],
            "speech": "The same security may appear in multiple rows within one report because investment discretion is shared with different included managers. The rows may represent distinct quantities, but separate filer reports can overlap. Before combining manager reports, read their cover pages, summary pages and other-manager lists. A parent, subsidiary or subadviser may report or reference the same holdings under the rules designed to prevent duplicate reporting. Count each underlying quantity once when estimating aggregate ownership. Preserve the raw rows and relationships so the calculation can be independently audited. A plausible but wrong aggregate can exceed the shares outstanding, making this an important control."
          },
          {
            "title": "A duplicate-reporting laboratory",
            "visual": [
              "Manager A: 600k",
              "Manager B: 400k, includes 200k already attributed to A",
              "Naive total: 1m",
              "Deduplicated: 800k"
            ],
            "speech": "Imagine two fictional managers. Manager A has six hundred thousand reported shares. Manager B reports four hundred thousand, of which two hundred thousand represent the same securities already included under A's shared discretion. The naive combined count is one million; the unique quantity in our explicit scenario is eight hundred thousand. If the issuer has ten million shares, that is eight percent, not ten. This is only solvable because the overlap is explicitly known in our classroom example. Real filings often do not provide enough information for a precise deduction. In those cases publish a qualified aggregate or withhold the estimate, not a fabricated exact adjustment."
          }
        ]
      },
      {
        "title": "Passive flows and incomplete exposure",
        "topics": [
          {
            "title": "Passive flows versus active selection",
            "visual": [
              "Index reconstitution",
              "Fund subscriptions/redemptions",
              "Risk or mandate constraints",
              "Discretionary security thesis"
            ],
            "speech": "Not every institutional increase expresses an active belief that a stock is undervalued. A fund tracking an index can buy when its benchmark changes, receive new assets and scale existing holdings, or rebalance to restore a desired exposure. A manager can reduce a compelling investment because redemptions, portfolio concentration or liquidity requirements demand it. A mandate may require certain sector weights or limit single-name ownership. An analyst must understand the manager's strategy and the surrounding portfolio. Compare changes across related holdings, benchmark membership and fund flows where publicly available. A filing alone cannot establish the reason for movement."
          },
          {
            "title": "Options, shorts and incomplete exposure",
            "visual": [
              "Reportable long holdings",
              "Certain held put/call positions",
              "Short positions generally absent",
              "Cash and many assets absent"
            ],
            "speech": "A thirteen F report is not a fully marked risk book. The disclosure generally does not include short equity positions, and it does not show every derivative, private investment, cash balance, liability or hedge. Certain reportable option holdings appear with their underlying reference quantities and put or call designation, which are not equivalent to long common shares or the premium paid. A manager can simultaneously hold shares and a risk-reducing derivative elsewhere, and the filing does not establish net directional exposure. Do not reconstruct a complete strategy, leverage ratio or investment return solely from the public table."
          },
          {
            "title": "Confidential treatment, amendments and version history",
            "visual": [
              "Original filing",
              "Amendment or additional holdings",
              "Public availability changes",
              "Rebuild as-of historical snapshots"
            ],
            "speech": "Reports can be amended to correct errors or add holdings, including those previously subject to confidential treatment when disclosure becomes required. Capture accession number, form type, accepted time and amendment type. Maintain the originally visible filing and the latest corrected version separately. Do not silently overwrite the original data in a historical study. Otherwise a backtest may know about positions that were not public at the simulated decision date. For research today, distinguish an original report from a later correction and show when the information became available. Check the SEC instructions and cover-page indicators before treating an amendment as an entire replacement."
          }
        ]
      },
      {
        "title": "Historical Berkshire Hathaway holdings and research controls",
        "topics": [
          {
            "title": "Historical case: Berkshire Hathaway",
            "visual": [
              "Q2 2024: report date June 30",
              "Filed Aug 14, 2024",
              "Q3: report date Sept 30",
              "Filed Nov 14, 2024"
            ],
            "speech": "Let's apply the process to a historical pair of original SEC disclosures. Berkshire Hathaway's second-quarter 2024 form thirteen F reports the period ending June thirtieth, with acceptance on August fourteenth. The third-quarter report measures September thirtieth and was accepted November fourteenth. Use these original accession numbers, displayed with our source register, to locate the information tables. Our subject is the Apple common stock position as reported by Berkshire in those two filings. We are not reconstructing its full investment portfolio, forecasting Apple or claiming to know why Berkshire changed the holding. This is a filing reconciliation exercise with explicit observation dates."
          },
          {
            "title": "Reconstruct the raw Apple quantity",
            "visual": [
              "CUSIP 037833100, common",
              "June: 12 Apple rows",
              "Sum: 400,000,000 shares",
              "September: 12 Apple rows, 300,000,000"
            ],
            "speech": "Both information tables contain twelve rows for Apple common stock with the same CUSIP, divided among other-manager identifiers. Sum the share quantities in column five within each report, keeping the exact raw rows in the workpapers. The June quarter totals four hundred million shares. The September quarter totals three hundred million. Because all the selected entries identify common shares rather than options or principal amounts, the quantity comparison is on a common basis. Check that none of the raw rows has been duplicated during extraction. Do not separately add the same reported values from an included manager's cover-page relationship."
          },
          {
            "title": "Historical change in reported holdings",
            "visual": [
              "June: 400m",
              "September: 300m",
              "Difference: −100m shares",
              "Change: −25%"
            ],
            "speech": "The comparable reported inventory decreased by one hundred million common shares. Dividing the reduction by four hundred million gives a twenty-five percent decrease. This is a precise statement about the reported quantities at the two quarter ends. It does not tell us the dates, prices or counterparties of all underlying transactions, and it does not prove that the manager held three hundred million shares on November fourteenth. If an analyst saw the data only on the public release date, the most responsible description would name both snapshot and availability dates and avoid pretending the reduction had just happened."
          },
          {
            "title": "Historical value bridge, USD billions",
            "visual": [
              "June: 400m × $210.62 = $84.248bn",
              "September: 300m × $233 = $69.900bn",
              "Quantity effect: −$23.300bn",
              "Price effect: +$8.952bn"
            ],
            "speech": "The reported marks imply a June price of two hundred ten dollars and sixty-two cents, and a September price of two hundred thirty-three dollars. The respective position values are eighty-four point two four eight billion and sixty-nine point nine billion. In our bridge, value change equals the reduction of one hundred million shares at the new mark, minus twenty-three point three billion, plus the old four hundred million shares times the twenty-two dollar and thirty-eight cent mark increase, positive eight point nine five two billion. The total decrease is fourteen point three four eight billion. This is a valuation bridge, not sales proceeds."
          },
          {
            "title": "What can and cannot be concluded",
            "visual": [
              "Verified: reported share counts declined",
              "Verified: implied mark increased",
              "Unknown: trade timing and motives",
              "Unknown: present position and performance"
            ],
            "speech": "The historical case illustrates why the analyst's language matters. The share count decreased while the implied valuation per share increased. The reported position value nonetheless fell. This does not establish a realized gain or loss, since we do not know acquisition cost or execution prices from this table. It does not prove the manager anticipated a future price outcome or changed its estimate of intrinsic value. Use the original documents for verifiable observations, then separately label your interpretations as hypotheses. If the price and quantity reconciliation fails, investigate the source data before writing a headline."
          },
          {
            "title": "Studying event reactions without look-ahead",
            "visual": [
              "Event = public filing acceptance",
              "Market-session convention",
              "Benchmark-adjusted return",
              "Predeclared observation window"
            ],
            "speech": "To study price behavior around ownership disclosure, define the event as the time the information became public, not the earlier holdings date. Specify whether the first eligible close, next open, or another reproducible price is your reference. For a simple classroom event study, subtract the benchmark return over the same window from the stock return. This describes relative movement, not proof of causation. Record earnings, index changes or macro releases that may overlap. Include all eligible reports, including unchanged and unsuccessful observations. Test the method outside the period used to design it, subtract reasonable costs, and avoid selecting the best-looking holding changes after the fact."
          },
          {
            "title": "An evidence hierarchy for ownership research",
            "visual": [
              "Original filing and amendments",
              "Reconciled point-in-time security data",
              "Manager context and public mandate",
              "Thesis and falsification criteria"
            ],
            "speech": "Institutional-grade analysis starts from the primary document and version, then builds a reconciled dataset containing the dates, reporting entities, security identifiers and normalized quantity. Only after those controls pass do we compare portfolio weights, breadth and changes. Next investigate the manager's publicly described mandate and constraints. Ask whether the change is widespread or confined to one reporting group. Record alternate explanations and what evidence would disconfirm your interpretation. In Catalyst Pit, use institutional ownership as a starting point for an independent study, not as an automatic copy-trading signal. Compare source links and dates against the original SEC report."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Analyst assessment: 20 points",
        "visual": [
          "Q1: bridge $40m to $60m (5)",
          "Q2: ownership vs weight (5)",
          "Q3: duplicate example (5)",
          "Q4: two risks of using 13F (5)"
        ],
        "speech": "Pause the lesson and complete this graded case. A manager's reported holding goes from one million shares at forty dollars to one point two million shares at fifty dollars. Calculate share change and a two-part value bridge. At the second date the reported portfolio is one point two billion dollars, and the issuer has one hundred million shares outstanding. Calculate both portfolio weight and ownership share. Two managers report six hundred thousand and four hundred thousand with a disclosed two hundred thousand overlap. Recalculate unique ownership for a ten-million-share issuer. Finally, identify two distinct limitations of interpreting quarterly filings. Show your work, then resume for the scoring key."
      },
      "solution": {
        "title": "Assessment solution and rubric",
        "visual": [
          "Q1: +20%, +$10m price, +$10m quantity",
          "Q2: 5% weight, 1.2% ownership",
          "Q3: 800k = 8%",
          "Q4: dated snapshot, incomplete net exposure"
        ],
        "speech": "For question one, award five points for the twenty-percent comparable quantity change and an exact twenty-million-dollar bridge with two ten-million contributions. Question two is five percent by reported value and one point two percent of issuer shares; award five points for the correct denominators and results. Question three gives eight hundred thousand unique shares, or eight percent, after subtracting the explicitly known overlap. Award five points. For question four, award five points for two clearly explained limitations, such as reporting lag and missing short exposure. An unsupported claim of guaranteed predictive value receives no credit. In real research, reward reproducibility and honest uncertainty."
      }
    },
    "quiz": [
      [
        "What date describes a 13F position?",
        "The report period end, not the later date of public filing.",
        "The filing is a dated snapshot, not a live trade tape."
      ],
      [
        "One million shares at $40 become 1.2 million at $50. What changes?",
        "Shares increase 20%; value rises from $40m to $60m.",
        "Under the stated bridge convention, the $20m value change is $10m price effect and $10m quantity effect."
      ],
      [
        "Why cannot 13F holdings be interpreted as net exposure?",
        "The reporting universe does not include every asset, short position or hedge.",
        "Manager-level holdings and overlapping discretion require careful reconciliation."
      ]
    ],
    "tools": [
      [
        "Institutional holdings",
        "/institutions"
      ],
      [
        "Historical disclosures",
        "/research/historical-disclosures"
      ]
    ],
    "sourceLinks": [
      {
        "label": "SEC, Form 13F FAQ",
        "href": "https://www.sec.gov/rules-regulations/staff-guidance/frequently-asked-questions-about-form-13f"
      },
      {
        "label": "SEC, Form 13F",
        "href": "https://www.sec.gov/about/forms/form13f.pdf"
      },
      {
        "label": "Berkshire Hathaway June 30, 2024 holdings, filed August 14, 2024, accession 0000950123-24-008740",
        "href": "https://www.sec.gov/Archives/edgar/data/1067983/0000950123-24-008740-index.htm"
      },
      {
        "label": "Berkshire Hathaway September 30, 2024 holdings, filed November 14, 2024, accession 0000950123-24-011775",
        "href": "https://www.sec.gov/Archives/edgar/data/1067983/0000950123-24-011775-index.htm"
      },
      {
        "label": "Berkshire June 2024 information table",
        "href": "https://www.sec.gov/Archives/edgar/data/1067983/000095012324008740/xslForm13F_X02/34725.xml"
      },
      {
        "label": "Berkshire September 2024 information table",
        "href": "https://www.sec.gov/Archives/edgar/data/1067983/000095012324011775/xslForm13F_X02/36917.xml"
      }
    ],
    "revised": true
  },
  {
    "slug": "technical-analysis-masterclass",
    "title": "Technical Analysis Masterclass",
    "module": "technical",
    "summary": "Study candlesticks, moving averages, RSI, MACD, volatility, volume, liquidity and how to test chart-based research hypotheses.",
    "objectives": [
      "Build point-in-time OHLCV data and distinguish bars, trends and ranges.",
      "Compute and interpret moving averages, RSI, MACD, ATR and volume-related measures.",
      "Form a testable hypothesis with execution costs, bias controls and out-of-sample evaluation."
    ],
    "chapters": [
      {
        "title": "Price data, bars and market structure",
        "topics": [
          {
            "title": "Start with the data pipeline",
            "visual": [
              "Exchange or consolidated feed",
              "Session and time zone",
              "Raw versus adjusted prices",
              "missing bars and revisions"
            ],
            "speech": "Every technical indicator depends on its source series. Before reading a plot, establish the trading venue or consolidated feed, whether premarket and after-hours prints are included, the time zone, the bar frequency and the adjustment policy. A split-adjusted close and an unadjusted open can generate an impossible candle. A dividend-adjusted historical total-return series answers a different question than prices available for actual execution. Inspect gaps, halted securities, stale quotes and revised bars. An indicator calculated perfectly on inconsistent inputs is still wrong. Record the source and protocol first, and compare series that share the same settings."
          },
          {
            "title": "Anatomy of a candlestick",
            "visual": [
              "Open $100",
              "High $108",
              "Low $97",
              "Close $105"
            ],
            "speech": "A candlestick summarizes an interval with four prices. The open is the first eligible price under the bar convention, the high and low bound the observed interval, and the close is the final eligible price. In our fictional bar, the open is one hundred dollars, high one hundred eight, low ninety-seven and close one hundred five. The body extends from open to close; the upper and lower wicks extend to high and low. Green conventionally denotes an up body, red a down body, though settings can differ. A candle does not establish the precise path, the order of the extremes or the volume at each price."
          },
          {
            "title": "Same bar, different possible paths",
            "visual": [
              "Path A: 100 → 108 → 97 → 105",
              "Path B: 100 → 97 → 108 → 105",
              "Same OHLC",
              "Different execution possibilities"
            ],
            "speech": "Consider two possible price paths within that interval. The first rises from one hundred to one hundred eight, falls to ninety-seven and closes one hundred five. The second reaches ninety-seven before one hundred eight. The four prices match exactly. If a paper trading rule assumes a stop and target were both available, daily bars alone do not tell us which order was triggered first. Nor do they tell us whether a limit order actually executed at the touched level. An honest backtest uses higher-resolution evidence or a deliberately conservative ambiguity convention. State what the bars can and cannot establish."
          },
          {
            "title": "Time horizon and market structure",
            "visual": [
              "5-minute bars: local activity",
              "Daily bars: session trend",
              "Weekly bars: longer structure",
              "14 periods ≠ 14 days at all frequencies"
            ],
            "speech": "A period in a technical indicator refers to a bar, not automatically a day. Fourteen five-minute observations cover seventy minutes of eligible trading before any missing bars, while fourteen daily observations span fourteen trading sessions. Market structure also changes by horizon: morning opening activity, lunch-time spreads, the closing auction and overnight news can dominate intraday price behavior. Weekly aggregation reduces some short-term noise but hides the path between closes. Choose a reference horizon that matches the research question, and do not count the same information as independent confirmation simply because it appears in several overlapping charts."
          },
          {
            "title": "Trend is a definition, not an opinion",
            "visual": [
              "Higher highs and higher lows",
              "Lower highs and lower lows",
              "Range: overlapping swings",
              "Confirmed pivot needs future bars"
            ],
            "speech": "Define trend before inspecting the outcome. One common descriptive method identifies successive swing highs and lows. Higher highs and higher lows describe an advancing structure; lower highs and lows describe a declining structure. Overlapping swings may indicate a range rather than a clear trend. A pivot defined as the highest point among two bars on each side cannot be confirmed until both later bars exist. Marking it on the original high is fine for visualization, but using it as an immediate decision signal creates look-ahead. Use the actual confirmation timestamp when testing and define the same rule for every series."
          },
          {
            "title": "Support and resistance as zones",
            "visual": [
              "Repeated observations near $48–50",
              "Observed ceiling near $58–60",
              "Breakout: threshold and close convention",
              "No guaranteed barrier"
            ],
            "speech": "Support and resistance describe regions where market behavior previously changed. Imagine several declines paused between forty-eight and fifty dollars and rallies stalled between fifty-eight and sixty. These are observed regions, not mathematical walls. A price can move through them without trading at every level, and a region chosen retrospectively may look much cleaner than it appeared in real time. Specify how many observations establish the region, how wide it can be, and what constitutes a break. Distinguish a close beyond a zone from a temporary intrabar excursion. Even a valid observation does not guarantee a subsequent reversal or continuation."
          },
          {
            "title": "Gaps and candles are not predictions",
            "visual": [
              "Prior close $50",
              "Next open $45",
              "Opening gap −10%",
              "Later close $49: still −2% vs prior"
            ],
            "speech": "Imagine the security closes at fifty dollars. Unexpected news appears while ordinary trading is closed, and the next open is forty-five. The gap is a ten-percent decline. If the bar closes at forty-nine, the candle body is positive relative to its open, yet the prior-close return is still negative two percent. A green candle is not necessarily a positive daily return. A long wick can reflect many different intrabar paths and liquidity conditions. Pattern labels such as hammer or engulfing are hypotheses, not explanations. Use precise definitions and inspect the associated market event, spread and volume rather than relying on a picture alone."
          }
        ]
      },
      {
        "title": "Trend and momentum indicators",
        "topics": [
          {
            "title": "Simple moving average: arithmetic",
            "visual": [
              "Closes: 100, 102, 101, 105, 107",
              "Sum = 515",
              "SMA(5) = 103",
              "All values equally weighted"
            ],
            "speech": "A simple moving average is the arithmetic mean of the last N eligible observations. For the fictional closing series one hundred, one hundred two, one hundred one, one hundred five and one hundred seven, the sum is five hundred fifteen. Dividing by five produces one hundred three. At the next bar, drop the oldest close and add the new one. An average smooths some short-term variation while lagging changes in price. It should not be computed until the needed observations exist unless you label a deliberately different warm-up rule. State the time frequency and price field in every calculation."
          },
          {
            "title": "Rolling window and signal availability",
            "visual": [
              "New close: 110",
              "Window: 102, 101, 105, 107, 110",
              "SMA(5) = 105",
              "Close-derived signal known at close"
            ],
            "speech": "Now a new bar closes at one hundred ten. The rolling five-observation window becomes one hundred two, one hundred one, one hundred five, one hundred seven and one hundred ten. Its sum is five hundred twenty-five and the average is one hundred five. Both the price and average increased, but this does not establish that the stock will continue rising. A calculation using the closing price is not available earlier during the same bar. If your model executes at the exact close, justify an executable order timing protocol rather than assuming the final value was known before the order had to be submitted."
          },
          {
            "title": "Exponential moving average",
            "visual": [
              "α = 2 ÷ (N + 1)",
              "EMA = α × close + (1−α) × prior EMA",
              "N=5: α=1/3",
              "Prior 103, new 110 → 105.33"
            ],
            "speech": "An exponential moving average uses progressively smaller weights on older observations. The common smoothing constant is two divided by N plus one. For a five-period EMA, alpha is one third. Suppose the initial EMA is one hundred three and a new close is one hundred ten. Multiply the new close by one third and the previous EMA by two thirds. The result is about one hundred five dollars and thirty-three cents. The result depends on initialization and warm-up length. Different platforms can disagree at the start of the sample, so compare a long enough series and the same convention."
          },
          {
            "title": "Moving-average crossover and whipsaw",
            "visual": [
              "Fast average rises through slow average",
              "Signal follows price changes",
              "Repeated crossings in ranges",
              "Fees and lag matter"
            ],
            "speech": "A moving-average crossover compares a relatively responsive series with a slower one. If the fast average crosses above the slow, that is an observable change in their ordering. It is not proof of positive future returns. The averages are calculated from overlapping historical prices and can repeatedly cross in sideways markets. A study must account for decision timing and trade costs; lag and frequent turnover can erode results. Whether a twenty-day and fifty-day pair, or another choice, works in a given sample is an empirical question. Do not select parameters because they happen to perfectly fit a completed chart."
          },
          {
            "title": "RSI: gain and loss measurement",
            "visual": [
              "Five changes: +2, −1, +4, +2, −3",
              "Average gain = 8/5 = 1.60",
              "Average loss magnitude = 4/5 = 0.80",
              "RS=2, RSI=66.67"
            ],
            "speech": "The relative strength index compares average upward and downward price changes over a chosen interval. For a simple five-period initialization with changes of positive two, negative one, positive four, positive two and negative three, the gain sum is eight and the loss magnitude is four. Divide each by five, giving one point six and point eight. Relative strength is two. The index equals one hundred minus one hundred divided by one plus relative strength, approximately sixty-six point six seven. Wilder's usual subsequent updates apply special smoothing to both averages. A flat price series requires an explicit zero-gain, zero-loss convention."
          },
          {
            "title": "Wilder smoothing and RSI interpretation",
            "visual": [
              "Prev avg gains 1.60, losses 0.80",
              "New change −2",
              "New gains 1.28, losses 1.04",
              "RSI = 55.17"
            ],
            "speech": "In Wilder's smoothing with five periods, the prior average gets four fifths of the weight and the new gain or loss gets one fifth. If the next close falls two dollars, updated average gain is one point two eight and average loss is one point zero four. Relative strength is about one point two three; the updated RSI is approximately fifty-five point one seven. Familiar seventy and thirty thresholds describe relatively strong and weak recent momentum, but are not automatic reversal triggers. In trends, an oscillator can remain extreme for an extended period. Keep the exact lookback, initialization and smoothing convention when comparing results."
          },
          {
            "title": "MACD and the signal line",
            "visual": [
              "12-period EMA $104.60",
              "26-period EMA $102.10",
              "MACD = $2.50",
              "Signal $2.10, histogram +$0.40"
            ],
            "speech": "Moving average convergence divergence, or MACD, commonly subtracts a twenty-six-period exponential moving average from a twelve-period one. A nine-period exponential average of the MACD series is a common signal line. In an illustrative snapshot, the fast EMA is one hundred four dollars and sixty cents and the slow is one hundred two dollars and ten cents. MACD is positive two dollars and fifty cents. If its signal line is two dollars and ten cents, the histogram is positive forty cents. It represents the difference, not an independent price forecast. MACD depends on units and frequency, so compare like with like."
          }
        ]
      },
      {
        "title": "Volatility, volume and liquidity",
        "topics": [
          {
            "title": "Volatility and true range",
            "visual": [
              "Prior close $100",
              "High $97, low $94",
              "H−L=$3",
              "True range=max(3,3,6)=$6"
            ],
            "speech": "True range extends the high-low range to include gaps relative to the previous close. It is the maximum of high minus low, the absolute high minus previous close, and the absolute low minus previous close. In our fictional session, previous close is one hundred, while high is ninety-seven and low ninety-four. The high-low range is three dollars. The distances from the prior close are three and six dollars. True range is therefore six, accounting for the gap. An average true range smooths that measure across observations. It measures range, not whether the next move will be upward or downward."
          },
          {
            "title": "ATR and volatility-normalized observations",
            "visual": [
              "TR observations $3, $5, $4, $6, $2",
              "ATR initialization = $4",
              "At $100: ATR/price = 4%",
              "Stops do not cap gap loss"
            ],
            "speech": "If five initial true ranges are three, five, four, six and two dollars, their mean is four dollars. A Wilder-smoothed ATR then updates recursively. At a hundred-dollar stock price, four dollars is four percent of price. Normalizing can help compare price-scaled range measures across securities, but does not substitute for a return-volatility model. A larger average range suggests more room for price fluctuations, including unfavorable ones. It does not guarantee a stop price, maximum loss or typical future movement. In high-volatility situations, review position exposure, spreads and gap scenarios alongside historical range."
          },
          {
            "title": "Volume: participation, not direction by itself",
            "visual": [
              "Today 2.4m shares",
              "Previous 20-session mean 800k",
              "Relative volume = 3.0x",
              "Same interval and session definition"
            ],
            "speech": "Volume measures eligible shares traded, not net new dollars entering a stock. Every executed trade has both a buyer and seller. Compare volume using consistent sessions and time-of-day conventions. If today has two point four million shares and the prior twenty-session average is eight hundred thousand, completed-session relative volume is three times normal under that definition. An unusually active bar may indicate new information, rebalancing or temporary speculative interest. It does not reveal which participants initiated trades or their motives. Intraday relative volume should use comparable elapsed session time rather than dividing partial-day volume by full-day history without qualification."
          },
          {
            "title": "Price and liquidity: VWAP",
            "visual": [
              "500 shares at $20",
              "300 at $21",
              "200 at $22",
              "VWAP = $20.70"
            ],
            "speech": "Volume-weighted average price is total trade value divided by total shares. In a fictional sample, five hundred trade at twenty dollars, three hundred at twenty-one, and two hundred at twenty-two. Total value is twenty thousand seven hundred dollars and quantity one thousand shares, giving twenty dollars and seventy cents. This is an execution reference for the selected sample, not a price guarantee. A bar-based approximation using typical price may differ from transaction-level VWAP. Assess spreads, accessible size, participation rate and trading restrictions. A strategy that assumes executing a substantial order at the reported average without a fill model can be unrealistic."
          }
        ]
      },
      {
        "title": "Historical market observations and test design",
        "topics": [
          {
            "title": "Historical case: unusual price and volume",
            "visual": [
              "GameStop, Jan 12 2021 close $19.95",
              "Jan 13 close $31.40",
              "Volume: about 7m → 144m",
              "SEC staff report, October 2021"
            ],
            "speech": "The October 2021 SEC staff report describes GameStop price and trading activity during January 2021. It records a January twelfth close of nineteen dollars and ninety-five cents, followed by thirty-one dollars and forty cents on January thirteenth. Reported share volume increased from roughly seven million to one hundred forty-four million. Those historical prices use the report's contemporaneous share basis, not today's split-adjusted quotes. This is a useful example of price acceleration and participation occurring together. It is not a recommendation to trade a volatile name, nor does price and volume alone establish why the activity took place."
          },
          {
            "title": "Historical calculation: relative move",
            "visual": [
              "Price return: 31.40/19.95 − 1 = 57.39%",
              "Volume ratio: 144/7 ≈ 20.57x",
              "Jan 27 close $347.51",
              "Don't infer executable return"
            ],
            "speech": "Using the reported closes, the one-session increase is eleven dollars and forty-five cents divided by nineteen dollars and ninety-five cents, about fifty-seven point four percent. Approximate volume was over twenty times the previous session, though both counts are rounded. The staff report also describes a January twenty-seventh closing price of three hundred forty-seven dollars and fifty-one cents. Looking backward at that outcome does not show that someone could have predicted it on January thirteenth. A real execution would depend on timing, fill price, spread and liquidity. Document the observation date and preserve the contemporaneous information available at that point."
          },
          {
            "title": "Build a research hypothesis before testing",
            "visual": [
              "Predefine universe and timing",
              "Specify signal and benchmark",
              "Include fees and nonfills",
              "Separate training from testing"
            ],
            "speech": "A professional chart study is a reproducible experiment. Define which securities are eligible using information known at each date, choose the bar construction and adjustment convention, and specify the exact signal. Define the earliest possible execution and a conservative model of spread, slippage, commissions and nonfills. Set the outcome horizon and a relevant benchmark. Save all observations, not just winners. Develop parameters on one sample, evaluate on a later untouched sample, and use walk-forward tests where appropriate. Multiple tried indicator combinations inflate the likelihood of finding a chance pattern. A beautiful backtest is not proof of a durable economic edge."
          },
          {
            "title": "Combining indicators without double-counting",
            "visual": [
              "Trend: moving averages",
              "Momentum: RSI and MACD",
              "Participation: volume and liquidity",
              "Independent facts: filings and news"
            ],
            "speech": "A framework can combine descriptors of trend, momentum, volatility and participation, but many measures are mathematically related. A moving-average crossover, a positive MACD and a rising price may summarize much of the same underlying sequence. Calling them three independent confirmations overstates the evidence. Ask which incremental information each measure contributes. An earnings release, regulatory filing or independently measured liquidity change can add different context, but must be aligned to when it was public. A research memo should separate what the prices did, what sources establish, and what remains hypothesis. Catalyst Pit charts are a starting point for that analysis, not a predictive guarantee."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Analyst assessment: 20 points",
        "visual": [
          "Q1: SMA and EMA (5)",
          "Q2: RSI calculation (5)",
          "Q3: true range and VWAP (5)",
          "Q4: design a bias-resistant test (5)"
        ],
        "speech": "Pause here and solve the classroom assessment. Given closes one hundred, one hundred two, one hundred one, one hundred five and one hundred seven, calculate the five-period simple average, then update a five-period EMA seeded at that result using a new close of one hundred ten. Calculate initial five-period RSI for changes positive two, minus one, positive four, positive two and minus three. Compute true range with prior close one hundred, high ninety-seven and low ninety-four; calculate VWAP for the three trade quantities from our earlier example. Finally describe three controls needed for a historically honest chart study. Resume when you have written your answers."
      },
      "solution": {
        "title": "Assessment solution and rubric",
        "visual": [
          "Q1: 103",
          "EMA 105.33",
          "Q2: RSI 66.67",
          "Q3: TR $6, VWAP $20.70",
          "Q4: point-in-time data, costs, out-of-sample"
        ],
        "speech": "The five-price total is five hundred fifteen, giving a simple average of one hundred three. With alpha one third, the updated EMA is one hundred five point three three. The RSI initialization uses eight dollars of gains and four dollars of loss magnitude, resulting in sixty-six point six seven. True range is six dollars because of the gap, and VWAP equals twenty thousand seven hundred dollars divided by one thousand shares, or twenty dollars and seventy cents. Award five points to each of the first three questions for method and result. For question four, award five for point-in-time inputs, executable timing and costs, and testing on untouched data."
      }
    },
    "quiz": [
      [
        "What does a candle establish about the sequence of intrabar trades?",
        "The open, high, low and close do not reveal the complete path.",
        "Different paths can generate the same candle."
      ],
      [
        "Does RSI above 70 guarantee a reversal?",
        "No.",
        "Momentum can remain elevated; an indicator reading is not valuation or a certain signal."
      ],
      [
        "When is a closing-price indicator available for a historical strategy?",
        "After the relevant bar has closed and the observation is available.",
        "A test must not use future information and must account for execution costs."
      ]
    ],
    "tools": [
      [
        "Technical research",
        "/research/technical-analysis"
      ],
      [
        "Stock screener",
        "/screener"
      ]
    ],
    "sourceLinks": [
      {
        "label": "Fidelity technical indicator reference",
        "href": "https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/overview"
      },
      {
        "label": "SEC Staff Report on Equity and Options Market Structure Conditions in Early 2021, October 14, 2021 (historical GameStop prices/volume, p.18)",
        "href": "https://www.sec.gov/files/staff-report-equity-options-market-struction-conditions-early-2021.pdf"
      }
    ],
    "revised": true
  },
  {
    "slug": "economics-and-financial-markets",
    "title": "Economics and Financial Markets",
    "module": "technical",
    "summary": "Connect GDP, inflation, labor data, monetary policy, interest rates, bond valuation and equity exposure through historical and hypothetical scenarios.",
    "objectives": [
      "Distinguish nominal and real growth, inflation measures, release vintages and labor data.",
      "Explain policy transmission, yield curves, bond pricing and duration.",
      "Connect macro shocks to revenues, financing, margins and valuation under explicit scenarios."
    ],
    "chapters": [
      {
        "title": "Macroeconomic measurement and releases",
        "topics": [
          {
            "title": "From an economic release to asset prices",
            "visual": [
              "Measured economic data",
              "Expectations and surprise",
              "Cash flow and discount-rate channels",
              "Market price and liquidity"
            ],
            "speech": "Imagine a report showing strong consumer demand. That can support expected company sales, but it can also alter expected monetary policy, inflation or cost pressure. Those changes may affect discount rates and risk premiums in opposite directions. Investors react not merely to the reported number but to revisions relative to what they expected. Market prices incorporate many concurrent changes, so even an accurate macroeconomic observation may not explain an entire daily price move. Build the chain from measured economic fact through plausible cash-flow and discount-rate mechanisms. Then test what was already anticipated and what other material events occurred."
          },
          {
            "title": "GDP: output and expenditure",
            "visual": [
              "GDP = C + I + G + NX",
              "Consumption, investment, government",
              "Net exports = exports − imports",
              "Real versus nominal GDP"
            ],
            "speech": "Gross domestic product measures the market value of final goods and services produced within an economy, using national accounts conventions. An expenditure identity organizes activity as household consumption, investment, government consumption and investment, and net exports. Imports are subtracted because imported goods may already appear elsewhere in expenditure, not because imports are inherently harmful. Nominal GDP uses current prices; real GDP measures changes in output after accounting for price changes. GDP is not corporate earnings, stock market capitalization or individual wellbeing. A market analyst examines the components and their revisions, not one aggregate headline alone."
          },
          {
            "title": "Growth rates and annualization",
            "visual": [
              "Real output: 100 → 101",
              "Quarter-on-quarter growth = 1%",
              "Annualized rate = (1.01)^4 − 1",
              "Approx. 4.06%, not observed yearly growth"
            ],
            "speech": "Suppose a fictional seasonally adjusted real output index rises from one hundred to one hundred one in a quarter. That is one percent quarter-on-quarter growth. A compounded annualized rate assumes the same quarterly pace repeats four times, giving about four point zero six percent. It is not an observed four-quarter rate and should not be described as one. Year-over-year growth instead compares output with the corresponding quarter a year earlier. The Bureau of Economic Analysis publishes estimates that may be revised as additional source information arrives. Keep the release vintage, units, seasonal adjustment and annualization convention in your data register."
          },
          {
            "title": "Inflation is a rate, not a price level",
            "visual": [
              "Index: 100 → 108 → 111.24",
              "First-year inflation: 8%",
              "Second-year inflation: 3%",
              "Price level still +11.24% versus start"
            ],
            "speech": "An inflation rate measures a percentage change in a price index. Assume a hypothetical basket starts at one hundred, increases eight percent to one hundred eight, then rises another three percent to one hundred eleven point two four. Inflation slowed from eight percent to three percent, but the price level is still rising. Disinflation is a lower positive inflation rate; deflation describes falling prices in the measured index. A household or company can experience different price changes because its own purchases do not precisely match the index weights. Distinguish the rate of change, base period and measured price level before interpreting a release."
          },
          {
            "title": "CPI and PCE are not identical",
            "visual": [
              "CPI: consumer price index, BLS",
              "PCE: consumption price index, BEA",
              "Different scope, weights and formula",
              "Headline versus core"
            ],
            "speech": "The Consumer Price Index from the Bureau of Labor Statistics and the personal consumption expenditures price index from the Bureau of Economic Analysis are distinct measures. Their coverage, weighting and calculation methods differ. Both can illuminate inflation, but a change in one is not automatically the same change in another. Headline measures include the full covered basket; commonly cited core measures exclude food and energy to examine underlying price pressures, though those costs remain important to households. The Federal Reserve describes its longer-run two-percent inflation objective using the PCE price index. Record the index, monthly or annual comparison, adjustments and release date."
          },
          {
            "title": "Base effects and inflation surprises",
            "visual": [
              "Index 100 to 106 = 6% year-over-year",
              "Next 12-month base rises to 104",
              "Current index 109: 4.81% vs 104",
              "Slower rate, higher index"
            ],
            "speech": "Year-over-year inflation depends on both the current index and the value twelve months before. Imagine a current reading of one hundred six relative to a hundred last year, yielding six percent. Later the index is one hundred nine but its comparable year-ago base has risen to one hundred four. Year-over-year inflation is now about four point eight one percent, despite a higher price level. A base effect is not the whole story, because month-to-month changes and composition also matter. For market interpretation compare the actual release with a timestamped expectation, and then examine revisions and component data."
          },
          {
            "title": "Nominal and real returns",
            "visual": [
              "Nominal return 7%",
              "Inflation 4%",
              "Real return = 1.07/1.04 − 1",
              "Real return ≈ 2.88%"
            ],
            "speech": "A nominal return describes the change in currency value. A real return adjusts for the change in purchasing power. If an illustrative asset returns seven percent and inflation is four percent over the same period, divide one point zero seven by one point zero four and subtract one. The real return is about two point eight eight percent, not exactly three percent. Subtracting inflation is a useful approximation when rates are small. For a forward-looking real yield, an expected inflation assumption is needed; realized inflation may differ. Distinguish instrument-specific purchasing power, taxes, costs and reinvestment assumptions from the simplified example."
          },
          {
            "title": "Labor market measurements",
            "visual": [
              "Employed and unemployed",
              "Labor force = employed + unemployed",
              "Unemployment rate = unemployed ÷ labor force",
              "Participation = labor force ÷ eligible population"
            ],
            "speech": "The unemployment rate is the fraction of the labor force that is unemployed under the survey's definitions. Suppose a fictional eligible population contains one hundred million people, sixty million employed and four million unemployed. The labor force is sixty-four million and unemployment is six point two five percent. Participation is sixty-four percent. A decrease in unemployment can occur through new employment or movements out of the labor force, so analyze participation and job counts alongside the rate. In the United States the household and establishment surveys measure different concepts. Use the original release, seasonal adjustment and revision history."
          },
          {
            "title": "Economic cycles: more than two quarters",
            "visual": [
              "Expansion and slowing",
              "Contraction and recovery",
              "Output, labor, income and sales",
              "Sectors respond differently"
            ],
            "speech": "An economic cycle describes movements between growth, slowing activity, contraction and recovery. Different measures turn at different times. Recessions in the United States are dated retrospectively by the National Bureau of Economic Research's business cycle committee using a broader assessment than a mechanical two-quarter rule. Markets may move before a recession is formally recognized because prices reflect expectations. Cyclical companies can be sensitive to orders and capital spending; defensive businesses may respond differently, but they are not immune to valuation or cost risk. Instead of forecasting a single path, formulate scenarios for volume, margins, financing and demand."
          }
        ]
      },
      {
        "title": "Monetary policy, bonds and yield curves",
        "topics": [
          {
            "title": "Central bank objectives and transmission",
            "visual": [
              "Maximum employment and stable prices",
              "Federal funds target range",
              "Financing conditions and expectations",
              "Lagged effects on demand"
            ],
            "speech": "The Federal Reserve's monetary policy aims are commonly described as maximum employment and stable prices, with moderate long-term interest rates part of the statutory language. The Federal Open Market Committee sets the stance of policy, including the target range for the federal funds rate. Changes in policy can influence other short-term rates, longer-term borrowing costs, financial conditions, asset prices and eventually spending and employment. Transmission is not one-for-one, immediate or certain. Expectations about future decisions can affect yields before the meeting. Separate the policy announcement from the market's interpretation of future inflation, growth and risk."
          },
          {
            "title": "The policy rate is not every borrowing rate",
            "visual": [
              "Federal funds target",
              "Treasury yield curve",
              "Credit spread and maturity",
              "Borrower-specific terms and fees"
            ],
            "speech": "The federal funds target is not the mortgage rate, a corporate bond yield or the return on an equity. Treasury yields reflect market pricing across maturities. Corporate borrowers may pay additional credit and liquidity compensation, and actual loans depend on collateral, contractual terms and lender conditions. If an illustrative five-year Treasury yield is four percent and a comparable corporate issue yields six percent, the simple yield spread is two percentage points, or two hundred basis points. An increase in the spread can offset a reduction in the risk-free rate. Research the relevant maturity, seniority, credit quality, optionality and financing instrument."
          },
          {
            "title": "Basis points and compounded change",
            "visual": [
              "3.00% → 3.75%",
              "+0.75 percentage points",
              "+75 basis points",
              "Relative increase = 25%"
            ],
            "speech": "A basis point is one hundredth of one percentage point. Moving from three percent to three point seven five percent is an increase of zero point seven five percentage points, or seventy-five basis points. Relative to the starting rate it is a twenty-five percent increase, but that is not how market-rate changes are normally quoted. A percentage point compares rates by subtraction; a percent change compares relative magnitudes. Unit errors can materially distort a financial model. Label whether a change in a spreadsheet or news headline is a rate level, basis points, percentage points or a relative percentage change."
          },
          {
            "title": "Fixed-income cash flows and present value",
            "visual": [
              "Bond face value $1,000",
              "Annual coupon $50",
              "Maturity 3 years",
              "Discount each contractual payment"
            ],
            "speech": "A plain fictional three-year bond promises a fifty-dollar coupon at the end of every year and one thousand dollars principal at maturity, assuming no default or early redemption. The present value is the sum of each cash flow discounted at the required rate for its time. At a five-percent yield with annual payments, the coupon equals the yield on face value and the bond's modeled price is one thousand dollars. If the yield rises, the same fixed future payments are worth less today, all else equal. A market bond can trade away from face value, and yield includes assumptions distinct from coupon income."
          },
          {
            "title": "Bond price sensitivity at three yields",
            "visual": [
              "PV = 50/(1+y) + 50/(1+y)^2 + 1050/(1+y)^3",
              "Yield 3%: $1,056.57",
              "Yield 5%: $1,000.00",
              "Yield 7%: $947.51"
            ],
            "speech": "Using the same fictional bond, discount each payment at three, five and seven percent. At three percent the price is approximately one thousand fifty-six dollars and fifty-seven cents. At five percent it is one thousand. At seven percent it is about nine hundred forty-seven dollars and fifty-one cents. The inverse relation follows from the present value formula: higher discount rates reduce the value of fixed cash flows. These simplified annual-pay calculations omit transaction costs, accrued interest and credit risk. A real bond may have embedded options, different coupon frequency and default exposure. Match the actual terms before comparing yields."
          },
          {
            "title": "Duration: a first-order sensitivity",
            "visual": [
              "Modified duration 6 years",
              "Yield change +50bp = +0.005",
              "Approx. ΔP/P = −6 × 0.005",
              "Estimated price change −3%"
            ],
            "speech": "Modified duration is a first-order measure of a bond price's sensitivity to a small yield change. Imagine a bond has modified duration six years and its yield increases fifty basis points. Converting the yield movement to decimal form gives point zero zero five. Multiplying by minus six estimates a three-percent price decline. Actual price response can differ due to curvature, changes at different curve maturities, credit spread moves and optionality. Duration is not maturity, and its estimate is not a maximum loss. Use the model for controlled sensitivity analysis, then stress larger and nonparallel rate changes separately."
          },
          {
            "title": "Yield curve structure",
            "visual": [
              "Maturity: 2y 4.5%, 10y 3.8%",
              "10y minus 2y = −70bp",
              "Inverted example",
              "Not a deterministic recession signal"
            ],
            "speech": "The yield curve describes rates for different maturities at a common observation date, using a specified curve convention. In our hypothetical example, a two-year rate is four point five percent and a ten-year rate is three point eight. The ten-minus-two spread is minus seventy basis points, an inverted segment. It can reflect expectations of lower future short rates, term premiums, supply and demand, and other market factors. Inversion has been studied as an economic indicator, but it is not a precise clock for a recession or equity drawdown. The Treasury publishes fitted par yields from indicative market inputs; these are not guaranteed executable quotes."
          }
        ]
      },
      {
        "title": "Corporate exposures and historical macro evidence",
        "topics": [
          {
            "title": "Equity duration and discount rates",
            "visual": [
              "Future FCF $100m annually, no growth",
              "8% discount rate → $1.25bn",
              "10% → $1.0bn",
              "All else equal: −20%"
            ],
            "speech": "Equities also reflect discounted future cash flows, although those flows are uncertain and can change with the economy. A fictional business generates a constant one hundred million dollars of appropriate free cash flow each year indefinitely. At eight percent, the simple perpetuity is worth one point two five billion dollars. At ten percent it is worth one billion. That is a twenty-percent reduction with cash flows and all other assumptions unchanged. A rate increase can affect expected earnings, credit costs and required risk premiums simultaneously, so this isolated sensitivity is not a market forecast. Use consistent cash-flow claims and discount rates when moving from enterprise value to equity value."
          },
          {
            "title": "Link rising rates to actual corporate exposures",
            "visual": [
              "Floating debt $200m",
              "Rate increase +150bp",
              "Annualized extra interest ≈ $3m",
              "Fixed debt and refinancing timing differ"
            ],
            "speech": "Suppose a fictional company has two hundred million dollars of floating-rate debt that reprices by one hundred fifty basis points, with no hedge or other changes. The incremental annualized interest expense is three million dollars. A fixed-rate borrower may not experience this effect until refinancing, while cash-rich companies can earn more on their interest-bearing assets. Look at contractual reference rates, debt maturities, swap arrangements, interest coverage and covenant constraints. Cost increases can affect after-tax earnings, cash flow and balance-sheet flexibility differently. Analyze a company's disclosed exposures instead of assuming that a policy decision affects every stock or sector identically."
          },
          {
            "title": "Currency, commodities and fiscal policy",
            "visual": [
              "Exchange rates change translated results",
              "Commodity inputs affect margins",
              "Taxes and public spending affect demand",
              "Interactions can offset one another"
            ],
            "speech": "Macroeconomic exposures extend beyond rates. A stronger reporting currency can reduce the translated value of overseas revenue, but the effect depends on local costs, pricing power and hedging. A commodity price rise can help a producer while hurting a major consumer of that input. Fiscal policy changes taxation, government spending and borrowing; its effects depend on design, timing and financing. Trade policies and supply constraints can alter domestic and international costs. A professional analyst maps each exposure to a line item, estimates sensitivity under explicit assumptions and avoids treating any macro variable as a universal bullish or bearish signal."
          },
          {
            "title": "Historical macro case: inflation report",
            "visual": [
              "BLS CPI release, July 13 2022",
              "June monthly CPI-U +1.3% SA",
              "12-month CPI-U +9.1% NSA",
              "Historical release vintage"
            ],
            "speech": "The Bureau of Labor Statistics published its June 2022 Consumer Price Index release on July thirteenth that year. The all-items index increased one point three percent on a seasonally adjusted monthly basis, while the twelve-month increase before seasonal adjustment was nine point one percent. They are different measurement conventions covering different intervals. An analyst working before the release could not have used the published figure as known fact. The report identified broad price pressures including gasoline, shelter and food. This is a dated historical observation, not today's inflation rate or an assertion about how any one stock should have responded."
          },
          {
            "title": "Historical macro case: policy response",
            "visual": [
              "FOMC statement, Sept 21 2022",
              "Target range: 3.00–3.25%",
              "Continued balance-sheet reduction",
              "Compare expectations and subsequent information"
            ],
            "speech": "On September twenty-first, 2022, the Federal Open Market Committee announced a target range of three to three point two five percent for the federal funds rate and described the continuation of balance-sheet reduction under its previously announced plans. The announcement provides an actual policy event in the historical context of elevated inflation. It is not sufficient by itself to establish the exact causal effect on asset prices. To investigate market response, obtain timestamped expectations and comparable Treasury, equity and credit observations. Note simultaneous economic or corporate announcements. Do not substitute a later recollection of what markets expected for evidence available before the decision."
          }
        ]
      },
      {
        "title": "Scenario construction and release interpretation",
        "topics": [
          {
            "title": "Develop a three-scenario macro model",
            "visual": [
              "Base: EBIT $80m, interest $15m",
              "Downside: EBIT $60m, interest $18m",
              "Upside: EBIT $95m, interest $14m",
              "Pre-tax income: $65m, $42m, $81m"
            ],
            "speech": "A scenario model converts macro assumptions into company-level outcomes. In our fictional base case, operating income is eighty million and interest expense fifteen million, leaving sixty-five million before taxes and other items. Under weaker demand and higher financing costs, operating income falls to sixty million and interest rises to eighteen, leaving forty-two million. Under stronger demand and lower borrowing costs, ninety-five less fourteen leaves eighty-one million. None is a prediction. Record the causal assumptions, time horizon and which valuation inputs change. Inspect whether downside cash generation can cover obligations, and identify which new data would lead you to revise each scenario."
          },
          {
            "title": "Assess release surprises without hindsight",
            "visual": [
              "Actual minus timestamped consensus",
              "Keep original and revised releases",
              "Compare rates and broad benchmark",
              "State alternate explanations"
            ],
            "speech": "To evaluate a macro release, start with the actual original release, the published timestamp and any prior expectations gathered before that time. A surprise is the difference between actual and expected using identical units and definitions. Revisions can also surprise markets. Track the first observable prices, yield changes and relevant benchmark. For application, compare stock and sector movements against their business exposures. A contemporaneous risk-off event, earnings report or geopolitical development might contribute to the same price changes. Preserve historical data vintages and avoid selecting only events that conform to a narrative. A good macro memo makes its evidence and uncertainty explicit."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Analyst assessment: 20 points",
        "visual": [
          "Q1: real return and annualization (5)",
          "Q2: 50bp duration sensitivity (5)",
          "Q3: debt interest and scenario (5)",
          "Q4: historical release protocol (5)"
        ],
        "speech": "Pause and calculate. A nominal return is seven percent and inflation four percent. Calculate real return; then annualize one percent quarterly output growth. A bond's modified duration is six and yield rises fifty basis points. Estimate its first-order price change. A company has two hundred million dollars of unhedged floating debt which reprices one hundred fifty basis points. Compute the annualized incremental interest; then calculate the downside pre-tax income when operating profit is sixty million and total interest eighteen million. Finally, describe the evidence needed to measure a historical policy surprise without look-ahead. Show methods, units and assumptions before resuming."
      },
      "solution": {
        "title": "Scoring key and source register",
        "visual": [
          "Q1: 2.88%, 4.06%",
          "Q2: approximately −3%",
          "Q3: $3m added interest",
          "$42m pre-tax",
          "BLS, Fed, BEA, Treasury: dated primary sources"
        ],
        "speech": "Award five points for both real return and annualized output growth with the correct formulas. Award five for the approximate three-percent negative bond response and recognition of duration's limits. The incremental interest is three million and downside pre-tax income forty-two million; award five for correct arithmetic and stated assumptions. For the last question award five for original dated release, pre-event expectation, matched units, market-session timing and alternative explanations. Source your research from the Bureau of Labor Statistics, Bureau of Economic Analysis, Federal Reserve and Treasury, not an unsourced chart. Our historical examples use their dated original publications. Next we apply these concepts to portfolio construction and risk management."
      }
    },
    "quiz": [
      [
        "What is the approximate real yield at 5% nominal yield and 3% expected inflation?",
        "2%.",
        "The exact Fisher adjustment is (1.05/1.03) − 1, approximately 1.94%."
      ],
      [
        "A bond has modified duration 6. What first-order price response follows a 50bp yield rise?",
        "Approximately −3%.",
        "Use negative duration times the yield change, ignoring convexity and other effects."
      ],
      [
        "Why retain the first-release economic vintage?",
        "Revised values may not have been available at the original decision time.",
        "Point-in-time research must preserve release timestamps and uncertainty."
      ]
    ],
    "tools": [
      [
        "Market overview",
        "/markets"
      ],
      [
        "Stock comparison",
        "/research/compare"
      ]
    ],
    "sourceLinks": [
      {
        "label": "BLS CPI June 2022 release, July 13, 2022",
        "href": "https://www.bls.gov/news.release/archives/cpi_07132022.htm"
      },
      {
        "label": "Federal Reserve FOMC September 21, 2022",
        "href": "https://www.federalreserve.gov/newsevents/pressreleases/monetary20220921a.htm"
      },
      {
        "label": "Fed monetary policy",
        "href": "https://www.federalreserve.gov/monetarypolicy/monetary-policy-what-are-its-goals-how-does-it-work.htm"
      },
      {
        "label": "U.S. Treasury interest rate statistics",
        "href": "https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics"
      },
      {
        "label": "BLS employment concepts",
        "href": "https://www.bls.gov/cps/definitions.htm"
      },
      {
        "label": "BEA GDP",
        "href": "https://www.bea.gov/data/gdp/gross-domestic-product"
      }
    ],
    "revised": true
  },
  {
    "slug": "portfolio-construction-and-risk-management",
    "title": "Portfolio Construction and Risk Management",
    "module": "risk",
    "summary": "Examine investment mandates, diversification, covariance, position sizing, drawdown, stress testing, rebalancing and risk-adjusted performance.",
    "objectives": [
      "Define portfolio mandates, weights, diversification, risk inventory and benchmark.",
      "Calculate portfolio variance, drawdown, relative returns and stress exposures.",
      "Establish liquidity, rebalancing and behavioral governance controls."
    ],
    "chapters": [
      {
        "title": "Mandates, weights and exposure inventory",
        "topics": [
          {
            "title": "Begin with an investment policy",
            "visual": [
              "Objective and horizon",
              "Liquidity needs and constraints",
              "Eligible instruments and benchmark",
              "Risk budget and review rules"
            ],
            "speech": "An institutional process starts with a documented mandate before selecting securities. Define the objective, such as preserving purchasing power or tracking a particular benchmark over a stated horizon. Identify expected cash needs, liquidity, legal or contractual constraints, acceptable instruments and how performance will be measured. Define the tolerance for concentration and drawdowns, and specify who may approve changes or exceptional trades. The mandate is not a guarantee of return and is not interchangeable with a personal risk questionnaire. A portfolio suited to a long-term institution may be inappropriate for a short-term cash obligation. Write the decision framework before observing market outcomes."
          },
          {
            "title": "Asset allocation versus security selection",
            "visual": [
              "Strategic allocation: broad exposures",
              "Tactical tilts: deviations from policy",
              "Selection: securities within exposures",
              "Implementation and friction"
            ],
            "speech": "Asset allocation determines how capital and risk are distributed across broad exposures such as equities, fixed income and liquid cash equivalents. Strategic weights express the long-term mandate; tactical tilts intentionally deviate from those weights. Security selection decides which specific securities implement an exposure. Every choice changes concentration, factor sensitivity, costs and trading requirements. Two portfolios with identical broad allocations can have very different risks if one holds many industries and another holds a few highly related companies. Define a policy benchmark, and separately record each deviation and its rationale. Diversification can reduce specific risks, but it cannot eliminate loss."
          },
          {
            "title": "Calculate starting portfolio weights",
            "visual": [
              "Stock A $30k",
              "Stock B $20k",
              "Bonds $40k",
              "Cash $10k"
            ],
            "speech": "Suppose a fictional one-hundred-thousand-dollar portfolio contains thirty thousand in stock A, twenty thousand in stock B, forty thousand in bonds and ten thousand in cash. The weights are thirty, twenty, forty and ten percent. Weights should sum to one hundred percent for this simple unleveraged long-only account. For leveraged portfolios, distinguish net assets, gross exposures and derivative notionals; weights based on gross positions may not sum to one hundred percent of equity. Mark every position at the same time and use an explicit currency conversion convention. Market value weights express capital allocated, not necessarily risk contributed."
          },
          {
            "title": "Weighted portfolio return",
            "visual": [
              "Starting weights 30%,20%,40%,10%",
              "Returns +10%,−5%,+2%,+1%",
              "Contributions +3.0%,−1.0%,+0.8%,+0.1%",
              "Portfolio +2.90% before costs"
            ],
            "speech": "Over one hypothetical period, stock A returns ten percent, B loses five percent, bonds gain two percent and cash earns one percent. Assume no external flows or rebalancing. Multiply each starting weight by its corresponding total return. The contributions are positive three percentage points, negative one, positive point eight and positive point one. Sum them to get positive two point nine percent. This works for a single interval with consistent return definitions. With changing weights, compound actual subperiod results rather than mechanically applying today's weights to the past. Costs, currency changes and distributions must be handled explicitly."
          },
          {
            "title": "Concentration: look through fund wrappers",
            "visual": [
              "$50k in Fund A, 40% same company",
              "$30k Fund B, 30% same company",
              "$20k direct position in company",
              "Total look-through $49k = 49%"
            ],
            "speech": "Diversification requires examining underlying holdings, not merely counting tickers. In an illustrative one-hundred-thousand-dollar portfolio, fifty thousand sits in fund A, which has forty percent in the same company. Thirty thousand sits in fund B with thirty percent there. Another twenty thousand directly holds the company. Look-through exposure is twenty thousand plus nine thousand plus twenty thousand, totaling forty-nine percent. This simplified calculation assumes weights are from comparable dates and excludes other derivative exposures. Real funds may have cash, shorts, overlapping structures or stale holdings. A seemingly diversified ticker list may hide substantial exposure to a single business."
          },
          {
            "title": "Risk types: build the inventory",
            "visual": [
              "Market and factor",
              "Company and sector",
              "Credit and interest rate",
              "Liquidity, operational and currency"
            ],
            "speech": "A portfolio risk inventory goes beyond price volatility. Market and factor exposures can drive many holdings together. Issuer-specific risk involves business, financing or governance events. Credit risk arises from default or changes in perceived solvency; rate risk includes yield changes across maturities. Liquidity risk means an asset might not be sold at a desired price or time. Currency risk affects translated returns. Operational risk includes erroneous orders, incorrect data or failing systems. Each deserves a measurement or scenario and an owner responsible for monitoring. Some risks are not easily captured by historical standard deviation, so pair statistics with qualitative controls."
          }
        ]
      },
      {
        "title": "Volatility, covariance and factors",
        "topics": [
          {
            "title": "Volatility: magnitude, not direction",
            "visual": [
              "Returns: +4%, −2%, +4%, −2%",
              "Mean = +1%",
              "Deviations +3%, −3%, +3%, −3%",
              "Sample SD ≈ 3.46% per period"
            ],
            "speech": "Standard deviation measures dispersion around the mean. For four fictional period returns positive four, negative two, positive four and negative two percent, the mean is one percent. Each deviation is three percentage points in magnitude. The squared deviations sum to thirty-six squared percentage points; dividing by three, using the sample convention, gives twelve. The square root is about three point four six percent per period. Annualizing through square root of time relies on assumptions about return behavior and frequency. Volatility is symmetric in this calculation; it does not distinguish gains from losses or establish a maximum possible drawdown."
          },
          {
            "title": "Correlation and covariance",
            "visual": [
              "ρ = covariance ÷ (σA × σB)",
              "+1: same standardized direction",
              "0: no linear correlation in sample",
              "−1: opposite standardized direction"
            ],
            "speech": "Correlation measures linear co-movement scaled by the volatilities. Positive one means the standardized variables move together perfectly in the sample, zero means no linear relationship, and negative one means perfect opposite standardized movement. Zero correlation does not prove independence. Covariance is correlation multiplied by both standard deviations, using consistent units. Return correlations may change across regimes and estimation windows. During stress, assets that appeared uncorrelated can decline simultaneously. Use a range of correlation assumptions and examine factor exposures instead of treating a historical matrix as permanent. Also distinguish correlation of returns from correlation of price levels."
          },
          {
            "title": "Two-asset portfolio variance",
            "visual": [
              "wA=60%, wB=40%",
              "σA=20%, σB=10%, ρ=0.25",
              "σp²=0.0144+0.0016+0.0024=0.0184",
              "σp≈13.56%"
            ],
            "speech": "A two-asset portfolio variance equals the squared weight of A times its variance, plus the squared weight of B times its variance, plus twice the product of weights and covariance. With sixty percent in A, forty in B, volatilities of twenty and ten percent, and correlation point two five, the three contributions in decimal squared-return units are point zero one four four, point zero zero one six and point zero zero two four. The sum is point zero one eight four, whose square root is about thirteen point five six percent. This assumes matched-period volatilities and stable covariance, not a prediction of future loss."
          },
          {
            "title": "How correlation changes modeled risk",
            "visual": [
              "ρ=−0.5: volatility ≈10.58%",
              "ρ=0: ≈12.65%",
              "ρ=0.25: ≈13.56%",
              "ρ=1: 16.00%"
            ],
            "speech": "Hold the same weights and volatilities constant. With correlation negative point five, the variance cross term becomes negative point zero zero four eight, giving modeled volatility about ten point five eight percent. With zero correlation, volatility is twelve point six five percent. At point two five it is thirteen point five six. At perfect positive correlation it is sixteen percent, the weighted average of the two volatilities in this long-only example. Diversification changes risk through co-movement. In real markets, estimated correlation is uncertain and can change when liquidity deteriorates, so a stress model should explicitly include worse correlations rather than treating the base estimate as fixed."
          },
          {
            "title": "Risk contribution differs from weight",
            "visual": [
              "60% A, 40% B",
              "Portfolio variance 0.0184",
              "A variance contribution 0.0156",
              "B contribution 0.0028"
            ],
            "speech": "In our two-asset example, calculate contribution to variance as each weight multiplied by its row of the covariance matrix times the weight vector. Asset A contributes point zero one five six and B point zero zero two eight. Together they reconcile to portfolio variance of point zero one eight four. A therefore contributes about eighty-four point eight percent of modeled variance despite representing sixty percent of capital. B contributes about fifteen point two. This is one way to identify a risk concentration hidden by allocation weights. Contribution to volatility divides these variance contributions by portfolio volatility. Negative contributions can occur with hedges; interpret the assumptions carefully."
          },
          {
            "title": "Factor exposure and beta",
            "visual": [
              "Portfolio beta = weighted security betas",
              "A: 60% × 1.2",
              "B: 40% × 0.5",
              "Model beta = 0.92"
            ],
            "speech": "A market beta is commonly estimated as covariance with market returns divided by market variance, under a specified sample and benchmark. If two hypothetical securities have betas one point two and point five and starting weights sixty and forty percent, a simplified portfolio beta is point nine two under consistent definitions. This is sensitivity estimated in a model, not a promise that a ten-percent market decline will produce exactly a nine-point-two-percent portfolio loss. Multifactor models may add industry, size, value, momentum, rates and other factors. Correlated factors and estimation error complicate interpretation. Keep factor definitions, estimation dates and benchmark consistent."
          }
        ]
      },
      {
        "title": "Position risk, drawdowns, stress and rebalancing",
        "topics": [
          {
            "title": "Position sizing from a risk reference",
            "visual": [
              "Paper portfolio $100k",
              "Illustrative loss reference $500",
              "Entry $50, stop reference $47.50",
              "500 ÷ 2.50 = 200 shares before costs"
            ],
            "speech": "A risk budget estimates acceptable exposure under an explicit scenario. Consider a fictional hundred-thousand-dollar portfolio and an illustrative five-hundred-dollar loss reference. A proposed paper position at fifty dollars has an adverse price reference of forty-seven dollars and fifty cents, a distance of two dollars and fifty cents. Dividing five hundred by that distance gives two hundred shares before costs, or ten thousand dollars of notional. This calculation is a scenario sizing method, not a recommendation or guaranteed limit. A stop order may fill at a much worse price after a gap, and correlated positions may all lose at once. Capacity, liquidity and stress limits must also constrain size."
          },
          {
            "title": "Gap stress defeats stop assumptions",
            "visual": [
              "200 shares at $50",
              "Modeled stop reference $47.50: −$500",
              "Next available mark $40: −$2,000",
              "Loss = 4× planned reference"
            ],
            "speech": "Continue our fictional case. Suppose unexpected news creates a gap and the next available mark is forty dollars. Two hundred shares bought at fifty lose two thousand dollars at that mark before fees. That is four times the five-hundred-dollar reference. The calculation does not assume an actual execution at forty, since execution depends on liquidity and order type. The illustration shows why a mechanical stop-distance budget is not a complete risk model. Apply plausible gap and spread shocks, estimate exit capacity and consider simultaneous losses across related positions. Avoid describing a stop as insurance; even an insurance-like derivative has terms, costs and risks."
          },
          {
            "title": "Liquidity and days to liquidate",
            "visual": [
              "Holding = 120k shares",
              "Average daily volume 300k",
              "Assumed participation 10% = 30k/day",
              "Estimated 4 trading days"
            ],
            "speech": "Liquidity analysis estimates how much could be traded under defined assumptions without excessive market impact. Imagine a holding of one hundred twenty thousand shares, average daily volume three hundred thousand, and a fictional participation constraint of ten percent of volume. That gives thirty thousand shares per day and an estimated four trading days to liquidate. This is not guaranteed; volume can decrease, spreads widen and volatility rise precisely when you need to sell. A participation target is only a model input, not a fill promise. Stress lower daily volume, larger price impact and simultaneous exits from related holdings."
          },
          {
            "title": "Observed drawdown and recovery",
            "visual": [
              "Equity values 100, 110, 104, 88, 99",
              "Peak 110, trough 88",
              "Observed drawdown −20%",
              "Recovery from 88 to 110 requires +25%"
            ],
            "speech": "Drawdown compares a current value with its highest prior observed value on the sample path. In our hypothetical equity series, the peak of one hundred ten is followed by a trough of eighty-eight. The decline is twenty-two divided by one hundred ten, or twenty percent. To regain the peak from eighty-eight requires twenty-two divided by eighty-eight, or twenty-five percent. Percentage losses and gains are asymmetric. Observed maximum drawdown depends on the observation frequency and period; unobserved intraperiod losses may be larger. Include costs and flows consistently and do not treat historical drawdown as a maximum possible future loss."
          },
          {
            "title": "Value at risk versus expected shortfall",
            "visual": [
              "95% VaR: loss threshold of model distribution",
              "Not a worst-case bound",
              "ES: mean of losses beyond quantile (convention stated)",
              "Tail model and sample limitations"
            ],
            "speech": "Risk models can summarize a distribution of portfolio outcomes. A ninety-five-percent value-at-risk estimate describes a loss threshold at a given horizon under the model. Roughly five percent of model outcomes lie beyond the threshold, depending on the quantile convention. It does not state how severe those losses might be. Expected shortfall estimates the average loss within the specified tail, using the applicable treatment of discrete outcomes. Both can underestimate losses if the sample misses regime shifts, liquidity problems or correlated shocks. Define the horizon, confidence level, data window and modeling assumptions, and use scenario tests in addition to statistical estimates."
          },
          {
            "title": "Stress the portfolio, not just each holding",
            "visual": [
              "A: 30% weight × −30% = −9%",
              "B: 20% × −20% = −4%",
              "Bonds: 40% × −8% = −3.2%",
              "Cash 10% × 0%",
              "total −16.2%"
            ],
            "speech": "Stress testing deliberately specifies adverse conditions. Return to the one-hundred-thousand-dollar portfolio from earlier in the lesson. Suppose stock A falls thirty percent, stock B twenty percent, bonds eight percent and cash remains unchanged. The portfolio contributions are negative nine, negative four, negative three point two and zero percentage points. Total instantaneous modeled loss is sixteen point two percent, or sixteen thousand two hundred dollars before costs. This is a scenario, not a probability estimate. Test several combinations, including an inflation shock with rising yields and falling equities, an isolated company shock, and a liquidity shock. Document whether the portfolio can meet obligations under each."
          },
          {
            "title": "Rebalancing: restore explicit risk policy",
            "visual": [
              "Start stocks $60k, bonds $40k",
              "Stocks +20%, bonds flat → $72k/$40k",
              "New weights 64.29%/35.71%",
              "Target 60/40: transfer $4.8k from stocks"
            ],
            "speech": "Start a fictional policy portfolio at sixty thousand dollars in stocks and forty thousand in bonds. If stocks rise twenty percent and bonds are unchanged, values become seventy-two and forty thousand, total one hundred twelve thousand. Stock weight is sixty-four point two nine percent. To return to a sixty-forty target before friction, stocks should equal sixty-seven thousand two hundred, so the theoretical transfer is four thousand eight hundred dollars from stocks to bonds. This is not a recommended allocation. Consider transaction costs, taxes and incoming or outgoing cash. Rebalance according to a pre-established mandate or threshold rather than chasing recent returns."
          }
        ]
      },
      {
        "title": "Performance, historical case and governance",
        "topics": [
          {
            "title": "Benchmark selection and active return",
            "visual": [
              "Mandate: relevant investable comparator",
              "Portfolio +8%, benchmark +6%",
              "Active return = +2 percentage points",
              "Compare matched period and net/gross basis"
            ],
            "speech": "A benchmark should represent the mandate's opportunity set and exposure, rather than be selected because it is easy to outperform. Suppose a portfolio returns eight percent while its appropriate benchmark returns six percent over the same period. Active return is two percentage points by arithmetic subtraction. Relative wealth growth, one point zero eight divided by one point zero six minus one, is about one point eight nine percent, a different measure. Specify total versus price return, currency, dates, fees and benchmark composition. Positive active return can arise from higher systematic risk, concentration or luck. Attribute it to exposures and decisions before claiming skill."
          },
          {
            "title": "Sharpe ratio and risk-adjusted performance",
            "visual": [
              "Mean annual return (illustrative) 9%",
              "Risk-free reference 3%",
              "Annual volatility 12%",
              "Sharpe ratio = 0.50"
            ],
            "speech": "A simplified Sharpe ratio compares mean excess return with return volatility. With annual mean return nine percent, an aligned risk-free reference of three percent and annual volatility twelve percent, the ratio is point five. It is unitless when the inputs cover matched periods. Computing the ratio from a short sample can be misleading; the mean and volatility are estimates and annualization assumes specific statistical behavior. It can also mischaracterize asymmetric strategies with rare tail losses. Compare similar methods with consistent fees and risk-free data. A higher historical ratio is not proof of future risk-adjusted performance or appropriateness for an individual."
          },
          {
            "title": "Time-weighted versus money-weighted returns",
            "visual": [
              "Period 1: +10%",
              "External contribution after period 1",
              "Period 2: −5%",
              "Time-weighted = 1.10 × 0.95 − 1 = 4.5%"
            ],
            "speech": "An institution separates investment performance from external cash flows. Time-weighted return compounds subperiod returns around contributions and withdrawals. With fictional period returns positive ten and negative five percent, time-weighted return is one point one times point nine five minus one, or four point five percent, regardless of the size of the contribution between them. A money-weighted return, commonly an internal rate of return, reflects the timing and magnitude of the investor's actual cash flows. These answer different questions. Do not calculate performance simply by dividing ending account value by starting value when meaningful contributions or withdrawals occurred."
          },
          {
            "title": "Historical case: diversified assets can fall together",
            "visual": [
              "Vanguard Balanced Index Fund, year ended Dec 2022",
              "Stock index −19.49%, bond index −13.07%",
              "Institutional shares −16.87%",
              "Composite benchmark −16.41%"
            ],
            "speech": "The Vanguard Balanced Index Fund annual report for the twelve months ending December thirty-first, 2022 documents a challenging period for both its stock and bond exposures. Its stock benchmark returned negative nineteen point four nine percent, its bond benchmark negative thirteen point zero seven, and the institutional share class negative sixteen point eight seven. The composite benchmark returned negative sixteen point four one. These figures are historical fund-report observations, not current returns or a recommendation. The case demonstrates why diversification is not protection against every regime. In an environment of rising rates and falling stock prices, both broad asset classes can decline."
          },
          {
            "title": "Historical interpretation and benchmark gap",
            "visual": [
              "Fund −16.87%",
              "Composite −16.41%",
              "Arithmetic active gap −0.46 percentage points",
              "Benchmark excludes fund expenses, implementation differs"
            ],
            "speech": "The arithmetic difference between the fund institutional share return and its composite benchmark is negative zero point four six percentage points. This alone does not identify the entire source of the difference: fund expenses, cash, tracking implementation, rebalancing and market effects can matter. The composite benchmark itself has a documented methodology. Do not force an annual composite return to equal a rough calculation using only static beginning weights and annual component returns, because rebalancing and compounding conventions differ. Read the annual report and prospectus. Compare investments on the same period, class, return definition and currency, and avoid treating a single difficult calendar year as the full risk distribution."
          },
          {
            "title": "Behavioral risk and governance",
            "visual": [
              "Overconfidence and recency bias",
              "Loss aversion and escalation",
              "Confirmation bias",
              "Precommitment, review and error log"
            ],
            "speech": "Behavioral discipline is part of risk management. Overconfidence can lead to oversized positions or excessive turnover. Recency bias can make the latest market regime feel permanent. Loss aversion can encourage holding a deteriorating thesis merely to avoid realizing a loss; confirmation bias encourages searching for supportive data while ignoring contrary evidence. Institutional governance uses documented investment theses, predetermined risk limits, independent review and decision logs. Before changing a portfolio, ask what evidence changed the thesis, whether the action fits the mandate and how risk changes under stress. Review decisions by the quality of the process rather than only the outcome."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Final analyst checkpoint: 20 points",
        "visual": [
          "Q1: portfolio return (5)",
          "Q2: variance and volatility (5)",
          "Q3: drawdown and recovery (5)",
          "Q4: stress and controls (5)"
        ],
        "speech": "Pause and complete the assessment. Compute one-period total return for weights thirty, twenty, forty and ten percent with returns ten, minus five, two and one percent. Calculate modeled portfolio volatility for sixty and forty percent weights, twenty and ten percent volatilities and correlation point two five. Find maximum observed drawdown and recovery to peak for the series one hundred, one hundred ten, one hundred four, eighty-eight and ninety-nine. Finally stress the four-asset portfolio using minus thirty, minus twenty, minus eight and zero percent. Name one concrete liquidity or governance control and explain why the stress result is not a forecast. Show your work first."
      },
      "solution": {
        "title": "Assessment key and professional takeaway",
        "visual": [
          "Q1: +2.90%",
          "Q2: variance 0.0184, volatility 13.56%",
          "Q3: −20%, +25% recovery",
          "Q4: −16.2% and stress controls"
        ],
        "speech": "Award five points for the weighted return of two point nine percent and reconciled contributions. Award five for a variance of point zero one eight four and volatility about thirteen point five six percent with the cross term. Award five for twenty percent drawdown and twenty-five percent recovery. Award five for the negative sixteen point two percent stress result, an explicit control such as liquidity staging or mandate limits, and recognition that the scenario is not a probability forecast. The SEC's investor education materials and the Vanguard 2022 annual report and prospectus supply the source context. In our final lesson, we examine options, short selling and leverage before applying the full academy curriculum."
      }
    },
    "quiz": [
      [
        "Why are equal capital weights not equal risk weights?",
        "Volatilities, covariances and factor sensitivities differ.",
        "Risk contribution depends on portfolio-wide exposures, not capital dollars alone."
      ],
      [
        "A portfolio falls 20%. What gain returns it to the starting value?",
        "25%.",
        "Divide the lost 20 by the remaining 80."
      ],
      [
        "What is a limitation of stop-loss planning during a price gap?",
        "The execution price may be materially worse than the trigger.",
        "Stress sizing and liquidity constraints must account for gap loss."
      ]
    ],
    "tools": [
      [
        "ETF research",
        "/etfs"
      ],
      [
        "Stock comparison",
        "/research/compare"
      ]
    ],
    "sourceLinks": [
      {
        "label": "SEC Investor.gov asset allocation",
        "href": "https://www.investor.gov/introduction-investing/getting-started/asset-allocation"
      },
      {
        "label": "Vanguard Balanced Index Fund annual shareholder report, period ending December 31, 2022",
        "href": "https://www.sec.gov/Archives/edgar/data/889519/000110465923027116/tm231735d4_ncsr.htm"
      },
      {
        "label": "Fund prospectus",
        "href": "https://www.sec.gov/Archives/edgar/data/889519/000168386323004122/f25197d1.htm"
      }
    ],
    "revised": true
  },
  {
    "slug": "options-short-selling-and-leverage",
    "title": "Options, Short Selling and Leverage",
    "module": "risk",
    "summary": "Study options payoffs, implied volatility, Greeks, assignment, short selling, margin, daily-reset leverage and integrated portfolio risk.",
    "objectives": [
      "Calculate long and short option payoff, premium, intrinsic value and break-even at expiry.",
      "Interpret implied volatility, Greeks, liquidity, assignment and short-sale borrowing.",
      "Analyze margin, forced-liquidation and daily-reset leverage risks under stress."
    ],
    "chapters": [
      {
        "title": "Option mechanics, structures and expiration payoff",
        "topics": [
          {
            "title": "What a derivative actually represents",
            "visual": [
              "Underlying security or reference",
              "Contractual rights and obligations",
              "Expiration and settlement",
              "Counterparty and clearing structure"
            ],
            "speech": "A derivative is a contract whose value depends on an underlying security, index, rate or other reference. Unlike directly owning common shares, its rights and obligations are specifically defined by its contract terms. A futures contract, a swap and an option differ in payment structure, expiration, settlement and risk exposure. Standardized exchange-listed options have contract specifications and a clearing framework; over-the-counter contracts may introduce different counterparty and collateral risks. Before analyzing a derivative, identify the underlying, multiplier, currency, expiration, settlement terms and exercise rules. A price quotation without those details does not identify the actual economic exposure."
          },
          {
            "title": "Call and put rights",
            "visual": [
              "Call buyer: right to buy at strike",
              "Put buyer: right to sell at strike",
              "Seller: obligation if assigned",
              "Premium transfers from buyer to seller"
            ],
            "speech": "A call option gives its holder the contractual right to buy the underlying at a specified strike, or receive an equivalent cash settlement for some products. A put gives a right to sell, or receive corresponding cash settlement. The writer has the associated obligation if assigned under the contract rules. The buyer pays a premium for the right, while the seller receives the premium and takes on the obligation. An option may expire without value, and a seller may be assigned before expiration depending on the exercise style. Read the actual specifications, because not every contract delivers ordinary stock shares."
          },
          {
            "title": "Read an options chain",
            "visual": [
              "Underlying $100",
              "Call strike $105, bid $2.80 ask $3.20",
              "Standard example: multiplier 100",
              "Midpoint $3.00 ≠ guaranteed fill"
            ],
            "speech": "An options chain organizes contracts by expiration, strike and put or call type. Suppose the underlying is one hundred dollars, and a particular one hundred five strike call has a bid of two dollars and eighty cents and an ask of three dollars and twenty cents per underlying unit. The midpoint is three dollars, but that is not a guaranteed execution price. A standard unadjusted U.S. equity option typically represents one hundred shares, so a premium of three dollars corresponds to three hundred dollars per contract. Adjusted options can have different deliverables or multipliers. Check the quote timestamp, bid and ask sizes, contract terms and data permissions."
          },
          {
            "title": "Moneyness and intrinsic value",
            "visual": [
              "Stock $100",
              "Call K=95: intrinsic $5",
              "Put K=105: intrinsic $5",
              "At strike: intrinsic $0"
            ],
            "speech": "Moneyness compares the underlying price to the strike. A call has positive intrinsic value when the stock price exceeds its strike; a put has positive intrinsic value when the strike exceeds the stock price. At a stock price of one hundred dollars, a ninety-five strike call and a one hundred five strike put each have five dollars of intrinsic value per unit. An at-the-money option has no immediate intrinsic value under the simplified definition. The option may nevertheless have a substantial premium due to remaining time and uncertainty. Moneyness is not the same as a buyer's overall profitability after premium and costs."
          },
          {
            "title": "Premium and time value",
            "visual": [
              "Call: stock $100, strike $95",
              "Intrinsic $5",
              "Quoted premium $7.20",
              "Extrinsic value $2.20"
            ],
            "speech": "In another fictional snapshot, a call with strike ninety-five and the stock at one hundred has five dollars of intrinsic value. If the premium is seven dollars and twenty cents, the difference of two dollars and twenty cents is often described as extrinsic or time value. Option valuation depends on the underlying, strike, time to expiry, implied volatility, interest rates, dividends, exercise features and liquidity. The premium can change even if the stock remains flat. At expiration, a standard option's value follows its contract payoff, but before expiration the quoted value can vary significantly with those additional inputs."
          },
          {
            "title": "Long call expiration payoff",
            "visual": [
              "Strike $105, premium $3",
              "At $95: −$300",
              "At $108: $0",
              "At $120: +$1,200"
            ],
            "speech": "For a long call with a one hundred five dollar strike, three dollar premium and a one-hundred-share multiplier, the modeled expiry profit equals one hundred times the greater of stock price minus strike or zero, minus three hundred dollars. If stock finishes at ninety-five, the option has no intrinsic value and the premium is lost. At one hundred eight, intrinsic value equals the premium, giving zero before costs. At one hundred twenty, intrinsic value is fifteen dollars per share, or fifteen hundred per contract, less three hundred gives twelve hundred profit. The option can lose its entire premium, and before expiry its mark may differ from this diagram."
          },
          {
            "title": "Long put expiration payoff",
            "visual": [
              "Strike $95, premium $2",
              "At $105: −$200",
              "At $93: $0",
              "At $80: +$1,300"
            ],
            "speech": "For a fictional long put struck at ninety-five dollars with a two-dollar premium, modeled expiration profit is one hundred times the greater of strike minus final stock price or zero, minus two hundred dollars. At a final price of one hundred five, it expires without intrinsic value, resulting in a two-hundred-dollar premium loss. At ninety-three it breaks even before costs. At eighty, intrinsic value is fifteen dollars per share; net profit is thirteen hundred dollars. A bearish view can be directionally correct while an option still loses money if the move is too small or too late. Expiry payoff is distinct from an interim quotation."
          },
          {
            "title": "Short options: asymmetry and obligations",
            "visual": [
              "Writer receives premium",
              "Short call above strike: growing liability",
              "Uncovered call loss potentially unlimited",
              "Short put losses substantial if stock collapses"
            ],
            "speech": "The payoff to the option writer is the opposite of the buyer's modeled payoff before other charges. A writer receives premium but can incur obligations far larger than it. An uncovered short call has theoretically unlimited loss potential because the stock price has no fixed upper bound. A short put faces substantial possible loss if the stock collapses, though the underlying price cannot fall below zero for ordinary equity. Margin requirements can rise before expiration, and forced liquidation can create losses that differ from the final payoff. Never treat premium income as comparable to a fixed coupon without accounting for obligations and tail risk."
          },
          {
            "title": "Covered call: income and capped upside",
            "visual": [
              "Own 100 shares at $100",
              "Sell K=110 call for $2",
              "At $80: −$1,800",
              "At $120: +$1,200, upside capped"
            ],
            "speech": "Imagine one hundred shares purchased at one hundred dollars and a hypothetical short call struck at one hundred ten with a two-dollar premium. If stock finishes at eighty, the share loss is two thousand dollars and the premium offsets two hundred, for a negative eighteen hundred result. If stock finishes at one hundred twenty, the share gain is two thousand, but the call obligation is one thousand, offset by two hundred premium, leaving twelve hundred. This position still bears substantial equity downside and sacrifices gains above the strike. Assignment, dividends, taxes, execution costs and exercise timing complicate actual outcomes."
          },
          {
            "title": "Protective put: an expiry floor with a cost",
            "visual": [
              "Own 100 shares at $100",
              "Buy K=90 put for $3",
              "At $70: −$1,300",
              "At $115: +$1,200"
            ],
            "speech": "A fictional protective put combines long shares with a purchased put. Suppose one hundred shares cost one hundred dollars each, and a ninety-dollar strike put costs three dollars per share. At expiration with stock seventy, the shares lose three thousand, the put has two thousand intrinsic value, and the premium costs three hundred. Net loss is thirteen hundred dollars. At one hundred fifteen, the shares gain fifteen hundred and the put expires without intrinsic value; net profit is twelve hundred. The defined expiration payoff depends on matching quantities and contract terms. Hedge costs repeat if protection is renewed; liquidity, taxes and operational risk still matter."
          },
          {
            "title": "Vertical spread economics",
            "visual": [
              "Buy K=100 call for $6",
              "Sell K=110 call for $2",
              "Net debit $400",
              "Maximum expiry gain $600, loss $400"
            ],
            "speech": "A vertical spread pairs options of the same type and expiration with different strikes. In a fictional debit call spread, buy the one hundred strike at six dollars premium and sell the one hundred ten strike at two dollars. The net debit is four dollars per share, or four hundred per standard contract pair. At expiration, the maximum spread value is ten dollars per share, so maximum modeled profit is six hundred dollars and the maximum modeled payoff loss four hundred, assuming both legs settle as intended and before costs. Early assignment, legging risk, pin risk and contract mismatch can complicate realized losses and funding requirements."
          },
          {
            "title": "Expiration break-even versus interim P/L",
            "visual": [
              "Long call K=105, premium $3",
              "Expiry break-even $108",
              "Before expiry: remaining time and IV",
              "Bid/ask and costs change realized outcome"
            ],
            "speech": "An expiration payoff chart answers a narrow question: what happens at final settlement for a specified underlying price and contract terms? A one hundred five strike call costing three dollars has a one hundred eight break-even before costs at expiry. But before then, it may have time value at a lower price, or lose value after the underlying rises because implied volatility fell. A theoretical mark is not a realizable fill; the bid and ask can differ widely. A spreadsheet must distinguish premium paid, current marked P and L, expiration scenarios, exercise events and the actual realized transaction proceeds."
          },
          {
            "title": "American versus European exercise",
            "visual": [
              "American-style: exercise may occur before expiry",
              "European-style: exercise at expiry",
              "Physical or cash settlement depends on contract",
              "Read deliverable and cutoff rules"
            ],
            "speech": "Exercise style refers to when the holder may exercise. American-style contracts generally permit exercise before expiration, while European-style contracts generally restrict exercise to expiration under their terms. Physical settlement delivers or receives the underlying; cash settlement uses a specified calculated value. These are separate dimensions. A short holder may be assigned even when they planned to close later, and certain short calls can be especially exposed near dividends. Brokerage notification, exercise cutoff times, automatic exercise thresholds and settlement conventions matter. Never rely on the label alone; confirm the product's exact terms and operational deadlines with authoritative documentation."
          }
        ]
      },
      {
        "title": "Volatility, Greeks and liquidity",
        "topics": [
          {
            "title": "Implied volatility and uncertainty",
            "visual": [
              "Observed premium",
              "Model and other inputs",
              "Solve for volatility parameter",
              "IV does not predict direction"
            ],
            "speech": "Implied volatility is the volatility input that reconciles a model's theoretical price with an observed option premium, given the model and other assumptions. It is not simply historical return volatility. It summarizes the price of optionality under the chosen model, and reflects supply, demand, risk compensation and expectations. Options at different strikes and expirations can imply different values, creating a surface rather than one constant number. Wide spreads, stale quotes, dividend assumptions and exercise features can distort the estimate. Implied volatility is not a prediction of whether the underlying will rise or fall, and it is not a guaranteed realized range."
          },
          {
            "title": "A volatility event and premium compression",
            "visual": [
              "Before event: implied volatility 50%",
              "After: 30%",
              "Vega example $0.08 per vol point",
              "Approx. vega-only effect −$1.60/unit"
            ],
            "speech": "Suppose a fictional option has vega of eight cents per one-percentage-point implied volatility change. Before a scheduled report, implied volatility is fifty percent; afterward it is thirty, a reduction of twenty volatility points. Holding other model inputs and vega constant, the first-order effect is about negative one dollar and sixty cents per underlying unit, or one hundred sixty dollars per standard contract. In reality the stock price may change dramatically, time passes, and the option sensitivities themselves change. A large volatility move makes a linear estimate less reliable. The example shows how a correct directional view may still lose through changing premium and time."
          },
          {
            "title": "Delta: directional sensitivity",
            "visual": [
              "Option premium $4.00",
              "Delta +0.55",
              "Underlying +$1",
              "First-order premium estimate $4.55"
            ],
            "speech": "Delta measures the approximate local change in option value for a one-unit change in the underlying, with other model inputs held constant. A fictional call trading at four dollars has a delta of positive point five five. A one-dollar increase in the stock implies a first-order increase of fifty-five cents per unit, or fifty-five dollars for a standard contract, if other inputs and delta are unchanged. A put typically has negative delta for a long position. Delta varies with price, time, strike and volatility; it is not a guaranteed price response or a literal probability of profit. Contract multipliers and position sign determine portfolio delta exposure."
          },
          {
            "title": "Gamma: change in delta",
            "visual": [
              "Initial delta +0.55",
              "Gamma 0.04 per $1",
              "$2 stock increase → approximate delta 0.63",
              "Curvature: 0.5 × 0.04 × 2² = $0.08"
            ],
            "speech": "Gamma measures how delta changes with underlying price. Take our hypothetical call with delta point five five and gamma point zero four per dollar. For a two-dollar underlying increase, a local approximation adds point zero eight to delta, giving point six three. The second-order option price effect includes half gamma times the squared price movement, which is eight cents per unit in addition to the linear one dollar and ten cent estimate. Gamma itself can change rapidly, especially near expiration. This is a local model approximation, not exact P and L. Short option exposure can become more adverse as prices move and delta changes."
          },
          {
            "title": "Theta, vega and rho",
            "visual": [
              "Theta: passage of time",
              "Vega: implied volatility sensitivity",
              "Rho: interest rate sensitivity",
              "Verify unit conventions"
            ],
            "speech": "Theta estimates how option value changes as time passes, all else equal, often quoted per day. Vega estimates sensitivity to implied volatility, commonly per one percentage point. Rho measures rate sensitivity under the specified model, also with a stated scaling convention. Time decay is not constant, and option positions are not guaranteed to profit from theta without exposure to other risks. Providers can use different time, rate and volatility units. Convert sensitivities into position-dollar terms using sign, contract quantity and multiplier. Model outputs are local approximations. Simultaneous changes and discontinuous events require revaluation instead of simply adding point estimates."
          },
          {
            "title": "Portfolio delta and hedge limitations",
            "visual": [
              "Long 200 shares: +200 delta",
              "Long 2 puts, each delta −0.40 × 100",
              "Put delta −80",
              "Net local delta +120 shares-equivalent"
            ],
            "speech": "A fictional portfolio has two hundred shares and two long puts, each with delta negative point four and a multiplier of one hundred. The stock contributes positive two hundred share-equivalents. The puts contribute negative eighty, yielding local net delta positive one hundred twenty. This is a local sensitivity, not the total position value or an exact hedge percentage at every price. As the underlying moves, gamma changes the puts' delta. As time passes or volatility changes, option premiums may respond differently. A hedge must be evaluated for coverage, duration, costs, basis risk and adverse scenarios, not just its initial delta."
          },
          {
            "title": "Options volume versus open interest",
            "visual": [
              "Volume: contracts traded during interval",
              "Open interest: outstanding contracts after clearing",
              "Put/call ratios require defined universe",
              "Neither identifies net investor intent"
            ],
            "speech": "Options volume counts contracts traded over a specified interval. Open interest measures contracts outstanding under the clearing and reporting convention. A large trade can increase, decrease or leave open interest unchanged depending on whether both sides are opening or closing. A put-to-call volume ratio compares counts within a chosen universe and time period, but does not identify directional exposure. Multi-leg strategies, hedges, dealer activity and closing transactions can produce unusual counts. Examine the contract, expirations, strike distribution, quote conditions and next available open interest updates. Do not label every call purchase bullish or every high-volume option a prediction of insider knowledge."
          }
        ]
      },
      {
        "title": "Short selling and margin",
        "topics": [
          {
            "title": "Short selling: borrowing and delivery",
            "visual": [
              "Borrowed shares sold",
              "Close by buying shares back",
              "Borrow fees and dividends may be owed",
              "Recall and buy-in risk"
            ],
            "speech": "A short sale generally involves selling a security you do not own, with arrangements for borrowing and delivering shares under applicable rules. To close the short, you typically buy shares back. If prices fall, the difference may produce a profit; if prices rise, the loss can be substantial and theoretically unlimited. Borrow fees, dividend-related payments, spreads, financing costs and taxes affect the result. Share availability can change or a lender can recall the borrow, potentially forcing a close. Brokerage and regulatory rules vary by instrument and account. Analyze actual borrow, collateral, and risk constraints rather than assuming availability or stable financing costs."
          },
          {
            "title": "Short sale P/L and squeeze risk",
            "visual": [
              "Short 100 shares at $50",
              "Cover at $40: +$1,000 gross",
              "Cover at $80: −$3,000 gross",
              "20% annual borrow on $5k for 30/365 ≈ $82"
            ],
            "speech": "In a fictional example, shorting one hundred shares at fifty dollars generates five thousand in sale proceeds, subject to account restrictions. Cover at forty and the gross gain is one thousand. Cover at eighty and the gross loss is three thousand. A simplified annual borrow charge of twenty percent on constant five-thousand-dollar notional for thirty days using a three-hundred-sixty-five-day convention is about eighty-two dollars. Actual borrow charges fluctuate with loan value, rates and contract terms. Rising prices can prompt forced or voluntary covering and further demand, contributing to a squeeze. A high short interest observation alone cannot establish timing or size of such an event."
          },
          {
            "title": "Short interest and days to cover",
            "visual": [
              "Shares short = 8m",
              "Matched float = 40m",
              "Short interest / float = 20%",
              "Average volume 2m/day → 4 days"
            ],
            "speech": "Short interest is an outstanding position measure at a specified settlement or reporting date, not the same as daily short sale volume. If eight million shares are reported short and the matched free-float estimate is forty million, the ratio is twenty percent. Dividing eight million by average daily share volume of two million gives a simplified days-to-cover ratio of four. This is neither a timetable nor a guarantee that shorts can cover at ordinary volume and prices. Float definitions and data dates vary, and synthetic exposure is not always captured. Check original data availability, reporting lags, denominator and whether the security has changed structure."
          },
          {
            "title": "Margin: borrowing amplifies equity outcomes",
            "visual": [
              "Assets $20k",
              "Loan $10k",
              "Account equity $10k",
              "Gross exposure/equity = 2.0x"
            ],
            "speech": "A margin account may allow a broker to lend against eligible securities, subject to regulations and its own requirements. Assume a fictional account initially has twenty thousand dollars of long securities, ten thousand of debt, and ten thousand of equity. Gross exposure divided by account equity is two times. A ten-percent decline in assets means a two-thousand-dollar mark loss, or twenty percent of the original equity before interest and fees. Leverage amplifies gains as well as losses. Broker requirements, collateral eligibility and financing costs are not constant. Borrowed money can remain owed even after forced sales, and losses can exceed the original equity."
          },
          {
            "title": "Margin maintenance and forced-sale risk",
            "visual": [
              "Assets fall to $13k",
              "Debt still $10k",
              "Equity $3k = 23.08% of assets",
              "Hypothetical 30% maintenance: equity deficit $900"
            ],
            "speech": "Suppose the same fictional assets decline to thirteen thousand while debt remains ten thousand. Equity falls to three thousand, or approximately twenty-three point zero eight percent of asset value. If the hypothetical broker requires thirty-percent maintenance, required equity is three thousand nine hundred, implying a nine-hundred-dollar shortfall under these assumptions. That is not necessarily the amount of securities that must be sold, because liquidation changes both assets and debt. Real maintenance rules and house requirements can change, particularly for volatile or concentrated holdings. Brokers may liquidate securities without waiting for a desired response or allowing the client to choose which assets to sell."
          }
        ]
      },
      {
        "title": "Daily leverage and integrated risk",
        "topics": [
          {
            "title": "Leveraged funds and daily resetting",
            "visual": [
              "Index: 100 → 110 → 100",
              "Daily returns +10%, −9.09%",
              "Hypothetical 2x fund: 100 → 120 → 98.18",
              "Multi-day return −1.82%, before costs"
            ],
            "speech": "A daily-reset leveraged fund seeks a specified multiple of daily performance, not necessarily that multiple over longer periods. Imagine an index rising ten percent from one hundred to one hundred ten, then falling nine point zero nine percent back to one hundred. A fictional perfect two-times daily fund rises from one hundred to one hundred twenty, then falls eighteen point one eight percent to about ninety-eight point one eight. The index is flat while the fund loses approximately one point eight two percent, even before expenses or tracking differences. Compounding and path dependence explain the difference. Read the product objective, derivatives exposure and risks before interpreting returns."
          },
          {
            "title": "Historical risk evidence from the SEC",
            "visual": [
              "SEC investor bulletin: daily leveraged and inverse funds",
              "Reported four-month index gain ~2%",
              "2x daily fund fell 6%",
              "2x inverse daily fund fell 25%"
            ],
            "speech": "The SEC investor education bulletin on leveraged and inverse ETFs describes a historical example in which an index gained two percent over four months while a fund targeting twice its daily performance fell six percent, and a fund targeting twice the inverse daily performance fell twenty-five percent. The bulletin presents these examples to explain path dependence. They are not current quotes and the named returns are not predictions. Longer-horizon results depend on the sequence of daily changes, fund costs and implementation. The investor bulletin and each prospectus should be the source for understanding the objective, especially when a product uses swaps or futures."
          },
          {
            "title": "Integrated risk dashboard for derivatives",
            "visual": [
              "Notional, premium and marked exposure",
              "Delta, gamma, theta, vega and stress",
              "Margin, collateral and liquidity",
              "Assignment, settlement and counterparty"
            ],
            "speech": "Derivatives can create several simultaneous exposures, so a professional risk process tracks more than premium or contract count. Record underlying notional, current mark, cash obligations and the relevant Greek measures. Stress large price and volatility changes, time passage, illiquid quotes, early assignment, borrow recall and widening financing spreads. Revalue non-linear positions using the appropriate model and contract specifications rather than assuming Greeks remain constant. Check actual collateral, account rules, concentration and settlement obligations. Define who can authorize positions and what happens when limits fail. A position with a defined theoretical expiry payoff can still create interim operational and funding risk."
          }
        ]
      }
    ],
    "exercise": {
      "prompt": {
        "title": "Analyst assessment: 20 points",
        "visual": [
          "Q1: long call expiry P/L (5)",
          "Q2: put hedge payoff (5)",
          "Q3: short P/L and maintenance (5)",
          "Q4: daily leverage and Greek risks (5)"
        ],
        "speech": "Pause before the solution. Calculate the expiry profit for a one hundred five strike call bought for three dollars per share when stock finishes at one hundred twenty. Compute the protective put position with stock purchased at one hundred and a ninety strike put costing three dollars, when final stock is seventy. For a one-hundred-share short at fifty, calculate gross result at a cover price of eighty. Also calculate the equity percentage and illustrative thirty-percent maintenance deficit for thirteen thousand assets and ten thousand debt. Finally compute the two-day two-times daily fund outcome for index moves plus ten percent and minus nine point zero nine percent, and state one local Greek or operational limitation."
      },
      "solution": {
        "title": "Assessment solution and course transition",
        "visual": [
          "Q1: +$1,200",
          "Q2: −$1,300",
          "Q3: −$3,000",
          "equity 23.08%",
          "deficit $900",
          "Q4: −1.82%, local approximation"
        ],
        "speech": "Award five points for the call's fifteen-dollar intrinsic value less the three-dollar premium times one hundred, giving twelve hundred. The protective put result is negative thirteen hundred after premium; award five for the complete bridge. The short loses three thousand gross; the margin case has three thousand equity, twenty-three point zero eight percent, and nine hundred dollars deficit. Award five. The daily fund ends at about ninety-eight point one eight from one hundred, so loses one point eight two percent; award five for calculation and a clear limitation such as gamma or forced liquidation. Consult the OCC option disclosure document, options education reference, and SEC investor bulletins. Complete the course exam and applied research project before considering the academy finished."
      }
    },
    "quiz": [
      [
        "A $105 call costs $3 and expires with stock at $112. Profit per share?",
        "$4 before fees.",
        "Intrinsic value $7 minus $3 premium; a standard 100-share multiplier produces $400."
      ],
      [
        "Why can a short sale lose more than its original proceeds?",
        "The stock price can rise far above the entry price.",
        "The borrower must ultimately return shares and may face fees, recalls or forced cover."
      ],
      [
        "Why does a daily 2x fund not necessarily deliver twice the multi-day index return?",
        "Compounding and path dependence from daily resetting.",
        "For index +10% then −10%, cumulative index return is −1%; daily 2x returns +20% then −20% produce −4%."
      ]
    ],
    "tools": [
      [
        "ETF research",
        "/etfs"
      ],
      [
        "Risk and market research",
        "/research/tools"
      ]
    ],
    "sourceLinks": [
      {
        "label": "OCC Characteristics and Risks of Standardized Options",
        "href": "https://www.theocc.com/company-information/documents-and-archives/options-disclosure-document"
      },
      {
        "label": "Options Industry Council Greeks",
        "href": "https://www.optionseducation.org/advancedconcepts/understanding-options-greeks"
      },
      {
        "label": "SEC Investor.gov short sale investor bulletin",
        "href": "https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-51"
      },
      {
        "label": "SEC margin bulletin",
        "href": "https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/understanding-margin-accounts-investor-bulletin"
      },
      {
        "label": "SEC leveraged/inverse ETF investor alert",
        "href": "https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-alerts/sec"
      }
    ],
    "revised": true
  }
];
