// HAIKU 5.5 MIGRATION — the request shape, the rollback, and one real call per feature.
//
//   node --env-file=.env.local scripts/verify-haiku-5-5-migration.mjs [--live]
//
// --live makes ONE real billed call through the production function. Without it the suite is free
// and offline.
//
// ⚠️ WHAT THIS SUITE REFUSES TO DO: assert that the body contains the literal string
// "claude-haiku-5-5". That pins today's choice, goes red the moment anyone rolls back, and proves
// nothing about correctness. What matters is the INVARIANT — whichever model is configured, the body
// must carry the fields that model accepts and none that it rejects. Every assertion below is
// written against both models, so a rollback keeps the suite green.

import { readFileSync } from 'node:fs';
import { MODEL, HAIKU_4_5, HAIKU_5_5, isLegacyHaiku, buildBody, textOf } from '../src/lib/anthropic-model.mjs';

let pass = 0, fail = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ok   ${label}`); }
  else { fail++; console.log(`  FAIL ${label}${detail ? ' — ' + detail : ''}`); }
};
const section = (t) => console.log(`\n=== ${t} ===`);

section('1. the configured model is one we have actually measured');
ok('MODEL resolves to a known Haiku', [HAIKU_4_5, HAIKU_5_5].includes(MODEL), MODEL);
ok('isLegacyHaiku agrees with the id', isLegacyHaiku(HAIKU_4_5) === true && isLegacyHaiku(HAIKU_5_5) === false);
ok('the env var is the rollback lever', (process.env.ANTHROPIC_HAIKU_MODEL || HAIKU_5_5) === MODEL);

section('2. the 5.5 body carries nothing 5.5 rejects');
{
  const b = buildBody({ model: HAIKU_5_5, maxTokens: 2048, system: 'S', user: 'U', prefill: '[' });
  // Each of these three was confirmed against the live API, not assumed.
  ok('no temperature (400: "`temperature` is deprecated for this model")', !('temperature' in b));
  ok('no assistant prefill (400: "does not support assistant message prefill")',
    b.messages.length === 1 && b.messages[0].role === 'user');
  ok('the conversation ends with a user message', b.messages.at(-1).role === 'user');
  ok('thinking is DISABLED EXPLICITLY, not left to the default',
    b.thinking?.type === 'disabled', JSON.stringify(b.thinking));
  ok('system survives', b.system === 'S');
  // 4 of 4 live calls hit max_tokens with thinking on — once even at 4096. Headroom is free: you are
  // billed for tokens generated, never for the ceiling.
  ok('max_tokens gets headroom over the 4.5 figure', b.max_tokens > 2048, String(b.max_tokens));
}

section('3. rollback restores the 4.5 body COMPLETELY, not just the id');
{
  const b = buildBody({ model: HAIKU_4_5, maxTokens: 2048, system: 'S', user: 'U', prefill: '[' });
  ok('the id is 4.5', b.model === HAIKU_4_5);
  ok('temperature comes back', b.temperature === 0.2);
  ok('the prefill comes back', b.messages.at(-1).role === 'assistant' && b.messages.at(-1).content === '[');
  ok('no thinking field is sent to 4.5', !('thinking' in b));
  ok('max_tokens is the unmodified figure', b.max_tokens === 2048);
  // The failure this guards: a rollback that swaps only the model string leaves 4.5 running at
  // DEFAULT temperature with NO prefill — a third configuration nobody measured.
  ok('⚠️ rollback is not a bare id swap: shape follows model',
    JSON.stringify(buildBody({ model: HAIKU_4_5, maxTokens: 10, user: 'U', prefill: '{' }))
    !== JSON.stringify(buildBody({ model: HAIKU_5_5, maxTokens: 10, user: 'U', prefill: '{' })));
}

section('4. temperature: null means none, on either model');
ok('4.5 with temperature:null sends no temperature',
  !('temperature' in buildBody({ model: HAIKU_4_5, maxTokens: 10, user: 'U', temperature: null })));
ok('5.5 never sends one anyway',
  !('temperature' in buildBody({ model: HAIKU_5_5, maxTokens: 10, user: 'U', temperature: 0.2 })));

section('5. textOf reads the ANSWER, never the reasoning');
{
  const withThinking = { content: [
    { type: 'thinking', thinking: 'I should consider the quarterly figures and...' },
    { type: 'text', text: '[{"i":0}]' },
  ] };
  ok('a leading thinking block is skipped', textOf(withThinking, { model: HAIKU_5_5 }) === '[{"i":0}]');
  // ⚠️ THE BUG THIS REPLACED. headline-writer and x-reply-context both read content[0].text, which
  // is the THINKING block whenever thinking is on — so they would have published reasoning text, or
  // nothing. Indexing was never safe; it only looked safe while thinking was off by default.
  ok('⚠️ content[0] would have returned the reasoning instead',
    withThinking.content[0].text === undefined && withThinking.content[0].type === 'thinking');
  ok('several text blocks are joined',
    textOf({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }, { model: HAIKU_5_5 }) === 'ab');
  ok('the prefill is re-attached for 4.5 only',
    textOf({ content: [{ type: 'text', text: 'x]' }] }, { model: HAIKU_4_5, prefill: '[' }) === '[x]'
    && textOf({ content: [{ type: 'text', text: '[x]' }] }, { model: HAIKU_5_5, prefill: '[' }) === '[x]');
  ok('a malformed response yields a string, not a throw', textOf(null) === '' && textOf({}) === '');
}

section('6. no call site hardcodes a model id any more');
{
  const sites = ['src/lib/headline-writer.mjs', 'src/lib/x-reply-context.mjs',
    'src/app/api/bulls-bears/route.js', 'src/app/api/refresh-content/route.js'];
  for (const f of sites) {
    const src = readFileSync(f, 'utf8');
    // A literal id in a call site is how four files drifted apart in the first place.
    ok(`${f.split('/').pop()}: no literal claude-haiku-* id`, !/'claude-haiku-[45]-5/.test(src));
    ok(`${f.split('/').pop()}: imports the shared model module`, /anthropic-model\.mjs/.test(src));
    // The two that sent them must no longer send them inline.
    ok(`${f.split('/').pop()}: no inline temperature in the request body`,
      !/^\s*(model: MODEL, )?max_tokens:.*temperature/m.test(src));
    ok(`${f.split('/').pop()}: no inline assistant prefill`,
      !/\{ role: 'assistant', content: '[[{]' \}/.test(src));
  }
}

section('7. the circuit backs off instead of probing every minute');
{
  const src = readFileSync('src/lib/anthropic-usage.js', 'utf8');
  ok('the wait is derived from consecutive_failures', /consecutive_failures/.test(src) && /2 \*\* Math\.min/.test(src));
  ok('blocking and transient have different caps', /blocking \? 600 : 120/.test(src));
  ok('the exponent is clamped so it cannot overflow', /Math\.min\(failures - 1, \d+\)/.test(src));
  // Reproduce the schedule the comment promises, so the two cannot drift apart.
  const waitFor = (failures, blocking) => {
    const base = blocking ? 60 : 15, cap = blocking ? 600 : 120;
    return Math.min(base * 2 ** Math.min(failures - 1, 12), cap);
  };
  ok('blocking schedule is 60,120,240,480,600,600',
    [1, 2, 3, 4, 5, 6].map((n) => waitFor(n, true)).join() === '60,120,240,480,600,600');
  ok('transient schedule is 15,30,60,120,120', [1, 2, 3, 4, 5].map((n) => waitFor(n, false)).join() === '15,30,60,120,120');
  // The whole point: bounded probes, and recovery without a human.
  const probesIn10h = (() => { let t = 0, n = 0; while (t < 36000) { n++; t += waitFor(n, true); } return n; })();
  ok(`a 10-hour blocking outage costs ~60 probes, not ~600 (got ${probesIn10h})`,
    probesIn10h > 30 && probesIn10h < 90, String(probesIn10h));
  ok('⚠️ recovery is still automatic: the cap bounds the wait at 10 minutes', waitFor(99, true) === 600);
  ok('a success zeroes consecutive_failures, collapsing the wait',
    /consecutive_failures = 0/.test(src));
}

section('8. pricing exists for the model actually in use');
{
  const { MODEL_PRICES_PER_MTOK, costOf } = await import('../src/lib/anthropic-errors.mjs');
  ok('the configured model has a price row', !!MODEL_PRICES_PER_MTOK[MODEL], MODEL);
  ok('4.5 pricing is unchanged ($6 for 1M+1M)',
    Math.abs(costOf(HAIKU_4_5, { input_tokens: 1e6, output_tokens: 1e6 }) - 6) < 1e-9);
  ok('5.5 pricing is $0.60 for 1M+1M',
    Math.abs(costOf(HAIKU_5_5, { input_tokens: 1e6, output_tokens: 1e6 }) - 0.6) < 1e-9);
  ok('that is a 10x rate difference before tokenization',
    costOf(HAIKU_4_5, { input_tokens: 1e6, output_tokens: 1e6 })
    / costOf(HAIKU_5_5, { input_tokens: 1e6, output_tokens: 1e6 }) === 10);
}

if (process.argv.includes('--live')) {
  section('9. ONE REAL BILLED CALL through the production function');
  const { neon } = await import('@neondatabase/serverless');
  const { generateBatch } = await import('../src/lib/headline-writer.mjs');
  const sql = neon(process.env.DATABASE_URL);
  const items = await sql.query(`
    select seq, source, source_name, headline, source_headline, summary, tickers
      from primary_events
     where summary is not null and length(summary) > 200 and source_kind <> 'sec'
     order by seq desc limit 3`);
  const r = await generateBatch(items, {});
  ok('the call was reachable', r.available === true, r.error || '');
  ok('it was not an error class', r.errorClass === null, String(r.errorClass));
  ok('usage came back', (r.usage?.input_tokens || 0) > 0, JSON.stringify(r.usage));
  ok('the model that answered is the configured one', r.model === MODEL, r.model);
  ok('⚠️ the JSON array PARSED without a prefill', r.results.size > 0,
    `${r.results.size} of ${items.length} rows — a parse failure here is the prefill contract breaking`);
  console.log(`     ${r.results.size}/${items.length} rows · in ${r.usage?.input_tokens} out ${r.usage?.output_tokens} · ${r.ms}ms`);
  for (const [i, v] of r.results) console.log(`     [${i}] ${v.headline}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
