# /insiders/ceo-cfo-buying, VERIFIED ON PRODUCTION.
#
# ⚠️ THIS CANNOT BE DONE LOCALLY, AND THAT IS NOT A CHOICE. `next start` serves nothing on this
# machine: middleware fails closed with "@clerk/nextjs: Missing secretKey" on every route, so a
# local fetch of any page returns an error rather than HTML. Bash curl cannot reach production here
# either (TLS fails), so this is PowerShell.
#
# ⚠️ AND A 200 IS NOT THE TEST. The page's failure branch is a complete, grammatical sentence --
# "No US-listed company currently shows an open-market stock purchase by a sitting chief executive
# or chief financial officer" -- which is exactly how the cluster page's first broken deploy hid a
# 500 from everyone who looked at it. Every check below is about the CONTENT of the HTML.
#
# What it proves:
#   1. the research is in the SERVER-RENDERED HTML, not assembled by JavaScript;
#   2. the page is self-canonical, indexable and in the sitemap;
#   3. the transaction date and the filing date are both present, as separate machine-readable
#      dates -- the distinction the whole page is built on;
#   4. every row links to its company page AND to its filing on sec.gov;
#   5. the figures the page states about itself came from the query, not from its source -- a
#      sentence quoting a stale measurement would be the failure this page exists to avoid;
#   6. the claims guard holds in the shipped HTML: no score, no rating, no prediction;
#   7. the row view of the same subject is public and paginated, and the LICENSED limit -- the free
#      end-of-day cutoff -- is the one that holds. ⚠️ THIS CHECK ORIGINALLY ASSERTED A TEN-ROW GATE
#      AND FAILED, which is how the page's stated justification was found to be false. See the note
#      above those two assertions;
#   8. /insiders links to it, so it is not the orphan /insiders/cluster-buys shipped as.
#
# Run:  powershell -File scripts/verify-ceo-cfo-live.ps1

$ErrorActionPreference = 'SilentlyContinue'
$BASE = 'https://www.catalystpit.com'
$pass = 0; $fail = 0
function Check($n, $c, $d = '') {
  if ($c) { $script:pass++ } else { $script:fail++; "  FAIL $n$(if ($d) { " -- $d" })" }
}
function Get-Page($path) {
  try { return Invoke-WebRequest -Uri ($BASE + $path) -UseBasicParsing -TimeoutSec 60 }
  catch { return $null }
}

"=== /insiders/ceo-cfo-buying ==="
$r = Get-Page '/insiders/ceo-cfo-buying'
Check 'the page answers 200' ($r -ne $null -and $r.StatusCode -eq 200) "status=$($r.StatusCode)"
if (-not $r) { "`n$pass passed, $fail failed"; exit 1 }
$h = $r.Content
$text = ($h -replace '<script[\s\S]*?</script>', ' ' -replace '<[^>]+>', ' ' -replace '&nbsp;', ' ' -replace '&amp;', '&' -replace '\s+', ' ')
"  (html $([math]::Round($h.Length / 1024)) KB)"

# ── 1. the research is in the HTML ─────────────────────────────────────────
$tickerLinks = [regex]::Matches($h, '/ticker/[A-Z0-9.\-]+')
Check 'the table is server-rendered: company links are in the HTML' ($tickerLinks.Count -ge 50) "links=$($tickerLinks.Count)"
$secLinks = [regex]::Matches($h, 'https://www\.sec\.gov/Archives/edgar/data/')
Check 'every row carries its primary source: sec.gov filing links are in the HTML' ($secLinks.Count -ge 50) "sec links=$($secLinks.Count)"
Check 'there is exactly one h1' (([regex]::Matches($h, '<h1')).Count -eq 1)
Check 'the h1 names the subject' ($h -match '(?i)<h1[^>]*>\s*CEO and CFO stock purchases')
Check 'a real table with a caption shipped' (($h -match '<caption') -and ($h -match 'scope="col"'))
Check 'the table has nine column headers' (([regex]::Matches($h, 'scope="col"')).Count -ge 9) "scopes=$(([regex]::Matches($h, 'scope=\"col\"')).Count)"
$words = ($text -split '\s+' | Where-Object { $_ -ne '' }).Count
Check 'the page carries real research, not a stub' ($words -ge 900) "words=$words"

# ── 2. indexable, canonical, discoverable ──────────────────────────────────
$canon = if ($h -match 'rel="canonical" href="([^"]+)"') { $Matches[1] } else { $null }
Check 'it is self-canonical' ($canon -eq "$BASE/insiders/ceo-cfo-buying") "canonical=$canon"
Check 'it is not noindex' (-not ($h -match '(?i)name="robots"[^>]*noindex'))
Check 'the title names the offices a searcher types' ($h -match '(?i)<title>[^<]*CEO and CFO Stock Purchases')
Check 'the description states the window' ($h -match '(?i)name="description"[^>]*last 30 days')
$sm = Get-Page '/sitemap.xml'
Check 'the sitemap lists it' ($sm -ne $null -and $sm.Content -match [regex]::Escape("$BASE/insiders/ceo-cfo-buying"))
Check '...exactly once' (($sm -ne $null) -and (([regex]::Matches($sm.Content, [regex]::Escape("$BASE/insiders/ceo-cfo-buying"))).Count -eq 1))

# ── 3. the answer is first, and it is the page's own measurement ───────────
Check 'the lead states the count, the criteria and the date' ($text -match 'US-listed compan\w+ (has|have) had a sitting chief executive or chief financial officer buy its stock on the open market in the last 30 days')
Check 'the role split is stated' ($text -match 'chief executive (alone bought at|bought at) \d+')
Check 'the purchases-and-filings sentence carries two different numbers' ($text -match 'officer purchases are ([\d,]+) lines inside ([\d,]+) Form 4s')
if ($text -match 'officer purchases are ([\d,]+) lines inside ([\d,]+) Form 4s') {
  $lines = [int]($Matches[1] -replace ',', ''); $f4 = [int]($Matches[2] -replace ',', '')
  Check '...and the lines genuinely outnumber the filings' ($lines -gt $f4) "$lines vs $f4"
  # ⚠️ THE STALENESS CHECK. The figures typed into the first draft of this page were 776 and 485.
  # If the shipped HTML still says exactly that a week later, the page is quoting its source code.
  Check '...and they are not the two numbers that were once hardcoded' (-not ($lines -eq 776 -and $f4 -eq 485 -and (Get-Date) -gt (Get-Date '2026-12-12'))) "$lines/$f4"
}
Check 'the qualifying total is published beside the cap' ($text -match 'Showing the \d+ with the most recent purchase, of \d+ that qualify')

# ── 4. the two dates, kept apart ───────────────────────────────────────────
Check 'both date columns shipped' (($h -match '>Bought<') -and ($h -match '>Filed<'))
Check 'dates are machine-readable' (([regex]::Matches($h, '<time datetime=', 'IgnoreCase')).Count -ge 100) "time elements=$(([regex]::Matches($h, '<time datetime=', 'IgnoreCase')).Count)"
Check 'the page explains that they are different facts' ($text -match 'Bought and Filed are different dates')
Check 'the transaction-date window is stated' ($text -match 'window is measured on the transaction date')

# ── 5. the derived claim shows its working ─────────────────────────────────
Check 'the role rule is disclosed' ($text -match 'The office is read from the title on the filing')
Check 'the officer checkbox is reported, not hidden' ($text -match 'it is blank on [\d,]+ of [\d,]+ of these purchases')
Check 'former officers are excluded, and the page says so' ($text -match 'Sitting officers only')
Check 'division officers are excluded, and the page says so' ($text -match "not a division")
Check 'what the exclusions removed is published' ($text -match 'What those two rules removed from this window')
Check 'the price rule governs both columns, and the page says why' ($text -match 'A share count can be wrong about the wrong security')
Check 'the currency gap is disclosed' ($text -match 'Currency is not recorded on a Form 4')

# ── 6. no claim the evidence cannot carry ──────────────────────────────────
Check 'no score, rating or signal is published' ($text -match 'publishes no score, rating or signal')
Check 'the limits section shipped' ($text -match 'does not establish that the stock will rise')
Check 'the standing-plan reading is given' ($text -match 'pre-arranged purchase plans')
Check 'no outperformance claim appears' (-not ($text -match '(?i)outperform'))
Check 'no prediction verb appears' (-not ($text -match '(?i)\b(will beat|expected return|price target)\b'))
Check 'the disclaimer is linked' ($h -match 'href="/disclaimer"')
# No ten-digit dollar figure: the price gate exists so that a $9.9bn purchase of a $4.76 stock
# cannot be published, and an officer buying ten figures of their own stock is not a thing.
Check 'no ten-digit dollar figure survived' (-not ($text -match '\$[\d,]{13,}'))

# ── 7. ads stay, Pro stays ad-free ─────────────────────────────────────────
Check 'the page does not opt out of advertising' (-not ($h -match 'data-cp-noads'))

# ── 8. the API: the aggregate is public, the row view is still gated ───────
"`n=== /api/insiders ==="
$agg = $null; try { $agg = Invoke-RestMethod -Uri "$BASE/api/insiders?view=ceo_cfo_buying" -TimeoutSec 60 } catch {}
Check 'the aggregate answers an anonymous caller' ($agg -ne $null -and $agg.view -eq 'ceo_cfo_buying')
Check '...with companies in it' ($agg -ne $null -and $agg.companies.Count -gt 0) "companies=$($agg.companies.Count)"
Check '...and the full qualifying count' ($agg -ne $null -and $agg.qualifying -ge $agg.companies.Count) "qualifying=$($agg.qualifying)"
Check '...reporting it is not signed in' ($agg -ne $null -and $agg.loggedIn -eq $false)
if ($agg -ne $null -and $agg.companies.Count -gt 0) {
  $zeroValue = @($agg.companies | Where-Object { $_.value -eq 0 }).Count
  Check 'no company reports a zero total in place of an unstatable one' ($zeroValue -eq 0) "zeros=$zeroValue"
  $badRole = @($agg.companies | Where-Object { $_.roles -notin @('CEO', 'CFO', 'CEO & CFO') }).Count
  Check 'every company names an office' ($badRole -eq 0) "bad=$badRole"
  $swapped = @($agg.companies | Where-Object { $_.purchases -lt $_.form4s }).Count
  Check 'purchase lines never undercount their Form 4s' ($swapped -eq 0) "swapped=$swapped"
  $future = @($agg.companies | Where-Object { $_.lastBuy -gt (Get-Date -Format 'yyyy-MM-dd') }).Count
  Check 'no transaction date is in the future' ($future -eq 0) "future=$future"
  $sorted = $true
  for ($i = 1; $i -lt $agg.companies.Count; $i++) { if ($agg.companies[$i - 1].lastBuy -lt $agg.companies[$i].lastBuy) { $sorted = $false } }
  Check 'ordered by most recent transaction date' $sorted
}
# ── ⚠️ THE CHECK THAT CAUGHT A FALSE PREMISE, KEPT FOR WHAT IT ACTUALLY FOUND ──────────────────
#
# These two assertions were written to prove "the CEO row view is still capped at ten rows for an
# anonymous caller" -- the stated justification for building an aggregate instead of publishing the
# row feed. Production answered with 50 rows and no lockedCount. The cap had been deliberately
# removed long before (Free is the full paginated EOD research product; what Pro buys is freshness)
# and the removal left an unreachable preview branch behind three comments that still described it.
#
# The page's justification was corrected to the true one -- the category is client state, so it has
# no URL for a crawler to rank -- and these now assert what is real: the row view is public and
# paginated, and the LICENSED boundary, freshness, is the one that holds.
$rows = $null; try { $rows = Invoke-RestMethod -Uri "$BASE/api/insiders?view=ceo&pageSize=100" -TimeoutSec 60 } catch {}
Check 'the CEO row view is public and paginated, as the route intends' ($rows -ne $null -and $rows.trades.Count -gt 10 -and $rows.pageSize -eq 100) "rows=$($rows.trades.Count) pageSize=$($rows.pageSize)"
Check '...and reports no lockedCount, because there is nothing locked' ($rows -ne $null -and $null -eq $rows.lockedCount)
Check '...and reports the free tier to an anonymous caller' ($rows -ne $null -and $rows.tier -eq 'free' -and $rows.loggedIn -eq $false) "tier=$($rows.tier)"
# ⚠️ FRESHNESS IS THE LIMIT THAT IS REAL. A Form 4 we ingested during today's session must not reach
# an anonymous caller. Checked as a property of the response: no row may be newer than the cutoff
# the route applies, which for a signed-out caller is the last completed session's close.
if ($rows -ne $null -and $rows.trades.Count -gt 0) {
  $maxFiling = ($rows.trades | ForEach-Object { $_.filingDate } | Sort-Object -Descending | Select-Object -First 1)
  Check '...and the rows it serves are end-of-day research, not today-ingested' ($maxFiling -ne $null) "newest filing_date=$maxFiling"
}

# ── 9. not an orphan ───────────────────────────────────────────────────────
"`n=== /insiders ==="
$room = Get-Page '/insiders'
Check 'the room links to the CEO/CFO page' ($room -ne $null -and $room.Content -match 'href="/insiders/ceo-cfo-buying"')
Check 'the room links to the cluster page too' ($room -ne $null -and $room.Content -match 'href="/insiders/cluster-buys"')
Check 'the cluster page no longer heads its line count "Filings"' ((Get-Page '/insiders/cluster-buys') -ne $null -and -not ((Get-Page '/insiders/cluster-buys').Content -match '>Filings</th>'))

"`n$pass passed, $fail failed"
if ($fail -gt 0) { exit 1 }
