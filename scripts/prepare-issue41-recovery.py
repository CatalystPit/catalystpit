"""Generate exact accession-bound evidence from the original SEC files.
Read-only. The output is a review artifact, never a write to SEC facts or DB."""
import hashlib, importlib.util, json, sys
from pathlib import Path
from decimal import Decimal
def module(name):
    p=Path(__file__).with_name(name+'.py')
    s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
d=module('verify-issue41-reviewed-debt');a=module('verify-issue41-reviewed-da');c=d.c;e=d.e
root=Path(__file__).parent/'research'
def read(n):return json.loads((root/n).read_text())
# Independent debt and preference review, in reported USD, no inferred zero.
# URI balance/equity statement solely common stock; no preferred capital claim.
# AMAT is withheld: reported debt note and face amounts differ in rounded USD.
da_debt={'AME':2283309000,'LII':1388400000,'TRU':5103800000,'URI':14229000000}
def simple(p,raw,kind,**fields):
    return {k:p[k] for k in ('ticker','cik','accn','start','end','opening')} | {'kind':kind,'sources':p.get('provenance',p.get('sources')),'filing':p.get('filing',p.get('manualFilingReview',{}).get('source')), 'facts':raw, **fields}
out=[]
for p in read('issue41-reviewed-debt.json'):
    if p['ticker'] not in ('ADT','LOW'):continue
    x=d.verify(p)
    out.append(simple(p,x['exactStandardFacts'],'debt',review=p['review'],proofs=x['proofs'],preferredClaim=False,preferredEvidence='Audited consolidated balance sheet explicitly reports zero preferred shares issued and outstanding at both dates.'))
for p in read('issue41-reviewed-da.json'):
    if p['ticker'] not in da_debt:continue
    x=a.verify(p)
    # The reviewed cash-flow fact may be an issuer extension (URI).
    # Preserve the actual namespace and context; never relabel it US GAAP.
    raw=x['exactStandardFacts']
    proof=x['proof']
    if not any(f['concept']==proof['concept'] and f['period']=='annual' for f in raw):
        raw.append({'period':'annual','concept':proof['concept'],'tag':p['review']['tag'],'value':proof['value'],'contexts':proof['contexts']})
    out.append(simple(p,raw,'da',review=p['review'],proofs={'annual.da':x['proof']},closingDebt=da_debt[p['ticker']],preferredClaim=False,preferredEvidence='Audited consolidated balance sheet excludes preferred capital; AME, LII, TRU explicitly none issued; URI equity statement contains only common equity. Debt note reconciles complete net carrying debt; finance leases are included where applicable.'))
p=read('issue41-pkoh-proof.json')
docs=[]
for f in p['sources']:
    raw=c.fetch(f['url'])
    if hashlib.sha256(raw).hexdigest()!=f['sha256']:raise ValueError('PKOH filing changed')
    docs.append(raw)
facts,ns=e.extract(docs[0],p['cik'],p['start'],p['end'])
for f in p['exactContextFacts']:
    v=facts.get((f['concept'],f['period']))
    if not v or v[0]!=Decimal(f['value']) or sorted(v[2])!=sorted(tuple(x) for x in f['contexts']):raise ValueError('PKOH exact context changed')
cal=e.linkroles(docs[1],ns,'calculationLink','calculationArc')
for check in p['exactChecks']:
    if e.reconcile(facts,cal[check['role']],check['root'],check['period'])['status']!='exact':raise ValueError('PKOH statement proof failed')
raw=[{'period':period,'concept':concept,'tag':e.local(concept),'value':int(f[0]),'contexts':f[2]} for (concept,period),f in facts.items() if c.GAAP.match(concept) and f[0]==f[0].to_integral_value() and abs(f[0])<=2**53-1]
for tag,key in [('OperatingIncomeLoss','operatingIncome'),('IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest','pretax'),('IncomeTaxExpenseBenefit','tax')]:
    if [(x['value']) for x in raw if x['period']=='annual' and x['tag']==tag]!=[p['manualFilingReview']['annual'][key]]:raise ValueError('PKOH income note conflict '+key)
out.append(simple(p,raw,'full',review=p['manualFilingReview'],proofs=p['exactChecks'],preferredClaim=False,preferredEvidence='Consolidated balance sheets explicitly state zero outstanding preferred shares.'))
# Keep only exact facts relevant to the existing quality methodology, plus
# independently reviewed balance totals and source-specific D&A tags.
import re
tags=set(re.findall(r"'([A-Za-z][A-Za-z0-9]+)'",(Path(__file__).parent.parent/'src/lib/sec/fiscal-quality.mjs').read_text()))
tags.update(['DebtAndCapitalLeaseObligations','LiabilitiesCurrent','LiabilitiesNoncurrent','DepreciationAndAmortization','DepreciationAndAmortizationExcludingFinancingCostsAndDiscounts'])
for p in out:
    p['facts']=[f for f in p['facts'] if f['tag'] in tags and (p['kind']!='da' or f['period']!='opening')]
    print('RECOVERY_PACKET '+json.dumps({'ticker':p['ticker'],'kind':p['kind'],'exactFacts':len(p['facts'])}),flush=True)
Path(sys.argv[1]).write_text(json.dumps(out,separators=(',',':')))
