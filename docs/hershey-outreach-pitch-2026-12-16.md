# Outreach: the Hershey trust's Form 4 pattern — draft pitch. NOT SENT.

**Nothing has been sent.** No email, no DM, no form submission. This is a draft for approval.
Supersedes `docs/hershey-outreach-pitch-2026-12-15.md`, which must not be sent: it quoted **187
sale dates and 1,870,000 shares**, correct when written and now one filing out of date. Form 4
accession `0000950142-26-003272`, filed 2026-12-14, reports 10,000 shares on each of 2026-12-10 and
2026-12-11. The 12-12 draft before it quoted 185 dates from a corpus that was missing a filing, and
claimed a completeness we do not have.

⚠️ **This is the second time in four days the numbers moved.** The programme is ongoing, so re-run
`scripts/verify-hershey-program.mjs` on the morning of sending and use what it prints. A reporter
who checks EDGAR and finds a larger number than the email claims will discount everything else in
it.

## Who, and why them

Reporters who have already covered a Milton Hershey School Trust share sale as a discrete event.
They have an existing story, a byline on it, and a specific detail that the full filing record
qualifies. That is the only reason this is worth their time.

| Outlet | What they ran | Likely filing behind it |
|---|---|---|
| [FoodNavigator](https://www.foodnavigator.com/Article/2026/04/23/hershey-stakeholder-sells-30000-shares-following-profit-shock-and-share-price-drop/) | 2026-04-23, "sells 30,000 shares" | Form 4 filed 2026-04-22, 30,000 shares over 2026-04-20 → 04-22 |
| [ConfectioneryNews](https://confectionerynews.com/Article/2026/04/23/hershey-stakeholder-sells-30000-shares-following-profit-shock-and-share-price-drop) | 2026-04-23, same story | as above |
| [Motley Fool](https://www.fool.com/coverage/filings/2026/07/18/milton-hershey-school-trust-sells-30-000-hershey-shares-for-usd5-2-million-here-s-what-investors-should-know/) | 2026-07-18, "sells 30,000 shares" | Form 4 filed 2026-07-15, 30,000 shares over 2026-07-13 → 07-15 |

⚠️ **The "likely filing" column is an inference from dates and share counts, and it is not in the
pitch.** We cannot know which filing a given article used. The pitch states our own record and lets
the reporter match it to theirs.

Warmer than a generic finance desk, because the trust's governance has a long local press history:
a Philadelphia or Harrisburg business desk — the *Philadelphia Inquirer* and *Fortune* both covered
the [2017 sale](https://www.inquirer.com/philly/business/comcast/selling-at-the-top-hershey-trust-sells-475m-in-chocolate-firms-stock-20170824.html)
and the [2016 board overhaul](https://fortune.com/2016/08/10/hershey-trust-overhaul-board/).

## The evidence, before the pitch

Everything in the email is reproducible by the recipient without our site:

| Claim | How they check it |
|---|---|
| 189 reported sale dates, 2026-03-16 → 2026-12-11 | EDGAR full-text search, Form 4 filings by CIK 0000047111 (Hershey Co), reporting owner Hershey Trust Co. |
| 10,000 shares on every one | each Form 4's non-derivative table; a date's price tiers sum to 10,000 |
| 1,890,000 shares across 78 Form 4s | 37 × 30,000 + 37 × 20,000 + 4 × 10,000 |
| Every row flagged Rule 10b5-1 | the `aff10b5One` checkbox on each filing |
| 189 scheduled NYSE sessions in the window | NYSE 2026 holiday calendar; the six full closures inside it are 3 Apr, 25 May, 19 Jun, 3 Jul, 7 Sep, 26 Nov. **27 Nov and 24 Dec are early closes, which are sessions.** |

Our own check is `scripts/verify-hershey-program.mjs`, 10 assertions, which fails if any of the
above stops being true in either direction.

## The pitch (email, ~170 words)

> **Subject: Your Hershey trust story — the 30,000-share filings all have the same shape**
>
> Hi [name],
>
> You covered the Milton Hershey School Trust's Hershey sale in [month]. Catalyst Pit is a research platform that
> publishes Form 4 filings, and one detail may be useful if you return to it.
>
> Between 16 March and 11 December the trust has 189 reported sale dates — every scheduled NYSE
> trading session in that window — and the total on every one is exactly 10,000 shares. 1,890,000
> across 78 Form 4s, every row carrying the Rule 10b5-1 checkbox.
>
> That is where the headline numbers come from. Of those 78 filings, 37 report 30,000 shares, 37
> report 20,000 and 4 report 10,000 — always 10,000 multiplied by the number of sale dates the
> filing covers. A "30,000-share sale" is one form covering three dates at the same 10,000 each.
>
> The record, every row linked to the original filing on sec.gov:
> https://www.catalystpit.com/ticker/HSY/insiders
>
> Happy to send the day-by-day table as a spreadsheet. No attribution needed.
>
> Catalyst Pit

## Rules for sending

- **One outlet per reporter, one send, no follow-up.** A second email turns a correction into a
  pitch.
- **No ask.** Not a link, not a credit, not a quote. The table is offered free either way.
- **Do not claim they were wrong.** They reported a filing accurately. The record adds context the
  filing alone does not carry.
- **Do not characterise the trust's intent**, in the email or in reply. A 10b5-1 checkbox is a
  statement the filer made on the form; it supports "reported as made under a plan" and nothing
  about why.
- ⚠️ **Do not say "the complete Form 4 record".** The 12-12 draft did, and it is not true. We hold
  filings **filed from 2025-03-03 onward**; the historical walk behind that date stored open-market
  codes only, so awards, exercises and withholding are absent before it. "A site that publishes
  Form 4 filings" is the honest description and it costs the pitch nothing.
- ⚠️ **If asked how the record is checked, say that it has been.** Two of the 189 sessions were
  missing from our database until 2026-12-15 — accession `0000950142-26-003141`, filed 2026-11-23,
  covering 2026-11-19 and 2026-11-20 — because our SEC ingest dropped most of that filing day. It
  was found by reconciling our dates against the NYSE calendar, repaired from EDGAR's daily index,
  and re-verified against the original filings. **Anyone who pulled our HSY page before 15 December
  saw 185 dates, and anyone who pulled it before 16 December saw 187** — the first gap was our
  defect, the second was the trust filing again. A reporter working from an earlier look will see a
  discrepancy either way. Say so first.
- **Verify the guidelines and the byline are current before sending.** Contact pages go stale.
