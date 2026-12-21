import {NOTE_SCOPE_PACKETS} from './fiscal-note-scope-packets.mjs';
const P='fiscal:quality:', M=1000000;
const sum=a=>a.reduce((x,y)=>x+y,0);
const finiteNonnegative=v=>Number.isFinite(v)&&v>=0;
const keys={
  operatingIncome:['OperatingIncomeLoss'],pretax:['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'],tax:['IncomeTaxExpenseBenefit'],
  assets:['Assets'],liabilities:['Liabilities'],parentEquity:['StockholdersEquity'],totalEquity:['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
  cash:['CashAndCashEquivalentsAtCarryingValue'],shortBorrowing:['ShortTermBorrowings'],debtMaturing:['LongTermDebtCurrent','LongTermDebtAndCapitalLeaseObligationsCurrent','LongTermDebtAndFinanceLeaseObligationsCurrent'],
  debtNoncurrent:['LongTermDebtNoncurrent','LongTermDebtAndCapitalLeaseObligations','LongTermDebtAndFinanceLeaseObligationsNoncurrent'],
  debtInclusive:['LongTermDebt'],debtCurrent:['DebtCurrent'],financeLeaseCurrent:['FinanceLeaseLiabilityCurrent','CapitalLeaseObligationsCurrent'],
  financeLeaseNoncurrent:['FinanceLeaseLiabilityNoncurrent','CapitalLeaseObligationsNoncurrent']
};
// A reviewed packet may fill a missing aggregate only when every observed input
// agrees with the filing. No generic numerical inference; no absence-as-zero.
export function recoverNoteScopeRoic(rows,anchor,packets=NOTE_SCOPE_PACKETS){
  const p=packets.find(p=>p.ticker===anchor.ticker&&p.cik===Number(anchor.cik)&&p.accn===anchor.accn&&p.start===anchor.start&&p.end===anchor.end);
  if(!p||p.scope!=='term-inclusive-finance-leases-and-short-borrowings')return null;
  if(rows.filter(r=>r.concept===P+'operatingIncome'&&r.end===p.end).length!==1)return null;
  const fact=(period,tag)=>{
    const hits=p.facts.filter(f=>f.period===period&&f.tag===tag);
    return hits.length===1&&hits[0].contexts?.length&&Number.isFinite(hits[0].value)?hits[0].value:null;
  };
  const read=(period,key,expected,required=true)=>{
    const date=period==='opening'?p.opening:p.end,start=period==='annual'?p.start:null;
    const hits=rows.filter(r=>r.concept===P+key&&r.end===date&&r.accn===p.accn);
    if(!hits.length)return !required;
    if(hits.length!==1)return false;
    const r=hits[0];
    return r.ticker===p.ticker&&Number(r.cik)===p.cik&&r.source==='sec:xbrl-companyfacts'&&r.taxonomy==='us-gaap'&&r.unit==='USD'&&r.kind===(start?'duration':'instant')&&
      (r.start??null)===start&&keys[key]?.includes(r.tag)&&r.val===expected;
  };
  function balance(period){
    const b=p.balance[period];
    if(!b||b.current.length!==9||b.otherNoncurrent.length!==8||b.equityComponents.length!==5||
      ![...b.current,...b.otherNoncurrent,...b.equityComponents,b.termNoncurrent,b.currentTotal,b.otherTotal,b.noncontrolling,b.preferredCarrying].every(finiteNonnegative))return null;
    if(sum(b.current)!==b.currentTotal||sum(b.otherNoncurrent)!==b.otherTotal||b.equityComponents[0]!==b.preferredCarrying)return null;
    const short=fact(period,'ShortTermBorrowings'), maturity=fact(period,'LongTermDebtCurrent'),
      long=fact(period,'LongTermDebtNoncurrent'),term=fact(period,'LongTermDebt'),note=fact(period,'DebtAndCapitalLeaseObligations'),
      lc=fact(period,'FinanceLeaseLiabilityCurrent'),ll=fact(period,'FinanceLeaseLiabilityNoncurrent'),
      assets=fact(period,'Assets'),cash=fact(period,'CashAndCashEquivalentsAtCarryingValue'),
      parent=fact(period,'StockholdersEquity'),equity=fact(period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest');
    if(![short,maturity,long,term,note,lc,ll,assets,cash,parent,equity].every(finiteNonnegative)||
      short!==b.current[1]*M||maturity!==b.current[4]*M||long!==b.termNoncurrent*M||lc>maturity||ll>long||
      term!==maturity+long||note!==short+term||fact(period,'LiabilitiesCurrent')!==b.currentTotal*M||
      parent!==sum(b.equityComponents)*M||equity!==parent+b.noncontrolling*M)return null;
    const liabilities=(b.currentTotal+b.otherTotal+b.termNoncurrent)*M;
    if(assets!==liabilities+equity||cash>assets||note>liabilities)return null;
    for(const [key,expected,required] of [
      ['assets',assets,true],['liabilities',liabilities,false],['parentEquity',parent,true],['totalEquity',equity,true],['cash',cash,true],
      ['shortBorrowing',short,true],['debtMaturing',maturity,true],['debtNoncurrent',long,true],['debtInclusive',term,false],
      ['debtCurrent',short+maturity,false],['financeLeaseCurrent',lc,false],['financeLeaseNoncurrent',ll,false]
    ])if(!read(period,key,expected,required))return null;
    // Preferred equity is explicitly part of parent equity. Any separate
    // temporary-equity balance reported in stored rows contradicts this proof.
    const claimRows=rows.filter(r=>r.accn===p.accn&&r.end===(period==='opening'?p.opening:p.end)&&r.concept===P+'preferredValue');
    if(claimRows.length>1||claimRows.some(r=>r.tag==='TemporaryEquityCarryingAmount'&&r.val!==0))return null;
    return note+equity-cash;
  }
  const oi=fact('annual','OperatingIncomeLoss'),pretax=fact('annual',keys.pretax[0]),tax=fact('annual',keys.tax[0]);
  if(!Number.isFinite(oi)||!Number.isFinite(pretax)||pretax<=0||!finiteNonnegative(tax)||tax>pretax||
    !read('annual','operatingIncome',oi)||!read('annual','pretax',pretax)||!read('annual','tax',tax))return null;
  const c=balance('closing'),o=balance('opening');
  if(c===null||o===null||c<=0||o<=0)return null;
  const value=100*oi*(1-tax/pretax)/((c+o)/2);
  return Number.isFinite(value)?value:null;
}
