$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$installer = Join-Path $projectRoot 'release\windows\Application-Setup.exe'
$smokeRoot = Join-Path $env:TEMP ("nova-explorer-installer-test-" + [guid]::NewGuid().ToString('N'))
$installDir = Join-Path $smokeRoot 'app'
$originalAppData = $env:APPDATA
$testAppData = Join-Path $smokeRoot 'appdata'
$appDataDir = Join-Path $testAppData 'com.novaexplorer.desktop'
$databasePath = Join-Path $appDataDir 'nova_explorer.db'
$appProcess = $null

if (-not (Test-Path -LiteralPath $installer)) {
    throw "Installer is missing: $installer"
}

try {
    New-Item -ItemType Directory -Path $smokeRoot -Force | Out-Null
    New-Item -ItemType Directory -Path $testAppData -Force | Out-Null
    $env:APPDATA = $testAppData
    Start-Process -FilePath $installer -ArgumentList @('/S', "/D=$installDir") -Wait

    $appExe = Join-Path $installDir 'nova-explorer.exe'
    $uninstaller = Join-Path $installDir 'uninstall.exe'
    if (-not (Test-Path -LiteralPath $appExe)) {
        throw 'Installer did not place the application in the selected directory.'
    }
    if (-not (Test-Path -LiteralPath $uninstaller)) {
        throw 'Installer did not create the uninstaller.'
    }
    $shortcutPath = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\NOVA EXPLORER\NOVA EXPLORER.lnk'
    if (-not (Test-Path -LiteralPath $shortcutPath)) {
        throw 'Installer did not create the Start Menu shortcut.'
    }
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
    if ($shortcut.TargetPath -ne $appExe -or $shortcut.IconLocation -notmatch [regex]::Escape([IO.Path]::GetFileName($appExe))) {
        throw 'Start Menu shortcut does not target the installed app and use its executable icon.'
    }

    $appProcess = Start-Process -FilePath $appExe -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 8
    $appProcess.Refresh()
    if ($appProcess.HasExited) {
        throw 'Installed application exited during the startup check.'
    }
    Stop-Process -Id $appProcess.Id -Force
    $appProcess = $null

    if (-not (Test-Path -LiteralPath $databasePath)) {
        throw "Application did not create its per-user database at $databasePath"
    }

    Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait
    if (Test-Path -LiteralPath $installDir) {
        throw 'Uninstaller left application files behind.'
    }
    if (-not (Test-Path -LiteralPath $databasePath)) {
        throw 'Uninstaller removed user data from the application data directory.'
    }

    $uninstallEntry = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
        ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue } |
        Where-Object { $_.DisplayName -eq 'NOVA EXPLORER' } |
        Select-Object -First 1
    if ($uninstallEntry) {
        throw 'Uninstaller left its Windows Settings / Control Panel registration behind.'
    }

    Write-Output 'PASS: selected install directory, Start Menu shortcut, app startup, user data persistence, and uninstall.'
} finally {
    if ($appProcess) { Stop-Process -Id $appProcess.Id -Force -ErrorAction SilentlyContinue }
    $cleanupUninstaller = Join-Path $installDir 'uninstall.exe'
    if (Test-Path -LiteralPath $cleanupUninstaller) {
        Start-Process -FilePath $cleanupUninstaller -ArgumentList '/S' -Wait -ErrorAction SilentlyContinue
    }
    $env:APPDATA = $originalAppData
    if (Test-Path -LiteralPath $smokeRoot) { Remove-Item -LiteralPath $smokeRoot -Recurse -Force }
}
