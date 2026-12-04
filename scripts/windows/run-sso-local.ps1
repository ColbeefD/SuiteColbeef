$ErrorActionPreference = "Stop"

$documents = "C:\Users\USUARIO\Documents"
$runtime = "C:\Users\USUARIO\.workcolbeef-local"
$logs = Join-Path $runtime "logs"
$php84 = "C:\Users\USUARIO\AppData\Local\Microsoft\WinGet\Packages\PHP.PHP.8.4_Microsoft.Winget.Source_8wekyb3d8bbwe\php.exe"
$mysql = "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe"
$mysqlData = Join-Path $runtime "mysql-data"

New-Item -ItemType Directory -Force -Path $logs | Out-Null

function Test-Port([int]$Port) {
    return $null -ne (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Start-LocalProcess(
    [string]$Name,
    [int]$Port,
    [string]$FilePath,
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [hashtable]$Environment = @{}
) {
    if (Test-Port $Port) {
        Write-Host "OK  $Name ya escucha en $Port"
        return
    }

    $stdout = Join-Path $logs "$Name.out.log"
    $stderr = Join-Path $logs "$Name.err.log"
    $previous = @{}
    foreach ($key in $Environment.Keys) {
        $previous[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
        [Environment]::SetEnvironmentVariable($key, $Environment[$key], "Process")
    }
    try {
        Start-Process -FilePath $FilePath -ArgumentList $Arguments `
            -WorkingDirectory $WorkingDirectory -WindowStyle Hidden `
            -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    }
    finally {
        foreach ($key in $Environment.Keys) {
            [Environment]::SetEnvironmentVariable($key, $previous[$key], "Process")
        }
    }
    Write-Host "INI $Name en $Port"
}

Start-LocalProcess "mysql" 3307 $mysql @(
    "--console",
    "--basedir=C:\Program Files\MySQL\MySQL Server 8.4",
    "--datadir=$mysqlData",
    "--bind-address=127.0.0.1",
    "--port=3307",
    "--mysqlx=0"
) $runtime

Start-LocalProcess "workcolbeef" 8200 "php" @(
    "artisan", "serve", "--host=127.0.0.1", "--port=8200"
) (Join-Path $documents "Suite\laravel")

Start-LocalProcess "juricom" 8010 "python" @(
    "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8010"
) (Join-Path $documents "Juridica-sso-test\backend") @{
    DB_URL_OVERRIDE = $null
    DB_RUN_MIGRATIONS = $null
    WORKCOLBEEF_SSO_ENABLED = $null
    WORKCOLBEEF_BASE_URL = $null
    WORKCOLBEEF_SSO_EXCHANGE_PATH = $null
    WORKCOLBEEF_SSO_CLIENT_ID = $null
    WORKCOLBEEF_SSO_CLIENT_SECRET = $null
}

Start-LocalProcess "orion" 8004 "python" @("app.py") (Join-Path $documents "Orion")

Start-LocalProcess "inventarios" 8501 (Join-Path $documents "Inventarios\.venv\Scripts\python.exe") @(
    "-m", "streamlit", "run", "main_colbeef_web.py",
    "--server.address", "127.0.0.1", "--server.port", "8501", "--server.headless", "true"
) (Join-Path $documents "Inventarios")

Start-LocalProcess "inventarios-provisioning" 8502 (Join-Path $documents "Inventarios\.venv\Scripts\python.exe") @(
    "workcolbeef_provisioning.py"
) (Join-Path $documents "Inventarios")

Start-LocalProcess "logimeat" 8088 "php" @(
    "-S", "127.0.0.1:8088"
) (Join-Path $documents "logimeat")

Start-LocalProcess "contabilidad" 7000 (Join-Path $documents "Contabilidad\.venv\Scripts\waitress-serve.exe") @(
    "--listen=127.0.0.1:7000", "app:app"
) (Join-Path $documents "Contabilidad") @{
    DB_HOST = $null
    DB_PORT = $null
    DB_USER = $null
    DB_PASSWORD = $null
    DB_NAME = $null
    WORKCOLBEEF_SSO_ENABLED = $null
    WORKCOLBEEF_BASE_URL = $null
    WORKCOLBEEF_SSO_EXCHANGE_PATH = $null
    WORKCOLBEEF_SSO_CLIENT_ID = $null
    WORKCOLBEEF_SSO_CLIENT_SECRET = $null
    WORKCOLBEEF_SSO_AUDIENCE = $null
}

Start-LocalProcess "contratistas" 8009 $php84 @(
    "artisan", "serve", "--host=127.0.0.1", "--port=8009"
) (Join-Path $documents "control-contratista")

Start-LocalProcess "canales" 8016 $php84 @(
    "-S", "127.0.0.1:8016",
    "..\vendor\laravel\framework\src\Illuminate\Foundation\resources\server.php"
) (Join-Path $documents "Liberacion-de-canales\public")

Start-LocalProcess "inv-controller-api" 4010 "cmd.exe" @(
    "/c", "npm run server"
) (Join-Path $documents "Inventario_Bodegas") @{
    PORT = "4010"
}

Start-LocalProcess "inv-controller-web" 5175 "cmd.exe" @(
    "/c", "npm run dev -- --host 127.0.0.1 --port 5175"
) (Join-Path $documents "Inventario_Bodegas")

Start-LocalProcess "colbeef-ops" 3001 "cmd.exe" @(
    "/c", "npm start"
) (Join-Path $documents "Colbeef-Ops\backend") @{
    PORT = "3001"
}

Start-LocalProcess "colbeef-ops-web" 5173 "cmd.exe" @(
    "/c", "npm run dev -- --host 127.0.0.1 --port 5173"
) (Join-Path $documents "Colbeef-Ops\frontend")

Start-LocalProcess "pago-proveedores" 8100 "python" @(
    "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8100"
) (Join-Path $documents "pago_provedores-colbeef\backend") @{
    DATABASE_URL = $null
    API_PORT = "8100"
}

Write-Host ""
Write-Host "WorkColbeef local: http://127.0.0.1:8200/index.html"
