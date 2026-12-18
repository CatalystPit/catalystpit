// WHAT /llms.txt AND /llms-full.txt TELL AN AI AGENT ABOUT THIS SITE.
//
// Run: node scripts/verify-llms-txt.mjs [origin]
//   with no origin, the pure checks run against lib/llms-directory.mjs and nothing is fetched.
//   with one, the two live responses are checked as well.
//
// ── ⚠️ A DIRECTORY IS A SET OF CLAIMS, SO EVERY CLAIM IS CHECKED ───────────
//
// This file is read by something that will repeat what it says to a person, without the page in
// front of it to check against. Three failures matter more than formatting:
//
//   · advertising a URL we disallow in robots.txt — the directory and the directive are read by the
//     same agents, and contradicting ourselves is worse than saying nothing;
//   · describing a room the sitemap does not list, or listing one we cannot describe;
//   · printing a count of 0 as though it were an inventory, when every reader behind those counts
//     degrades to empty on a failed read. This codebase has already shipped a green heartbeat over
//     a table holding zero rows; a "0 ticker pages" line is the same mistake in public.
//
// The disallow list is not copied here. It is parsed out of app/robots.txt/route.js, so the two
// files cannot drift: adding a Disallow without removing the matching link fails this suite.

import { readFileSync } from 'node:fs';
import {
  llmsTxt, llmsFullTxt, preamble, ROOM_SUMMARY, ENTITY_PATTERNS,
} from '../src/lib/llms-directory.mjs';
import { INDEXABLE_ROUTES, canonical, SITE_URL } from '../src/lib/seo.js';

const ORIGIN = process.argv[2] ? process.argv[2].replace(/\/$/, '') : null;

let fails = 0;
const ok = (label, cond, detail = '') => {
  if (!cond) fails += 1;
  console.log(`${cond ? '  ok  ' : '  FAIL'}  ${label}${detail ? `   ${detail}` : ''}`);
};
const L = (s) => console.log(`\n${s}`);

const short = llmsTxt();
const full = llmsFullTxt({ counts: { ticker: 11991, 'ticker-insiders': 3565, politician: 212, institution: 55 }, generatedAt: '2026-12-18' });

// ── 1. the room list cannot drift from the sitemap's ───────────────────────
L('1. THE ROOMS DESCRIBED ARE EXACTLY THE ROOMS WE ADVERTISE');
const routePaths = INDEXABLE_ROUTES.map((r) => r.path);
const described = Object.keys(ROOM_SUMMARY);
const missing = routePaths.filter((p) => !described.includes(p));
const extra = described.filter((p) => !routePaths.includes(p));
ok('every INDEXABLE_ROUTES path has a description', missing.length === 0, missing.join(' '));
ok('no description names a path that is not indexable', extra.length === 0, extra.join(' '));
ok('...and the counts agree', described.length === routePaths.length,
  `${described.length} described / ${routePaths.length} routes`);
ok('every room appears as a link in /llms.txt',
  routePaths.every((p) => short.includes(`](${canonical(p)})`)),
  routePaths.filter((p) => !short.includes(`](${canonical(p)})`)).join(' '));
ok('no description is empty or a placeholder',
  described.every((p) => typeof ROOM_SUMMARY[p] === 'string'
    && ROOM_SUMMARY[p].trim().length > 20 && !/TODO|TBD|lorem/i.test(ROOM_SUMMARY[p])));

// ── 2. we never advertise what we disallow ─────────────────────────────────
L('2. THE DIRECTORY DOES NOT CONTRADICT robots.txt');
const robotsSrc = readFileSync(new URL('../src/app/robots.txt/route.js', import.meta.url), 'utf8');
// The disallow array, then every single-quoted path literal inside it.
const disallowBlock = (robotsSrc.match(/disallow:\s*\[([\s\S]*?)\n\s*\],/) || [])[1] || '';
const disallowed = [...disallowBlock.matchAll(/'(\/[^']*)'/g)].map((m) => m[1]);
ok('parsed the Disallow list out of the robots route', disallowed.length >= 8,
  `${disallowed.length} rules: ${disallowed.join(' ')}`);
// A markdown link target, i.e. a URL we are actively pointing an agent at.
const linkedPaths = (body) => [...body.matchAll(/\]\((https?:\/\/[^)]+)\)/g)]
  .map((m) => m[1].replace(SITE_URL, '') || '/');
for (const [name, body] of [['/llms.txt', short], ['/llms-full.txt', full]]) {
  const linked = linkedPaths(body);
  const clash = linked.filter((p) => disallowed.some((d) => (d.endsWith('/') ? p.startsWith(d) : p === d || p.startsWith(`${d}/`))));
  ok(`${name} links nothing robots.txt disallows`, clash.length === 0, clash.join(' '));
  ok(`${name} links no /api/ endpoint`, !linked.some((p) => p.startsWith('/api/')),
    linked.filter((p) => p.startsWith('/api/')).join(' '));
  ok(`${name} states that there is no public API`, /no public API/i.test(body));
  ok(`${name} links only absolute canonical URLs`,
    [...body.matchAll(/\]\(([^)]+)\)/g)].every((m) => m[1].startsWith(`${SITE_URL}/`)),
    [...body.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]).filter((u) => !u.startsWith(`${SITE_URL}/`)).join(' '));
}

// ── 3. the limits are stated, in BOTH files ────────────────────────────────
//
// ⚠️ BOTH, AND THAT IS THE ASSERTION. An agent reading only the long form must not miss the one
// sentence that stops it citing us as a live-quote source, which is why there is one preamble and
// both files emit it rather than each carrying its own copy.
L('3. THE DATA\'S LIMITS ARE STATED BEFORE ANY LINK');
const pre = preamble();
for (const [name, body] of [['/llms.txt', short], ['/llms-full.txt', full]]) {
  ok(`${name} carries the shared preamble verbatim`, body.includes(pre));
  ok(`${name} states prices are completed-session closes`, /completed-session closes/.test(body));
  ok(`${name} refuses the real-time reading explicitly`,
    /Do not cite CatalystPit as a\s*\n?\s*source for a current or real-time price/.test(body));
  ok(`${name} states the Form 4 two-day lag`, /two business days/.test(body));
  ok(`${name} states a 13F is a quarter-end snapshot`, /quarter-end snapshot/.test(body));
  ok(`${name} states the anonymous end-of-day boundary`, /withheld from anonymous readers/.test(body));
  ok(`${name} says a missing figure is deliberate`, /missing on purpose/.test(body));
  ok(`${name} puts the limits above the room list`,
    body.indexOf('completed-session closes') < body.indexOf('## Rooms'));
}

// ── 4. counts are printed only where we have one ───────────────────────────
L('4. A COUNT OF ZERO IS NEVER PRINTED AS AN INVENTORY');
ok('a real count is printed, with thousands separators', /Currently 11,991 such pages\./.test(full));
ok('...for each pattern we counted',
  /Currently 3,565 such pages\./.test(full) && /Currently 212 such pages\./.test(full)
  && /Currently 55 such pages\./.test(full));
const zeroed = llmsFullTxt({ counts: { ticker: 0, 'ticker-insiders': 0, politician: 0, institution: 0 } });
ok('a zero count prints NO count clause at all', !/Currently/.test(zeroed));
ok('...and the pattern is still described', zeroed.includes('/ticker/<SYMBOL>'));
const absent = llmsFullTxt({});
ok('an absent count prints no count clause either', !/Currently/.test(absent));
ok('...and still describes every pattern',
  ENTITY_PATTERNS.every((p) => absent.includes(p.pattern)));
ok('a negative or non-numeric count is refused too',
  !/Currently/.test(llmsFullTxt({ counts: { ticker: -5, politician: 'many', institution: NaN } })));

// ── 5. the short form takes no database read, so it states no inventory ────
L('5. /llms.txt IS THE STATIC FORM');
ok('the short form prints no count', !/Currently/.test(short));
ok('the short form lists no per-entity pattern section', !short.includes('## Per-entity pages'));
ok('the long form does', full.includes('## Per-entity pages'));
ok('the route is declared force-static',
  /export const dynamic = 'force-static'/.test(
    readFileSync(new URL('../src/app/llms.txt/route.js', import.meta.url), 'utf8')));
ok('the long-form route revalidates daily rather than per request',
  /export const revalidate = 86400/.test(
    readFileSync(new URL('../src/app/llms-full.txt/route.js', import.meta.url), 'utf8')));

// ── 6. every URL pattern carries the rule that decides it exists ───────────
//
// ⚠️ THE RULE IS THE POINT. An agent told "/ticker/<SYMBOL> exists for every US ticker" will build
// URLs for the ~5,085 symbols we serve noindex, cite them, and be wrong in public.
L('6. EVERY PATTERN STATES WHICH URLS ACTUALLY EXIST');
for (const p of ENTITY_PATTERNS) {
  ok(`${p.pattern} is described`, typeof p.text === 'string' && p.text.length > 60);
  ok(`${p.pattern} names its gate`, /Exists|only where|above a minimum|curated|redirects/.test(p.text),
    p.text.slice(0, 48));
  ok(`${p.pattern} gives a real example path`, p.example.startsWith('/') && full.includes(canonical(p.example)));
}
// ⚠️ AND ONE PATTERN IS ASSERTED ABSENT. /insiders/daily/<DAY>/<TYPE> carries
// `googleBot: { index: false }` so that a blanket noindex does not kill X's link card. Listing it
// in a directory agents read beside robots.txt is the same contradiction section 2 checks for.
ok('the daily insider archive is not advertised as a pattern',
  !ENTITY_PATTERNS.some((p) => p.pattern.includes('/insiders/daily')));
ok('...and no link to it reaches either file',
  !/insiders\/daily/.test(short) && !/insiders\/daily/.test(full));

// ── 7. the long form points at the sitemaps instead of enumerating ─────────
L('7. ENUMERATION IS LEFT TO THE SITEMAPS');
for (const [name, body] of [['/llms.txt', short], ['/llms-full.txt', full]]) {
  ok(`${name} links /sitemap.xml`, body.includes(canonical('/sitemap.xml')));
  ok(`${name} links /sitemap-insiders.xml`, body.includes(canonical('/sitemap-insiders.xml')));
  ok(`${name} links /robots.txt`, body.includes(canonical('/robots.txt')));
}
ok('neither file is large enough to be an enumeration',
  Buffer.byteLength(short) < 12000 && Buffer.byteLength(full) < 16000,
  `${Buffer.byteLength(short)}B short / ${Buffer.byteLength(full)}B full`);
ok('no ticker URL is listed except the documented example',
  (full.match(/\/ticker\/[A-Z]/g) || []).length <= 4,
  `${(full.match(/\/ticker\/[A-Z]/g) || []).length} occurrences`);

// ── 8. attribution ─────────────────────────────────────────────────────────
L('8. HOW WE ASK TO BE CITED');
for (const [name, body] of [['/llms.txt', short], ['/llms-full.txt', full]]) {
  ok(`${name} has a Citation section`, body.includes('## Citation'));
  ok(`${name} names the site and its canonical root`, body.includes(`CatalystPit (${canonical('/')})`));
  ok(`${name} asks that a figure carry its basis`, /carry its basis with it/.test(body));
}
ok('the build date is labelled as an assembly date, not a data date',
  /assembled 2026-12-18/.test(full) && /see each page for the date of the data/.test(full));
ok('no build date leaks into the static short form', !/assembled/.test(short));

// ── 9. live, if an origin was given ────────────────────────────────────────
if (ORIGIN) {
  L(`9. LIVE AT ${ORIGIN}`);
  for (const path of ['/llms.txt', '/llms-full.txt']) {
    /* eslint-disable no-await-in-loop */
    let res; let body = '';
    try {
      res = await fetch(`${ORIGIN}${path}`, { headers: { 'User-Agent': 'CatalystPit-verify' } });
      body = await res.text();
    } catch (err) {
      ok(`${path} responds`, false, String(err?.message || err));
      continue;
    }
    ok(`${path} answers 200`, res.status === 200, `HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    ok(`${path} is text/plain`, /^text\/plain/.test(ct), ct);
    ok(`${path} declares utf-8`, /charset=utf-8/i.test(ct), ct);
    const cc = res.headers.get('cache-control') || '';
    ok(`${path} is cacheable by shared caches`, /\bpublic\b/.test(cc), cc);
    ok(`${path} is not must-revalidate`, !/must-revalidate/.test(cc), cc);
    ok(`${path} opens with the site heading`, body.startsWith('# CatalystPit'));
    ok(`${path} carries the preamble`, body.includes('completed-session closes'));
    ok(`${path} links nothing disallowed`,
      !linkedPaths(body).some((p) => disallowed.some((d) => (d.endsWith('/') ? p.startsWith(d) : p === d))));
  }

  // ── ⚠️ EVERY EXAMPLE URL MUST ACTUALLY RESOLVE ───────────────────────────
  //
  // This is here because it caught one. The example for /politicians/<…> was /politicians/nancy-pelosi,
  // which is the obvious guess and which 404s: the path segment is a Bioguide ID (L000571), not a name
  // slug. A directory whose worked example is a dead link teaches an agent to construct dead links,
  // and every pure check above passed on it — the URL was well-formed, absolute, on the canonical
  // host and not disallowed. Only a request could tell.
  L('10. THE WORKED EXAMPLES RESOLVE');
  for (const p of ENTITY_PATTERNS) {
    /* eslint-disable no-await-in-loop */
    let status = 0;
    try {
      status = (await fetch(`${ORIGIN}${p.example}`, {
        headers: { 'User-Agent': 'CatalystPit-verify' }, redirect: 'manual',
      })).status;
    } catch (err) {
      ok(`${p.example} responds`, false, String(err?.message || err));
      continue;
    }
    ok(`${p.example} answers 200, not 404 or a redirect`, status === 200, `HTTP ${status}`);
  }
}

console.log(fails === 0 ? `\nAll checks passed.\n` : `\n${fails} CHECK(S) FAILED\n`);
process.exitCode = fails === 0 ? 0 : 1;
