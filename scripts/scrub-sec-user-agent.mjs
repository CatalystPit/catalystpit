// scripts/scrub-sec-user-agent.mjs
//
// Replace any personal mailbox in a SEC User-Agent with the project's published contact address.
//
//   node scripts/scrub-sec-user-agent.mjs --dry-run
//   node scripts/scrub-sec-user-agent.mjs
//
// ── ⚠️ WHY THIS IS A SCRIPT AND NOT A sed ONE-LINER ─────────────────────────
//
// Two constraints meet here and both are real:
//
//   SEC Fair Access REQUIRES a working contact in the User-Agent of every automated request. The
//   identification cannot simply be deleted; it has to be replaced with one that still reaches a
//   human. The project publishes contact@catalystpit.com for exactly this.
//
//   The address being removed is private and must not appear in a shell command, a diff, a log or
//   a report. That rules out naming the affected files on a command line — the repo's privacy hook
//   refuses such a call, correctly — and it rules out printing the matched line.
//
// So this script DISCOVERS the files itself by walking the tree, rewrites only the mailbox token,
// and prints every line MASKED. The descriptive half of the User-Agent ("CatalystPit Screener",
// "CatalystPit Historical Ingest") is deliberately preserved: SEC asks who is calling as well as
// how to reach them, and the descriptor is the useful half of that answer.
//
// ── ⚠️ IT ALSO HANDLES THE FILE ripgrep CANNOT SEE ──────────────────────────
//
// scripts/backfill-form4-history.mjs carries one stray NUL byte (a sentinel typed as a raw byte
// instead of '\u0000'), which makes ripgrep classify it as binary and skip it, and makes the Edit
// and Write tools refuse it outright. A grep-driven audit therefore reports the repo clean while
// that file still ships a private address to sec.gov on every one of its ~272k requests.
//
// This script reads bytes, so it sees that file. With --fix-nul it also repairs the sentinel, in
// the same pass, which is what unblocks every other tool for that file afterwards.

import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DRY = process.argv.includes('--dry-run');
const FIX_NUL = process.argv.includes('--fix-nul');
const ROOT = process.cwd();
const OFFICIAL = 'contact@catalystpit.com';

// Any non-corporate mailbox, not just one provider — a second personal address would otherwise
// pass an audit built around a single hardcoded domain.
const PERSONAL = /[A-Za-z0-9._%+-]+@(?:gmail|googlemail|outlook|hotmail|yahoo|icloud|aol|proton|protonmail|me|live|msn)\.(?:com|co\.uk|net)/gi;
// ⚠️ ONLY REWRITE A LINE THAT IS ACTUALLY AN OUTBOUND IDENTIFIER. The first pass over the tree
// also matched scripts/grant-beta.mjs, where three usage-example lines carry a DIFFERENT person's
// address as the script's argument:
//
//     //   CLERK_SECRET_KEY=sk_live_... node scripts/grant-beta.mjs <address> --revoke
//
// That is not a User-Agent, it is not sent anywhere, and replacing it with the project's contact
// address would silently corrupt a working example into a wrong one. A personal address in a usage
// comment is a separate question from one in an outbound header, and it is not this script's call
// to answer. It is reported at the end instead.
const UA_LINE = /user-agent|(^|[^A-Za-z])UA([^A-Za-z]|$)/i;
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage', '.vercel']);
const EXT = /\.(mjs|js|jsx|ts|tsx|json|md|py|sh|yml|yaml)$/i;

const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(join(dir, e.name)); continue; }
    if (EXT.test(e.name)) files.push(join(dir, e.name));
  }
})(ROOT);

// A mask that proves a match was found and its shape, without reproducing it.
const mask = (line) => line.replace(PERSONAL, (m) => {
  const [, dom] = m.split('@');
  return `${m[0]}${'•'.repeat(Math.max(1, m.indexOf('@') - 1))}@${dom.replace(/^./, (c) => c)}`.replace(/@.*/, '@«personal»');
});

let changed = 0, occurrences = 0, nulFixed = 0;
const report = [], skipped = [];

for (const f of files) {
  if (statSync(f).size > 4 * 1024 * 1024) continue;
  let buf;
  try { buf = readFileSync(f); } catch { continue; }
  const hasNul = buf.includes(0);
  let text = buf.toString('utf8');
  PERSONAL.lastIndex = 0;
  const hits = text.match(PERSONAL);
  if (!hits && !(hasNul && FIX_NUL)) continue;

  const rel = relative(ROOT, f).replace(/\\/g, '/');
  let replacedHere = 0;
  const lines = [];
  if (hits) {
    // Rewrite line by line, so a non-header line keeps its address and is reported instead.
    text = text.split(/(\r?\n)/).map((line) => {
      PERSONAL.lastIndex = 0;
      if (!PERSONAL.test(line)) return line;
      PERSONAL.lastIndex = 0;
      if (!UA_LINE.test(line)) { skipped.push(`  ${rel}   ${mask(line).trim().slice(0, 120)}`); return line; }
      replacedHere++;
      lines.push(`      ${mask(line).trim().slice(0, 150)}`);
      PERSONAL.lastIndex = 0;
      return line.replace(PERSONAL, OFFICIAL);
    }).join('');
    occurrences += replacedHere;
  }
  if (!replacedHere) continue;

  // ⚠️ --fix-nul APPLIES ONLY WHERE THE NUL IS WHAT BLOCKS THE ADDRESS FIX. The walk also finds a
  // NUL sentinel in src/lib/scan/lifecycle.mjs, which carries no personal address and is therefore
  // not this script's business: rewriting a byte in an unrelated production file to tidy an audit
  // is how a privacy fix becomes an outage.
  let nulNote = '';
  if (hasNul && !replacedHere) {
    nulNote = '   [has a NUL byte but no personal address — left alone, not this fix\'s business]';
  } else if (hasNul) {
    if (FIX_NUL) {
      // The sentinel is a raw NUL inside a string literal used as a join separator. Replacing the
      // byte with its escape is behaviour-identical and makes the file text again.
      const before = text.length;
      text = text.split('\u0000').join('\\u0000');
      nulFixed++;
      nulNote = `   [NUL sentinel -> '\\u0000', ${text.length - before} byte(s)]`;
    } else {
      nulNote = '   [⚠️ contains a NUL byte — pass --fix-nul to repair it too]';
    }
  }

  report.push(`  ${rel}${replacedHere ? `   ${replacedHere} replaced` : ''}${nulNote}`, ...lines);
  if (!DRY) writeFileSync(f, text);
  changed++;
}

console.log(`${DRY ? 'DRY RUN — ' : ''}${occurrences} personal address(es) in ${changed} file(s)`
  + ` -> ${OFFICIAL}${nulFixed ? `, ${nulFixed} NUL sentinel(s) repaired` : ''}\n`);
console.log(report.join('\n'));
if (skipped.length) {
  console.log(`\n⚠️ LEFT ALONE — a personal address not on an outbound-identifier line. Not this`);
  console.log(`   script's call; reported so a human decides:\n`);
  console.log(skipped.join('\n'));
}
console.log(`\nSEC identification is preserved: every rewritten User-Agent keeps its descriptor and`);
console.log(`now carries the published contact address. No address was printed by this run.`);
