# Organic acquisition follow-up: review before production
This supplements the existing read-only search observatory and growth ops, not another rank tracker or a new scheduled service. PR #65 is the baseline; do not claim improvement until comparable post-recrawl data exists.

## 1–2. Per-URL action queue
Download the current robots.txt and declared sitemap files once via normal read-only access. Save original Google/Bing page and query exports separately, plus reason-specific Google indexing example tables. Keep all exports and generated JSON private. Example:
```sh
node scripts/growth-followup.mjs --sitemaps /private/sitemaps \
  --robots /private/sitemaps/robots.txt --period "Google last 3 months through YYYY-MM-DD" \
  --google-page /private/Pages.csv --google-query /private/Queries.csv \
  --google-discovered /private/discovered.csv --google-crawled /private/crawled.csv \
  --observatory /private/search-audit.json --output /private/queue.json
```
Every distinct canonical-sitemap URL gets one action row, even when no measured performance is present. Priorities: actual sampled technical errors, observed top-10 zero-click page opportunities, examples of discovery/crawl exclusions, other intentional-exclusion checks, and monitor. Off-inventory observations are explicitly separate; do not request indexing before verifying canonical eligibility. Google query rows remain separate from page rows. Missing observations are not zero demand; capped examples are not a whole-engine census. This is a prioritization queue, not a finding that each page needs a title change.

Freeze the Dec 23 baseline; compare equal-duration date/device/country/search-type segments after recrawl. Inspect real snippets and search intent before another title edit. Avoid repeated resubmission and artificial lastmod updates. Existing generation applies to all eligible securities, not a curated stock list. Use the existing growth-ops comparison for measured before/after page and query cohorts.

## 3–4. Fresh, source-backed research and editorial outreach
The Matinas financing story distinguishes two conditional closing tranches, potential shares, existing-security price reset, and reported gross proceeds. It uses the same registered article, sitemap, RSS, machine-readable directory and ticker editorial-link mechanism as other filing stories. A separate editorial pitch is prepared privately; send only after owner approval and live verification. Neither this nor previous unsent pitches represents an earned link. Never contact BetterInvesting.net. No paid placements or promises. Use the existing growth desk for daily research across the ingested universe; prioritize material evidence, not capitalization. A dated story about one issuer does not imply all stocks filed today.

## 5. AI citation measurement
The queue contains every canonical ticker's six non-brand research prompts and a bounded, stable panel spanning ChatGPT, Gemini, Claude, Grok, Perplexity and Copilot: two prompts per sampled ticker, with observed page opportunities and a deterministic cross-universe sample. Panel entries are not results. When a real provider answer is available record exact platform, exact prompt, UTC observation date, explicit outcome and observed source URLs, separated by semicolons. CSV fields: platform,query,outcome,observed_at,cited_urls. Outcomes: cited or not-cited, only after inspecting the actual answer and its sources. Never submit private metrics or account identifiers to a third-party assistant. No scripted scraping, paid API, rank assertion or simulated citation. Pass --ai-observations to ingest the frozen panel; if the underlying panel changed, retain the original frozen JSON and validate against that panel, rather than mismatching dates. Keep Google/Bing aggregate AI reporting separate via the existing growth ops workflow. If service access is unavailable, leave the planned prompt untested; don't imply zero citations.

## 6. Social distribution
Ticker research now uses the existing ResearchShare component. Copy links stay canonical; X and Facebook sharing add public UTM source/medium/campaign tags when a valid Catalyst Pit production URL is supplied. The helper supports YouTube, Instagram, Facebook, X and LinkedIn for direct campaign preparation. The destination must be a canonical public ticker or research route; no private account or user data may appear. A tagged link is not a second canonical URL or a guarantee of channel attribution. Never generate sitemap entries with campaign tags.
```sh
node --input-type=module -e "import {campaignLink} from './src/lib/seo/share-links.mjs'; console.log(campaignLink('https://www.catalystpit.com/ticker/NVDA','youtube'))"
```
Use the tagged link in a surface that supports clickable outbound links (e.g., profile/bio or an eligible social post). Don't promise a clickable Shorts description or Instagram caption. Keep visible claims and cited source dates accurate and match the landing page. Social drafts require approval to publish. Assess attribution from an existing analytics provider's actual UTM aggregates, when available.

## 7. Retention
Every public ticker research answer section offers a free newsletter and RSS link, in addition to the existing authenticated watchlist and portfolio journey. These are ordinary links, not automatic signup or a new paywall. Use existing aggregate signup, repeat-user and conversion reports; no new tracking script. Track newsletter clicks/signups and returning users when the provider reports them; unknown is not zero. Maintain free research and the existing membership price entitlements.


## Reconciliation and post-recrawl review
Extend the same private report rather than introducing another crawler or scheduled job:
- Save the original ticker plan array (`panel.panel` in the output) and reuse it via `--ai-frozen-panel`. Observations are cleared for each new reporting period; supply only that period's actual observations. For direct non-panel prompts use `--ai-additional-plan` (array of platform, query, optional expectedFeatureUrl/expectedTickerUrl) and `--ai-additional-observations` with the existing CSV schema. Keep that cohort separate. Apex and www citations count consistently; unrelated subdomains do not.
- `--directory-links`: newline-separated observed ticker hrefs from the complete directory export. Reconcile every canonical ticker; verify export scope, eligibility and live HTTP/canonical before acting on differences. The report also compares ticker lastmod values in sitemap.xml and sitemap-catalysts.xml when both are available. Different cache generations may account for discrepancies.
- `--observed-links`: existing target-URL link export; missing targets are candidates, not proven orphan pages. `--verified-referring-links`: private JSON array of referringUrl, targetUrl, observedAt and status "verified-live-link" after manually verifying the actual link. Deduplicate evidence, keep outreach attempts separate, and do not present domain counts as domain authority.
- `--previous-google-page`, `--previous-google-query`, `--previous-bing-page`, `--previous-bing-query` plus `--previous-period`: compare the corresponding current exports on matching observed terms only. Use identical reporting durations and filters, and wait for recrawl before attributing changes. Missing observations are not zero.
- News sitemap: during quiet periods retain the most recent verified original article as a plain URL, without news metadata. Never alter the publication date. The existing IndexNow job now gives genuinely recent original editorial URLs priority within its existing deduplicated/capped batch. Do not resubmit old stories or the full inventory. An accepted IndexNow receipt is not indexation. Google/Bing warnings must be confirmed in the actual webmaster console after approved deployment.
