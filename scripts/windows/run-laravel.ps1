param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\\..")).Path,
  [string]$HostAddress = "0.0.0.0",
  [int]$Port = 8000
)

$ErrorActionPreference = "Stop"

function Test-Port([int]$ListenPort) {
    try {
        if (Get-NetTCPConnection -State Listen -LocalPort $ListenPort -ErrorAction Stop) { return $true }
    } catch {}
    return [bool](netstat -ano | Select-String -Pattern (":$ListenPort\s+.*LISTENING"))
}

if (Test-Port $Port) { return }

$laravelDir = Join-Path $ProjectRoot "laravel"
$php = "C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php.exe"
if (-not (Test-Path $php)) { $php = "php" }

$dataDir = Join-Path $env:LOCALAPPDATA "WorkColbeefSuite"
$logDir = Join-Path $dataDir "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$outLog = Join-Path $logDir "laravel-out.log"
$errLog = Join-Path $logDir "laravel-err.log"

Start-Process -FilePath $php `
  -ArgumentList @("artisan", "serve", "--host=$HostAddress", "--port=$Port") `
  -WorkingDirectory $laravelDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput $outLog `
  -RedirectStandardError $errLog | Out-Null

