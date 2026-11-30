[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$RootDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$Python = Join-Path $RootDirectory ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $Python -PathType Leaf)) {
    Write-Error "Virtual environment not found. Run: python -m venv .venv"
    exit 1
}

Set-Location $RootDirectory
& $Python -m uvicorn src.app:app --host 127.0.0.1 --port 8000
