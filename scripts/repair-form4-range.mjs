// scripts/repair-form4-range.mjs
//
// Repair a RANGE of deficient Form 4 days, one day at a time, and verify each one against the SEC
// originals as it goes.
//
//   node --env-file=.env.local scripts/repair-form4-range.mjs \
//        --ranges=2026-07-20:2026-08-05,2026-08-24:2026-08-31 [--n=6] [--dry-run]
//
// ── ⚠️ SEQUENTIAL, AND THAT IS THE POINT ────────────────────────────────────
//
// SEC Fair Access measures a SUSTAINED request rate across a client, not per process. Two days
// repairing in parallel is 16 rps from one User-Agent, which is how an IP gets blocked. Each day
// is spawned as its own child and awaited; repair-form4-day.mjs paces itself at 8 rps inside that.
//
// Each day also gets its own process for a second reason: a day that throws — a bad index, a
// parser fault on one filing, a dropped connection — must not take the remaining days with it.
// A failed day is recorded as failed, and the range continues.
//
// ── ⚠️ A SKIPPED DAY IS NOT A FAILED DAY ────────────────────────────────────
//
// EDGAR publishes no daily index for weekends or market holidays. The repair exits non-zero on
// those with "published no Form 4 index", which is the correct answer to "repair this Saturday".
// The runner classifies that as SKIP so the summary counts only real filing days.
//
// Writes the per-day table the owner asked for to docs/form4-range-repair-<stamp>.md, including
// the columns a coverage claim needs to be honest: submissions EDGAR disseminated, how many we
// already held, how many this run recovered, rows written, amendments reconciled, rejected and
// quarantined submissions, and — separately — remaining gaps split into EXPLAINED and
// UNEXPLAINED. 100% is not claimed for a day whose stragglers carry no usable identifier.

import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=').slice(1).join('=');
const RANGES = arg('ranges', '');
const N = arg('n', '6');
const DRY = process.argv.includes('--dry-run');
// Passed straight through: re-fetch submissions we already hold whose stored rows are ALL
// open-market, which is the codes=P,S backfill signature. See repair-form4-day.mjs.
const REFETCH_HELD = process.argv.includes('--refetch-held');

function daysOf(spec) {
  const out = [];
  for (const part of spec.split(',').filter(Boolean)) {
    const [a, b] = part.split(':');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a)) { console.error(`bad range ${part}`); process.exit(1); }
    for (let t = Date.parse(`${a}T00:00:00Z`), end = Date.parse(`${(b || a)}T00:00:00Z`); t <= end; t += 86400000) {
      const d = new Date(t);
      if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;   // EDGAR has no weekend index
      out.push(d.toISOString().slice(0, 10));
    }
  }
  return out;
}
const DAYS = daysOf(RANGES);
if (!DAYS.length) { console.error('need --ranges=YYYY-MM-DD:YYYY-MM-DD[,…]'); process.exit(1); }

const num = (re, s, d = null) => { const m = s.match(re); return m ? Number(m[1]) : d; };
const sh = (script, args) => {
  const r = spawnSync(process.execPath, ['--env-file=.env.local', `scripts/${script}`, ...args],
    { encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
  return { out: (r.stdout || '') + (r.stderr || ''), code: r.status };
};

console.log(`Repairing ${DAYS.length} filing day(s)${DRY ? '  — DRY RUN' : ''}\n${DAYS.join('  ')}\n`);

const rows = [];
for (let i = 0; i < DAYS.length; i++) {
  const day = DAYS[i];
  process.stdout.write(`[${String(i + 1).padStart(2)}/${DAYS.length}] ${day}  repairing … `);
  const rep = sh('repair-form4-day.mjs', [`--day=${day}`, ...(DRY ? ['--dry-run'] : []),
    ...(REFETCH_HELD ? ['--refetch-held'] : [])]);

  if (/published no Form 4 index/.test(rep.out)) {
    console.log('SKIP (no EDGAR index — not a filing day)');
    rows.push({ day, status: 'SKIP' });
    continue;
  }
  const r = {
    day,
    status: rep.code === 0 ? 'OK' : 'FAILED',
    edgar: num(/→ (\d+) distinct submissions/, rep.out),
    held: num(/already held\s*:\s*(\d+)/, rep.out),
    fetched: num(/filings fetched\s*:\s*(\d+)/, rep.out),
    written: num(/rows written\s*:\s*(\d+)/, rep.out),
    enriched: num(/existing rows enriched\s*:\s*(\d+)/, rep.out),
    quarantined: num(/quarantined\s*:\s*(\d+)/, rep.out),
    rejected: num(/rejected, no usable ticker\s*:\s*(\d+)/, rep.out),
    amendments: num(/amendments (\d+)/, rep.out),
    superseded: num(/originals marked superseded (\d+)/, rep.out),
    stampFallback: num(/acceptance stamp\s*:\s*\d+ of \d+\s*⚠️ (\d+) fell back/, rep.out, 0),
    coverage: num(/coverage now: (\d+) of/, rep.out),
    fetchFailed: num(/⚠️ (\d+) filing\(s\) could not be fetched/, rep.out, 0),
  };
  r.recovered = r.coverage != null && r.held != null ? r.coverage - r.held : null;
  if (r.status === 'FAILED') {
    console.log('FAILED');
    console.log(rep.out.split('\n').slice(-12).map((l) => `        │ ${l}`).join('\n'));
    rows.push(r);
    continue;
  }
  process.stdout.write(`+${r.recovered} subs / ${r.written} rows   verifying … `);

  // Verify against the SEC originals immediately, while the day is the thing being worked on.
  const ver = DRY ? { out: 'skipped (dry run)', code: 0 } : sh('verify-form4-day-repair.mjs', [`--day=${day}`, `--n=${N}`]);
  r.verified = ver.code === 0;
  r.verifyTail = ver.out;
  const cov = ver.out.match(/stored (\d+) of (\d+) \(([\d.]+)%\), quarantined (\d+), neither (\d+)/);
  if (cov) { r.vStored = +cov[1]; r.vAll = +cov[2]; r.vPct = cov[3]; r.vQuar = +cov[4]; r.vNeither = +cov[5]; }
  // Absence reasons, as the verifier names them from the filings themselves.
  r.reasons = [...ver.out.matchAll(/^ {5}(\d+) {2}(.+)$/gm)].map((m) => ({ n: +m[1], why: m[2].trim() }));
  r.unexplained = r.reasons.filter((x) => x.why.startsWith('UNEXPLAINED')).reduce((a, b) => a + b.n, 0);
  console.log(r.verified ? `verified ✓  (${r.vPct ?? '?'}% stored)` : 'VERIFY FAILED');
  if (!r.verified) console.log(ver.out.split('\n').filter((l) => /FAIL|MISMATCH|lost|invented/.test(l)).map((l) => `        │ ${l}`).join('\n'));
  rows.push(r);
}

// ── the report ─────────────────────────────────────────────────────────────
const real = rows.filter((x) => x.status !== 'SKIP');
const sum = (k) => real.reduce((a, b) => a + (b[k] || 0), 0);
const t = (v) => (v == null ? '—' : String(v));

const table = [
  '| day | EDGAR subs | already held | recovered | rows written | amendments / superseded | rejected | quarantined | gaps left | verified |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|:--:|',
  ...real.map((r) => `| ${r.day} | ${t(r.edgar)} | ${t(r.held)} | **${t(r.recovered)}** | ${t(r.written)} | `
    + `${t(r.amendments)} / ${t(r.superseded)} | ${t(r.rejected)} | ${t(r.quarantined)} | `
    + `${r.vNeither != null ? r.vNeither : '—'}${r.unexplained ? ` (**${r.unexplained} unexplained**)` : ''} | `
    + `${r.status === 'FAILED' ? '**FAILED**' : r.verified ? '✓' : '**✗**'} |`),
  `| **total** | **${sum('edgar')}** | **${sum('held')}** | **${sum('recovered')}** | **${sum('written')}** | `
    + `**${sum('amendments')} / ${sum('superseded')}** | **${sum('rejected')}** | **${sum('quarantined')}** | `
    + `**${real.reduce((a, b) => a + (b.vNeither || 0), 0)}${sum('unexplained') ? ` (${sum('unexplained')} unexplained)` : ''}** | `
    + `**${real.filter((r) => r.verified).length}/${real.length}** |`,
].join('\n');

const reasonTotals = {};
for (const r of real) for (const x of r.reasons || []) reasonTotals[x.why] = (reasonTotals[x.why] || 0) + x.n;

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const md = `# Form 4 range repair — ${RANGES}

Run ${new Date().toISOString()}${DRY ? '  **DRY RUN — nothing was written**' : ''}

${table}

**Recovered coverage:** ${sum('held')} of ${sum('edgar')} submissions held before
(${(sum('held') / sum('edgar') * 100).toFixed(1)}%) → ${sum('held') + sum('recovered')} after
(${((sum('held') + sum('recovered')) / sum('edgar') * 100).toFixed(1)}%).

**Remaining exceptions, as the filings themselves explain them:**

${Object.entries(reasonTotals).sort((a, b) => b[1] - a[1]).map(([w, n]) => `- ${n} — ${w}`).join('\n') || '- none'}

⚠️ Coverage is **not** 100% and is not claimed to be. A submission with no usable issuer symbol or
no reportable transaction rows is correctly absent, not lost. Fidelity is **sampled** (--n=${N} per
day), not exhaustive.

${sum('stampFallback') ? `⚠️ ${sum('stampFallback')} filing(s) carried no <ACCEPTANCE-DATETIME> and took the 17:30 ET fallback.\n` : ''}${sum('fetchFailed') ? `⚠️ ${sum('fetchFailed')} filing(s) could not be fetched — re-run those days.\n` : ''}
## Per-day verification output

${real.map((r) => `### ${r.day}\n\n\`\`\`\n${(r.verifyTail || '').trim()}\n\`\`\``).join('\n\n')}
`;
mkdirSync('docs', { recursive: true });
const path = `docs/form4-range-repair-${stamp}.md`;
writeFileSync(path, md);

console.log(`\n${table}\n`);
console.log(`coverage ${sum('held')}/${sum('edgar')} → ${sum('held') + sum('recovered')}/${sum('edgar')}`
  + `  (${((sum('held') + sum('recovered')) / sum('edgar') * 100).toFixed(1)}%)`);
console.log(`report written to ${path}`);
const bad = real.filter((r) => r.status === 'FAILED' || !r.verified || r.unexplained);
if (bad.length) console.log(`\n⚠️ ${bad.length} day(s) need attention: ${bad.map((r) => r.day).join(', ')}`);
process.exit(bad.length ? 1 : 0);
