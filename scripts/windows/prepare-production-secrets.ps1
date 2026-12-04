[CmdletBinding()]
param(
    [string]$Root = "C:\Users\USUARIO\Documents"
)

$ErrorActionPreference = "Stop"
$outDir = Join-Path $Root ".workcolbeef-production\secrets"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-Secret([int]$Bytes = 48) {
    $buffer = New-Object byte[] $Bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
    return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+', 'x').Replace('/', 'y')
}

$apps = @(
    @{ Prefix = "JURICOM"; EnvKey = "juricom" },
    @{ Prefix = "ORION"; EnvKey = "desposte" },
    @{ Prefix = "INVENTARIOS"; EnvKey = "inventarios" },
    @{ Prefix = "LOGIMEAT"; EnvKey = "app-logistica" },
    @{ Prefix = "CONTABILIDAD"; EnvKey = "contabilidad" },
    @{ Prefix = "CONTRATISTA"; EnvKey = "contratista" },
    @{ Prefix = "CANALES"; EnvKey = "canales" },
    @{ Prefix = "INV_CONTROLLER"; EnvKey = "inv-controller" },
    @{ Prefix = "COLBEEF_OPS"; EnvKey = "colbeef-ops" },
    @{ Prefix = "PAGO_PROVEEDORES"; EnvKey = "pago-proveedores" },
    @{ Prefix = "GESTION_CARTERA"; EnvKey = "gestion-cartera" },
    @{ Prefix = "FACECOL"; EnvKey = "facecol" },
    @{ Prefix = "FOCALES_BIENESTAR"; EnvKey = "focales-bienestar" },
    @{ Prefix = "LENGUAS"; EnvKey = "lenguas" },
    @{ Prefix = "PLANNER_CONTROLLER"; EnvKey = "planner-controller" }
)

$portalLines = @(
    "WORKCOLBEEF_ALLOW_PRODUCTION_REPROVISION=true",
    "WORKCOLBEEF_PROVISIONING_TIMEOUT_SECONDS=5"
)

foreach ($app in $apps) {
    $secret = New-Secret
    $portalLines += "$($app.Prefix)_PROVISIONING_SECRET=$secret"
    $appSnippet = @(
        "WORKCOLBEEF_SSO_ENABLED=true",
        "WORKCOLBEEF_BASE_URL=http://192.168.20.205:8000",
        "WORKCOLBEEF_SSO_EXCHANGE_PATH=/api/sso/exchange",
        "WORKCOLBEEF_SSO_TIMEOUT_SECONDS=5",
        "WORKCOLBEEF_PROVISIONING_SECRET=$secret"
    ) -join [Environment]::NewLine
    Set-Content -Path (Join-Path $outDir "$($app.EnvKey).env.snippet") -Value $appSnippet -Encoding utf8
}

Set-Content -Path (Join-Path $outDir "laravel.env.snippet") -Value ($portalLines -join [Environment]::NewLine) -Encoding utf8

$readme = @"
Secretos generados: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')

1. Copia laravel.env.snippet dentro de Suite\laravel\.env
2. Copia cada <app>.env.snippet dentro del .env de esa aplicación
3. Completa WORKCOLBEEF_SSO_CLIENT_ID / AUDIENCE / CLIENT_SECRET con register-sso-clients.ps1
4. No subas esta carpeta a Git
"@
Set-Content -Path (Join-Path $outDir "README.txt") -Value $readme -Encoding utf8

Write-Host "Secretos listos en $outDir"
Write-Host "No se modificó ningún .env automáticamente."
