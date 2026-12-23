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

export const FILING_STORIES = [
  {
    slug: 'form-4-vs-13f-vs-congress-stock-trades',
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
    slug: 'borr-insider-buying-december-2026',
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
    slug: 'strategy-mstr-stock-sale-proceeds-december-2026',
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
    slug: 'capital-one-cars-com-acquisition-december-2026',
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
    '@context': 'https://schema.org', '@type': 'Article',
    headline: story.title, description: story.description, datePublished: story.published,
    mainEntityOfPage: canonical(storyPath(story)),
    author: { '@type': 'Organization', name: siteName, url: canonical('/') },
    publisher: { '@type': 'Organization', name: siteName, url: canonical('/') },
    citation: story.sources.map(([, url]) => url),
  };
}
