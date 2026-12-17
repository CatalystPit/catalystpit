// scripts/verify-repair-safety.mjs
//
// The gate that must pass before repair-form4-day.mjs is allowed to run over a range of days.
//
//   node --env-file=.env.local scripts/verify-repair-safety.mjs --day=2026-07-20
//
// It snapshots the state a repair must not disturb, runs the repair for ONE day, runs it a SECOND
// time, and then asserts the nine conditions below. Everything it checks was a real defect in the
// 2026-11-23 repair or a near miss caught during it:
//
//   1  the acceptance-timestamp conversion is right in both DST zones
//   2  the script still supplies inserted_at and still takes LEAST on conflict  (static)
//   3  every row the repair wrote carries a recovered_at and this run's recovery_source
//   4  no recovered row's inserted_at is later than the end of its filing day
//      → the Free/Pro freshness gate sees a three-week-old filing as three weeks old
//   5  no recovered row would be picked up by the insider-alerts watermark query
//      → no "New insider activity" email for a filing that has been public for weeks
//   6  insider_ingest_state is byte-identical to the snapshot      (the 3-year cursor)
//   7  insider_history_meta is byte-identical to the snapshot      (complete flag + the note)
//   8  the second run writes ZERO rows and creates ZERO duplicate unique keys
//   9  every 4/A in the day has its originals marked superseded, and no row is both
//
// ⚠️ 4 AND 5 ARE THE SAME DEFECT SEEN BY TWO READERS. A row stamped now() is simultaneously too
// new for Free to see and new enough to email about. Fixing one and not the other fixes nothing.

import { neon } from '@neondatabase/serverless';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseAcceptanceDatetime, etToUtc, filingDayFallback, zoneOffsetMs } from '../src/lib/sec-acceptance.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=').slice(1).join('=');
const DAY = arg('day', '');
if (!/^\d{4}-\d{2}-\d{2}$/.test(DAY)) { console.error('need --day=YYYY-MM-DD'); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);

let failures = 0, checks = 0;
const ok = (cond, name, detail = '') => {
  checks++; if (!cond) failures++;
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n          ${detail}` : ''}`);
};
const head = (s) => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 70 - s.length))}`);

// ── 1. the timestamp conversion, both zones and both DST boundaries ─────────
head('1. acceptance timestamp');
ok(parseAcceptanceDatetime('<ACCEPTANCE-DATETIME>20261123160119').toISOString() === '2026-11-23T21:01:19.000Z',
  'EST stamp converts at UTC-5', '2026-11-23 16:01:19 ET -> 21:01:19Z');
ok(parseAcceptanceDatetime('<ACCEPTANCE-DATETIME>20260720160119').toISOString() === '2026-07-20T20:01:19.000Z',
  'EDT stamp converts at UTC-4', '2026-07-20 16:01:19 ET -> 20:01:19Z');
ok(zoneOffsetMs(Date.UTC(2026, 6, 20, 20)) === -4 * 3600000 && zoneOffsetMs(Date.UTC(2026, 10, 23, 21)) === -5 * 3600000,
  'the offset is resolved per instant, not fixed');
ok(etToUtc(2026, 3, 8, 3, 0, 0).toISOString() === '2026-03-08T07:00:00.000Z', 'spring-forward hour resolves');
ok(parseAcceptanceDatetime('<SEC-DOCUMENT>x : 20261123') === null
  && parseAcceptanceDatetime('<ACCEPTANCE-DATETIME>20261923160119') === null,
  'a missing or impossible stamp returns null, never a default');
ok(filingDayFallback(DAY) instanceof Date, 'the fallback is defined for this day');

// ── 2. the insert still carries the rule (static read of the script) ────────
head('2. the repair script still supplies the timestamp');
const src = readFileSync(new URL('./repair-form4-day.mjs', import.meta.url), 'utf8');
ok(/'inserted_at','recovered_at','recovery_source'/.test(src), 'inserted_at is in the INSERT column list');
ok(/inserted_at\s*=\s*LEAST\(insider_trades\.inserted_at,\s*EXCLUDED\.inserted_at\)/.test(src),
  'ON CONFLICT takes the EARLIER inserted_at', 'later would hide a row or re-fire an alert');
ok(!/recovered_at\s*=\s*COALESCE/.test(src), 'ON CONFLICT does not stamp recovered_at on a pre-existing row');
ok(/disseminatedAt/.test(src) && /parseAcceptanceDatetime/.test(src), 'the row carries the parsed acceptance instant');

// ── snapshot what must not move ─────────────────────────────────────────────
const snap = async () => ({
  ingest: JSON.stringify(await sql`select * from insider_ingest_state order by job`),
  meta: JSON.stringify(await sql`select * from insider_history_meta order by id`),
});
const before = await snap();

// ── run the repair, then run it again ──────────────────────────────────────
const run = (label) => {
  head(label);
  const r = spawnSync(process.execPath, ['--env-file=.env.local', 'scripts/repair-form4-day.mjs', `--day=${DAY}`],
    { encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  console.log(out.split('\n').filter((l) => l.trim()).map((l) => `  │ ${l}`).join('\n'));
  return { out, code: r.status };
};
const first = run(`running the repair for ${DAY}`);
ok(first.code === 0, 'the repair exited clean');
const second = run(`re-running the SAME day — must be a no-op`);

const after = await snap();

// ── 3-5. what the repaired rows look like to every reader ──────────────────
head('3-5. how the recovered rows read to the freshness gate and the alert cron');
const [m] = await sql`
  select count(*)::int rows,
         count(*) filter (where recovered_at is null)::int no_audit,
         count(distinct recovery_source)::int sources,
         min(inserted_at) min_ins, max(inserted_at) max_ins, max(recovered_at) rec
  from insider_trades where recovery_source = ${'repair-form4-day:' + DAY}`;
console.log(`  (${m.rows} rows carry recovery_source=repair-form4-day:${DAY})`);
if (m.rows > 0) {
  ok(m.no_audit === 0, 'every recovered row has a recovered_at', `${m.no_audit} without one`);
  ok(m.sources === 1, 'all carry exactly this run\'s recovery_source');
  // End of the filing day in Eastern. A row disseminated on DAY cannot legitimately be stamped later.
  const dayEnd = etToUtc(+DAY.slice(0, 4), +DAY.slice(5, 7), +DAY.slice(8, 10), 23, 59, 59);
  ok(new Date(m.max_ins) <= dayEnd, 'no recovered row is stamped after its own filing day',
    `latest inserted_at ${new Date(m.max_ins).toISOString()} vs day end ${dayEnd.toISOString()}`);
  ok(new Date(m.rec) > dayEnd, 'recovered_at IS the real write time, and is later than the filing day',
    `recovered_at ${new Date(m.rec).toISOString()}`);
  // The exact predicate the alert cron runs, against the live watermark.
  let watermark = null;
  try {
    const r = await fetch('https://powerful-grouper-86116.upstash.io/get/catalystpit%3Aalerts%3Ainsider_watermark',
      { headers: { Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}` } });
    watermark = (await r.json())?.result ?? null;
  } catch { /* reported below */ }
  if (watermark) {
    const [{ n }] = await sql.query(
      `select count(*)::int n from insider_trades
        where recovery_source = $1 and inserted_at > $2::timestamptz
          and transaction_code in ('P','S') and is_derivative = false`, [`repair-form4-day:${DAY}`, watermark]);
    ok(n === 0, 'the insider-alerts query matches none of these rows',
      `watermark ${watermark}; ${n} row(s) would have been emailed`);
  } else {
    ok(false, 'could not read the live alert watermark from KV — verify by hand before proceeding');
  }
} else {
  console.log('  (nothing was missing for this day — conditions 3-5 are vacuous here)');
}

// ── 6-7. the state a repair must never write ───────────────────────────────
head('6-7. the state this repair must not touch');
ok(before.ingest === after.ingest, 'insider_ingest_state is unchanged', 'the completed 3-year cursor');
ok(before.meta === after.meta, 'insider_history_meta is unchanged', 'the complete flag and the coverage note');

// ── 8. idempotency ─────────────────────────────────────────────────────────
head('8. safe to re-run');
const wrote = Number((second.out.match(/rows written\s*:\s*(\d+)/) || [])[1] ?? -1);
ok(wrote === 0, 'the second run wrote 0 rows', `reported ${wrote}`);
// ⚠️ shares_owned_after IS PART OF THE UNIQUE KEY AND MUST BE IN THIS GROUP BY. Leaving it out
// reported 5 "duplicates" on 2026-11-23 that were nothing of the kind — a filing gifting the same
// 20,000 shares twice on one date, with different holdings after, is two reportable lines.
const dupes = await sql`
  select accession, transaction_date, transaction_code, security_title,
         shares, price_per_share, shares_owned_after, count(*)::int n
    from insider_trades where filing_date = ${DAY}::date
   group by accession, transaction_date, transaction_code, security_title,
            shares, price_per_share, shares_owned_after
  having count(*) > 1`;
ok(dupes.length === 0, 'no duplicate transaction keys on this filing day', `${dupes.length} duplicated key(s)`);

// ── 9. amendments ──────────────────────────────────────────────────────────
head('9. amendment supersession');
const [a] = await sql`
  select count(*) filter (where is_amendment)::int amendments,
         count(*) filter (where superseded_by is not null)::int superseded,
         count(*) filter (where is_amendment and superseded_by is not null)::int both
  from insider_trades where filing_date = ${DAY}::date`;
console.log(`  (${a.amendments} amendment rows, ${a.superseded} superseded rows on this day)`);
// ⚠️ A 4/A MAY ITSELF BE AMENDED, SO "BOTH" IS NOT THE DEFECT. This asserted that no row is both
// an amendment and superseded, and it failed on correct data: ALZN filed 0001214659-26-011110 and
// 0001214659-26-011111, both Form 4/A for period 2026-04-14, accepted two seconds apart on
// 2026-08-31 — confirmed against the EDGAR filing index, not inferred. The later one restates the
// earlier, the production lineage path recorded exactly that, and the row carries no
// recovery_source, so no repair invented it. Sitewide, 11 amendment submissions are superseded.
//
// The real defect is the IMPOSSIBLE DIRECTION: superseded by something filed before it, which no
// amendment can do. Ordered by (filing_date, accession) because a same-day chain is resolved by
// accession sequence, which is exactly the ALZN case above.
const backwards = await sql`
  select a2.accession, a2.superseded_by from insider_trades a2
    join insider_trades b2 on b2.accession = a2.superseded_by
   where a2.filing_date = ${DAY}::date and a2.is_amendment and a2.superseded_by is not null
     and (b2.filing_date, b2.accession) <= (a2.filing_date, a2.accession)
   group by 1, 2`;
ok(backwards.length === 0, 'no amendment is superseded by an earlier filing',
  backwards.length ? backwards.map((r) => `${r.accession} <- ${r.superseded_by}`).join(', ')
    : `${a.both} amendment row(s) superseded, all by a strictly later filing`);
const orphan = await sql`
  select distinct t.accession from insider_trades t
   where t.filing_date = ${DAY}::date and t.is_amendment and t.issuer_cik is not null
     and t.owner_cik is not null and t.period_of_report is not null
     and exists (select 1 from insider_trades o
                  where o.issuer_cik = t.issuer_cik and o.owner_cik = t.owner_cik
                    and o.period_of_report = t.period_of_report
                    and o.is_amendment = false and o.superseded_by is null)`;
ok(orphan.length === 0, 'every amendment\'s original is marked superseded',
  orphan.length ? `unsuperseded originals behind: ${orphan.map((r) => r.accession).join(', ')}` : '');

console.log(`\n${failures ? `✗ ${failures} of ${checks} checks FAILED — do not run the range` : `✓ all ${checks} checks passed`}`);
process.exit(failures ? 1 : 0);
