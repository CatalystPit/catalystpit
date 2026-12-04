// ARE TWO TICKER SPELLINGS THE SAME SECURITY, OR TWO DIFFERENT ONES? — READ ONLY.
//
// /ticker/BRK.B and /ticker/BRK-B were both HTTP 200, both self-canonical, both indexable, both
// titled "BERKSHIRE HATHAWAY INC", and their research was split by which ingest wrote it. Before
// anything could be consolidated, redirected or dropped from the sitemap, every pair had to be
// classified — and the classification must not come from the spelling.
//
// ⚠️ THE HYPHEN IS NOT A SHARE CLASS AND CIK IS NOT A SECURITY.
//
//   - ANG-PD, ATH-PA, BHR-PD, CDR-PB, ICR-PA and CFTR-PRA are PREFERRED series; KCA-UN is units;
//     ACHR.WS is warrants; GAB.RT is rights. Normalising every hyphen to a dot would merge a
//     preferred line into its common stock: a different security with a different price, a
//     different dividend and a different claim on the company.
//   - CIK identifies the ISSUER. BRK.A and BRK.B share CIK 1067983 and are not the same thing.
//
// So three independent authorities have to agree, and a pair that cannot satisfy them is reported
// UNPROVEN rather than rounded to an answer:
//
//   1. the official exchange symbol directory (security_asset_type, nasdaqtrader:symdir)
//   2. CUSIP, the security-level identifier (cusip_map)
//   3. price agreement on overlapping sessions — which can only REFUTE an alias, never prove one
//
// Run:    node --env-file=.env.local scripts/audit-share-class-aliases.mjs
// Check:  node --env-file=.env.local scripts/audit-share-class-aliases.mjs --check
//         (re-derives from the database and exits non-zero if src/lib/ticker-alias.mjs disagrees)
//
// ⚠️ `node --env-file`, NOT `set -a; . ./.env.local`. The connection string ends in
// "...&channel_binding=require"; bash reads the unquoted `&` as a control operator, backgrounds
// the assignment and leaves DATABASE_URL EMPTY — which reads as "no database access" and is not.

import { neon } from '@neondatabase/serverless';
import { ALIAS_GROUPS, UNPROVEN_PAIRS } from '../src/lib/ticker-alias.mjs';

const CHECK = process.argv.includes('--check');
const sql = neon(process.env.DATABASE_URL);
const q = async (text, params = []) => {
  const r = await sql.query(text, params);
  return Array.isArray(r) ? r : (r?.rows ?? []);
};
const one = async (text, params) => (await q(text, params))[0] || {};
const pad = (s, n) => String(s ?? '—').padEnd(n).slice(0, n);

const SYM_UNION = `
  with a as (
    select ticker from security_identity
    union select ticker from screener_stocks
    union select ticker from ticker_daily_candles
  ) select distinct ticker from a where ticker is not null`;

const held = new Set((await q(SYM_UNION)).map((r) => r.ticker));
const pairs = []; const seen = new Set();
for (const t of held) {
  if (!/[.-]/.test(t)) continue;
  const alt = t.includes('.') ? t.replace(/\./g, '-') : t.replace(/-/g, '.');
  if (alt === t || !held.has(alt)) continue;
  const key = [t, alt].sort().join('|');
  if (seen.has(key)) continue;
  seen.add(key);
  pairs.push([t, alt].sort());
}
if (!CHECK) console.log(`${held.size} symbols held; ${pairs.length} exist under BOTH spellings\n`);

const facts = async (t) => ({
  sym: t,
  dir: await one('select asset_type, evidence, venue from security_asset_type where ticker = $1', [t]),
  cusips: (await q('select cusip from cusip_map where ticker = $1 order by cusip', [t])).map((r) => r.cusip),
  name: (await one('select name from security_identity where ticker = $1', [t])).name ?? null,
  candles: (await one('select count(*)::int n from ticker_daily_candles where ticker = $1', [t])).n,
});

/**
 * ⚠️ CONSERVATIVE BY CONSTRUCTION. ALIAS requires positive evidence from the exchange directory
 * AND a CUSIP on exactly one side; everything else is DISTINCT or UNPROVEN. The cost of a false
 * DISTINCT is a duplicate URL surviving. The cost of a false ALIAS is one security's facts
 * published under another's name. Those are not comparable, so absence of contrary evidence is
 * never read as evidence.
 */
async function classify(a, b) {
  const listed = [a, b].filter((x) => x.dir.asset_type && x.cusips.length);
  const unlisted = [a, b].filter((x) => !x.dir.asset_type && !x.cusips.length);

  if (listed.length === 2) {
    const shared = a.cusips.filter((c) => b.cusips.includes(c));
    return shared.length
      ? { verdict: 'ALIAS', canonical: a.sym, basis: `both listed, same CUSIP ${shared.join(',')}` }
      : { verdict: 'DISTINCT', basis: `both listed, different CUSIPs ${a.cusips} vs ${b.cusips}` };
  }
  if (listed.length === 1 && unlisted.length === 1) {
    const L = listed[0], U = unlisted[0];
    // Price can refute, never establish. Only checked where both carry history.
    if (L.candles && U.candles) {
      const r = await one(`
        select count(*)::int overlap,
               sum(case when x.close is distinct from y.close then 1 else 0 end)::int disagree
          from ticker_daily_candles x
          join ticker_daily_candles y on y.ticker = $2 and y.date = x.date
         where x.ticker = $1`, [L.sym, U.sym]);
      if (r.overlap > 0 && r.disagree > 0) {
        return { verdict: 'DISTINCT', basis: `${r.disagree} of ${r.overlap} overlapping closes disagree` };
      }
      return {
        verdict: 'ALIAS', canonical: L.sym,
        basis: `${L.sym} is listed (CUSIP ${L.cusips[0]}); ${U.sym} is in no symbol directory and has no CUSIP; `
          + `${r.overlap} overlapping sessions, ${r.disagree} disagreeing closes`,
      };
    }
    return {
      verdict: 'ALIAS', canonical: L.sym,
      basis: `${L.sym} is listed (CUSIP ${L.cusips[0]}); ${U.sym} is in no symbol directory and has no CUSIP; `
        + 'no overlapping price history to cross-check',
    };
  }
  return {
    verdict: 'UNPROVEN',
    basis: 'in no symbol directory under either spelling, no CUSIP on either side'
      + (a.candles || b.candles ? '' : ', and no price history to compare'),
  };
}

const results = [];
for (const [x, y] of pairs) {
  const [a, b] = await Promise.all([facts(x), facts(y)]);
  results.push({ a, b, ...(await classify(a, b)) });
}

if (!CHECK) {
  for (const r of results) {
    console.log(`${r.verdict.padEnd(9)} ${r.a.sym} / ${r.b.sym}`
      + (r.canonical ? `   canonical: ${r.canonical}` : ''));
    console.log(`          ${r.basis}`);
    for (const s of [r.a, r.b]) {
      console.log(`          ${pad(s.sym, 9)} dir=${pad(s.dir.asset_type, 6)} cusip=${pad(s.cusips.join(',') || 'none', 12)}`
        + ` candles=${String(s.candles).padStart(5)}  ${s.dir.evidence || '(not in symbol directory)'}`);
    }
    console.log('');
  }
  const tally = results.reduce((m, r) => ({ ...m, [r.verdict]: (m[r.verdict] || 0) + 1 }), {});
  console.log('— verdicts —');
  for (const [k, v] of Object.entries(tally)) console.log(`  ${k.padEnd(9)} ${v}`);
}

// ── --check: the committed table must equal what the database says today ───────────────────────
const derived = new Map();
for (const r of results) {
  if (r.verdict !== 'ALIAS') continue;
  const alias = r.a.sym === r.canonical ? r.b.sym : r.a.sym;
  derived.set(r.canonical, alias);
}
const committed = new Map(Object.entries(ALIAS_GROUPS).map(([c, g]) => [c, g.aliases[0]]));

let bad = 0;
const say = (m) => { bad++; console.error(`  ${m}`); };
for (const [c, a] of derived) {
  if (!committed.has(c)) say(`MISSING from ticker-alias.mjs: ${c} <- ${a}`);
  else if (committed.get(c) !== a) say(`DISAGREES: ${c} committed alias ${committed.get(c)}, derived ${a}`);
}
for (const [c, a] of committed) {
  if (!derived.has(c)) say(`STALE in ticker-alias.mjs: ${c} <- ${a} is no longer derivable`);
}
for (const [c, g] of Object.entries(ALIAS_GROUPS)) {
  const live = (await one('select cusip from cusip_map where ticker = $1 order by cusip', [c])).cusip;
  if (live && live !== g.cusip) say(`CUSIP MOVED: ${c} committed ${g.cusip}, database ${live}`);
}
const derivedUnproven = results.filter((r) => r.verdict === 'UNPROVEN')
  .map((r) => [r.a.sym, r.b.sym].sort().join('|')).sort();
const committedUnproven = UNPROVEN_PAIRS.map((p) => [...p.symbols].sort().join('|')).sort();
if (JSON.stringify(derivedUnproven) !== JSON.stringify(committedUnproven)) {
  say(`UNPROVEN set changed: derived ${JSON.stringify(derivedUnproven)}, committed ${JSON.stringify(committedUnproven)}`);
}

console.log(bad === 0
  ? `\nticker-alias.mjs matches the database: ${derived.size} aliases, ${derivedUnproven.length} unproven.`
  : `\n${bad} disagreement(s) between ticker-alias.mjs and the database.`);
process.exitCode = bad === 0 ? 0 : 1;
