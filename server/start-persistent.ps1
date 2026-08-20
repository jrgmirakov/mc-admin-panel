# Keeps the Nova Panel backend running indefinitely, independent of any terminal/IDE session.
# Launched by the "NovaPanelBackend" Scheduled Task (runs at logon, and can be started manually
# via `schtasks /run /tn NovaPanelBackend`) - Task Scheduler's own process tree is not a child of
# any interactive shell, so this keeps running even after that shell/session ends, which was the
# actual root cause of the backend repeatedly going dark: it used to be started as an ad-hoc
# background process tied to a Claude Code tool session, and died whenever that session did.
$ErrorActionPreference = 'SilentlyContinue'
Set-Location -Path $PSScriptRoot

while ($true) {
    # Start-Process -WindowStyle Hidden still creates a console window and then hides it, which on
    # Windows 11 can flash full-screen when Windows Terminal is the default console host (it doesn't
    # always honor the hide before painting). CreateNoWindow tells Win32 never to create the window
    # in the first place, so there's nothing for any terminal host to flash.
    $psi = [System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = 'node'
    $psi.Arguments = '--no-warnings src/index.js'
    $psi.WorkingDirectory = $PSScriptRoot
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $proc.WaitForExit()
    Start-Sleep -Seconds 3
}
