# Exercise the same current-user install and passive upgrade as the desktop updater.
# Never run an installer against a contributor's Windows profile.
param(
    [Parameter(Mandatory)] [string]$BundleDirectory,
    # The public version to update from. Pin the latest one until the next release.
    [string]$Previous = '0.2.27',
    [string]$PreviousHash = '29d6214353a8008ec31b764ca9be6f03ff640f3221474f5df537933cdb552367'
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Requires a disposable GitHub-hosted Windows runner.'
}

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

# Use the installed app's controls, scoped to its own window. No global keystrokes or registry writes.
function Invoke-WhiteyControl([string]$Name) {
    $until = [DateTime]::UtcNow.AddSeconds(15)
    do {
        $elements = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
        foreach ($element in $elements) {
            if ($element.Current.Name -ne $Name -or !$element.Current.IsEnabled) { continue }
            $patterns = $element.GetSupportedPatterns().ProgrammaticName
            if ($patterns -contains [System.Windows.Automation.ExpandCollapsePattern]::Pattern.ProgrammaticName) {
                $element.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
                return
            }
            if ($patterns -contains [System.Windows.Automation.TogglePattern]::Pattern.ProgrammaticName) {
                $element.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle()
                return
            }
            if ($patterns -contains [System.Windows.Automation.InvokePattern]::Pattern.ProgrammaticName) {
                $element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
                return
            }
        }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $until)
    throw "Could not activate $Name inside Whitey"
}

function Test-WhiteyPreference([IntPtr]$Handle, [string]$Action) {
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($Handle)
    Invoke-WhiteyControl 'Menu'
    Invoke-WhiteyControl 'Workspace'
    Invoke-WhiteyControl 'Preferences'
    $states = if ($Action -eq 'cycle') { 0, 1 } else { 1 }
    foreach ($count in $states) {
        Invoke-WhiteyControl 'Open Whitey when Windows starts'
        $until = [DateTime]::UtcNow.AddSeconds(10)
        do {
            Start-Sleep -Milliseconds 200
            $entries = @(Get-WhiteyStartup)
        } until ($entries.Count -eq $count -or [DateTime]::UtcNow -gt $until)
        if ($entries.Count -ne $count) { throw "Expected $count startup entries, found $entries" }
        Write-Host "PASS Windows startup switch set $count $entries"
    }
    Invoke-WhiteyControl 'Close preferences'
}

function Test-WhiteyStartup([string]$Version, [string]$Action) {
    $before = (Get-FileHash -LiteralPath $board).Hash
    $backups = Join-Path $workspace 'backups'
    $existing = @(Get-ChildItem -LiteralPath $backups -File -Filter '*-session-start.whitey')
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility'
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
    if ($Action -ne 'open') { Test-WhiteyPreference $app.MainWindowHandle $Action }
    if (!$app.CloseMainWindow() -or !$app.WaitForExit(30000)) { throw "Whitey $Version did not close normally" }
    if ((Get-Content -LiteralPath $board -Raw | ConvertFrom-Json).items.Count -ne 136) { throw 'Incomplete board' }
    Write-Host "PASS installed Whitey $Version opened 136 items, made an exact backup and closed"
}

function Get-WhiteyFileType {
    foreach ($key in '.whitey', 'Whitey.Board\shell\open\command') {
        [Microsoft.Win32.Registry]::GetValue("HKEY_CURRENT_USER\Software\Classes\$key", '', $null)
    }
}

# Open board files the way Explorer does: closed, running, the same file again, and Whitey's own file.
function Test-WhiteyFileType {
    $type = @(Get-WhiteyFileType)
    if ($type[0] -ne 'Whitey.Board' -or $type[1] -ne ('"' + $exe + '" "%1"')) { throw "Wrong file type: $type" }
    $list = Join-Path $workspace 'tabs.json'
    $count = @((Get-Content -LiteralPath $list -Raw | ConvertFrom-Json).tabs).Count
    $steps = @(
        @{ File = 'Double click one.whitey'; Active = 'Double click one'; Added = 1 },
        @{ File = 'Double click two.whitey'; Active = 'Double click two'; Added = 2 },
        @{ File = 'Double click one.whitey'; Active = 'Double click one'; Added = 2 },
        @{ File = $board; Active = 'My board'; Added = 2 }
    )
    foreach ($step in $steps) {
        $file = $step.File
        if ($file -ne $board) {
            $file = Join-Path $env:RUNNER_TEMP $file
            $text = "Opened from $($step.File)"
            $item = @{ id = 'n1'; type = 'text'; x = 0; y = 0; w = 200; h = 40; text = $text; fontSize = 20; color = '#000000' }
            [IO.File]::WriteAllText($file, (@{ format = 'whitey'; version = 1; items = @($item); view = @{ x = 0; y = 0; zoom = 1 } } | ConvertTo-Json -Depth 5))
        }
        Invoke-Item -LiteralPath $file
        $until = [DateTime]::UtcNow.AddSeconds(60)
        do {
            Start-Sleep -Milliseconds 500
            $tabs = Get-Content -LiteralPath $list -Raw | ConvertFrom-Json
            $active = $tabs.tabs | Where-Object id -eq $tabs.active
        } until (($active.name -eq $step.Active -and @($tabs.tabs).Count -eq $count + $step.Added) -or [DateTime]::UtcNow -gt $until)
        if ($active.name -ne $step.Active -or @($tabs.tabs).Count -ne $count + $step.Added) {
            throw "Opening $file showed $($active.name) among $(@($tabs.tabs).Count) tabs"
        }
        Write-Host "PASS opening $file showed $($active.name)"
    }
    $app = @(Get-Process -Name whitey)
    if ($app.Count -ne 1) { throw "Expected one Whitey, found $($app.Count)" }
    if (!$app[0].CloseMainWindow() -or !$app[0].WaitForExit(30000)) { throw 'Whitey did not close normally' }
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
    if (@(Get-WhiteyFileType | Where-Object { $_ }).Count) { throw 'Uninstall left the .whitey file type' }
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
# An elevated copy of the old app registered for the whole machine. Leave it untouched until uninstall.
Test-WhiteyStartup $current open
Test-WhiteyUninstall

# Retest a path with spaces. A reinstall starts with startup off.
$exe = Join-Path $env:LOCALAPPDATA 'Whitey QA Install\whitey.exe'
if (Test-Path -LiteralPath (Split-Path -Parent $exe)) { throw 'Expected an unused directory' }
Install-WhiteyTestBuild (Join-Path $BundleDirectory "Whitey_${current}_x64-setup.exe") $current @('/S', "/D=$(Split-Path -Parent $exe)")
Test-WhiteyStartup $current enable
$registration = @(Get-WhiteyStartup)
Write-Host "Windows startup $current after enabling: $registration"
if ($registration.Count -ne 1 -or $registration[0] -ne 'HKEY_CURRENT_USER') { throw 'Startup must be per-user' }
Install-WhiteyTestBuild (Join-Path $BundleDirectory "Whitey_${current}_x64-setup.exe") $current @('/P', '/UPDATE')
if (@(Get-WhiteyStartup).Count -ne 1) { throw 'Update changed the startup choice' }
Test-WhiteyStartup $current cycle
Test-WhiteyFileType
if ((Get-WhiteyStartup) -ne 'HKEY_CURRENT_USER') { throw 'Wrong startup registration after toggling' }
Test-WhiteyUninstall
Write-Host 'PASS Windows reinstall in a custom directory preserved the workspace'
$images = @(Get-ChildItem -LiteralPath $assets -File)
if ($images.Count -ne 5) { throw 'Missing pictures' }
foreach ($image in $images) {
    if ((Get-FileHash -LiteralPath $image.FullName).Hash -ne $image.BaseName) { throw "Changed $($image.Name)" }
}
Write-Host "PASS Windows upgrade $previous -> $current preserved the board and five pictures"
