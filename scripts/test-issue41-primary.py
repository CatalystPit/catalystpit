import csv, importlib.util, io, zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('survey',Path(__file__).with_name('survey-issue41-primary.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
a='0000000001-26-000001';v='us-gaap/2025';debt='LongTermDebtNoncurrent';da='DepreciationDepletionAndAmortization'
target=dict(ticker='AAA',cik=1,accn=a,end='2025-12-27',opening='2024-12-28',ev=['closing.noncurrent_debt_and_inclusive_missing_or_invalid','full_da_missing_or_invalid'],roic=['opening.noncurrent_debt_and_inclusive_missing_or_invalid'])
sub=dict(adsh=a,cik='1',form='10-K',period='20251227')
pre=dict(adsh=a,tag=debt,version=v,stmt='BS',inpth='0',negating='0',report='1',line='2',plabel='Long-term debt')
prda={**pre,'tag':da,'stmt':'CF','report':'3','plabel':'Depreciation depletion and amortization'}
taxonomy=dict(tag=debt,version=v,custom='0',abstract='0',datatype='monetary',iord='I')
tda={**taxonomy,'tag':da,'iord':'D'}
num=dict(adsh=a,tag=debt,version=v,ddate='20251231',qtrs='0',uom='USD',segments='',coreg='',value='100')
older={**num,'ddate':'20241231'};nda={**num,'tag':da,'qtrs':'4','value':'20'}
def survey(ss=[sub],pp=[pre,prda],tt=[taxonomy,tda],nn=[num,older,nda]):
    buffer=io.BytesIO()
    with zipfile.ZipFile(buffer,'w') as z:
        for name,rows in [('sub',ss),('pre',pp),('tag',tt),('num',nn)]:
            b=io.StringIO();w=csv.DictWriter(b,fieldnames=list(rows[0]),delimiter='\t');w.writeheader();w.writerows(rows);z.writestr(name+'.txt',b.getvalue())
    with zipfile.ZipFile(buffer) as z:return list(m.survey(z,{a:[target]}))
assert {(r[2],r[3]) for r in survey()}=={('debt','closing'),('debt','opening'),('da','annual')}
assert len(survey(nn=[num,num]))==1
for field,value in [('segments','axis:member'),('coreg','sub'),('uom','EUR'),('value','NaN'),('ddate','20251201'),('qtrs','1')]:
    assert not survey(nn=[{**num,field:value}]),field
assert not survey(nn=[num,{**num,'value':'101'}])
assert not survey(ss=[{**sub,'cik':'2'}]);assert not survey(ss=[{**sub,'period':'20251231'}]);assert not survey(pp=[{**pre,'inpth':'1'}])
assert m.rounded('2025-12-02')=={'20251130'}
assert m.rounded('2025-12-27')=={'20251231'}
print('PASS: primary statement leads only, accession/issuer/form/period, nearest month-end, consolidated scope, exact taxonomy, numeric conflict and repeat safeguards.')
