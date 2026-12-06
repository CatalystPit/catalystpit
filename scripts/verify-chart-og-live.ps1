# THE CHART SHARE CARD, AS X AND FACEBOOK SEE IT, ON PRODUCTION.
#
# ⚠️ TWO CRAWLERS, BECAUSE THEY READ DIFFERENT TAGS. Facebook builds from og:*; X builds from
# twitter:* and falls back to og:* only where a twitter tag is absent. A page can have a perfect
# Facebook card and no X card at all, which is exactly what happened to the insider reports.
#
# ⚠️ AND NEITHER RUNS JAVASCRIPT, so every tag has to be in the SERVER-RENDERED HTML.
#
# ⚠️ WHAT THIS CANNOT DO: it cannot open a draft on X. X answers an unauthenticated automated
# browser with HTTP 403, and its Card Validator was retired in 2022. Meta's Sharing Debugger needs
# an app token that lives only in Vercel's environment. So this verifies everything the crawlers
# READ, and the final card is confirmed by posting one.
#
# Run:  powershell -File scripts/verify-chart-og-live.ps1

$ErrorActionPreference = 'SilentlyContinue'
$BASE = 'https://www.catalystpit.com'
$pass = 0; $fail = 0
function Check($n, $c, $d = '') {
  if ($c) { $script:pass++ } else { $script:fail++; "  FAIL $n$(if ($d) { " -- $d" })" }
}
# Open Graph uses property=, the twitter:* tags use name=. A helper that checks only one reports
# every tag of the other kind as missing on a page that carries them all.
function Meta($html, $prop) {
  $m = $null
  foreach ($attr in @('property', 'name')) {
    $m = [regex]::Match($html, '<meta[^>]*' + $attr + '="' + [regex]::Escape($prop) + '"[^>]*content="([^"]*)"')
    if ($m.Success) { break }
    $m = [regex]::Match($html, '<meta[^>]*content="([^"]*)"[^>]*' + $attr + '="' + [regex]::Escape($prop) + '"')
    if ($m.Success) { break }
  }
  if (-not $m.Success) { return $null }
  $v = $m.Groups[1].Value
  return ($v -replace '&amp;', '&' -replace '&#x27;|&#39;', "'" -replace '&quot;', '"')
}
function PngSize($bytes) {
  if ($bytes.Length -lt 24 -or $bytes[0] -ne 0x89 -or $bytes[1] -ne 0x50) { return $null }
  @{ w = [int]$bytes[16]*16777216 + [int]$bytes[17]*65536 + [int]$bytes[18]*256 + [int]$bytes[19]
     h = [int]$bytes[20]*16777216 + [int]$bytes[21]*65536 + [int]$bytes[22]*256 + [int]$bytes[23] }
}

# A fully configured chart and a bare one: the card must describe each correctly, and the bare one
# must not inherit the other's comparisons from a shared cache.
$charts = @(
  @{ path = '/share/chart/TEAM/1h~Line~MSFT-NVDA~ema-rsi~1~1'; sym = 'TEAM'; rich = $true },
  @{ path = '/share/chart/AAPL/_~_~_~_~1~0';                   sym = 'AAPL'; rich = $false }
)
$images = @()

foreach ($bot in @(
  @{ name = 'facebookexternalhit'; ua = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'; prefix = 'og' },
  @{ name = 'Twitterbot';          ua = 'Mozilla/5.0 (compatible; Twitterbot/1.0)';                                  prefix = 'twitter' }
)) {
  foreach ($c in $charts) {
    "`n=== $($c.path) as $($bot.name) ==="
    try { $res = Invoke-WebRequest -Uri ($BASE + $c.path) -UseBasicParsing -TimeoutSec 90 -Headers @{ 'User-Agent' = $bot.ua } }
    catch { $res = $null }
    Check "the chart share page answers 200 to $($bot.name)" ($res -ne $null -and $res.StatusCode -eq 200) "status=$($res.StatusCode)"
    if (-not $res) { continue }
    $h = $res.Content
    $title = Meta $h "$($bot.prefix):title"
    $desc  = Meta $h "$($bot.prefix):description"
    $img   = Meta $h "$($bot.prefix):image"
    "  title : $title"
    "  image : $img"

    # ⚠️ THE EXACT THING THAT WAS WRONG: the ticker page's own card was being shown.
    Check 'the title is the chart, not the site' ($title -notmatch '^CatalystPit' -and $title -like "*$($c.sym)*") "title=$title"
    Check 'the title carries the interval' ($title -match 'hour|day|week|month|min') "title=$title"
    Check 'the description names the close and its date' ($desc -match 'last close' -and $desc -match '\d{4}-\d{2}-\d{2}') "desc=$desc"
    if ($c.rich) {
      Check 'the description reflects the comparisons' ($desc -match 'compared with .*MSFT') "desc=$desc"
      Check 'the description reflects the indicators' ($desc -match 'indicator') "desc=$desc"
      Check 'the description reflects the marker state' ($desc -match 'evidence markers on') "desc=$desc"
    } else {
      Check 'a bare chart does not claim comparisons it does not have' ($desc -notmatch 'compared with') "desc=$desc"
    }

    # ⚠️ ABSOLUTE AND PUBLIC. A relative image is the usual cause of a card with no picture.
    Check 'the image is an absolute https URL' ($img -like 'https://*') "img=$img"
    Check 'the image is NOT the site-wide brand image' ($img -ne "$BASE/opengraph-image") "img=$img"
    Check 'the image is under this chart''s own path' ($img -like "*$($c.path)*") "img=$img"
    if ($bot.prefix -eq 'twitter') {
      Check 'twitter:card is summary_large_image' ((Meta $h 'twitter:card') -eq 'summary_large_image')
      # ⚠️ THE BLANKET noindex SUPPRESSED X'S CARD ON THE INSIDER REPORTS. Aimed, not removed.
      Check 'the generic robots directive does not hide the page from X' (-not ($h -match '(?i)name="robots"[^>]*content="[^"]*noindex'))
      Check 'Google is still told not to index it' ($h -match '(?i)name="googlebot"[^>]*content="[^"]*noindex')
      Check 'Bing is still told not to index it' ($h -match '(?i)name="bingbot"[^>]*content="[^"]*noindex')
      $images += $img
    }
    Check 'the page links into the interactive chart' ($h -match ('href="/ticker/' + $c.sym))

    try { $ir = Invoke-WebRequest -Uri $img -UseBasicParsing -TimeoutSec 90 -Headers @{ 'User-Agent' = $bot.ua } } catch { $ir = $null }
    Check 'the crawler can fetch the image' ($ir -ne $null -and $ir.StatusCode -eq 200) "status=$($ir.StatusCode)"
    if ($ir) {
      Check 'the image is a PNG' ($ir.Headers['Content-Type'] -like 'image/png*') "type=$($ir.Headers['Content-Type'])"
      $sz = PngSize $ir.Content
      Check 'the image is 1200x630' ($sz -ne $null -and $sz.w -eq 1200 -and $sz.h -eq 630) "size=$($sz.w)x$($sz.h)"
      Check 'the image carries real content, not an empty frame' ($ir.RawContentLength -gt 12000) "bytes=$($ir.RawContentLength)"
      Check 'the image is under X''s 5MB ceiling' ($ir.RawContentLength -lt 5000000)
    }
  }
}

"`n=== cache separation ==="
# ⚠️ BOTH PLATFORMS CACHE AN IMAGE BY URL. Two charts sharing one image URL would show one picture.
Check 'each chart advertises its own image URL' (($images | Select-Object -Unique).Count -eq $images.Count) ($images -join ' | ')

"`n=== the ticker page is unchanged ==="
$t = (Invoke-WebRequest -Uri "$BASE/ticker/TEAM" -UseBasicParsing -TimeoutSec 90).Content
Check 'the ticker page keeps its own metadata' ((Meta $t 'og:title') -match 'TEAM')
Check 'the ticker page is still indexable' (-not ($t -match '(?i)name="robots"[^>]*noindex'))

"`n=== a malformed token is refused ==="
foreach ($bad in @('/share/chart/TEAM/nonsense', '/share/chart/TEAM/9z~Line~_~_~1~1', '/share/chart/..%2F..%2Fetc/1h~Line~_~_~1~1')) {
  try { $r = Invoke-WebRequest -Uri ($BASE + $bad) -UseBasicParsing -TimeoutSec 60 } catch { $r = $_.Exception.Response }
  Check "refused: $bad" ($r -eq $null -or [int]$r.StatusCode -eq 404) "status=$([int]$r.StatusCode)"
}

"`n$pass passed, $fail failed"
if ($fail -gt 0) { exit 1 }
