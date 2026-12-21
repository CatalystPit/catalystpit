import {COHORT_PACKETS} from './fiscal-cohort-packets.mjs';
import {OTHER_COHORT_PACKETS} from './fiscal-cohort-other-packets.mjs';
const ALL_COHORT_PACKETS=Object.freeze([...COHORT_PACKETS,...OTHER_COHORT_PACKETS]);
const P='fiscal:quality:', integer=Number.isSafeInteger, nn=v=>integer(v)&&v>=0;
const gaap=s=>/^\{https?:\/\/fasb\.org\/us-gaap\/\d{4}(?:-\d{2}-\d{2})?\}/.test(s);
const local=s=>s.slice(s.lastIndexOf('}')+1);
const check=(v,why)=>{if(!v)throw Error(why)};
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const debtLabel=/debt|borrow|loan|commercialpaper|notespayable|financelease|capitallease/i;
const currentTags=new Set(['DebtCurrent','LongTermDebtCurrent','LongTermDebtAndCapitalLeaseObligationsCurrent','LongTermDebtAndFinanceLeaseObligationsCurrent']);
const longTags=new Set(['LongTermDebtNoncurrent','LongTermDebtAndCapitalLeaseObligations','LongTermDebtAndFinanceLeaseObligationsNoncurrent']);
const leaseC=['FinanceLeaseLiabilityCurrent','CapitalLeaseObligationsCurrent'],leaseL=['FinanceLeaseLiabilityNoncurrent','CapitalLeaseObligationsNoncurrent'];
function recValue(rec){
  check(rec?.status==='exact'&&rec.missing.length===0&&Number(rec.difference)===0&&rec.components.length>0,'face reconciliation not exact');
  check(new Set(rec.components.map(x=>x.concept)).size===rec.components.length,'duplicate face line');
  const n=sum(rec.components.map(x=>{
    check(['1','1.0','-1','-1.0'].includes(x.weight)&&integer(Number(x.value))&&x.contexts?.length,'invalid face component');
    return Number(x.value)*Number(x.weight);
  }));
  check(integer(n)&&n===Number(rec.parent),'face arithmetic');
  return n;
}
// Runtime authority: only explicitly reviewed, current, exact filing identities.
// Missing CompanyFacts may be recovered from actual audited source disclosures.
// Reject any contradictory stored input; no implied zero or numerical scope guessing.
export function evaluateCohort(rows,anchor,specs,packets=ALL_COHORT_PACKETS){
  const hits=packets.filter(p=>p.ticker===anchor?.ticker&&p.cik===Number(anchor?.cik)&&p.accn===anchor?.accn&&p.start===anchor?.start&&p.end===anchor?.end);
  if(hits.length!==1)return {result:null,reason:'no unique reviewed identity'};
  const p=hits[0];
  try{
    const base='https://www.sec.gov/Archives/edgar/data/'+p.cik+'/'+p.accn.replaceAll('-','')+'/';
    check(p.opening===new Date(Date.parse(p.start)-86400000).toISOString().slice(0,10)&&p.filing.startsWith(base)&&p.review.length>70&&p.sources.length>=3&&p.sources.every(s=>s.url.startsWith(base)&&/^[a-f0-9]{64}$/.test(s.sha256)),'provenance');
    const raw=(period,tag,optional=false)=>{
      const found=p.facts.filter(f=>f.period===period&&f.tag===tag);
      if(optional&&!found.length)return null;
      check(found.length===1&&integer(found[0].value)&&gaap(found[0].concept)&&local(found[0].concept)===tag&&found[0].contexts?.length,'source '+period+'.'+tag);
      return found[0].value;
    };
    const oi=raw('annual','OperatingIncomeLoss'),tax=raw('annual','IncomeTaxExpenseBenefit');
    let pretax=raw('annual','IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',true);
    if(pretax===null&&p.pretaxBridge){
      const b=p.pretaxBridge;check(nn(b.US)&&nn(b.nonUS)&&b.US+b.nonUS===b.total,'pretax note reconciliation');
      pretax=b.total;
    }
    check(oi===anchor.val&&rows.filter(r=>r.concept===P+'operatingIncome'&&r.end===p.end).length===1,'anchor');
    const observed=new Set();
    for(const f of rows){
      if(!f.concept.startsWith(P)||!([p.end,p.opening].includes(f.end)))continue;
      const k=f.concept.slice(P.length),s=specs[k];
      check(s&&f.ticker===p.ticker&&Number(f.cik)===p.cik&&f.accn===p.accn&&f.source==='sec:xbrl-companyfacts'&&f.taxonomy==='us-gaap'&&s.tags.includes(f.tag)&&f.unit===s.unit&&f.kind===s.kind&&integer(f.val),'stored identity '+k);
      const period=f.end===p.opening?'opening':s.kind==='duration'?'annual':'closing';
      check(period==='annual'?f.start===p.start:f.start==null,'stored period '+k);
      const key=period+'.'+k;check(!observed.has(key),'duplicate '+key);observed.add(key);
      if(k==='preferredShares'){if(p.ev)check(f.val===0,'positive preferred shares');continue;}
      if(k==='preferredValue'){
        if(f.tag==='TemporaryEquityCarryingAmount'){check(f.val===(p.balance[period].redeemableNci??0),'separate equity claim mismatch');continue;}
        if(p.ev)check(f.val===0,'positive preferred claim');
        // Permanent preferred amounts are already inside total equity;
        // ROIC is not affected by their class mix.
        continue;
      }
      if(k==='da'&&!p.ev)continue; // not an ROIC input
      let expected=raw(period,f.tag,true);
      if(expected===null&&k==='cash'&&p.balance[period]?.cashBridge)expected=p.balance[period].cashBridge.combined-p.balance[period].cashBridge.restricted;
      if(expected===null&&k==='pretax'&&p.pretaxBridge)expected=pretax;
      // Alternate missing raw finance lease fact is separately reconciled to
      // the reviewed inclusive note total and current lease amount.
      if(expected===null&&k==='financeLeaseNoncurrent'&&p.balance[period]?.leaseNoncurrentBridge!==undefined)expected=p.balance[period].leaseNoncurrentBridge;
      check(expected!==null&&f.val===expected,'stored/source mismatch '+key+' '+f.tag);
    }
    function balance(period){
      const b=p.balance[period],assets=raw(period,'Assets'),parent=raw(period,'StockholdersEquity'),
        eq=raw(period,'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',true)??parent;
      let cash=raw(period,'CashAndCashEquivalentsAtCarryingValue',true);
      if(cash===null&&b.cashBridge){const {combined,restricted}=b.cashBridge;check(nn(combined)&&nn(restricted)&&combined>=restricted,'cash bridge');cash=combined-restricted;}
      const cl=raw(period,'LiabilitiesCurrent'),liab=raw(period,'Liabilities',true)??(cl+raw(period,'LiabilitiesNoncurrent'));
      check(assets>0&&nn(cash)&&cash<=assets&&nn(cl)&&nn(liab)&&integer(eq)&&integer(parent)&&nn(b.noteDebt)&&nn(b.financeLeaseTotal),'balance inputs');
      const temporary=b.redeemableNci??0;
      check(nn(temporary)&&assets===liab+eq+temporary,'balance identity '+period);
      const lc=raw(period,leaseC[0],true)??raw(period,leaseC[1],true);
      const ll=raw(period,leaseL[0],true)??raw(period,leaseL[1],true)??b.leaseNoncurrentBridge;
      check(nn(lc)&&nn(ll)&&lc+ll===b.financeLeaseTotal,'finance lease reconciliation '+period);
      let debt;
      if(p.mode==='separate-other-and-redeemable-nci'){
        check(temporary>0&&b.currentFace.length===6&&b.longFace.length===3&&[...b.currentFace,...b.longFace].every(nn),'manual face scope');
        const short=raw(period,'ShortTermBorrowings'),term=raw(period,'LongTermDebt'),maturity=raw(period,'LongTermDebtCurrent'),long=raw(period,'LongTermDebtNoncurrent'),cp=raw(period,'CommercialPaper');
        check(sum(b.currentFace)===cl&&cl+sum(b.longFace)===liab&&short===b.currentFace[1]&&maturity===b.currentFace[2]&&long===b.longFace[0]&&term===maturity+long&&cp<=short&&lc<=b.currentFace[5]&&ll<=b.longFace[1]&&short+term===b.noteDebt,'term/CP/other liability reconciliation');
        debt=b.noteDebt+b.financeLeaseTotal;
      }else{
        check(b.role&&b.noteRoles.length&&b.recs.length===2&&recValue(b.recs[0])===cl,'current face reconciliation');
        const second=recValue(b.recs[1]),nested=b.recs[1].components.filter(x=>gaap(x.concept)&&local(x.concept)==='LiabilitiesCurrent');
        if(nested.length)check(nested.length===1&&Number(nested[0].weight)===1&&Number(nested[0].value)===cl&&second===liab,'total liability reconciliation');
        else check(second===raw(period,'LiabilitiesNoncurrent')&&cl+second===liab,'noncurrent liability reconciliation');
        const seen=new Set();
        const parts=b.parts.map(x=>{
          const side=x.classification==='current'?0:x.classification==='noncurrent'?1:-1;
          check(side>=0&&!seen.has(x.tag),'duplicate/invalid debt part');seen.add(x.tag);
          const v=raw(period,x.tag);
          check(nn(v)&&b.recs[side].components.filter(c=>gaap(c.concept)&&local(c.concept)===x.tag&&Number(c.value)===v&&Number(c.weight)===1).length===1,'debt part not disjoint '+x.tag);
          return {v,side,tag:x.tag};
        });
        for(const rec of b.recs)for(const c of rec.components){
          const t=local(c.concept);
          check(!debtLabel.test(t)||seen.has(t),'unclassified debt-bearing face line '+t);
        }
        if(p.mode==='separate-face'){
          check(seen.size===4&&seen.has('LongTermDebtCurrent')&&seen.has('LongTermDebtNoncurrent')&&leaseC.filter(t=>seen.has(t)).length===1&&leaseL.filter(t=>seen.has(t)).length===1,'separate face classification');
          const term=raw(period,'LongTermDebt');check(term===raw(period,'LongTermDebtCurrent')+raw(period,'LongTermDebtNoncurrent')&&term===b.noteDebt,'net term note');
          debt=sum(parts.map(x=>x.v));check(debt===term+b.financeLeaseTotal,'separate face debt total');
        }else if(p.mode==='term-plus-other-leases'||p.mode==='term-including-leases'){
          // Note scope is reviewed separately; the balance-sheet reconciliation
          // verifies that the tagged term debt occupies disjoint face lines and
          // that the explicitly quantified lease claim fits its disclosed parent.
          check(seen.has('LongTermDebtCurrent')&&seen.has('LongTermDebtNoncurrent')&&[...seen].every(t=>['LongTermDebtCurrent','LongTermDebtNoncurrent','ShortTermBorrowings'].includes(t)),'term face classification');
          if(seen.has('ShortTermBorrowings'))check(raw(period,'ShortTermBorrowings')===0,'additional positive short borrowing');
          const term=raw(period,'LongTermDebt');
          check(term===raw(period,'LongTermDebtCurrent')+raw(period,'LongTermDebtNoncurrent')&&term===b.noteDebt,'term carrying value');
          check(b.leaseContainers?.length===2&&b.leaseContainers.every(t=>typeof t==='string'),'lease container evidence');
          for(const [side,v] of [[0,lc],[1,ll]]){
            const tag=b.leaseContainers[side],matched=b.recs[side].components.filter(c=>local(c.concept)===tag&&Number(c.weight)===1);
            check(matched.length===1&&nn(Number(matched[0].value))&&v<=Number(matched[0].value),'finance lease container mismatch');
            if(p.mode==='term-including-leases')check(tag===(side===0?'LongTermDebtCurrent':'LongTermDebtNoncurrent'),'inclusive lease container');
            else check(!seen.has(tag)&&!debtLabel.test(tag),'separate lease overlaps debt');
          }
          if(p.mode==='term-plus-other-leases'&&b.leaseContainers[1]==='LeaseLiabilityNoncurrent'){
            const operating=raw(period,'OperatingLeaseLiabilityNoncurrent',true);
            // Where the filing reports a combined face lease line, the reviewed
            // note explicitly proves the operating portion independently.
            check(nn(b.otherOperatingLeaseNoncurrent)&&b.otherOperatingLeaseNoncurrent+ll===Number(b.recs[1].components.find(c=>local(c.concept)==='LeaseLiabilityNoncurrent').value)&&(operating===null||operating===b.otherOperatingLeaseNoncurrent),'combined lease liability scope');
          }
          debt=term+(p.mode==='term-plus-other-leases'?b.financeLeaseTotal:0);
        }else{
          check(p.mode==='inclusive-face' &&parts.length===2&&parts.some(x=>x.side===0&&currentTags.has(x.tag)&&x.v>=lc)&&parts.some(x=>x.side===1&&longTags.has(x.tag)&&x.v>=ll),'inclusive lease classification');
          debt=sum(parts.map(x=>x.v));check(debt===b.noteDebt&&debt===raw(period,'DebtAndCapitalLeaseObligations'),'inclusive debt note');
        }
      }
      check(nn(debt)&&debt<=liab,'debt outside liabilities');
      return {capital:debt+eq+temporary-cash,adjustment:debt+Math.max(0,eq-parent)+temporary-cash,debt};
    }
    const c=balance('closing'),o=balance('opening');
    check(pretax>0&&nn(tax)&&tax<=pretax&&c.capital>0&&o.capital>0,'tax or invested capital');
    const roic=100*oi*(1-tax/pretax)/((c.capital+o.capital)/2);
    check(Number.isFinite(roic),'finite ROIC');
    let ebitda=null,adjustment=null;
    if(p.ev){
      if(p.mode==='term-plus-other-leases'||p.mode==='term-including-leases')check(!p.facts.some(f=>['closing','opening'].includes(f.period)&&/^(PreferredStock|TemporaryEquity)/.test(f.tag)&&f.value!==0),'source preferred or temporary equity claim');
      check(p.ev.preferredZeroReview.length>60&&p.ev.daReview.length>60&&p.ev.daParts.length>0,'EV scope provenance');
      const tags=new Set(p.ev.daParts.map(x=>x.tag));check(tags.size===p.ev.daParts.length,'duplicate D&A components');
      for(const part of p.ev.daParts)check(nn(part.value)&&part.value===raw('annual',part.tag),'D&A input');
      const da=sum(p.ev.daParts.map(x=>x.value));check(oi+da>0,'positive EBITDA');
      if(p.ev.daCorroborations)check(p.ev.daCorroborations.length>=2&&p.ev.daCorroborations.every(a=>a.length>=2&&a.every(nn)&&sum(a)===da),'independent operating D&A corroborations');
      ebitda=oi+da;adjustment=c.adjustment;
    }
    return {result:{roic,ebitda,adjustment},reason:null};
  }catch(e){return {result:null,reason:e.message};}
}
export function reviewedCohortRecovery(rows,anchor,specs,packets=ALL_COHORT_PACKETS){return evaluateCohort(rows,anchor,specs,packets).result;}
