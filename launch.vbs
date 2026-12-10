Option Explicit

Dim fso, sh, base, ps, index

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
index = base & "\index.html"
ps = sh.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"

If fso.FileExists(ps) And fso.FileExists(base & "\launch.ps1") Then
  sh.Run """" & ps & """ -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & base & "\launch.ps1""", 0, False
Else
  sh.Run """" & index & """", 1, False
End If
