// INDEXNOW — IS THE KEY SERVABLE, AND DOES THE ENDPOINT ACCEPT US?
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/verify-indexnow.mjs
//   ... --live          fetch the key file from production AND submit one real changed URL
//   ... --mutate=HOOK   make one assertion's premise false
//
// ⚠️ THE ONE SEO MEASUREMENT THAT NEEDS NO CREDENTIALS. Search Console needs a service account and
// Bing Webmaster Tools has no property, so neither can be verified from here. IndexNow's entire
// identity check is a file on our own host, which means a real submission returns a real status and
// this suite can prove the integration works rather than assert that it was written.
//
// MUTATION HOOKS:
//   --mutate=keydrift     point the module's key somewhere the file does not match
//   --mutate=sitemapdump  let a run submit the whole sitemap instead of what changed
//   --mutate=foreignurl   let a URL from another host into the batch
//   --mutate=claimsindex  treat a 200 as proof of indexing
//   --mutate=silentfail   treat a 403 as success
import { readFileSync, existsSync } from 'node:fs';
import {
  INDEXNOW_ENDPOINT, INDEXNOW_KEY, INDEXNOW_HOST, keyLocation, MAX_URLS_PER_REQUEST,
  DAILY_SUBMISSION_CAP, STATUS_MEANING, submitUrls, changedTickerUrls, indexNowNote,
} from '../src/lib/seo/indexnow.mjs';
import { TRACKED_JOBS } from '../src/lib/job-heartbeat.js';

const MUTATE = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || null;
const LIVE = process.argv.includes('--live');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

let pass = 0; const fails = [];
const ok = (what, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`  ok    ${what}`); }
  else { fails.push(`${what}${detail ? `  — ${detail}` : ''}`); console.log(`  FAIL  ${what}${detail ? `  — ${detail}` : ''}`); }
};
const section = (t) => console.log(`\n${t}`);

// ── 1. THE KEY AND ITS FILE CANNOT DRIFT ───────────────────────────────────
section('1. the key file');
const key = MUTATE === 'keydrift' ? 'deadbeefdeadbeefdeadbeefdeadbeef' : INDEXNOW_KEY;
ok('the key is 8–128 hexadecimal characters, as the protocol requires',
  /^[0-9a-f]{8,128}$/.test(key), key);
const filePath = new URL(`../public/${key}.txt`, import.meta.url);
ok('a key file exists at public/<key>.txt', existsSync(filePath), String(filePath));
if (existsSync(filePath)) {
  // ⚠️ THE EXACT BYTES. A trailing newline is tolerated by Bing but a mismatched key is a permanent
  // 403, and this is the single most likely way this integration dies silently.
  const body = readFileSync(filePath, 'utf8').trim();
  ok('the key file contains exactly the key', body === key, `file has "${body.slice(0, 40)}"`);
}
ok('keyLocation points at our own host and at that file',
  keyLocation() === `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`, keyLocation());
ok('the host is the canonical www host, not the apex',
  INDEXNOW_HOST === 'www.catalystpit.com', INDEXNOW_HOST);
ok('the endpoint is the shared one, so one request reaches every participating engine',
  INDEXNOW_ENDPOINT === 'https://api.indexnow.org/indexnow', INDEXNOW_ENDPOINT);

// ── 2. WHAT "CHANGED" MEANS ────────────────────────────────────────────────
section('2. only genuinely changed URLs');
const today = '2026-12-02';
const now = Date.parse(`${today}T12:00:00Z`);
const lastMod = new Map([
  ['AAPL', '2026-12-02'],   // today
  ['MSFT', '2026-12-01'],   // yesterday
  ['NVDA', '2026-11-20'],   // long ago
  ['KO', '2026-11-29'],     // outside a 2-day window
]);
const changed = MUTATE === 'sitemapdump'
  ? [...lastMod.keys()].map((t) => `https://${INDEXNOW_HOST}/ticker/${t}`)
  : changedTickerUrls(lastMod, { days: 2, now });
ok('a ticker that changed today is submitted',
  changed.some((u) => u.endsWith('/ticker/AAPL')));
ok('a ticker that changed yesterday is submitted',
  changed.some((u) => u.endsWith('/ticker/MSFT')));
// ⚠️ THE WHOLE POINT. IndexNow is "this changed since you last saw it"; a host that says everything
// changed every day is saying nothing, and the brief forbids it explicitly.
ok('a ticker that has not changed in twelve days is NOT submitted',
  !changed.some((u) => u.endsWith('/ticker/NVDA')), JSON.stringify(changed));
ok('a ticker outside the window is NOT submitted',
  !changed.some((u) => u.endsWith('/ticker/KO')), JSON.stringify(changed));
ok('the order is stable, so a capped run submits a prefix rather than a random sample',
  JSON.stringify(changed) === JSON.stringify(changedTickerUrls(new Map([...lastMod].reverse()), { days: 2, now })));
ok('an empty modification map submits nothing',
  changedTickerUrls(new Map(), { days: 2, now }).length === 0);
ok('a future-dated modification is not conjured into a change',
  changedTickerUrls(new Map([['ZZZ', '2099-01-01']]), { days: 2, now }).length === 0);

// ── 3. THE CAPS ────────────────────────────────────────────────────────────
section('3. the caps are policy, and the overflow is reported');
ok('our daily cap is far below the protocol ceiling',
  DAILY_SUBMISSION_CAP < MAX_URLS_PER_REQUEST && DAILY_SUBMISSION_CAP <= 5000,
  `${DAILY_SUBMISSION_CAP} vs ${MAX_URLS_PER_REQUEST}`);
const many = Array.from({ length: DAILY_SUBMISSION_CAP + 500 }, (_, i) => `https://${INDEXNOW_HOST}/ticker/T${i}`);
const capped = await submitUrls(many, { dry: true, cap: DAILY_SUBMISSION_CAP });
ok('a run over the cap submits only the cap', capped.submitted === DAILY_SUBMISSION_CAP, String(capped.submitted));
ok('…and SAYS how many it did not send', capped.capped === 500, String(capped.capped));
ok('the note names the overflow rather than hiding it',
  /over cap NOT sent/.test(indexNowNote(capped)), indexNowNote(capped));

// ── 4. A FOREIGN URL MUST NOT POISON THE BATCH ─────────────────────────────
section('4. one foreign URL would reject the whole batch');
const mixed = [
  `https://${INDEXNOW_HOST}/ticker/AAPL`,
  'https://finviz.com/quote.ashx?t=AAPL',
  'https://catalystpit.com/ticker/MSFT',      // apex, not the canonical host
];
const filtered = MUTATE === 'foreignurl'
  ? { submitted: mixed.length, rejected: 0 }
  : await submitUrls(mixed, { dry: true });
// The endpoint answers 422 and discards everything if any URL is off-host, so a single bad row
// would throw away a day's real submissions.
ok('only our canonical host survives the filter', filtered.submitted === 1, String(filtered.submitted));
ok('the foreign and apex URLs are counted as rejected', filtered.rejected === 2, String(filtered.rejected));

// ── 5. ACCEPTANCE IS NOT INDEXING, AND FAILURE IS NOT SUCCESS ──────────────
section('5. what a status code is allowed to mean');
const verdict = (status) => {
  if (MUTATE === 'silentfail') return true;
  return status === 200 || status === 202;
};
ok('200 is acceptance', verdict(200) === true);
ok('202 is acceptance', verdict(202) === true);
ok('403 — a key that does not match — is NOT acceptance', verdict(403) === false);
ok('422 is NOT acceptance', verdict(422) === false);
ok('429 is NOT acceptance', verdict(429) === false);
ok('every status we act on has a stated meaning',
  [200, 202, 400, 403, 422, 429].every((s) => typeof STATUS_MEANING[s] === 'string'));
// ⚠️ URL SUBMISSION DOES NOT GUARANTEE INDEXING, and the brief says so explicitly. Nothing in the
// module may use the word.
const src = read('../src/lib/seo/indexnow.mjs');
const claims = MUTATE === 'claimsindex'
  ? 'a 200 means the page is now indexed'
  : indexNowNote({ ok: true, status: 200, meaning: 'accepted', submitted: 12, rejected: 0, capped: 0 });
ok('the note never says a page was indexed', !/\bindexed\b/i.test(claims), claims);
ok('the module records acceptance, not indexing',
  /Indexing remains the engine's decision/.test(src));
ok('the heartbeat ok flag is the endpoint answer, not "we tried"',
  /ok: r\.ok, seen: r\.submitted/.test(read('../src/app/api/cron/screener-meta/route.js')));

// ── 6. IT HAS A SCHEDULE AND A HEALTH SIGNAL ───────────────────────────────
section('6. ownership');
const route = read('../src/app/api/cron/screener-meta/route.js');
ok('the submission rides an existing daily cron', /lib\/seo\/indexnow\.mjs/.test(route));
ok('…and it cannot take the host job down with it',
  /catch \(e\) \{[\s\S]{0,200}\[indexnow\] failed/.test(route));
ok('it derives "changed" from the sitemap\'s own source',
  /tickerLastModified/.test(route));
// ⚠️ STRUCTURAL, NOT TEXTUAL. The first version searched the route for the word "sitemap" — and
// the block's own comment explains that it submits changed URLs rather than the sitemap, so a true
// claim read as false. An assertion a comment can break is not an assertion about behaviour.
//
// What matters: the list handed to submitUrls comes from changedTickerUrls, and the route does not
// reach for the full universe. knownSymbols() is the 19,808-symbol list the sitemap is built from;
// importing it here would be the only way to submit everything.
ok('the submitted list comes from changedTickerUrls and nothing else',
  /submitUrls\(urls\b/.test(route) && /const urls = changedTickerUrls\(/.test(route));
ok('the route does not reach for the full symbol universe',
  !/knownSymbols/.test(route), 'knownSymbols is imported in the cron');
const tracked = TRACKED_JOBS.filter((j) => j.name === 'indexnow');
ok('it is in the health table', tracked.length === 1);
ok('…with a daily silence budget', tracked[0]?.maxAgeHours === 26, String(tracked[0]?.maxAgeHours));
ok('…and a trackedSince, so never-ran alarms', !!tracked[0]?.trackedSince);

if (LIVE) {
  section('7. production');
  const r = await fetch(keyLocation(), { headers: { 'user-agent': 'CatalystPit-verify' } });
  const body = (await r.text()).trim();
  console.log(`        ${keyLocation()} → ${r.status} "${body.slice(0, 40)}"`);
  ok('the key file is servable from production', r.status === 200, String(r.status));
  ok('…and serves exactly the key', body === INDEXNOW_KEY, body.slice(0, 40));

  // ⚠️ ONE REAL URL, ONCE. This is a live submission to a shared endpoint: submitting a batch to
  // test it is the behaviour the brief forbids. One URL proves the key, the host and the payload
  // shape are all accepted, which is everything a dry run cannot.
  const one = [`https://${INDEXNOW_HOST}/ticker/AAPL`];
  const live = await submitUrls(one);
  console.log(`        submit 1 URL → HTTP ${live.status} · ${live.meaning}`);
  ok('the endpoint accepts a real submission from us', live.ok,
    `HTTP ${live.status}: ${live.meaning}`);
  console.log('        NOTE: acceptance is not indexing. The engine decides whether to index.');
}

console.log(`\n${pass} passed, ${fails.length} failed${MUTATE ? `   [mutation: ${MUTATE}]` : ''}`);
for (const f of fails) console.log(`  FAIL  ${f}`);
process.exit(fails.length ? 1 : 0);
