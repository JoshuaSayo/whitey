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
    Pop $0
    ClearErrors
  ${EndIf}
!macroend
