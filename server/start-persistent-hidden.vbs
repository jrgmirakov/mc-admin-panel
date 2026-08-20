' Launched by the "NovaPanelBackend" scheduled task instead of running powershell.exe directly.
' wscript.exe has no console of its own, and WshShell.Run's windowStyle=0 hides the child's
' window at creation time - this sidesteps the Windows 11 "default terminal app" delegation that
' was ignoring Task Scheduler's own Hidden setting and showing a full Windows Terminal window.
Set objShell = CreateObject("WScript.Shell")
objShell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""D:\Код\mc-admin-panel\server\start-persistent.ps1""", 0, False
