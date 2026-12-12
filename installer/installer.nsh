; RenderQ NSIS additions (electron-builder: build.nsis.include)
;
; RenderQ.exe isn't only the app: every AI agent with RenderQ's MCP server installed runs its own windowless
; RenderQ.exe in Node mode (the stdio bridge, see electron/mcpBridge.js). Those lock the program files, and there is
; no window to close. The installer says so, and closes them (and RenderQ) once the user goes ahead.
;
; It has to happen before the old version's uninstaller starts. electron-builder's own check can't be relied on:
; - installers skip it in the elevated instance, which is the one that installs for all users;
; - the stock check in uninstallers up to RenderQ 2.6.0 never finds anything (nsExec doesn't expand %SYSTEMROOT%).
; So there is a page right before the installation, which the elevated instance shows too (customInit: silent updates).
;
; Updates started from RenderQ (--updated) have been agreed to there (components/UpdateModal.vue), MCP server included.
; They ask nothing here: same kind of installation, same folder, a progress bar, and RenderQ opens again.

Var renderqOpen                  ; "1": the RenderQ app is running
Var renderqAgents                ; "1": MCP servers of agents are running
!ifndef BUILD_UNINSTALLER
  Var renderqWasOpen             ; "1": this installer closed the app
  Var renderqText
!endif

!macro customHeader
  !define RENDERQ_POWERSHELL "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"

  ; Processes without a readable path belong to other users and can't be closed without admin rights: they are left out.
  ; No double quotes in here: it is passed as -Command "..."
  !define RENDERQ_PS "function Find-RenderQ { Get-CimInstance Win32_Process -Filter 'Name = ''${APP_EXECUTABLE_FILENAME}''' | Where-Object { $$_.ExecutablePath } }; \
    function Find-Agents { Find-RenderQ | Where-Object { $$_.CommandLine -match 'renderq-mcp|mcpBridge' } }; \
    function Stop-Agents { Find-Agents | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue } };"

  ; The agents' servers go first: one that loses its connection to RenderQ starts RenderQ again. RenderQ is asked to
  ; close, so it saves its queue, and has about 10 seconds (a check takes most of a second). Never by process tree:
  ; projects opened from RenderQ are its child processes.
  !define RENDERQ_PS_CLOSE "Stop-Agents; \
    if (@(Find-RenderQ).Count) { & $$env:SystemRoot\System32\taskkill.exe /im '${APP_EXECUTABLE_FILENAME}' *> $$null }; \
    for ($$i = 0; $$i -lt 10 -and @(Find-RenderQ).Count; $$i++) { Start-Sleep -Milliseconds 300; Stop-Agents }; \
    Find-RenderQ | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; \
    for ($$i = 0; $$i -lt 10 -and @(Find-RenderQ).Count; $$i++) { Start-Sleep -Milliseconds 300 }; \
    exit [int](@(Find-RenderQ).Count -gt 0)"

  !ifdef BUILD_UNINSTALLER
    !insertmacro renderqFunctions "un."
  !else
    !insertmacro renderqFunctions ""
    !insertmacro renderqInstallerFunctions
  !endif
!macroend

!macro renderqFunctions UN
  ; What is running -> $renderqOpen, $renderqAgents
  Function ${UN}renderqFind
    StrCpy $renderqOpen "0"
    StrCpy $renderqAgents "0"
    nsExec::Exec `"${RENDERQ_POWERSHELL}" -NoProfile -NonInteractive -Command "${RENDERQ_PS} $$agents = @(Find-Agents).Count; $$all = @(Find-RenderQ).Count; exit 1000 + 10 * [int]($$all -gt $$agents) + [int]($$agents -gt 0)"`
    Pop $0
    ${if} $0 == "1010"
    ${orIf} $0 == "1011"
      StrCpy $renderqOpen "1"
    ${endif}
    ${if} $0 == "1001"
    ${orIf} $0 == "1011"
      StrCpy $renderqAgents "1"
    ${endif}
    ${if} $0 < 1000
      ; PowerShell is blocked on this computer: any RenderQ.exe could be either
      nsExec::Exec `"$SYSDIR\cmd.exe" /c tasklist /fi "imagename eq ${APP_EXECUTABLE_FILENAME}" /nh | "$SYSDIR\find.exe" /i "${APP_EXECUTABLE_FILENAME}"`
      Pop $0
      ${if} $0 == "0"
        StrCpy $renderqOpen "1"
        StrCpy $renderqAgents "1"
      ${endif}
    ${endif}
  FunctionEnd

  ; Close everything that renderqFind finds; afterwards $renderqOpen and $renderqAgents say what couldn't be closed
  Function ${UN}renderqClose
    nsExec::Exec `"${RENDERQ_POWERSHELL}" -NoProfile -NonInteractive -Command "${RENDERQ_PS} ${RENDERQ_PS_CLOSE}"`
    Pop $0
    ${if} $0 == "0"
      StrCpy $renderqOpen "0"
      StrCpy $renderqAgents "0"
      Return
    ${endif}
    nsExec::Exec `"$SYSDIR\taskkill.exe" /im "${APP_EXECUTABLE_FILENAME}"`
    Pop $0
    Sleep 3000
    nsExec::Exec `"$SYSDIR\taskkill.exe" /f /im "${APP_EXECUTABLE_FILENAME}"`
    Pop $0
    Sleep 1000
    Call ${UN}renderqFind
  FunctionEnd
!macroend

!macro renderqInstallerFunctions
  Function renderqCloseForInstall
    ${if} $renderqOpen == "1"
      StrCpy $renderqWasOpen "1"
    ${endif}
    Call renderqClose
    ${if} $renderqOpen == "1"
    ${orIf} $renderqAgents == "1"
      Return
    ${endif}

    ; An agent session that starts during the installation would lock the files again: stop its server until the files
    ; are in place (customInstall deletes the marker) or the installer ends
    InitPluginsDir
    ${if} ${FileExists} "$PLUGINSDIR\renderq-installing"
      Return
    ${endif}
    FileOpen $0 "$PLUGINSDIR\renderq-installing" w
    FileClose $0
    System::Call 'kernel32::SetEnvironmentVariable(t "RENDERQ_INSTALLING", t "$PLUGINSDIR\renderq-installing")'
    System::Call 'kernel32::GetCurrentProcessId() i .r0'
    System::Call 'kernel32::SetEnvironmentVariable(t "RENDERQ_INSTALLER", t r0)'
    StrCpy $1 $OUTDIR
    SetOutPath $SYSDIR           ; the working folder of the new process: not the folder that is about to be replaced
    ExecShell "open" "${RENDERQ_POWERSHELL}" `-NoProfile -NonInteractive -WindowStyle Hidden -Command "${RENDERQ_PS} while ((Test-Path -LiteralPath $$env:RENDERQ_INSTALLING) -and (Get-Process -Id $$env:RENDERQ_INSTALLER -ErrorAction SilentlyContinue)) { Stop-Agents; Start-Sleep -Milliseconds 300 }"` SW_HIDE
    SetOutPath $1
  FunctionEnd

  Function renderqClosePage
    Call renderqFind
    ${if} ${isUpdated}
      ; RenderQ has started this update and is closing: give it time before saying that it is open
      ${for} $4 1 8
        ${if} $renderqOpen != "1"
          ${exitFor}
        ${endif}
        Sleep 500
        Call renderqFind
      ${next}
      ; Version 2.6.0 has an MCP server, but its update message doesn't say that it will be closed: there the page asks
      ReadRegStr $5 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
      ${if} $5 != "2.6.0"
        ${if} $renderqOpen == "1"
        ${orIf} $renderqAgents == "1"
          Call renderqCloseForInstall
        ${endif}
      ${endif}
    ${endif}
    ${if} $renderqOpen != "1"
    ${andIf} $renderqAgents != "1"
      Abort                      ; nothing to close: no page
    ${endif}

    StrCpy $2 "RenderQ"
    StrCpy $3 ""
    ${if} $renderqAgents == "1"
      StrCpy $2 "the MCP server"
      StrCpy $3 "RenderQ's MCP server is running in the background for your AI agents (Claude, Codex, Cursor and others). It has to be closed before ${PRODUCT_NAME} can be installed.$\r$\n$\r$\nClosing it disconnects RenderQ from those agents. To use it again after the installation, start a new agent session or reconnect RenderQ in the agent.$\r$\n$\r$\n"
    ${endif}
    ${if} $renderqOpen == "1"
      ${if} $renderqAgents == "1"
        StrCpy $2 "both"
        StrCpy $3 "$3RenderQ itself is open too. It saves the queue and closes. If it is rendering, stop the render in RenderQ first.$\r$\n$\r$\n"
      ${else}
        StrCpy $3 "RenderQ is open. It saves the queue and closes. If it is rendering, stop the render in RenderQ first.$\r$\n$\r$\n"
      ${endif}
    ${endif}
    ${if} $renderqAgents == "1"
      !insertmacro MUI_HEADER_TEXT "Close RenderQ's MCP server" "${PRODUCT_NAME} can't be installed while its files are in use."
    ${else}
      !insertmacro MUI_HEADER_TEXT "Close RenderQ" "${PRODUCT_NAME} can't be installed while its files are in use."
    ${endif}

    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 100% "$3Click Install to close $2 and continue, or Cancel to leave everything running."
    Pop $renderqText
    nsDialogs::Show
  FunctionEnd

  Function renderqClosePageLeave
    GetDlgItem $4 $HWNDPARENT 1
    EnableWindow $4 0
    GetDlgItem $5 $HWNDPARENT 2
    EnableWindow $5 0
    ${NSD_SetText} $renderqText "Closing RenderQ. This can take a few seconds..."
    ; The window isn't redrawn by itself while this waits
    System::Call 'user32::UpdateWindow(p $renderqText)'
    retry:
    Call renderqCloseForInstall
    ${if} $renderqOpen == "1"
    ${orIf} $renderqAgents == "1"
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "RenderQ could not be closed. Close RenderQ and your AI agents, then click Retry." IDRETRY retry
      Quit
    ${endif}
    EnableWindow $4 1
    EnableWindow $5 1
  FunctionEnd
!macroend

!macro customPageAfterChangeDir
  Page custom renderqClosePage renderqClosePageLeave
!macroend

; "For everyone or just me?" An update keeps what is installed. With both kinds installed, the page asks after all.
!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ${if} ${isUpdated}
      ${if} $hasPerMachineInstallation == "1"
      ${andIf} $hasPerUserInstallation != "1"
        ${ifNot} ${UAC_IsAdmin}
          ShowWindow $HWNDPARENT ${SW_HIDE}
          !insertmacro UAC_RunElevated
          ${if} $0 == "1223"     ; the administrator prompt was declined: back to the version that is installed
            ${StdUtils.ExecShellAsUser} $0 "$perMachineInstallationFolder\${APP_EXECUTABLE_FILENAME}" "open" ""
          ${endif}
          Quit
        ${endif}
        StrCpy $isForceMachineInstall "1"
      ${elseif} $hasPerUserInstallation == "1"
      ${andIf} $hasPerMachineInstallation != "1"
        StrCpy $isForceCurrentInstall "1"
      ${endif}
    ${endif}
  !endif
!macroend

; electron-builder's last page, which updates skip
!macro customFinishPage
  Function renderqStart
    StrCpy $1 ""
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function renderqFinishPage
    ${if} ${isUpdated}
      Call renderqStart
      Abort
    ${endif}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE renderqFinishPage
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION renderqStart
  !insertmacro MUI_PAGE_FINISH
!macroend

; Silent updates ("When I Quit" in the update message) have no pages
!macro customInit
  ${if} ${Silent}
  ${andIf} ${UAC_IsAdmin}
    !insertmacro customCheckAppRunning
  ${endif}
!macroend

; Where electron-builder looks for a running app
!macro customCheckAppRunning
  !ifdef BUILD_UNINSTALLER
    Call un.renderqFind
    ${if} $renderqOpen == "1"
    ${orIf} $renderqAgents == "1"
      ${ifNot} ${Silent}
        ${if} $renderqAgents == "1"
          MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "RenderQ's MCP server is running in the background for your AI agents (Claude, Codex, Cursor and others). It has to be closed before RenderQ can be uninstalled, and the agents lose RenderQ's tools.$\r$\n$\r$\nClick OK to close it, and RenderQ if it is open." IDOK +2
          Quit
        ${else}
          MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "RenderQ is open. Click OK to close it and uninstall. If it is rendering, stop the render first." IDOK +2
          Quit
        ${endif}
      ${endif}
      Call un.renderqClose
    ${endif}
  !else
    ; The page has asked already. This closes what started since.
    Call renderqFind
    ${if} $renderqOpen == "1"
    ${orIf} $renderqAgents == "1"
      Call renderqCloseForInstall
    ${endif}
  !endif
!macroend

!macro customInstall
  Delete "$PLUGINSDIR\renderq-installing"
  ; Open RenderQ again after a silent installation; otherwise the last page offers it, and updates do it themselves
  ${if} $renderqWasOpen == "1"
  ${andIf} ${Silent}
  ${andIfNot} ${isUpdated}
    ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" ""
  ${endif}
!macroend
