# Distribution plan — turning research into returning readers

Written 2026-12-12. Every number here was measured, not estimated; the commands are in
`scripts/measure-audience.mjs`. Nothing in this plan requires a site rebuild, a new page
type, a subscription or a change to Stripe, Tiingo, AdSense, StatsNext or the existing
social automation.

## The three measurements this plan is built on

**1. Facebook already beats Google by 2.8×, today.** Last 7 days, referral-attributed:

| Source | Page views | Visitors |
|---|---|---|
| **Facebook** (facebook.com + m. + l. + lm.) | **101** | **90** |
| Google | 36 | 26 |
| X (t.co) | 8 | 7 |

The channel that is working is the one already built. The brief's instinct — distribute the
research — is supported by the only hard traffic data this project has.

**2. Engagement is the actual problem, not arrivals.** 308 unique visitors, 564 page views
= **1.83 pages per visitor**. Most people see one page and leave. Getting a second page
viewed is worth more per visitor than getting more visitors, and it is entirely in our control.

**3. AI answer engines crawl this site 12× harder than Google.** Verified by IP, 7 days:

| Crawler | Requests |
|---|---|
| ClaudeBot | 12,420 |
| GPTBot | 9,528 |
| PerplexityBot | 7,493 |
| **Bingbot** | **6,581** |
| AhrefsBot (SEO tool, no index) | 14,741 |
| **Googlebot** | **2,483** |

Bing alone crawls 2.6× harder than Google, and Bing feeds ChatGPT search, Copilot and
DuckDuckGo. Optimising only for Google is optimising for the smallest reader of this site.

---

## Part 1 — what to publish from each research category

Ranked by evidence of demand and by how badly the incumbents serve it.

### A. Company Form 4 filing histories — the strongest asset

3,565 pages, each the complete filing record for one company. The competing result for
`[company] insider trading history` is raw `sec.gov` XML. There is no good incumbent.

**Publish:** one company deep-dive per week, chosen by *anomaly*, not by market cap. The
Hershey finding is the template: a single filer at 89% of the record, a program that never
varies. Anomalies are findable with one query — 424 of 3,585 pages already have one filer
at ≥50% of their history, and 115 at ≥75%.

**Why it earns a reference:** it is a fact about a named company that is checkable against
sec.gov and is not published anywhere else in readable form.

### B. Filing counts vs actual purchases — the strongest *idea*

50.1% of Form 4 rows are not trades. This is the one finding that is about the whole
subject rather than one company, which makes it the most quotable and the most linkable.

**Publish:** as the explainer that every other post can reference. It is also the natural
"about our methodology" argument for why our numbers differ from a competitor's.

### C. Executive insider transactions

Officer and director activity, separated from 10% holders and entities. This is where the
"reporting insider is not always a person" distinction lives — 913 of Hershey's 1,024 rows
are a trust, not an executive.

**Publish:** as the correction format. "Headline says executives sold $X. Here is who
actually filed." That has a built-in reason to be shared.

### D. Material SEC 8-K developments

`/filings/material-8k` already classifies by item type. Lower priority for distribution:
8-K coverage is crowded and timeliness-driven, and we are an end-of-day free tier, so we
will lose every race to be first.

**Do not lead with this.** Use it as supporting context inside a company deep-dive.

### E. Institutional ownership and insider overlap

The most *interesting* unexploited angle, and the least ready. Where a 13F holder is
accumulating while insiders are selling — or the reverse — is a genuinely original
crosswalk that neither Finviz nor Fintel presents as a single view.

⚠️ **Not publishable yet, and the reason is a standing constraint.** A 13F reporting date
is not a transaction date, and institutional *absence* is not evidence of selling. Any
overlap claim must be scoped to the reporting period, or it asserts something the filings
do not say. **Build the query and verify it before drafting a single post.**

---

## Part 2 — channel plan

### Facebook — the proven channel, so protect it

Already delivering 90 visitors/week with no research posts at all. Posting *research* here
rather than generic market updates should raise the per-post value.

- **Cadence: 2 per week.** One company deep-dive, one explainer.
- Always attach the PNG card. The destination pages (except the daily page) have no
  share card of their own, so without the attachment the post shows a bare wordmark.
- The existing automation is untouched. These are manual, approved posts.

### X — currently 8 views/week, treat as experimental

Not worth much effort until a post lands. Keep posting the same research with the card,
but judge it on a month, not a week.

- ⚠️ Never write a bare domain in the body; X cards the first link it finds.

### Reddit and forums — highest potential, highest risk of backfiring

The rule that makes this work: **answer a question that was already asked.** Never drop a
link into a thread it does not answer.

- `r/SecurityAnalysis` and `r/investing` — the 50.1% explainer is genuinely on-topic;
  both subs are hostile to self-promotion and will remove a bare link.
- When someone asks "did insiders buy at company X", the per-company page *is* the answer.
- **Do not post the same item to multiple subs.** That is the behaviour that gets a domain
  blacklisted site-wide, and a blacklist is far more expensive than the traffic is worth.

### AI answer engines — the channel the crawl data says we are already winning

ClaudeBot, GPTBot and PerplexityBot made **29,441** requests in 7 days. They are reading
everything, same-day. Nothing needs to be built for this; what helps is what already helps
a human: an unambiguous sentence stating the number, its unit and its scope, near the top
of the page. Our pages already do this.

**Measure it:** `referrerHostname` matching chatgpt.com / perplexity.ai is already a row in
the scorecard. It is currently zero. That is the number to watch.

---

## Part 3 — outreach targets

Credible and relevant only. **No paid links, no mass email, no posting the same item
across communities.** Ranked by the chance of an actual reference.

### Tier 1 — reporters who have already covered this exact story and got the detail wrong

This is the single best opening we have, and it is specific.

Trade coverage of the Milton Hershey School Trust's 2026 Hershey sales reported them as
discrete events — "the trust sold 30,000 shares" — and outlets disagree on dates and
amounts. [FoodNavigator](https://www.foodnavigator.com/Article/2026/04/23/hershey-stakeholder-sells-30000-shares-following-profit-shock-and-share-price-drop/)
and [ConfectioneryNews](https://confectionerynews.com/Article/2026/04/23/hershey-stakeholder-sells-30000-shares-following-profit-shock-and-share-price-drop)
covered an April sale; [Motley Fool](https://www.fool.com/coverage/filings/2026/07/18/milton-hershey-school-trust-sells-30-000-hershey-shares-for-usd5-2-million-here-s-what-investors-should-know/)
covered a July one.

**They are not separate events.** The trust has sold exactly 10,000 shares on every trading
day for 185 consecutive days. A "30,000 share sale" is three days of an unvarying program.

**The pitch is a correction with the receipts, not a promotion.** One paragraph, the full
day-by-day table, and the link. No ask.

The trust's governance has a long press history — the
[Philadelphia Inquirer](https://www.inquirer.com/philly/business/comcast/selling-at-the-top-hershey-trust-sells-475m-in-chocolate-firms-stock-20170824.html)
and [Fortune](https://fortune.com/2017/08/23/hershey-trust-shares-sell-morgan-stanley/)
covered the 2017 sale and the
[2016 board overhaul](https://fortune.com/2016/08/10/hershey-trust-overhaul-board/) — so a
business desk in Philadelphia or Harrisburg is a warmer audience than a generic finance desk.

### Tier 2 — newsletters that actually cover Form 4 data

These publish insider-trading analysis, so our data is on-topic rather than an intrusion:

- [LongYield — *Insider Trading: Follow the Money*](https://longyield.substack.com/p/insider-trading-follow-the-money)
- [April1Stock weekly insider digest](https://april1stock.substack.com/p/a-weekly-insider-trading-digest-now)
- [InsiderBrief](https://insiderbrief.io/articles) — publishes Form 4 methodology guides,
  which makes the 50.1% finding a direct fit
- [The Insider Buying Report](https://stockmarketwatch.com/finance-newsletters/insiderstockbuying)
- [Larry Swedroe](https://larryswedroe.substack.com/p/when-insider-trading-signals-reach) —
  writes sceptically on insider signals; the 48.5% scarcity finding supports his argument,
  which is a better reason to cite us than agreement would be

**Offer the dataset, not a link.** "Here is the day-by-day table behind this; use it with or
without attribution." A free, checkable number gets cited; a request for a backlink does not.

### Tier 3 — publications with a documented pitch process

- [The Financial Revolutionist](https://thefr.com/contributor-pitch-guide) is the only
  outlet found with published contributor guidelines: it wants a proposed headline, a
  nutgraf, length, a "why this matters", and sourced data. The 50.1% finding fits that shape.

⚠️ **Verify guidelines are current before sending.** These pages go stale.

### What not to do

- No paid or exchanged links.
- No posting the same research to multiple subreddits or Discords.
- No pitching outlets that have never covered insider filings.
- No claim that any of this predicts a stock price.

---

## Part 4 — the seven-day scorecard

Run `node scripts/measure-audience.mjs 7`. Baseline set 2026-12-12:

| Metric | Baseline | Source | Trustworthy? |
|---|---|---|---|
| Unique visitors | 308 | Web Analytics | Mixed — see below |
| Page views | 564 | Web Analytics | Mixed |
| Pages per visitor | 1.83 | derived | Yes |
| Facebook visitors | 90 | referrer | **Yes** |
| Google visitors | 26 | referrer | **Yes** |
| X visitors | 7 | referrer | **Yes** |
| AI-engine referrals | 0 | referrer | **Yes** |
| Googlebot requests | 2,483 | firewall, IP-verified | **Yes** |
| Bingbot requests | 6,581 | firewall, IP-verified | **Yes** |
| Googlebot share spent on HTML | 41.5% | firewall | **Yes** |

**Not measurable from this repo. Do not estimate:**

- Impressions, CTR, average position, per-query data — Search Console only; the property is
  DNS-verified with **no API credentials**. Referral-attributed google.com visits are a
  **lower bound** on organic clicks, not a substitute: many in-app browsers strip the referrer.
- Indexed vs discovered, per sitemap — Search Console Sitemaps report only.
- Any Bing visibility data — there is still no Bing Webmaster Tools property.
- Time on page or scroll depth — Web Analytics carries no duration. "Engaged visitor" is
  approximated by pages-per-visitor and by nothing else.

⚠️ **The `(not set)` referrer bucket (412 views) is not an audience figure.** Our own
browser-driven verification runs real Chrome, executes page JS and therefore fires Web
Analytics from a US IP reporting as "Chrome". It cannot be separated from genuine direct
traffic by any dimension the API exposes. Referred traffic is clean because our scripts send
no Referer header. **Judge this plan on the referred subset only.**
