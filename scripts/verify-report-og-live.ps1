# THE REPORT'S OPEN GRAPH CARD, AS FACEBOOK'S CRAWLER SEES IT, ON PRODUCTION.
#
# ⚠️ THIS CANNOT BE DONE LOCALLY. `next start` serves nothing on this machine: middleware fails
# closed with "@clerk/nextjs: Missing secretKey" on every route. Bash curl cannot reach production
# here either (TLS fails), so this is PowerShell.
#
# ⚠️ AND IT FETCHES AS facebookexternalhit, because that is the client whose behaviour is in
# question. Open Graph tags have to be in the SERVER-RENDERED HTML -- Facebook's crawler runs no
# JavaScript -- so a card that only assembles after hydration is a card Facebook never sees.
#
# ⚠️ WHAT THIS CANNOT DO, STATED PLAINLY: it cannot call Meta's Sharing Debugger. That API needs an
# app access token, the Facebook credentials live only in Vercel's environment and are not present
# in .env.local, and inventing a way to reach them would be worse than the gap. So this verifies
# everything Facebook READS -- the four tags, and that the image URL answers with a real 1200x630
# PNG -- and the owner clears any cached card by pasting the URL into
# developers.facebook.com/tools/debug and pressing Scrape Again.
#
# Run:  powershell -File scripts/verify-report-og-live.ps1

$ErrorActionPreference = 'SilentlyContinue'
$BASE = 'https://www.catalystpit.com'
$FB   = @{ 'User-Agent' = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)' }
$pass = 0; $fail = 0
function Check($n, $c, $d = '') {
  if ($c) { $script:pass++ } else { $script:fail++; "  FAIL $n$(if ($d) { " -- $d" })" }
}
# ⚠️ ENTITIES ARE DECODED. A content attribute is HTML, so "Insider Buy & Sell Activity" is written
# "Insider Buy &amp; Sell Activity" — correctly — and a raw string comparison reddens on a correct
# page. That cost one false failure the first time this ran.
# ⚠️ BOTH property= AND name=. Open Graph uses `property`; the twitter:* tags use `name`, which is
# the spec and not a quirk — and a helper that checked only `property` reported every twitter tag
# as missing on a page that carried all of them. That cost fourteen false failures the first time
# this section ran.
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
  return ($v -replace '&amp;', '&' -replace '&#x27;|&#39;', "'" -replace '&quot;', '"' -replace '&lt;', '<' -replace '&gt;', '>')
}
function PngSize($bytes) {
  if ($bytes.Length -lt 24) { return $null }
  if ($bytes[0] -ne 0x89 -or $bytes[1] -ne 0x50) { return $null }
  $w = [int]$bytes[16]*16777216 + [int]$bytes[17]*65536 + [int]$bytes[18]*256 + [int]$bytes[19]
  $h = [int]$bytes[20]*16777216 + [int]$bytes[21]*65536 + [int]$bytes[22]*256 + [int]$bytes[23]
  return @{ w = $w; h = $h }
}

# ⚠️ THE TWO THE BRIEF NAMES, VERIFIED SEPARATELY, because a card that is right for one report and
# wrong for another is the failure this replaces.
$reports = @(
  @{ path = '/insiders/daily/2026-12-04/buys'; kind = 'Insider Buys' },
  @{ path = '/insiders/daily/2026-12-04/both'; kind = 'Insider Buy & Sell Activity' }
)
$images = @()
# robots.txt is read once: a disallowed path produces no card at all, whatever the tags say.
$robots = (Invoke-WebRequest -Uri "$BASE/robots.txt" -UseBasicParsing -TimeoutSec 60).Content

foreach ($r in $reports) {
  "`n=== $($r.path) ==="
  try { $res = Invoke-WebRequest -Uri ($BASE + $r.path) -UseBasicParsing -TimeoutSec 90 -Headers $FB }
  catch { $res = $null }
  Check 'the report answers 200 to Facebook''s crawler' ($res -ne $null -and $res.StatusCode -eq 200) "status=$($res.StatusCode)"
  if (-not $res) { continue }
  $h = $res.Content

  $title = Meta $h 'og:title'
  $desc  = Meta $h 'og:description'
  $url   = Meta $h 'og:url'
  $img   = Meta $h 'og:image'
  "  og:title       $title"
  "  og:description $($desc.Substring(0, [Math]::Min(110, $desc.Length)))..."
  "  og:url         $url"
  "  og:image       $img"

  # ⚠️ THE EXACT THING THAT WAS WRONG. The room's title was being shown for every report.
  Check 'og:title is NOT the room''s generic title' ($title -notmatch 'Insider Trading Tracker') "title=$title"
  Check 'og:title names the report type' ($title -like "*$($r.kind)*") "title=$title"
  Check 'og:title carries figures, not just a label' ($title -match '\$[\d.]+[KMB]|\d+ (purchases|sales|filings|reported)') "title=$title"
  Check 'og:description names the filing date' ($desc -match 'December 4, 2026')
  Check 'og:description states the price rule' ($desc -match 'reconciles against the licensed session close')
  Check 'og:url is this report' ($url -eq ($BASE + $r.path)) "og:url=$url"

  # ⚠️ AND THE IMAGE IS NOT THE BRAND WORDMARK. /opengraph-image is the site-wide default and is
  # exactly what Facebook was showing.
  Check 'og:image is NOT the site-wide brand image' ($img -ne "$BASE/opengraph-image") "img=$img"
  Check 'og:image is under this report''s own path' ($img -like "*$($r.path)*") "img=$img"
  $images += $img

  try { $ir = Invoke-WebRequest -Uri $img -UseBasicParsing -TimeoutSec 90 -Headers $FB } catch { $ir = $null }
  Check 'the image answers 200, so Facebook''s fetch will succeed' ($ir -ne $null -and $ir.StatusCode -eq 200) "status=$($ir.StatusCode)"
  if ($ir) {
    Check 'the image is a PNG' ($ir.Headers['Content-Type'] -like 'image/png*') "type=$($ir.Headers['Content-Type'])"
    $sz = PngSize $ir.Content
    Check 'the image is 1200x630' ($sz -ne $null -and $sz.w -eq 1200 -and $sz.h -eq 630) "size=$($sz.w)x$($sz.h)"
    # A card that rendered nothing still encodes to a valid PNG; a real one is not tiny.
    Check 'the image carries real content, not an empty frame' ($ir.RawContentLength -gt 12000) "bytes=$($ir.RawContentLength)"
  }

  # ⚠️ THE noindex IS AIMED AT SEARCH ENGINES, NOT AT EVERY CRAWLER. A blanket robots noindex
  # suppressed X's card entirely; Google and Bing are told explicitly instead.
  Check 'Google is told not to index the report' ($h -match '(?i)name="googlebot"[^>]*content="[^"]*noindex')
  Check 'Bing is told the same' ($h -match '(?i)name="bingbot"[^>]*content="[^"]*noindex')
  Check 'the generic directive no longer hides the page from social crawlers' (-not ($h -match '(?i)name="robots"[^>]*content="[^"]*noindex'))
  Check 'links onward are still followed' ($h -match '(?i)name="robots"[^>]*content="[^"]*follow')
  # ⚠️ THE SHARED URL MUST LEAD TO THE RESEARCH.
  Check 'it links into the live room on the same day' ($h -match 'href="/insiders\?day=2026-12-04')
  Check 'it carries SEC filing links' ((([regex]::Matches($h, 'https://www\.sec\.gov/')).Count) -ge 1) "sec=$(([regex]::Matches($h, 'https://www\.sec\.gov/')).Count)"
  Check 'it carries ticker links' ((([regex]::Matches($h, 'href="/ticker/')).Count) -ge 1)
}

# ── ⚠️ X'S CRAWLER, SEPARATELY, BECAUSE IT READS DIFFERENT TAGS ────────────────────────────────
#
# X builds its card from twitter:* and falls back to og:* only where a twitter tag is absent. A
# page can therefore have a perfect Facebook card and no X card at all. It also requires
# twitter:card to be summary_large_image for a wide picture, and an ABSOLUTE, publicly fetchable
# image URL -- a relative one silently produces the small card or none.
$TW = @{ 'User-Agent' = 'Twitterbot/1.0' }
foreach ($r in $reports) {
  "`n=== $($r.path) as Twitterbot ==="
  try { $res = Invoke-WebRequest -Uri ($BASE + $r.path) -UseBasicParsing -TimeoutSec 90 -Headers $TW }
  catch { $res = $null }
  Check 'the report answers 200 to X''s crawler' ($res -ne $null -and $res.StatusCode -eq 200) "status=$($res.StatusCode)"
  if (-not $res) { continue }
  $h = $res.Content
  $card  = Meta $h 'twitter:card'
  $ttl   = Meta $h 'twitter:title'
  $tdesc = Meta $h 'twitter:description'
  $timg  = Meta $h 'twitter:image'
  "  twitter:card   $card"
  "  twitter:title  $ttl"
  "  twitter:image  $timg"
  Check 'twitter:card is summary_large_image' ($card -eq 'summary_large_image') "card=$card"
  Check 'twitter:title is the report, not the room' ($ttl -notmatch 'Insider Trading Tracker' -and $ttl -like "*$($r.kind)*") "title=$ttl"
  Check 'twitter:title carries the verified figures' ($ttl -match '\$[\d.]+[KMB]|\d+ (purchases|sales|filings)') "title=$ttl"
  Check 'twitter:description names the filing date' ($tdesc -match 'December 4, 2026')
  # ⚠️ ABSOLUTE AND PUBLIC. A relative twitter:image is the usual cause of a card that renders
  # with no picture at all.
  Check 'twitter:image is an absolute https URL' ($timg -like 'https://*') "img=$timg"
  Check 'twitter:image is NOT the site-wide brand image' ($timg -ne "$BASE/opengraph-image") "img=$timg"
  Check 'twitter:image is this report''s own image' ($timg -like "*$($r.path)*") "img=$timg"
  try { $ti = Invoke-WebRequest -Uri $timg -UseBasicParsing -TimeoutSec 90 -Headers $TW } catch { $ti = $null }
  Check 'X can fetch the image' ($ti -ne $null -and $ti.StatusCode -eq 200) "status=$($ti.StatusCode)"
  if ($ti) {
    $sz = PngSize $ti.Content
    # 1200x630 is 1.91:1, which is the ratio summary_large_image is specified for.
    Check 'the image is 1200x630, the ratio X renders wide' ($sz -ne $null -and $sz.w -eq 1200 -and $sz.h -eq 630) "size=$($sz.w)x$($sz.h)"
    Check 'the image is under X''s 5MB ceiling' ($ti.RawContentLength -lt 5000000) "bytes=$($ti.RawContentLength)"
  }
  # ⚠️ AND NOTHING IN robots.txt BLOCKS THE CRAWLER. A disallowed path produces no card at all,
  # whatever the tags say. The page is noindex, which is a SEARCH directive and not a crawl one.
  Check 'the report path is not disallowed in robots.txt' ($robots -notmatch 'Disallow: /insiders')
}

"`n=== cache separation ==="
# ⚠️ FACEBOOK CACHES AN og:image BY URL. Two reports sharing one image URL would show one picture.
Check 'each report advertises its own image URL' (($images | Select-Object -Unique).Count -eq $images.Count) ($images -join ' | ')

"`n=== the room is unchanged ==="
$room = (Invoke-WebRequest -Uri "$BASE/insiders" -UseBasicParsing -TimeoutSec 90 -Headers $FB).Content
Check 'the room still carries its own title' ((Meta $room 'og:title') -match 'Insider Trading Tracker')
Check 'the room is still indexable' (-not ($room -match '(?i)name="robots"[^>]*noindex'))
Check 'the room still server-renders its rows' ((([regex]::Matches($room, 'href="/ticker/')).Count) -ge 20)

"`n=== a date outside the window is refused ==="
try { $bad = Invoke-WebRequest -Uri "$BASE/insiders/daily/1970-01-01/buys" -UseBasicParsing -TimeoutSec 60 -Headers $FB }
catch { $bad = $_.Exception.Response }
Check 'an ancient date is a 404, not a rendered page' ($bad -eq $null -or [int]$bad.StatusCode -eq 404) "status=$([int]$bad.StatusCode)"

"`n$pass passed, $fail failed"
if ($fail -gt 0) { exit 1 }
