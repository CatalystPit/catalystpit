// WHICH HAIKU, AND THE REQUEST SHAPE THAT MODEL ACCEPTS — the two are not separable.
//
// Haiku 5.5 bills $0.10/$0.50 per MTok at or below a 100K prompt against 4.5's $1/$5. Measured on
// this product's own traffic (scripts/compare-haiku-5-5.mjs, 4 batches of 15 real primary_events
// rows, scored by validateHeadline): 80% published on 4.5 -> 82% on 5.5, $0.010128 -> $0.001161 per
// call (0.115x), median latency 11,483ms -> 5,065ms.
//
// ⚠️ THE MODEL ID IS NOT A DROP-IN SWAP. Three things 4.5 accepts, 5.5 rejects or breaks on, each
// confirmed against the live API rather than assumed:
//
//   1. temperature            -> HTTP 400 "`temperature` is deprecated for this model."
//   2. assistant prefill      -> HTTP 400 "This model does not support assistant message prefill.
//                                The conversation must end with a user message."  (4/4 calls)
//   3. adaptive thinking is ON BY DEFAULT and thinking tokens bill as OUTPUT. With it on, every one
//      of 4 calls hit max_tokens and returned an unparseable body — at 4096, DOUBLE this product's
//      production ceiling of 2048. It is disabled explicitly, not left to the default.
//
// Because the shape is model-specific, ROLLBACK CANNOT BE A MODEL STRING ALONE. Setting
// ANTHROPIC_HAIKU_MODEL=claude-haiku-4-5-20251001 restores the 4.5 id AND its temperature AND its
// prefill together, because buildBody reads the model to decide the shape. A rollback that swapped
// only the id would leave 4.5 running at default temperature with no prefill — a third configuration
// that was never measured, which is the kind of "rollback" that makes an incident worse.

export const HAIKU_5_5 = 'claude-haiku-5-5';
export const HAIKU_4_5 = 'claude-haiku-4-5-20251001';

/** The model every Haiku call site uses. Override in the environment to roll back without a deploy. */
export const MODEL = process.env.ANTHROPIC_HAIKU_MODEL || HAIKU_5_5;

/** 4.5 takes temperature and a prefill; 5.5 takes neither. */
export const isLegacyHaiku = (model = MODEL) => /^claude-haiku-4-5/.test(String(model));

// 5.5's tokenizer produces more output tokens for the same content — measured at +2.1% on batches of
// 15 and +21% on a mixed sample, and ONE of four calls was truncated at production's max_tokens of
// 2048. max_tokens is a ceiling, not a charge: unused headroom costs nothing, a truncated JSON body
// costs the whole call and publishes nothing. So 5.5 gets headroom.
const HEADROOM = 1.5;

/**
 * One request body for both models, shaped for whichever is in use.
 * @param {{maxTokens:number, system?:string, user:string, prefill?:string|null,
 *          temperature?:number|null, model?:string}} o
 *   prefill is the character 4.5 is primed with to force a bare JSON value ('[' or '{'). It is
 *   IGNORED on 5.5, so callers must read the response through textOf, which re-attaches it only
 *   when it was actually sent.
 */
export function buildBody({ maxTokens, system = null, user, prefill = null, temperature = 0.2, model = MODEL }) {
  const legacy = isLegacyHaiku(model);
  const out = {
    model,
    max_tokens: legacy ? maxTokens : Math.round(maxTokens * HEADROOM),
    messages: [{ role: 'user', content: user }],
  };
  if (system) out.system = system;
  if (legacy) {
    if (temperature != null) out.temperature = temperature;
    if (prefill) out.messages.push({ role: 'assistant', content: prefill });
  } else {
    // Explicit, not default. See note 3 above.
    out.thinking = { type: 'disabled' };
  }
  return out;
}

/**
 * The assistant text of a response, with the prefill re-attached when it was sent.
 *
 * ⚠️ NEVER data.content[0].text. That indexes the FIRST block, and the first block is a thinking
 * block whenever thinking is on — so the old readers in headline-writer and x-reply-context would
 * have returned reasoning text, or undefined, instead of the answer. Filtering by type is correct
 * whatever the thinking setting happens to be, which is the point: it cannot be broken by a default
 * changing underneath it.
 */
export function textOf(data, { prefill = null, model = MODEL } = {}) {
  const blocks = Array.isArray(data?.content) ? data.content : [];
  const text = blocks.filter((b) => b?.type === 'text').map((b) => b?.text || '').join('');
  return (isLegacyHaiku(model) && prefill ? prefill : '') + text;
}
