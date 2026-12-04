[CmdletBinding()]
param(
    [string]$Root = "C:\Users\USUARIO\Documents",
    [switch]$Apply
)

$ErrorActionPreference = "Stop"
$runtime = Join-Path $Root ".workcolbeef-production"
$logs = Join-Path $runtime "logs"
$pids = Join-Path $runtime "pids"

$services = @(
    @{ Name = "workcolbeef"; Port = 8000; Path = "Suite\laravel"; File = "php"; Args = @("artisan", "serve", "--host=0.0.0.0", "--port=8000") },
    @{ Name = "juricom"; Port = 8010; Path = "Juridica\backend"; File = "python"; Args = @("-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8010") },
    @{ Name = "orion"; Port = 8004; Path = "Orion"; File = "python"; Args = @("app.py") },
    @{ Name = "inventarios"; Port = 8501; Path = "Inventarios"; File = "python"; Args = @("-m", "streamlit", "run", "main_colbeef_web.py", "--server.address", "0.0.0.0", "--server.port", "8501", "--server.headless", "true") },
    @{ Name = "inventarios-provisioning"; Port = 8502; Path = "Inventarios"; File = "python"; Args = @("workcolbeef_provisioning.py") },
    @{ Name = "logimeat"; Port = 8088; Path = "logimeat"; File = "php"; Args = @("-S", "0.0.0.0:8088") },
    @{ Name = "contabilidad"; Port = 7000; Path = "Contabilidad"; File = "python"; Args = @("-m", "waitress", "--listen=0.0.0.0:7000", "app:app") },
    @{ Name = "contratistas"; Port = 8009; Path = "control-contratista"; File = "php"; Args = @("artisan", "serve", "--host=0.0.0.0", "--port=8009") },
    @{ Name = "canales"; Port = 8016; Path = "Liberacion-de-canales"; File = "php"; Args = @("artisan", "serve", "--host=0.0.0.0", "--port=8016") },
    @{ Name = "inv-controller-api"; Port = 4000; Path = "Inventario_Bodegas"; File = "npm.cmd"; Args = @("run", "server") },
    @{ Name = "inv-controller-web"; Port = 5175; Path = "Inventario_Bodegas"; File = "npm.cmd"; Args = @("run", "dev", "--", "--host", "0.0.0.0", "--port", "5175") },
    @{ Name = "colbeef-ops"; Port = 8081; Path = "Colbeef-Ops\backend"; File = "npm.cmd"; Args = @("start") },
    @{ Name = "pago-proveedores"; Port = 8100; Path = "pago_provedores-colbeef"; File = "python"; Args = @("-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100") },
    @{ Name = "gestion-cartera"; Port = 8765; Path = "gestion-cartera"; File = "python"; Args = @("servidor.py") },
    @{ Name = "facecol"; Port = 5005; Path = "FaceCOL\api"; File = "npm.cmd"; Args = @("start") },
    @{ Name = "focales-bienestar"; Port = 3020; Path = "Focales_Bienestar"; File = "npm.cmd"; Args = @("start") },
    @{ Name = "inventario-lenguas"; Port = 8007; Path = "inventario-de-lenguas"; File = "php"; Args = @("artisan", "serve", "--host=0.0.0.0", "--port=8007") },
    @{ Name = "planner-controller"; Port = 4173; Path = "planner_controller"; File = "node"; Args = @("server.js") }
)

function Test-Port([int]$Port) {
    return $null -ne (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Stop-ManagedProcess([string]$Name) {
    $pidFile = Join-Path $pids "$Name.pid"
    if (-not (Test-Path $pidFile)) {
        return
    }
    $managedPid = [int](Get-Content $pidFile -Raw)
    if (Get-Process -Id $managedPid -ErrorAction SilentlyContinue) {
        & taskkill.exe /PID $managedPid /T /F | Out-Null
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

function Wait-Port([string]$Name, [int]$Port) {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if (Test-Port $Port) {
            Write-Host "OK  $Name escucha en $Port"
            return
        }
        Start-Sleep -Seconds 1
    }
    throw "$Name no abrió el puerto $Port. Revisa $logs\$Name.err.log"
}

if (-not $Apply) {
    Write-Host "SIMULACION: se reiniciarían $($services.Count) servicios."
    $services | ForEach-Object {
        Write-Host ("  {0,-28} puerto {1}" -f $_.Name, $_.Port)
    }
    exit 0
}

New-Item -ItemType Directory -Force -Path $logs, $pids | Out-Null

# No se detienen procesos ajenos: un puerto ocupado sin PID administrado aborta.
foreach ($service in $services) {
    $pidFile = Join-Path $pids "$($service.Name).pid"
    if ((Test-Port $service.Port) -and -not (Test-Path $pidFile)) {
        throw "El puerto $($service.Port) de $($service.Name) está ocupado por un proceso no administrado. Detén el proceso manual antes del primer despliegue."
    }
    $workingDirectory = Join-Path $Root $service.Path
    if (-not (Test-Path $workingDirectory -PathType Container)) {
        throw "No existe la ruta de $($service.Name): $workingDirectory"
    }
    if (-not (Get-Command $service.File -ErrorAction SilentlyContinue)) {
        throw "No se encontró el ejecutable '$($service.File)' para $($service.Name)."
    }
}

foreach ($service in $services) {
    Stop-ManagedProcess $service.Name
    $stdout = Join-Path $logs "$($service.Name).out.log"
    $stderr = Join-Path $logs "$($service.Name).err.log"
    $process = Start-Process -FilePath $service.File -ArgumentList $service.Args `
        -WorkingDirectory (Join-Path $Root $service.Path) -WindowStyle Hidden `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    Set-Content -Path (Join-Path $pids "$($service.Name).pid") -Value $process.Id
}

foreach ($service in $services) {
    Wait-Port $service.Name $service.Port
}

Write-Host "Todos los servicios SSO quedaron activos."
