import importlib.util,unittest
from pathlib import Path
from decimal import Decimal
spec=importlib.util.spec_from_file_location('a',Path(__file__).with_name('audit-issue41-exact-overlap.py'));a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
T=lambda t:'{http://fasb.org/us-gaap/2025}'+t
F=lambda x:(Decimal(x),Decimal(0),[('ctx','id','INF')])
class Test(unittest.TestCase):
 def test_distinct_and_ambiguous(self):
  p=T('LiabilitiesCurrent');s=T('ShortTermBorrowings');m=T('LongTermDebtCurrent');o=T('AccountsPayableCurrent');r='http://issuer/ConsolidatedBalanceSheets'
  f={(p,'closing'):F(100),(s,'closing'):F(25),(m,'closing'):F(15),(o,'closing'):F(60)}
  t={'period':'closing','short':{'tag':'ShortTermBorrowings','value':25},'maturity':{'tag':'LongTermDebtCurrent','value':15}}
  e={r:{(p,s):'1',(p,m):'1',(p,o):'1'}}
  self.assertEqual(a.classify(t,f,e,e)[0],'distinct_reconciled_face_components')
  f[(o,'closing')]=F(75);del e[r][(p,m)]
  self.assertEqual(a.classify(t,f,e,e)[0],'requires_review_one_or_both_inputs_not_distinct_face_lines')
  f[(o,'closing')]=F(60)
  self.assertEqual(a.classify(t,f,e,e)[0],'requires_review_no_unique_reconciled_current_liability_face')
 def test_wrong_period(self):
  r='http://issuer/ConsolidatedBalanceSheets';p=T('LiabilitiesCurrent');s=T('ShortTermBorrowings');m=T('LongTermDebtCurrent')
  f={(p,'closing'):F(40),(s,'closing'):F(25),(m,'closing'):F(15)}
  t={'period':'opening','short':{'tag':'ShortTermBorrowings','value':25},'maturity':{'tag':'LongTermDebtCurrent','value':15}}
  e={r:{(p,s):'1',(p,m):'1'}}
  self.assertEqual(a.classify(t,f,e,e)[0],'requires_review_no_unique_reconciled_current_liability_face')
if __name__=='__main__':unittest.main()
