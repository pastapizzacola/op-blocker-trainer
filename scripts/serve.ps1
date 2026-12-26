# Zero-dependency local & LAN static HTTP server (.NET TcpListener)
# Usage:
#   Local only: powershell -ExecutionPolicy Bypass -File .\scripts\serve.ps1 -Port 8080
#   LAN (Wi-Fi): powershell -ExecutionPolicy Bypass -File .\scripts\serve.ps1 -Port 8080 -Lan
#   GitHub Pages subpath simulation (anything outside /<BasePath>/ returns 404, which exposes root-absolute paths):
#     powershell -ExecutionPolicy Bypass -File .\scripts\serve.ps1 -Port 8080 -BasePath op-block-trainer

param(
  [int]$Port = 8080,
  [switch]$Lan,
  [string]$BasePath = ''
)
$BasePath = $BasePath.Trim('/')
$prefix = if ($BasePath) { "/$BasePath" } else { '' }

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$mimeMap = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.mjs'  = 'application/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.ico'  = 'image/x-icon'
}

if ($Lan) {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::IPv6Any, $Port)
  $listener.Server.DualMode = $true
} else {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
}
$listener.Start()

Write-Host ""
Write-Host "OP Block Trainer v0.1 HTTP Server Started" -ForegroundColor Cyan
Write-Host "  Local: http://127.0.0.1:$Port$prefix/  (or http://localhost:$Port$prefix/)"
if ($Lan) {
  $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
    Select-Object -ExpandProperty IPAddress -Unique
  foreach ($ip in $ips) {
    Write-Host "  LAN (Phone): http://${ip}:$Port$prefix/" -ForegroundColor Green
  }
}
Write-Host "  Press Ctrl+C to stop"
Write-Host ""

function Send-Response($stream, [int]$statusCode, [string]$statusText, [string]$contentType, [string]$cacheControl, [byte[]]$body, [bool]$headOnly) {
  $header = "HTTP/1.1 $statusCode $statusText`r`n" +
    "Content-Type: $contentType`r`n" +
    "Content-Length: $($body.Length)`r`n" +
    "Cache-Control: $cacheControl`r`n" +
    "Connection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
  $stream.Write($headerBytes, 0, $headerBytes.Length)
  if (-not $headOnly -and $body.Length -gt 0) {
    $stream.Write($body, 0, $body.Length)
  }
  $stream.Flush()
}

try {
  while ($true) {
    if (-not $listener.Pending()) {
      Start-Sleep -Milliseconds 15
      continue
    }
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 3000
      $client.SendTimeout = 5000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
      $reqLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($reqLine)) { continue }
      while ($true) {
        $line = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($line)) { break }
      }

      $parts = $reqLine.Split(' ')
      $method = $parts[0]
      $target = if ($parts.Length -ge 2) { $parts[1] } else { '/' }
      $headOnly = ($method -eq 'HEAD')

      $qIdx = $target.IndexOf('?')
      $rawPath = if ($qIdx -ge 0) { $target.Substring(0, $qIdx) } else { $target }
      $query = if ($qIdx -ge 0) { $target.Substring($qIdx + 1) } else { '' }

      if ($prefix) {
        if ($rawPath -eq $prefix) {
          # Same as GitHub Pages: /repo -> /repo/
          $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 301 Moved Permanently`r`nLocation: $prefix/`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
          $stream.Write($hdr, 0, $hdr.Length); $stream.Flush()
          continue
        }
        if (-not $rawPath.StartsWith("$prefix/")) {
          Write-Host "404 (outside base path): $target" -ForegroundColor Red
          $body = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found (outside base path $prefix/): $rawPath")
          Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' 'no-store' $body $headOnly
          continue
        }
        $rawPath = $rawPath.Substring($prefix.Length)
      }
      if ([string]::IsNullOrWhiteSpace($rawPath) -or $rawPath -eq '/') {
        $rawPath = '/index.html'
      }

      $relPath = [Uri]::UnescapeDataString($rawPath.TrimStart('/')).Replace('/', '\')
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))

      if (-not $fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
        Write-Host "404: $target" -ForegroundColor Red
        $body = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $rawPath")
        Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' 'no-store' $body $headOnly
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $mime = if ($mimeMap.ContainsKey($ext)) { $mimeMap[$ext] } else { 'application/octet-stream' }
      $cache = if ($ext -eq '.html') {
        'no-cache, no-store, must-revalidate'
      } elseif ($query -match '(^|&)v=') {
        'public, max-age=31536000, immutable'
      } else {
        'no-cache'
      }

      $body = [System.IO.File]::ReadAllBytes($fullPath)
      Send-Response $stream 200 'OK' $mime $cache $body $headOnly
    } catch {
      # Ignore aborted client connections
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
