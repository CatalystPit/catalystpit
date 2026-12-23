# Search visibility and market-wide research operations

This is a read-only operator workflow. It does not merge, deploy, submit URLs, buy traffic or query external search engines automatically. No new scheduled Vercel job or data provider is required. Do not commit Search Console exports or reports with private search data.

## Weekly baseline and measurement

1. Google Search Console: record the site property and actual reporting date; export Performance/Pages and Performance/Queries for the same date range separately (CSV). In Page indexing record indexed/excluded counts and export each actionable category, including discovered-not-indexed, crawled-not-indexed, redirects, duplicate/canonical, soft 404 and blocked. Do not count discovered URLs as indexed. URL Inspection is a separate point-in-time check.
2. Bing Webmaster Tools: export Search Performance Pages/Keywords. Record Site Explorer indexed counts separately from sitemap URLs discovered. Export AI Performance Pages or grounding queries as distinct reports; citations are not visits. If a service does not supply AI metrics, mark it not measured. Do not infer Google AI search visibility from regular Search performance.
3. Run from repo root:

```sh
node scripts/search-observatory.mjs --sample 2 --output /tmp/search-audit.json \
  --query-output /tmp/query-universe.json \
  --google-page /private/Pages.csv --google-query /private/Queries.csv \
  --bing-page /private/BingPages.csv --bing-query /private/BingKeywords.csv \
  --bing-ai /private/BingAIPages.csv
```

Only pass available files. Optional `--google-index` and `--bing-index` ingest engine exports normalized to URL, reason/status and last-crawled columns. `--internal-links` accepts an observed internal link inventory (target URL column) and reports unlinked candidates, not proven orphans. The recent changed ticker sitemap also yields an evidence-dated emerging-catalyst queue. Output inventory de-duplicates overlapping sitemaps, checks every listed URL structurally and against the three named crawler policies, and inspects a deterministic, stratified sample of actual HTML for status, canonical and noindex. It does not crawl all thousands of pages or prove their indexation. A nonzero exit signals detected technical issues. Compare weekly output across the same property/date scope. Query/page exports are separate dimensions; don't join them as if they were query-page pairs.

Keyword opportunities surface real impressions, clicks, position, CTR and search intent. Do not equate absent rows with zero demand (engines sample and truncate reports). Use the full sitemap ticker inventory to generate research prompts for every currently indexable symbol, without a curated ticker list. Use the recently changed ticker sitemap and verified event catalogue for emerging catalysts; editorial priority changes with evidence, not a static list of names. Keep one canonical security page, avoid artificial date churn and doorway pages.

4. AI assistant observations: manually record a reproducible actual observation, with platform, exact query, UTC date, actual citation URL, citation count (0 only if explicitly inspected), and impressions/clicks only if reported. The CLI accepts normalized CSV with columns `query,page,observed_at,citations,impressions,clicks` under `--chatgpt`, `--gemini`, `--claude`, `--grok`, `--perplexity` or `--google-ai`. Don't fabricate ratings, citations, traffic or use unauthorized automated scraping. Record platform and date ranges separately. Generated query inventory is a coverage plan, not results. An unprovided export is not measured, never zero.
5. Keep a weekly baseline for indexed pages, discovered/crawled-not-indexed, impressions, clicks, CTR, positions, AI citations and unique citing pages per platform. Investigate indexed high-impression/no-click URLs before spending more on site generation; use URL Inspection on individual problem examples and address a systemic template finding across the eligible universe. Track new indexation of industry hubs separately through their sitemap.

## New research surfaces

- `/research/industries`: all named screener operating-company equities (common stock and ADRs), classified from stored sector/industry field, with unknowns counted separately and every named unclassified equity linked directly (no invented classification). Every nonempty verified group can be browsed; only groups with at least two individually indexable members qualify for the industry sitemap. No quotes or unlicensed field copied into directory. Complete lists link directly to ticker research.
- `/research/compare`: users enter any two valid distinct ticker symbols. Canonical sorted pair redirects reversed/alias spellings; only a reproducible bounded same-industry pair with enough existing public dated financial facts can be indexed. Ad hoc pairs work but aren't indexable. No all-pairs sitemap, no recomputed valuation metrics; dates and missing values remain explicit. Research pages use exactly the same guest-safe bundle and entitlement cutoff. The pair links into the existing advanced /compare workspace with both symbols prefilled for its authoritative valuation multiples, historical returns, correlation and statements, rather than deriving alternative ratios.
- `/research/historical-disclosures`: rolling three completed 30-day UTC windows, validated SEC 8-K accessions, unique CIKs, timing distribution & median, actual source examples, bounded CSV. Counts describe ingested catalogue rather than comprehensive SEC coverage; no investment return or causal claim. A proper historical return study would require a separately verified point-in-time, corporate-action-aware price and filing cohort authority.
- `/research/editorial-standards`: public organizational publisher identity, exact primary sources, distinction between automatic data tools and original studies, correction contact. No fabricated credentials or independently unverified claims.
- Review the six existing sitemap reports plus `/sitemap-industries.xml` after approval/deployment. Check 200/self-canonical for multiple industry and stock comparisons using real different sectors and small issuers. Only submit sitemap after production verification. No request for indexing of noncanonical pair URLs.

A sitemap and on-page improvements are not ranking guarantees. Measure new impressions, clicks and citations separately and use actual evidence, not promises.
