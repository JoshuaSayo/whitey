; The stock installer registers .whitey files (tauri.windows.conf.json) without telling
; Explorer, which would keep the old icon and "Select an app" until the next sign-in.
!macro NSIS_HOOK_POSTINSTALL
  !insertmacro UPDATEFILEASSOC
!macroend

; The stock per-user uninstaller handles HKCU. Older elevated Whitey builds
; could also register this exact executable in HKLM. Never elevate for cleanup.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    Push $0
    ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
    ${If} $0 == '"$INSTDIR\${MAINBINARYNAME}.exe"'
    ${OrIf} $0 == "$INSTDIR\${MAINBINARYNAME}.exe"
      DeleteRegValue HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONINFORMATION "An administrator can remove the older Whitey startup entry for all users." /SD IDOK
      ${EndIf}
    ${EndIf}
    ; After an update the stock uninstaller puts back Whitey's own, now deleted, file type.
    ReadRegStr $0 SHELL_CONTEXT "Software\Classes\.whitey" ""
    ${If} $0 == "Whitey.Board"
    ${OrIf} $0 == ""
      DeleteRegKey SHELL_CONTEXT "Software\Classes\.whitey"
    ${EndIf}
    !insertmacro UPDATEFILEASSOC
    Pop $0
    ClearErrors
  ${EndIf}
!macroend
