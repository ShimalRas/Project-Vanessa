param([switch]$NoOpen,[switch]$AppWindow,[switch]$CheckOnly,[switch]$Build,[switch]$OpenExisting)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonPath = Join-Path $projectRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) { throw 'The existing Python environment is missing. Follow docs/hub.md setup.' }
if ($Build) {
    & powershell.exe -NoProfile -File (Join-Path $PSScriptRoot 'desktop.ps1') -Task build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
$hubArguments = @()
if ($OpenExisting) { $hubArguments += '--open-existing' }
if ($NoOpen) { $hubArguments += '--no-open' }
if ($AppWindow) { $hubArguments += '--app-window' }
if ($CheckOnly) { $hubArguments += '--check-only' }
Push-Location -LiteralPath $projectRoot
try { & $pythonPath -B (Join-Path $PSScriptRoot 'start_hub.py') @hubArguments; $hubExit = $LASTEXITCODE } finally { Pop-Location }
exit $hubExit
