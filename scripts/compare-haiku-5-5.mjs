// HAIKU 4.5 vs HAIKU 5.5 — a controlled comparison on this product's own traffic.
//
//   node --env-file=.env.local scripts/compare-haiku-5-5.mjs [--n=12] [--arms=A,B,C,D]
//
// ⚠️ THIS SPENDS REAL MONEY. Every arm is a billed API call. Defaults are small on purpose.
//
// ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
//
// anthropic_usage shows 77,095 calls since 2026-09-17, all on claude-haiku-4-5, costing ~$123 at
// $1/$5 per MTok. Haiku 5.5 is $0.10/$0.50 at or below a 100K prompt — a tenth — so the headline
// arithmetic says the same traffic would have cost ~$12. Two documented facts attack that number
// and neither is visible without measuring:
//
//   1. A NEWER TOKENIZER counts the same text as about 30% more tokens. The bill is per token, so
//      a 10x cheaper rate is not a 10x cheaper bill.
//   2. ADAPTIVE THINKING IS ON BY DEFAULT on Haiku 5.5, and thinking tokens bill as OUTPUT. Output
//      is already 58% of this product's bill ($71.52 of $123). Default-on thinking could erase the
//      saving entirely, or not — the only way to know is to read usage off a real response.
//
// ── AND TWO THINGS BREAK BEFORE PRICE EVEN MATTERS ──────────────────────────
//
// src/lib/headline-writer.mjs — 63% of all spend — sends BOTH of these, and Haiku 5.5 rejects each
// with a 400:
//
//   temperature: 0.2                              non-default sampling parameter
//   { role: 'assistant', content: '[' }           assistant prefill, used to force a bare JSON array
//
// The prefill is not decoration. generateBatch re-attaches the '[' and parses the result as a JSON
// array; without the prefill the model is free to wrap the array in prose or a code fence, which is
// why stripFences exists. Arm B sends the production body unchanged to prove the rejection rather
// than assert it; arms C and D are the migration candidates.
//
// ⚠️ QUALITY IS SCORED BY THE PRODUCT'S OWN GATE, NOT BY MY OPINION. Every candidate headline goes
// through validateHeadline from headline-writer.mjs — the same grounding, predicate and modality
// checks that decide whether a rewrite is published or thrown away for the source's own headline.
// A model that writes beautiful prose this gate rejects is worse than useless here, because a
// rejected rewrite costs a call and publishes nothing.

import { neon } from '@neondatabase/serverless';
import { buildUserMessage, validateHeadline, validateFacts } from '../src/lib/headline-writer.mjs';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const KEY = process.env.ANTHROPIC_API_KEY;
const N = Number(process.argv.find((a) => a.startsWith('--n='))?.slice(4) || 12);
const ARMS = (process.argv.find((a) => a.startsWith('--arms='))?.slice(7) || 'A,B,C,D').split(',');

if (!KEY) { console.error('no ANTHROPIC_API_KEY'); process.exit(1); }

// Published rates, $ per million tokens. 5.5's tier applies at or below a 100K prompt; this
// product's average prompt is ~670 tokens, so the cheaper tier is the right one to quote.
const RATES = {
  'claude-haiku-4-5-20251001': { in: 1.00, out: 5.00 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50 },
};
const cost = (model, u) => (u.input / 1e6) * RATES[model].in + (u.output / 1e6) * RATES[model].out;

// ─── The system prompt, read from the module rather than copied ─────────────
// A copy here would be a second prompt that silently drifts from the one in production — the exact
// failure this repo has already paid for twice with its Form 4 parsers.
const SYSTEM = await (async () => {
  const src = await import('node:fs').then((fs) => fs.readFileSync('src/lib/headline-writer.mjs', 'utf8'));
  const block = src.match(/const SYSTEM = \[([\s\S]*?)\]\.join\('\\n'\);/);
  if (!block) throw new Error('SYSTEM block not found in headline-writer.mjs');
  // Evaluate just the array literal, with the two constants it interpolates.
  const HEADLINE_TARGET = 78, MAX_HEADLINE = 90;
  // eslint-disable-next-line no-eval
  return eval(`[${block[1]}]`).join('\n');
})();

const sql = neon(process.env.DATABASE_URL);

// ─── Representative real inputs ─────────────────────────────────────────────
const items = await sql.query(`
  select seq, source, source_name, headline, source_headline, summary, tickers
    from primary_events
   where summary is not null and length(summary) > 200
     and source_kind <> 'sec'
   order by seq desc limit $1`, [N]);
if (!items.length) { console.error('no items'); process.exit(1); }
console.log(`${items.length} real items from primary_events (seq ${items[items.length - 1].seq}..${items[0].seq})`);

const userMessage = buildUserMessage(items);
const sourceTextFor = (it, i) => {
  const parts = [`[${i}] SOURCE: ${it.source_name || it.source}`, `HEADLINE: ${it.source_headline || it.headline}`];
  if (it.summary) parts.push(`SUMMARY: ${String(it.summary).slice(0, 700)}`);
  return parts.join('\n');
};
const allowedFor = (it) => (Array.isArray(it.tickers) ? it.tickers
  : String(it.tickers || '').replace(/[{}]/g, '').split(',').filter(Boolean));

// ─── The arms ───────────────────────────────────────────────────────────────
const arms = {
  // Production, unchanged. The control.
  A: {
    label: 'Haiku 4.5 — production body (temperature + prefill)',
    model: 'claude-haiku-4-5-20251001',
    body: () => ({
      model: 'claude-haiku-4-5-20251001', max_tokens: 2048, temperature: 0.2, system: SYSTEM,
      messages: [{ role: 'user', content: userMessage }, { role: 'assistant', content: '[' }],
    }),
    prefilled: true,
  },
  // The same body against 5.5. Expected to fail; sent to prove it.
  B: {
    label: 'Haiku 5.5 — production body UNCHANGED (expected 400)',
    model: 'claude-haiku-5-5',
    body: () => ({
      model: 'claude-haiku-5-5', max_tokens: 2048, temperature: 0.2, system: SYSTEM,
      messages: [{ role: 'user', content: userMessage }, { role: 'assistant', content: '[' }],
    }),
    prefilled: true,
    expectFailure: true,
  },
  // Migration candidate, defaults: no sampling param, no prefill, adaptive thinking ON (the default).
  C: {
    label: 'Haiku 5.5 — migrated, thinking at its default',
    model: 'claude-haiku-5-5',
    body: () => ({
      model: 'claude-haiku-5-5', max_tokens: 2048, system: SYSTEM,
      messages: [{ role: 'user', content: userMessage }],
    }),
    prefilled: false,
  },
  // Migration candidate with thinking off — accepted at effort high or below.
  D: {
    label: 'Haiku 5.5 — migrated, thinking disabled',
    model: 'claude-haiku-5-5',
    body: () => ({
      model: 'claude-haiku-5-5', max_tokens: 2048, system: SYSTEM,
      thinking: { type: 'disabled' },
      messages: [{ role: 'user', content: userMessage }],
    }),
    prefilled: false,
  },
};

const stripFences = (s) => String(s || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

const results = [];
for (const key of ARMS) {
  const arm = arms[key];
  if (!arm) continue;
  const t0 = Date.now();
  let res, data;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(arm.body()),
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    results.push({ key, ...arm, status: 'threw', error: e.message, ms: Date.now() - t0 });
    continue;
  }
  const ms = Date.now() - t0;

  if (!res.ok) {
    results.push({ key, label: arm.label, model: arm.model, status: res.status, ms,
      error: data?.error?.message || JSON.stringify(data)?.slice(0, 300), expectFailure: arm.expectFailure });
    console.log(`\n── ${key}: ${arm.label}\n   HTTP ${res.status} in ${ms}ms\n   ${data?.error?.message || ''}`);
    continue;
  }

  // ⚠️ THINKING TOKENS ARE OUTPUT TOKENS. usage.output_tokens already includes them, so the bill is
  // read from output_tokens and the thinking blocks are counted separately only to explain it.
  const u = {
    input: data?.usage?.input_tokens ?? 0,
    output: data?.usage?.output_tokens ?? 0,
    cacheRead: data?.usage?.cache_read_input_tokens ?? 0,
    cacheWrite: data?.usage?.cache_creation_input_tokens ?? 0,
  };
  const blocks = data?.content ?? [];
  const thinkingBlocks = blocks.filter((b) => b.type === 'thinking' || b.type === 'redacted_thinking');
  const textBlocks = blocks.filter((b) => b.type === 'text');
  const raw = (arm.prefilled ? '[' : '') + (textBlocks.map((b) => b.text).join('') || '');

  let parsed = null, parseError = null;
  try { parsed = JSON.parse(stripFences(raw)); } catch (e) { parseError = e.message; }
  if (parsed && !Array.isArray(parsed)) { parseError = 'not an array'; parsed = null; }

  // Score with the product's own gate.
  let scored = { total: 0, passed: 0, reasons: {}, headlines: [] };
  if (parsed) {
    for (const row of parsed) {
      const i = Number(row?.i);
      if (!Number.isInteger(i) || i < 0 || i >= items.length) continue;
      const it = items[i];
      const src = sourceTextFor(it, i);
      const v = validateHeadline(row?.headline, src, allowedFor(it));
      scored.total++;
      if (v.ok) scored.passed++;
      else scored.reasons[v.reason] = (scored.reasons[v.reason] || 0) + 1;
      scored.headlines.push({ i, ok: v.ok, reason: v.reason ?? null, headline: String(row?.headline || ''),
        facts: validateFacts(row?.facts, src) ? 'traceable' : 'dropped' });
    }
  }

  const r = { key, label: arm.label, model: arm.model, status: res.status, ms, usage: u,
    stopReason: data?.stop_reason, thinking: thinkingBlocks.length, parseError, scored,
    cost: cost(arm.model, u) };
  results.push(r);

  console.log(`\n── ${key}: ${arm.label}`);
  console.log(`   HTTP ${res.status} · ${ms}ms · stop_reason=${data?.stop_reason}`);
  console.log(`   tokens: in ${u.input} · out ${u.output}${thinkingBlocks.length ? ` (${thinkingBlocks.length} thinking block(s))` : ''}`
    + `${u.cacheRead || u.cacheWrite ? ` · cache r${u.cacheRead}/w${u.cacheWrite}` : ''}`);
  console.log(`   cost this call: $${r.cost.toFixed(6)}`);
  console.log(`   parse: ${parseError ? '❌ ' + parseError : '✅ JSON array of ' + parsed.length}`);
  if (scored.total) {
    console.log(`   validateHeadline: ${scored.passed}/${scored.total} published`
      + (Object.keys(scored.reasons).length ? ` · rejected: ${Object.entries(scored.reasons).map(([k, v]) => `${k}=${v}`).join(', ')}` : ''));
  }
}

// ─── The comparison ─────────────────────────────────────────────────────────
console.log('\n' + '═'.repeat(100));
console.log('SUMMARY');
console.log('═'.repeat(100));
const ok = results.filter((r) => r.status === 200);
console.table(results.map((r) => ({
  arm: r.key,
  model: r.model.replace('claude-', ''),
  status: r.status,
  ms: r.ms,
  in: r.usage?.input ?? '—',
  out: r.usage?.output ?? '—',
  published: r.scored ? `${r.scored.passed}/${r.scored.total}` : '—',
  cost: r.usage ? '$' + r.cost.toFixed(6) : '—',
})));

const A = ok.find((r) => r.key === 'A');
for (const r of ok) {
  if (!A || r.key === 'A') continue;
  const inRatio = r.usage.input / A.usage.input;
  const outRatio = r.usage.output / A.usage.output;
  console.log(`\n${r.key} vs A (the control):`);
  console.log(`   input tokens  ${A.usage.input} → ${r.usage.input}  (${(inRatio * 100 - 100).toFixed(1)}% — the tokenizer claim is ~+30%)`);
  console.log(`   output tokens ${A.usage.output} → ${r.usage.output}  (${(outRatio * 100 - 100).toFixed(1)}%)`);
  console.log(`   cost          $${A.cost.toFixed(6)} → $${r.cost.toFixed(6)}  (${(r.cost / A.cost).toFixed(2)}x — a flat rate swap would predict 0.10x)`);
  console.log(`   latency       ${A.ms}ms → ${r.ms}ms`);
  console.log(`   published     ${A.scored.passed}/${A.scored.total} → ${r.scored.passed}/${r.scored.total}`);
  // ⚠️ THE BILL IS PER CALL, BUT THE PRODUCT'S COST IS PER PUBLISHED HEADLINE. A cheaper call that
  // publishes fewer rewrites is not cheaper; the fallback costs a call and publishes the source's
  // own headline instead.
  if (A.scored.passed && r.scored.passed) {
    const perA = A.cost / A.scored.passed, perR = r.cost / r.scored.passed;
    console.log(`   $ per PUBLISHED headline  $${perA.toFixed(6)} → $${perR.toFixed(6)}  (${(perR / perA).toFixed(2)}x)`);
  }
}

// Extrapolate honestly: the measured ratio applied to the real 90-day bill, not the rate card.
const best = ok.filter((r) => r.key !== 'A').sort((a, b) => a.cost - b.cost)[0];
if (A && best) {
  console.log(`\nExtrapolation — 90 days of news-headline-rewrite cost $77.23 at the 4.5 rate.`);
  console.log(`   measured ratio ${(best.cost / A.cost).toFixed(3)}x  →  ~$${(77.23 * best.cost / A.cost).toFixed(2)} on arm ${best.key}`);
  console.log(`   (a flat rate-card swap would have predicted $7.72; the difference is the tokenizer and thinking)`);
}
console.log('\n⚠️ ONE BATCH IS NOT AN EVAL. These are single calls on one set of items. Treat the token');
console.log('   ratios as reliable and the published-rate difference as a signal that needs repeating');
console.log('   across several batches before any call site is migrated.');
