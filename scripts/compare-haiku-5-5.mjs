// HAIKU 4.5 vs HAIKU 5.5 — a controlled comparison on this product's own traffic.
//
//   node --env-file=.env.local scripts/compare-haiku-5-5.mjs [--n=15] [--reps=4] [--arms=A,B,C,D,E]
//
// ⚠️ THIS SPENDS REAL MONEY. Every arm of every rep is a billed API call. Defaults are small.
//
// ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
//
// news-headline-rewrite is 63% of this product's Anthropic spend. Haiku 5.5 bills $0.10/$0.50 per
// MTok at or below a 100K prompt against 4.5's $1/$5 — a tenth — so the rate card says the same
// traffic costs a tenth. Two documented facts attack that and neither is visible without measuring:
//
//   1. A NEWER TOKENIZER counts the same text as more tokens. The bill is per token.
//   2. ADAPTIVE THINKING IS ON BY DEFAULT on 5.5, and thinking tokens bill as OUTPUT. Output is
//      already 58% of this product's bill.
//
// ── WHAT THE ARMS ARE FOR ───────────────────────────────────────────────────
//
// headline-writer.mjs sends BOTH a non-default sampling parameter and an assistant prefill:
//
//   temperature: 0.2                              generateBatch:185
//   { role: 'assistant', content: '[' }           generateBatch:189  — forces a bare JSON array
//
// Arm B sends that body unchanged to 5.5 to PROVE the rejection rather than assert it. But a body
// with two suspect fields that returns one error has only told you about the first one: arm B fails
// on temperature and says nothing about the prefill. Arm E removes temperature and keeps the
// prefill, which is the question that actually decides the migration — the prefill is load-bearing
// (generateBatch:201 re-attaches the '[' and parses a JSON array; drop it and the model may wrap the
// array in prose or a fence, which is why stripFences exists).
//
// Arm C runs thinking at its default. At production's max_tokens of 2048 it ran the budget out on
// thinking and returned a truncated, unparseable body, so C raises max_tokens — which is itself a
// finding, not a workaround: default-on thinking is not drop-in at this product's token ceiling.
//
// ⚠️ QUALITY IS SCORED BY THE PRODUCT'S OWN GATE, NOT BY MY OPINION. Every candidate goes through
// validateHeadline — the same grounding, predicate and modality checks that decide whether a rewrite
// is published or thrown away for the source's own headline. A model that writes prose this gate
// rejects is worse than useless: a rejected rewrite costs a call and publishes nothing.

import { neon } from '@neondatabase/serverless';
import { buildUserMessage, validateHeadline, validateFacts } from '../src/lib/headline-writer.mjs';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const KEY = process.env.ANTHROPIC_API_KEY;
const argNum = (name, dflt) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] || dflt);
const N = argNum('n', 15);        // production batches 15 at a time
const REPS = argNum('reps', 4);
const ARMS = (process.argv.find((a) => a.startsWith('--arms='))?.slice(7) || 'A,B,E,C,D').split(',');

if (!KEY) { console.error('no ANTHROPIC_API_KEY'); process.exit(1); }

const RATES = {
  'claude-haiku-4-5-20251001': { in: 1.00, out: 5.00 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50 },
};
const cost = (model, u) => (u.input / 1e6) * RATES[model].in + (u.output / 1e6) * RATES[model].out;

// ─── The system prompt, read from the module rather than copied ─────────────
// A copy here would be a second prompt that silently drifts from production's — the exact failure
// this repo has already paid for twice with its Form 4 parsers.
const SYSTEM = await (async () => {
  const src = await import('node:fs').then((fs) => fs.readFileSync('src/lib/headline-writer.mjs', 'utf8'));
  const block = src.match(/const SYSTEM = \[([\s\S]*?)\]\.join\('\\n'\);/);
  if (!block) throw new Error('SYSTEM block not found in headline-writer.mjs');
  const HEADLINE_TARGET = 78, MAX_HEADLINE = 90;
  // eslint-disable-next-line no-eval
  return eval(`[${block[1]}]`).join('\n');
})();

const sql = neon(process.env.DATABASE_URL);

// ─── Representative real inputs ─────────────────────────────────────────────
// Real production rows, newest first, enough for REPS distinct batches so the published-rate
// comparison is not one lucky or unlucky sample.
// ⚠️ "order by seq desc" IS NOT A REPRESENTATIVE SAMPLE, and the first run of this harness proved
// it: the newest rows are the syndicated-PR tail — soggy food containers, Dubai insulators, an anime
// premiere, and Rosen Law Firm class-action notices. Both models scored ~57% on it while production's
// real published rate over 30 days is 80.2%. A sample that makes the CONTROL look broken cannot
// settle whether a candidate preserves quality.
//
// So: sample events production has ACTUALLY ENRICHED, and carry its own recorded verdict with each
// one. That makes the harness checkable — if arm A rejects an item production published, the gate
// here is still not the gate there, and no arm's score means anything yet.
const pool = await sql.query(`
  select seq, source, source_name, headline, source_headline, summary, tickers,
         headline_status as prod_status
    from primary_events
   where summary is not null and length(summary) > 200
     and source_kind <> 'sec'
     and enriched_at > now() - interval '14 days'
     and headline_status in ('original', 'rewrite_pending')
   order by md5(seq::text || 'haiku55')
   limit $1`, [N * REPS]);
const prodPublished = pool.filter((r) => r.prod_status === 'original').length;
console.log(`sample: ${prodPublished}/${pool.length} were PUBLISHED by production `
  + `(${(100 * prodPublished / pool.length).toFixed(0)}%) — the bar arm A must reproduce`);
if (pool.length < N) { console.error(`need >= ${N} items, got ${pool.length}`); process.exit(1); }
const batches = [];
for (let i = 0; i + N <= pool.length; i += N) batches.push(pool.slice(i, i + N));
console.log(`${pool.length} real items from primary_events → ${batches.length} batch(es) of ${N}`);

// ⚠️ MUST MATCH primary-events.js:684 EXACTLY, or the gate here is not the gate in production.
// Note the asymmetry this reproduces: buildUserMessage shows the MODEL a summary cut to 700
// characters, while the VALIDATOR reads the whole thing. Scoring against the prompt's truncation
// instead invented rejections — a fact drawn from past character 700 could not be traced, and
// srcHead became the "[i] SOURCE: <name>" line so verbatim_copy could never fire. It depressed every
// arm, which is not harmless: a model that reaches deeper into the article is punished harder.
const sourceTextFor = (it) => `HEADLINE: ${it.source_headline || it.headline}\n${it.summary || ''}`;
const allowedFor = (it) => (Array.isArray(it.tickers) ? it.tickers
  : String(it.tickers || '').replace(/[{}]/g, '').split(',').filter(Boolean));

// ─── The arms ───────────────────────────────────────────────────────────────
const arms = {
  A: { label: 'Haiku 4.5 — production body (temperature + prefill)', model: 'claude-haiku-4-5-20251001',
       prefilled: true,
       body: (msg) => ({ model: 'claude-haiku-4-5-20251001', max_tokens: 2048, temperature: 0.2, system: SYSTEM,
         messages: [{ role: 'user', content: msg }, { role: 'assistant', content: '[' }] }) },

  B: { label: 'Haiku 5.5 — production body UNCHANGED (expected 400)', model: 'claude-haiku-5-5',
       prefilled: true, expectFailure: true, once: true,
       body: (msg) => ({ model: 'claude-haiku-5-5', max_tokens: 2048, temperature: 0.2, system: SYSTEM,
         messages: [{ role: 'user', content: msg }, { role: 'assistant', content: '[' }] }) },

  // Isolates the prefill: temperature removed, prefill kept. If this passes, the migration keeps the
  // JSON-array contract exactly as it is and only drops one line.
  E: { label: 'Haiku 5.5 — temperature removed, PREFILL KEPT', model: 'claude-haiku-5-5',
       prefilled: true,
       body: (msg) => ({ model: 'claude-haiku-5-5', max_tokens: 2048, system: SYSTEM,
         messages: [{ role: 'user', content: msg }, { role: 'assistant', content: '[' }] }) },

  // Thinking at its default. max_tokens raised because 2048 was consumed by thinking and truncated
  // the answer — recorded as a finding, not hidden as a workaround.
  C: { label: 'Haiku 5.5 — no prefill, thinking DEFAULT (max_tokens 4096)', model: 'claude-haiku-5-5',
       prefilled: false,
       body: (msg) => ({ model: 'claude-haiku-5-5', max_tokens: 4096, system: SYSTEM,
         messages: [{ role: 'user', content: msg }] }) },

  D: { label: 'Haiku 5.5 — no prefill, thinking DISABLED', model: 'claude-haiku-5-5',
       prefilled: false,
       body: (msg) => ({ model: 'claude-haiku-5-5', max_tokens: 2048, system: SYSTEM,
         thinking: { type: 'disabled' }, messages: [{ role: 'user', content: msg }] }) },
};

const stripFences = (s) => String(s || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

const agg = new Map();   // arm -> accumulated totals
const examples = [];

for (let rep = 0; rep < batches.length; rep++) {
  const items = batches[rep];
  const msg = buildUserMessage(items);
  for (const key of ARMS) {
    const arm = arms[key];
    if (!arm) continue;
    if (arm.once && rep > 0) continue;   // proving a 400 once is proof; repeating it is just noise

    const a = agg.get(key) || { key, label: arm.label, model: arm.model, calls: 0, http: {}, ms: [],
      input: 0, output: 0, thinkingBlocks: 0, parseOk: 0, parseFail: 0, truncated: 0,
      scoredTotal: 0, passed: 0, reasons: {}, factsTraceable: 0, factsDropped: 0, error: null };
    agg.set(key, a);

    const t0 = Date.now();
    let res, data;
    try {
      res = await fetch(ENDPOINT, { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(arm.body(msg)) });
      data = await res.json().catch(() => null);
    } catch (e) {
      a.calls++; a.http.threw = (a.http.threw || 0) + 1; a.error = e.message; continue;
    }
    const ms = Date.now() - t0;
    a.calls++; a.ms.push(ms);
    a.http[res.status] = (a.http[res.status] || 0) + 1;

    if (!res.ok) {
      a.error = data?.error?.message || JSON.stringify(data || {}).slice(0, 200);
      console.log(`\n── rep${rep} ${key}: HTTP ${res.status} in ${ms}ms — ${a.error}`);
      continue;
    }

    // ⚠️ THINKING TOKENS ARE OUTPUT TOKENS. usage.output_tokens already includes them; the thinking
    // blocks are counted separately only to explain the number, never added to it.
    a.input += data?.usage?.input_tokens ?? 0;
    a.output += data?.usage?.output_tokens ?? 0;
    const blocks = data?.content ?? [];
    a.thinkingBlocks += blocks.filter((b) => b.type === 'thinking' || b.type === 'redacted_thinking').length;
    if (data?.stop_reason === 'max_tokens') a.truncated++;

    const raw = (arm.prefilled ? '[' : '') + blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let parsed = null;
    try { parsed = JSON.parse(stripFences(raw)); } catch { parsed = null; }
    if (parsed && !Array.isArray(parsed)) parsed = null;
    if (!parsed) { a.parseFail++; console.log(`   rep${rep} ${key}: parse FAILED (stop_reason=${data?.stop_reason})`); continue; }
    a.parseOk++;

    for (const row of parsed) {
      const i = Number(row?.i);
      if (!Number.isInteger(i) || i < 0 || i >= items.length) continue;
      const it = items[i];
      const src = sourceTextFor(it);
      const v = validateHeadline(row?.headline, src, allowedFor(it));
      a.scoredTotal++;
      if (v.ok) a.passed++; else a.reasons[v.reason] = (a.reasons[v.reason] || 0) + 1;
      if (validateFacts(row?.facts, src)) a.factsTraceable++; else a.factsDropped++;
      a.prodAgree = a.prodAgree || { bothPass: 0, bothFail: 0, armFailedProdPassed: 0, armPassedProdFailed: 0 };
      const prodOk = it.prod_status === 'original';
      if (v.ok && prodOk) a.prodAgree.bothPass++;
      else if (!v.ok && !prodOk) a.prodAgree.bothFail++;
      else if (!v.ok && prodOk) a.prodAgree.armFailedProdPassed++;
      else a.prodAgree.armPassedProdFailed++;
      if (examples.length < 600) examples.push({ arm: key, rep, seq: it.seq, ok: v.ok,
        prod: it.prod_status, reason: v.reason ?? null, source: it.source_name || it.source,
        headline: String(row?.headline || '') });
    }
    console.log(`   rep${rep} ${key}: ${ms}ms in=${data?.usage?.input_tokens} out=${data?.usage?.output_tokens}`
      + ` published ${a.passed}/${a.scoredTotal} (cumulative)`);
  }
}

// ─── The comparison ─────────────────────────────────────────────────────────
const med = (xs) => xs.length ? [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] : null;
console.log('\n' + '='.repeat(104));
console.log('SUMMARY — ' + batches.length + ' batch(es) of ' + N + ' real items');
console.log('='.repeat(104));

const rows = [...agg.values()].map((a) => ({
  arm: a.key,
  model: a.model.replace('claude-haiku-', 'h'),
  http: Object.entries(a.http).map(([k, v]) => `${k}x${v}`).join(' '),
  calls: a.calls,
  med_ms: med(a.ms),
  in_avg: a.parseOk + a.parseFail ? Math.round(a.input / (a.parseOk + a.parseFail)) : '—',
  out_avg: a.parseOk + a.parseFail ? Math.round(a.output / (a.parseOk + a.parseFail)) : '—',
  think: a.thinkingBlocks || '',
  trunc: a.truncated || '',
  parse: `${a.parseOk}ok/${a.parseFail}fail`,
  published: a.scoredTotal ? `${a.passed}/${a.scoredTotal} (${(100 * a.passed / a.scoredTotal).toFixed(0)}%)` : '—',
  cost: a.input || a.output ? '$' + cost(a.model, { input: a.input, output: a.output }).toFixed(6) : '—',
}));
console.table(rows);

for (const a of agg.values()) {
  if (Object.keys(a.reasons).length) {
    console.log(`${a.key} rejections: ` + Object.entries(a.reasons).sort((x, y) => y[1] - x[1])
      .map(([k, v]) => `${k}=${v}`).join(', '));
  }
  if (a.error) console.log(`${a.key} error: ${a.error}`);
  if (a.prodAgree) {
    const g = a.prodAgree;
    console.log(`${a.key} vs PRODUCTION's own verdict on the same items: `
      + `both published ${g.bothPass}, both rejected ${g.bothFail}, `
      + `⚠️ arm rejected what production published ${g.armFailedProdPassed}, `
      + `arm published what production rejected ${g.armPassedProdFailed}`);
  }
}

const A = agg.get('A');
if (A && A.scoredTotal) {
  console.log('\n' + '-'.repeat(104));
  for (const r of agg.values()) {
    if (r.key === 'A' || !r.scoredTotal) continue;
    const cA = cost(A.model, { input: A.input, output: A.output }) / A.calls;
    const cR = cost(r.model, { input: r.input, output: r.output }) / r.calls;
    const pubA = A.passed / A.scoredTotal, pubR = r.passed / r.scoredTotal;
    console.log(`\n${r.key} vs A:`);
    console.log(`   input/call    ${Math.round(A.input / A.calls)} → ${Math.round(r.input / r.calls)}`
      + `  (${(100 * (r.input / r.calls) / (A.input / A.calls) - 100).toFixed(1)}%)`);
    console.log(`   output/call   ${Math.round(A.output / A.calls)} → ${Math.round(r.output / r.calls)}`
      + `  (${(100 * (r.output / r.calls) / (A.output / A.calls) - 100).toFixed(1)}%)`);
    console.log(`   $/call        $${cA.toFixed(6)} → $${cR.toFixed(6)}  (${(cR / cA).toFixed(3)}x — rate card alone predicts 0.100x)`);
    console.log(`   median ms     ${med(A.ms)} → ${med(r.ms)}`);
    console.log(`   published     ${(100 * pubA).toFixed(0)}% → ${(100 * pubR).toFixed(0)}%`);
    // ⚠️ THE BILL IS PER CALL; THE PRODUCT'S COST IS PER PUBLISHED HEADLINE. A cheaper call that
    // publishes fewer rewrites is not cheaper — the fallback costs a call and publishes the source's
    // own headline, which is the thing the rewrite existed to replace.
    if (pubA > 0 && pubR > 0) {
      console.log(`   $ per PUBLISHED headline  $${(cA / (pubA * N)).toFixed(6)} → $${(cR / (pubR * N)).toFixed(6)}`
        + `  (${((cR / pubR) / (cA / pubA)).toFixed(3)}x)`);
    }
  }
}

import('node:fs').then((fs) => {
  fs.writeFileSync('scripts/tmp/compare-haiku-results.json',
    JSON.stringify({ at: new Date().toISOString(), N, reps: batches.length,
      arms: [...agg.values()].map(({ ms, ...k }) => ({ ...k, med_ms: med(ms) })), examples }, null, 2));
  console.log('\nper-headline detail → scripts/tmp/compare-haiku-results.json');
});
