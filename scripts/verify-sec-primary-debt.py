import importlib.util
import io
import csv
import zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('extractor',Path(__file__).with_name('read-sec-primary-debt.py'))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
a='0000000123-26-000001'
tag=m.TAG
v='us-gaap/2025'
sub=dict(adsh=a,cik='123',form='10-K',period='20251231',filed='20260215')
pre=dict(adsh=a,tag=tag,version=v,stmt='BS',inpth='0',negating='0',report='2',line='20',plabel='Total debt')
taxonomy=dict(tag=tag,version=v,custom='0',abstract='0',datatype='monetary',iord='I')
num=dict(adsh=a,tag=tag,version=v,ddate='20251231',qtrs='0',uom='USD',segments='',coreg='',value='100.0000')
def result(*,ss=[sub],pp=[pre],tt=[taxonomy],nn=[num]):
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as z:
        for name,rows in [('sub',ss),('pre',pp),('tag',tt),('num',nn)]:
            stream=io.StringIO()
            writer=csv.DictWriter(stream,fieldnames=list(rows[0]),delimiter='\t',lineterminator='\n')
            writer.writeheader();writer.writerows(rows)
            z.writestr(name+'.txt',stream.getvalue())
    with zipfile.ZipFile(buf) as z:
        return list(m.extract(z))
assert result()[0]['value']=='100.0000'
assert result(nn=[{**num,'value':'0'}])[0]['value']=='0'
assert len(result(nn=[num,{**num,'ddate':'20241231'}]))==2
assert len(result(nn=[num,num]))==1
for field,x in [('stmt','UN'),('stmt','CF'),('inpth','1'),('negating','1'),('version',a)]:
    assert not result(pp=[{**pre,field:x}]),field
for field,x in [('qtrs','4'),('uom','EUR'),('segments','axis:member'),('coreg','subsidiary'),('value',''),('value','NaN'),('value','-1'),('value','Infinity'),('ddate','20250230'),('adsh','0000000123-26-000003'),('version','us-gaap/2024')]:
    assert not result(nn=[{**num,field:x}]),field
assert not result(nn=[num,{**num,'value':'101'}])
assert not result(nn=[num,{**num,'value':''}])
assert not result(tt=[{**taxonomy,'custom':'1'}])
assert not result(tt=[{**taxonomy,'iord':'D'}])
assert not result(ss=[{**sub,'form':'10-Q'}])
assert not result(pp=[pre,{**pre,'report':'9'}])
# Valid consolidated source and an unrelated dimension may coexist.
assert result(nn=[num,{**num,'segments':'region:Europe','value':'20'}])[0]['value']=='100.0000'
print('PASS: primary balance-only, standard monetary instant tag, USD, consolidated, annual filing, exact accession, numeric zero vs missing/nonfinite, contradictions, two years, exclusion of dimensional or parenthetical records.')
