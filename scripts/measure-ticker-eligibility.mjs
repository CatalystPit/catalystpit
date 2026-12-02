// HOW MANY OF THE 19,791 ADVERTISED TICKER PAGES HAVE ENOUGH RESEARCH TO DESERVE INDEXING?
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/measure-ticker-eligibility.mjs [--sample 400]
//
// ⚠️ THIS EXISTS BECAUSE THE THRESHOLD WAS DELIBERATELY LEFT UNSET. buildEligibility's own comment
// says the rule "belongs to the step that actually renders and lists these pages, and hard-coding it
// here would freeze it before the corpus has been looked at". This is looking at the corpus.
//
// The question is not rhetorical. sitemap.xml advertises every symbol isKnownSymbol can demonstrate,
// and measured as Googlebot a 24-URL spread through it reads p50 153 readable words with 3 of 24
// under 100 — roughly 2,474 pages whose entire content is a company name and an exchange. Google
// does not ignore those; a large body of near-empty pages is a site-wide quality signal, and the
// brief's instruction is explicit: do not index thin, unsupported or fabricated ticker pages.
//
// It reports DISTRIBUTIONS, not a verdict, so the threshold can be chosen against real numbers.
import { getTickerBundle } from '../src/lib/ticker-seo.mjs';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const SAMPLE = Number(argOf('sample', 400));
const BASE = argOf('base', 'https://www.catalystpit.com');

// ⚠️ THE POPULATION IS READ FROM THE LIVE SITEMAP, not from knownSymbols(). Two reasons: that helper
// imports next/cache, which the script stub hook does not provide — and more usefully, the sitemap
// is the actual set of URLs we ADVERTISE as worth crawling, which is precisely the population an
// indexing threshold applies to. If the two ever disagree, the sitemap is the claim being audited.
const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
const all = [...xml.matchAll(/<loc>[^<]*\/ticker\/([^<]+)<\/loc>/g)].map((m) => m[1]);
console.log(`advertised symbols: ${all.length}`);
// Evenly spread rather than the first N: the sitemap is ordered, and the head is all large caps.
const step = Math.max(1, Math.floor(all.length / SAMPLE));
const picked = all.filter((_, i) => i % step === 0).slice(0, SAMPLE);
console.log(`sampling every ${step}th → ${picked.length} symbols\n`);

const rows = [];
let failed = 0;
for (const sym of picked) {
  try {
    const b = await getTickerBundle(sym);
    if (!b) { failed += 1; continue; }
    rows.push({ sym, e: b.eligibility, c: b.public.coverage });
  } catch { failed += 1; }
}

const pct = (n) => `${((n / rows.length) * 100).toFixed(1)}%`;
const count = (f) => rows.filter(f).length;

console.log(`measured ${rows.length} (${failed} unreadable)\n`);
console.log('── identity ──');
for (const [label, f] of [
  ['has identity', (r) => r.e.hasIdentity],
  ['has a company name', (r) => r.e.hasCompanyName],
  ['on a US exchange we verify', (r) => r.e.isUsExchange],
  ['asset type is common stock', (r) => r.e.isCommonStock],
]) console.log(`  ${label.padEnd(30)} ${String(count(f)).padStart(4)}  ${pct(count(f))}`);

console.log('\n── datasets present (of the five weighty ones) ──');
for (const k of ['insiders', 'congress', 'institutions', 'news', 'filings']) {
  console.log(`  ${k.padEnd(30)} ${String(count((r) => r.e.datasets[k])).padStart(4)}  ${pct(count((r) => r.e.datasets[k]))}`);
}
console.log('\n── how many datasets per symbol ──');
for (let n = 0; n <= 5; n += 1) {
  const c = count((r) => r.e.datasetCount === n);
  console.log(`  exactly ${n}${' '.repeat(23)} ${String(c).padStart(4)}  ${pct(c)}`);
}

console.log('\n── candidate thresholds, and what each would index ──');
const thresholds = [
  ['today: isKnownSymbol (everything advertised)', () => true],
  ['name', (r) => r.e.hasCompanyName],
  ['name + >=1 dataset', (r) => r.e.hasCompanyName && r.e.datasetCount >= 1],
  ['name + >=2 datasets', (r) => r.e.hasCompanyName && r.e.datasetCount >= 2],
  ['name + US exchange + >=1 dataset', (r) => r.e.hasCompanyName && r.e.isUsExchange && r.e.datasetCount >= 1],
  ['name + US exchange + >=2 datasets', (r) => r.e.hasCompanyName && r.e.isUsExchange && r.e.datasetCount >= 2],
  ['the audit proposal: + common stock', (r) => r.e.hasCompanyName && r.e.isUsExchange && r.e.isCommonStock && r.e.datasetCount >= 2],
];
for (const [label, f] of thresholds) {
  const c = count(f);
  console.log(`  ${label.padEnd(46)} ${String(c).padStart(4)}/${rows.length}  ${pct(c).padStart(6)}  ≈ ${Math.round((c / rows.length) * all.length).toLocaleString('en-US')} of ${all.length.toLocaleString('en-US')}`);
}

// ⚠️ THE COST OF EXCLUDING TOO MUCH IS REAL TOO. A page with a company name and institutional
// ownership is not thin — it states who holds it, how many holders and what percentage, which is a
// fact a generic quote page does not carry. These are the symbols each rule would DROP, so the
// choice is made knowing what is lost rather than only what is cleaned up.
console.log('\n── examples a "name + >=2 datasets" rule would stop indexing ──');
const dropped = rows.filter((r) => !(r.e.hasCompanyName && r.e.datasetCount >= 2)).slice(0, 12);
for (const r of dropped) {
  console.log(`  ${r.sym.padEnd(8)} name:${r.e.hasCompanyName ? 'y' : 'n'} exch:${String(r.e.exchange || '-').padEnd(10)}`
    + ` type:${String(r.e.assetType || '-').padEnd(8)} datasets:${r.e.datasetCount}`
    + ` [${Object.entries(r.e.datasets).filter(([, v]) => v).map(([k]) => k).join(',') || 'none'}]`);
}
