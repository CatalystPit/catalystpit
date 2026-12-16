// scripts/verify-issuer-symbol-resolve.mjs
//
//   node scripts/verify-issuer-symbol-resolve.mjs
//
// The resolver decides which security a discarded Form 4 belongs to. Getting it wrong does not
// produce an error — it produces a transaction attributed to the wrong share class, on a public
// page, indistinguishable from a real one. So every rule has a case here, including the cases it
// must REFUSE, which are the ones a "make the numbers go up" change would quietly break.

import { resolveIssuerSymbol, classOf, suffixOf, RESOLVE_REJECT } from '../src/lib/issuer-symbol-resolve.mjs';

let fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) console.log(`          got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`);
};

// A stand-in for SEC's company_tickers.json, spelled the way SEC spells it (dashes).
const CLASSES = new Map(Object.entries({
  67887: [{ ticker: 'MOG-A' }, { ticker: 'MOG-B' }],     // Moog
  46619: [{ ticker: 'HEI' }, { ticker: 'HEI-A' }],       // HEICO — one unclassed, one Class A
  14693: [{ ticker: 'BF-A' }, { ticker: 'BF-B' }],       // Brown-Forman — NO unclassed line
  1617640: [{ ticker: 'ZG' }, { ticker: 'Z' }],          // Zillow — classes carry no suffix
  1406666: [{ ticker: 'VTEX' }],                         // VTEX
  1406667: [{ ticker: 'CALX' }],                         // Calix
  9999999: [{ ticker: 'NOTOURS' }],                      // listed by SEC, absent from our universe
}));
// Our universe: dot spelling, and it does NOT contain NOTOURS.
const OURS = new Set(['MOG.A', 'MOG.B', 'HEI', 'HEI.A', 'BF.A', 'BF.B', 'Z', 'ZG', 'VTEX', 'CALX']);
const inUniverse = (secTicker) => {
  const up = String(secTicker).toUpperCase();
  for (const cand of [up, up.replace(/-/g, '.')]) if (OURS.has(cand)) return cand;
  return null;
};
const r = (rawSymbol, issuerCik, securityTitle) =>
  resolveIssuerSymbol({ rawSymbol, issuerCik, securityTitle, cikClasses: CLASSES, inUniverse });

console.log('\nclass + suffix extraction');
t('"Class A Common Stock" -> A', classOf('Class A Common Stock'), 'A');
t('"Class B Common Stock, $1 par" -> B', classOf('Class B Common Stock, $1.00 par value'), 'B');
t('"Common Stock" -> no class', classOf('Common Stock'), '');
t('⚠️ "Series A Preferred" is NOT class A', classOf('Series A Preferred Stock'), '');
t('MOG-A suffix is A', suffixOf('MOG-A'), 'A');
t('MOG.A suffix is A', suffixOf('MOG.A'), 'A');
t('HEI has no suffix', suffixOf('HEI'), '');

console.log('\na symbol that is already a symbol is passed through untouched');
t('AAPL stays AAPL', r('AAPL', '320193', 'Common Stock'), { ticker: 'AAPL', basis: 'filed' });
t('BRK.B stays BRK.B', r('BRK.B', '1067983', 'Class B Common Stock'), { ticker: 'BRK.B', basis: 'filed' });

console.log('\nsingle-class CIK: resolved regardless of what the filer typed');
t('"NYSE: VTEX" -> VTEX', r('NYSE: VTEX', '1406666', 'Common Stock'), { ticker: 'VTEX', basis: 'cik-unique' });
t('"(CALX)" -> CALX', r('(CALX)', '1406667', 'Common Stock'), { ticker: 'CALX', basis: 'cik-unique' });
t('"ASX:LNW"-shaped junk still resolves by CIK', r('ASX:VTEX', '1406666', 'Common'), { ticker: 'VTEX', basis: 'cik-unique' });

console.log('\ndual class: the FILING names the class, the resolver matches it');
t('MOGA/MOGB + Class A -> MOG.A', r('MOGA/MOGB', '67887', 'Class A Common Stock'), { ticker: 'MOG.A', basis: 'cik-class' });
t('MOGA/MOGB + Class B -> MOG.B', r('MOGA/MOGB', '67887', 'Class B Common Stock'), { ticker: 'MOG.B', basis: 'cik-class' });
t('HEICO + plain Common -> the unclassed line HEI', r('HEI/HEI.A', '46619', 'Common Stock'), { ticker: 'HEI', basis: 'cik-primary' });
t('HEICO + Class A -> HEI.A', r('HEI/HEI.A', '46619', 'Class A Common Stock'), { ticker: 'HEI.A', basis: 'cik-class' });

console.log('\nwhat it MUST refuse');
t('Zillow Class A: no suffix distinguishes Z from ZG',
  r('Z AND ZG', '1617640', 'Class A Common Stock').reject, RESOLVE_REJECT.AMBIGUOUS);
t('Brown-Forman plain Common: there is no unclassed line',
  r('BF.A/BF.B', '14693', 'Common Stock').reject, RESOLVE_REJECT.AMBIGUOUS);
t('Moog + a class the issuer does not list',
  r('MOGA/MOGB', '67887', 'Class C Common Stock').reject, RESOLVE_REJECT.AMBIGUOUS);
t('⚠️ Moog + Series A PREFERRED is not Class A',
  r('MOGA/MOGB', '67887', 'Series A Preferred Stock').reject, RESOLVE_REJECT.AMBIGUOUS);
// ⚠️ THE RAW SYMBOL HERE MUST BE ONE THE GATE REFUSES. An earlier version of this test passed
// "WHATEVER", which is a well-formed symbol shape, so step 1 returned it as {basis:'filed'} and the
// CIK was never consulted. The test was wrong and the code was right — but the same mistake in a
// caller would silently skip resolution, so the inputs are now unmistakably un-ingestable.
t('a CIK SEC does not list', r('(ABC)', '5550000', 'Common Stock').reject, RESOLVE_REJECT.CIK_NOT_LISTED);
t('a CIK we have no security for', r('(ABC)', '9999999', 'Common Stock').reject, RESOLVE_REJECT.NOT_IN_UNIVERSE);
t('no CIK at all', r('MOGA/MOGB', '', 'Class A Common Stock').reject, RESOLVE_REJECT.CIK_MISSING);
t('no CIK, and null is not a CIK', r('(CALX)', null, 'Common Stock').reject, RESOLVE_REJECT.CIK_MISSING);

console.log('\nevery rejection carries a reason a human can act on');
for (const [label, out] of [
  ['ambiguous', r('Z AND ZG', '1617640', 'Class A Common Stock')],
  ['not listed', r('(ABC)', '5550000', 'Common Stock')],
  ['not ours', r('(ABC)', '9999999', 'Common Stock')],
]) t(`${label} detail names the CIK`, /\b(CIK|issuer CIK)\b/.test(out.detail || ''), true);

console.log(fail ? `\n✗ ${fail} FAILED\n` : '\n✓ all resolver checks passed\n');
process.exit(fail ? 1 : 0);
