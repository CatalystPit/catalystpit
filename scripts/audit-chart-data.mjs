// Full-universe READ-ONLY production audit. Run on demand, not on every commit.
// No upstream vendor requests. Never claims that structurally valid stored data was
// independently confirmed by the vendor. Exact affected tickers go into the JSON artifact.
import { neon } from '@neondatabase/serverless';
import { writeFile } from 'node:fs/promises';
import { LICENSED_CANDLE_SOURCES_SQL as SRC } from '../src/lib/licensing/providers.mjs';
import { lastCompletedSession, previousTradingDay, sessionsSince } from '../src/lib/market/market-session.mjs';
import { rsiLatest } from '../src/lib/chart/chart-indicators.mjs';
import { analyzeSeries } from '../src/lib/price-continuity.mjs';

if (!process.env.DATABASE_URL_READONLY) throw new Error('Missing DATABASE_URL_READONLY — audit NOT run');
const db = neon(process.env.DATABASE_URL_READONLY);
const now = Date.now();
const completed = lastCompletedSession(now);
const prior = previousTradingDay(completed);
const date = x => x == null ? null : String(x).slice(0, 10);
const isNum = x => x != null && Number.isFinite(Number(x));
const closeEnough = (a,b,eps=1e-5) => isNum(a) && isNum(b) &&
  Math.abs(Number(a)-Number(b)) <= Math.max(eps, Math.abs(Number(b))*1e-6);
const query = async (q, params=[]) => {
  // Enforce server-side read-only transaction and a bounded wall-clock per query.
  const [, , rows] = await db.transaction([
    db.query('SET TRANSACTION READ ONLY'),
    db.query("SET LOCAL statement_timeout = '60s'"),
    db.query(q, params),
  ]);
  return rows;
};
const report = { at: new Date(now).toISOString(), completed, prior, categories: {}, limitations: [
  'Stored history and internal consistency only; no independent vendor refetch.',
  'Missing or stale bars require classification: vendor availability, listing dates, trading halts and delistings.',
  'Intraday entitlement and provider contracts are exercised by the existing release fixtures; no mass upstream requests.',
  'Disclosure source-row coverage and caps are checked; original filings are not re-fetched.',
] };
const issue = (key, rows, explanation) => {
  report.categories[key] = { count: rows.length, explanation, rows };
  console.log(`AUDIT ${key}: ${rows.length} — ${explanation}`);
  if (rows.length) console.log('  sample: '+JSON.stringify(rows.slice(0,12)));
};
const section = name => console.log('\n=== '+name+' ===');

section('1. Credential and universe');
const [role] = await query(`select current_user as role,
  has_table_privilege(current_user,'screener_stocks','INSERT') as can_insert,
  has_table_privilege(current_user,'screener_stocks','UPDATE') as can_update,
  has_table_privilege(current_user,'ticker_daily_candles','DELETE') as can_delete`);
if (role.can_insert || role.can_update || role.can_delete) throw new Error('Refusing a write-capable credential');
console.log('Read-only database role confirmed: '+role.role);
const universe = await query(`select ticker, asset_type, exchange, ipo_date::text, price, change_pct,
  volume, avg_vol, rel_vol, rsi14, sma20, sma50, sma200, updated_at
  from screener_stocks order by ticker`);
if (!universe.length) throw new Error('Screener universe empty — cannot verify');
const map = new Map(universe.map(r => [r.ticker,r]));
const coverageByType = {};
for (const s of universe) coverageByType[s.asset_type || 'unclassified'] =
  (coverageByType[s.asset_type || 'unclassified'] || 0) + 1;
report.universe = { screenerRows: universe.length, byAssetType: coverageByType };
console.log('Universe: '+JSON.stringify(report.universe));

section('2. Every cached daily candle: source, OHLC, dates, coverage');
// One grouped scan across all stored history. No per-ticker HTTP calls or chart page renders.
const candles = await query(`select ticker, count(*)::int as all_bars,
 count(*) filter(where source = any(${SRC}))::int as licensed,
 count(*) filter(where source is null or not(source = any(${SRC})))::int as unlicensed,
 min(date) filter(where source = any(${SRC}))::text as earliest,
 max(date) filter(where source = any(${SRC}) and date <= $1::date)::text as latest,
 count(*) filter(where source = any(${SRC}) and date > $1::date)::int as after_completed,
 count(*) filter(where source = any(${SRC}) and extract(isodow from date) in (6,7))::int as weekends,
 count(*) filter(where source = any(${SRC}) and (
   open is null or high is null or low is null or close is null or
   open <= 0 or high <= 0 or low <= 0 or close <= 0 or
   open >= 'Infinity'::float8 or high >= 'Infinity'::float8 or low >= 'Infinity'::float8 or close >= 'Infinity'::float8 or
   low > least(open,close)+greatest(high,1)*1e-6 or high < greatest(open,close)-greatest(high,1)*1e-6 or
   high < low-greatest(high,1)*1e-6 or volume < 0 or volume >= 'Infinity'::float8
 ))::int as invalid, (count(*) - count(distinct date))::int as duplicate_days
 from ticker_daily_candles group by ticker order by ticker`, [completed]);
const cm = new Map(candles.map(r=>[r.ticker,r]));
const total = k => candles.reduce((a,r)=>a+Number(r[k]||0),0);
report.candles = { symbols:candles.length, rows:total('all_bars'), licensed:total('licensed'),
 unlicensed:total('unlicensed'), invalid:total('invalid'), afterCompleted:total('after_completed'),
 weekend:total('weekends'), duplicateDays:total('duplicate_days') };
console.log('Stored candles: '+JSON.stringify(report.candles));
issue('unlicensed_stored', candles.filter(r=>r.unlicensed).map(r=>({ticker:r.ticker,rows:r.unlicensed})), 'retained but must never be served');
issue('invalid_licensed_candles', candles.filter(r=>r.invalid).map(r=>({ticker:r.ticker,rows:r.invalid})), 'structural OHLC or volume violations');
issue('uncompleted_or_weekend', candles.filter(r=>r.after_completed||r.weekends).map(r=>({ticker:r.ticker,afterCompleted:r.after_completed,weekends:r.weekends})), 'daily data beyond close or on a weekend');
issue('duplicate_days', candles.filter(r=>r.duplicate_days), 'more than one stored candle for symbol/date');
const stockEtf=assetType=>['stock','etf'].includes(String(assetType||'').toLowerCase());
const scope=universe.filter(r=>stockEtf(r.asset_type));
const coverage = rows => rows.map(r=>({ticker:r.ticker,assetType:r.asset_type,exchange:r.exchange,
  price:r.price,ipoDate:date(r.ipo_date),bars:cm.get(r.ticker)?.licensed||0,
  earliest:cm.get(r.ticker)?.earliest||null,latest:cm.get(r.ticker)?.latest||null}));
const missing=coverage(universe.filter(r=>!cm.get(r.ticker)?.latest));
const stale=coverage(universe.filter(r=>cm.get(r.ticker)?.latest && cm.get(r.ticker).latest!==completed));
issue('no_licensed_completed_history', missing, 'all screener rows, including non-stock/unclassified');
issue('stale_licensed_history', stale.map(r=>({...r,sessionsBehind:sessionsSince(r.latest,now)})), 'last completed candle predates market session; classify before repair');
report.coverage = {stockEtf:scope.length,stockEtfNoHistory:missing.filter(r=>stockEtf(r.assetType)).length,
 stockEtfStale:stale.filter(r=>stockEtf(r.assetType)).length,
 stockEtfCurrent:scope.filter(r=>cm.get(r.ticker)?.latest===completed).length,
 allScreenerCurrent:universe.filter(r=>cm.get(r.ticker)?.latest===completed).length,
 cachedOutsideScreener:candles.filter(r=>!map.has(r.ticker)).length};
console.log('COVERAGE '+JSON.stringify(report.coverage));

section('3. Reconcile current closes and technical values across the screener');
// Only current symbols are directly comparable. Two writer windows currently exist:
// last 253 sessions and a 400-calendar-day history. Report differences against both;
// do not call a noncomparable stale series a passing comparison.
const ready=universe.filter(r=>cm.get(r.ticker)?.latest===completed);
const missingTechnical=[], priceDiff=[], changeDiff=[], rsiDiff=[], smaDiff=[], gaps=[], continuity=[];
let comparedPrice=0, comparedChange=0, comparedRSI=0, comparedSMA=0;
const windowFrom=new Date(new Date(completed+'T00:00:00Z').getTime()-400*86400000).toISOString().slice(0,10);
const spy=await query(`select date::text from ticker_daily_candles
 where ticker='SPY' and source=any(${SRC}) and date between $1::date and $2::date order by date`,[windowFrom,completed]);
const spyDays=spy.map(r=>r.date);
if (!spyDays.includes(completed) || spyDays.length<150) throw new Error('SPY reference coverage incomplete — price/session check NOT verified');
for (let i=0;i<ready.length;i+=500) {
  const batch=ready.slice(i,i+500).map(r=>r.ticker);
  const series=await query(`select ticker,array_agg(date::text order by date) as dates,
  array_agg(close order by date) as closes
  from ticker_daily_candles where ticker=any($1::text[]) and source=any(${SRC})
  and date between $2::date and $3::date group by ticker`,[batch,windowFrom,completed]);
  for (const b of series) {
    const s=map.get(b.ticker), cs=b.closes.map(Number), dates=b.dates;
    const first=cs.length?dates[0]:null, last=cs.at(-1);
    if (!cs.length || dates.at(-1)!==completed || cs.some(n=>!Number.isFinite(n)||n<=0)) continue;
    const quality=analyzeSeries(cs.map((close,j)=>({close,date:dates[j]})));
    if(quality.breaks.length) continuity.push({ticker:b.ticker,lastBreak:quality.lastBreak,breaks:quality.breaks});
    if (isNum(s.price)) {comparedPrice++; if(!closeEnough(s.price,last,0.0001)) priceDiff.push({ticker:b.ticker,stored:s.price,close:last,updatedAt:s.updated_at});}
    else priceDiff.push({ticker:b.ticker,stored:null,close:last,updatedAt:s.updated_at});
    if (dates.at(-2)===prior) {
      const want=(last/cs.at(-2)-1)*100;
      if (isNum(s.change_pct)) {comparedChange++; if(!closeEnough(s.change_pct,want,0.005)) changeDiff.push({ticker:b.ticker,stored:s.change_pct,expected:want});}
      else changeDiff.push({ticker:b.ticker,stored:null,expected:want});
    }
    const full=rsiLatest(cs), short=rsiLatest(cs.slice(-253));
    if (full!=null) {
      if (isNum(s.rsi14)) {comparedRSI++; if (Math.min(Math.abs(Number(s.rsi14)-full),Math.abs(Number(s.rsi14)-short))>0.5) rsiDiff.push({ticker:b.ticker,stored:s.rsi14,calendarWindow:full,sessionWindow:short});}
      else missingTechnical.push({ticker:b.ticker,metric:'rsi14',bars:cs.length});
    }
    for (const n of [20,50,200]) if(cs.length>=n) {
      const key='sma'+n, want=cs.slice(-n).reduce((a,x)=>a+x,0)/n;
      if(isNum(s[key])) {comparedSMA++; if(!closeEnough(s[key],want,0.0001)) smaDiff.push({ticker:b.ticker,metric:key,stored:s[key],expected:want});}
      else missingTechnical.push({ticker:b.ticker,metric:key,bars:cs.length});
    }
    // Dates missing inside the observed range (not IPO/head gaps). Not assumed
    // to be bad prices: legitimate halts/illiquidity can cause the same pattern.
    const set=new Set(dates);
    const absent=spyDays.filter(d=>d>=first && !set.has(d));
    if(absent.length) gaps.push({ticker:b.ticker,missingSessions:absent.length,first:absent[0],last:absent.at(-1)});
  }
  if ((i/500)%10===0) console.log(`  compared batch ${i/500+1} of ${Math.ceil(ready.length/500)}`);
}
report.compared={relativeVolumePresent:universe.filter(r=>isNum(r.rel_vol)).length, volumePresent:universe.filter(r=>isNum(r.volume)).length,eligibleCurrent:ready.length,price:comparedPrice,change:comparedChange,rsi:comparedRSI,sma:comparedSMA};
console.log('COMPARED '+JSON.stringify(report.compared));
issue('price_disagreement_or_missing',priceDiff,'latest licensed close vs screener price (timestamps included for investigation)');
issue('change_disagreement_or_missing',changeDiff,'matching two completed sessions vs stored daily change');
issue('rsi_disagreement',rsiDiff,'both shipped calculation windows differ by more than 0.5 points');
issue('sma_disagreement',smaDiff,'stored moving average differs from candle arithmetic');
issue('technical_missing',missingTechnical,'enough valid bars but absent technical');
issue('possible_price_series_breaks',continuity,'sustained level changes detected by existing continuity authority; split or symbol history needs confirmation');
issue('internal_session_gaps',gaps,'SPY traded but this ticker had no bar within observed history; possible halt/illiquidity');
issue('relative_volume_disagreement',universe.filter(r=>isNum(r.rel_vol) &&
 (!isNum(r.volume)||!isNum(r.avg_vol)||Number(r.avg_vol)<=0||!closeEnough(r.rel_vol,Number(r.volume)/Number(r.avg_vol),0.01))),
 'stored ratio does not reconcile to its denominator');

section('4. Source disclosure coverage and silent timeline truncation');
const form=await query(`select ticker,
 count(*)::int as rows,
 count(*) filter(where coalesce(superseded_by,'')='' and coalesce(is_derivative,false)=false and transaction_code in ('P','S'))::int as open_market,
 count(*) filter(where coalesce(superseded_by,'')='' and coalesce(is_derivative,false)=false and transaction_code in ('P','S') and (total_value is null or total_value<=0))::int as zero_or_missing_value,
 count(*) filter(where coalesce(superseded_by,'')='' and coalesce(is_derivative,false)=false and ((transaction_code='P' and action<>'BUY') or (transaction_code='S' and action<>'SELL')))::int as wrong_action,
 count(*) filter(where coalesce(superseded_by,'')='' and transaction_date>filing_date)::int as reversed_clock,
 count(*) filter(where coalesce(superseded_by,'')='' and (accession is null or accession=''))::int as missing_accession
 from insider_trades where filing_date>=current_date-1460 group by ticker`);
const congress=await query(`select ticker,count(*)::int as rows,count(*) filter(where action in ('BUY','SELL','SELL_PARTIAL','SELL_FULL'))::int as directional,
 count(*) filter(where disclosure_date<transaction_date)::int as reversed_clock,
 count(*) filter(where coalesce(representative,'')='' and coalesce(member_slug,'')='')::int as unknown_member
 from congress_trades where disclosure_date>=current_date-1460 and ticker is not null group by ticker`);
const catalyst=await query(`select ticker,count(*)::int as rows from eightk_filings where filed_at>=now()-interval '1460 days' group by ticker`);
const tally=(rows,k)=>rows.reduce((a,r)=>a+Number(r[k]||0),0);
report.disclosures={form4Rows:tally(form,'rows'),form4Tickers:form.length,openMarket:tally(form,'open_market'),
 congressRows:tally(congress,'rows'),congressTickers:congress.length,eightKRows:tally(catalyst,'rows'),eightKTickers:catalyst.length};
console.log('DISCLOSURES '+JSON.stringify(report.disclosures));
issue('insider_open_market_missing_value',form.filter(r=>r.zero_or_missing_value>0),'actual P/S disclosures with zero or missing value; current positive-dollar timeline predicate may omit them');
issue('insider_action_disagreement',form.filter(r=>r.wrong_action>0),'stored action disagrees with SEC transaction code');
issue('insider_reversed_clock_or_accession',form.filter(r=>r.reversed_clock||r.missing_accession),'source row needs investigation, never invent date or link');
issue('insider_timeline_cap',form.filter(r=>r.rows>4000),'source rows above the former 4000-row timeline cap; verify served timeline independently');
issue('congress_timeline_cap',congress.filter(r=>r.rows>2000),'disclosure rows above timeline cap');
issue('congress_identity_or_clock',congress.filter(r=>r.reversed_clock||r.unknown_member),'source identity/date needs investigation');
issue('catalyst_timeline_cap',catalyst.filter(r=>r.rows>2000),'8-K source rows above timeline cap');
issue('unmatched_insider_symbol',form.filter(r=>!map.has(r.ticker)&&!cm.has(r.ticker)),'not found in chart or screener inventory; may include historic/delisted/unsupported symbols');
issue('unmatched_congress_symbol',congress.filter(r=>!map.has(r.ticker)&&!cm.has(r.ticker)),'not found in chart or screener inventory; may include historic/delisted/unsupported symbols');
const [breadthGrant]=await query(`select coalesce(has_table_privilege(to_regclass('fund_holdings_breadth'),'SELECT'),false) as allowed`);
if(breadthGrant.allowed) {
  const [breadth]=await query(`select count(*)::int as rows,count(distinct ticker)::int as tickers,
    count(*) filter(where breadth<0 or breadth is null)::int as invalid from fund_holdings_breadth`);
  report.institutions=breadth;console.log('INSTITUTIONS '+JSON.stringify(breadth));
} else {report.institutions={notVerified:'CI role cannot read fund_holdings_breadth'}; console.log('NOT VERIFIED institutions: read privilege absent');}

const actionable=Object.entries(report.categories).filter(([k,v])=>v.count>0).map(([k,v])=>[k,v.count]);
report.verdict=actionable.length||!report.institutions||report.institutions.notVerified||report.institutions.invalid
 ? 'REVIEW_REQUIRED' : 'STORED_DATA_INVARIANTS_CLEAR';
report.nonzeroCategories=actionable;
await writeFile('chart-data-audit.json',JSON.stringify(report,null,2));
console.log('AUDIT VERDICT '+report.verdict+' '+JSON.stringify(actionable));
// Exit nonzero for findings — never report that unknown/missing data was verified.
// This is a separate operational audit, not a required code gate.
process.exitCode=report.verdict==='REVIEW_REQUIRED'?2:0;
