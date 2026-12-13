# VideoMind (Laqta) — Portable 1-Click Public HTTPS Platform Launcher (Works on ANY Windows PC)
# Auto-sets up Python venv + downloads official Cloudflare Tunnel if missing, then goes LIVE over HTTPS!

$ErrorActionPreference = "Stop"
$PlatformDir = $PSScriptRoot
$BackendDir = Join-Path $PlatformDir "backend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$BinDir = Join-Path $PlatformDir "bin"
$CfExe = Join-Path $BinDir "cloudflared.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "First run on this machine: creating Python venv & installing dependencies..." -ForegroundColor Cyan
    if (Get-Command uv -ErrorAction SilentlyContinue) {
        uv venv --python 3.12 $VenvDir
        uv pip install --python $VenvPython -r (Join-Path $BackendDir "requirements.txt")
    } else {
        python -m venv $VenvDir
        & $VenvPython -m pip install -r (Join-Path $BackendDir "requirements.txt")
    }
}

if (-not (Test-Path $CfExe)) {
    Write-Host "Downloading official Cloudflare Tunnel binary (free, no account needed)..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
    Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile $CfExe
}

if (-not (Test-Path (Join-Path $PlatformDir "renderer\node_modules"))) {
    if (Get-Command npm -ErrorAction SilentlyContinue) {
        Write-Host "Installing Remotion renderer dependencies (for 1080x1920 AI Robot Recaps)..." -ForegroundColor Cyan
        Push-Location (Join-Path $PlatformDir "renderer")
        npm install --no-audit --no-fund
        Pop-Location
    }
}

$env:PORT = "8080"
$env:PYTHONIOENCODING = "utf-8"
Write-Host "Starting VideoMind Platform Backend on http://127.0.0.1:8080 ..." -ForegroundColor Cyan
$serverProc = Start-Process -FilePath $VenvPython -ArgumentList "main.py" -WorkingDirectory $BackendDir -PassThru

Start-Sleep -Seconds 3
Write-Host ""
Write-Host "Starting Free Cloudflare Public HTTPS Tunnel (copy the https://*.trycloudflare.com URL below)..." -ForegroundColor Green
Write-Host "Press Ctrl+C to stop both the tunnel and the server." -ForegroundColor Yellow
Write-Host ""

try {
    & $CfExe tunnel --url http://127.0.0.1:8080
} finally {
    if ($serverProc -and -not $serverProc.HasExited) {
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
}
