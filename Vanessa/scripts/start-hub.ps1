param(
    [switch]$NoOpen,
    [switch]$AppWindow,
    [switch]$CheckOnly,
    [switch]$Build,
    [switch]$OpenExisting,
    [switch]$CopyToken
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonPath = Join-Path $projectRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) { throw 'The existing Python environment is missing. Follow docs/hub.md setup.' }
& $pythonPath -c 'import httpx, fastapi, uvicorn; import vanessa.core.settings; import vanessa.providers.ollama'
if ($LASTEXITCODE -ne 0) {
    throw 'Vanessa is not installed in the existing Python environment. Run: powershell -NoProfile -File .\scripts\setup.ps1'
}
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
$previousErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    $copyTokenNext = $false
    & $pythonPath -B (Join-Path $PSScriptRoot 'start_hub.py') @hubArguments 2>&1 | ForEach-Object {
        $line = $_.ToString()
        if ($copyTokenNext) {
            if ($CopyToken) {
                try {
                    Set-Clipboard -Value $line
                    Write-Host $line -ForegroundColor Magenta
                    Write-Host 'Application token copied to clipboard. Paste it only into the local Vanessa page.' -ForegroundColor Yellow
                    Write-Host 'The clipboard may be included in Windows clipboard history or sync.'
                } catch {
                    Write-Host $line -ForegroundColor Magenta
                    Write-Warning 'Could not copy the token; copy it from this terminal instead.'
                }
            } else {
                Write-Host $line -ForegroundColor Magenta
            }
            $copyTokenNext = $false
        } else {
            Write-Host $line
            if ($CopyToken -and $line.StartsWith('Reusing the verified running Vanessa Hub')) {
                Write-Warning 'An existing Hub token cannot be recovered; use its original terminal or stop it and start a fresh Hub.'
            }
            if ($line.StartsWith('Local application token')) { $copyTokenNext = $true }
        }
    }
    $hubExit = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $previousErrorActionPreference
    Pop-Location
}
exit $hubExit
