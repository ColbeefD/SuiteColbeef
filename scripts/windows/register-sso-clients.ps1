[CmdletBinding()]
param(
    [string]$Root = "C:\Users\USUARIO\Documents",
    [switch]$Apply,
    [switch]$ActivateOnly
)

$ErrorActionPreference = "Stop"
$laravel = Join-Path $Root "Suite\laravel"
if (-not (Test-Path (Join-Path $laravel "artisan"))) {
    throw "No se encontró $laravel\artisan"
}

$clients = @(
    @{ ClientId = "juricom"; Audience = "juricom"; Base = "http://192.168.20.205:8010"; Callback = "/auth/sso/workcolbeef"; Name = "Juricom"; App = "juricom" },
    @{ ClientId = "orion-desposte"; Audience = "orion-desposte"; Base = "http://192.168.20.205:8004"; Callback = "/auth/sso/workcolbeef"; Name = "Desposte"; App = "desposte" },
    @{ ClientId = "inventarios"; Audience = "inventarios"; Base = "http://192.168.20.205:8501"; Callback = "/"; Name = "Inventarios"; App = "inventarios" },
    @{ ClientId = "app-logistica"; Audience = "app-logistica"; Base = "http://192.168.20.205:8088"; Callback = "/login.php"; Name = "App Logistica"; App = "app-logistica" },
    @{ ClientId = "contabilidad"; Audience = "contabilidad"; Base = "http://192.168.20.205:7000"; Callback = "/auth/sso/workcolbeef"; Name = "Contabilidad"; App = "contabilidad" },
    @{ ClientId = "contratista"; Audience = "contratista"; Base = "http://192.168.20.205:8009"; Callback = "/auth/sso/workcolbeef"; Name = "Contratistas"; App = "contratista" },
    @{ ClientId = "canales"; Audience = "canales"; Base = "http://192.168.20.205:8016"; Callback = "/auth/sso/workcolbeef"; Name = "Canales"; App = "canales" },
    @{ ClientId = "inv-controller"; Audience = "inv-controller"; Base = "http://192.168.20.205:5175"; Callback = "/auth/sso/workcolbeef"; Name = "Inv Controller"; App = "inv-controller" },
    @{ ClientId = "colbeef-ops"; Audience = "colbeef-ops"; Base = "http://192.168.20.205:8081"; Callback = "/auth/sso/workcolbeef"; Name = "Colbeef Ops"; App = "colbeef-ops" },
    @{ ClientId = "pago-proveedores"; Audience = "pago-proveedores"; Base = "http://192.168.20.205:8100"; Callback = "/auth/sso/workcolbeef"; Name = "Pago Proveedores"; App = "pago-proveedores" },
    @{ ClientId = "gestion-cartera"; Audience = "gestion-cartera"; Base = "http://192.168.20.205:8765"; Callback = "/auth/sso/workcolbeef"; Name = "Gestion Cartera"; App = "gestion-cartera" },
    @{ ClientId = "facecol"; Audience = "facecol"; Base = "http://192.168.20.205:5005"; Callback = "/auth/sso/workcolbeef"; Name = "FaceCOL"; App = "administracion-gh" },
    @{ ClientId = "focales-bienestar"; Audience = "focales-bienestar"; Base = "http://192.168.20.205:3020"; Callback = "/auth/sso/workcolbeef"; Name = "Focales Bienestar"; App = "focales-bienestar" },
    @{ ClientId = "lenguas"; Audience = "lenguas"; Base = "http://192.168.20.205:8007"; Callback = "/auth/sso/workcolbeef"; Name = "Inventario Lenguas"; App = "lenguas" },
    @{ ClientId = "planner-controller"; Audience = "planner-controller"; Base = "http://192.168.20.205:4173"; Callback = "/auth/sso/workcolbeef"; Name = "Planner Controller"; App = "planner-controller" }
)

$secretsDir = Join-Path $Root ".workcolbeef-production\secrets"
New-Item -ItemType Directory -Force -Path $secretsDir | Out-Null
$secretLog = Join-Path $secretsDir "sso-client-secrets.txt"

if (-not $Apply) {
    Write-Host "SIMULACION: se registrarían $($clients.Count) clientes SSO."
    $clients | ForEach-Object {
        Write-Host ("  {0,-22} {1}{2}" -f $_.ClientId, $_.Base, $_.Callback)
    }
    exit 0
}

$lines = @("SSO clients $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
Push-Location $laravel
try {
    foreach ($client in $clients) {
        if ($ActivateOnly) {
            php artisan portal:sso-client $client.ClientId `
                --application=$($client.App) `
                --callback-path=$($client.Callback) `
                --activate-only
            if ($LASTEXITCODE -ne 0) { throw "Fallo activando $($client.ClientId)" }
            continue
        }

        $output = php artisan portal:sso-client $client.ClientId $client.Audience $client.Base `
            --name="$($client.Name)" 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Fallo registrando $($client.ClientId): $output" }
        $secret = ($output | Select-String -Pattern '^[A-Za-z0-9_-]{40,}$' | Select-Object -Last 1).Line
        if (-not $secret) {
            throw "No se pudo capturar el secreto de $($client.ClientId)."
        }
        $lines += "$($client.ClientId)=$secret"
        php artisan portal:sso-client $client.ClientId `
            --application=$($client.App) `
            --callback-path=$($client.Callback) `
            --activate-only
        if ($LASTEXITCODE -ne 0) { throw "Fallo activando $($client.ClientId)" }
        Write-Host "OK $($client.ClientId)"
    }
}
finally {
    Pop-Location
}

if (-not $ActivateOnly) {
    Set-Content -Path $secretLog -Value ($lines -join [Environment]::NewLine) -Encoding utf8
    Write-Host "Secretos SSO guardados en $secretLog"
    Write-Host "Cópialos a cada .env como WORKCOLBEEF_SSO_CLIENT_SECRET."
}
