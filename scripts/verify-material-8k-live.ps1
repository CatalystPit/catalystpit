# /filings/material-8k, VERIFIED ON PRODUCTION.
#
# ⚠️ THIS CANNOT BE DONE LOCALLY. `next start` serves nothing on this machine: middleware fails
# closed with "@clerk/nextjs: Missing secretKey" on every route. Bash curl cannot reach production
# here either (TLS fails), so this is PowerShell.
#
# ⚠️ AND A 200 IS NOT THE TEST. The page's failure branch is a complete sentence, and on a page
# about SEC filings "no filings" is an extraordinary claim a reader accepts far too easily — which
# is exactly how the cluster page's first broken deploy hid a 500 from everyone who looked at it.
#
# What it proves:
#   1. the filings are in the SERVER-RENDERED HTML, with their sec.gov links;
#   2. the page is self-canonical, indexable and in the sitemap once;
#   3. the event date and the filing date are both present, in separate columns, and the measured
#      split between them is stated in the lead — the distinction the page is built on;
#   4. NO PRICE, NO PERCENTAGE AND NO DOLLAR FIGURE reached the page, which is the strongest
#      guard here: "why is my stock down" is the search behind much of this demand and the
#      causal inference is one sentence away;
#   5. the ordering is explained as a partition rather than a materiality score;
#   6. Pit Scan links to it, so it did not ship as the orphan /insiders/cluster-buys was.
#
# Run:  powershell -File scripts/verify-material-8k-live.ps1

$ErrorActionPreference = 'SilentlyContinue'
$BASE = 'https://www.catalystpit.com'
$pass = 0; $fail = 0
function Check($n, $c, $d = '') {
  if ($c) { $script:pass++ } else { $script:fail++; "  FAIL $n$(if ($d) { " -- $d" })" }
}
function Get-Page($path) {
  try { return Invoke-WebRequest -Uri ($BASE + $path) -UseBasicParsing -TimeoutSec 90 }
  catch { return $null }
}
# ⚠️ TAGS BECOME NOTHING, NOT A SPACE, AND THEN WHITESPACE IS COLLAPSED. Replacing a tag with a
# space splits the inline <time> elements away from the punctuation that follows them -- the lead
# reads "December 4, 2026 ," and an assertion written against the rendered sentence fails on a
# correct page. That cost a false red the first time this ran.
function Get-Text($html) {
  $s = $html -replace '(?s)<script[\s\S]*?</script>', ' ' -replace '(?s)<style[\s\S]*?</style>', ' '
  $s = $s -replace '<[^>]+>', ''
  $s = $s -replace '&amp;', '&' -replace '&nbsp;', ' ' -replace '&mdash;', '-' -replace '&rsquo;', "'" `
          -replace '&ldquo;', '"' -replace '&rdquo;', '"' -replace '&#39;', "'"
  return ($s -replace '\s+', ' ').Trim()
}

"=== /filings/material-8k ==="
$r = Get-Page '/filings/material-8k'
Check 'the page answers 200' ($r -ne $null -and $r.StatusCode -eq 200) "status=$($r.StatusCode)"
if (-not $r) { "`n$pass passed, $fail failed"; exit 1 }
$h = $r.Content
$t = Get-Text $h
$words = (($t -split '\s+') | Where-Object { $_ -ne '' }).Count
"  (html $([math]::Round($h.Length / 1024)) KB, $words words)"

# ── 1. the filings are in the HTML ─────────────────────────────────────────
Check 'the table is server-rendered: company links are in the HTML' ((([regex]::Matches($h, '/ticker/[A-Z0-9.\-]+')).Count) -ge 100) "links=$(([regex]::Matches($h, '/ticker/[A-Z0-9.\-]+')).Count)"
Check 'every row carries its primary source: sec.gov links are in the HTML' ((([regex]::Matches($h, 'https://www\.sec\.gov/')).Count) -ge 100) "sec=$(([regex]::Matches($h, 'https://www\.sec\.gov/')).Count)"
Check 'the page carries real research, not a stub' ($words -ge 1200) "words=$words"
Check 'there is exactly one h1' ((([regex]::Matches($h, '<h1')).Count) -eq 1)
Check 'the h1 names the subject' ($h -match '(?i)<h1[^>]*>\s*Material SEC 8-K filings')
Check 'two captioned tables shipped (the filings and the categories)' ((([regex]::Matches($h, '<caption')).Count) -ge 2)
Check 'dates are machine-readable' ((([regex]::Matches($h, '<time datetime=', 'IgnoreCase')).Count) -ge 150) "times=$(([regex]::Matches($h, '<time datetime=', 'IgnoreCase')).Count)"

# ── 2. indexable, canonical, discoverable ──────────────────────────────────
$canon = if ($h -match 'rel="canonical" href="([^"]+)"') { $Matches[1] } else { $null }
Check 'it is self-canonical' ($canon -eq "$BASE/filings/material-8k") "canonical=$canon"
Check 'it is not noindex' (-not ($h -match '(?i)name="robots"[^>]*noindex'))
Check 'the title names the question' ($h -match '(?i)<title>[^<]*Material SEC 8-K Filings')
$sm = Get-Page '/sitemap.xml'
Check 'the sitemap lists it exactly once' (($sm -ne $null) -and ((([regex]::Matches($sm.Content, [regex]::Escape("$BASE/filings/material-8k"))).Count) -eq 1))

# ── 3. the answer is first, and both dates are in it ───────────────────────
Check 'the lead states the count and the filing day' ($t -match 'US-listed compan\w+ filed a material 8-K on \w+ \d+, \d{4}, the most recent filing day in our record')
Check 'the rare-category count is stated' ($t -match '\d+ of them reports? an event in one of the six categories that is genuinely rare')
Check 'the event-vs-filing split is the second sentence' ($t -match '\d+ of those \d+ were filed on the day the event took place')
Check 'both date columns shipped' (($h -match '>Event date<') -and ($h -match '>Filed<'))
Check 'the event date column comes first' ($h.IndexOf('>Event date<') -lt $h.IndexOf('>Filed<'))
Check 'the trailing window is given as context' ($t -match 'Over the last \d+ days there have been [\d,]+ material 8-K filings from [\d,]+ companies')
Check 'the categories section shipped' ($t -match 'WHICH DISCLOSURE CATEGORIES ARE REPRESENTED')
Check '...with both the day and the week' ($t -match 'a single busy day cannot read as a trend')

# ── 4. ⚠️ NO PRICE REACHED THE PAGE ────────────────────────────────────────
Check 'no dollar figure anywhere on the page' (-not ($t -match '\$[\d,]'))
Check 'no percentage figure anywhere on the page' (-not ($t -match '\d+(\.\d+)?%'))
Check 'no outperformance, target or expected-return claim' (-not ($t -match '(?i)outperform|price target|expected return'))
Check 'the causation section shipped' ($t -match 'does not establish that any of it moved a share price')
Check '...and names the specific fallacy' ($t -match 'two facts about the same day')
Check '...and gives the reason a disclosure often moves nothing' ($t -match 'often confirms a press release from hours earlier')
Check '...and says where a measured reaction does live, with its method' ($t -match 'split-adjusted return measured against the S&P 500')
Check '...including that it is suppressed on a price break' ($t -match 'stops describing the same security')

# ── 5. the ordering is explained, not asserted ─────────────────────────────
Check 'materiality is explicitly not the ordering' ($t -match 'is not an ordering, and this page does not use it as one')
Check 'the promoted categories are named' ($t -match 'bankruptcy, delisting, restatement, change in control, auditor change, impairment')
Check 'the SEC item codes are on the rows' ($h -match '>Items<')
Check 'Form 25 is disclosed as not being an 8-K item' ($t -match 'Two of these are not 8-K items at all')
Check 'tickerless filers are disclosed as excluded' ($t -match 'Companies without a resolved ticker are excluded')

# ── 6. monetisation and discovery ──────────────────────────────────────────
Check 'the page does not opt out of advertising' (-not ($h -match 'data-cp-noads'))
Check 'the disclaimer is linked' ($h -match 'href="/disclaimer"')
foreach ($href in @('/scan', '/consensus', '/insiders/ceo-cfo-buying', '/insiders/cluster-buys', '/news', '/screener')) {
  Check "it links onward to $href" ($h -match ('href="' + [regex]::Escape($href) + '"'))
}
"`n=== /scan ==="
$scan = Get-Page '/scan'
Check 'Pit Scan links to it, so it is not an orphan' ($scan -ne $null -and $scan.Content -match 'href="/filings/material-8k"')

"`n$pass passed, $fail failed"
if ($fail -gt 0) { exit 1 }
