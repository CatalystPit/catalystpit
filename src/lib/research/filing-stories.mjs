// Dated editorial evidence, not live quotes or a second implementation of any market metric.
// All purchase amounts below are for these two specifically identified disclosures, not a net
// insider-flow aggregate. The issuer notices disclose more decimal places than rendered Form 4.
const borrSources = [
  ['SEC Form 4 — November 30, 2026', 'https://www.sec.gov/Archives/edgar/data/1715497/000162828026076150/xslF345X03/wk-form4_1796052685.xml'],
  ['SEC Form 4 — December 22, 2026', 'https://www.sec.gov/Archives/edgar/data/1715497/000162828026080780/xslF345X06/wk-form4_1797947959.xml'],
  ['November 27 transaction notification (issuer attachment)', 'https://storage.mfn.se/c/aHR0cHM6Ly9hcGkzLm9zbG8ub3Nsb2JvcnMubm8vdjEvbmV3c3JlYWRlci9hdHRhY2htZW50P21lc3NhZ2VJZD02ODc3MjAmYXR0YWNobWVudElkPTMzNzQ0NA/pdf.pdf?news-id=cd346721-5468-5418-a7d6-f52a5f5f961d#page=1'],
  ['December 21 issuer PDMR announcement', 'https://www.inderes.se/en/releases/borr-drilling-limited-notification-of-pdmr-transaction-25'],
];

export const BORR_PURCHASES = [
  { date: 'Nov 27, 2026', shares: 500000, priceTenThousandths: 41757, balance: 50617808 },
  { date: 'Dec 21, 2026', shares: 500000, priceTenThousandths: 49985, balance: 51117808 },
];
const usd = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
const count = n => n.toLocaleString('en-US');
const purchaseDollars = row => row.shares * row.priceTenThousandths / 10000;
const totalBorr = BORR_PURCHASES.reduce((sum, row) => sum + purchaseDollars(row), 0);

// In tenths of $1 million, as reported in footnote 5 of the December 21 8-K.
export const STRATEGY_ALLOCATIONS = [
  ['STRC preferred-share repurchases', 3283],
  ['Bitcoin purchases', 683],
  ['Allocation to USD cash', 2329],
];
const strategyTotal = 6295;
const millions = n => '$' + (n / 10).toFixed(1) + 'M';
const shareOfProceeds = n => (100 * n / strategyTotal).toFixed(1) + '%';
const published = '2026-12-22';

// December 18 and 21, 2026, disclosed in three identified Form 4s. Integer cents preserve the
// displayed weighted-average prices, not unreported execution-level prices or fees.
export const ESOA_PURCHASES = Object.freeze([
  {owner:'Marshall Reynolds',date:'Dec 21',signed:'Dec 23',shares:100000,priceCents:865,ownership:'Direct',balance:1325373},
  {owner:'Douglas Reynolds',date:'Dec 18',signed:'Dec 23',shares:10800,priceCents:817,ownership:'Indirect — children',balance:447947},
  {owner:'Douglas Reynolds',date:'Dec 21',signed:'Dec 23',shares:1500,priceCents:851,ownership:'Indirect — children',balance:449447},
  {owner:'Patrick Farrell',date:'Dec 18',signed:'Dec 22',shares:3475,priceCents:817,ownership:'Direct',balance:15934},
]);
const esoaShares=ESOA_PURCHASES.reduce((sum,r)=>sum+r.shares,0);
const esoaCents=ESOA_PURCHASES.reduce((sum,r)=>sum+r.shares*r.priceCents,0);
const esoaSharePct=(100*ESOA_PURCHASES[0].shares/esoaShares).toFixed(1);
const esoaFarrellPct=(100*ESOA_PURCHASES[3].shares/(ESOA_PURCHASES[3].balance-ESOA_PURCHASES[3].shares)).toFixed(1);
const esoaMarshallPct=(100*ESOA_PURCHASES[0].shares/(ESOA_PURCHASES[0].balance-ESOA_PURCHASES[0].shares)).toFixed(1);
const exactUsd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
export const FILING_STORIES = [
  {
    news:true, slug:'ionis-astrazeneca-agreement-december-2026',
    seoTitle: "Ionis–AstraZeneca: $374M scheduled, $625M milestones",
    title:'Ionis and AstraZeneca: $374 million scheduled payments and conditional milestones',
    shortTitle:'Ionis–AstraZeneca agreement terms',
    description:'Ionis December 23 Form 8-K distinguishes scheduled payments, approval and sales milestones.',
    published:'2026-12-26',
    answer:'Ionis disclosed an amendment to its AstraZeneca eplontersen collaboration on December 23, 2026. The agreement provides for $374 million in two $187 million installments scheduled for 2026 and mid-2027, plus $50 million conditional on US approval in cardiomyopathy and up to $575 million in sales milestones. Scheduled and conditional payments are not evidence of cash already received.',
    table:{caption:'Payment and milestone terms described in the December 23 Form 8-K', headings:['Term','Amount','Interpretation'],rows:[
      ['Scheduled installments','$187 million + $187 million','2026 and mid-2027; not a receipt confirmation'],
      ['US approval milestone','$50 million','Contingent on US approval in cardiomyopathy'],
      ['Sales milestones','Up to $575 million','Contingent on achievement of sales milestones'],
      ['Royalties','Up to mid-single digits','Revised percentage of eplontersen net sales']
    ]},
    sections:[
      {heading:'What changed in the agreement?',paragraphs:['Ionis subsidiary Akcea and AstraZeneca entered into the December 23 amendment following an opt-out effective August 1, 2026. After the ongoing clinical and transition activities are complete, AstraZeneca is to assume worldwide development, regulatory, manufacturing, commercialization and medical-affairs responsibilities for eplontersen. The issuer says the amendment itself will be included with its annual Form 10-K.']},
      {heading:'Are the milestones guaranteed revenue?',paragraphs:['No. The scheduled installments are separate from regulatory and commercial milestones. The latter depend on the conditions described in the filing. Do not add contingent payments to received cash or recognized revenue.']},
      {heading:'What should researchers verify next?',paragraphs:['Review subsequent disclosures and financial statements for actual cash receipts, recognition timing, regulatory developments and milestone achievement. This filing does not establish why the stock traded at any price.']}
    ],
    method:'Read the December 23 Form 8-K and distinguish the scheduled installments from the conditional approval and sales milestones. The $374 million total is the sum of two stated $187 million installments. No market return or cash receipt is inferred.',
    sources:[['Ionis Form 8-K — December 23, 2026','https://www.sec.gov/Archives/edgar/data/874015/000114036126049478/ef20088499_8k.htm']],
    links:[['IONS stock research','/ticker/IONS'],['Material 8-K disclosures','/filings/material-8k'],['SEC filing analysis','/research'],['Research source methodology','/research/editorial-standards']]
  },

  {
    news:true,
    slug:'esoa-insider-purchases-december-2026',
    seoTitle: "ESOA insider buying: director bought 100,000 shares",
    title:'Energy Services of America insider purchases: one director accounted for 86% of shares',
    description:'Three ESOA Form 4s report 115,775 purchased shares over December 18 and 21, 2026. Compare ownership balances and the estimated $994,392 purchase value.',
    published:'2026-12-24',
    answer:'Three Energy Services of America (ESOA) reporting owners disclosed four common-stock purchase rows dated December 18 and 21, 2026. The selected transactions total '+count(esoaShares)+' shares and an estimated '+usd(esoaCents/100)+' using the displayed Form 4 prices. Director Marshall Reynolds accounted for '+esoaSharePct+'% of the shares. The filings distinguish direct positions from shares held indirectly through children.',
    table:{
      caption:'Four code P acquisitions from the three specified SEC Form 4s, December 2026',
      headings:['Reporting owner','Trade / signature date','Shares','Reported price','Estimated value','Ownership and balance after row'],
      rows:ESOA_PURCHASES.map(r=>[r.owner,r.date+' / '+r.signed,count(r.shares),exactUsd(r.priceCents/100),exactUsd(r.shares*r.priceCents/100),r.ownership+' · '+count(r.balance)])
    },
    sections:[
      {heading:'Who accounted for most of the disclosed purchases?',paragraphs:[
        'Marshall Reynolds reported 100,000 shares at a weighted-average $8.65 on December 21, with a subsequent direct balance of 1,325,373 shares. That one row represents '+esoaSharePct+'% of the selected purchase shares. The dollar amounts are estimates based on the price displayed in each filing, not exact execution-level proceeds.',
        'Douglas Reynolds reported 10,800 and 1,500 shares held indirectly through children at $8.17 and $8.51. These are two separate reported purchase rows, not increases in his direct holding.'
      ]},
      {heading:'How did the direct positions change?',paragraphs:[
        'For Patrick Farrell, the 3,475-share purchase and reported post-transaction direct balance of 15,934 imply a prior direct balance of 12,459; the purchase was '+esoaFarrellPct+'% of that prior balance. The equivalent single-row calculation for Marshall Reynolds is '+esoaMarshallPct+'%. This compares the change in each selected directly held balance, not ownership of the whole company.',
        'The two Douglas Reynolds indirect purchase balances progress from 447,947 to 449,447 shares after the reported rows. Do not combine those balances or add the separately reported retirement-account holding as another purchase.'
      ]},
      {heading:'Why exclude 3,299 shares from the purchase totals?',paragraphs:[
        'Douglas Reynolds also reported a December 23 transaction coded F for 3,299 shares surrendered in connection with tax settlement on a restricted stock award. It is not a code P purchase. The reported direct balance in that row belongs to a different ownership form than the purchases through children.',
        'These three filings describe selected disclosed transactions, not every ESOA trade or every change to the reporting owners’ interests. They do not establish any motive or predict future performance.'
      ]}
    ],
    method:'Select the four Table I common-stock acquisitions coded P in the three linked original SEC Form 4s. Table dates use the transaction and signature dates from the signed forms, not inferred EDGAR acceptance timestamps. Multiply shares by displayed price to cents, add the four estimates and round the total to the nearest dollar in the summary. Weighted averages are as reported; execution-level prices and fees are unavailable. Compare a directly held balance only with its own pre-row balance, and exclude the code F tax settlement, non-transaction balances and other ownership vehicles.',
    sources:[
      ['Marshall Reynolds Form 4 (signed December 23)', 'https://www.sec.gov/Archives/edgar/data/1357971/000110465926140490/xslF345X06/tm2632662-1_4seq1.xml'],
      ['Douglas Reynolds Form 4 (signed December 23)', 'https://www.sec.gov/Archives/edgar/data/1357971/000110465926140492/xslF345X06/tm2632662-2_4seq1.xml'],
      ['Patrick Farrell Form 4 (signed December 22)', 'https://www.sec.gov/Archives/edgar/data/1357971/000110465926139953/xslF345X06/tm2632574-1_4seq1.xml']
    ],
    links:[['ESOA stock research','/ticker/ESOA'],['Insider trading tracker','/insiders'],['Insider cluster buying','/insiders/cluster-buys'],['Research methodology','/research/editorial-standards']]
  },
  {
    news: true,
    slug: 'united-bancorp-repeat-insider-purchases-december-2026',
    seoTitle: "United Bancorp: seven insiders’ December stock buys",
    title: 'United Bancorp: seven insiders repeated same-day stock purchases in December',
    description: 'UBCP Form 4s show the same seven buyers on May 27 and December 21, 2026. Compare transaction dates, reported prices and direct ownership.',
    published: '2026-12-24',
    answer: 'Seven United Bancorp (UBCP) reporting insiders purchased 10,534 shares on December 21, 2026, at a reported $14.75 per share, totaling $155,376.50. The same seven reported purchases of 10,228 shares on May 27 at $14.93, totaling $152,704.04. The two cohorts total $308,080.54. Their filings do not establish that the purchases were coordinated or predict the stock’s performance.',
    table: {
      caption: 'The same seven reporting owners on two transaction dates',
      headings: ['Reporting owner', 'May 27 shares', 'December 21 shares'],
      rows: [
        ['Gary Glessner','3,527','3,953'],
        ['Jonathan Clark','1,511','2,171'],
        ['Scott Everson, CEO','2,213','1,659'],
        ['Erin Ball','632','950'],
        ['Randall Greenwood, CFO','1,034','949'],
        ['John Hoopingarner','931','698'],
        ['Matthew Branstetter','380','154'],
        ['Total','10,228','10,534'],
      ],
    },
    sections: [
      {heading:'The disclosure dates are different from the purchase dates', paragraphs:['The December transactions were dated December 21 and filed December 22. The comparison uses the May 27 and December 21 transaction dates and direct common-stock purchase records reported as transaction code P. It is not a tally of all purchases made by the company’s insiders in 2026.']},
      {heading:'How much did the seven reporting owners buy?', paragraphs:['The seven December share counts sum to 10,534; at the reported $14.75 price that is $155,376.50. The seven May share counts sum to 10,228; at $14.93 that is $152,704.04. These are the values from the selected disclosed share quantities and prices, not a market-wide net insider-flow metric.']},
      {heading:'What the pattern does and does not establish', paragraphs:['The repeated names and dates are evidence of recurring purchases by those individuals. The records do not establish intent, whether the purchases were arranged together, or whether a subsequent price change was caused by the disclosures. Check original reporting-owner documents, subsequent amendments and other ownership changes before drawing conclusions.']},
    ],
    method: 'Compare the two sets of seven direct non-derivative Form 4 purchase records, using the transaction date rather than filing date. Multiply the reported shares by the common reported price for each date; exclude other owners and dates. The complete UBCP insider history provides each individual filing link. The two totals are historical transaction-specific arithmetic, not a forecast or current market value.',
    sources: [
      ['Complete original filing links in UBCP transaction history','https://www.catalystpit.com/ticker/UBCP/insiders'],
      ['CEO May Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000008/xslF345X06/primary_doc.xml'],
      ['CEO December Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000019/xslF345X06/primary_doc.xml'],
      ['Glessner May Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000007/primary_doc.xml'],
      ['Glessner December filing index','https://www.sec.gov/Archives/edgar/data/1355961/000119901226000017/0001199012-26-000017-index.htm'],
      ['Clark May Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000012/xslF345X06/primary_doc.xml'],
      ['Clark December Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000021/primary_doc.xml'],
      ['Hoopingarner May Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000011/xslF345X06/primary_doc.xml'],
      ['Greenwood December filing index','https://www.sec.gov/Archives/edgar/data/731653/000119901226000015/0001199012-26-000015-index.htm'],
      ['Branstetter May filing index','https://www.sec.gov/Archives/edgar/data/1199012/000119901226000009/0001199012-26-000009-index.htm'],
      ['Branstetter December Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000018/primary_doc.xml'],
      ['Ball December Form 4','https://www.sec.gov/Archives/edgar/data/731653/000119901226000020/primary_doc.xml'],
    ],
    links: [['UBCP stock research','/ticker/UBCP'],['UBCP original insider transactions','/ticker/UBCP/insiders'],['Market-wide insider buying and disclosure report','/research/market-intelligence'],['How to read Form 4 and other disclosures','/research/form-4-vs-13f-vs-congress-stock-trades']],
  },

  {
    news: true,
    slug: 'matinas-pipe-financing-december-2026',
    seoTitle: "Matinas BioPharma $5.5M PIPE financing terms",
    title: 'Matinas BioPharma $5.5 million financing: common shares, preferred shares and closing conditions',
    description: 'MTNB proposed $5.5M financing on Dec 23, 2026: two closings, conversion shares and anti-dilution terms.',
    published: '2026-12-23',
    answer: 'Matinas BioPharma (MTNB) disclosed an agreement for a proposed $5.5 million private placement. The first tranche comprises approximately $4 million of common stock; the second comprises $1.5 million of convertible preferred stock. Both closings were conditional in the December 23 Form 8-K. The announced gross proceeds are not cash already received, and the preferred conversion shares are not common shares already issued.',
    table: {
      caption: 'Financing terms as disclosed on December 23, 2026',
      headings: ['Measure', 'Disclosed terms', 'Interpretation'],
      rows: [
        ['Common stock', '3,322,255 shares at $1.204', 'Approximately $4 million in first-tranche gross proceeds'],
        ['Preferred stock', '1,500 shares at $1,000 stated value', '$1.5 million in second-tranche gross proceeds'],
        ['Initial conversion shares', 'Up to 1,245,846 common shares', 'Potential future common shares, not issued common stock'],
        ['Combined potential common shares', '4,568,101', 'Sum of initial common and potential conversion shares; excludes other instruments'],
        ['Expected first closing', 'On or before December 31, 2026', 'Subject to closing conditions'],
        ['Expected second closing', 'January 2027', 'Subject to closing conditions'],
        ['Existing Series C / warrant price reset', '$5.25 to $1.204', 'Anti-dilution terms, not a separate cash raise'],
      ],
    },
    sections: [
      { heading: 'Has Matinas already received the $5.5 million?', paragraphs: [
        'The filing reports an agreement reached December 22 and announced December 23. It describes expected gross proceeds before expenses, with separate expected closing dates. It does not confirm receipt of those proceeds. Later closing disclosures are the relevant evidence of completion.',
      ] },
      { heading: 'What is the potential common-share impact?', paragraphs: [
        'Adding the planned first-tranche common issuance (3,322,255) and the initially convertible amount (1,245,846) yields 4,568,101 potentially issued common shares from these two components. That is a conditional share count, not a dilution percentage. Calculating actual dilution requires a verified pre-transaction share denominator and any other subsequent changes.',
        'The filing also identifies a reset of the conversion price on existing Series C preferred shares and the exercise price of existing warrants issued in February 2025. That is additional capital-structure context; the reset does not by itself establish that any warrants were exercised.',
      ] },
      { heading: 'What should readers verify next?', paragraphs: [
        'Check subsequent closing notices, the preferred designation and any resale registration before treating the announced shares as outstanding or freely tradable. The CFO transition described in Item 5.02 is also tied to the initial closing. Reporting a financing agreement and actually completing it are separate events.',
      ] },
    ],
    method: 'Read the financing and related securities provisions in the December 23 Form 8-K. The combined potential common share count is a simple sum of the two specifically disclosed components, not the company’s fully diluted share count. No price move, forecast, recommendation or completed financing is inferred.',
    sources: [['Matinas BioPharma Form 8-K, December 23, 2026', 'https://www.sec.gov/Archives/edgar/data/1582554/000149315226058007/form8-k.htm']],
    links: [['MTNB stock research', '/ticker/MTNB'], ['Material SEC 8-K filings', '/filings/material-8k'], ['All-market material filing monitor', '/catalysts'], ['Co-reported material disclosure items', '/research/data']],
  },

  {
    news: true,
    slug: 'hb-fuller-ams-acquisition-financing-december-2026',
    seoTitle: "H.B. Fuller: £659M AMS acquisition and debt filing",
    title: 'H.B. Fuller closes £659 million AMS acquisition: what the debt filing says',
    description: 'FUL completed its AMS purchase on December 22, 2026. Separate the £659 million acquisition price, $600 million incremental loan and management’s synergy target.',
    published: '2026-12-23',
    answer: 'H.B. Fuller (FUL) completed its acquisition of Advanced Medical Solutions on December 22, 2026, for approximately £659 million. At closing it refinanced about $969.3 million of existing Term B loans and added $600 million of new Term B borrowing, bringing that facility to roughly $1.57 billion. The purchase price and loan balances are different measures in different currencies.',
    table: {
      caption: 'What changed at closing, according to the December 22 Form 8-K',
      headings: ['Measure', 'Disclosed amount or date', 'Interpretation'],
      rows: [
        ['AMS share consideration', '285 pence per share', 'Cash consideration under the scheme'],
        ['Total purchase price', 'Approximately £659 million', 'Acquisition consideration, in pounds sterling'],
        ['Existing Term B loan refinanced', '$969.3 million', 'Refinanced principal, not entirely new debt'],
        ['Incremental Term B loan', '$600 million', 'Additional borrowing'],
        ['Amended Term B facility', '$1.57 billion', 'Combined principal, rounded'],
        ['Term B maturity', 'February 15, 2032', 'Extended maturity'],
      ],
    },
    sections: [
      { heading: 'Did FUL take on $1.57 billion in entirely new borrowing?', paragraphs: [
        'No. Item 1.01 separates the replacement of existing Term B principal from the added borrowing. The filing says rates and commitment fees on the amended facility did not change. The revolving credit and Term A facilities were also unchanged. Investors should distinguish refinanced debt from incremental debt rather than adding the entire amended facility to the prior balance.',
      ] },
      { heading: 'Has the acquisition actually closed?', paragraphs: [
        'Yes. Item 2.01 identifies the effective date of the UK court-approved arrangement as December 22. The target became an indirectly wholly owned subsidiary. Unlike a newly announced deal, this disclosure establishes completion; it does not establish the acquired operations’ subsequent profitability.',
      ] },
      { heading: 'Which figures are expectations rather than results?', paragraphs: [
        'The company’s accompanying announcement targets about $55 million of annualized revenue and cost benefits by 2031 and a return to a net leverage range of 2.5 to 3.0 times within two years of closing. Those are management objectives, not realized savings or a current leverage calculation.',
        'The Form 8-K says required acquired-business statements and pro forma financial information will follow in an amendment. That later evidence is important for evaluating the combined business. Do not divide the sterling consideration by a dollar-denominated earnings figure without a consistent conversion and period.',
      ] },
    ],
    method: 'We distinguish completed acquisition terms and facility principal in Items 1.01 and 2.01 from forward-looking estimates in Exhibit 99.1. Dollar loan values are rounded for readability; the acquisition consideration remains in GBP. No spot FX conversion, valuation or investment forecast is inferred.',
    sources: [
      ['H.B. Fuller Form 8-K, December 22, 2026', 'https://www.sec.gov/Archives/edgar/data/39368/000143774926040535/ful20261221_8k.htm'],
      ['Closing announcement, Exhibit 99.1', 'https://www.sec.gov/Archives/edgar/data/39368/000143774926040535/ex_1061204.htm'],
    ],
    links: [['FUL stock research', '/ticker/FUL'], ['Material SEC 8-K filings', '/filings/material-8k'], ['AAR acquisition financing case', '/research/aar-mro-acquisition-financing-december-2026']],
  },
  {
    news: true,
    slug: 'aar-mro-acquisition-financing-december-2026',
    seoTitle: "AAR’s 65% MRO Holdings purchase: financing and dilution",
    title: 'AAR closes 65% MRO Holdings purchase: cash, preferred shares and dilution',
    description: 'AAR’s December 22 Form 8-K separates $2.33 billion estimated cash, $780.8 million of convertible preferred shares and remaining ownership options.',
    published: '2026-12-23',
    answer: 'AAR Corp. (AIR) completed its previously announced purchase of a 65% interest in MRO Holdings on December 22, 2026. The filing describes estimated cash consideration of $2.3319 billion plus convertible preferred stock valued by agreement at approximately $780.8 million. The preferred stock is convertible into approximately 5.78 million common shares, subject to the certificate’s adjustments.',
    table: {
      caption: 'AAR acquisition consideration and capital structure at closing',
      headings: ['Measure', 'Amount', 'Scope'],
      rows: [
        ['Initial equity interest', '65%', 'Purchased interest, not the whole company'],
        ['Estimated cash consideration', '$2.3319 billion', 'Subject to post-closing adjustments'],
        ['Preferred stock consideration', '$780.8 million', 'Agreed value, rounded'],
        ['Potential common shares on conversion', '5,783,894', 'Subject to conversion terms and adjustments'],
        ['Adjustment escrow', '$22.5 million', 'Secures post-closing price adjustments'],
      ],
    },
    sections: [
      { heading: 'How much did AAR pay for the acquired stake?', paragraphs: [
        'The two disclosed consideration components add to about $3.11 billion for the purchased 65% stake, before eventual adjustment to the estimated cash component. This is not a disclosed enterprise value for 100% of MRO Holdings. The escrow secures adjustments; it should not be counted as an additional acquisition price based on the summary alone.',
      ] },
      { heading: 'Does convertible preferred stock mean common shares were issued immediately?', paragraphs: [
        'Not necessarily. Item 3.02 reports the preferred issuance and the possible common shares on conversion. Those potential common shares are distinct from common shares already outstanding. The percentage dilution cannot be established solely from this filing without the correct outstanding-share denominator and the conversion terms.',
        'AAR identifies senior-note proceeds, revolving credit borrowings and a prior common-stock private placement as funding sources. It also funded an intercompany loan used to retire the target’s existing credit agreement. That is separate from the purchase consideration components.',
      ] },
      { heading: 'What happens to the remaining ownership?', paragraphs: [
        'The filing describes an initial call option and additional options tied to the second, third and fourth anniversaries of closing. Those rights are not proof that the remaining stake was already acquired on December 22. Watch later filings for exercise, additional consideration and share-count changes.',
      ] },
    ],
    method: 'This analysis uses the acquisition and securities-issuance details in the December 22 Form 8-K. The rounded combined estimate adds the cash component and agreed preferred-stock value, not debt refinancing or contingent future acquisitions. Conversion terms and estimated cash may change.',
    sources: [
      ['AAR Form 8-K, December 22, 2026', 'https://www.sec.gov/Archives/edgar/data/1750/000110465926139912/tm2632182d2_8k.htm'],
    ],
    links: [['AIR stock research', '/ticker/AIR'], ['Material SEC 8-K filings', '/filings/material-8k'], ['H.B. Fuller acquisition financing case', '/research/hb-fuller-ams-acquisition-financing-december-2026']],
  },
  {
    slug: 'short-interest-vs-short-sale-volume',
    seoTitle: "Short interest vs. short-sale volume explained",
    title: 'Short interest vs. short-sale volume: how to read the difference',
    description: 'Learn why daily short-sale volume is not short interest, how reporting dates differ, and what to check before interpreting a crowded short trade.',
    published: '2026-12-23',
    answer: 'Short interest measures outstanding short positions at a specified reporting date. Daily short-sale volume measures shares traded as short sales during a session within the dataset’s reporting scope. A short sale that is closed the same day can increase daily short-sale volume without adding to outstanding short interest. Neither measure alone establishes a squeeze or predicts returns.',
    table: {
      caption: 'Two distinct measures of short-selling activity',
      headings: ['Measure', 'What it counts', 'Time basis'],
      rows: [
        ['Short interest', 'Outstanding short positions in shares', 'Reporting-date snapshot, generally twice monthly'],
        ['Daily short-sale volume', 'Shares executed as short sales in the covered venues', 'Individual trading session'],
        ['Short-sale volume percentage', 'Short-sale volume relative to trading volume within the same reporting scope', 'Individual session'],
      ],
    },
    sections: [
      { heading: 'How can short-sale volume be high without short interest rising?', paragraphs: [
        'Consider a hypothetical trader who sells 500 shares short and buys back 500 shares before the session ends. If the short sale is included in the relevant volume file, the file counts the 500 shares. No new position remains from this round trip at a subsequent short-interest snapshot. Conversely, a short held open for several reporting dates can remain in the position reports without another short sale.',
      ] },
      { heading: 'Does FINRA daily volume cover every market trade?', paragraphs: [
        'FINRA’s daily files aggregate eligible off-exchange transactions reported to its facilities. Exchange trading data is separate. A percentage computed from FINRA’s covered trades alone should not be represented as a percentage of the entire market unless the inputs support that coverage. Never compare a venue-specific numerator with an unrelated denominator.',
      ] },
      { heading: 'What should investors check before citing short interest?', paragraphs: [
        'Record the security, share count, settlement or report date, and publication date. When comparing short interest as a share of the float or a days-to-cover statistic, confirm the denominator, its date and the trading-volume lookback. Separate reported positions from estimates; if a denominator or report is absent, do not assume zero or invent a current percentage.',
        'For another example of date and scope constraints, institutional Form 13F reports certain quarter-end long holdings, not a complete picture of a manager’s net short exposure. Review the underlying disclosure before comparing ownership datasets.',
      ] },
    ],
    method: 'Based on FINRA’s explanation of short interest and its short-sale volume reporting notice, plus the SEC’s discussion of existing data sources. The 500-share example is deliberately hypothetical. This guide does not calculate live short interest, float or a squeeze score.',
    sources: [
      ['FINRA — distinction between short interest and daily volume', 'https://syndication.finra.org/content/short-interest-what-it-what-it-not'],
      ['FINRA — guidance on short-sale volume files', 'https://www.finra.org/sites/default/files/2019-07/information-notice-051019.pdf'],
      ['SEC — discussion of existing short-sale data, footnotes 490–492', 'https://www.sec.gov/files/rules/final/2023/34-98738.pdf#page=170'],
    ],
    links: [['Short interest research', '/short-interest'], ['Stock screener', '/screener'], ['Reporting systems compared', '/research/form-4-vs-13f-vs-congress-stock-trades']],
  },
  {
    slug: 'form-4-vs-13f-vs-congress-stock-trades',
    seoTitle: "Form 4 vs. 13F vs. congressional trade reporting",
    title: 'Form 4 vs. Form 13F vs. congressional stock trades: reporting delays explained',
    description: 'Compare insider trades, congressional STOCK Act reports and institutional holdings: filing deadlines, dates, available amounts and the limits of cross-source comparisons.',
    published,
    answer: 'SEC Form 4 generally reports a corporate insider transaction within two business days. Congressional periodic transaction reports typically follow within 30 days of notice and no later than 45 days after a reportable trade. Form 13F reports certain institutional holdings at quarter end, generally within 45 days of that quarter’s close. They describe different events and should not be treated as simultaneous buy signals.',
    table: {
      caption: 'How three public disclosure systems differ',
      headings: ['Source', 'What it reports', 'Typical filing deadline', 'What the report cannot establish'],
      rows: [
        ['SEC Form 4', 'Individual reportable changes in insider ownership', '2 business days after transaction', 'Investment motive or future return'],
        ['Congressional PTR', 'Covered transactions exceeding $1,000, with amount ranges', 'Earlier of 30 days after notice or 45 days after trade', 'Exact execution price or current ownership'],
        ['SEC Form 13F', 'Reportable holdings at quarter end for qualifying managers', '45 days after quarter end', 'Exact trade date, execution price or full portfolio exposure'],
      ],
    },
    sections: [
      { heading: 'Why is a filing date different from a trade date?', paragraphs: [
        'A real example: the Borr Drilling purchase dated December 21, 2026 appears on a Form 4 signed December 22. The trade date tells us when Drew Holdings bought the shares; the filing date tells us when the public disclosure arrived. The same distinction applies to a congressional report, where the permitted delay is longer.',
        'A 13F is different. A holding in a report for September 30 describes the quarter-end position, even when the report is published in November. An increase from one quarter to the next does not establish when during that period the position changed.',
      ] },
      { heading: 'Are all three disclosures exact dollar amounts?', paragraphs: [
        'A Form 4 purchase row may state shares and a price, including a rounded or weighted price. Congressional reports disclose transaction amount ranges, not necessarily exact dollar values. Form 13F reports the value and size of reportable quarter-end positions, not the money paid to open each position.',
        'The SEC 13F FAQ also explains that short positions are not reported or netted against longs. A manager’s reported long stock position is therefore not a complete picture of net market exposure.',
      ] },
      { heading: 'How should investors compare the three sources?', paragraphs: [
        'First match the issuer or security, then preserve each source’s event date, publication date and amount basis. Review the Form 4 transaction code and ownership form; check the congressional report’s ownership and transaction range; compare 13F share counts for the same manager and quarter.',
        'Catalyst Pit’s consensus research brings these public disclosure types together while distinguishing agreement from conflict. A coincident filing date is not proof of coordinated buying. A lack of a filing also does not prove a lack of activity.',
      ] },
    ],
    method: 'Reporting requirements are summarized from the SEC’s Form 4 instructions, its Form 13F FAQ, and the House and Senate ethics offices. Exceptions, amendments, late reports and confidential treatment can affect public visibility. This guide describes public research evidence, not legal advice.',
    sources: [
      ['SEC — Form 4 instructions', 'https://www.sec.gov/files/form4.pdf'],
      ['House Committee on Ethics — periodic transaction report deadlines', 'https://ethics.house.gov/periodic-transaction-report-calculator/'],
      ['Senate Select Committee on Ethics — financial disclosure', 'https://www.ethics.senate.gov/ethicsrules/financialdisclosure/'],
      ['SEC — Form 13F instructions', 'https://www.sec.gov/info/edgar/forms/form13f.pdf'],
      ['SEC — Form 13F FAQ, including short positions', 'https://www.sec.gov/rules-regulations/staff-guidance/frequently-asked-questions-about-form-13f'],
      borrSources[1],
    ],
    links: [['Insider trading tracker', '/insiders'], ['Congressional stock trades', '/politicians'], ['Institutional 13F holdings', '/institutions'], ['Cross-source consensus research', '/consensus'], ['BORR filing case study', '/research/borr-insider-buying-december-2026']],
  },
  {
    news: true,
    slug: 'borr-insider-buying-december-2026',
    seoTitle: "Borr Drilling: two 500,000-share insider purchases",
    title: 'Borr Drilling insider buying: two 500,000-share purchases',
    description: 'Two disclosed Drew Holdings purchases of BORR totaled $4.59 million. Compare the SEC Form 4 ownership balances with the issuer’s precise transaction prices.',
    published,
    answer: 'Borr Drilling director Tor Olav Trøim reported two purchases of 500,000 BORR shares each through Drew Holdings, dated November 27 and December 21, 2026. Together those two purchases cost ' + usd(totalBorr) + ' using the prices in the issuer’s transaction notifications.',
    table: {
      caption: 'Two selected BORR purchases: transaction dates, prices and reported indirect ownership',
      headings: ['Trade date', 'Shares bought', 'Price/share', 'Purchase value', 'Indirect balance after trade'],
      rows: BORR_PURCHASES.map(row => [row.date, count(row.shares), '$' + (row.priceTenThousandths / 10000).toFixed(4), usd(purchaseDollars(row)), count(row.balance)]),
    },
    sections: [
      { heading: 'Why does the SEC display slightly different prices?', paragraphs: [
        'The rendered SEC forms show $4.18 and $5.00, rounded to cents. The corresponding issuer notifications give $4.1757 and $4.9985. Multiplying the more precise prices by 500,000 shares each produces the total shown above. The notifications and the Form 4s describe the same two purchases; adding them together as four trades would double count.',
      ] },
      { heading: 'Did the director personally buy one million shares?', paragraphs: [
        'Both acquisitions are reported under transaction code P with indirect ownership. The filings identify Drew Holdings as the holder and explain that Drew Trust owns it, with Trøim as the trust beneficiary. The 51,117,808 figure is the reported indirect balance after the December purchase, not another purchase of 51 million shares.',
        'Both forms separately report 44,709 restricted stock units subject to a future vesting condition. Those units are not included in the purchase total. The two linked transactions alone do not establish the director’s entire trading history or the reason for buying.',
      ] },
      { heading: 'What should a reader verify in the next filing?', paragraphs: [
        'Check the transaction date, the acquisition or disposal code, the price footnote and whether the ownership is direct or indirect. Compare the running balance for the same ownership vehicle, rather than adding balances across filings. These are historical disclosures, not a prediction of BORR’s future price.',
      ] },
    ],
    method: 'We compare the two specified SEC Form 4 reports with the issuer transaction notifications. Dollar amounts use shares × reported four-decimal price; they exclude restricted stock units, other trades and any unreported fees. This is not a claim about all BORR activity since November.',
    sources: borrSources,
    links: [['BORR stock research', '/ticker/BORR'], ['Insider trading tracker', '/insiders'], ['CEO and CFO purchases', '/insiders/ceo-cfo-buying']],
  },
  {
    news: true,
    slug: 'strategy-mstr-stock-sale-proceeds-december-2026',
    seoTitle: "Strategy (MSTR): $629.5M stock-sale proceeds",
    title: 'Strategy (MSTR): where $629.5 million in stock-sale proceeds went',
    description: 'Strategy’s December 21 Form 8-K breaks down $629.5 million in common-stock sale proceeds: STRC repurchases, bitcoin purchases and cash.',
    published,
    answer: 'Strategy reported $629.5 million in net proceeds from 10,933,462 Class A common shares sold in the December 14–20, 2026 reporting period. The December 21 Form 8-K says $328.3 million went to STRC preferred-share repurchases, $68.3 million to bitcoin purchases and $232.9 million to USD cash.',
    table: {
      caption: 'Reported allocation of MSTR stock-sale proceeds, December 14–20',
      headings: ['Use of proceeds', 'Net proceeds allocated', 'Share of proceeds'],
      rows: STRATEGY_ALLOCATIONS.map(([label, amount]) => [label, millions(amount), shareOfProceeds(amount)]),
    },
    sections: [
      { heading: 'How much of the proceeds went to bitcoin?', paragraphs: [
        'Bitcoin purchases accounted for ' + shareOfProceeds(683) + ' of the proceeds reported for this period. Preferred-share repurchases accounted for ' + shareOfProceeds(3283) + ', and cash accounted for ' + shareOfProceeds(2329) + '. These percentages describe the reported allocation of this one financing period, not the value or composition of Strategy’s entire balance sheet.',
      ] },
      { heading: 'Why distinguish MSTR from STRC?', paragraphs: [
        'MSTR refers to the Class A common stock sold in the at-the-market program. STRC refers to a separate preferred security that Strategy repurchased. Selling one class and repurchasing another are different transactions; the 8-K does not describe $629.5 million of bitcoin buying.',
        'The filing reports net proceeds after commissions and includes shares sold but not yet settled as of December 18. A cash allocation from this offering is also not the same as the company’s total cash reserve.',
      ] },
      { heading: 'What can the next 8-K tell investors?', paragraphs: [
        'Follow subsequent disclosures to see new common-stock issuance, changes in bitcoin holdings, preferred repurchases and reported cash allocations. Do not assume the percentages from this week will persist. This analysis is a snapshot of the December 21 filing.',
      ] },
    ],
    method: 'Footnote 5 of the at-the-market offering update supplies all three categories. We divide each reported allocation by $629.5 million and round the result to one decimal; rounded percentages may not add to exactly 100%.',
    sources: [['Strategy Form 8-K — December 21, 2026, ATM update and footnote 5', 'https://www.sec.gov/Archives/edgar/data/1050446/000119312526504333/mstr-20261221.htm']],
    links: [['MSTR stock research', '/ticker/MSTR'], ['Material SEC 8-K filings', '/filings/material-8k'], ['Stock screener', '/screener']],
  },
  {
    news: true,
    slug: 'capital-one-cars-com-acquisition-december-2026',
    seoTitle: "Capital One’s proposed Cars.com deal: $17 per share",
    title: 'Capital One’s proposed Cars.com acquisition: $17 per share explained',
    description: 'Read the December 2026 merger filings for the $993 million proposed Cars.com acquisition, tender offer structure, closing conditions and timing.',
    published,
    answer: 'Capital One and Cars.com announced a proposed cash acquisition on December 21, 2026. The agreement, entered into December 20, provides for a $17.00-per-share tender offer, with an announced equity value of about $993 million. Closing was expected in the first quarter of 2027, subject to conditions; this was an announcement, not a completed takeover.',
    table: {
      caption: 'Terms reported in the December 21 announcement',
      headings: ['Term', 'Reported detail'],
      rows: [
        ['Acquirer / target', 'Capital One (COF) / Cars.com (CARS)'],
        ['Cash consideration', '$17.00 per share'],
        ['Announced equity value', 'Approximately $993 million'],
        ['Structure', 'Tender offer followed by second-step merger'],
        ['Expected closing', 'Q1 2027, subject to conditions'],
      ],
    },
    sections: [
      { heading: 'Is the $17 offer the current stock price?', paragraphs: [
        'No. The $17 is contractual cash consideration for eligible shares if the proposed transaction is completed. The market price can differ because the transaction may be delayed, amended or fail to close. The reported $993 million is equity value and should not be substituted for enterprise value.',
      ] },
      { heading: 'What has to happen before the acquisition closes?', paragraphs: [
        'The companies described a tender offer for Cars.com shares, followed by a merger to acquire remaining eligible shares. The offer had not begun at the announcement. Conditions include sufficient shares being tendered, U.S. antitrust waiting-period clearance and required Canadian competition approval.',
        'The announced timing is an expectation, not a guaranteed date. The December 21 SEC release says tender-offer materials on Schedule TO and the target’s response on Schedule 14D-9 will follow at commencement. Readers should verify the subsequent documents and changes rather than assuming the merger has closed.',
      ] },
      { heading: 'Why is Capital One buying Cars.com?', paragraphs: [
        'The companies described a plan to connect Cars.com’s vehicle marketplace and dealer technology with Capital One’s automotive financing tools. Those are the companies’ stated objectives, not independently established future benefits. The agreement does not guarantee revenue growth or a particular stock return.',
      ] },
    ],
    method: 'This dated note compares the merger agreement summary in Cars.com’s Item 1.01 Form 8-K with the joint announcement filed as Exhibit 99.1. Terms are as announced on December 21, 2026, and may change.',
    sources: [
      ['Cars.com Form 8-K — merger agreement, Item 1.01', 'https://www.sec.gov/Archives/edgar/data/1683606/000119312526504359/d157020d8k.htm'],
      ['Capital One Form 8-K — December 21, 2026', 'https://www.sec.gov/Archives/edgar/data/927628/000119312526504393/d193636d8k.htm'],
      ['Joint announcement (SEC Exhibit 99.1)', 'https://www.sec.gov/Archives/edgar/data/927628/000119312526504393/d193636dex991.htm'],
    ],
    links: [['CARS stock research', '/ticker/CARS'], ['COF stock research', '/ticker/COF'], ['Material SEC 8-K filings', '/filings/material-8k']],
  },
];

export const storyPath = story => '/research/' + story.slug;
export function storyArticleSchema(story, canonical, siteName) {
  return {
    '@context': 'https://schema.org', '@type': story.news === true ? 'NewsArticle' : 'Article',
    headline: story.title, description: story.description, datePublished: story.published,
    mainEntityOfPage: canonical(storyPath(story)),
    author: { '@type': 'Organization', name: 'Catalyst Pit Research', url: canonical('/research/editorial-standards') },
    publisher: { '@type': 'Organization', '@id': canonical('/')+'#organization', name: siteName, url: canonical('/') },
    citation: story.sources.map(([, url]) => url),
  };
}


