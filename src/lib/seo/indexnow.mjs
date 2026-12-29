// INDEXNOW — TELL BING A URL CHANGED, INSTEAD OF WAITING TO BE RECRAWLED.
//
// ⚠️ WHY THIS IS IMPLEMENTABLE AND SEARCH CONSOLE IS NOT. Every other measurement in the SEO program
// is blocked on credentials nobody has provisioned: the Search Console API needs a service account,
// Bing Webmaster Tools has no property at all. IndexNow needs NEITHER. The protocol's whole identity
// check is a key hosted on the site itself, so the only prerequisite is a file we can commit — which
// is why this is the one discovery improvement that can ship end to end today, and why its result is
// a real HTTP status rather than a guess.
//
// ⚠️ THE KEY IS PUBLIC BY DESIGN AND IS NOT A SECRET. It is served at /<key>.txt for anyone to read;
// that is how Bing verifies the submitter controls the host. It therefore lives in the repo as a
// constant AND as public/<key>.txt, and verify-indexnow.mjs asserts the two match — a key that has
// drifted from its file fails every submission with 403 and nothing else would notice.
//
// ── WHAT THIS DELIBERATELY DOES NOT DO ─────────────────────────────────────
//
// ⚠️ IT DOES NOT SUBMIT THE SITEMAP. 19,808 URLs resubmitted on a schedule is exactly the abuse the
// brief forbids and the protocol's own guidance warns about: IndexNow is for "this URL changed
// since you last saw it", and a host that says everything changed every day is saying nothing.
//
// ⚠️ AND IT DOES NOT CLAIM TO INDEX ANYTHING. A 200 means the submission was accepted, nothing
// more. Indexing remains the engine's decision, so the heartbeat note records what was submitted
// and what the endpoint answered, and never that a page was indexed.

import { recentCatalystRows } from './catalyst-discovery.mjs';
import { newsStories } from './news-discovery.mjs';
import { storyPath } from '../research/filing-stories.mjs';

/**
 * The shared endpoint. A submission here is forwarded to every participating engine (Bing, Yandex,
 * Seznam, Naver), which is strictly better than posting to each: one request, and we do not have to
 * track which engines exist this year.
 */
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

/** Hosted at /<key>.txt. Public, not a credential. See the note above. */
export const INDEXNOW_KEY = '7e64ec67d2dbc36d058e7dcdafb433ce';

export const INDEXNOW_HOST = 'www.catalystpit.com';
export const keyLocation = () => `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`;

/** The protocol's own per-request ceiling. */
export const MAX_URLS_PER_REQUEST = 10_000;

/**
 * Our own ceiling, which is lower than the protocol's and is a policy rather than a limit.
 *
 * ⚠️ 2,000 WAS WRONG, AND THE BASELINE CAUGHT IT BEFORE THE FIRST REAL RUN. The figure was written
 * from the assumption that "a day's genuine change is tens to a few hundred tickers". Measured
 * against the live database through scripts/seo-baseline.mjs, the two-day window the cron submits
 * holds 2,009 symbols — because one news event tags many tickers at once, so news alone moves
 * thousands of pages a week (3,037 in seven days, 6,913 in thirty). A 2,000 cap would therefore have
 * clipped real change on the very first run.
 *
 * 5,000 is set from that measurement: comfortably above a real two-day window, still less than the
 * protocol's 10,000, and still far below the 11,792-page indexable corpus — so a run that wants to
 * submit more than this is describing a bug rather than a day's news, which is the only thing the
 * cap is for. The overflow is REPORTED rather than silently dropped either way.
 */
export const DAILY_SUBMISSION_CAP = 5_000;

/** What the endpoint's status codes mean, so a heartbeat can say something useful. */
export const STATUS_MEANING = Object.freeze({
  200: 'accepted',
  202: 'accepted, key validation pending',
  400: 'bad request — malformed payload',
  403: 'key not valid — the key file does not match',
  422: 'URLs do not belong to the host, or the key does not match the host',
  429: 'too many requests — submitting too often',
});

const isOurUrl = (u) => {
  try { return new URL(u).host === INDEXNOW_HOST; } catch { return false; }
};

/**
 * Submit a list of changed URLs.
 *
 * ⚠️ EVERY URL IS CHECKED AGAINST OUR OWN HOST BEFORE IT IS SENT. A single foreign URL in the list
 * makes the endpoint answer 422 and rejects the WHOLE batch, so one bad row would discard a day's
 * real submissions. They are filtered out and counted instead.
 *
 * @returns {{ok:boolean, status:number|null, meaning:string, submitted:number, rejected:number,
 *   capped:number, reason:string|null}}
 */
export async function submitUrls(urls, { fetchImpl = fetch, cap = DAILY_SUBMISSION_CAP, dry = false } = {}) {
  const unique = [...new Set((Array.isArray(urls) ? urls : []).map((u) => String(u || '').trim()).filter(Boolean))];
  const mine = unique.filter(isOurUrl);
  const rejected = unique.length - mine.length;
  const limit = Math.min(cap, MAX_URLS_PER_REQUEST);
  const list = mine.slice(0, limit);
  const capped = mine.length - list.length;

  if (!list.length) {
    return { ok: true, status: null, meaning: 'nothing to submit', submitted: 0, rejected, capped, reason: null };
  }
  if (dry) {
    return { ok: true, status: null, meaning: 'dry run', submitted: list.length, rejected, capped, reason: null };
  }

  try {
    const r = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: INDEXNOW_HOST,
        key: INDEXNOW_KEY,
        keyLocation: keyLocation(),
        urlList: list,
      }),
    });
    const meaning = STATUS_MEANING[r.status] || `unexpected status ${r.status}`;
    // 200 and 202 are both acceptance. Everything else is a failure that must reach the heartbeat,
    // because a submitter failing 403 forever looks exactly like one that is working.
    const ok = r.status === 200 || r.status === 202;
    return {
      ok, status: r.status, meaning, submitted: ok ? list.length : 0,
      rejected, capped, reason: ok ? null : meaning,
    };
  } catch (e) {
    return {
      ok: false, status: null, meaning: 'request failed', submitted: 0, rejected, capped,
      reason: String(e?.message || e).slice(0, 120),
    };
  }
}

/**
 * The URLs that genuinely changed in the last `hours`, from the same per-ticker modification dates
 * the sitemap's `lastmod` is built from.
 *
 * ⚠️ ONE SOURCE OF TRUTH FOR "CHANGED". tickerLastModified() reads the max insider filing date, 8-K
 * filed date, congressional disclosure date and news published date per symbol — the four things
 * that actually alter a ticker page's crawlable content. Deriving "changed" any other way here
 * would let the sitemap and the submissions disagree about which pages moved.
 *
 * ⚠️ AND THE WINDOW IS IN WHOLE DAYS BECAUSE THE DATA IS. Those are DATES, not timestamps, so an
 * hour-precise window is a false precision: 36 hours and 24 hours select the same rows for most of
 * the day. The default covers yesterday and today, which is what a daily job needs in order not to
 * miss a filing that landed after the previous run.
 */
export function changedTickerUrls(lastModified, { days = 2, now = Date.now(), pathFor, eligibleSymbols } = {}) {
  return recentCatalystRows(lastModified, { days, now, eligibleSymbols })
    .map(({ symbol, path }) => `https://${INDEXNOW_HOST}${pathFor ? pathFor(symbol) : path}`);
}

// New, indexable accession-specific pages only; unchanged older dossiers stay in the rolling sitemap.
export function changedEventUrls(events, { now = Date.now(), days = 2 } = {}) {
  return events.filter(e=>e.indexable && /^\/catalysts\/\d{10}-\d{2}-\d{6}$/.test(e.path) && Date.parse(e.filedAt)<=now && Date.parse(e.filedAt)>=now-days*86400000)
    .sort((a,b)=>b.filedAt.localeCompare(a.filedAt)).map(e=>`https://${INDEXNOW_HOST}${e.path}`);
}

// Same original editorial eligibility and date window as the news sitemap.
export function changedEditorialUrls({now=Date.now(),stories}={}){
  return [...new Set(newsStories(now,stories).map(s=>`https://${INDEXNOW_HOST}${storyPath(s)}`))];
}

/** One line for the heartbeat: what was sent and what the endpoint said. Never claims indexing. */
export function indexNowNote(r, { windowDays } = {}) {
  if (!r) return 'no result';
  const parts = [];
  if (r.submitted) parts.push(`submitted ${r.submitted}`);
  else parts.push('submitted 0');
  if (windowDays) parts.push(`changed in ${windowDays}d`);
  if (r.status != null) parts.push(`HTTP ${r.status}`);
  parts.push(r.meaning);
  if (r.capped) parts.push(`${r.capped} over cap NOT sent`);
  if (r.rejected) parts.push(`${r.rejected} foreign URL(s) dropped`);
  return parts.join(' · ');
}

