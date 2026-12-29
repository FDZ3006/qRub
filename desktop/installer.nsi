; Compile from a clean staging folder with the app, reader guide and notices.
Unicode true
RequestExecutionLevel user
Name "qRub Desktop Beta"
OutFile "qRub-Desktop-0.2.0-beta.2-setup-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\qRub Beta"
!include "x64.nsh"
!include "LogicLib.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\qRubBeta"
Page license
LicenseData "LICENSE"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
UninstallText "Remove qRub Desktop Beta? Your library, profiles and backups will stay on this PC."
Function .onInit
  ${IfNot} ${RunningX64}
    Abort "Windows x64 is required."
  ${EndIf}
FunctionEnd
Section
  IfFileExists "$INSTDIR\qrub-beta.marker" owned
  IfFileExists "$INSTDIR\*.*" 0 owned
  Abort "The destination already contains other files."
owned:
  IfFileExists "$INSTDIR\qRub.old" interrupted
  IfFileExists "$INSTDIR\Loader.old" interrupted
  Goto stage
interrupted:
  Abort "An earlier installation needs recovery. Keep the previous files and install into a fresh folder."
stage:
  SetOutPath "$INSTDIR"
  ClearErrors
  FileOpen $0 "$INSTDIR\qrub-beta.marker" w
  IfErrors 0 +2
  Abort "Cannot write to the install folder."
  FileClose $0
  SetOverwrite on
  File /oname=qRub.new "qRub.exe"
  File /oname=Loader.new "WebView2Loader.dll"
  IfFileExists "$INSTDIR\qRub.exe" 0 fresh
  ClearErrors
  Rename "$INSTDIR\qRub.exe" "$INSTDIR\qRub.old"
  IfErrors locked
  Rename "$INSTDIR\WebView2Loader.dll" "$INSTDIR\Loader.old"
  IfErrors rollback
fresh:
  ClearErrors
  Rename "$INSTDIR\Loader.new" "$INSTDIR\WebView2Loader.dll"
  IfErrors rollback
  Rename "$INSTDIR\qRub.new" "$INSTDIR\qRub.exe"
  IfErrors 0 installed
  Delete "$INSTDIR\WebView2Loader.dll"
rollback:
  Rename "$INSTDIR\Loader.old" "$INSTDIR\WebView2Loader.dll"
  Rename "$INSTDIR\qRub.old" "$INSTDIR\qRub.exe"
locked:
  Delete "$INSTDIR\Loader.new"
  Delete "$INSTDIR\qRub.new"
  Abort "Close qRub and retry the installation."
installed:
  Delete "$INSTDIR\Loader.old"
  Delete "$INSTDIR\qRub.old"
  File "README.txt"
  File "NOTICES.txt"
  File "LICENSE"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
!ifndef QA
  CreateShortcut "$SMPROGRAMS\qRub Desktop Beta.lnk" "$INSTDIR\qRub.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "qRub Desktop Beta"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "0.2.0-beta.2"
  WriteRegStr HKCU "${KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
!endif
SectionEnd
Section "Uninstall"
  IfFileExists "$INSTDIR\qrub-beta.marker" 0 done
  IfFileExists "$INSTDIR\qRub.old" busy
  IfFileExists "$INSTDIR\Loader.old" busy
  ClearErrors
  IfFileExists "$INSTDIR\qRub.exe" 0 loader
  Rename "$INSTDIR\qRub.exe" "$INSTDIR\qRub.old"
  IfErrors busy
loader:
  IfFileExists "$INSTDIR\WebView2Loader.dll" 0 remove
  Rename "$INSTDIR\WebView2Loader.dll" "$INSTDIR\Loader.old"
  IfErrors 0 remove
  Rename "$INSTDIR\qRub.old" "$INSTDIR\qRub.exe"
busy:
  Abort "Close qRub before uninstalling. Keep any previous files for recovery."
remove:
  Delete "$INSTDIR\qRub.old"
  Delete "$INSTDIR\Loader.old"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\NOTICES.txt"
  Delete "$INSTDIR\qrub-beta.marker"
  Delete "$INSTDIR\Uninstall.exe"
!ifndef QA
  Delete "$SMPROGRAMS\qRub Desktop Beta.lnk"
  DeleteRegKey HKCU "${KEY}"
!endif
  RMDir "$INSTDIR"
done:
SectionEnd
