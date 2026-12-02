// ── THE SENTENCE THAT ANSWERS THE QUESTION PEOPLE ACTUALLY TYPE ────────────
//
// ⚠️ /fear-greed SERVED 538 CRAWLABLE WORDS, A SCORE, FIVE ZONE LABELS AND NOT ONE SENTENCE
// STATING THE READING. Measured on production as Googlebot at 375364c8: the number 34 appeared in
// an SVG text node beside the word FEAR, three comparison figures sat under the labels "PREVIOUS
// CLOSE", "1 WEEK AGO" and "1 MONTH AGO" — and the DATES those three comparisons refer to were in
// the payload and rendered nowhere at all. There were zero <time> elements on a page whose entire
// subject is a number attached to a day.
//
// A reader can see a dial. An answer engine, a snippet and a voice assistant cannot: they need a
// sentence, and if the page does not supply one they either skip it or compose their own out of
// whatever fragments are nearest. This file supplies it, from the published payload only.
//
// ── FIVE RULES ─────────────────────────────────────────────────────────────
//
//   1. NOTHING IS SAID THAT THE PAYLOAD DOES NOT CONTAIN. No interpretation of what a fear reading
//      implies, no "investors are nervous", no what-it-means-for-stocks. The index publishes a
//      number, a zone and a set of components; this is those facts in a grammatical order.
//
//   2. AN UNAVAILABLE INDEX GETS A SENTENCE TOO, AND IT IS NOT A NUMBER. The index fails closed by
//      design — "no stored index" is never a 50 and never a guess — so the prose has to fail closed
//      with it. Returning a cheerful "neutral" would undo the one thing the store is careful about.
//
//   3. DIRECTION IS COMPUTED, NEVER ASSUMED. The first draft of this work described a reading of
//      34 against a previous close of 28 as "down from" — in a report, out loud, before the
//      arithmetic was checked. 34 is higher than 28. A sentence that states a direction must
//      derive it from the two numbers it is comparing.
//
//   4. A ZONE CHANGE IS WORTH A CLAUSE; A ZONE NON-CHANGE IS NOT. "Still in Fear" earns its words;
//      "moved from Fear to Fear" does not.
//
//   5. NO COMPARISON IS INVENTED WHEN ITS POINT IS MISSING. A missing week-ago reading means the
//      clause is omitted, not estimated from the month-ago one.

const fin = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const r0 = (v) => (fin(v) === null ? null : Math.round(Number(v)));

/** Lower case for mid-sentence use; the payload's zone labels are shouted for the dial. */
const zoneWord = (z) => {
  const s = String(z?.label ?? z ?? '').trim();
  if (!s) return null;
  return s.toLowerCase();
};

const longDay = (iso) => {
  if (!iso) return null;
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
};

/**
 * Rule 3 — the direction of a change, derived rather than described.
 * @returns {{word: string, delta: number}|null}
 */
export function move(now, then) {
  const a = fin(now);
  const b = fin(then);
  if (a === null || b === null) return null;
  const delta = Math.round(a) - Math.round(b);
  if (delta === 0) return { word: 'unchanged from', delta: 0 };
  return { word: delta > 0 ? 'up from' : 'down from', delta };
}

/**
 * The index reading as one or two sentences of plain prose, or an explicit unavailable statement.
 *
 * @param {object|null} data the /api/fear-greed public payload
 * @returns {string|null}
 */
export function readingSummary(data) {
  if (!data || typeof data !== 'object') return null;

  // Rule 2 — fail closed in words as well as in numbers.
  if (data.available === false) {
    const why = data.reason === 'insufficient-components'
      ? 'too few components could be calculated from the latest session, so no score is published'
      : 'it has not been calculated yet';
    return `The Catalyst Pit Fear & Greed Index is currently unavailable: ${why}. `
      + 'No reading is estimated in its place.';
  }

  const score = r0(data.score);
  const zone = zoneWord(data.zone);
  if (score === null || !zone) return null;

  const when = longDay(data.asOf);
  const total = Array.isArray(data.components) ? data.components.length : null;
  const have = fin(data.componentCount);

  let s = `The Catalyst Pit Fear & Greed Index reads ${score} out of 100 — ${zone} — `
    + (when ? `as of the ${when} close.` : 'on its most recent daily calculation.');

  const prev = data.comparisons?.previousClose;
  const m = move(data.score, prev?.score);
  if (m) {
    const prevZone = zoneWord(prev?.zone);
    s += ` That is ${m.word} ${r0(prev.score)}`;
    const prevDay = longDay(prev?.date);
    if (prevDay) s += ` at the previous close on ${prevDay}`;
    // Rule 4 — a zone change is the part worth naming.
    if (prevZone && prevZone !== zone) s += `, moving out of ${prevZone}`;
    s += '.';
  }

  // Rule 5 — each clause appears only if its point exists.
  const far = [];
  for (const [label, point] of [['a week ago', data.comparisons?.weekAgo], ['a month ago', data.comparisons?.monthAgo]]) {
    const v = r0(point?.score);
    if (v === null) continue;
    const z = zoneWord(point?.zone);
    far.push(`${v}${z ? ` (${z})` : ''} ${label}`);
  }
  if (far.length) s += ` It was ${far.join(' and ')}.`;

  if (have !== null && total) {
    s += ` The reading is the equal-weighted mean of ${have} of ${total} components, `
      + 'each scored against its own two-year distribution; a component without enough data is '
      + 'reported as unavailable rather than estimated.';
  }
  return s;
}

/**
 * The most recent readings, newest first, for a compact dated table.
 *
 * ⚠️ THE HISTORY ARRAY IS ALREADY IN THE PAYLOAD — 504 dated points of it — AND IT REACHED THE PAGE
 * AS A CHART AND NOTHING ELSE. A line drawing is the right presentation for 504 points and it is
 * unreadable to everything that is not a pair of eyes, so the last two weeks are also published as
 * dated rows. That is not duplication for a crawler's benefit: "where has this been recently" is
 * the second question every reader of an index asks, and the chart answers it only approximately.
 *
 * @param {object|null} data
 * @param {{limit?: number}} opts
 * @returns {{date: string, score: number, zone: string|null}[]}
 */
export function recentReadings(data, { limit = 10 } = {}) {
  const hist = Array.isArray(data?.history) ? data.history : [];
  const zones = Array.isArray(data?.zones) ? data.zones : [];
  const zoneFor = (v) => {
    for (const z of zones) if (fin(z?.max) !== null && v <= Number(z.max)) return z.label ?? null;
    return zones.length ? (zones[zones.length - 1].label ?? null) : null;
  };
  return hist
    .filter((p) => p?.date && fin(p.score) !== null)
    .slice(-Math.max(0, limit))
    .reverse()
    .map((p) => ({ date: String(p.date).slice(0, 10), score: Number(p.score), zone: zoneFor(Number(p.score)) }));
}
