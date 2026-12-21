import importlib.util,unittest
from pathlib import Path
s=importlib.util.spec_from_file_location('embedded',Path(__file__).with_name('issue41-embedded-recovery.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class Embedded(unittest.TestCase):
 def test_roles(self):
  schema=b'''<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:us-gaap="http://fasb.org/us-gaap/2025">
  <xs:annotation><xs:appinfo><link:linkbase>
  <link:calculationLink xlink:role="balance"><link:loc xlink:label="a" xlink:href="a#us-gaap_LiabilitiesCurrent"/><link:loc xlink:label="b" xlink:href="a#us-gaap_DebtCurrent"/><link:calculationArc xlink:from="a" xlink:to="b" weight="1"/></link:calculationLink>
  <link:presentationLink xlink:role="balance"><link:loc xlink:label="a" xlink:href="a#us-gaap_LiabilitiesCurrent"/><link:loc xlink:label="b" xlink:href="a#us-gaap_DebtCurrent"/><link:presentationArc xlink:from="a" xlink:to="b"/></link:presentationLink>
  </link:linkbase></xs:appinfo></xs:annotation></xs:schema>'''
  cal=m.roles(schema,{},'calculationLink','calculationArc');pre=m.roles(schema,{},'presentationLink','presentationArc')
  self.assertEqual(cal,pre);self.assertEqual(list(cal['balance'].values()),['1'])
  self.assertEqual(list(m.roles(schema.replace(b'weight="1"',b'weight="1" use="prohibited"'),{},'calculationLink','calculationArc')['balance'].values()),['unresolved'])
  self.assertFalse(m.roles(schema.replace(b'<xs:appinfo>',b'<xs:documentation>').replace(b'</xs:appinfo>',b'</xs:documentation>'),{},'calculationLink','calculationArc'))
if __name__=='__main__':unittest.main()
