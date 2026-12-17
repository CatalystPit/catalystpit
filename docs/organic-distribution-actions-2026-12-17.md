# Organic distribution — what was done, what is ready, what is blocked

Written 2026-12-17. **Nothing has been published and nothing has been sent.**

---

## 1. The baseline was wrong and is now right

| | Old headline | Corrected |
|---|---|---|
| "Confirmed referral visitors" / week | **251** | — |
| **Organic baseline** | — | **67** |
| Facebook (paid Meta ads) | counted as audience | **184, excluded** |
| google / bing / x / AI | 63 / 1 / 3 / — | 63 / 1 / 3 / **0** |

**~73% of what was reported as referral audience was bought traffic.** `scripts/measure-audience.mjs`
now reports an ORGANIC BASELINE that excludes Facebook, prints paid separately as
PAID / UNATTRIBUTED, breaks AI engines out individually (ChatGPT, Perplexity, Claude, Gemini,
Copilot, Grok), and prints "ORGANIC + PAID" only with the label *never quote this as growth*.

**Paid and organic Facebook cannot be separated, so they are not estimated.** `utmSource`,
`utmCampaign`, `utmMedium` and `queryString` return a single `(not set)` row covering all 651 views —
the same answer `os`, `browser` and `pathname` give, i.e. dimensions the API accepts and this project
does not populate. The CDN log carries `requestPath` without its query string and is retained for
hours. So the split cannot be recovered retrospectively **at all**.

Section 3 of the scorecard (crawlers) now carries an explicit warning that crawl volume is not
traffic and a training crawler is not even an AI-search fetch.

### Against the targets

The mission's first milestone is 500 qualified weekly visitors. The real starting line is **67**.
That is **7.5×**, not the 2× that 251 implied. Stating it so the plan is built on the right number.

## 2. What was done this session

- **Two source-verified research stories**, both with a verifier that refuses to bless wording the
  filings do not support:
  - *The metronome* — 189 sale dates = 189 scheduled NYSE sessions, 10,000 shares every time,
    1,890,000 across 78 Form 4s, 16 Mar → 11 Dec. `verify-hershey-program.mjs` **10/10**.
  - *The top-up* (new, stronger) — the trust's reported common balance fell to 176,119 by 11 Dec,
    ~18 sessions of its own rate; on 14 Dec it converted 2,000,000 Class B shares into common and
    resumed 10,000-a-day the same day. `verify-hershey-conversion.mjs` **10/10**, Class B leg checked
    against the SEC XML. `docs/hershey-conversion-research-2026-12-17.md`.
- **The research destination was checked live and is healthy.** `/ticker/HSY/insiders` returns
  **200** with 352 KB of **server-rendered** HTML containing "HERSHEY TRUST" and December dates — so
  it is crawlable, not client-rendered, and a crawler following a post link sees the evidence. No
  change needed; no defect found.
- **The scorecard baseline was recorded** to `docs/audience-history.jsonl` with an `organic` key, so
  every later week compares against the corrected number. Pre-correction rows are kept, not rewritten,
  and print as `n/a` rather than a fake delta.

## 3. Ready to publish, waiting only on the owner

The approved campaign is one Facebook post, one X post and one reporter email. **I cannot execute any
of the three from this environment, and will not claim otherwise:**

| | Blocker |
|---|---|
| Facebook post | No Meta credentials here — `.env.local` holds 8 variables, none of them Meta. The only automated channel is the **news** pipeline (`primary_events` → `fb_post_candidates`), and pushing a research post through it means fabricating a news event. Two synthetic test posts from 2026-09-30 are still live on the real accounts from exactly that shortcut. |
| X post | Same: no X credentials locally; `x-autopost` runs server-side on Vercel. |
| Reporter email | No `RESEND_API_KEY` here, **and no verified reporter address**. I will not guess a journalist's address or invent one. |

**Recommendation on timing — publish the top-up story, and publish it after the next free cutoff.**
Accession `0000950142-26-003303` (filed today) adds sales on 14, 15 and 16 December and is currently
held back by the free-tier boundary. It becomes publicly visible at the next completed-session cutoff
(~2026-12-17 21:00 UTC). At that point the public figures become **192 dates / 192 sessions /
1,920,000 shares / 79 filings**, and the captions and graphic must be regenerated — the brief's own
instruction. Publishing 189/1,890,000/78 tonight means correcting it within a day.

The current drafts are window-scoped ("between 16 March and 11 December"), so they do not become
*false* — only superseded. The top-up story is the better lede regardless.

## 4. The 14-day plan, re-prioritised for organic only

Reordered against the corrected baseline. Facebook is demoted from "channel" to "paid line item".

| # | Action | Owner-blocked? |
|---|---|---|
| 1 | Publish the **top-up** story (FB + X) once the cutoff releases the new filing, with regenerated numbers | yes — credentials |
| 2 | Send one reporter email | yes — needs a verified address |
| 3 | Put UTM parameters on the Meta campaign destination URL, landing on `/` not a `/ticker/` URL (ticker URLs strip `utm_*` by design) | yes — Ads Manager |
| 4 | Create the Bing Webmaster Tools property — Bingbot crawls **5,439** requests to Googlebot's **2,072** and we have no visibility at all | yes — owner |
| 5 | Supply Search Console API credentials or a committed CSV export — impressions, CTR and position are otherwise unmeasurable and must stay labelled unavailable | yes — owner |
| 6 | Report Meta ad spend against landing-page views so cost-per-visitor is knowable | yes — owner |
| 7 | Fix the derivative-leg parser defect — it is the next real data story *and* the next integrity task | no, but it changes the live ingest path |
| 8 | Keep publishing one verified research finding per week from the Form 4 record, each with a verifier | no |

**Items 3–6 are the whole measurement story and all four need the owner.** They are named once here,
as instructed, and are not repeated as questions.

## 5. What I did not do, deliberately

- **No new pages.** No SEO page generation, no rebuild.
- **No purchased links, no manufactured reviews, no link networks.**
- **No invented search volumes, rankings or citations.** AI referral sessions are reported as **0**
  because that is the measurement, not as "emerging".
- **No StatsNext, Stripe, AdSense or Tiingo changes.**
- **Did not run the six remaining June repair days** — approval was not given for those and the one
  attempt to start them was correctly refused.
