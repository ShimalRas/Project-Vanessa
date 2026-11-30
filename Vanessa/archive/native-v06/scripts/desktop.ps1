param(
    [ValidateSet('install','dev','preview','build','test','tauri','native-build','info')]
    [string]$Task = 'dev'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$localCargo = Join-Path $projectRoot '.tools/cargo'
$localRustup = Join-Path $projectRoot '.tools/rustup'
if (Test-Path -LiteralPath (Join-Path $localCargo 'bin/cargo.exe')) {
    $env:CARGO_HOME = $localCargo
    $env:RUSTUP_HOME = $localRustup
    $env:PATH = (Join-Path $localCargo 'bin') + ';' + $env:PATH
}
if ($Task -in @('tauri', 'native-build')) {
    $vsWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    if (Test-Path -LiteralPath $vsWhere) {
        $vsRoot = & $vsWhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
        if ($vsRoot) {
            $vsDevCmd = Join-Path $vsRoot.Trim() 'Common7/Tools/VsDevCmd.bat'
            if (Test-Path -LiteralPath $vsDevCmd) {
                $vsEnvLines = & $env:ComSpec /d /c ('call "{0}" -no_logo -arch=x64 -host_arch=x64 >nul && set' -f $vsDevCmd)
                if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the installed Microsoft C++/SDK environment.' }
                $vsAllowedKeys = @('Path','INCLUDE','LIB','LIBPATH','VCINSTALLDIR','VCToolsInstallDir','VCToolsVersion','VSINSTALLDIR','VisualStudioVersion','WindowsSdkDir','WindowsSDKVersion','WindowsSdkBinPath','WindowsSdkVerBinPath','UniversalCRTSdkDir','UCRTVersion','VSCMD_ARG_HOST_ARCH','VSCMD_ARG_TGT_ARCH')
                foreach ($vsLine in $vsEnvLines) {
                    $vsPair = $vsLine -split '=', 2
                    if ($vsPair.Count -eq 2 -and $vsPair[0] -in $vsAllowedKeys) {
                        [Environment]::SetEnvironmentVariable($vsPair[0], $vsPair[1], 'Process')
                    }
                }
            }
        }
    }
}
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
    'tauri' { @('run', 'tauri', '--', 'dev') }
    'native-build' { @('run', 'tauri', '--', 'build', '--no-bundle') }
    'info' { @('run', 'tauri', '--', 'info') }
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
