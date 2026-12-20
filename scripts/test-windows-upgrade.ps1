# Exercise the same current-user install and passive upgrade as the desktop updater.
# Never run an installer against a contributor's Windows profile.
param([Parameter(Mandatory)] [string]$BundleDirectory)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Requires a disposable GitHub-hosted Windows runner.'
}

$previous = '0.1.48'
$previousHash = '32a569936ffc4b6f61518f302f76cbb54bcee834c6d4b2c9a0bfa8cee48777d1'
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

function Test-WhiteyStartup([string]$Version) {
    $before = (Get-FileHash -LiteralPath $board).Hash
    $backups = Join-Path $workspace 'backups'
    $existing = @(Get-ChildItem -LiteralPath $backups -File -Filter '*-session-start.whitey')
    $app = Start-Process -FilePath $exe -PassThru -WindowStyle Hidden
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
    if (!$app.CloseMainWindow() -or !$app.WaitForExit(30000)) { throw "Whitey $Version did not close normally" }
    if ((Get-Content -LiteralPath $board -Raw | ConvertFrom-Json).items.Count -ne 136) { throw 'Incomplete board' }
    Write-Host "PASS installed Whitey $Version opened 136 items, made an exact backup and closed"
}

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
Test-WhiteyStartup $previous
$saved = (Get-FileHash -LiteralPath $board).Hash
Install-WhiteyTestBuild (Join-Path $BundleDirectory "Whitey_${current}_x64-setup.exe") $current @('/P', '/UPDATE')
if ((Get-FileHash -LiteralPath $board).Hash -ne $saved) { throw 'Upgrade changed the saved board' }
Test-WhiteyStartup $current
$images = @(Get-ChildItem -LiteralPath $assets -File)
if ($images.Count -ne 5) { throw 'Missing pictures' }
foreach ($image in $images) {
    if ((Get-FileHash -LiteralPath $image.FullName).Hash -ne $image.BaseName) { throw "Changed $($image.Name)" }
}
Write-Host "PASS Windows upgrade $previous -> $current preserved the board and five pictures"
