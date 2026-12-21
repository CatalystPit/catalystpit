"""Do not repeat successful filings or promote note leads to published metrics."""
import importlib.util
from pathlib import Path
s=importlib.util.spec_from_file_location('q',Path(__file__).with_name('build-issue41-scope-review.py'))
q=importlib.util.module_from_spec(s);s.loader.exec_module(q)
def t(cik,ticker):return {'cik':cik,'accn':f'{cik:010d}-26-000001','start':'2025-01-01','end':'2025-12-31','opening':'2024-12-31','ticker':ticker,'ev':True,'roic':True,'marketCap':100}
a,b,c,d,f=[t(i,chr(64+i)) for i in range(1,6)]
a2={**a,'ticker':'AA','ev':False}
inv={'targets':[a,a2,b,c,d,f]}
proofs=[[{**a,'error':"Exact DEI filing identity/period not established: {'DocumentType': {'20-F'}}"},
         {**b,'error':"Exact DEI filing identity/period not established: {'DocumentType': {'10-K'}}"},
         {**c,'error':'Pilot file limit exceeded'},
         {**d,'packets':{},'termScopeLeads':[]}],[{**a,'packets':{'closing':{},'opening':{}},'termScopeLeads':[]}]]
r=q.build(inv,proofs)
assert r['summary']['retryAnnualForms']==0 and r['summary']['retryLarge']==1 and r['summary']['otherFailures']==1
assert r['summary']['scopeReview']==1 and r['scopeReview'][0]['sourceScopePending'] and len(r['scopeReview'][0]['tickers'])==2
assert r['summary']['notProcessed']==1 and r['summary']['otherUnresolved']==1 and r['summary']['published']==0
assert q.build(inv,proofs,[q.identity(a)])['summary']['scopeReview']==0
print('Unique identity, share class eligibility, completed-source reuse, retry classification, and review-only queue passed.')
