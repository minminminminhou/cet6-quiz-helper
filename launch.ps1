$ErrorActionPreference = 'SilentlyContinue'

$base = Split-Path -Parent $MyInvocation.MyCommand.Path
$index = Join-Path $base 'index.html'
if (-not (Test-Path -LiteralPath $index)) { exit 1 }

$node = 'C:\Program Files\nodejs\node.exe'
$server = Join-Path $base 'tts-server.js'
$port = 17655
$root = 'http://127.0.0.1:' + $port

function Test-Server {
  try {
    $r = Invoke-WebRequest -Uri ($root + '/health') -UseBasicParsing -TimeoutSec 1.2
    return ($r.StatusCode -eq 200)
  } catch { return $false }
}

# 1) 先看服务是否已在跑（旧实例可能残留）
if (-not (Test-Server)) {
  if ((Test-Path -LiteralPath $node) -and (Test-Path -LiteralPath $server)) {
    Start-Process -FilePath $node -ArgumentList @('"' + $server + '"') -WindowStyle Hidden -WorkingDirectory $base
    for ($i = 0; $i -lt 12; $i++) {
      Start-Sleep -Milliseconds 400
      if (Test-Server) { break }
    }
  }
}

# 2) 服务可用就开 http（有 PNA 头，语音不会被拦）；否则回退 file://
$useHttp = Test-Server
$url = if ($useHttp) { $root + '/' } else { ([System.Uri]$index).AbsoluteUri }

$chromePaths = @(
  'C:\Program Files\Google\Chrome\Application\chrome.exe',
  'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
)
$edgePaths = @(
  'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
)

$browser = $null
foreach ($p in $chromePaths) { if (Test-Path -LiteralPath $p) { $browser = $p; break } }
if (-not $browser) { foreach ($p in $edgePaths) { if (Test-Path -LiteralPath $p) { $browser = $p; break } } }

if ($browser) {
  Start-Process -FilePath $browser -ArgumentList @('--new-window', '--window-size=1120,860', $url)
} else {
  Start-Process -FilePath $index
}
