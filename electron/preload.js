// electron/preload.js
// Exposes a small, safe API to the React app. The renderer can call
// window.hestia.load() / .save() / .backup() / .restore() but cannot
// touch the file system directly. This keeps the app secure.
//
// Hestia does not connect to any mailbox or send email itself. The only
// email-related capability is handing a generated letter to the computer's
// own default email program (window.api.openInClient) — everything else
// about that message (composing, actually sending) happens over there.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hestia", {
  load: () => ipcRenderer.invoke("hestia:load"),
  save: (data) => ipcRenderer.invoke("hestia:save", data),
  saveSync: (data) => ipcRenderer.invoke("hestia:saveSync", data),
  // for the save on close: waits until the data is on disk (see hestia:saveSyncNow in main.js)
  saveOnClose: (data) => { try { return ipcRenderer.sendSync("hestia:saveSyncNow", data); } catch { return false; } },
  getBuildInfo: () => ipcRenderer.invoke("hestia:getBuildInfo"),
  getIconDataURL: () => ipcRenderer.invoke("hestia:getIconDataURL"),
  backup: (payloadJson) => ipcRenderer.invoke("hestia:backup", payloadJson),
  restore: () => ipcRenderer.invoke("hestia:restore"),
  restoreFiles: (token) => ipcRenderer.invoke("hestia:restoreFiles", token),
  replaceDataFromBackup: (name) => ipcRenderer.invoke("hestia:replaceDataFromBackup", name),
  onSaveStatus: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on("hestia:saveStatus", h); return () => ipcRenderer.removeListener("hestia:saveStatus", h); },
  autoBackupNow: (keep, offsiteDir) => ipcRenderer.invoke("hestia:autoBackupNow", keep, offsiteDir),
  backupStatus: () => ipcRenderer.invoke("hestia:backupStatus"),
  chooseBackupFolder: () => ipcRenderer.invoke("hestia:chooseBackupFolder"),
  // shared data folder + single-writer lock
  retryLock: () => ipcRenderer.invoke("hestia:retryLock"),
  getDataLocation: () => ipcRenderer.invoke("hestia:getDataLocation"),
  chooseDataFolder: () => ipcRenderer.invoke("hestia:chooseDataFolder"),
  setDataFolder: (dir, mode) => ipcRenderer.invoke("hestia:setDataFolder", dir, mode),
  onLockNow: (cb) => { const h = () => cb(); ipcRenderer.on("hestia:lockNow", h); return () => ipcRenderer.removeListener("hestia:lockNow", h); },
  onLockLost: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on("hestia:lockLost", h); return () => ipcRenderer.removeListener("hestia:lockLost", h); },
  // optional app password
  appLockStatus: () => ipcRenderer.invoke("hestia:appLockStatus"),
  appLockVerify: (pw) => ipcRenderer.invoke("hestia:appLockVerify", pw),
  appLockSet: (current, next) => ipcRenderer.invoke("hestia:appLockSet", current, next),
  listBackups: () => ipcRenderer.invoke("hestia:listBackups"),
  restoreAutoBackup: (name) => ipcRenderer.invoke("hestia:restoreAutoBackup", name),
  openBackupFolder: () => ipcRenderer.invoke("hestia:openBackupFolder"),
  clearBackups: () => ipcRenderer.invoke("hestia:clearBackups"),
  deleteBackup: (name) => ipcRenderer.invoke("hestia:deleteBackup", name),
  addDocument: () => ipcRenderer.invoke("hestia:addDocument"),
  addDocumentVersion: (forName) => ipcRenderer.invoke("hestia:addDocumentVersion", forName),
  getDocumentsRoot: () => ipcRenderer.invoke("hestia:getDocumentsRoot"),
  chooseDocumentsRoot: () => ipcRenderer.invoke("hestia:chooseDocumentsRoot"),
  openDocument: (storedName) => ipcRenderer.invoke("hestia:openDocument", storedName),
  deleteDocument: (storedName) => ipcRenderer.invoke("hestia:deleteDocument", storedName),
  openDocumentsFolder: () => ipcRenderer.invoke("hestia:openDocumentsFolder"),
  // document text (search inside documents, OCR of scans), filing suggestions, scan folder
  docTextRead: (documents, force) => ipcRenderer.invoke("hestia:docTextRead", { documents, force }),
  docTextStatus: (storedNames) => ipcRenderer.invoke("hestia:docTextStatus", { storedNames }),
  docTextSearch: (query, within) => ipcRenderer.invoke("hestia:docTextSearch", { query, within }),
  docText: (storedName) => ipcRenderer.invoke("hestia:docText", { storedName }),
  docSuggest: (payload) => ipcRenderer.invoke("hestia:docSuggest", payload),
  onDocTextStatus: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on("hestia:docTextStatus", h); return () => ipcRenderer.removeListener("hestia:docTextStatus", h); },
  intakeInfo: () => ipcRenderer.invoke("hestia:intakeInfo"),
  intakeSet: (enabled) => ipcRenderer.invoke("hestia:intakeSet", { enabled }),
  intakeChoose: () => ipcRenderer.invoke("hestia:intakeChoose"),
  intakeCheckNow: () => ipcRenderer.invoke("hestia:intakeCheckNow"),
  intakeTake: () => ipcRenderer.invoke("hestia:intakeTake"),
  intakeOpenFolder: () => ipcRenderer.invoke("hestia:intakeOpenFolder"),
  docBytes: (storedName) => ipcRenderer.invoke("hestia:docBytes", { storedName }),
  thumbGet: (storedNames) => ipcRenderer.invoke("hestia:thumbGet", { storedNames }),
  thumbSave: (storedName, dataUrl) => ipcRenderer.invoke("hestia:thumbSave", { storedName, dataUrl }),
  docPageInfo: (storedName) => ipcRenderer.invoke("hestia:docPageInfo", { storedName }),
  docEditPages: (payload) => ipcRenderer.invoke("hestia:docEditPages", payload),
  docSplit: (payload) => ipcRenderer.invoke("hestia:docSplit", payload),
  docMerge: (payload) => ipcRenderer.invoke("hestia:docMerge", payload),
  docChecksums: (storedNames) => ipcRenderer.invoke("hestia:docChecksums", { storedNames }),
  separatorSheet: () => ipcRenderer.invoke("hestia:separatorSheet"),
  docTextSettings: () => ipcRenderer.invoke("hestia:docTextSettings"),
  docTextSetLanguages: (langs) => ipcRenderer.invoke("hestia:docTextSetLanguages", { langs }),
  docRuleTest: (rule, within) => ipcRenderer.invoke("hestia:docRuleTest", { rule, within }),
  // Claude connector (0.9.112)
  claudeStatus: () => ipcRenderer.invoke("hestia:claudeStatus"),
  claudeSetEnabled: (on) => ipcRenderer.invoke("hestia:claudeSetEnabled", on),
  claudeNewKey: () => ipcRenderer.invoke("hestia:claudeNewKey"),
  claudeConnectDesktop: () => ipcRenderer.invoke("hestia:claudeConnectDesktop"),
  claudeDisconnectDesktop: () => ipcRenderer.invoke("hestia:claudeDisconnectDesktop"),
  claudeShowExtension: () => ipcRenderer.invoke("hestia:claudeShowExtension"),
  onClaudeCall: (cb) => { const h = (_e, msg) => cb(msg); ipcRenderer.on("hestia:claude-call", h); return () => ipcRenderer.removeListener("hestia:claude-call", h); },
  onClaudeActivity: (cb) => { const h = (_e, a) => cb(a); ipcRenderer.on("hestia:claudeActivity", h); return () => ipcRenderer.removeListener("hestia:claudeActivity", h); },
  claudeReply: (callId, payload) => ipcRenderer.send("hestia:claudeReply", { callId, ...payload }),
  docExport: (payload) => ipcRenderer.invoke("hestia:docExport", payload),
  onIntakeReady: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on("hestia:intakeReady", h); return () => ipcRenderer.removeListener("hestia:intakeReady", h); },
  saveAttachment: (p) => ipcRenderer.invoke("hestia:saveAttachment", p),
  readAttachment: (name) => ipcRenderer.invoke("hestia:readAttachment", name),
  openAttachment: (name) => ipcRenderer.invoke("hestia:openAttachment", name),
  cleanAttachments: (keep) => ipcRenderer.invoke("hestia:cleanAttachments", keep),
  // Notifications
  notifGetSettings: () => ipcRenderer.invoke("notif:getSettings"),
  notifSaveSettings: (s) => ipcRenderer.invoke("notif:saveSettings", s),
  notifSetSnapshot: (snap) => ipcRenderer.invoke("notif:setSnapshot", snap),
  notifList: () => ipcRenderer.invoke("notif:list"),
  notifSnooze: (payload) => ipcRenderer.invoke("notif:snooze", payload),
  notifDismiss: (payload) => ipcRenderer.invoke("notif:dismiss", payload),
  notifClearAll: (keys) => ipcRenderer.invoke("notif:clearAll", keys),
  notifMarkSeen: (keys) => ipcRenderer.invoke("notif:markSeen", keys),
  notifRestore: (payload) => ipcRenderer.invoke("notif:restore", payload),
  notifRunNow: () => ipcRenderer.invoke("notif:runNow"),
  onNotifUpdate: (cb) => { const h = () => cb(); ipcRenderer.on("notif:update", h); return () => ipcRenderer.removeListener("notif:update", h); },
  onNotifJump: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on("notif:jump", h); return () => ipcRenderer.removeListener("notif:jump", h); },
  isDesktop: true,
});

// Password vault + the letter-to-desktop-email handoff. These are the only
// two things left under window.api — the rest of the old email-client bridge
// (accounts, sync, inbox, compose, spam, templates, signatures, etc.) is gone.
contextBridge.exposeInMainWorld("api", {
  vaultList: () => ipcRenderer.invoke("vault:list"),
  vaultAdd: (entry) => ipcRenderer.invoke("vault:add", entry),
  vaultUpdate: (p) => ipcRenderer.invoke("vault:update", p),
  vaultRemove: (p) => ipcRenderer.invoke("vault:remove", p),
  vaultReveal: (p) => ipcRenderer.invoke("vault:reveal", p),
  vaultRevert: (p) => ipcRenderer.invoke("vault:revert", p),
  vaultGeneratePassword: (p) => ipcRenderer.invoke("vault:generatePassword", p),
  vaultHasMasterPassword: () => ipcRenderer.invoke("vault:hasMasterPassword"),
  vaultVerifyMasterPassword: (p) => ipcRenderer.invoke("vault:verifyMasterPassword", p),
  vaultSetMasterPassword: (p) => ipcRenderer.invoke("vault:setMasterPassword", p),
  vaultResetMasterPassword: () => ipcRenderer.invoke("vault:resetMasterPassword"),
  vaultLock: () => ipcRenderer.invoke("vault:lock"),
  openInClient: (p) => ipcRenderer.invoke("letters:openInClient", p),
});
