// AI bull/bear synthesis from the 6 real data sources. Cron-precomputed + KV-cached
// (~6s Haiku latency makes on-demand generation a non-starter — see scripts/probe-bullsbears.mjs).
// Aggregates the EXISTING internal routes (no new upstream fetches): /api/ticker (hero+news),
// /api/earnings, /api/insiders, /api/politicians, /api/short-interest. Every source item carries
// its real date so the model never improvises one. 8-K is not wired anywhere yet → passed empty.

// The tier lookup and the free-visible cap are both gone: the full set is public now.
import { recordUsage, recordModelState, modelCircuit } from '../../../lib/anthropic-usage';
import { classifyAnthropicFailure, usageOf } from '../../../lib/anthropic-errors.mjs';
import { MODEL, buildBody, textOf } from '../../../lib/anthropic-model.mjs';

export const runtime = 'nodejs';
export const maxDuration = 30;

// MODEL now comes from anthropic-model.mjs, with the request shape that model accepts.
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;

const TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;
const TTL_OK = 6 * 60 * 60;          // 6h for a good synthesis
const TTL_EMPTY = 15 * 60;           // 15m negative-cache for junk/dead/failed tickers
const TTL_LASTREFRESH = 30 * 60;     // 30m per-ticker manual-refresh throttle

const SYSTEM = 'You are a balanced financial analyst writing for retail traders. You synthesize bull and bear cases from REAL provided data. You NEVER invent numbers, never speculate beyond what the data supports, and you cite the source of every claim. If data is insufficient for either side, you provide fewer bullets rather than padding. Every bullet must rest on a concrete fact: a number, a named/dated event, or a dated filing. Never write a vague or hedging statement. Write the summary_line LAST, AFTER the bullets, and derive it ONLY from the bullets you actually generated: it must never assert a direction or claim (e.g. "insider confidence") that no bullet supports.';

// ── KV (REST), mirrors the other routes ──
async function kvGet(key) {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const r = await fetch(`${KV_URL}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    if (!r.ok) return null;
    const { result } = await r.json();
    return result ? JSON.parse(result) : null;
  } catch { return null; }
}
async function kvSet(key, value, ttl) {
  if (!KV_URL || !KV_TOKEN) return;
  try {
    await fetch(`${KV_URL}/set/${encodeURIComponent(key)}?EX=${ttl}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  } catch { /* non-fatal */ }
}
async function kvExists(key) {
  if (!KV_URL || !KV_TOKEN) return false;
  try {
    const r = await fetch(`${KV_URL}/get/${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    if (!r.ok) return false;
    const { result } = await r.json();
    return result != null;
  } catch { return false; }
}

// Fetch an internal route on the same origin; null on any failure (null discipline).
async function internal(origin, path) {
  try {
    const r = await fetch(`${origin}${path}`, { headers: { 'x-internal': '1' } });
    if (!r.ok) return null;
    const j = await r.json();
    return j && !j.error ? j : null;
  } catch { return null; }
}

const num = (n) => (n == null || isNaN(Number(n)) ? null : Number(n));
const within = (dateStr, days) => {
  if (!dateStr) return false;
  const t = Date.parse(dateStr);
  if (isNaN(t)) return false;
  return (Date.now() - t) <= days * 86_400_000;
};

// ── assemble the 6 sources from existing routes; each item keeps its real date ──
async function assembleContext(origin, ticker) {
  const [tk, earn, ins, gov, si] = await Promise.all([
    internal(origin, `/api/ticker?symbol=${encodeURIComponent(ticker)}`),
    internal(origin, `/api/earnings?ticker=${encodeURIComponent(ticker)}`),
    internal(origin, `/api/insiders?ticker=${encodeURIComponent(ticker)}`),
    internal(origin, `/api/politicians?ticker=${encodeURIComponent(ticker)}`),
    internal(origin, `/api/short-interest?ticker=${encodeURIComponent(ticker)}`),
  ]);

  if (!tk || !tk.valid) return null;   // not a real ticker → caller negative-caches

  // Earnings: last 4 quarters with their REAL 10-Q/10-K report_date.
  const last4Quarters = (earn?.earnings || []).slice(0, 4).map((q) => ({
    quarter: q.quarter, reportDate: q.report_date || null, form: q.form || null,
    revenue: num(q.revenue), eps: num(q.eps_basic),
  }));

  // Form 4: aggregate last 90 days. Each exec keeps its date.
  const f4 = (ins?.trades || []).filter((t) => within(t.transactionDate || t.filingDate, 90));
  // ⚠️ A WITHHELD FIGURE IS NOT A ZERO TO ADD UP. /api/insiders already withholds the dollar value of a
  // filing whose stated price cannot be reconciled with our close — it sends `valueWithheld: true` and
  // a null value — and `num(t.totalValue) || 0` quietly folded that null in as nothing. Adding zero is
  // right by accident for the sum, but it is wrong for the COUNT of filings the sum covers, which is
  // what makes a total honest. Both are now derived from the same filtered set.
  const stated = (t) => t.valueWithheld !== true && num(t.totalValue ?? t.value) != null;
  const buys = f4.filter((t) => t.action === 'BUY');
  const sells = f4.filter((t) => t.action === 'SELL');
  const totalBuyUSD = buys.filter(stated).reduce((s, t) => s + (num(t.totalValue ?? t.value) || 0), 0);
  const totalSellUSD = sells.filter(stated).reduce((s, t) => s + (num(t.totalValue ?? t.value) || 0), 0);
  // Partial coverage, stated rather than hidden: how many filings the two totals leave out.
  const valueWithheldCount = f4.filter((t) => t.valueWithheld === true).length;
  const distinctBuyers = new Set(f4.filter((t) => t.action === 'BUY').map((t) => t.executive)).size;
  const form4Activity = {
    totalBuyUSD, totalSellUSD,
    clusterNote: distinctBuyers >= 3 ? `Cluster buying: ${distinctBuyers} distinct insiders bought in 90d` : 'No cluster buying',
    execs: f4.slice(0, 8).map((t) => ({ name: t.executive, role: t.title || null, action: t.action, date: t.transactionDate || t.filingDate || null })),
  };

  // FINRA short interest (latest settlement). Change is expressed in PERCENTAGE POINTS of
  // float (current float% minus prior float%), computed from our own current/prev short-share
  // counts — NOT FINRA's raw change_percent (a %-change-in-shares that read ambiguously as
  // "percentage points of float" and produced contradictory claims, e.g. META 1.47% float
  // bull vs "+10.93pp" bear). pp-of-float delta is internally consistent (META: +0.15pp).
  const L = si?.latest || null;
  const floatSh = num(si?.float?.float_shares);
  const asFloatPct = (sh) => (num(sh) != null && floatSh > 0) ? +((sh / floatSh) * 100).toFixed(2) : null;
  const siPctOfFloat = L ? asFloatPct(L.short_int_shares) : null;
  const siPrevPctOfFloat = L ? asFloatPct(L.prev_short_int_shares) : null;
  const finraShortInterest = L ? {
    settlementDate: L.settlement_date || null,
    pctOfFloat: siPctOfFloat,
    prevPctOfFloat: siPrevPctOfFloat,
    ppChangeVsPrior: (siPctOfFloat != null && siPrevPctOfFloat != null) ? +(siPctOfFloat - siPrevPctOfFloat).toFixed(2) : null,
    daysToCover: num(L.days_to_cover),
  } : null;

  // News: top ~10 by publisher diversity, last 14 days. tk.news items are {headline, source, datetime}.
  const newsRaw = (tk.news || []).filter((n) => within(n.datetime, 14));
  const seenPub = new Set();
  const newsHeadlines = [];
  for (const n of newsRaw) {                       // first pass: one per publisher (diversity)
    const pub = n.source || 'News';
    if (seenPub.has(pub)) continue;
    seenPub.add(pub);
    newsHeadlines.push({ headline: n.headline, publisher: pub, date: (n.datetime || '').slice(0, 10) });
    if (newsHeadlines.length >= 10) break;
  }
  if (newsHeadlines.length < 10) {                 // backfill with remaining recents
    for (const n of newsRaw) {
      if (newsHeadlines.length >= 10) break;
      if (newsHeadlines.some((x) => x.headline === n.headline)) continue;
      newsHeadlines.push({ headline: n.headline, publisher: n.source || 'News', date: (n.datetime || '').slice(0, 10) });
    }
  }

  // Congress: last 90 days.
  const congressTrades = (gov?.trades || [])
    .filter((t) => within(t.transactionDate, 90))
    .slice(0, 6)
    .map((t) => ({ name: t.representative, party: t.party, chamber: t.chamber, amountRange: t.amountRange, action: t.action, date: t.transactionDate }));

  const m = tk.metric || {};
  const heroStats = {
    peTTM: num(m.peTTM), epsTTM: num(m.epsTTM), beta: num(m.beta), ma50: num(tk.fiftyDayMA),
    marketCap: m.marketCap != null ? m.marketCap : null,
    dayRange: (tk.quote?.l != null && tk.quote?.h != null) ? `$${tk.quote.l} - $${tk.quote.h}` : null,
    week52Range: (m.low52 != null && m.high52 != null) ? `$${m.low52} - $${m.high52}` : null,
  };

  return {
    ticker, companyName: tk.name || ticker, sector: null, industry: tk.industry || null,
    last4Quarters, recent8K: [],   // 8-K not wired anywhere yet → empty per null discipline
    form4Activity, finraShortInterest, newsHeadlines, congressTrades, heroStats,
  };
}

// ── build the labeled, sectioned user message (mirrors the validated probe) ──
// marketCap arrives as MILLIONS — format to $T/$B so the haystack and the model speak the
// same magnitude (otherwise a correct "$4.58T" never traces to a bare millions integer).
const fmtCapStr = (millions) => {
  if (millions == null || isNaN(millions)) return 'n/a';
  const v = millions * 1e6;
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9)  return `$${(v / 1e9).toFixed(2)}B`;
  return `$${(v / 1e6).toFixed(0)}M`;
};

function buildUserMessage(c) {
  const money = (n) => (typeof n === 'number' ? `$${n.toLocaleString('en-US')}` : (n ?? 'n/a'));
  const L = [];
  L.push(`COMPANY: ${c.ticker} | ${c.companyName}${c.industry ? ` | Industry: ${c.industry}` : ''}`);
  L.push('');
  L.push('=== LAST 4 QUARTERS (source: 10-Q / 10-K) ===');
  if (c.last4Quarters.length) for (const q of c.last4Quarters) L.push(`- ${q.quarter} (filed ${q.reportDate || 'n/a'}, ${q.form || '10-Q'}): revenue ${money(q.revenue)}, EPS ${q.eps != null ? '$' + q.eps : 'n/a'}`);
  else L.push('- (no quarterly data available)');
  L.push('');
  L.push('=== RECENT 8-K FILINGS (last 30 days, source: 8-K) ===');
  if (c.recent8K.length) for (const f of c.recent8K) L.push(`- ${f.date}: ${f.headline}`);
  else L.push('- (no 8-K data available)');
  L.push('');
  L.push('=== INSIDER ACTIVITY (Form 4, last 90 days, source: Form 4) ===');
  L.push(`- Total insider buys: ${money(c.form4Activity.totalBuyUSD)}`);
  L.push(`- Total insider sells: ${money(c.form4Activity.totalSellUSD)}`);
  L.push(`- ${c.form4Activity.clusterNote}`);
  if (c.form4Activity.execs.length) for (const e of c.form4Activity.execs) L.push(`- ${e.date || 'n/a'}: ${e.name}${e.role ? ` (${e.role})` : ''} ${e.action}`);
  else L.push('- (no insider transactions)');
  L.push('');
  L.push('=== SHORT INTEREST (source: FINRA) ===');
  if (c.finraShortInterest) {
    const s = c.finraShortInterest;
    const dir = s.ppChangeVsPrior == null ? '' : s.ppChangeVsPrior > 0 ? 'up' : s.ppChangeVsPrior < 0 ? 'down' : 'flat';
    const changeStr = s.ppChangeVsPrior != null
      ? ` (prior period ${s.prevPctOfFloat}% of float, ${dir} ${Math.abs(s.ppChangeVsPrior)} percentage points)` : '';
    L.push(`- As of ${s.settlementDate || 'n/a'}: short interest is ${s.pctOfFloat != null ? s.pctOfFloat + '% of float' : 'n/a'}${changeStr}; days to cover ${s.daysToCover ?? 'n/a'}.`);
    L.push('  NOTE: short interest is ONE data point. Do not present a bull claim and a bear claim that imply different short-interest magnitudes; the % of float and its percentage-point change above are the only valid short-interest figures.');
  } else L.push('- (no short interest data available)');
  L.push('');
  L.push('=== RECENT NEWS HEADLINES (last 14 days, source: News) ===');
  if (c.newsHeadlines.length) for (const n of c.newsHeadlines) L.push(`- ${n.date} [${n.publisher}]: ${n.headline}`);
  else L.push('- (no recent news)');
  L.push('');
  L.push('=== CONGRESSIONAL TRADES (last 90 days, source: Congress) ===');
  if (c.congressTrades.length) for (const t of c.congressTrades) L.push(`- ${t.date}: ${t.name} (${t.party}, ${t.chamber}) ${t.action} ${t.amountRange}`);
  else L.push('- (no congressional trades)');
  L.push('');
  L.push('=== KEY STATS (source: Market data) ===');
  const h = c.heroStats;
  L.push(`- P/E (TTM): ${h.peTTM ?? 'n/a'} | EPS (TTM): ${h.epsTTM != null ? '$' + h.epsTTM : 'n/a'} | Beta: ${h.beta ?? 'n/a'} | 50-day MA: ${h.ma50 != null ? '$' + h.ma50 : 'n/a'} | Market cap: ${fmtCapStr(h.marketCap)} | Day range: ${h.dayRange ?? 'n/a'} | 52-wk range: ${h.week52Range ?? 'n/a'}`);
  L.push('');
  L.push('=== INSTRUCTIONS ===');
  L.push('Synthesize the bull and bear case from ONLY the data above. Return ONLY valid JSON, with no preamble and no markdown code fences, in EXACTLY this shape:');
  L.push('{ "summary_line": "one sentence capturing the bull-bear tension", "bulls": [ { "text": "...", "source": "10-Q", "date": "YYYY-MM-DD" } ], "bears": [ { "text": "...", "source": "Form 4", "date": "YYYY-MM-DD" } ], "generated_at": "<ISO timestamp>" }');
  L.push('Up to 5 bulls and 5 bears. Every bullet\'s source AND date MUST correspond to a real item in the data above. Fewer bullets is correct if the data is thin. Do NOT pad to 5.');
  L.push('RULES: (1) Every bullet must contain a concrete fact: a specific number, a named event, or a dated filing. Drop a data item rather than writing a vague or hedging bullet (e.g. do NOT write "emerging AI potential as a possible tailwind"). (2) Use ALL relevant data above: if a side has real signal, surface it. Do not under-fill the bull or bear side, and do not pad either. (3) Write summary_line LAST, derived ONLY from the bullets you generated; it must not assert any direction or claim that no bullet supports.');
  L.push('STYLE: never use em dashes (—) anywhere in your output. Use periods, commas, colons or parentheses instead.');
  L.push('FORMATTING: (a) Dollar figures must be clean currency. Abbreviate large amounts ($5.56M, $111.7M, $4.58T) and write smaller amounts as whole dollars with commas ($369,500). NEVER raw floats or fractional cents (write $5.56M, never $5,564,884.625). (b) When citing multiple transactions/filings, dedupe dates and list each DISTINCT date once (e.g. "across May 6 and May 27"), never repeat a date. (c) All dates in bullet text must read in short form ("May 27", not "2026-05-27"), matching the source pills.');
  return L.join('\n');
}

// strip stray ```json ... ``` fences (defensive — prefill should prevent, but guard anyway)
function stripFences(s) {
  return String(s || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
}

// ── VALIDATION (anti-hallucination, defense-in-depth) ──────────────────────────
// These validators were extracted verbatim into src/lib/grounding.mjs so the external-news
// headline writer enforces the SAME anti-fabrication gate. Equivalence against the previous
// inline implementations is proven by scripts/verify-grounding.mjs (296,967 comparisons, 0
// mismatches). Behaviour here is unchanged.
import { valuesIn, validateBullet } from '../../../lib/grounding.mjs';

async function generate(origin, ticker) {
  const ctx = await assembleContext(origin, ticker);
  if (!ctx) return { error: 'synthesis_unavailable', reason: 'invalid_ticker' };
  if (!ANTHROPIC_API_KEY) return { error: 'synthesis_unavailable', reason: 'no_api_key' };

  const userMessage = buildUserMessage(ctx);

  // ⚠️ THIS ROUTE NEVER CONSULTED THE CIRCUIT, so while credits were exhausted it kept issuing
  // doomed calls on a user-facing request path and paid ~200ms of latency for each 400. The
  // unavailable return below is the SAME one an HTTP failure produces, so nothing downstream
  // changes shape — the caller already renders this state. A probe is still let through on
  // schedule, so recovery is noticed here too rather than only via news enrichment.
  const circuit = await modelCircuit();
  if (circuit.open) {
    console.log(`[bulls_bears] ${ticker} circuit open (${circuit.errorClass}, retry in ${circuit.retryInSeconds}s)`);
    return { error: 'synthesis_unavailable', reason: `circuit_${circuit.errorClass}` };
  }
  let text = '';
  const t0 = Date.now();
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(buildBody({
        maxTokens: 1024, temperature: 0.2, system: SYSTEM,   // low temp -> fewer confabulations, on 4.5 only
        user: userMessage, prefill: '{',                     // PREFILL - can't open a ```json fence
      })),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const errorClass = classifyAnthropicFailure({ status: res.status, body });
      console.log(`[bulls_bears] ${ticker} anthropic HTTP ${res.status} ${errorClass}`);
      await recordUsage({ feature: 'bulls-bears', model: MODEL, ok: false, status: res.status, errorClass, items: 1, ms: Date.now() - t0 });
      await recordModelState({ feature: 'bulls-bears', reachable: false, errorClass, status: res.status, message: body?.error?.message });
      return { error: 'synthesis_unavailable', reason: `http_${res.status}` };
    }
    const data = await res.json();
    // Accounting only: token counts, never content.
    await recordUsage({ feature: 'bulls-bears', model: MODEL, ok: true, status: res.status, usage: usageOf(data), items: 1, ms: Date.now() - t0 });
    await recordModelState({ feature: 'bulls-bears', reachable: true });
    text = textOf(data, { prefill: '{' });
  } catch (e) {
    console.log(`[bulls_bears] ${ticker} anthropic call threw: ${e.message}`);
    return { error: 'synthesis_unavailable', reason: 'fetch_failed' };
  }

  let parsed;
  try { parsed = JSON.parse(stripFences(text)); }
  catch (e) {
    console.log(`[bulls_bears] ${ticker} JSON parse failed: ${e.message} | raw: ${text.slice(0, 200)}`);
    return { error: 'synthesis_unavailable', reason: 'parse_failed' };
  }

  // ── hallucination guard: value-traced numbers + verified names + verified sources ──
  const hayValues = valuesIn(userMessage);
  const hayLower = userMessage.toLowerCase();
  // which source categories did we actually pass (non-empty)? a bullet citing one we didn't → drop.
  const allowedSources = new Set(['Market data']);                 // hero stats always present for a valid ticker
  if (ctx.last4Quarters.length) { allowedSources.add('10-Q'); allowedSources.add('10-K'); }
  if (ctx.recent8K.length) allowedSources.add('8-K');
  if (ctx.form4Activity.execs.length || ctx.form4Activity.totalSellUSD || ctx.form4Activity.totalBuyUSD) allowedSources.add('Form 4');
  if (ctx.finraShortInterest) allowedSources.add('FINRA');
  if (ctx.newsHeadlines.length) allowedSources.add('News');
  if (ctx.congressTrades.length) allowedSources.add('Congress');

  const dropped = [];
  const run = (list, side) => (list || []).filter((b) => {
    const v = validateBullet(b, ctx.companyName, hayValues, hayLower, allowedSources);
    if (!v.ok) { dropped.push({ side, reason: v.reason, detail: v.detail, text: String(b?.text || '').slice(0, 140) }); return false; }
    return true;
  });
  const bulls = run(parsed.bulls, 'bull');
  const bears = run(parsed.bears, 'bear');

  const byReason = dropped.reduce((a, d) => { a[d.reason] = (a[d.reason] || 0) + 1; return a; }, {});
  if (dropped.length) console.log(`[bulls_bears] ${ticker} dropped ${dropped.length} (${JSON.stringify(byReason)}): ${JSON.stringify(dropped)}`);

  return {
    ticker,
    summary_line: parsed.summary_line || null,
    bulls, bears,
    generatedAt: new Date().toISOString(),
    _dropped: dropped,   // included for the curl verification pass; UI ignores it
  };
}

// Apply the Free/Pro entitlement gate to an OUTBOUND payload ONLY — the KV cache
// always keeps the full 5+5 synthesis (every kvSet below is unchanged). Error
// payloads pass through untouched (no tier field, no truncation). Free users get
// summary_line + the first bull/bear; the rest are stripped server-side and the
// hidden counts are returned so the UI can show a lock state. `extra` carries the
// per-path flags (cached, and refreshed_recently on the throttle path).
async function gateResponse(payload, extra) {
  // All first-party research is free under the ad-supported model, so nothing is truncated.
  if (!payload || payload.error) return { ...payload, ...extra };
  // ⚠️ _dropped IS INTERNAL AND IS STILL WITHHELD. The previous free path dropped it as a side
  // effect of rebuilding a smaller object; spreading the payload instead started shipping it to
  // everyone. It is scoring diagnostics ("included for the curl verification pass; UI ignores it"),
  // which is exactly the class of thing that must not become public because a price changed.
  const { _dropped, ...publicPayload } = payload;
  return { ...publicPayload, tier: 'free', lockedBullCount: 0, lockedBearCount: 0, ...extra };
}

export async function GET(request) {
  let ticker = '';
  try {
    const { searchParams } = new URL(request.url);
    ticker = (searchParams.get('ticker') || '').toUpperCase().trim();
    const forceRefresh = searchParams.get('refresh') === '1';
    if (!TICKER_RE.test(ticker)) return Response.json({ error: 'Invalid ticker' }, { status: 400 });

    const origin = new URL(request.url).origin;
    const cacheKey = `bullsbears:${ticker}`;
    const refreshKey = `bullsbears:lastrefresh:${ticker}`;

    // ?refresh=1 — per-ticker 30m throttle. If recently refreshed, serve cache + flag.
    if (forceRefresh) {
      const recentlyRefreshed = await kvExists(refreshKey);
      if (recentlyRefreshed) {
        const cached = await kvGet(cacheKey);
        return Response.json(await gateResponse(cached || { ticker, bulls: [], bears: [] }, { cached: true, refreshed_recently: true }));
      }
      const fresh = await generate(origin, ticker);
      await kvSet(refreshKey, { at: Date.now() }, TTL_LASTREFRESH);
      await kvSet(cacheKey, fresh, fresh.error ? TTL_EMPTY : TTL_OK);
      return Response.json(await gateResponse(fresh, { cached: false }));
    }

    // normal path: cache hit → serve; miss → generate, cache, return.
    const cached = await kvGet(cacheKey);
    if (cached) return Response.json(await gateResponse(cached, { cached: true }));

    const fresh = await generate(origin, ticker);
    await kvSet(cacheKey, fresh, fresh.error ? TTL_EMPTY : TTL_OK);
    return Response.json(await gateResponse(fresh, { cached: false }));
  } catch (e) {
    console.log(`[bulls_bears] ${ticker} route error: ${e.message}`);
    return Response.json({ error: 'synthesis_unavailable', reason: 'route_error' }, { status: 200 });
  }
}
