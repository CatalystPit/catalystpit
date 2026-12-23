# Organic acquisition operating desk

This release complements (does not replace) search-observatory.mjs. All exports and generated operational reports stay private and outside the repository. No new vendor, tracking pixel, cron, database table or external API. Never store raw visitor identifiers, IPs, or production credentials in these exports.

## 1. Search acquisition
Export Google Search Console and Bing Search Performance by page and by query for the same explicit period, device/market/search type. Export a prior equal-duration comparable interval for observed differences. Do not combine page totals with query totals (anonymization and grouping differ). If the engine actually supplies a query+page export, normalize to `query,page,clicks,impressions,position`; do not join separate exports and call it a measured association. CTR is clicks/impressions, with no imputed rankings. Prioritize zero-click results with real impressions and positions, then compare the actual rendered search result to the current page. Record manually observed SERPs in `engine,query,url,observed_at,title,snippet,position`; include competing URLs if observed. Record dates, not speculative positions. Reassess results after recrawl; title and snippet display are determined by the search engine.

The same guest-safe ticker metadata function offers the actual completed close and date where it fits beside differentiated source evidence. It does not show an intraday quote or fabricate a price.

## 2. Crawl recovery
The A–Z directory uses the cached canonical ticker eligibility authority and every named operating equity, including unclassified equities. The root links all letters; each letter links every covered symbol in that group. No popularity cutoff. The industry directory remains useful for peer navigation. A noindex stock isn't made indexable through linking.
Run search-observatory.mjs: sitemap membership, robots eligibility for Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot and PerplexityBot, stratified HTTP checks, actual engine coverage and observed internal link exports. Do not label unexplored URLs as true orphans.
Export existing hosting logs with `timestamp,user_agent,path,status,duration_ms,verified_bot`. Add verified_bot only from an actual provider verified-bot indicator or independently verified operator identity, NOT from user-agent text. The report excludes unverified UAs; bot logs are only the observed interval. Optionally supply a newline-delimited same-origin URL inventory; not-seen is not unindexed. Aggregates include per-family p95 and 2xx/3xx/4xx/5xx.

## 3. Earned authority
See backlink-outreach.md. Send only approved, relevant pitches after production verification. Record a citation only after independently observing the linking URL. Export `referring_url,target_url,observed_at,verified_link,editorial`. Domain count is distinct normalized referring host, not a purchased domain-authority score.

## 4–5. Market-wide catalysts and research
Existing material filing ingestion and catalyst discovery are reused, not duplicated. Filing topic pages group the verified rolling 30-day catalog by each reported material SEC 8-K item. Multi-item filings may be present under multiple topics but are counted only once in the CSV and chart.
Rows: accession = SEC filing accession; symbol = canonical security ticker; company = named filing issuer; report_date = reported event date; filed_at_utc = observed filing time; item_codes = semicolon-separated material SEC codes; sec_url = original verified SEC document link. Records with missing or mismatched SEC accession/issuer, invalid dates or unusable symbol/name are excluded by the existing authority. Counts do not represent all SEC filings, market moves or investment recommendations. Chart and CSV are rolling snapshots, cached independently for up to their catalog/route revalidation interval. Save a dated CSV for reproducibility. Historical aggregate study remains separate.
The live cross-source monitor, insider/congress/13F pages, earnings calendar, market news and mover routes link the existing material-event dataset to other research. No new price feed or claimed faster ingestion.

## 6. AI visibility
Check Bing Webmaster AI Performance and Google Search Console's available AI reporting and inclusion controls. Use actual reports or source-specific manual observations; do not infer citations from crawlability or `llms.txt`. Use the existing observatory per-platform export with columns `page,query,citations,impressions,clicks,observed_at` (leave unavailable metrics blank). Verify OpenAI, Anthropic and Perplexity search crawler rules against existing robots; training crawlers are distinct and neither eligibility nor inclusion guarantees citation. Use the separate observed referrer attribution in the analytics export where available; never conflate it with citations. Structured Dataset data reflects the public CSV and dates and does not claim ranking.

## 7. Visitor retention and dashboard
Use the existing analytics/newsletter/account providers' aggregate exports, not new analytics instrumentation. Normalize to `period_start,period_end,source,metric,count` with metrics `sessions,users,returningusers,newslettersignups,accountregistrations`. Source and metric labels must match measured attribution; use an explicitly stated total only if the exporter supplies it. Do not add unique users across overlapping channels. Unknown is not zero. If signups cannot be attributed, report the measured unallocated total separately. Existing RSS, newsletter and free watchlist links are visible in the research dataset interface.
Capture authoritative engine-reported overall totals, inclusion settings, crawl stats or linking-site totals separately in `engine,report,metric,value,unit,period,observed_at` using `--engine-summary`. Do not sum page/query impressions as site totals (a result may contain multiple URLs); preserve rounded dashboard values and their units. Do not confuse aggregate Google crawl statistics with per-request verified hosting logs.
Generate a private no-network HTML dashboard; optional JSON preserves detailed exports.

```
node scripts/growth-ops.mjs --period 2026-12-01/2026-12-21 \
  --baseline-period 2026-11-10/2026-11-30 \
  --google-page google-pages.csv --google-page-baseline previous-pages.csv \
  --google-query google-queries.csv --bing-page bing-pages.csv \
  --bing-ai bing-citations.csv --crawler-logs verified-crawler-log.csv \
  --inventory canonical-urls.txt --analytics analytics-aggregates.csv \
  --referrals verified-links.csv --output private-growth.html --json private-growth.json
```

Omit unavailable exports; the dashboard marks unavailable sources as not measured. The date windows above illustrate syntax, not reported performance. Repeat weekly with comparable periods. Primary targets: higher non-brand clicks, more eligible pages actually indexed, organic returning visitors and real editorial citations. No ranking improvement is claimed before measured results.


## Organic recovery follow-up

Google's reason-specific Page indexing exports contain examples, not a full affected URL inventory. Import each Table.csv directly with --google-discovered, --google-crawled, --google-noindex, --google-soft-404, --google-redirect, --google-duplicate or --google-blocked. Supply the corresponding --google-REASON-total only when the authoritative report states it. The operator report deduplicates examples, breaks them down by path family, checks membership of the current deduplicated sitemap, and separately samples those URLs for HTTP status, canonical, noindex, title, description and rendered H1. GSC N/A dates exported as the Unix epoch are treated as unknown. An excluded URL absent from today's sitemap may be an intended redirect/noindex; it is not automatically a new defect. Never infer overall reason proportions from capped examples.

The emerging queue now attaches measured page-dimensional search performance to the actual changed canonical ticker inventory. Separate query exports cannot be joined to pages. No inferred query demand. Existing cross-source evidence board, earnings calendar, market discovery, news and filing-date archives remain the research destinations; on the catalyst monitor, the newest distinct securities are derived from the entire rolling observed filing dataset before limiting displayed entries. No new scheduled job or paid data. No claim of exhaustiveness beyond the ingested catalog.

Ticker snippets and direct server-rendered answers use the existing public completed-session price even when a comparable return is missing (including sub-cent prices); no live quote or assumed daily move. Date-validated FINRA settlement facts and filed EPS/margins expand long-tail coverage when present. Directory navigation remains available when a ticker has no qualifying answer cards.

The item-pair study is original analysis of the same verified material 8-K catalogue, published on /research/data#item-pairs and downloadable at /research/data/item-pairs.csv. Every unordered material code pair contributes once per accession; CIK determines issuer identity. Direct links lead to example filings and all original records. The chart shows relative counts, not correlations or price outcomes. Archive the dated CSV privately for reproducibility. Independent cache lifetimes can yield slightly different rolling snapshots; use each export's actual dates.
