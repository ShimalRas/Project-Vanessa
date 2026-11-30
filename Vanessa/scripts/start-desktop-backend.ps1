param()
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$pythonPath = Join-Path $projectRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) { throw 'Set up the existing Vanessa Python environment first. See README.md.' }
if (-not $env:VANESSA_API_TOKEN -or $env:VANESSA_API_TOKEN.Length -lt 24) {
    $tokenBytes = New-Object byte[] 32
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($tokenBytes) } finally { $random.Dispose() }
    $env:VANESSA_API_TOKEN = [Convert]::ToBase64String($tokenBytes)
}
Write-Host 'Vanessa local desktop backend: http://127.0.0.1:8765'
Write-Host 'Paste this application token into your local Vanessa window. Keep it private:'
Write-Host $env:VANESSA_API_TOKEN -ForegroundColor Magenta
Write-Host 'The token is held in this process environment; it is not written to a file.'
Write-Host 'Keep this terminal open. Ctrl+C stops the backend; conversations and memories remain local.'
Push-Location $projectRoot
try {
    & $pythonPath -m vanessa --home $projectRoot serve --port 8765
    $backendExit = $LASTEXITCODE
} finally { Pop-Location }
exit $backendExit
