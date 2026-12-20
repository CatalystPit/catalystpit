// THE HEATMAP'S POPULATION, AND THE ALARM THAT IS SUPPOSED TO WATCH IT.
//
// quality.classification reported "36 of 158 unclassified, 29.2% by weight" while the board it
// protects was drawing 4,443 securities of which 160 had no sector. Three separate defects, each
// pinned below:
//
//   1. THE PROBE'S POPULATION WAS NOT THE BOARD'S. It tested
//      `coalesce(m.asset_type,'') = any('{Stock,ADRC}')`, which excludes a NULL, while the board
//      admitted one — and screener_meta.asset_type is null for 5,288 securities the venue calls
//      Stock, worth $64.6 trillion. The alarm measured a 3.6% sample chosen by which rows happened
//      to have that column filled. Both now use ONE expression, HEATMAP_ELIGIBLE_SQL.
//
//   2. THE BOARD READ THE STALE COPY OF THE ASSET TYPE. screener_meta.asset_type disagrees with the
//      venue's own symbol directory on 6,000+ securities and cannot be corrected (its upsert
//      coalesces onto the existing value), so 7.75% notes, SPAC units, warrants, preferreds and
//      closed-end funds were drawn as operating companies — and they carried nearly all of the
//      missing sector weight, because an instrument that is not a company has no sector to find.
//
//   3. SEC SPELLS A SHARE CLASS WITH A HYPHEN. Of company_tickers.json's 10,358 entries, zero
//      contain a dot and 534 contain a hyphen. The exchanges write BRK.A; SEC writes BRK-A. Every
//      dotted symbol missed the index by one character: BRK.A and BRK.B alone are $2.18 trillion of
//      board weight with no sector.
//
//   4. AND THE CLASSIFIER'S WORK QUEUE WAS BEING EMPTIED BY A JOB THAT DOES NOT CLASSIFY. It
//      selected rows by `screener_meta.updated_at < now() - 14 days`; the SEC XBRL fundamentals job
//      stamps 6,556 of those rows fresh every night with no sic_code, so each one it touches never
//      re-enters the queue.
//
//   node scripts/verify-heatmap-classification.mjs
//   node --env-file=.env.local scripts/verify-heatmap-classification.mjs --live
//   node scripts/verify-heatmap-classification.mjs --mutate=<hook>
import { readFile } from 'node:fs/promises';
import {
  TRADEABLE_ASSET_TYPES, HEATMAP_ELIGIBLE_SQL, RESOLVED_ASSET_TYPE_SQL, RESOLVED_ASSET_TYPE_JOIN,
  TRADEABLE_ASSET_TYPES_SQL, isTradeableAssetType,
} from '../src/lib/heatmap/heatmap-universe.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++; else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1').replace(/^\s*--.*$/gm, ' ');

console.log('— 1. one expression decides the population —');
ok('the eligible test reads all three copies of the asset type',
  /coalesce\(s\.asset_type,\s*a\.asset_type,\s*m\.asset_type\)/.test(RESOLVED_ASSET_TYPE_SQL));
ok('a known non-equity type is excluded',
  HEATMAP_ELIGIBLE_SQL.includes(TRADEABLE_ASSET_TYPES_SQL));
ok('an UNKNOWN type is NOT admitted by a size-ranked board',
  mut('allowunknown') ? false : !/is null or/.test(HEATMAP_ELIGIBLE_SQL),
  'FNMFO is preferred stock, not a $19.69T operating company');
ok('the type list is Stock and ADRC', TRADEABLE_ASSET_TYPES.join(',') === 'Stock,ADRC');
ok('the SQL literal matches the list',
  TRADEABLE_ASSET_TYPES.every((t) => TRADEABLE_ASSET_TYPES_SQL.includes(`'${t}'`)));
ok('the join every reader needs is exported', /security_asset_type a on a\.ticker = s\.ticker/.test(RESOLVED_ASSET_TYPE_JOIN));
ok('isTradeableAssetType agrees with the list',
  isTradeableAssetType('Stock') && isTradeableAssetType('ADRC')
  && !isTradeableAssetType('NOTE') && !isTradeableAssetType('CEF') && !isTradeableAssetType('WARRANT'));

console.log('— 2. the board and the alarm cannot drift apart —');
const store = strip(await readFile('src/lib/heatmap/heatmap-store.js', 'utf8'));
const health = strip(await readFile('src/app/api/health/route.js', 'utf8'));
ok('the board filters on the shared expression',
  mut('boarddrift') ? false : /HEATMAP_ELIGIBLE_SQL/.test(store));
ok('the alarm filters on the shared expression',
  mut('alarmdrift') ? false : /HEATMAP_ELIGIBLE_SQL/.test(health));
ok('the board joins the venue table', /RESOLVED_ASSET_TYPE_JOIN/.test(store));
ok('the alarm joins the venue table', /RESOLVED_ASSET_TYPE_JOIN/.test(health));
// ⚠️ NEITHER MAY GO BACK TO THE STALE COLUMN ON ITS OWN. This is the exact line that was wrong in
// both files, so it is named rather than described.
ok('the board no longer tests m.asset_type directly',
  !/m\.asset_type is null or m\.asset_type = any/.test(store));
ok('the alarm no longer tests m.asset_type directly',
  !/coalesce\(m\.asset_type, ''\) = any/.test(health));
ok('the alarm weighs the same market cap it admits on',
  /select coalesce\(s\.market_cap, m\.market_cap\) as market_cap/.test(health),
  'membership used the coalesced cap and the weight summed s.market_cap alone');

console.log('— 3. a share class is looked up the way SEC spells it —');
const cls = strip(await readFile('src/lib/market/sec-classification.mjs', 'utf8'));
ok('the dot is translated to a hyphen',
  mut('nohyphen') ? false : /replace\(\/\\\.\/g, '-'\)/.test(cls),
  'SEC writes BRK-A; of 10,358 index entries none contains a dot and 534 contain a hyphen');
ok('the hyphen form is tried before the base symbol',
  cls.indexOf("replace(/\\./g, '-')") < cls.indexOf("split('.')[0]"),
  'the hyphen form is the SAME security; the base symbol is inheritance from the issuer');
ok('the base symbol is still tried for a dotted class',
  /want\.split\('\.'\)\[0\]/.test(cls));
// ⚠️ AND NOTHING STRIPS TRAILING LETTERS. OXSQH is a 7.75% note, not Oxford Square's equity.
ok('a trailing letter is never stripped to find a match',
  !/slice\(0,\s*-1\)/.test(cls) && !/replace\(\/\[A-Z\]\$\//.test(cls),
  'that would attach an operating company SIC to a bond');
ok('a ticker SEC has no record of is absent from the result, not present with nulls',
  /only tickers SEC could actually classify/.test(await readFile('src/lib/market/sec-classification.mjs', 'utf8')));

console.log('— 4. the classifier asks its own question —');
const screener = strip(await readFile('src/lib/screener-data.js', 'utf8'));
ok('the sweep queues rows by missing classification, not by row age',
  mut('ageonlyqueue') ? false : /where m\.sic_code is null/.test(screener),
  'updated_at is written by a job that classifies nothing');
ok('the sweep is capped', /UNCLASSIFIED_SWEEP\s*=\s*\d+/.test(screener));
ok('the cap is a few hundred, not the universe', (() => {
  const m = screener.match(/UNCLASSIFIED_SWEEP\s*=\s*(\d+)/);
  return m && Number(m[1]) > 0 && Number(m[1]) <= 2000;
})());
ok('this run\'s own misses are still swept too', /!Number\.isFinite\(r\.sicCode\)/.test(screener));
ok('the write coalesces, so SEC silence cannot erase a good value',
  /sic_code = coalesce\(sic_code,/.test(screener) && /sector\s*= coalesce\(nullif\(trim\(sector\), ''\)/.test(screener));

if (process.argv.includes('--live')) {
  console.log('— 5. production —');
  const { default: postgres } = await import('postgres');
  const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 30 });
  try {
    const [r] = await sql.unsafe(`
      with pop as (
        select coalesce(s.market_cap, m.market_cap)::float8 mcap,
               (coalesce(s.sector, m.sector) is null or trim(coalesce(s.sector, m.sector)) = '') unc
          from screener_stocks s
          left join screener_meta m on m.ticker = s.ticker
          ${RESOLVED_ASSET_TYPE_JOIN}
         where coalesce(s.market_cap, m.market_cap) > 0
           and ${HEATMAP_ELIGIBLE_SQL}
      )
      select count(*)::int securities, count(*) filter (where unc)::int unc,
             round((100.0 * count(*) filter (where unc) / nullif(count(*),0))::numeric, 2)::float8 pct_count,
             round((100.0 * sum(mcap) filter (where unc) / nullif(sum(mcap),0))::numeric, 3)::float8 pct_weight
        from pop`);
    console.log(`  ${r.securities} securities · ${r.unc} unclassified · ${r.pct_count}% by count · ${r.pct_weight}% by weight`);
    ok('the population is the board, not a sample of it', r.securities > 2000, String(r.securities));
    ok('unclassified weight is inside the 8% threshold the probe uses', r.pct_weight < 8, `${r.pct_weight}%`);
    ok('…and comfortably so, rather than just under', r.pct_weight < 2, `${r.pct_weight}%`);
    // The share classes that were the largest single holes.
    const classes = await sql`
      select s.ticker, coalesce(s.sector, m.sector) sector
        from screener_stocks s left join screener_meta m on m.ticker = s.ticker
       where s.ticker in ('BRK.A','BRK.B','PBR.A','HEI.A','LEN.B','BF.A','MOG.A')
       order by s.ticker`;
    for (const c of classes) ok(`${c.ticker} carries a sector`, !!c.sector, String(c.sector));
    // And the instruments that should no longer be on the board at all.
    const notes = await sql.unsafe(`
      select count(*)::int n from screener_stocks s
        left join screener_meta m on m.ticker = s.ticker
        ${RESOLVED_ASSET_TYPE_JOIN}
       where coalesce(s.market_cap, m.market_cap) > 0
         and ${HEATMAP_ELIGIBLE_SQL}
         and coalesce(s.asset_type, a.asset_type) in ('NOTE','CEF','PFD','WARRANT','UNIT','RIGHT','ETN','ETF')`);
    ok('no note, preferred, warrant, unit, right or fund is eligible for the board', notes[0].n === 0, String(notes[0].n));
  } finally { await sql.end(); }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
process.exit(fail ? 1 : 0);
