// Research only. No synthetic facts or production writes. Mirrors only the
// eligibility gates of fiscal-quality.mjs; the production derivation is the
// independent boolean parity oracle in the separate read-only reporter.
import { QUALITY_INPUTS } from '../src/lib/sec/fiscal-quality.mjs';
import { currentFiscalYearEnd } from '../src/lib/sec/screener-annual-valuation.mjs';

const P='fiscal:quality:', DAY=86400000;
const num=v=>typeof v==='number'&&Number.isFinite(v);
const nn=v=>num(v)&&v>=0;
const pos=v=>num(v)&&v>0;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/DAY;
const near=(a,b)=>num(a)&&num(b)&&Math.abs(a-b)<=Math.max(1,Math.max(Math.abs(a),Math.abs(b))*0.0001);
const accession=/^[0-9]{10}-[0-9]{2}-[0-9]{6}$/;
const usable=(f,s)=>f?.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&s.tags.includes(f.tag)&&f.unit===s.unit&&f.kind===s.kind&&accession.test(f.accn||'')&&num(f.val)&&validDate(f.end)&&(s.kind==='duration'?validDate(f.start)&&days(f.start,f.end)>=363&&days(f.start,f.end)<=370:f.start==null);

export function explainQuality(input,asOf) {
  const rows=input.map(f=>({...f,start:f.period_start??f.periodStart,end:f.period_end??f.periodEnd}));
  const ev=[],roic=[];
  const anchor=rows.filter(r=>r.concept===P+'operatingIncome').sort((a,b)=>b.end.localeCompare(a.end))[0];
  const latest=rows.filter(r=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(r.concept)&&validDate(r.end)).reduce((a,r)=>r.end>a?r.end:a,'');
  const abort=reason=>({ev:[reason],roic:[reason],anchor:null});
  if(!anchor)return abort('no_operating_income_anchor');
  if(!usable(anchor,QUALITY_INPUTS.operatingIncome))return abort('invalid_operating_income_anchor');
  if(anchor.end<latest||!currentFiscalYearEnd(anchor.end,asOf))return abort('stale_operating_income_anchor');
  function exactly(k,end,start) {
    const hits=rows.filter(f=>f.concept===P+k&&f.end===end&&f.accn===anchor.accn&&(start==null||f.start===start));
    return hits.length===1&&usable(hits[0],QUALITY_INPUTS[k])?hits[0]:null;
  }
  function balance(end,label) {
    const issues=[];
    const add=v=>issues.push(label+'.'+v);
    const get=k=>exactly(k,end,null);
    const assets=get('assets')?.val, liabilities=get('liabilities')?.val, parent=get('parentEquity')?.val,
      total=get('totalEquity')?.val??parent,cash=get('cash')?.val;
    if(!pos(assets))add('assets_missing_or_invalid');
    if(!nn(liabilities))add('liabilities_missing_or_invalid');
    if(!num(parent))add('parent_equity_missing_or_invalid');
    if(!num(total))add('total_equity_missing_or_invalid');
    if(!nn(cash))add('cash_missing_or_invalid');
    if(pos(assets)&&nn(liabilities)&&num(total)&&!near(assets,liabilities+total))add('assets_liabilities_equity_not_reconciled');
    if(num(total)&&num(parent)&&total<parent-1)add('negative_nci_excluded_by_current_policy');
    if(nn(cash)&&pos(assets)&&cash>assets)add('cash_exceeds_assets');
    const cur=get('debtCurrent'),mat=get('debtMaturing'),long=get('debtNoncurrent'),incl=get('debtInclusive'),short=get('shortBorrowing'),leaseC=get('financeLeaseCurrent'),leaseL=get('financeLeaseNoncurrent');
    let c=cur?.val,l=long?.val;
    if(!nn(c)) {
      if(!nn(mat?.val))add('current_debt_and_maturities_missing_or_invalid');
      if(!nn(short?.val))add('current_debt_and_short_borrowing_missing_or_invalid');
      if(nn(mat?.val)&&nn(short?.val)) {
        c=mat.val+short.val;
        if(leaseC?.val>0&&!/LeaseObligations/.test(mat.tag))add('current_finance_lease_scope_unresolved');
      }
    }
    if(nn(c)&&((nn(mat?.val)&&c<mat.val)||(nn(short?.val)&&c<short.val)||(nn(mat?.val)&&nn(short?.val)&&c+1<mat.val+short.val)))add('current_debt_component_conflict');
    if(!nn(l)) {
      if(!nn(incl?.val))add('noncurrent_debt_and_inclusive_missing_or_invalid');
      if(!nn(mat?.val))add('noncurrent_debt_and_maturities_missing_or_invalid');
      if(nn(incl?.val)&&nn(mat?.val)) {
        if(incl.val<mat.val)add('inclusive_debt_less_than_maturities');
        else l=incl.val-mat.val;
      }
    }
    if(leaseL?.val>0&&(!long||!/LeaseObligations/.test(long.tag)))add('noncurrent_finance_lease_scope_unresolved');
    if(nn(c)&&nn(l)&&nn(liabilities)&&c+l>liabilities+Math.max(1,liabilities*0.0001))add('debt_exceeds_liabilities');
    return {issues,capital:issues.length?null:c+l+total-cash,preferred:[get('preferredValue'),get('preferredShares')].some(x=>x&&x.val!==0)};
  }
  const close=balance(anchor.end,'closing'),openDay=new Date(Date.parse(anchor.start)-DAY).toISOString().slice(0,10),open=balance(openDay,'opening');
  ev.push(...close.issues);roic.push(...close.issues,...open.issues);
  const da=exactly('da',anchor.end,anchor.start)?.val, pretax=exactly('pretax',anchor.end,anchor.start)?.val,tax=exactly('tax',anchor.end,anchor.start)?.val;
  if(close.preferred)ev.push('preferred_claim_present');
  if(!nn(da))ev.push('full_da_missing_or_invalid');
  else if(!pos(anchor.val+da))ev.push('nonpositive_ebitda');
  if(close.capital!==null&&!pos(close.capital))roic.push('nonpositive_closing_capital');
  if(open.capital!==null&&!pos(open.capital))roic.push('nonpositive_opening_capital');
  if(!pos(pretax))roic.push('pretax_missing_or_nonpositive');
  if(!nn(tax))roic.push('tax_missing_or_negative');
  else if(pos(pretax)&&tax>pretax)roic.push('tax_exceeds_pretax');
  if(!roic.length&&!num(100*anchor.val*(1-tax/pretax)/((close.capital+open.capital)/2)))roic.push('nonfinite_roic');
  return {ev:[...new Set(ev)],roic:[...new Set(roic)],anchor:{accn:anchor.accn,cik:anchor.cik,start:anchor.start,end:anchor.end,opening:openDay}};
}
