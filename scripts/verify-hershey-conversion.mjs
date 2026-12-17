// scripts/verify-hershey-conversion.mjs
//
//   node --env-file=.env.local scripts/verify-hershey-conversion.mjs
//
// ── ⚠️ WHAT THIS PROTECTS ───────────────────────────────────────────────────
//
// The second Hershey research story claims the trust was running out of SELLABLE COMMON STOCK and
// topped it up. That is a claim about a balance, and a balance is the easiest thing in a Form 4 to
// misread: shares_owned_after is reported PER LINE, so the figure that matters is the LAST line of
// the LAST filing before the conversion — not a min(), not a sum(), and not the Class B holding.
//
// ── ⚠️ CAPACITY IS ARITHMETIC, INTENT IS NOT ────────────────────────────────
//
// "2,000,000 / 10,000 = 200 sessions" is division and may be published as division. It must NOT be
// written as a forecast, a plan, or a statement about what the trust will do: the trust has
// disclosed no future volume, and a Rule 10b5-1 checkbox is not such a disclosure. The suite prints
// the permitted wording at the end and blesses nothing beyond it.

import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const CONV = '0000950142-26-003293';
const OWNER = '938543';
const SEC_XML = 'https://www.sec.gov/Archives/edgar/data/47111/000095014226003293/es260868031_4-hsy.xml';

let fails = 0;
const ok = (cond, label, detail) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${detail !== undefined ? `  — ${detail}` : ''}`);
  if (!cond) fails++;
};

console.log('\nHershey Trust Co. — the 2026-12-14 Class B conversion\n');

const legs = await sql`select security_title, transaction_code tc, shares::bigint sh,
    acquired_disposed ad, is_derivative, shares_owned_after::bigint after, footnotes
  from insider_trades where accession = ${CONV} order by is_derivative`;
const common = legs.find((l) => !l.is_derivative);

ok(common && Number(common.sh) === 2_000_000 && common.tc === 'C',
  'common leg stored: code C, 2,000,000 shares',
  common ? `${common.tc} ${Number(common.sh).toLocaleString()}` : 'missing');
ok(/converted 2,000,000 shares of Class B/i.test(String(common?.footnotes ?? '')),
  "a stored footnote states the conversion in the filer's own words",
  String(common?.footnotes ?? '').replace(/\s+/g, ' ').slice(0, 90) + '…');

// ── ⚠️ THE CLASS B LEG IS VERIFIED AGAINST SEC, BECAUSE WE DID NOT STORE IT ──
//
// A code C conversion ALWAYS has two legs. Our database holds one. The inline Form 4 parser in
// /api/refresh/route.js drops derivative rows, where lib/form4.mjs (used by the repair and
// reconcile paths) keeps them — the long-documented two-parser divergence, measured on 2026-12-17
// as 194 of 207 code-C filings since 2026-11-01 holding no derivative leg at all, and
// acquired_disposed NULL on 33,365 of 35,682 rows.
//
// So the published claim about Class B is checked against the FILING, which is the authority in any
// case, and the storage gap is reported as the separate defect it is rather than being allowed to
// fail a story the source fully supports.
let xml = '';
try {
  const r = await fetch(SEC_XML, {
    headers: {
      'User-Agent': process.env.SEC_USER_AGENT || 'CatalystPit contact@catalystpit.com',
      'Accept-Encoding': 'gzip',
    },
  });
  if (r.ok) xml = await r.text();
} catch { /* the check below reports it */ }

// dotAll instead of a character class, so this regex survives being copied through a shell.
const derivBlock = (xml.match(/<derivativeTransaction>(.*?)<\/derivativeTransaction>/s) || [])[1] || '';
const dg = (re) => (derivBlock.match(re) || [])[1];

ok(xml.length > 0, 'the SEC original was re-read for this check', xml ? `${xml.length} bytes` : 'fetch failed');
ok(dg(/<securityTitle>\s*<value>([^<]+)</) === 'Class B Common Stock, $1.00 par value'
  && dg(/<transactionCode>([^<]+)</) === 'C'
  && Number(dg(/<transactionShares>\s*<value>([^<]+)</)) === 2_000_000
  && dg(/<transactionAcquiredDisposedCode>\s*<value>([^<]+)</) === 'D',
'SEC: Class B leg is code C, 2,000,000 shares, DISPOSED',
derivBlock
  ? `${dg(/<transactionCode>([^<]+)</)} ${Number(dg(/<transactionShares>\s*<value>([^<]+)</)).toLocaleString()} ${dg(/<transactionAcquiredDisposedCode>\s*<value>([^<]+)</)}`
  : 'no derivative block');
ok(dg(/<underlyingSecurityTitle>\s*<value>([^<]+)</) === 'Common Stock, $1.00 par value',
  'SEC: the Class B leg converts INTO common stock',
  dg(/<underlyingSecurityTitle>\s*<value>([^<]+)</) || 'missing');
ok(Number(dg(/<sharesOwnedFollowingTransaction>\s*<value>([^<]+)</)) === 52_612_012,
  'SEC: Class B shares still held after the conversion',
  Number(dg(/<sharesOwnedFollowingTransaction>\s*<value>([^<]+)</) || 0).toLocaleString());

// The LAST reported common balance before the conversion — newest line of the newest prior filing.
const [before] = await sql`select shares_owned_after::bigint bal, to_char(transaction_date,'YYYY-MM-DD') d
  from insider_trades
 where ticker='HSY' and owner_cik=${OWNER} and security_title ilike 'Common Stock%'
   and transaction_code='S' and transaction_date < '2026-12-14'
 order by transaction_date desc, id desc limit 1`;
ok(Number(before.bal) === 176_119, 'common balance reported immediately before the conversion',
  `${Number(before.bal).toLocaleString()} on ${before.d}`);
ok(Number(common?.after) === 2_176_119, 'common balance reported on the conversion line',
  Number(common?.after ?? 0).toLocaleString());
ok(Number(before.bal) + 2_000_000 === Number(common?.after),
  'before + 2,000,000 == after, exactly',
  `${Number(before.bal).toLocaleString()} + 2,000,000 = ${(Number(before.bal) + 2_000_000).toLocaleString()}`);

const after = await sql`select to_char(transaction_date,'YYYY-MM-DD') d, sum(shares)::bigint sh
  from insider_trades
 where ticker='HSY' and owner_cik=${OWNER} and security_title ilike 'Common Stock%'
   and transaction_code='S' and transaction_date >= '2026-12-14'
 group by 1 order by 1`;
const sizes = [...new Set(after.map((r) => String(r.sh)))];
ok(after.length >= 1 && sizes.length === 1 && Number(sizes[0]) === 10_000,
  'every sale date since the conversion still totals exactly 10,000',
  after.map((r) => `${r.d}:${Number(r.sh).toLocaleString()}`).join('  '));

console.log(`  NOTE  our database stored ${legs.length} of the filing's 2 legs. The derivative leg is absent:`);
console.log("        /api/refresh's inline parser drops derivative rows. The reconciler CANNOT heal");
console.log('        this, because the submission IS held — the same "present but incomplete" shape as');
console.log('        the codes=P,S days. Fix: route the refresh path through lib/form4.mjs.');

const runway = Number(before.bal) / 10_000;
console.log(`\n  sessions of capacity left before the conversion : ${runway.toFixed(1)}`);
console.log(`  sessions of capacity the conversion added      : ${(2_000_000 / 10_000).toFixed(0)}`);

console.log(fails === 0 ? `
All checks passed. The post MAY say: the trust's reported common-stock balance had fallen to
176,119 shares by 11 December — about ${runway.toFixed(0)} sessions at its own 10,000-a-day rate — and that on
14 December it converted 2,000,000 Class B shares into common, share for share, taking the reported
balance to 2,176,119 and resuming 10,000-a-day selling the same day. It MAY state
2,000,000 / 10,000 = 200 sessions AS ARITHMETIC.

It may NOT call that a forecast, a plan, or evidence of intent, and may NOT draw any conclusion
about Hershey stock. The trust has disclosed no future volume and the 10b5-1 box is not one.
` : `\n${fails} CHECK(S) FAILED — do not publish the conversion story.\n`);
process.exitCode = fails ? 1 : 0;
