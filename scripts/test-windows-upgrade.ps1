# Exercise the same current-user install and passive upgrade as the desktop updater.
# Never run an installer against a contributor's Windows profile.
param([Parameter(Mandatory)] [string]$BundleDirectory)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Requires a disposable GitHub-hosted Windows runner.'
}

$previous = '0.2.0'
$previousHash = 'd5e12c9b9ca1f94c932b4fbbd5fcf7b188b1430718ef873613bc6127b335bec6'
$current = (Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
$exe = Join-Path $env:LOCALAPPDATA 'Whitey\whitey.exe'
$config = Join-Path $env:APPDATA 'io.github.joshuasayo.whitey'
$workspace = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Whitey'
if ((Test-Path -LiteralPath (Split-Path -Parent $exe)) -or (Test-Path -LiteralPath $workspace) -or
    (Test-Path -LiteralPath $config) -or $env:WHITEY_DATA_DIR) {
    throw 'Expected a fresh profile and the default Documents folder.'
}

function Install-WhiteyTestBuild([string]$Path, [string]$Version, [string[]]$Options) {
    $file = Get-Item -LiteralPath $Path
    if ($file.VersionInfo.ProductVersion -ne $Version -or $file.VersionInfo.ProductName -ne 'Whitey') {
        throw "Unexpected installer identity for $Version"
    }
    Write-Host "Windows installer $Version SHA-256 $((Get-FileHash -LiteralPath $Path).Hash)"
    $task = Start-Process -FilePath $file.FullName -ArgumentList $Options -PassThru -WindowStyle Hidden
    if (!$task.WaitForExit(180000) -or $task.ExitCode -ne 0) { throw "Installation failed for $Version" }
    if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $Version) {
        throw "Expected installed Whitey $Version"
    }
}

# Every read is of the one value for this test app. Exercise registration through Preferences.
function Get-WhiteyStartup {
    $key = 'SOFTWARE\Microsoft\Windows\CurrentVersion\Run'
    foreach ($scope in 'HKEY_CURRENT_USER', 'HKEY_LOCAL_MACHINE') {
        $value = [Microsoft.Win32.Registry]::GetValue("$scope\$key", 'Whitey', $null)
        if ($null -ne $value) {
            if ($value -ne ('"' + $exe + '"')) { throw "Unexpected startup target in $scope" }
            $scope
        }
    }
}

function Test-WhiteyStartup([string]$Version, [string]$Action) {
    $before = (Get-FileHash -LiteralPath $board).Hash
    $backups = Join-Path $workspace 'backups'
    $existing = @(Get-ChildItem -LiteralPath $backups -File -Filter '*-session-start.whitey')
    # Playwright attaches only to this fresh, local WebView2 on the disposable runner.
    $profile = Join-Path $env:RUNNER_TEMP ("whitey-webview-" + [guid]::NewGuid())
    $app = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden -Environment @{
        WEBVIEW2_USER_DATA_FOLDER = $profile
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=0'
    }
    $limit = [DateTime]::UtcNow.AddSeconds(60)
    do {
        if ($app.HasExited) { throw "Whitey $Version exited at startup" }
        Start-Sleep -Milliseconds 300
        $app.Refresh()
        $fresh = @(Get-ChildItem -LiteralPath $backups -File -Filter '*-session-start.whitey' |
            Where-Object { $_.Name -notin $existing.Name })
    } until (($fresh.Count -and $app.MainWindowHandle) -or [DateTime]::UtcNow -gt $limit)
    if ($fresh.Count -ne 1 -or (Get-FileHash -LiteralPath $fresh[0].FullName).Hash -ne $before) {
        throw "Missing or changed first-open backup in $Version"
    }
    $portFile = Get-ChildItem -LiteralPath $profile -Filter DevToolsActivePort -File -Recurse
    if (@($portFile).Count -ne 1) { throw 'Expected one test WebView2 endpoint' }
    $port = Get-Content -LiteralPath $portFile.FullName -TotalCount 1
    node scripts/test-windows-startup.cjs $port $Action
    if ($LASTEXITCODE) { throw "Failed to exercise startup preference on $Version" }
    if (!$app.CloseMainWindow() -or !$app.WaitForExit(30000)) { throw "Whitey $Version did not close normally" }
    if ((Get-Content -LiteralPath $board -Raw | ConvertFrom-Json).items.Count -ne 136) { throw 'Incomplete board' }
    Write-Host "PASS installed Whitey $Version opened 136 items, made an exact backup and closed"
}

function Test-WhiteyUninstall {
    $uninstaller = Join-Path (Split-Path -Parent $exe) 'uninstall.exe'
    $saved = (Get-FileHash -LiteralPath $board).Hash
    $process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
    if ($process.ExitCode -ne 0 -or (Test-Path -LiteralPath $exe)) { throw 'Uninstall failed' }
    if ((Get-FileHash -LiteralPath $board).Hash -ne $saved) { throw 'Uninstall changed the board' }
    $left = @(Get-WhiteyStartup)
    Write-Host "Windows startup registration after uninstall: $($left.Count) $left"
    if ($left.Count) { throw 'Uninstall left a Whitey startup entry' }
    Write-Host 'PASS Windows uninstall cleared startup and preserved the board'
}

if (@(Get-WhiteyStartup).Count) { throw 'Expected a clean startup configuration' }
$oldFile = "Whitey_${previous}_x64-setup.exe"
$oldPath = Join-Path $env:RUNNER_TEMP $oldFile
curl.exe --fail --silent --show-error --location --proto '=https' --retry 4 --output $oldPath "https://github.com/JoshuaSayo/whitey/releases/download/v$previous/$oldFile"
if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $oldPath).Hash -ne $previousHash) { throw 'Wrong published installer' }
Install-WhiteyTestBuild $oldPath $previous @('/S')

$board = Join-Path $workspace 'workspace.whitey'
$assets = Join-Path $workspace 'assets'
$sample = Get-Content -LiteralPath 'website/boards/Whitey-Night-Class.whitey' -Raw | ConvertFrom-Json -AsHashtable
foreach ($path in @($assets, (Join-Path $workspace 'backups'), $config)) {
    [IO.Directory]::CreateDirectory($path) | Out-Null
}
[IO.File]::WriteAllText((Join-Path $config 'settings.json'), '{"tourDone":true,"autoUpdate":false}')
if ($sample.assets.Count -ne 5) { throw 'Expected five pictures' }
foreach ($name in $sample.assets.Keys) {
    if ($name -notmatch '^[a-f0-9]{64}\.[a-z0-9]+$') { throw 'Unexpected asset name' }
    [IO.File]::WriteAllBytes((Join-Path $assets $name), [Convert]::FromBase64String($sample.assets[$name]))
}
$sample.Remove('assets')
[IO.File]::WriteAllText($board, ($sample | ConvertTo-Json -Compress -Depth 100))
Test-WhiteyStartup $previous enable
$registration = @(Get-WhiteyStartup)
Write-Host "Windows startup $previous before upgrade: $registration"
if ($registration.Count -ne 1) { throw 'Missing or duplicate startup entry' }
$saved = (Get-FileHash -LiteralPath $board).Hash
Install-WhiteyTestBuild (Join-Path $BundleDirectory "Whitey_${current}_x64-setup.exe") $current @('/P', '/UPDATE')
if ((Get-FileHash -LiteralPath $board).Hash -ne $saved) { throw 'Upgrade changed the saved board' }
if (@(Get-WhiteyStartup).Count -ne 1) { throw 'Upgrade dropped or duplicated startup' }
Test-WhiteyStartup $current cycle
$registration = @(Get-WhiteyStartup)
Write-Host "Windows startup $current after re-enabling: $registration"
Test-WhiteyUninstall
if ($registration.Count -ne 1 -or $registration[0] -ne 'HKEY_CURRENT_USER') { throw 'Startup must be per-user' }
# Retest a path with spaces. A reinstall starts with startup off.
$exe = Join-Path $env:LOCALAPPDATA 'Whitey QA Install\whitey.exe'
if (Test-Path -LiteralPath (Split-Path -Parent $exe)) { throw 'Expected an unused directory' }
Install-WhiteyTestBuild (Join-Path $BundleDirectory "Whitey_${current}_x64-setup.exe") $current @('/S', "/D=$(Split-Path -Parent $exe)")
Test-WhiteyStartup $current enable
if ((Get-WhiteyStartup) -ne 'HKEY_CURRENT_USER') { throw 'Wrong custom startup registration' }
Test-WhiteyUninstall
Write-Host 'PASS Windows reinstall in a custom directory preserved the workspace'
$images = @(Get-ChildItem -LiteralPath $assets -File)
if ($images.Count -ne 5) { throw 'Missing pictures' }
foreach ($image in $images) {
    if ((Get-FileHash -LiteralPath $image.FullName).Hash -ne $image.BaseName) { throw "Changed $($image.Name)" }
}
Write-Host "PASS Windows upgrade $previous -> $current preserved the board and five pictures"
