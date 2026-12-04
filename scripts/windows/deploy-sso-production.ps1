[CmdletBinding()]
param(
    [string]$Root = "C:\Users\USUARIO\Documents",
    [switch]$Apply,
    [switch]$AllowDirty,
    [switch]$SkipSecretValidation,
    [switch]$SkipRestart
)

$ErrorActionPreference = "Stop"
$serverAddress = "192.168.20.205"
$suite = Join-Path $Root "Suite"
$laravel = Join-Path $suite "laravel"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$runtime = Join-Path $Root ".workcolbeef-production"
$backupDirectory = Join-Path $runtime "backups\$timestamp"
$report = [System.Collections.Generic.List[object]]::new()

$repositories = @(
    @{ Name = "WorkColbeef"; Path = "Suite"; Branch = "master" },
    @{ Name = "Juricom"; Path = "Juridica"; Branch = "master" },
    @{ Name = "Desposte"; Path = "Orion"; Branch = "master" },
    @{ Name = "Inventarios"; Path = "Inventarios"; Branch = "main" },
    @{ Name = "App Logistica"; Path = "logimeat"; Branch = "master" },
    @{ Name = "Contabilidad"; Path = "Contabilidad"; Branch = "master" },
    @{ Name = "Contratistas"; Path = "control-contratista"; Branch = "main" },
    @{ Name = "Canales"; Path = "Liberacion-de-canales"; Branch = "main" },
    @{ Name = "Inv Controller"; Path = "Inventario_Bodegas"; Branch = "main" },
    @{ Name = "Colbeef Ops"; Path = "Colbeef-Ops"; Branch = "master" },
    @{ Name = "Pago Proveedores"; Path = "pago_provedores-colbeef"; Branch = "master" },
    @{ Name = "Gestion Cartera"; Path = "gestion-cartera"; Branch = "main" },
    @{ Name = "FaceCOL"; Path = "FaceCOL"; Branch = "main" },
    @{ Name = "Focales Bienestar"; Path = "Focales_Bienestar"; Branch = "main" },
    @{ Name = "Inventario Lenguas"; Path = "inventario-de-lenguas"; Branch = "main" },
    @{ Name = "Planner Controller"; Path = "planner_controller"; Branch = "main" }
)

$requiredProvisioningSecrets = @(
    "JURICOM_PROVISIONING_SECRET",
    "ORION_PROVISIONING_SECRET",
    "INVENTARIOS_PROVISIONING_SECRET",
    "LOGIMEAT_PROVISIONING_SECRET",
    "CONTABILIDAD_PROVISIONING_SECRET",
    "CONTRATISTA_PROVISIONING_SECRET",
    "CANALES_PROVISIONING_SECRET",
    "INV_CONTROLLER_PROVISIONING_SECRET",
    "COLBEEF_OPS_PROVISIONING_SECRET",
    "PAGO_PROVEEDORES_PROVISIONING_SECRET",
    "GESTION_CARTERA_PROVISIONING_SECRET",
    "FACECOL_PROVISIONING_SECRET",
    "FOCALES_BIENESTAR_PROVISIONING_SECRET",
    "LENGUAS_PROVISIONING_SECRET",
    "PLANNER_CONTROLLER_PROVISIONING_SECRET"
)

function Read-DotEnv([string]$Path) {
    $values = @{}
    foreach ($line in Get-Content $Path) {
        if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
        $key, $value = $line -split '=', 2
        $values[$key.Trim()] = $value.Trim().Trim('"').Trim("'")
    }
    return $values
}

function Invoke-Checked([string]$Name, [scriptblock]$Command) {
    Write-Host "==> $Name"
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Name falló con código $LASTEXITCODE."
    }
}

function Assert-CleanRepository([hashtable]$Repository) {
    $path = Join-Path $Root $Repository.Path
    if (-not (Test-Path (Join-Path $path ".git") -PathType Container)) {
        throw "No existe el repositorio $($Repository.Name): $path"
    }
    $dirty = git -C $path status --porcelain
    if ($dirty -and -not $AllowDirty) {
        throw "$($Repository.Name) tiene cambios locales. El despliegue no los sobrescribirá."
    }
    if ($dirty -and $Apply) {
        throw "-AllowDirty nunca se admite junto con -Apply."
    }
    git -C $path show-ref --verify --quiet "refs/remotes/origin/$($Repository.Branch)"
    if ($LASTEXITCODE -ne 0) {
        throw "No existe la referencia local origin/$($Repository.Branch) para $($Repository.Name). Ejecuta git fetch antes del despliegue."
    }
}

function Backup-PortalDatabase([hashtable]$Environment) {
    New-Item -ItemType Directory -Force -Path $backupDirectory | Out-Null
    $connection = $Environment["DB_CONNECTION"]
    if ($connection -eq "sqlite") {
        $database = $Environment["DB_DATABASE"]
        if (-not [IO.Path]::IsPathRooted($database)) {
            $database = Join-Path $laravel $database
        }
        if (-not (Test-Path $database -PathType Leaf)) {
            throw "No existe la base SQLite: $database"
        }
        Copy-Item $database (Join-Path $backupDirectory "workcolbeef.sqlite") -Force
        return
    }
    if ($connection -notin @("mysql", "mariadb")) {
        throw "DB_CONNECTION '$connection' no tiene respaldo automatizado."
    }
    $dump = Get-Command mysqldump -ErrorAction SilentlyContinue
    if (-not $dump) {
        throw "mysqldump es obligatorio para respaldar WorkColbeef."
    }
    $previousPassword = $env:MYSQL_PWD
    $env:MYSQL_PWD = $Environment["DB_PASSWORD"]
    try {
        $arguments = @(
            "--host=$($Environment['DB_HOST'])",
            "--port=$($Environment['DB_PORT'])",
            "--user=$($Environment['DB_USERNAME'])",
            "--single-transaction",
            "--routines",
            "--events",
            $Environment["DB_DATABASE"]
        )
        $process = Start-Process -FilePath $dump.Source -ArgumentList $arguments `
            -RedirectStandardOutput (Join-Path $backupDirectory "workcolbeef.sql") `
            -RedirectStandardError (Join-Path $backupDirectory "mysqldump.err.log") `
            -NoNewWindow -Wait -PassThru
        if ($process.ExitCode -ne 0) {
            throw "mysqldump falló. No se modificará producción."
        }
    }
    finally {
        $env:MYSQL_PWD = $previousPassword
    }
}

if (($AllowDirty -or $SkipSecretValidation) -and $Apply) {
    throw "-AllowDirty y -SkipSecretValidation solo existen para validar una copia local."
}
foreach ($tool in @("git", "php", "composer", "node", "npm", "python")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Falta la herramienta obligatoria: $tool"
    }
}
if (-not (Test-Path (Join-Path $laravel ".env") -PathType Leaf)) {
    throw "Falta $laravel\.env"
}
$portalEnv = Read-DotEnv (Join-Path $laravel ".env")
if (-not $SkipSecretValidation) {
    foreach ($secret in $requiredProvisioningSecrets) {
        if (-not $portalEnv[$secret] -or $portalEnv[$secret].Length -lt 32) {
            throw "$secret debe existir en laravel\.env y tener al menos 32 caracteres."
        }
    }
    if ($portalEnv["WORKCOLBEEF_ALLOW_PRODUCTION_REPROVISION"] -ne "true") {
        throw "WORKCOLBEEF_ALLOW_PRODUCTION_REPROVISION debe ser true en el servidor."
    }
}
foreach ($repository in $repositories) {
    Assert-CleanRepository $repository
}

if (-not $Apply) {
    Write-Host "SIMULACION CORRECTA: preflight completo para $($repositories.Count) repositorios."
    Write-Host "No se descargó código, no se migró y no se tocó ninguna base de datos."
    exit 0
}

$serverIpPresent = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object IPAddress -eq $serverAddress
if (-not $serverIpPresent) {
    throw "Seguridad: -Apply solo se admite en el servidor $serverAddress."
}

Write-Host "==> Respaldo previo de WorkColbeef"
Backup-PortalDatabase $portalEnv

foreach ($repository in $repositories) {
    $path = Join-Path $Root $repository.Path
    Invoke-Checked "Actualizar $($repository.Name)" {
        git -C $path fetch origin $repository.Branch
        if ($LASTEXITCODE -eq 0) { git -C $path switch $repository.Branch }
        if ($LASTEXITCODE -eq 0) { git -C $path pull --ff-only origin $repository.Branch }
    }
    $report.Add([pscustomobject]@{
        Component = $repository.Name
        Commit = (git -C $path rev-parse --short HEAD)
        State = "updated"
    })
}

# Dependencias y compilaciones de los componentes con artefactos reproducibles.
Invoke-Checked "Dependencias WorkColbeef" {
    composer install --working-dir=$laravel --no-dev --prefer-dist --no-interaction --optimize-autoloader
}
$composerTargets = @(
    "control-contratista",
    "Liberacion-de-canales",
    "inventario-de-lenguas"
)
foreach ($target in $composerTargets) {
    $path = Join-Path $Root $target
    if (Test-Path (Join-Path $path "composer.lock")) {
        Invoke-Checked "Dependencias PHP $target" {
            composer install --working-dir=$path --no-dev --prefer-dist --no-interaction --optimize-autoloader
        }
    }
}
$pythonTargets = @(
    "Juridica\backend",
    "Orion",
    "Inventarios",
    "Contabilidad",
    "pago_provedores-colbeef",
    "gestion-cartera"
)
foreach ($target in $pythonTargets) {
    $requirements = Join-Path (Join-Path $Root $target) "requirements.txt"
    if (Test-Path $requirements) {
        Invoke-Checked "Dependencias Python $target" {
            python -m pip install --disable-pip-version-check -r $requirements
        }
    }
}
$nodeTargets = @(
    "Inventario_Bodegas",
    "Colbeef-Ops\backend",
    "Colbeef-Ops\frontend",
    "FaceCOL\api",
    "FaceCOL\frontend",
    "Focales_Bienestar\backend",
    "Focales_Bienestar\frontend",
    "planner_controller"
)
foreach ($target in $nodeTargets) {
    $path = Join-Path $Root $target
    if (Test-Path (Join-Path $path "package-lock.json")) {
        Invoke-Checked "Dependencias Node $target" { npm --prefix $path ci }
    }
}
foreach ($target in @("Inventario_Bodegas", "Colbeef-Ops\frontend", "FaceCOL\frontend")) {
    $path = Join-Path $Root $target
    Invoke-Checked "Compilar $target" { npm --prefix $path run build }
}
Invoke-Checked "Compilar Focales Bienestar" {
    npm --prefix (Join-Path $Root "Focales_Bienestar") run build
}

Invoke-Checked "Migrar WorkColbeef" { php (Join-Path $laravel "artisan") migrate --force }
foreach ($target in @("control-contratista", "Liberacion-de-canales", "inventario-de-lenguas")) {
    $artisan = Join-Path (Join-Path $Root $target) "artisan"
    Invoke-Checked "Migrar $target" { php $artisan migrate --force }
}
Invoke-Checked "Migrar Focales Bienestar" {
    npm --prefix (Join-Path $Root "Focales_Bienestar\backend") exec -- prisma migrate deploy
}

Invoke-Checked "Activar cliente SSO de Planner" {
    php (Join-Path $laravel "artisan") portal:sso-client planner-controller `
        --application=planner-controller --callback-path=/auth/sso/workcolbeef --activate-only
}

if (-not $SkipRestart) {
    Invoke-Checked "Reiniciar servicios" {
        & (Join-Path $suite "scripts\windows\restart-sso-production.ps1") -Root $Root -Apply
    }
}

Invoke-Checked "Sincronizar usuarios y permisos" {
    php (Join-Path $laravel "artisan") portal:reprovision --all --apply --allow-production
}

$reportPath = Join-Path $runtime "deploy-$timestamp.json"
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
$report | ConvertTo-Json -Depth 3 | Set-Content $reportPath -Encoding utf8
Write-Host "DESPLIEGUE COMPLETO. Reporte: $reportPath"
