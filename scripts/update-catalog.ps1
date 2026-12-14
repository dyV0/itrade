# Reads the public Telegram channel (t.me/s/<channel>) and writes data/catalog.js
# with every phone post that has a price and is not marked as sold.
# Works in Windows PowerShell 5.1 and PowerShell 7 (GitHub Actions).
# The script is kept ASCII-only on purpose: Cyrillic and emoji are written as \u escapes.

param(
    [string]$Channel = 'iTradeLz',
    [int]$MaxPages = 8
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$outFile = Join-Path $root 'data/catalog.js'

function U([int]$cp) { [char]::ConvertFromUtf32($cp) }
$E_APPLE   = U 0x1F34F   # green apple: model line
$E_PHONE   = U 0x1F4F1   # condition lines
$E_BATTERY = U 0x1F50B   # battery
$E_CHECK   = [string][char]0x2714   # kit
$E_TAG     = U 0x1F3F7   # regular price
$E_FIRE    = U 0x1F525   # cash price
$RX_SOLD   = '(?i)продан'   # "prodan" (sold)
$RX_KIT    = '(?i)^.*?комплект\s*:?\s*'  # "komplekt:" (kit)

function Get-Page([string]$url) {
    $wc = New-Object System.Net.WebClient
    $wc.Encoding = [Text.Encoding]::UTF8
    $wc.Headers.Add('User-Agent', 'Mozilla/5.0 (catalog updater)')
    return $wc.DownloadString($url)
}

function Get-PlainLines([string]$html) {
    $t = $html -replace '(?i)<br\s*/?>', "`n"
    $t = $t -replace '<[^>]+>', ''
    $t = [System.Net.WebUtility]::HtmlDecode($t)
    $t = $t -replace [char]0x00A0, ' ' -replace [char]0xFE0F, ''
    return @($t -split "`n" | ForEach-Object { ($_ -replace '\s+', ' ').Trim() } | Where-Object { $_ })
}

function Get-FirstNumber([string]$s) {
    $m = [regex]::Match($s, '\d[\d ]*\d|\d')
    if ($m.Success) { return [int]($m.Value -replace ' ', '') }
    return $null
}

function Remove-Emoji([string]$s, [string]$emoji) {
    return ($s.Replace($emoji, '')).Trim([char[]]@([char]' ', [char]'-', [char]':', [char]0x2014))
}

$items = New-Object System.Collections.ArrayList
$seen = @{}
$url = "https://t.me/s/$Channel"

for ($page = 0; $page -lt $MaxPages -and $url; $page++) {
    $html = Get-Page $url
    $chunks = $html -split 'tgme_widget_message_wrap js-widget_message_wrap'
    $minId = $null

    foreach ($chunk in $chunks) {
        $idm = [regex]::Match($chunk, "data-post=""$Channel/(\d+)""")
        if (-not $idm.Success) { continue }
        $id = [int]$idm.Groups[1].Value
        if ($null -eq $minId -or $id -lt $minId) { $minId = $id }
        if ($seen.ContainsKey($id)) { continue }
        $seen[$id] = $true

        $ti = $chunk.IndexOf('js-message_text')
        if ($ti -lt 0) { continue }
        $ti = $chunk.IndexOf('>', $ti) + 1
        $end = $chunk.Length
        foreach ($marker in 'tgme_widget_message_reactions', 'tgme_widget_message_footer') {
            $k = $chunk.IndexOf($marker, $ti)
            if ($k -gt 0 -and $k -lt $end) { $end = $k }
        }
        $lines = Get-PlainLines $chunk.Substring($ti, $end - $ti)
        $all = $lines -join "`n"

        if ($all -match $RX_SOLD) { continue }
        $modelLine = $lines | Where-Object { $_.Contains($E_APPLE) } | Select-Object -First 1
        $priceLine = $lines | Where-Object { $_.Contains($E_TAG) } | Select-Object -First 1
        $cashLine  = $lines | Where-Object { $_.Contains($E_FIRE) } | Select-Object -First 1
        if (-not $modelLine -or -not ($priceLine -or $cashLine)) { continue }

        $model = Remove-Emoji $modelLine $E_APPLE
        $tag = ''
        $pm = [regex]::Match($model, '\(([^)]*)\)')
        if ($pm.Success) {
            $tag = $pm.Groups[1].Value.Trim()
            $model = ($model.Remove($pm.Index, $pm.Length) -replace '\s+', ' ').Trim()
        }

        $condition = @($lines | Where-Object { $_.Contains($E_PHONE) } | ForEach-Object { Remove-Emoji $_ $E_PHONE } | Where-Object { $_ })
        $batLine = $lines | Where-Object { $_.Contains($E_BATTERY) } | Select-Object -First 1
        $battery = $null
        if ($batLine) { $bm = [regex]::Match($batLine, '(\d{2,3})\s*%'); if ($bm.Success) { $battery = [int]$bm.Groups[1].Value } }
        $kitLine = $lines | Where-Object { $_.Contains($E_CHECK) } | Select-Object -First 1
        $kit = ''
        if ($kitLine) { $kit = ((Remove-Emoji $kitLine $E_CHECK) -replace $RX_KIT, '').Trim() }

        $photos = @([regex]::Matches($chunk, "background-image:url\('(https://cdn[^']+)'\)") | ForEach-Object { $_.Groups[1].Value })
        $dm = [regex]::Match($chunk, '<time datetime="([^"]+)"')

        $price = $null; $cash = $null
        if ($priceLine) { $price = Get-FirstNumber $priceLine }
        if ($cashLine) { $cash = Get-FirstNumber $cashLine }

        [void]$items.Add([ordered]@{
            id        = $id
            url       = "https://t.me/$Channel/$id"
            model     = $model
            tag       = $tag
            condition = $condition
            battery   = $battery
            kit       = $kit
            price     = $price
            cashPrice = $cash
            photos    = $photos
            date      = $(if ($dm.Success) { $dm.Groups[1].Value } else { '' })
        })
    }

    if ($html -match "href=""/s/$Channel\?before=(\d+)""") { $url = "https://t.me/s/$Channel`?before=$($Matches[1])" } else { $url = $null }
}

# Download photos into img/phones/<post>-<n>.jpg (Telegram CDN links expire),
# and delete photos of posts that are no longer in the catalog.
$photoDir = Join-Path $root 'img/phones'
New-Item -ItemType Directory -Force $photoDir | Out-Null
$keep = @{}
$dl = New-Object System.Net.WebClient
foreach ($it in $items) {
    $local = @()
    for ($k = 0; $k -lt $it.photos.Count -and $k -lt 6; $k++) {
        $name = "$($it.id)-$($k + 1).jpg"
        $path = Join-Path $photoDir $name
        if (-not (Test-Path $path)) {
            try { $dl.DownloadFile($it.photos[$k], $path) } catch { Write-Warning "Photo failed: $name"; continue }
        }
        $keep[$name] = $true
        $local += "img/phones/$name"
    }
    $it.photos = $local
}
Get-ChildItem $photoDir -Filter *.jpg | Where-Object { -not $keep.ContainsKey($_.Name) } | Remove-Item -Force

$sorted = @($items | Sort-Object { $_.id } -Descending)
$json = ConvertTo-Json -InputObject $sorted -Depth 5
if (-not $sorted.Count) { $json = '[]' }
$stamp = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$content = "// Auto-generated from t.me/$Channel - do not edit by hand.`nwindow.CATALOG_UPDATED = '$stamp';`nwindow.CATALOG = $json;`n"
[IO.File]::WriteAllText($outFile, $content, (New-Object Text.UTF8Encoding $false))
Write-Output "Catalog: $($sorted.Count) phones -> $outFile"
