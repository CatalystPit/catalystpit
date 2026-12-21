"""Expand annual form parsing without relaxing entity, exact period or unit gates."""
import importlib.util
from pathlib import Path
s=importlib.util.spec_from_file_location('e',Path(__file__).with_name('issue41-exact-filing-pilot.py'))
e=importlib.util.module_from_spec(s);s.loader.exec_module(e)
def doc(form,*,identity='0000000001',report='2025-12-31',extra='',unit='USD'):
    return f'''<x:xbrl xmlns:x="{e.X}" xmlns:dei="http://xbrl.sec.gov/dei/2025" xmlns:g="http://fasb.org/us-gaap/2025" xmlns:i="{e.I}">
<x:context id="a"><x:entity><x:identifier scheme="http://www.sec.gov/CIK">0000000001</x:identifier></x:entity><x:period><x:startDate>2025-01-01</x:startDate><x:endDate>2025-12-31</x:endDate></x:period></x:context>
<x:unit id="u"><x:measure>i:{unit}</x:measure></x:unit>
<dei:DocumentType contextRef="a">{form}</dei:DocumentType><dei:DocumentPeriodEndDate contextRef="a">{report}</dei:DocumentPeriodEndDate><dei:EntityCentralIndexKey contextRef="a">{identity}</dei:EntityCentralIndexKey>
<g:OperatingIncomeLoss contextRef="a" unitRef="u" decimals="INF">123</g:OperatingIncomeLoss>{extra}</x:xbrl>'''.encode()
for form in e.ANNUAL_FORMS:
    facts,_=e.extract(doc(form),1,'2025-01-01','2025-12-31')
    assert len(facts)==1 and next(iter(facts.values()))[0]==123
for invalid in [doc('10-Q'),doc('8-K'),doc('20-F',identity='2'),doc('10-K/A',report='2024-12-31'),doc('10-K/A',extra='<dei:DocumentType contextRef="a">10-K</dei:DocumentType>')]:
    try:e.extract(invalid,1,'2025-01-01','2025-12-31')
    except ValueError:pass
    else:raise AssertionError('Invalid identity accepted')
facts,_=e.extract(doc('20-F',unit='EUR'),1,'2025-01-01','2025-12-31')
assert not facts, 'foreign currency cannot be interpreted as USD'
print('Annual forms, amendments, mixed form identity, wrong company, wrong fiscal period, and currency verified.')
