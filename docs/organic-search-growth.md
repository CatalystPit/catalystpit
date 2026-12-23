# Organic acquisition — implementation and measurement

## Scope and baseline

December 22, 2026 (Eastern). First batch: four indexable primary-source research articles, connected to the existing research hub, RSS, sitemap and AI-readable directories. No paid data, ads, new scheduled jobs, account gating changes or generated ticker-page variants. Public search sampling found the consensus room, but a search sample is not an index-coverage report.

## Five workstreams

| Workstream | First batch | Measure after release |
| --- | --- | --- |
| SEO | Unique search-intent titles, self-canonicals, linked HTML pages, sitemap | Search Console / Bing Webmaster indexed URLs, non-brand impressions, clicks, CTR, page/query pairs |
| AEO | Short opening answers, date-specific tables, questions with direct explanations | Whether search/answer results accurately answer our target questions and cite the correct URL |
| GEO | Original filed evidence, calculations, source dates, ownership and timing limitations | Repeat fixed prompts in ChatGPT, Gemini, Claude, Copilot and Perplexity; record citations and whether claims are supported |
| AIO | Shared machine-readable index and Article schema matching visible content | Confirm crawler fetches and indexability; check AI referrals separately; do not assume llms.txt is consumed or ranks pages |
| SXO | Readable responsive research pages, keyboard-scrollable data table, source links, relevant tools, optional free watchlist sign-in | Mobile usability, organic landing-page engagement, research-tool navigation, sign-ins and returning readers |

Use actual Search Console and Bing data where accessible. Do not infer an index count from site: queries, credit social sessions to SEO, or promise a rank. Track the first 7 and 28 days after release against the previous equivalent periods; note data latency and seasonal changes.

## Target intent and landing pages

- Form 4 vs 13F vs congressional disclosure delays → the dated comparison guide (including official guidance and the limits of cross-source comparison).
- BORR insider buying / Drew Holdings / December 2026 → Borr filing case study.
- MSTR stock-sale proceeds / STRC repurchases / December 21 → Strategy 8-K analysis.
- Capital One Cars.com acquisition / $17 tender offer → merger filing analysis.
- Ongoing: insider tracker, congressional tracker, institutional holdings, SEC material filings, earnings and stock research are existing authoritative landing pages. Link into them rather than making thin duplicates.

## Next steps after approved deployment

1. Verify 200 status, rendered answer and all source links, self-canonical, schema, mobile table fit and crawl eligibility for the new URLs. Verify the sitemap, /llms.txt, /llms-full.txt and RSS name each URL.
2. Confirm the production sitemap is submitted in Search Console and Bing Webmaster; inspect the new pages and request indexing where supported. Record indexed status separately from submission.
3. Measure existing landing pages by non-brand query and impressions before expanding. Fix pages genuinely blocked, orphaned or thin instead of indiscriminately increasing URL count.
4. Continue publishing original, verified findings from filings. Each article should answer a specific question, show the underlying numbers, state its date and limitations, cite source documents and link to relevant Catalyst Pit tools. Reuse the article in social videos and citation/outreach efforts; exclude social referrals from organic search measurement.
5. Test stable non-brand query prompts: "free SEC Form 4 insider trading tracker", "where can I compare insider and institutional buying", "how long do members of Congress have to disclose stock trades", "how do Form 4 and 13F differ", and each dated story's question. Record engine, date, answer, citations and factual correctness with the same method over time.

No ranking guarantee. The goal is incremental acquisition based on useful public research and evidence-backed measurement, not synthetic traffic or mass-generated content.
