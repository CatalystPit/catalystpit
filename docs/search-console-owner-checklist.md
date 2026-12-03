# Search Console: the actions only you can take

Everything in this file needs a signed-in browser. Nothing here can be done from a Claude Code
session, and that is the only reason it is a checklist rather than a script — each item was checked
for an automatable path first and has none.

What has already been verified from the session, so you do not need to re-check it:
**all eight representative URLs answer 200, say `index, follow`, name themselves as canonical, carry
JSON-LD, appear in `sitemap.xml` and serve from the edge cache at 70–87 ms.** Zero technical
blockers. `node scripts/measure-indexing-surface.mjs --twice` reproduces that in about 20 seconds.

The distinction that matters: **technical readiness is ours and it is now clean. Confirmed indexing
is Google's, and only Search Console reports it.** Zero observed appearances in a public search is
not evidence of a penalty — a new domain whose research pages were published this week has no
expected position yet, and `site:` queries are a sampled, throttled estimate Google itself warns
against reading as a count.

---

## 1. URL Inspection — ten URLs, once

Open <https://search.google.com/search-console> → the `catalystpit.com` domain property →
**URL Inspection** (the search box at the top). Paste each URL, read the verdict, and only then
press **Request Indexing**.

For each one, the three things worth reading are: **Coverage** (is it indexed, and if not, what
reason), **Page fetch / Crawled as** (Googlebot smartphone should have fetched it successfully), and
**Enhancements** (whether the structured data was parsed).

| # | URL | what it tests | published |
|---|---|---|---|
| 1 | `https://www.catalystpit.com/` | the entry point | before this week |
| 2 | `https://www.catalystpit.com/ticker/AAPL` | the largest template, 1,555 words, 13 h2, 29 dates | improved this week |
| 3 | `https://www.catalystpit.com/ticker/NVDA` | the same template, a different company | improved this week |
| 4 | `https://www.catalystpit.com/institutions/berkshire-hathaway` | **a profile route that was uncacheable and 63 words until today** | new today |
| 5 | `https://www.catalystpit.com/politicians/C001055` | **the other one, which had no heading at all** | new today |
| 6 | `https://www.catalystpit.com/institutions` | the curated 13F directory | last week |
| 7 | `https://www.catalystpit.com/consensus` | the differentiated product | last week |
| 8 | `https://www.catalystpit.com/screener` | 1,959 words, 85 ticker links | earlier |
| 9 | `https://www.catalystpit.com/heatmap` | the one room still thin at 713 words | earlier |
| 10 | `https://www.catalystpit.com/ticker/ZZZZZZ` | **the control. It must report "Excluded by 'noindex' tag"** | unchanged |

Row 10 is the one to read most carefully, and it should FAIL to be indexed. `/ticker/ZZZZZZ` is not
a security, serves 85 words and is deliberately `noindex`. If Search Console reports it as indexed,
the indexability gate is not working and that is worth telling me.

**Request Indexing on rows 4 and 5 only.** Those two URLs changed from a loading skeleton into a
page with research on it today; the rest are either unchanged or already submitted. Google's quota
is roughly ten requests a day per property and submitting unchanged pages spends it for nothing.

## 2. Sitemaps — confirm the file was read

**Indexing → Sitemaps.** `https://www.catalystpit.com/sitemap.xml` should be listed with status
**Success** and a discovered-URL count near **12,046**. It grew by 207 today (51 manager profiles,
156 member profiles).

If the count is far below 12,046, the read was truncated and that is a real finding. If the sitemap
is not listed at all, submit that exact URL.

## 3. Page Indexing — read the reasons, not the number

**Indexing → Pages.** The number to look for is not "how many are indexed" but **which reasons
appear under "Why pages aren't indexed"**. Three of them would be genuinely useful to me:

- **"Crawled — currently not indexed"** on ticker pages. This is the thin-content verdict. It would
  tell us the indexability gate needs to be stricter than "one dataset", which is a decision I would
  otherwise be guessing at.
- **"Discovered — currently not indexed"** in volume. This is a crawl-budget verdict, and the fix is
  the caching work already done plus fewer advertised URLs, not more content.
- **"Duplicate, Google chose a different canonical"**. If this names `/ticker/BRK-B` against
  `/ticker/BRK.B`, we have a share-class duplicate worth collapsing — I found that both spellings
  serve a page with its own self-canonical, and chose not to change it without evidence that it
  matters.

## 4. Performance — the first real demand data

**Performance → Search results**, last 3 months, then **+ New → Page** and filter on
`/institutions/` and `/politicians/`. Today that will be empty or nearly so; the value is the
baseline.

Three exports would unblock most of what I currently cannot measure. **Export → Download CSV** on
each:

1. **Queries** — gives impressions, clicks, CTR and average position per query, which is the only
   honest source for a branded/nonbranded split.
2. **Pages** — tells us which templates earn impressions, which is what should decide whether the
   manager directory expands past the curated 51 and which part of the thin ticker tail is worth
   strengthening next.
3. **Search appearance** — reports whether any rich result is being granted.

Drop the CSVs anywhere in the repo and I can read them directly. That is the single highest-value
thing on this page: every prioritisation decision I have made this week was made on coverage data
because demand data does not exist yet.

## 5. Bing — the property does not exist, and it is ten minutes

Checked today: no `msvalidate.01` meta on the live site, `/BingSiteAuth.xml` returns 404, no `_bing`
DNS record. **The site has never been added**, which also means our IndexNow submissions are
accepted and invisible to us — 207 profile URLs were submitted and accepted today, and I cannot see
what Bing did with any of them.

<https://www.bing.com/webmasters> → **Import from Google Search Console** is the fast path, because
the domain is already verified there. Bing also feeds ChatGPT's and Copilot's web results, so this
is the only place AI-surface indexing becomes observable at all.

## 6. If you want me to read any of this directly

Two options, in increasing order of effort and of what they unlock:

- **Paste or commit the CSV exports.** Zero new credentials, works today, covers queries, pages and
  appearance.
- **A Google Cloud service account** with the Search Console API enabled, added as a **full user**
  on the domain property, with its JSON in `GOOGLE_SERVICE_ACCOUNT_JSON`. That makes impressions,
  clicks, position and index coverage queryable on a schedule instead of by hand.

I have not created either, and would not without you asking — a new credential is your decision, not
a convenience I should take.

---

*Written 2026-12-03 at commit `ab9918aa`. The readiness claims in this file were measured, not
assumed: `node scripts/measure-indexing-surface.mjs --twice` and
`node scripts/measure-business-outcomes.mjs` reproduce them.*
