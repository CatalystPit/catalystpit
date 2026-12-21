"""Pure adversarial tests for source-only research, no SEC or database calls."""
import importlib.util
from pathlib import Path
from decimal import Decimal
s=importlib.util.spec_from_file_location('p',Path(__file__).with_name('issue41-scalable-source-proofs.py'))
p=importlib.util.module_from_spec(s);s.loader.exec_module(p)
Q=lambda n:'{http://fasb.org/us-gaap/2025}'+n
B='http://example.com/role/ConsolidatedBalanceSheets'
N='http://example.com/role/DebtNote'
def fact(v):return (Decimal(v),Decimal(0),[('entity-instant','fact','INF')])
def balance_debt():
    period='closing'; values={'LiabilitiesCurrent':100,'LiabilitiesNoncurrent':200,'LongTermDebtCurrent':25,'AccountsPayableCurrent':75,'LongTermDebtNoncurrent':100,'OtherLiabilitiesNoncurrent':100,'DebtAndCapitalLeaseObligations':125}
    facts={(Q(k),period):fact(v) for k,v in values.items()}
    edges={(Q('LiabilitiesCurrent'),Q('LongTermDebtCurrent')):'1',(Q('LiabilitiesCurrent'),Q('AccountsPayableCurrent')):'1',(Q('LiabilitiesNoncurrent'),Q('LongTermDebtNoncurrent')):'1',(Q('LiabilitiesNoncurrent'),Q('OtherLiabilitiesNoncurrent')):'1'}
    cal={B:edges}
    pre={B:dict(edges),N:{(Q('LiabilitiesNoncurrent'),Q('DebtAndCapitalLeaseObligations')):'1'}}
    return facts,cal,pre
f,c,r=balance_debt(); result,why=p.proof_balance(f,c,r,'closing')
assert result and result['total']['value']==125,why
# An explicit total must match both disjoint classified components.
f[(Q('DebtAndCapitalLeaseObligations'),'closing')]=fact(124)
assert p.proof_balance(f,c,r,'closing')[0] is None
f,c,r=balance_debt(); del f[(Q('LongTermDebtCurrent'),'closing')]
assert p.proof_balance(f,c,r,'closing')[0] is None
f,c,r=balance_debt(); custom='{http://example.com/2025}OtherDebtCurrent'
f[(custom,'closing')]=fact(75);del c[B][(Q('LiabilitiesCurrent'),Q('AccountsPayableCurrent'))]
c[B][(Q('LiabilitiesCurrent'),custom)]='1';r[B]=dict(c[B])
assert p.proof_balance(f,c,r,'closing')[0] is None
# Finance obligations and operating leases cannot be double counted.
f,c,r=balance_debt(); c[B][(Q('LiabilitiesCurrent'),Q('FinanceLeaseLiabilityCurrent'))]='1';r[B]=dict(c[B]);f[(Q('FinanceLeaseLiabilityCurrent'),'closing')]=fact(5);f[(Q('AccountsPayableCurrent'),'closing')]=fact(70)
assert p.proof_balance(f,c,r,'closing')[0] is None
# Preferred zero checks verify exact entity, date, share unit and uniqueness.
X=p.e.X; G='http://fasb.org/us-gaap/2025'
ctx=f'<x:context id="c"><x:entity><x:identifier scheme="http://www.sec.gov/CIK">123</x:identifier></x:entity><x:period><x:instant>2025-12-31</x:instant></x:period></x:context>'
unit='<x:unit id="shares"><x:measure>x:shares</x:measure></x:unit>'
a='<g:PreferredStockSharesOutstanding contextRef="c" unitRef="shares" id="f">0</g:PreferredStockSharesOutstanding>'
def xml(*items):return (f'<x:xbrl xmlns:x="{X}" xmlns:g="{G}">'+''.join(items)+'</x:xbrl>').encode()
assert p.preferred_zero(xml(ctx,unit,a),123,'2025-12-31')
assert p.preferred_zero(xml(ctx,ctx,unit,a),123,'2025-12-31') is None
assert p.preferred_zero(xml(ctx,unit,unit,a),123,'2025-12-31') is None
assert p.preferred_zero(xml(ctx,unit,a.replace('>0','>1')),123,'2025-12-31') is None
assert p.preferred_zero(xml(ctx,unit,a),124,'2025-12-31') is None
assert p.preferred_zero(xml(ctx,unit,a),123,'2024-12-31') is None
assert p.preferred_zero(xml(ctx,unit),123,'2025-12-31') is None
print('PASS: exact debt scope, incomplete/overlapping/unknown components, source total mismatch, explicit preferred-zero unit/entity/date and duplicate context guards')
# Full D&A: distinguish legitimate combined depreciation and amortization from
# the additional financing-cost line; refuse unknown amortization or partial D&A.
C='http://example.com/role/ConsolidatedStatementsOfCashFlows'
root=Q('NetCashProvidedByUsedInOperatingActivities')
da=Q('DepreciationDepletionAndAmortization')
income=Q('NetIncomeLoss')
fee=Q('AmortizationOfDebtIssuanceCosts')
F={(root,'annual'):fact(100),(da,'annual'):fact(30),(income,'annual'):fact(65),(fee,'annual'):fact(5)}
E={(root,da):'1',(root,income):'1',(root,fee):'1'}
got,why=p.proof_da(F,{C:E},{C:dict(E)})
assert got and got['value']==30 and got['excluded'][0]['value']==5,why
unknown='{http://example.com/2025}AmortizationOfOtherAsset'
F[(unknown,'annual')]=F.pop((fee,'annual'));E[(root,unknown)]=E.pop((root,fee))
assert p.proof_da(F,{C:E},{C:dict(E)})[0] is None
F.pop((unknown,'annual'));E.pop((root,unknown))
F[(root,'annual')]=fact(95)
depreciation=Q('Depreciation');F[(depreciation,'annual')]=F.pop((da,'annual'));E[(root,depreciation)]=E.pop((root,da))
assert p.proof_da(F,{C:E},{C:dict(E)})[0] is None
print('PASS: complete operating D&A; exclude financing amortization; refuse custom or partial amortization')

# NSIT-style separately presented inventory financing must never disappear
# merely because the conventional long-term debt subtotal reconciles.
f,c,r=balance_debt(); account=Q('AccountsPayableOtherCurrent');f[(account,'closing')]=fact(75)
r['http://example.com/role/InventoryFinancingFacilitiesDetails']={(account,Q('LiabilitiesCurrent')):'1'}
assert p.proof_balance(f,c,r,'closing')[1]=='separate_financing_disclosure_requires_scope_review'
print('PASS: separate inventory financing disclosed outside conventional debt')

F={(root,'annual'):fact(100),(da,'annual'):fact(30),(income,'annual'):fact(70),(Q('DepreciationAndAmortization'),'annual'):fact(25)}
E={(root,da):'1',(root,income):'1'}
incomeRole='http://example.com/role/ConsolidatedStatementsOfOperations'
assert p.proof_da(F,{C:E},{C:dict(E),incomeRole:{(Q('OperatingIncomeLoss'),Q('DepreciationAndAmortization')):'1'}})[0] is None
print('PASS: cash-flow D&A differing from income-statement D&A is withheld')

# Term-debt note reconciliation is review evidence, never publication authority.
f,c,r=balance_debt();f.pop((Q('DebtAndCapitalLeaseObligations'),'closing'))
f[(Q('LongTermDebt'),'closing')]=fact(125)
r[N]={(Q('LiabilitiesNoncurrent'),Q('LongTermDebt')):'1'}
f[(Q('FinanceLeaseLiabilityNoncurrent'),'closing')]=fact(10)
lead=p.term_scope_lead(f,c,r,'closing')
assert lead and lead['scopePending'] and lead['otherReportedObligations'][0]['tag']=='FinanceLeaseLiabilityNoncurrent'
assert 'total' not in lead and p.proof_balance(f,c,r,'closing')[0] is None
f[(Q('LongTermDebt'),'closing')]=fact(115)
assert p.term_scope_lead(f,c,r,'closing') is None
print('PASS: term subtotal cannot masquerade as total debt; other financing preserved for review')
