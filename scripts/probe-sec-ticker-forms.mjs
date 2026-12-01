// How does SEC's company_tickers.json spell a share class — "BRK.B", "BRK-B", or neither?
//
// The dot→base fallback classified HEI.A, LEN.B, MKC.V and PBR.A by inheriting the issuer's SIC
// from its primary symbol, but left BRK.A and BRK.B blank at $1.09T and $1.08T each, plus BF.A/B
// and MOG.A/B. The suspicion: SEC lists those issuers only under a HYPHENATED class symbol, with no
// plain base entry — in which case the exact security is in the index under another spelling, which
// is a better match than inheritance.
//
//   node scripts/probe-sec-ticker-forms.mjs
const UA = { 'User-Agent': 'CatalystPit Research (contact via catalystpit.com)' };
const r = await fetch('https://www.sec.gov/files/company_tickers.json', { headers: UA, cache: 'no-store' });
if (!r.ok) { console.error(`SEC index ${r.status}`); process.exit(1); }
const j = await r.json();
const idx = new Map();
for (const v of Object.values(j || {})) {
  if (v?.ticker && v?.cik_str) idx.set(String(v.ticker).toUpperCase(), String(v.cik_str));
}
console.log(`index: ${idx.size} tickers`);
let dotted = 0, hyphened = 0;
for (const t of idx.keys()) { if (t.includes('.')) dotted++; if (t.includes('-')) hyphened++; }
console.log(`containing "." : ${dotted}   containing "-" : ${hyphened}`);

for (const t of ['BRK.A', 'BRK.B', 'BRK-A', 'BRK-B', 'BRK', 'BF.A', 'BF-A', 'BF', 'MOG.A', 'MOG-A', 'MOG',
  'PBR.A', 'PBR-A', 'PBR', 'HEI.A', 'HEI-A', 'HEI', 'LEN.B', 'LEN-B', 'LEN']) {
  console.log(`  ${t.padEnd(7)} ${idx.has(t) ? 'cik ' + idx.get(t) : '—'}`);
}
