// ── WHO RECORDED THIS FUNNEL EVENT, AND CAN WE TELL? ───────────────────────
//
// ⚠️ THE PROBLEM THIS EXISTS TO MAKE SOLVABLE, STATED AS IT ACTUALLY STANDS.
//
// conversion_events held 38 rows when this was written. Every one of them: event `upsell_view`,
// surface `ticker`, user_id null, tier null. They differ in exactly one respect — their timestamp —
// and the timestamps have the shape of automation, with ten rows between 02:05 and 02:15 at
// ten-second spacing and eight more at almost exactly five-minute intervals from 04:06 to 04:39.
//
// Twenty of them are known to have been written by a harness. WHICH twenty cannot be determined
// from the table, because the table stores nothing that distinguishes one caller from another. So
// deleting rows would mean guessing, and the instruction is explicit: remove only records
// CONCLUSIVELY identified as tests, and preserve real visitor data. Guessing fails both halves — it
// destroys evidence and it manufactures a clean number that nobody verified.
//
// ⚠️ SO NOTHING IS DELETED, AND THE REPORT STOPS COUNTING WHAT IT CANNOT VOUCH FOR.
//
// Three states, and the middle one is the honest home for everything already in the table:
//
//   web           a request whose user agent is an ordinary browser. Counted in the funnel.
//   bot           a request whose user agent identifies a crawler, fetcher or monitor. Recorded,
//                 labelled, and excluded from the funnel — a crawler that executes JavaScript and
//                 renders an upsell prompt has viewed nothing, and on a site whose own measurements
//                 drive crawler traffic deliberately, this is not a rare case.
//   unclassified  recorded before this column existed. Reported SEPARATELY and never added to the
//                 funnel, because its provenance is genuinely unknown rather than probably fine.
//
// ⚠️ AND A USER AGENT IS A CLAIM, NOT A FACT. Anything can send any string, so `web` means "did not
// say it was a bot" and nothing stronger. That is enough for the one job here — keeping the obvious
// machines out of a conversion rate — and it must not be described as anything more in the report.

/** The states a recorded event can carry. */
export const CONVERSION_SOURCES = Object.freeze(['web', 'bot', 'unclassified']);

// Matched case-insensitively against the user agent. Deliberately broad on the generic tokens
// (`bot`, `crawler`, `spider`) because a false `bot` costs one uncounted view while a false `web`
// inflates the only conversion number the business has.
//
// ⚠️ `preview` AND `lighthouse` ARE HERE ON PURPOSE. A link unfurler and a performance audit both
// load the page and run its scripts, and neither is a person considering a subscription.
const BOT_PATTERNS = [
  'bot', 'crawler', 'spider', 'slurp', 'crawl', 'fetcher', 'scraper',
  'googlebot', 'bingbot', 'applebot', 'duckduckbot', 'yandex', 'baiduspider',
  'gptbot', 'oai-searchbot', 'chatgpt', 'perplexity', 'claudebot', 'claude-web',
  'anthropic', 'ccbot', 'amazonbot', 'bytespider', 'meta-externalagent',
  'facebookexternalhit', 'twitterbot', 'linkedinbot', 'slackbot', 'discordbot',
  'telegrambot', 'whatsapp', 'embedly', 'preview', 'lighthouse', 'pagespeed',
  'headlesschrome', 'phantomjs', 'puppeteer', 'playwright', 'selenium',
  'python-requests', 'curl/', 'wget', 'go-http-client', 'java/', 'okhttp',
  'uptime', 'pingdom', 'monitor', 'statuscake', 'newrelic', 'datadog',
  'axios', 'node-fetch', 'got (', 'postman', 'insomnia',
];

/**
 * Classify a request's user agent.
 *
 * ⚠️ AN ABSENT USER AGENT IS `bot`, NOT `web`. Every real browser sends one; a request without one
 * is a script that did not bother. Defaulting the unknown case to the counted state is how a funnel
 * acquires numbers nobody can account for, which is the condition this module was written to end.
 *
 * @param {string|null|undefined} ua
 * @returns {'web'|'bot'}
 */
export function classifyConversionSource(ua) {
  const s = String(ua ?? '').trim().toLowerCase();
  if (!s) return 'bot';
  for (const p of BOT_PATTERNS) if (s.includes(p)) return 'bot';
  return 'web';
}

/** Is this one of the states the column may hold? */
export const isConversionSource = (v) => CONVERSION_SOURCES.includes(String(v));
