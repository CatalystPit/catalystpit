// Reconciled face/footnote evidence is a separate authority from CompanyFacts
// tag selection. These records are exact accessions and reviewed disclosure
// scopes, not ticker overrides. A review packet cannot be extrapolated to a
// different year, company, or debt structure.
import {DISJOINT_REVIEWED_PACKETS} from './fiscal-disjoint-packets.mjs';
const P='fiscal:quality:';
const nn=n=>Number.isSafeInteger(n)&&n>=0;
const check=v=>{if(!v)throw Error('disjoint filing evidence mismatch')};
const local=s=>s.slice(s.lastIndexOf('}')+1);
const gaap=s=>/^\{https?:\/\/fasb\.org\/us-gaap\/\d{4}(?:-\d{2}-\d{2})?\}/.test(s);
const CT=['LongTermDebtCurrent','DebtCurrent','LongTermDebtAndCapitalLeaseObligationsCurrent','LongTermDebtAndFinanceLeaseObligationsCurrent'];
const LT=['LongTermDebtNoncurrent','LongTermDebtAndCapitalLeaseObligations','LongTermDebtAndFinanceLeaseObligationsNoncurrent'];
const LEASE_C=['FinanceLeaseLiabilityCurrent','CapitalLeaseObligationsCurrent'];
const LEASE_L=['FinanceLeaseLiabilityNoncurrent','CapitalLeaseObligationsNoncurrent'];
const SHORT=['ShortTermBorrowings','ShortTermDebt','CommercialPaper','NotesPayableCurrent','LinesOfCreditCurrent','LoansPayableCurrent'];
function source(p,period,tag,optional=false){
 const hits=p.facts.filter(f=>f.period===period&&f.tag===tag);
 if(optional&&!hits.length)return null;
 check(hits.length===1&&Number.isSafeInteger(hits[0].value)&&gaap(hits[0].concept)&&local(hits[0].concept)===tag&&hits[0].contexts.length);
 return hits[0].value;
}
function exactReconciliation(rec){
 check(rec.status==='exact'&&rec.missing.length===0&&Number(rec.difference)===0&&rec.components.length&&new Set(rec.components.map(x=>x.concept)).size===rec.components.length);
 let n=0;
 for(const c of rec.components){
  check(['1','1.0','-1','-1.0'].includes(c.weight)&&Number.isSafeInteger(Number(c.value))&&c.contexts.length);
  n+=Number(c.weight)*Number(c.value);
 }
 check(Number.isSafeInteger(n)&&n===Number(rec.parent));
 return n;
}
export function disjointRecovery(rows,anchor,specs,packets=DISJOINT_REVIEWED_PACKETS){
 const hit=packets.filter(p=>p.cik===Number(anchor?.cik)&&p.accn===anchor.accn&&p.start===anchor.start&&p.end===anchor.end);
 if(hit.length!==1)return null;
 const p=hit[0];
 try{
  const base='https://www.sec.gov/Archives/edgar/data/'+p.cik+'/'+p.accn.replaceAll('-','')+'/';
  check(p.opening===new Date(Date.parse(p.start)-86400000).toISOString().slice(0,10)&&p.scope.filing.startsWith(base)&&p.scope.debt.length>60&&p.sources.length>=3&&p.sources.every(s=>s.url.startsWith(base)&&/^[a-f0-9]{64}$/.test(s.sha256)));
  const seen=new Map();
  for(const f of rows){
   if(!f.concept.startsWith(P))continue;
   const k=f.concept.slice(P.length),s=specs[k],period=f.end===p.opening?'opening':f.end===p.end?(s?.kind==='duration'?'annual':'closing'):null;
   if(!period)continue;
   check(s&&Number(f.cik)===p.cik&&f.accn===p.accn&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&s.tags.includes(f.tag)&&f.unit===s.unit&&f.kind===s.kind&&Number.isSafeInteger(f.val)&&(period==='annual'?f.start===p.start:f.start==null));
   const key=period+'.'+k;check(!seen.has(key));seen.set(key,f.val);
   if(k.startsWith('preferred')){check(f.val===0);if(k==='preferredShares')continue;}
   check(source(p,period,f.tag)===f.val);
  }
  const oi=source(p,'annual','OperatingIncomeLoss');
  check(oi===anchor.val&&seen.get('annual.operatingIncome')===oi);
  function balance(period){
   const proof=p.balance[period],liabilityCurrent=source(p,period,'LiabilitiesCurrent'),liabilityTotal=source(p,period,'Liabilities',true),liabilityLong=source(p,period,'LiabilitiesNoncurrent',true),liabilities=liabilityTotal??(liabilityCurrent+liabilityLong);
   check(nn(liabilityCurrent)&&(liabilityTotal!==null||nn(liabilityLong))&&nn(liabilities));
   const [curRec,longRec]=proof.recs;
   check(proof.recs.length===2&&exactReconciliation(curRec)===liabilityCurrent);
   const second=exactReconciliation(longRec);
   // Some filers reconcile directly to total liabilities, others to LT liability subtotal.
   const nesting=longRec.components.filter(c=>gaap(c.concept)&&local(c.concept)==='LiabilitiesCurrent');
   if(nesting.length){check(nesting.length===1&&Number(nesting[0].value)===liabilityCurrent&&Number(nesting[0].weight)===1&&second===liabilities);}
   else check(nn(liabilityLong)&&second===liabilityLong&&liabilityCurrent+liabilityLong===liabilities);
   const tags=new Set(),values={};
   for(const part of proof.components){
    check((part.side==='current'||part.side==='noncurrent')&&!tags.has(part.tag)&&nn(part.value)&&source(p,period,part.tag)===part.value);
    tags.add(part.tag);values[part.tag]=part.value;
    const rec=part.side==='current'?curRec:longRec;
    check(rec.components.filter(c=>gaap(c.concept)&&local(c.concept)===part.tag&&Number(c.weight)===1&&Number(c.value)===part.value).length===1);
   }
   const current=proof.components.filter(x=>x.side==='current').reduce((n,x)=>n+x.value,0),long=proof.components.filter(x=>x.side==='noncurrent').reduce((n,x)=>n+x.value,0),debt=current+long;
   check(nn(debt)&&debt===proof.total&&debt<=liabilities);
   if(proof.method==='inclusive_note_total'){
    check(proof.components.length===2&&proof.components.some(x=>CT.includes(x.tag)&&x.side==='current')&&proof.components.some(x=>LT.includes(x.tag)&&x.side==='noncurrent')&&source(p,period,'DebtAndCapitalLeaseObligations')===debt);
    // A reviewed inclusive total can include positive short borrowings and finance
    // leases. They must fit the disclosed buckets, not be added a second time.
    for(const [k,lim] of [['shortBorrowing',current],['financeLeaseCurrent',current],['financeLeaseNoncurrent',long],['debtCurrent',current],['debtNoncurrent',long]])if(seen.has(period+'.'+k))check(nn(seen.get(period+'.'+k))&&seen.get(period+'.'+k)<=lim);
    const sub=seen.get(period+'.shortBorrowing')??0,lease=seen.get(period+'.financeLeaseCurrent')??0;
    check(sub+lease<=current);
   }else{
    check(proof.method==='separate_term_and_lease');
    check(tags.has('LongTermDebtCurrent')&&tags.has('LongTermDebtNoncurrent')&&LEASE_C.filter(t=>tags.has(t)).length===1&&LEASE_L.filter(t=>tags.has(t)).length===1&&[...tags].every(t=>t==='LongTermDebtCurrent'||t==='LongTermDebtNoncurrent'||LEASE_C.includes(t)||LEASE_L.includes(t)||SHORT.includes(t)));
    const term=source(p,period,'LongTermDebt');
    check(term===values.LongTermDebtCurrent+values.LongTermDebtNoncurrent&&term===proof.noteTermTotal);
    check(!seen.has(period+'.debtCurrent'));
    if(seen.has(period+'.shortBorrowing'))check(SHORT.some(t=>tags.has(t)&&values[t]===seen.get(period+'.shortBorrowing')));
   }
   const assets=source(p,period,'Assets'),parent=source(p,period,'StockholdersEquity'),equity=source(p,period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',true)??parent,cash=source(p,period,'CashAndCashEquivalentsAtCarryingValue');
   check(assets>0&&assets===liabilities+equity&&equity>=parent&&nn(cash)&&cash<=assets);
   return {capital:debt+equity-cash,adjustment:debt+equity-parent-cash};
  }
  const c=balance('closing'),o=balance('opening');
  const tax=source(p,'annual','IncomeTaxExpenseBenefit'),pretax=source(p,'annual','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest');
  check(pretax>0&&nn(tax)&&tax<=pretax&&c.capital>0&&o.capital>0);
  const roic=100*oi*(1-tax/pretax)/((c.capital+o.capital)/2);
  check(Number.isFinite(roic));
  if(p.kind==='disjoint-roic')return {roic,ebitda:null,adjustment:null};
  check(p.kind==='disjoint-both'&&p.scope.da.length>60&&p.scope.preferred.length>20&&source(p,'closing','PreferredStockValue')===0&&source(p,'opening','PreferredStockValue')===0);
  const da=source(p,'annual','DepreciationDepletionAndAmortization');
  check(nn(da)&&oi+da>0&&da===p.da.value&&p.da.parts.length===1&&p.da.parts[0].tag==='DepreciationDepletionAndAmortization'&&p.da.parts[0].value===da);
  exactReconciliation(p.da.reconciliation);
  check(p.da.reconciliation.components.some(c=>gaap(c.concept)&&local(c.concept)==='DepreciationDepletionAndAmortization'&&Number(c.value)===da&&Number(c.weight)===1));
  check(source(p,'annual','Depreciation')+source(p,'annual','AmortizationOfIntangibleAssets')===da);
  return {roic,ebitda:oi+da,adjustment:c.adjustment};
 }catch{return null;}
}
