; build/installer.nsh
; Custom NSIS hook for Hestia.
;
; Hestia stores its data at:  %APPDATA%\Hestia
; ($APPDATA maps to C:\Users\<user>\AppData\Roaming)
; That folder holds the contacts/giving data, the automatic backups, the
; password vault, and the documents (unless moved elsewhere in Settings).
;
; UNINSTALL NEVER DELETES DATA SILENTLY (changed in 0.9.89):
; - During an UPGRADE electron-builder runs the old uninstaller with
;   ${isUpdated} = 1. We never touch data then.
; - On a genuine uninstall we ASK, defaulting to "No, keep my data".
;   A silent uninstall (/S) keeps the data (/SD IDNO).
; Before 0.9.89 a genuine uninstall deleted the folder - including every
; automatic backup - with no prompt.

!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Also delete ALL of Hestia's data on this computer?$\r$\n$\r$\nThis permanently removes your contacts, giving and dues records, password vault, documents, and every automatic backup in:$\r$\n$APPDATA\Hestia$\r$\n$\r$\nChoose No to keep your data (recommended). Reinstalling Hestia later will pick it up again." /SD IDNO IDNO hestiaKeepData
      RMDir /r "$APPDATA\Hestia"
    hestiaKeepData:
  ${endIf}
!macroend
