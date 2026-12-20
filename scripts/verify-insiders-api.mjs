// EVERY /api/insiders VIEW, AT EVERY SUPPORTED WINDOW, AGAINST A RUNNING DEPLOYMENT.
//
//   node scripts/verify-insiders-api.mjs https://catalystpit.com
//
// ── WHY THIS EXISTS ──────────────────────────────────────────────────────────────────────────────
//
// ⚠️ THREE VIEWS OF THIS ROUTE ANSWERED 500 FOR EVERY WINDOW, AND A FULLY GREEN GATE SAW NOTHING.
// `sinceWindow()` returned a drizzle `sql.raw(...)` object which three views interpolated into raw SQL
// text, so what reached Postgres was
//
//     and t.transaction_date >= '[object Object]' and [object Object]
//
// The route caught the rejection, returned 500, and the aggregate views are KV-cached — with
// PRODUCTION writing the same keys a preview reads. So a healthy deployment's cache answered most
// requests and only the view whose key had lapsed showed the fault: pulse and heatmap on one look,
// notable on the next, three retries over six seconds looking like a cold start. Measured before and
// after the fix, same moment, same windows:
//
//     90d  pulse/heatmap/notable   pre-fix 500 ([object Object] in the body)   fixed 200
//     7d   pulse/heatmap/notable   pre-fix 500 ([object Object] in the body)   fixed 200
//     30d  pulse/heatmap/notable   pre-fix 200   fixed 200   <- the warm key masks it
//
// ⚠️ SO THE MATRIX IS THE POINT. One window is not a test of a route whose window decides the cache
// key, and `30d` is the one window that is always warm — the only one a casual check would try.
//
// ⚠️ AND `[object Object]` IS CHECKED IN THE BODY OF A 200, NOT ONLY IN A 500. A view that swallows
// its own error and returns a shaped payload would pass a status check; the five words are the
// fingerprint of the defect wherever they land.
//
// Run it twice more than five minutes apart (the KV TTL is 300s) to be sure the second pass was
// computed by the code under test rather than served from the cache of the one before it.
const BASE = (process.argv[2] || process.env.PREVIEW_URL || '').replace(/\/+$/, '');
if (!BASE) { console.error('usage: verify-insiders-api.mjs <base-url>'); process.exit(2); }

// From lib/insider-queries.mjs — WINDOW_DAYS and ROW_VIEWS. Listed rather than imported because this
// script talks HTTP to a deployment and must not need the app's database connection to start.
const WINDOWS = ['7d', '30d', '90d'];
// view -> a key its payload must carry, so a shaped error cannot pass as a result.
const AGGREGATE = {
  pulse: 'buyCount',
  heatmap: 'cells',
  notable: 'largestPurchase',
  cluster_buys: 'clusters',
  ceo_cfo_buying: null,
  daily: null,
  trends: 'trending',
};
const ROW_VIEWS = ['latest', 'all', 'buying', 'selling', 'ceo', 'top', 'significant', 'transactions'];

let failures = 0, checked = 0;
const fail = (label, detail) => { failures++; console.log(`  FAIL  ${label}  ${detail}`); };

async function probe(view, window, requiredKey) {
  const url = `${BASE}/api/insiders?view=${encodeURIComponent(view)}&window=${window}`;
  const t0 = Date.now();
  let res, body;
  try { res = await fetch(url, { headers: { 'user-agent': 'catalystpit-verify' } }); body = await res.text(); }
  catch (e) { return fail(`${view} @ ${window}`, `request failed: ${String(e.message || e)}`); }
  const ms = Date.now() - t0;
  checked++;

  if (res.status !== 200) {
    let m = body; try { m = JSON.parse(body).error ?? body; } catch { /* body as-is */ }
    return fail(`${view} @ ${window}`, `${res.status} — ${String(m).replace(/\s+/g, ' ').slice(0, 180)}`);
  }
  // ⚠️ THE FINGERPRINT, IN A 200. See the header.
  if (/\[object Object\]/.test(body)) {
    return fail(`${view} @ ${window}`, '200 but the payload contains [object Object]');
  }
  let json = null;
  try { json = JSON.parse(body); } catch { return fail(`${view} @ ${window}`, 'the body is not JSON'); }
  if (json && typeof json === 'object' && 'error' in json) {
    return fail(`${view} @ ${window}`, `200 carrying an error: ${String(json.error).slice(0, 140)}`);
  }
  if (requiredKey && !(requiredKey in json)) {
    return fail(`${view} @ ${window}`, `200 without its own payload key "${requiredKey}" — keys: ${Object.keys(json).slice(0, 8).join(', ')}`);
  }
  console.log(`  ok    ${view.padEnd(15)} @ ${window.padEnd(4)} ${String(ms).padStart(5)}ms  ${String(body.length).padStart(7)} bytes`);
}

console.log(`\n── aggregate views × every supported window — ${BASE} ──`);
for (const [view, key] of Object.entries(AGGREGATE)) {
  for (const w of WINDOWS) await probe(view, w, key);
}

console.log('\n── row views × every supported window ──');
for (const view of ROW_VIEWS) {
  for (const w of WINDOWS) await probe(view, w, 'trades');
}

console.log(failures
  ? `\n  ${failures} FAILURE(S) of ${checked} requests\n`
  : `\n  all ${checked} view/window combinations answered 200 with a real payload\n`);
process.exit(failures ? 1 : 0);
