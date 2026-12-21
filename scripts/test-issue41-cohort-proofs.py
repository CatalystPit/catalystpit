#!/usr/bin/env python3
import importlib.util, unittest
from decimal import Decimal
from pathlib import Path
spec=importlib.util.spec_from_file_location('cohort',Path(__file__).with_name('issue41-cohort-proofs.py'))
c=importlib.util.module_from_spec(spec); spec.loader.exec_module(c)
T=lambda n:'{http://fasb.org/us-gaap/2025}'+n
F=lambda n:(Decimal(n),Decimal(0),[('exact-context','f1','INF')])
class Tests(unittest.TestCase):
    def test_exact_only_cohorts(self):
        t={'ev':list(c.EV_DEBT),'roic':list(c.ROIC_DEBT)}
        self.assertEqual(c.cohorts(t),['ev-debt','roic-debt'])
        t['ev'].append('no_positive_authorized_cap');self.assertEqual(c.cohorts(t),['roic-debt'])
    def setup_balance(self):
        r='http://test/ConsolidatedBalanceSheets';parent=T('LiabilitiesCurrent');child=T('DebtCurrent');other=T('AccountsPayableCurrent')
        facts={(parent,'closing'):F(100),(child,'closing'):F(25),(other,'closing'):F(75)}
        return facts,{r:{(parent,child):'1',(parent,other):'1'}},{r:{(parent,child):'1',(parent,other):'1'}}
    def test_exact_debt(self):
        f,a,p=self.setup_balance();self.assertEqual(c.fact_proof(f,a,p,'closing','balance',{'DebtCurrent'})['value'],25)
    def test_no_absence_zero(self):
        f,a,p=self.setup_balance();del f[(T('DebtCurrent'),'closing')]
        self.assertIsNone(c.fact_proof(f,a,p,'closing','balance',{'DebtCurrent'}))
    def test_no_adjacent_instant(self):
        f,a,p=self.setup_balance();self.assertIsNone(c.fact_proof(f,a,p,'opening','balance',{'DebtCurrent'}))
    def test_conflict(self):
        f,a,p=self.setup_balance();f[(T('DebtCurrent'),'closing')]=F(26)
        self.assertIsNone(c.fact_proof(f,a,p,'closing','balance',{'DebtCurrent'}))
    def test_no_note_or_extension_alias(self):
        f,a,p=self.setup_balance();r=next(iter(a));nx=r+'Detail';a[nx]=a.pop(r);p[nx]=p.pop(r)
        self.assertIsNone(c.fact_proof(f,a,p,'closing','balance',{'DebtCurrent'}))
    def test_explicit_zero(self):
        f,a,p=self.setup_balance();f[(T('DebtCurrent'),'closing')]=F(0);f[(T('AccountsPayableCurrent'),'closing')]=F(100)
        self.assertEqual(c.fact_proof(f,a,p,'closing','balance',{'DebtCurrent'})['value'],0)
    def test_da_overlap(self):
        r='http://test/StatementOfCashFlows';parent=T('NetCashProvidedByUsedInOperatingActivities');child=T('DepreciationDepletionAndAmortization');other=T('AmortizationOfIntangibleAssets')
        f={(parent,'annual'):F(100),(child,'annual'):F(100),(other,'annual'):F(0)}
        a={r:{(parent,child):'1'}};p={r:dict(a[r])}
        self.assertIsNotNone(c.fact_proof(f,a,p,'annual','cashflow',{'DepreciationDepletionAndAmortization'}))
        a[r][(parent,other)]='1';p[r][(parent,other)]='1'
        self.assertIsNone(c.fact_proof(f,a,p,'annual','cashflow',{'DepreciationDepletionAndAmortization'}))
if __name__=='__main__':unittest.main()
