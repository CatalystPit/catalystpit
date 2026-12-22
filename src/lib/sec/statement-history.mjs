// Ticker-only EDGAR statement history. Does not write screener facts or metrics.
// Each displayed value has exact period, unit and accession provenance. A blank is not zero.
import { spanDays, isAnnualSpan, isQuarterSpan } from './xbrl-facts.mjs';

export const STATEMENT_HISTORY_VERSION = 2;
const annualForm = f => /^(10-K|20-F|40-F)(\/A)?$/.test(f);
const interimForm = f => /^(10-Q|6-K)(\/A)?$/.test(f);
const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const currency = u => /^[A-Z]{3}$/.test(u) && u !== 'XXX';
const id = f => f.start ? f.start + '|' + f.end : f.end;
const nextDay = d => new Date(Date.parse(d) + 86400000).toISOString().slice(0,10);
const valid = f => f && date(f.end) && date(f.filed) && f.end <= f.filed &&
  typeof f.val === 'number' && Number.isFinite(f.val) && /^\d{10}-\d{2}-\d{6}$/.test(f.accn || '') &&
  (annualForm(f.form) || interimForm(f.form)) && (!f.start || (date(f.start) && f.start < f.end));
const direct = f => ({ value: f.val, start: f.start || null, end: f.end, sources: [f], method: 'reported' });
const d = (key, label, gaap, ifrs = [], options = {}) => ({ key, label, gaap, ifrs, ...options });
const INCOME = [
  d('revenue','Reported revenue',['Revenues'],['Revenue']),
  d('contractRevenue','Revenue from customer contracts',['RevenueFromContractWithCustomerExcludingAssessedTax']),
  d('cost','Cost of revenue',['CostOfGoodsAndServicesSold','CostOfRevenue'],['CostOfSales']),
  d('gross','Gross profit',['GrossProfit'],['GrossProfit']),
  d('rd','Research & development',['ResearchAndDevelopmentExpense'],['ResearchAndDevelopmentExpense']),
  d('sga','Selling, general & administrative',['SellingGeneralAndAdministrativeExpense']),
  d('operating','Operating income',['OperatingIncomeLoss'],['ProfitLossFromOperatingActivities']),
  d('pretax','Income before income taxes',['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest','IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments'],['ProfitLossBeforeTax']),
  d('tax','Income tax expense (benefit)',['IncomeTaxExpenseBenefit'],['IncomeTaxExpenseContinuingOperations']),
  d('net','Net income attributable to parent',['NetIncomeLoss'],['ProfitLossAttributableToOwnersOfParent']),
  d('epsBasic','Basic EPS',['EarningsPerShareBasic'],['BasicEarningsLossPerShare'],{perShare:true}),
  d('epsDiluted','Diluted EPS',['EarningsPerShareDiluted'],['DilutedEarningsLossPerShare'],{perShare:true}),
];
const BALANCE = [
  d('cash','Cash & equivalents',['CashAndCashEquivalentsAtCarryingValue'],['CashAndCashEquivalents']),
  d('receivables','Current accounts receivable, net',['AccountsReceivableNetCurrent'],[]),
  d('inventory','Inventory',['InventoryNet'],['Inventories']),
  d('currentAssets','Current assets',['AssetsCurrent'],['CurrentAssets']),
  d('ppe','Property, plant & equipment, net',['PropertyPlantAndEquipmentNet'],['PropertyPlantAndEquipment']),
  d('goodwill','Goodwill',['Goodwill'],['Goodwill']),
  d('assets','Total assets',['Assets'],['Assets']),
  d('payables','Current accounts payable',['AccountsPayableCurrent'],[]),
  d('currentLiabilities','Current liabilities',['LiabilitiesCurrent'],['CurrentLiabilities']),
  d('currentDebt','Long-term debt, current portion',['LongTermDebtCurrent']),
  d('noncurrentDebt','Long-term debt, noncurrent',['LongTermDebtNoncurrent']),
  d('liabilities','Total liabilities',['Liabilities'],['Liabilities']),
  d('retained','Retained earnings (deficit)',['RetainedEarningsAccumulatedDeficit'],['RetainedEarnings']),
  d('equity','Equity attributable to parent',['StockholdersEquity'],['EquityAttributableToOwnersOfParent']),
].map(r=>({...r,instant:true}));
const CASHFLOW = [
  d('cfo','Operating cash flow',['NetCashProvidedByUsedInOperatingActivities'],['CashFlowsFromUsedInOperatingActivities']),
  d('da','Depreciation, depletion & amortization',['DepreciationDepletionAndAmortization']),
  d('capex','Cash paid for property, plant & equipment',['PaymentsToAcquirePropertyPlantAndEquipment'],['PurchaseOfPropertyPlantAndEquipment']),
  d('cfi','Investing cash flow',['NetCashProvidedByUsedInInvestingActivities'],['CashFlowsFromUsedInInvestingActivities']),
  d('cff','Financing cash flow',['NetCashProvidedByUsedInFinancingActivities'],['CashFlowsFromUsedInFinancingActivities']),
  d('dividends','Cash dividends paid',['PaymentsOfDividends'],['DividendsPaid']),
  d('repurchases','Payments to repurchase common stock',['PaymentsForRepurchaseOfCommonStock'],[]),
];
const definitions = [...INCOME,...BALANCE,...CASHFLOW];

// Same exact start/end and unit only. Later-filed facts can restate history; conflicting observations
// on the most recent filing day remain blank (array order and accession sorting are not authority).
function newest(rows) {
  if (!rows.length) return null;
  const filed = rows.reduce((max,f)=>f.filed>max?f.filed:max,'');
  const latest = rows.filter(f=>f.filed===filed);
  if (latest.some(f=>f.val!==latest[0].val)) return null;
  return latest.slice().sort((a,b)=>a.accn.localeCompare(b.accn))[0];
}
function groups(rows, keyFn) {
  const m = new Map();
  for (const f of rows) { const k=keyFn(f); if (!m.has(k)) m.set(k,[]); m.get(k).push(f); }
  return m;
}
function exactRows(gaap, tags, unit, instant, taxonomy) {
  return tags.map(tag=>({tag, rows:(gaap[tag]?.units?.[unit] || []).filter(valid)
    .filter(f=>instant ? !f.start : !!f.start)
    .map(f=>({tag:taxonomy+':'+tag,unit,start:f.start||null,end:f.end,accn:f.accn,filed:f.filed,form:f.form,fp:f.fp||null,val:f.val}))}));
}

function selectCurrency(facts, taxonomy) {
  const core = definitions.filter(r=>['revenue','contractRevenue','assets','net','cfo'].includes(r.key));
  const annualCandidates = [], interimCandidates = [];
  for (const row of core) for (const tag of row[taxonomy==='us-gaap'?'gaap':'ifrs']) {
    for (const [unit, xs] of Object.entries(facts[tag]?.units || {})) {
      if (!currency(unit)) continue;
      for (const f of xs) if (valid(f)) {
        if (annualForm(f.form) && (row.instant ? !f.start && f.fp==='FY' : f.start && isAnnualSpan(spanDays(f.start,f.end)))) annualCandidates.push({unit,end:f.end});
        else if (!row.instant && f.start && isQuarterSpan(spanDays(f.start,f.end))) interimCandidates.push({unit,end:f.end});
      }
    }
  }
  const candidates=annualCandidates.length?annualCandidates:interimCandidates;
  const latest = candidates.reduce((m,f)=>f.end>m?f.end:m,'');
  const units = [...new Set(candidates.filter(f=>f.end===latest).map(f=>f.unit))];
  return units.length===1 ? units[0] : null;
}

// If period-end date is ambiguous (multiple distinct starts for the same end), refuse that
// row/date rather than selecting a short stub or overlapping reporting period.
function onePerEnd(cells) {
  const m = new Map();
  for (const [end, xs] of groups(cells, f=>f.end)) {
    if (xs.every(f=>f.start===xs[0].start && f.value===xs[0].value)) m.set(end,xs[0]);
  }
  return m;
}
function fromTag(rows, mode, def, annualEnds, quarterEnds) {
  const eligibleRows=mode==='annual'&&!def.instant?rows.filter(f=>annualForm(f.form)&&isAnnualSpan(spanDays(f.start,f.end))):rows;
  const byIdentity=groups(eligibleRows,id);
  const facts=[...byIdentity.values()].map(newest).filter(Boolean);
  if (def.instant) return onePerEnd(facts.filter(f=>(mode==='annual'?annualEnds:quarterEnds).has(f.end)).map(direct));
  if (mode==='annual') return onePerEnd(facts.filter(f=>annualForm(f.form)&&isAnnualSpan(spanDays(f.start,f.end))).map(direct));
  const exactQuarter=facts.filter(f=>isQuarterSpan(spanDays(f.start,f.end))).map(direct);
  const seenEnd=new Set(rows.filter(f=>isQuarterSpan(spanDays(f.start,f.end))).map(f=>f.end));
  if (def.perShare) return onePerEnd(exactQuarter);
  const derived=[];
  // Difference only two cumulative intervals with precisely the same fiscal start, and a
  // residual that is an actual single quarter. Never treat the first available YTD as Q1.
  // Same filing is preferred. Across filings, require both exact cumulative legs to be
  // uncontested across their known revisions; no mixing restated and unrevised legs.
  for (const total of facts) {
    if (seenEnd.has(total.end)) continue;
    const days=spanDays(total.start,total.end);
    const n=days>=160&&days<=200?2:days>=245&&days<=295?3:isAnnualSpan(days)?4:0;
    if (!n || (n===4 && !annualForm(total.form))) continue;
    const legs=facts.filter(f=>f.start===total.start && f.end<total.end &&
      isQuarterSpan(spanDays(nextDay(f.end),total.end)) &&
      (n===2?isQuarterSpan(spanDays(f.start,f.end)):n===3?spanDays(f.start,f.end)>=160&&spanDays(f.start,f.end)<=200:spanDays(f.start,f.end)>=245&&spanDays(f.start,f.end)<=295));
    if (legs.length!==1) continue;
    const prior=legs[0];
    const same=byIdentity.get(id(prior)).filter(f=>f.accn===total.accn);
    const exactPrior=same.length?newest(same):prior;
    if (!exactPrior || exactPrior.val!==prior.val) continue;
    if (total.accn!==exactPrior.accn && (exactPrior.filed>total.filed ||
      byIdentity.get(id(total)).some(f=>f.val!==total.val) ||
      byIdentity.get(id(prior)).some(f=>f.val!==prior.val))) continue;
    const value=total.val-exactPrior.val;
    if (Number.isFinite(value)) derived.push({value,start:nextDay(prior.end),end:total.end,method:'cumulative_difference',sources:[total,exactPrior]});
  }
  return onePerEnd([...exactQuarter,...derived]);
}
function resolveRow(def, tagRows, mode, annualEnds, quarterEnds) {
  const candidates=tagRows.map(t=>fromTag(t.rows,mode,def,annualEnds,quarterEnds));
  const dates=new Set(candidates.flatMap(m=>[...m.keys()]));
  const result=new Map();
  // Do not splice numerically conflicting fallbacks. Identical semantic tag alternatives can
  // extend history only in periods with consistent exact values, never by adding them together.
  for (const end of dates) {
    const xs=candidates.map(m=>m.get(end)).filter(Boolean);
    if (xs.every(x=>x.value===xs[0].value && x.start===xs[0].start)) result.set(end,xs[0]);
  }
  return {...def,cells:result};
}
function derivedRow(key,label,rows,aKey,bKey,method,formula,percent=false) {
  const a=rows.find(r=>r.key===aKey)?.cells,b=rows.find(r=>r.key===bKey)?.cells,cells=new Map();
  for (const [end,x] of a||[]) {
    const y=b?.get(end);
    if (!y || !x.start || x.start!==y.start || x.sources[0].unit!==y.sources[0].unit) continue;
    const value=formula(x.value,y.value);
    if (Number.isFinite(value)) cells.set(end,{value,start:x.start,end,method,sources:[...x.sources,...y.sources]});
  }
  return {key,label,cells,percent};
}
function buildSection(rows,defs,limit,ends,extra=[]) {
  const wanted=defs.map(d=>rows.find(r=>r.key===d.key)).filter(Boolean).concat(extra);
  if (!wanted.length) return null;
  const columns=[...ends].sort((a,b)=>b.localeCompare(a)).slice(0,limit);
  const packed=wanted.map(r=>({key:r.key,label:r.label,perShare:!!r.perShare,percent:!!r.percent,
    values:columns.map(end=>r.cells.get(end)?.value??null),
    evidence:columns.map(end=>r.cells.get(end)??null)})).filter(r=>r.values.some(v=>v!==null));
  return packed.length?{columns,rows:packed}:null;
}
const emptyPeriods=()=>({income:null,balance:null,cashflow:null,ratios:null});
export function buildStatementHistory(companyfacts) {
  const result={available:false,currency:null,taxonomy:null,annual:emptyPeriods(),quarterly:emptyPeriods()};
  // Choose ONE accounting taxonomy and ONE reporting currency; never fall back from USD to
  // an arbitrary unit (shares, EUR, CAD etc.) on an individual row.
  const selected=['us-gaap','ifrs-full'].map(taxonomy=>({taxonomy,facts:companyfacts?.facts?.[taxonomy]}))
    .filter(x=>x.facts).map(x=>({...x,unit:selectCurrency(x.facts,x.taxonomy)})).find(x=>x.unit);
  if (!selected) return result;
  const {taxonomy,facts,unit}=selected;
  result.currency=unit; result.taxonomy=taxonomy;
  const sourceRows=definitions.map(def=>({def,tags:exactRows(facts,def[taxonomy==='us-gaap'?'gaap':'ifrs'],def.perShare?unit+'/shares':unit,def.instant,taxonomy)}));
  const annualEnds=new Set(),quarterEnds=new Set();
  // Anchor periods on actual consolidated core disclosures, never the filing-relative fy/fp
  // label of a comparative fact. Annual balance snapshots only at proven annual duration ends.
  for (const {def,tags} of sourceRows) if (['revenue','contractRevenue','net','cfo','operating'].includes(def.key)) {
    for (const {rows} of tags) for (const f of rows) {
      const days=spanDays(f.start,f.end);
      if (annualForm(f.form)&&isAnnualSpan(days)) annualEnds.add(f.end);
      if (isQuarterSpan(days) || (interimForm(f.form)&&((days>=160&&days<=200)||(days>=245&&days<=295)))) quarterEnds.add(f.end);
    }
  }
  for (const end of annualEnds) quarterEnds.add(end);
  for (const mode of ['annual','quarterly']) {
    const ends=mode==='annual'?annualEnds:quarterEnds;
    const limit=mode==='annual'?10:12;
    const rows=sourceRows.map(({def,tags})=>resolveRow(def,tags,mode,annualEnds,quarterEnds));
    const fcf=derivedRow('fcf','Free cash flow (CFO − PP&E purchases)',rows,'cfo','capex','subtract_ppe',(a,b)=>b>=0?a-b:null);
    const margin=(key,label,a)=>derivedRow(key,label,rows,a,'revenue','margin_percent',(n,r)=>r>0?n/r*100:null,true);
    // A contract-revenue tag is not automatically total company revenue (notably banks).
    // Conventional margin rows only use the broad reported-revenue tag. Where the filer
    // instead reports customer-contract revenue, show the literal ratio with its scope named.
    const contractRatio=(key,label,a)=>derivedRow(key,label,rows,a,'contractRevenue','contract_revenue_ratio_percent',(n,r)=>r>0?n/r*100:null,true);
    const ratios=[margin('grossMargin','Gross margin','gross'),margin('operatingMargin','Operating margin','operating'),margin('netMargin','Net margin (parent)','net'),
      contractRatio('grossContractRatio','Gross profit / contract revenue','gross'),
      contractRatio('operatingContractRatio','Operating income / contract revenue','operating'),
      contractRatio('netContractRatio','Parent net income / contract revenue','net')];
    result[mode]={
      income:buildSection(rows,INCOME,limit,ends),
      balance:buildSection(rows,BALANCE,limit,ends),
      cashflow:buildSection(rows,CASHFLOW,limit,ends,[fcf]),
      ratios:buildSection([],[],limit,ends,ratios),
    };
  }
  result.available=['annual','quarterly'].some(mode=>Object.values(result[mode]).some(Boolean));
  return result;
}

