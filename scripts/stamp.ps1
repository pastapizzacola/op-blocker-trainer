# 防手機快取混版工具：計算 styles.css 與 src/*.js 的 SHA-256 前 8 碼並寫入 index.html 的 importmap 與 modulepreload
# 用法：powershell -ExecutionPolicy Bypass -File .\scripts\stamp.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$indexPath = Join-Path $root 'index.html'

function Get-ShortHash([string]$filePath) {
  $h = (Get-FileHash -Path $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
  return $h.Substring(0, 8)
}

$jsFiles = @(
  'src/config.js',
  'src/sim.js',
  'src/input.js',
  'src/scene.js',
  'src/ui.js',
  'src/main.js'
)

$importLines = New-Object System.Collections.Generic.List[string]
$preloadLines = New-Object System.Collections.Generic.List[string]

for ($i = 0; $i -lt $jsFiles.Count; $i++) {
  $rel = $jsFiles[$i]
  $full = Join-Path $root $rel
  if (-not (Test-Path $full)) {
    throw "Missing module file: $rel"
  }
  $hash = Get-ShortHash $full
  $key = "./$rel"
  $val = "./${rel}?v=${hash}"
  $comma = if ($i -lt $jsFiles.Count - 1) { ',' } else { '' }
  $importLines.Add("      `"$key`": `"$val`"$comma")
  $preloadLines.Add("  <link rel=`"modulepreload`" href=`"$val`">")
}

$cssHash = Get-ShortHash (Join-Path $root 'styles.css')
$html = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)

$newImportMap = @"
  <script type="importmap" id="appImportMap">
  {
    "imports": {
$($importLines -join "`r`n")
    }
  }
  </script>
"@

$newPreload = @"
  <!-- pre:auto -->
$($preloadLines -join "`r`n")
  <!-- /pre:auto -->
"@

$html = [regex]::Replace(
  $html,
  '  <script type="importmap" id="appImportMap">[\s\S]*?  </script>',
  $newImportMap
)
$html = [regex]::Replace(
  $html,
  '  <!-- pre:auto -->[\s\S]*?  <!-- /pre:auto -->',
  $newPreload
)
$html = [regex]::Replace(
  $html,
  '<link rel="stylesheet" id="appCss" href="\./styles\.css\?v=[^"]+">',
  "<link rel=`"stylesheet`" id=`"appCss`" href=`"./styles.css?v=$cssHash`">"
)

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($indexPath, $html, $utf8NoBom)

Write-Host "Stamped cache-busting hashes into index.html:" -ForegroundColor Green
Write-Host "  styles.css -> $cssHash"
foreach ($rel in $jsFiles) {
  Write-Host "  $rel -> $(Get-ShortHash (Join-Path $root $rel))"
}
