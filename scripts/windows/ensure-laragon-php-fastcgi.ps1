$ErrorActionPreference = 'Stop'

$phpCgi = 'C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\php-cgi.exe'
$workingDirectory = Split-Path -Parent $phpCgi

if (-not (Test-Path $phpCgi)) {
    exit 1
}

foreach ($port in 9003, 9004) {
    $listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($listening) {
        continue
    }

    Start-Process `
        -FilePath $phpCgi `
        -ArgumentList '-b', "127.0.0.1:$port" `
        -WorkingDirectory $workingDirectory `
        -WindowStyle Hidden
}
