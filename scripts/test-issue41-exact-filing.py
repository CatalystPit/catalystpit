import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('pilot',Path(__file__).with_name('issue41-exact-filing-pilot.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
g='http://fasb.org/us-gaap/2025';q=lambda name:'{'+g+'}'+name
xml=b'''<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:us-gaap="http://fasb.org/us-gaap/2025" xmlns:dei="http://xbrl.sec.gov/dei/2025" xmlns:xbrldi="http://xbrl.org/2006/xbrldi">
<xbrli:context id="year"><xbrli:entity><xbrli:identifier scheme="http://www.sec.gov/CIK">0000000001</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="end"><xbrli:entity><xbrli:identifier scheme="http://www.sec.gov/CIK">0000000001</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:context id="wrong"><xbrli:entity><xbrli:identifier scheme="http://www.sec.gov/CIK">0000000001</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:instant>2025-12-30</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:context id="dim"><xbrli:entity><xbrli:identifier scheme="http://www.sec.gov/CIK">0000000001</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="us-gaap:SegmentAxis">us-gaap:SomeMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:unit id="usd"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit><xbrli:unit id="eur"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit>
<dei:DocumentType contextRef="year">10-K</dei:DocumentType><dei:DocumentPeriodEndDate contextRef="year">2025-12-31</dei:DocumentPeriodEndDate><dei:EntityCentralIndexKey contextRef="year">0000000001</dei:EntityCentralIndexKey>
<us-gaap:Liabilities contextRef="end" unitRef="usd" decimals="0">300</us-gaap:Liabilities><us-gaap:DebtCurrent contextRef="end" unitRef="usd" decimals="0">100</us-gaap:DebtCurrent><us-gaap:LongTermDebtNoncurrent contextRef="end" unitRef="usd" decimals="0">200</us-gaap:LongTermDebtNoncurrent>
<us-gaap:DebtCurrent contextRef="wrong" unitRef="usd" decimals="0">900</us-gaap:DebtCurrent><us-gaap:DebtCurrent contextRef="dim" unitRef="usd" decimals="0">900</us-gaap:DebtCurrent><us-gaap:DebtCurrent contextRef="end" unitRef="eur" decimals="0">900</us-gaap:DebtCurrent>
</xbrli:xbrl>'''
facts,ns=m.extract(xml,1,'2025-01-01','2025-12-31');assert facts[(q('DebtCurrent'),'closing')][0]==100
edges={(q('Liabilities'),q('DebtCurrent')):'1',(q('Liabilities'),q('LongTermDebtNoncurrent')):'1'}
assert m.reconcile(facts,edges,q('Liabilities'),'closing')['status']=='exact'
assert m.reconcile(facts,{**edges,(q('Liabilities'),q('UndisclosedDebt')):'1'},q('Liabilities'),'closing')['status']=='incomplete'
assert m.reconcile(facts,{(q('Liabilities'),q('DebtCurrent')):'1'},q('Liabilities'),'closing')['status']=='conflict'
# Conflicting same-context duplicates must not be silently selected.
conflict=xml.replace(b'</xbrli:xbrl>',b'<us-gaap:DebtCurrent contextRef="end" unitRef="usd" decimals="0">101</us-gaap:DebtCurrent></xbrli:xbrl>')
assert (q('DebtCurrent'),'closing') not in m.extract(conflict,1,'2025-01-01','2025-12-31')[0]
try:m.extract(xml,2,'2025-01-01','2025-12-31');raise AssertionError('wrong issuer accepted')
except ValueError:pass
try:m.extract(xml,1,'2025-01-01','2025-12-30');raise AssertionError('wrong period accepted')
except ValueError:pass
print('PASS: exact consolidated date/entity/USD, duplicate conflict, complete calculation children, stale/foreign/dimensional facts withheld.')
