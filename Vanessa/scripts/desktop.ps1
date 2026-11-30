param(
    [ValidateSet('install','dev','preview','build','test','format','format:check','tauri','native-build','info')]
    [string]$Task = 'dev'
)
$ErrorActionPreference = 'Stop'
if ($Task -in @('tauri', 'native-build', 'info')) { throw 'Native desktop operations are retired for this milestone. Use scripts/start-hub.ps1 for the PWA. Original source and diagnostics are preserved.' }
$projectRoot = Split-Path $PSScriptRoot -Parent
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$nodePath = if ($nodeCommand) { $nodeCommand.Source } else {
    Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
}
if (-not (Test-Path -LiteralPath $nodePath)) { throw 'Install Node.js 22.12+ or 24 LTS with npm, then reopen PowerShell.' }
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
$npmCli = Join-Path $projectRoot '.tools/npm/package/bin/npm-cli.js'
$env:PATH = (Split-Path $nodePath -Parent) + ';' + $env:PATH
$env:NODE_USE_SYSTEM_CA = '1'
$env:npm_config_cache = Join-Path $projectRoot '.tmp/npm-cache'
$arguments = switch ($Task) {
    'install' { @('ci', '--no-audit', '--no-fund') }
    default { @('run', $Task) }
}
Push-Location (Join-Path $projectRoot 'desktop')
try {
    if ($npmCommand) { & $npmCommand.Source @arguments }
    elseif (Test-Path -LiteralPath $npmCli) { & $nodePath $npmCli @arguments }
    else { throw 'npm is missing. Install Node.js with npm; no global package installation is required.' }
    $desktopExit = $LASTEXITCODE
} finally { Pop-Location }
exit $desktopExit
