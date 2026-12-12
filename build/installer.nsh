; Closes a running copy before installing over it (user 2026-12-11: the setup said "cannot be closed,
; close it by hand" while the app sat in the tray or had been started "as administrator").
; Replaces electron-builder's check: kills the app by its exe name with its whole process tree
; (Chromium windows included) three times; if it is still there it asks Windows once (UAC) to kill
; it as administrator, and only then shows the "close it by hand / Retry" message.
!macro customCheckAppRunning
  StrCpy $R1 0
  ${Do}
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop $R0
    ${If} $R0 != 0
      ${Break}
    ${EndIf}
    IntOp $R1 $R1 + 1
    DetailPrint "$(appClosing)"
    ${If} $R1 <= 3
      nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
      Pop $R0
      Sleep 1500
    ${ElseIf} $R1 == 4
      ExecShell "runas" "$SYSDIR\taskkill.exe" '/F /T /IM "${APP_EXECUTABLE_FILENAME}"' SW_HIDE
      Sleep 3000
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
      Quit
      StrCpy $R1 3
    ${EndIf}
  ${Loop}
!macroend
