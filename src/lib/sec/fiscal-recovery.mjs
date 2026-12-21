// Accession-bound direct-filing recoveries. These are separate source evidence,
// not replacement CompanyFacts rows. Future filing changes fail closed.
// All existing source rows in the affected contexts must agree with the source
// document, including debt, equity, lease and preferred-claim facts.
import {disjointRecovery} from './fiscal-disjoint-recovery.mjs';
import {FISCAL_RECOVERY_PACKETS} from './fiscal-recovery-packets.mjs';
import {NEXT_REVIEWED_PACKETS,STATEMENT_REVIEWED_PACKETS} from './fiscal-recovery-next-packets.mjs';
const ALL_PACKETS=[...FISCAL_RECOVERY_PACKETS,...NEXT_REVIEWED_PACKETS,...STATEMENT_REVIEWED_PACKETS];
const P='fiscal:quality:',nn=v=>Number.isSafeInteger(v)&&v>=0;
const sum=a=>a.reduce((x,y)=>x+y,0);
const valid=(x)=>Number.isSafeInteger(x);
const ensure=(v)=>{if(!v)throw Error('reviewed recovery evidence mismatch')};
function source(p,period,tag,required=true){
  const hits=p.facts.filter(f=>f.period===period&&f.tag===tag);
  if(!hits.length&&!required)return null;
  ensure(hits.length===1&&valid(hits[0].value)&&hits[0].contexts.length>0);
  return hits[0].value;
}
export function reviewedRecovery(rows,anchor,specs,originalEnding,originalOpening,packets=ALL_PACKETS){
  const hits=packets.filter(x=>x.cik===Number(anchor?.cik)&&x.accn===anchor?.accn&&x.start===anchor?.start&&x.end===anchor?.end);
  if(hits.length===0)return disjointRecovery(rows,anchor,specs);
  if(hits.length!==1)return null;
  const p=hits[0];
  try{
    if(p.kind==='statement-both'||p.kind==='statement-roic'||p.kind==='statement-split-roic')return statementRecovery(p,rows,anchor,specs);
    ensure(p.opening===new Date(Date.parse(p.start)-86400000).toISOString().slice(0,10)&&p.preferredClaim===false&&p.preferredEvidence.length>20&&p.sources.length===3&&p.sources.every(s=>s.url.startsWith('https://www.sec.gov/Archives/edgar/data/'+p.cik+'/'+p.accn.replaceAll('-','')+'/')&&/^[0-9a-f]{64}$/.test(s.sha256)));
    const by=new Map();
    for(const f of rows){
      if(!f.concept.startsWith(P))continue;
      const key=f.concept.slice(P.length),spec=specs[key];
      const period=f.end===p.end?(spec?.kind==='duration'?'annual':'closing'):f.end===p.opening?'opening':null;
      if(!period||p.kind==='da'&&period==='opening')continue;
      // Reject wrong-entity or mixed filing data, invalid unit, altered standard
      // fact, duplicates and extra preferred/temporary equity claims.
      ensure(spec&&Number(f.cik)===p.cik&&f.accn===p.accn&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&f.unit===spec.unit&&f.kind===spec.kind&&spec.tags.includes(f.tag)&&valid(f.val)&&
        (period==='annual'?f.start===p.start:f.start==null));
      const id=period+'.'+key;ensure(!by.has(id));by.set(id,f.val);
      if(key.startsWith('preferred')){ensure(f.val===0);if(key==='preferredShares')continue;}
      ensure(source(p,period,f.tag)===f.val);
    }
    const get=(period,key,required=true)=>{
      const v=by.get(period+'.'+key);
      if(v===undefined&&required)throw Error('missing stored corroboration');
      return v??null;
    };
    const oi=get('annual','operatingIncome');
    ensure(oi===anchor.val);
    if(p.kind==='da'){
      // Supplement the denominator only. Never replace a working ROIC or
      // rewrite debt using the old overlap-prone selection logic.
      const r=p.review,proof=p.proofs['annual.da'];
      ensure(get('annual','da',false)===null&&originalEnding&&!originalEnding.preferred&&originalEnding.debt===p.closingDebt&&
        nn(r.total)&&r.components.every(nn)&&sum(r.components)===r.total&&proof.value===r.total&&
        proof.contexts.length&&['exact','within_reported_rounding'].includes(proof.check.status)&&source(p,'annual',r.tag)===r.total&&
        (r.operatingIncome==null||r.operatingIncome===oi)&&oi+r.total>0);
      return {ebitda:oi+r.total,adjustment:originalEnding.evAdjustment,roic:null};
    }
    function balance(period){
      let assets,liabilities,equity,parent,cash,debt;
      if(p.kind==='full'){
        assets=source(p,period,'Assets');liabilities=source(p,period,'LiabilitiesCurrent')+source(p,period,'LiabilitiesNoncurrent');
        equity=source(p,period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest');parent=source(p,period,'StockholdersEquity');cash=source(p,period,'CashAndCashEquivalentsAtCarryingValue');
        const current=source(p,period,'DebtCurrent'),long=source(p,period,'DebtAndCapitalLeaseObligations'),r=p.review[period];
        debt=current+long;ensure(nn(current)&&nn(long)&&debt===r.grossDebt-r.debtIssueCosts&&nn(r.financeLeaseCurrentIncluded)&&nn(r.financeLeaseNoncurrentIncluded)&&r.financeLeaseCurrentIncluded<=current&&r.financeLeaseNoncurrentIncluded<=long);
        for(const [k,v] of Object.entries({assets,liabilities,totalEquity:equity,parentEquity:parent,cash,debtCurrent:current,debtNoncurrent:long})){const f=get(period,k,false);ensure(f===null||f===v);}
      }else{
        ensure(p.kind==='debt');
        const r=p.review[period],current=get(period,'debtCurrent',false),mat=get(period,'debtMaturing'),long=get(period,'debtNoncurrent',false),incl=get(period,'debtInclusive',false),short=get(period,'shortBorrowing',false);
        ensure(r.parts.length&&r.parts.every(nn)&&r.adjustments.every(v=>valid(v)&&v<=0)&&sum(r.parts)+sum(r.adjustments)===r.total&&r.total===r.current+r.noncurrent&&nn(r.leases)&&r.leases<=r.total);
        for(const key of ['current','noncurrent']){const proof=p.proofs[period+'.'+key];ensure(proof.value===r[key]&&proof.contexts.length&&['exact','within_reported_rounding'].includes(proof.check.status));}
        ensure((current===null||current===r.current)&&mat===r.current&&(long===null||long===r.noncurrent)&&(incl===null||incl===r.total||(long!==null&&incl===r.grossReference&&p.review.grossReferenceScope.length>20))&&(short===null||short===0)&&(long!==null||incl!==null));
        const lc=get(period,'financeLeaseCurrent',false),ll=get(period,'financeLeaseNoncurrent',false);ensure((lc===null||nn(lc)&&lc<=r.leases)&&(ll===null||nn(ll)&&ll<=r.leases)&&(lc===null||ll===null||lc+ll===r.leases));
        assets=get(period,'assets');liabilities=get(period,'liabilities');parent=get(period,'parentEquity');equity=get(period,'totalEquity',false)??parent;cash=get(period,'cash');debt=r.total;
      }
      ensure(assets>0&&nn(liabilities)&&assets===liabilities+equity&&equity>=parent&&nn(cash)&&cash<=assets&&nn(debt)&&debt<=liabilities);
      return {capital:debt+equity-cash,adjustment:debt+equity-parent-cash};
    }
    // Reviewed full/debt packets may only fill previously unavailable values.
    const closing=balance('closing'),opening=balance('opening');
    const da=p.kind==='full'?source(p,'annual','DepreciationDepletionAndAmortization'):get('annual','da');
    const pretax=p.kind==='full'?p.review.annual.pretax:get('annual','pretax'),tax=p.kind==='full'?p.review.annual.tax:get('annual','tax');
    if(p.kind==='full'){
      const a=p.review.annual;
      ensure(da===a.depreciation+a.intangibleAmortization&&oi===a.operatingIncome&&a.preferredSharesIssuedAndOutstanding===0);
      for(const [k,v] of Object.entries({da,pretax,tax})){const f=get('annual',k,false);ensure(f===null||f===v)}
    }
    ensure(nn(da)&&oi+da>0&&pretax>0&&nn(tax)&&tax<=pretax&&closing.capital>0&&opening.capital>0);
    const roic=100*oi*(1-tax/pretax)/((closing.capital+opening.capital)/2);
    ensure(Number.isFinite(roic));
    return {ebitda:oi+da,adjustment:closing.adjustment,roic};
  }catch{return null}
}

// Independently reviewed exact primary-statement + note totals, separate from
// the old Company's CompanyFacts debt selection. ROIC never depends on D&A.
// EV is available only for explicitly reviewed operating D&A and preferred scope.
function statementRecovery(p,rows,anchor,specs){
  const base='https://www.sec.gov/Archives/edgar/data/'+p.cik+'/'+p.accn.replaceAll('-','')+'/';
  ensure(p.opening===new Date(Date.parse(p.start)-86400000).toISOString().slice(0,10)&&p.scope.filing.startsWith(base)&&p.scope.debt.length>50&&p.sources.length>=3&&p.sources.length<=4&&p.sources.every(s=>s.url.startsWith(base)&&/^[0-9a-f]{64}$/.test(s.sha256)));
  const by=new Map();
  for(const f of rows){
    if(!f.concept.startsWith(P))continue;
    const key=f.concept.slice(P.length),spec=specs[key];
    const period=f.end===p.end?(spec?.kind==='duration'?'annual':'closing'):f.end===p.opening?'opening':null;
    if(!period)continue;
    ensure(spec&&Number(f.cik)===p.cik&&f.accn===p.accn&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&f.unit===spec.unit&&f.kind===spec.kind&&spec.tags.includes(f.tag)&&valid(f.val)&&(period==='annual'?f.start===p.start:f.start==null));
    const id=period+'.'+key;ensure(!by.has(id));by.set(id,f.val);
    if(key.startsWith('preferred')){ensure(f.val===0);if(key==='preferredShares')continue;}
    ensure(source(p,period,f.tag)===f.val);
  }
  const oi=source(p,'annual','OperatingIncomeLoss');
  ensure(oi===anchor.val&&by.get('annual.operatingIncome')===oi);
  function b(period){
    if(p.kind==='statement-split-roic'){
      const short=source(p,period,'CommercialPaper'),current=source(p,period,'LongTermDebtCurrent'),long=source(p,period,'LongTermDebtNoncurrent'),term=source(p,period,'LongTermDebt'),leaseC=source(p,period,'FinanceLeaseLiabilityCurrent'),leaseL=source(p,period,'FinanceLeaseLiabilityNoncurrent');
      const r=p.scope[period];ensure([short,current,long,term,leaseC,leaseL].every(nn)&&term===current+long&&short===r.short&&term===r.term&&leaseC===r.leaseC&&leaseL===r.leaseL);
      // Notes identify both finance leases as other liabilities, separate
      // from reported term debt and commercial paper: never infer from tags.
      for(const [key,v] of Object.entries({debtMaturing:current,debtNoncurrent:long,debtInclusive:term,shortBorrowing:short,financeLeaseCurrent:leaseC,financeLeaseNoncurrent:leaseL})){
        ensure(!by.has(period+'.'+key)||by.get(period+'.'+key)===v);
      }
      ensure(!by.has(period+'.debtCurrent')); // overlapping broad debt tag needs review
      const debt=term+short+leaseC+leaseL,assets=source(p,period,'Assets'),liabilities=source(p,period,'Liabilities'),parent=source(p,period,'StockholdersEquity'),equity=source(p,period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',false)??parent,cash=source(p,period,'CashAndCashEquivalentsAtCarryingValue');
      ensure(assets>0&&nn(liabilities)&&assets===liabilities+equity&&equity>=parent&&nn(cash)&&cash<=assets&&debt<=liabilities&&source(p,period,'LiabilitiesCurrent')+source(p,period,'LiabilitiesNoncurrent')===liabilities);
      return {capital:debt+equity-cash,adjustment:debt+equity-parent-cash};
    }
    const proof=p.packets[period];
    ensure(proof.period===period&&proof.total.tag==='DebtAndCapitalLeaseObligations'&&proof.parts.length===2&&proof.debtNoteRoles.length&&proof.balanceRole.length>20&&proof.liabilityReconciliation.length===2&&proof.liabilityReconciliation.every(r=>r.status==='exact'));
    const debt=source(p,period,proof.total.tag),current=source(p,period,'LongTermDebtAndCapitalLeaseObligationsCurrent'),long=source(p,period,'LongTermDebtAndCapitalLeaseObligations');
    ensure(nn(debt)&&nn(current)&&nn(long)&&debt===proof.total.value&&current+long===debt&&proof.parts.some(x=>x.classification==='current'&&x.tag==='LongTermDebtAndCapitalLeaseObligationsCurrent'&&x.value===current)&&proof.parts.some(x=>x.classification==='noncurrent'&&x.tag==='LongTermDebtAndCapitalLeaseObligations'&&x.value===long));
    for(const rec of proof.liabilityReconciliation){
      ensure(rec.missing.length===0&&Number(rec.difference)===0&&rec.components.every(x=>['1','1.0','-1','-1.0'].includes(x.weight)&&Number.isSafeInteger(Number(x.value)))&&rec.components.reduce((v,x)=>v+Number(x.weight)*Number(x.value),0)===Number(rec.parent));
    }
    const assets=source(p,period,'Assets'),liabilities=source(p,period,'Liabilities'),parent=source(p,period,'StockholdersEquity'),equity=source(p,period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',false)??parent,cash=source(p,period,'CashAndCashEquivalentsAtCarryingValue');
    ensure(assets>0&&nn(liabilities)&&assets===liabilities+equity&&equity>=parent&&nn(cash)&&cash<=assets&&debt<=liabilities);
    for(const [key,v] of Object.entries({debtCurrent:current,debtMaturing:current,debtNoncurrent:long})){const stored=by.get(period+'.'+key);ensure(stored===undefined||stored===v);}
    // If selected short borrowing exists, it must be explicitly zero; other
    // positive borrowing outside the reviewed current/long components is not authorized.
    ensure(!by.has(period+'.shortBorrowing')||by.get(period+'.shortBorrowing')===0);
    return {capital:debt+equity-cash,adjustment:debt+equity-parent-cash};
  }
  const c=b('closing'),o=b('opening'),pretax=source(p,'annual','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'),tax=source(p,'annual','IncomeTaxExpenseBenefit');
  ensure(pretax>0&&nn(tax)&&tax<=pretax&&c.capital>0&&o.capital>0);
  const roic=100*oi*(1-tax/pretax)/((c.capital+o.capital)/2);
  ensure(Number.isFinite(roic));
  if(p.kind==='statement-roic'||p.kind==='statement-split-roic'){ensure(p.scope.roicOnly.length>50);return {ebitda:null,adjustment:null,roic};}
  ensure(p.scope.da.length>50&&p.scope.preferred.length>20&&source(p,'closing','PreferredStockValue')===0&&source(p,'opening','PreferredStockValue')===0);
  const da=source(p,'annual','DepreciationAndAmortization');
  ensure(nn(da)&&da===p.scope.daValue&&oi+da>0&&(!by.has('annual.da')||by.get('annual.da')===da));
  return {ebitda:oi+da,adjustment:c.adjustment,roic};
}

