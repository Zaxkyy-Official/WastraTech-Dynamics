param(
    [switch]$CoreOnly
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "=== Menyalakan Workspace Azrya Batik ERP (WastraTech Dynamics A26-CS087) ===" -ForegroundColor Cyan

$MysqlAlive = $false
try {
    $MysqlAlive = Test-NetConnection -ComputerName 127.0.0.1 -Port 3306 -InformationLevel Quiet -WarningAction SilentlyContinue
} catch {
    $MysqlAlive = $false
}

if (-not $MysqlAlive) {
    Write-Host "[PERINGATAN] Port 3306 (MySQL/MariaDB XAMPP) belum aktif. Nyalakan MySQL di XAMPP Control Panel terlebih dahulu." -ForegroundColor Yellow
} else {
    Write-Host "[OK] MySQL/MariaDB XAMPP aktif pada 127.0.0.1:3306." -ForegroundColor Green
}

$Services = @(
    @{
        Name = "Backend Express API (:4000)"
        Dir  = Join-Path $RootDir "backend"
        Cmd  = "npm run dev"
        Port = 4000
    },
    @{
        Name = "AI Service FastAPI (:8000)"
        Dir  = Join-Path $RootDir "ai-service"
        Cmd  = "python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
        Port = 8000
    },
    @{
        Name = "Frontend Vite React (:5173)"
        Dir  = Join-Path $RootDir "frontend"
        Cmd  = "npm run dev"
        Port = 5173
    }
)

if (-not $CoreOnly) {
    $Services += @{
        Name = "Streamlit Analytics (:8501)"
        Dir  = Join-Path $RootDir "data-science"
        Cmd  = "python -m streamlit run streamlit_app.py --server.port 8501 --server.headless true"
        Port = 8501
    }
}

foreach ($svc in $Services) {
    $InUse = $false
    try {
        if ($svc.Port -eq 4000) {
            $resp = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:4000/api/v1/health' -TimeoutSec 2 -ErrorAction Stop
            $InUse = ($resp.Content -match 'azrya-batik-backend')
        } else {
            $InUse = Test-NetConnection -ComputerName 127.0.0.1 -Port $svc.Port -InformationLevel Quiet -WarningAction SilentlyContinue
        }
    } catch {
        $InUse = $false
    }

    if ($InUse) {
        Write-Host "[LEWATI] Port $($svc.Port) sudah digunakan. $($svc.Name) tidak diluncurkan ulang." -ForegroundColor Yellow
    } else {
        Write-Host "[START] $($svc.Name) di $($svc.Dir)" -ForegroundColor Cyan
        Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$($svc.Dir)'; $($svc.Cmd)"
    }
}

Write-Host ""
Write-Host "Ringkasan URL Lokal:" -ForegroundColor Green
Write-Host "  - Frontend Web App : http://localhost:5173/login"
Write-Host "  - Backend REST API : http://localhost:4000/api/v1/health"
Write-Host "  - AI Service Docs  : http://localhost:8000/docs"
Write-Host "  - Streamlit        : http://localhost:8501"
