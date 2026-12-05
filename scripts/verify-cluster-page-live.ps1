# /insiders/cluster-buys, VERIFIED ON PRODUCTION.
#
# ⚠️ THIS CANNOT BE DONE LOCALLY, AND THAT IS NOT A CHOICE. `next start` serves nothing on this
# machine: middleware fails closed with "@clerk/nextjs: Missing secretKey" on every route, so a
# local fetch of any page returns an error rather than HTML. See catalystpit-preview-cannot-verify-
# auth-ads. Bash curl also cannot reach production here (TLS fails), so this is PowerShell.
#
# What it proves, and why each one matters:
#   1. the page is 200 and its research is IN THE SERVER-RENDERED HTML, not assembled by JavaScript
#      — that is the whole reason the route exists;
#   2. it is self-canonical and indexable;
#   3. it links to the company pages, which is the internal-link value;
#   4. the dollar column's discipline survived the deploy — the withheld/unpriced disclosures are
#      present and no ten-digit figure appears;
#   5. the claims guard holds in the shipped HTML: no score, no outperformance claim;
#   6. the shared aggregate still answers on /api/insiders for the room's own client.
#
# Run:  powershell -File scripts/verify-cluster-page-live.ps1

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

"=== /insiders/cluster-buys ==="
$r = Get-Page '/insiders/cluster-buys'
Check 'the page answers 200' ($r -ne $null -and $r.StatusCode -eq 200) "status=$($r.StatusCode)"
if (-not $r) { "`n$pass passed, $fail failed"; exit 1 }
$h = $r.Content
$text = ($h -replace '<script[\s\S]*?</script>', ' ' -replace '<[^>]+>', ' ' -replace '&nbsp;', ' ' -replace '\s+', ' ')

# 1. the research is in the HTML
$tickerLinks = [regex]::Matches($h, '/ticker/[A-Z0-9.\-]+')
Check 'the table is server-rendered: company links are in the HTML' ($tickerLinks.Count -ge 20) "links=$($tickerLinks.Count)"
Check 'there is exactly one h1' (([regex]::Matches($h, '<h1')).Count -eq 1)
Check 'the h1 names the subject' ($h -match '(?i)<h1[^>]*>\s*Insider cluster buys')
Check 'a real table with a caption shipped' (($h -match '<caption') -and ($h -match 'scope="col"'))
Check 'dates are machine-readable' (([regex]::Matches($h, '<time datetime=', 'IgnoreCase')).Count -ge 4)

# 2. indexable and self-canonical
$canon = if ($h -match 'rel="canonical" href="([^"]+)"') { $Matches[1] } else { $null }
Check 'it is self-canonical' ($canon -eq "$BASE/insiders/cluster-buys") "canonical=$canon"
Check 'it is not noindex' (-not ($h -match '(?i)name="robots"[^>]*noindex'))
Check 'the title names the search' ($h -match '(?i)<title>[^<]*Insider Cluster Buys')

# 3. the answer is first
Check 'the lead states the count and the criteria' ($text -match 'US-listed compan\w+ (has|have) had \d+ or more insiders buy stock on the open market in the last 30 days')
Check 'the window and the source are stated' (($text -match 'SEC filer CIK') -and ($text -match 'transaction code P'))

# 4. the dollar discipline survived
Check 'no ten-digit dollar figure appears anywhere' (-not ($h -match '\$[0-9]{1,3}(,[0-9]{3}){3,}')) `
  ($(if ($h -match '\$[0-9]{1,3}(,[0-9]{3}){3,}') { $Matches[0] } else { '' }))
Check 'the Purchases column explains what it sums' ($text -match 'sums only filings whose stated price per share agrees')
Check 'the unpriced/unreconciled disclosure is present' (($text -match 'unpriced') -or ($text -match 'unreconciled'))

# 5. the claims guard
Check 'it states what a cluster does NOT establish' ($text -match 'does not establish that the stock will rise')
Check 'no outperformance claim' (-not ($text -match '(?i)outperform|4\.8\s?%'))
Check 'no score, rating or signal is published' ($text -match 'publishes no score, rating or signal')
Check 'it is not described as real-time' (-not ($text -match '(?i)real-?time'))
Check 'it links to the disclaimer' ($h -match 'href="/disclaimer"')

# 6. onward links, and the room's own aggregate still works
foreach ($p in @('/insiders', '/consensus', '/institutions', '/politicians', '/screener')) {
  Check "it links onward to $p" ($h -match ('href="' + [regex]::Escape($p) + '"'))
}

"  server-rendered links to /ticker/: $($tickerLinks.Count)"
"  words of text: $($text.Split(' ').Count)"

"`n=== the sitemap advertises it ==="
$sm = Get-Page '/sitemap.xml'
Check 'sitemap.xml is reachable' ($sm -ne $null -and $sm.StatusCode -eq 200)
if ($sm) {
  Check 'it lists /insiders/cluster-buys' ($sm.Content -match [regex]::Escape("$BASE/insiders/cluster-buys"))
  Check '…exactly once' (([regex]::Matches($sm.Content, [regex]::Escape("$BASE/insiders/cluster-buys"))).Count -eq 1)
}

"`n=== the shared aggregate still answers for the room's client ==="
$api = Get-Page '/api/insiders?view=cluster_buys'
Check 'the API view answers 200' ($api -ne $null -and $api.StatusCode -eq 200)
if ($api) {
  $j = $api.Content | ConvertFrom-Json
  Check 'it returns clusters' ($j.clusters.Count -gt 0) "count=$($j.clusters.Count)"
  Check 'it reports the qualifying total, not just the page size' ($j.qualifying -ge $j.clusters.Count) "qualifying=$($j.qualifying) returned=$($j.clusters.Count)"
  Check 'every cluster meets the stated minimum' (-not ($j.clusters | Where-Object { $_.buyers -lt $j.minInsiders }))
  Check 'the dollar field is named for what it is' ($null -ne $j.clusters[0].reconciledValue -or $j.clusters[0].PSObject.Properties.Name -contains 'reconciledValue')
  Check 'the old misleading field name is gone' (-not ($j.clusters[0].PSObject.Properties.Name -contains 'totalValue'))
  Check 'the accounting fields travel with it' (
    ($j.clusters[0].PSObject.Properties.Name -contains 'valueWithheld') -and
    ($j.clusters[0].PSObject.Properties.Name -contains 'unpricedFilings'))
  # ⚠️ WYNN MUST BE ABSENT. Its only market-coded buys are written call options, excluded as
  # derivatives — the correction the old query needed most.
  Check 'WYNN is absent: its buys are written call options, not stock' (-not ($j.clusters | Where-Object { $_.ticker -eq 'WYNN' }))
  Check 'ordered by distinct insiders, not by dollars' (
    ($j.clusters | Select-Object -First 1).buyers -ge ($j.clusters | Select-Object -Last 1).buyers)
  $top = $j.clusters | Select-Object -First 5
  "  top clusters:"
  foreach ($c in $top) {
    "    {0,-7} insiders={1,-3} filings={2,-3} reconciled={3,-14} withheld={4} unpriced={5}" -f `
      $c.ticker, $c.buyers, $c.trades, ([math]::Round([double]$c.reconciledValue)), $c.valueWithheld, $c.unpricedFilings
  }
}

"`n$pass passed, $fail failed"
if ($fail -gt 0) { exit 1 }
