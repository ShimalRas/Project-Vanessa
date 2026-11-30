param(
    [string]$Python = ''
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $projectRoot
try {
    if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
        if (-not $Python) {
            $bundledPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
            if (Test-Path -LiteralPath $bundledPython) {
                $Python = $bundledPython
            } else {
                $Python = 'python'
            }
        }
        & $Python -c 'import sys; assert sys.version_info >= (3, 12), "Python 3.12+ is required"'
        if ($LASTEXITCODE -ne 0) { throw 'Install Python 3.12+ or pass -Python with its executable path.' }
        & $Python -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Virtual environment creation failed.' }
    }
    & '.\.venv\Scripts\python.exe' -m pip install -r requirements-dev.lock -e '.[api,dev]'
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    & '.\.venv\Scripts\python.exe' -m vanessa doctor
    if ($LASTEXITCODE -ne 0) { throw 'Local model check failed. Start Ollama and check ollama list.' }
    Write-Host 'Ready. Run: .\.venv\Scripts\python.exe -m vanessa chat'
} finally {
    Pop-Location
}
