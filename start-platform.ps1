# VideoMind (Laqta) — Portable Local Platform Launcher (Works on ANY Windows PC)
$ErrorActionPreference = "Stop"
$PlatformDir = $PSScriptRoot
$BackendDir = Join-Path $PlatformDir "backend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "Setting up Python virtual environment and installing dependencies..." -ForegroundColor Cyan
    if (Get-Command uv -ErrorAction SilentlyContinue) {
        uv venv --python 3.12 $VenvDir
        uv pip install --python $VenvPython -r (Join-Path $BackendDir "requirements.txt")
    } else {
        python -m venv $VenvDir
        & $VenvPython -m pip install -r (Join-Path $BackendDir "requirements.txt")
    }
}

$env:PYTHONIOENCODING = "utf-8"
if (-not $env:PORT) { $env:PORT = "8080" }
Set-Location $BackendDir
Write-Host ""
Write-Host "Starting VideoMind Platform on http://127.0.0.1:$($env:PORT) ..." -ForegroundColor Green
& $VenvPython main.py
