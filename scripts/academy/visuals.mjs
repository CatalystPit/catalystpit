// Scene-level editorial visual direction; aligned to catalog video[0..5].
// Values/figures used here are fictional and match the lesson examples.
export const VISUALS = {
 'what-is-the-stock-market': [
  ['What a share represents','ownership',['One common share','One million shares (example)','Fractional ownership']],
  ['Primary and secondary markets','flow',[['Company','Issues new shares'],['Investor A','Owns shares'],['Investor B','Buys existing shares']]],
  ['Price is an observed exchange','table',[['Observation','What it means'],['Bid','Buyer’s quoted price'],['Ask','Seller’s quoted price'],['Last trade','Most recent completed trade'],['New information','May change expectations']]],
  ['An index is a defined basket','bars',['Illustrative daily return (%)',[['Index',0.6,'+0.6%'],['Company A',2,'+2%'],['Company B',-1.4,'−1.4%'],['Company C',0.2,'+0.2%']]]],
  ['Share value can move both ways','bars',['10-share hypothetical position ($)',[['$20 initial',200,'$200'],['$24 price',240,'$240'],['$15 price',150,'$150 (−25%)']]]],
  ['Research before explaining a move','flow',[['Identify','Company and security'],['Observe','Price and date'],['Verify','Business and source']]]
 ],
 'how-the-stock-market-works': [
  ['From order to settlement','flow',[['Instruction','Broker receives order'],['Execution','One or several fills'],['Confirmation','Actual trade record']]],
  ['Bid and ask are different','table',[['Side','Price','Available example'],['Bid','$49.95','100 shares'],['Ask','$50.05','100 shares'],['Next ask','$50.15','200 shares'],['Spread','$0.10','Ask − bid']]],
  ['Orders control different things','table',[['Order','Priority','Limitation'],['Market','Execution','Price may vary'],['Limit','Price boundary','May not fill'],['Stop market','Trigger','Fill not guaranteed at trigger']]],
  ['Know which session you are viewing','timeline',[['Previous close','Historical price'],['Extended session','Different conditions'],['Next open','Price can gap'],['Completed session','Final daily bar']]],
  ['Weighted-average execution','formula',['100 × $50.05 + 50 × $50.15','$7,512.50 ÷ 150 ≈ $50.08','Example only • Quantity and execution price matter']],
  ['Paper-only order exercise','flow',[['Record','Quote and observation time'],['Describe','Market, limit, stop'],['Compare','Execution vs. price priority']]]
 ],
 'how-to-start-investing': [
  ['Begin with purpose and uncertainty','cards',[['Purpose','Why?','What is the money for?'],['Horizon','When?','When might it be needed?'],['Risk','What if?','What consequences would a loss have?']]],
  ['Cash and margin are not equivalent','table',[['Account concept','Cash','Margin'],['Funding','Available funds','Eligible borrowing'],['Extra risk','Market losses','Interest and liquidation risk'],['Terms','Broker disclosures','Broker and account rules']]],
  ['Diversification means exposure','cards',[['Issuer risk','Concentration','One business can dominate.'],['Sector risk','Overlap','Several stocks may share a driver.'],['Market risk','Correlation','Many assets can fall together.']]],
  ['Same starting value, different result','bars',['Hypothetical ending portfolio value ($)',[['Start',1000,'$1,000'],['One holding falls 40%',600,'$600'],['One of five falls 40%',920,'$920'],['All five fall 40%',600,'$600']]]],
  ['An evidence-based research note','flow',[['Identity','Security and business'],['Financials','Revenue, cash, debt'],['Evidence','Risk and counterargument']]],
  ['Practice without placing an order','table',[['Research journal','Record'],['Source','Original filing'],['Date','Price and fiscal period'],['Question','What do I want to understand?'],['Uncertainty','What would change my interpretation?']]]
 ],
 'what-is-day-trading': [
  ['Intraday round trip','timeline',[['Open','Session begins'],['Position opens','Hypothetical entry'],['Position closes','Hypothetical exit'],['Close','Same trading day']]],
  ['A chart is not an execution history','table',[['Data','What it can show'],['Daily candle','Open, high, low, close'],['Quote','Bid / ask at observation'],['Trade depth','Available quantities'],['Confirmation','Actual fill']]],
  ['Costs accumulate','cards',[['Spread','Price difference','Cost between bid and ask.'],['Slippage','Different fill','Reference price vs. actual execution.'],['Other costs','Expenses','Fees or borrowing, if applicable.']]],
  ['Gross price move vs executed move','table',[['Illustration','Buy','Sell','100 shares'],['Chart endpoints','$10.00','$10.10','+$10'],['Modeled fills','$10.03','$10.07','+$4']]],
  ['A favorable chart can still lose','bars',['Fictional modeled result ($)',[['Idealized gain',10,'$10'],['Executed gain',4,'$4'],['Modeled cost',-5,'−$5'],['Net',-1,'−$1']]]],
  ['Observe, simulate, document','flow',[['Observe','Completed chart'],['Identify','Missing fill assumptions'],['Test','Favorable and adverse cases']]]
 ],
 'day-trading-vs-swing-trading': [
  ['Holding period changes exposure','timeline',[['Intraday','Open and close same day'],['Swing','Several sessions'],['Longer horizon','Business and long-term context']]],
  ['A gap can change the next price','line',['Prior close → next open (fictional)',[39,40,34,35],['Earlier','Close','Next open','Later']]],
  ['Frequency and exposure tradeoffs','table',[['Consideration','Intraday','Multi-day'],['Monitoring','Frequent','Across sessions'],['Friction','Repeated fills','Depends on trades'],['Overnight news','Intended exit before close','Position exposed']]],
  ['Same parameter, different time','cards',[['10 × five-minute bars','50 minutes','Different interval and session.'],['10 × daily bars','10 sessions','Different horizon.'],['Public information','Timing','Use only information then available.']]],
  ['Overnight gap illustration','bars',['10 hypothetical shares ($)',[['Prior close',400,'$400'],['Next open',340,'$340 (−15%)']]]],
  ['Compare the complete experiment','flow',[['Set','Same risk assumptions'],['Measure','Costs and drawdown'],['Record','All outcomes, not only winners']]]
 ],
 'what-is-an-etf': [
  ['One fund, multiple possible assets','ownership',['One ETF share','Underlying portfolio','Read fund objective and holdings']],
  ['Market price and NAV','table',[['Concept','Defined by'],['NAV','Assets less liabilities per share'],['Market price','Exchange trading'],['Creation / redemption','Fund mechanism can help alignment']]],
  ['Premium calculation','formula',['($50.50 − $50.00) ÷ $50.00','1% premium','Matched observation time; fictional NAV and market price']],
  ['Costs extend beyond the ratio','formula',['$1,000 × 0.0025','$2.50 illustrative annual expense','0.25% example • Trading, taxes, and tracking may add effects']],
  ['Holdings can overlap','cards',[['Fund A','Company X','May own many of the same names.'],['Fund B','Company X','Look through the portfolio weights.'],['Concentration','Exposure','Names alone do not prove diversification.']]],
  ['Compare the prospectus','table',[['Question','Primary context'],['Objective','What exposure?'],['Benchmark','Which comparison?'],['Fees','Expense ratio / other costs'],['Holdings date','What was actually reported?']]]
 ],
 'what-are-dividends': [
  ['Declared cash distributions','flow',[['Company','Board may declare'],['Distribution','Per-share payment'],['Shareholder','Receives if entitled']]],
  ['Four distinct dividend dates','timeline',[['Declaration','Announcement'],['Ex-date','Trades without upcoming entitlement'],['Record','Issuer records holders'],['Payment','Distribution made']]],
  ['Yield rises if price falls','table',[['Scenario','Price','Past annual cash','Trailing ratio'],['A','$50','$2','4%'],['B','$25','$2','8%']]],
  ['Does the business support payments?','cards',[['Income','Profitability','Reported earnings and payout context.'],['Cash flow','Cash generation','Capital spending and working capital.'],['Obligations','Debt','Cash needs, maturities, and uncertainty.']]],
  ['Income does not cancel price losses','bars',['Hypothetical value ($)',[['Initial',50,'$50'],['Ending price',45,'$45'],['Ending + $2 cash',47,'$47 (−6%)']]]],
  ['Verify the declared event','flow',[['Locate','Dividend research'],['Verify','Issuer source and dates'],['Compare','Price vs. total return']]]
 ],
 'what-is-market-capitalization': [
  ['Equity market value','formula',['Price per share × outstanding shares','Market capitalization','For a straightforward single-class common-stock example']],
  ['Share counts are not interchangeable','table',[['Measure','What it describes'],['Outstanding','Issued shares held by shareholders'],['Float','Shares considered available to trade'],['Weighted-average diluted','EPS denominator over a period']]],
  ['The lower-priced stock may be bigger','bars',['Fictional equity value ($ billions)',[['Company A: $10 × 500m',5,'$5.0B'],['Company B: $80 × 10m',0.8,'$0.8B']]]],
  ['Split arithmetic','table',[['Measure','Before','After 2-for-1'],['Shares','500 million','1 billion'],['Theoretical price','$10','$5'],['Market cap','$5 billion','$5 billion']]],
  ['Market cap ≠ enterprise value','formula',['Equity value + debt − cash','Simplified EV concept','Definitions may also include other claims and adjustments']],
  ['Check date and security type','flow',[['Observe','Price date and market cap'],['Verify','Reported share basis'],['Check','Corporate actions and currency']]]
 ],
 'how-to-research-a-stock': [
  ['Verify security identity','cards',[['Issuer','Company','Business and filed identity.'],['Security','Ticker / class','Match listings and instruments.'],['Clock','As of when?','Price, period, public filing date.']]],
  ['The source trail','flow',[['Annual report','Business and risks'],['Quarterly report','Updated financials'],['8-K / release','Material new facts']]],
  ['Financial metrics answer different questions','table',[['Metric','Question'],['Revenue','Scale / sales'],['Operating result','Profit from operations'],['Cash flow','Cash generation'],['Debt / cash','Financial condition']]],
  ['Growth and margin can diverge','table',[['Fictional Ridge Widget','Prior','Current'],['Revenue','$100m','$120m (+20%)'],['Operating income','$12m','$6m'],['Operating margin','12%','5%'],['Operating cash flow','$10m','$2m']]],
  ['Respect the information clock','timeline',[['Event date','Transaction or development'],['Public filing','Available to readers'],['Price observation','Match market timing'],['Research note','Update evidence']]],
  ['Write a falsifiable note','flow',[['Fact','Cited primary source'],['Counterpoint','Alternative explanation'],['Unknown','What would change the view?']]]
 ],
 'how-to-use-a-stock-screener': [
  ['Define the research universe','cards',[['Universe','Security type','Common stock, ETF, or other.'],['Eligibility','Coverage','Data and metric availability.'],['Question','Defined condition','What should the screen answer?']]],
  ['Filters describe different variables','table',[['Filter','Measures'],['Market cap','Equity market value'],['Revenue growth','Reported period comparison'],['Volume','Shares traded'],['RSI','Momentum on a bounded scale']]],
  ['AND, OR and sort','cards',[['AND','All pass','Narrows the candidate universe.'],['OR','Any pass','Broadens a selection.'],['Sort','Order','Changes display order, not proof of quality.']]],
  ['Illustrative filter funnel','bars',['Fictional qualifying stocks',[['Eligible',100,'100'],['Market cap condition',60,'60'],['Positive earnings',30,'30'],['Positive growth',12,'12']]]],
  ['Missing and stale are distinct','table',[['Observation','Meaning'],['Price date','Completed-session snapshot'],['Fiscal period','Financial measurement date'],['Filed date','Public disclosure date'],['Blank','Unavailable / unsuitable field, not zero']]],
  ['Screen, verify, compare','flow',[['Define','Save filters and sort'],['Inspect','Company and source filing'],['Document','What the screen does not prove']]]
 ],
 'what-is-insider-buying': [
  ['Reported ownership changes','cards',[['Issuer','Company','Security identified in filing.'],['Reporting owner','Person or entity','Officer, director or covered holder.'],['Public report','Form 4','Transaction and filing facts.']]],
  ['Form 4 transaction codes','table',[['Code','Reported event'],['P','Open-market / private purchase'],['S','Open-market / private sale'],['M','Exercise / conversion under instructions'],['A / F / other','Awards, withholding or other events']]],
  ['Purchase is not exercise','table',[['Fictional transaction','Shares','Price','Interpretation'],['P purchase','5,000','$20','$100,000 gross'],['M exercise','10,000','Review footnotes','Separate event']]],
  ['Read the original filing fields','flow',[['Identity','Issuer and reporting owner'],['Transaction','Code, quantity, price, date'],['Footnotes','Security and ownership']]],
  ['Public availability matters','timeline',[['Transaction','Reported date'],['Form 4 filed','Public evidence'],['Research','Only information then available']]],
  ['Check the original SEC document','table',[['Evidence checklist','Record'],['Owner','Direct / indirect'],['Rows','Non-derivative / derivative'],['Footnotes','Price and conditions'],['Uncertainty','Do not infer motive']]]
 ],
 'how-to-track-congressional-stock-trades': [
  ['A disclosure is not a live feed','cards',[['House','Official disclosure','Check chamber and original report.'],['Senate','Official disclosure','Use public source.'],['Owner','Category','Member, spouse or dependent as reported.']]],
  ['Transaction and disclosure clocks','timeline',[['Transaction','Reported date'],['Awareness','Applicable deadline rules'],['Public report','Available for research']]],
  ['Reported dollar ranges','table',[['Field','Fictional report'],['Transaction type','Purchase'],['Amount','$15,001–$50,000'],['Exact amount','Not disclosed'],['Share count / price','Not disclosed']]],
  ['Delayed filing example','timeline',[['Oct 1','Transaction'],['Oct 10','Not yet public'],['Oct 25','Disclosure publicly available']]],
  ['Record facts, not motive','cards',[['Amendment','Corrects details','Avoid duplicate transactions.'],['Family owner','Preserve category','Do not attribute personally.'],['Price effect','Unknown','No causal or legal inference.']]],
  ['Verify the source','flow',[['Locate','Disclosed transaction'],['Open','Original chamber record'],['Describe','Dates, direction, range, limits']]]
 ],
 'what-is-institutional-ownership': [
  ['Reported holdings are snapshots','cards',[['Manager','Reporting entity','May manage many accounts.'],['Security','Reportable position','Class and shares matter.'],['Snapshot','Quarter-end','Not necessarily current.']]],
  ['13F scope and reporting clock','timeline',[['Quarter-end','Covered holding snapshot'],['Reporting window','Generally 45 days'],['Public filing','Research availability']]],
  ['Shares increased while value declined','table',[['Fictional holding','Quarter 1','Quarter 2'],['Shares','100,000','120,000 (+20%)'],['Illustrative price','$20','$15'],['Market value','$2.0m','$1.8m (−10%)']]],
  ['Holdings change ≠ executed trade','cards',[['Quarterly difference','Share count','Not trade date or fill.'],['Market value','Price effects','Value changes can occur without new shares.'],['Amendments','Reporting scope','Review identity and corporate actions.']]],
  ['Two different dates','timeline',[['Quarter-end','Position measured'],['Manager may change','Current holdings unknown'],['Report filed','Information becomes public']]],
  ['Verify across compatible quarters','flow',[['Select','Manager and security'],['Compare','Reported shares / period'],['State','Scope, dates, missing items']]]
 ],
 'what-is-a-stock-catalyst': [
  ['Events may change expectations','cards',[['Company','Earnings / financing','Read actual disclosure.'],['Sector','Industry developments','Check competing effects.'],['Market','Broader information','Do not assign cause automatically.']]],
  ['Scheduled versus unscheduled','timeline',[['Estimated event','Not confirmed'],['Event occurs','Observed development'],['Public filing','Available evidence']]],
  ['Read the document and exhibits','table',[['Original filing field','Research question'],['Event / filing date','When did it happen / become public?'],['Item code','What type of disclosure?'],['Exhibit','Actual announcement'],['Conditions','Proposed, completed, amended?']]],
  ['Positive sales, negative price move','table',[['Fictional report','Prior','Current'],['Revenue','$100m','$110m (+10%)'],['Outlook','Prior outlook','Lowered'],['Price','$30','$27 (−10%)']]],
  ['Correlation is not causation','cards',[['Expectations','Not always known','No invented consensus.'],['Other events','Competing context','Sector and company news.'],['Timing','Match observations','Public event before or after price?']]],
  ['Build a dated event dossier','flow',[['Verify','Original SEC event'],['Compare','Price and sector context'],['Keep','Alternative explanation / uncertainty']]]
 ],
 'how-to-read-candlestick-charts': [
  ['Four prices in one interval','candle',['Open $20','High $23','Low $19','Close $22']],
  ['Body and wicks','candle',['Body: $20–$22','Upper wick: $1','Lower wick: $1','Range: $4']],
  ['Example OHLC','table',[['Price component','Fictional bar'],['Open','$20'],['High','$23'],['Low','$19'],['Close','$22']]],
  ['What the candle cannot tell you','formula',['High $23 − Low $19','$4 range','Close − open = +$2 (+10%) • High/low sequence unknown']],
  ['Add volume and context','cards',[['Volume','Shares traded','Match bar interval.'],['Adjustments','Corporate actions','Check price series.'],['Annotation','Reported event','Temporal association, not cause.']]],
  ['Read a completed bar','flow',[['Set','Interval and session'],['Record','OHLC, range, volume'],['Ask','What does the bar not reveal?']]]
 ],
 'what-is-rsi': [
  ['RSI is a momentum scale','rsi',['0','30','60 example','70','100']],
  ['A relative-strength transformation','formula',['100 − 100 ÷ (1 + RS)','RS = smoothed gains ÷ losses','Matched data and smoothing • Not a price return']],
  ['Calculate the illustrative ratio','formula',['0.60 ÷ 0.40 = 1.5','100 − 100 ÷ 2.5 = 60','Hypothetical average gains/losses; not live indicator']],
  ['Common momentum reference levels','rsi',['0','30 (oversold reference)','60','70 (overbought reference)','100']],
  ['Same setting, different intervals','table',[['Setting','Elapsed observation'],['14 daily bars','14 sessions plus smoothing history'],['14 hourly bars','14 hourly observations plus history'],['Incomplete bar','May still change'],['Missing value','Not a zero reading']]],
  ['Context, not a forecast','flow',[['Record','Session and RSI'],['Compare','Historical price path'],['Check','Volume and verified events']]]
 ],
 'what-are-moving-averages': [
  ['Smoothing past closes','line',['Illustrative closes ($)',[10,12,11,13,14,13],['1','2','3','4','5','6']]],
  ['SMA and EMA conventions','table',[['Method','Weighting','Caution'],['SMA','Equal within window','Old observation leaves'],['EMA','Recent prices weigh more','Depends on prior history'],['Both','Past data','Lag and interval matter']]],
  ['Five-observation simple average','formula',['($10 + $12 + $11 + $13 + $14) ÷ 5','$12.00 SMA','Five fictional closing prices']],
  ['Average rises as newest close falls','formula',['($12 + $11 + $13 + $14 + $13) ÷ 5','$12.60 SMA','Old $10 leaves the window; newest close falls $14 → $13']],
  ['Trend descriptions can lag','ma',['Price','Short average','Long average']],
  ['Compare the correct period','flow',[['Identify','SMA or EMA and bars'],['Check','Completed observation'],['Document','Historical relationship, not prediction']]]
 ],
 'what-is-the-pe-ratio': [
  ['Price-to-earnings multiple','formula',['Share price ÷ specified EPS','P/E multiple','Positive, compatible earnings • Not a percentage return']],
  ['Trailing and forward earnings','table',[['Definition','Denominator'],['Trailing P/E','Reported past earnings, stated period'],['Forward P/E','Forecast future earnings'],['Adjusted EPS','Defined adjustments / reconciliation'],['Diluted EPS','Stated share-count convention']]],
  ['Same price, different ratios','table',[['Fictional company','Price','Trailing EPS','P/E'],['A','$30','$2.00','15×'],['B','$30','$0.50','60×']]],
  ['Earnings changes the multiple','table',[['Scenario','Price','EPS','P/E'],['A: original','$30','$2','15×'],['A: lower EPS','$30','$1','30×'],['C: loss','$30','−$2','Not meaningful']]],
  ['A multiple is not a full valuation','cards',[['Earnings','Quality','One-time and accounting effects.'],['Company','Risk','Debt, cash, operating context.'],['Peer group','Comparability','Industry and period.']]],
  ['Verify the denominator','flow',[['Record','P/E definition and date'],['Read','EPS and financial notes'],['Compare','Matched company context']]]
 ],
 'how-to-read-financial-statements': [
  ['Three statements, three questions','table',[['Statement','Measures'],['Income','Activity / earnings over period'],['Balance sheet','Resources and claims at a date'],['Cash flow','Cash changes over period']]],
  ['Income statement connects costs and profit','bars',['Fictional Cedar Tools ($m)',[['Revenue',150,'$150m'],['Cost of revenue',90,'$90m'],['Gross profit',60,'$60m'],['Operating income',25,'$25m']]]],
  ['Balance sheet equation','formula',['Assets − liabilities = equity','$180m − $110m = $70m','Fictional accounting equity, not market capitalization']],
  ['Cash flow classification','cards',[['Operating','Operations','Receipts and payments.'],['Investing','Long-term assets','Capex, acquisitions, asset sales.'],['Financing','Capital','Debt, equity and distributions.']]],
  ['Calculate margins from matched periods','formula',['$60m ÷ $150m = 40% gross margin','$25m ÷ $150m ≈ 16.7% operating margin','Same fictional annual reporting period']],
  ['Cash generation differs from profit','formula',['$18m OCF − $12m capex','$6m simplified free cash flow','Illustrative definition only • Verify filed source and dates']]
 ],
 'what-is-an-earnings-report': [
  ['Earnings reporting clock','timeline',[['Fiscal period end','Activity measured'],['Release / 8-K','Results become public'],['10-Q / 10-K','Detailed filed statements']]],
  ['Read the comparable actuals','table',[['Metric','Question'],['Revenue','Sales and growth'],['Operating margin','Operating profit / revenue'],['Net income','Reported bottom-line result'],['Diluted EPS','Earnings per share basis']]],
  ['Reported, adjusted and guidance','cards',[['Reported','Actual','Read source financials.'],['Adjusted','Definition','Check reconciliation.'],['Guidance / consensus','Estimates','Distinct from actuals; no invented data.']]],
  ['Fictional Summit Components results','table',[['Quarterly result','Prior year','Current'],['Revenue','$200m','$220m (+10%)'],['Operating income','$30m','$22m'],['Operating margin','15%','10%'],['Diluted EPS','$0.90','$0.70']]],
  ['Growth does not establish a beat','cards',[['Growth','Actual vs. prior','Sales rose 10%.'],['Beat / miss','Actual vs. expectation','Requires matched pre-release estimate.'],['Reaction','Price observation','Not proof of cause.']]],
  ['Create an earnings dossier','flow',[['Validate','Actual vs. estimated date'],['Read','Results, adjustments, outlook'],['Assess','Strength, weakness, unknown']]]
 ],
};
