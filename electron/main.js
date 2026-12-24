// electron/main.js
// Hestia main process. Creates the window, loads the React build,
// and provides local file storage so the app's data persists on disk.
// Single trusted writer: Hestia owns its own data. Standalone — no
// connection to any other app.

const { app, BrowserWindow, ipcMain, dialog, Menu, MenuItem, Tray, shell, nativeImage } = require("electron");


// ── global safety nets ────────────────────────────────────────────
// Background services (mail sync, network probes) must never crash the app
// with Electron's "JavaScript error in main process" dialog. Log and move on.
process.on("uncaughtException", (err) => {
  try { console.error("Uncaught exception:", err && err.stack ? err.stack : err); } catch { /* ignore */ }
});
process.on("unhandledRejection", (reason) => {
  try { console.error("Unhandled rejection:", reason && reason.stack ? reason.stack : reason); } catch { /* ignore */ }
});
const path = require("path");
const fs = require("fs");

// ── notification state persistence ──
// Keeps snoozed/dismissed items and "already alerted" markers across launches so
// notifications don't re-fire for stuff you've already dealt with. Lives next to
// the main data file. Format: { alerted: {key:true}, snoozed: {key: untilMs},
//   dismissed: {key:true}, settings: {...} }.
function notificationsFile() { return path.join(app.getPath("userData"), "hestia-notifications.json"); }
function readNotifState() {
  try { return JSON.parse(fs.readFileSync(notificationsFile(), "utf8")); }
  catch { return { alerted: {}, snoozed: {}, dismissed: {}, items: [] }; }
}
function writeNotifState(s) {
  try {
    fs.mkdirSync(app.getPath("userData"), { recursive: true });
    const tmp = notificationsFile() + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(s), "utf8");
    fs.renameSync(tmp, notificationsFile());
    return true;
  } catch (err) { console.error("notif state write failed:", err); return false; }
}

// Build stamp — bump with each packaged release. Logged at startup so a stale
// install is obvious (the version here won't match what you just built).
const BUILD_STAMP = "0.9.123 (Help rewritten with pictures, step-by-step answers and a better search; “Member since” is set on joining; item names readable in the dark look. 2026-12-24. 0.9.122: The new look: blue, bigger text, one mailing page, a Dashboard with a button for each thing to do. 2026-12-24. 0.9.121: Hestia keeps its part of Claude desktop up to date by itself, with no Windows app picker. 2026-12-23. 0.9.120: Claude can change membership levels and giving tiers, many records in one step, merge contacts, and rename lists and funds. 2026-12-23. 0.9.119: Code review fixes: saves on a shared folder never replace another computer's work and are retried, editing or merging keeps every detail, sales tax and dues totals are right, letters longer than a page print to the end, imports keep accents and two-digit years. 2026-12-23. 0.9.118: takes over its own lock after a crash, new menu icons. 0.9.117: Connect to Claude desktop finds and opens Claude by itself, and turns the connector on. 2026-12-21. 0.9.115–0.9.116: membership follow-up, charts, new menus. 0.9.114: Review fixes: letter templates and letterheads can't run code, the vault password is checked on the desktop side, a save on close is never replaced by an older autosave, an open cash drawer survives a restart, month-end dates, contact merges move every link, full restores replace every list, Claude's writes are type-checked. 2026-11-25. 0.9.113: Claude desktop connects through an extension, hestia.mcpb, that Claude desktop installs itself. 0.9.112: Claude connector: Claude desktop on this computer can use Hestia (Settings › Claude), changes marked Claude, undoable. Change history: every change kept with before/after, any single change can be undone, lasts after restart; Password Vault changes undoable too. 2026-11-15)";
console.log("[Hestia] starting build", BUILD_STAMP);

const isDev = process.env.HESTIA_DEV === "1";

// Locate the app icon in both dev and packaged layouts. In dev, the file lives
// at <repo>/build/icon.png. In the packaged app, electron-builder copies files
// under `directories.buildResources` to the app resources, so it lands at
// process.resourcesPath/build/icon.png (or icon.ico on Windows).
function resolveIconPath() {
  // On Windows, prefer .ico (taskbar/title bar need it); elsewhere prefer .png.
  const isWin = process.platform === "win32";
  const first = isWin ? "icon.ico" : "icon.png";
  const second = isWin ? "icon.png" : "icon.ico";
  const candidates = [
    path.join(__dirname, "..", "build", first),
    path.join(process.resourcesPath || "", "build", first),
    path.join(__dirname, "..", "build", second),
    path.join(process.resourcesPath || "", "build", second),
  ];
  for (const p of candidates) { try { if (p && fs.existsSync(p)) return p; } catch {} }
  return null;
}

// Remove the default application menu entirely (no File/Edit/View/Window/Help),
// except in dev where devtools shortcuts are handy.
if (!isDev) Menu.setApplicationMenu(null);

// Where Hestia keeps its data on Windows:
//   C:\Users\<you>\AppData\Roaming\Hestia\hestia-data.json
const os = require("os");
const crypto = require("crypto");
// dataDir = this computer's own Hestia folder (settings, backups, vault, lock
// password). The CRM data FILE can live elsewhere \u2014 a shared/network folder \u2014
// recorded in data-location.json, so two computers can use one data set.
const dataDir = app.getPath("userData");
const dataLocFile = path.join(dataDir, "data-location.json");
function configuredDataDir() {
  try { const j = JSON.parse(fs.readFileSync(dataLocFile, "utf8")); if (j && j.dir) return String(j.dir); } catch {}
  return null;
}
let sharedDir = configuredDataDir();           // null = use dataDir
let dataFile = path.join(sharedDir || dataDir, "hestia-data.json");
// Never fall back silently: if a shared folder is configured but unreachable
// (network down, drive unplugged), loading the old local copy and autosaving
// it would split the data in two. Report it and let the person decide.
function dataLocationProblem() {
  if (!sharedDir) return null;
  try { if (fs.existsSync(sharedDir) && fs.statSync(sharedDir).isDirectory()) return null; } catch {}
  return sharedDir;
}

// ── single-writer lock ──
// Only one running copy of Hestia may write a given data file. The owner
// refreshes hestia.lock every 30 s; a lock older than 2 minutes is stale (the
// other copy crashed or the PC slept) and can be taken over.
// Today's date on this computer, YYYY-MM-DD (toISOString() is UTC: after 6 PM in Texas it says tomorrow)
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const LOCK_STALE_MS = 2 * 60 * 1000;
const myLockId = { host: os.hostname(), user: (() => { try { return os.userInfo().username; } catch { return ""; } })(), pid: process.pid };
let readOnly = false;
// Set when the data file changes under the window's feet: it now points at another folder's file, or
// another computer had it and may have changed it. The window still holds the old data until it loads
// again, and its save on close (sent as it reloads) used to write that old data over the file.
// While this is set nothing is saved; hestia:load clears it.
let mustReload = false;
let lockInfo = null;
let lockTimer = null;
function lockPath() { return path.join(path.dirname(dataFile), "hestia.lock"); }
function readLock() { try { return JSON.parse(fs.readFileSync(lockPath(), "utf8")); } catch { return null; } }
function isMine(l) { return !!l && l.host === myLockId.host && l.pid === myLockId.pid; }
// A lock left by this same computer and Windows user with another process number is
// our own leftover from a crash or sudden restart (0.9.118, build list 85): Hestia allows
// only one copy per user (requestSingleInstanceLock), so it can't be a live copy.
function isOwnLeftover(l) { return !!l && l.host === myLockId.host && String(l.user || "") === String(myLockId.user || "") && l.pid !== myLockId.pid; }
const heldByOther = (l) => !!l && !isMine(l) && !isOwnLeftover(l) && Date.now() - (Number(l.beat) || 0) < LOCK_STALE_MS;
function writeLock() {
  try { fs.mkdirSync(path.dirname(lockPath()), { recursive: true }); fs.writeFileSync(lockPath(), JSON.stringify({ ...myLockId, since: (lockInfo && lockInfo.since) || new Date().toISOString(), beat: Date.now() })); return true; }
  catch (err) { console.error("Could not write lock:", err); return false; }
}
function acquireLock() {
  const l = readLock();
  if (heldByOther(l)) {
    readOnly = true; lockInfo = l; return false;
  }
  readOnly = false; lockInfo = { since: new Date().toISOString() };
  writeLock();
  if (lockTimer) clearInterval(lockTimer);
  lockTimer = setInterval(() => {
    // someone else took over (our heartbeat lapsed while asleep): stop writing
    if (stillOurs()) writeLock();
  }, 30 * 1000);
  return true;
}
// The data file as this copy last read or wrote it (size and time), to notice when someone else changed it.
let seenFile = null;
function noteDataFile() { try { const s = fs.statSync(dataFile); seenFile = { size: s.size, at: s.mtimeMs }; } catch { seenFile = null; } }
function changedElsewhere() {
  try { const s = fs.statSync(dataFile); return !seenFile || s.size !== seenFile.size || Math.abs(s.mtimeMs - seenFile.at) > 2000; }
  catch { return false; } // no file, or the folder can't be reached: the save itself reports that
}
// Is the file still this copy's to write? Asked before every save, not only every 30 seconds: after
// the computer sleeps or loses the network for a while, another computer may have opened the shared
// data, changed it, and even closed again (so there's no lock left). The first save after waking used
// to put this copy's old data over that work.
function stillOurs() {
  if (quitting) return true; // the lock was just let go of; this is the save on close
  const cur = readLock();
  if (isMine(cur)) return true;
  if (heldByOther(cur) || changedElsewhere()) {
    readOnly = true; lockInfo = heldByOther(cur) ? cur : { host: (cur && cur.host) || "another computer" };
    if (lockTimer) { clearInterval(lockTimer); lockTimer = null; }
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("hestia:lockLost", lockInfo); } catch {}
    return false;
  }
  writeLock(); // nobody else has touched the data: carry on
  return true;
}
let quitting = false;
function releaseLock() {
  try { if (lockTimer) clearInterval(lockTimer); lockTimer = null; const l = readLock(); if (isMine(l)) fs.unlinkSync(lockPath()); } catch {}
}

// null means "no saved data yet". A file that exists but can't be read or parsed
// is NOT the same thing: before 0.9.91 it also returned null, so Hestia opened
// empty and the next autosave overwrote the damaged (often recoverable) file.
// Now it throws; hestia:load reports it and the app refuses to autosave.
function readData() {
  if (!fs.existsSync(dataFile)) return null;
  return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}
function readDataQuiet() { try { return readData(); } catch (err) { console.error("Could not read data file:", err); return null; } }
// Keep an untouched copy of a data file Hestia couldn't read, next to it.
function keepUnreadableCopy() {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const dest = path.join(path.dirname(dataFile), `hestia-data.unreadable-${stamp}.json`);
    fs.copyFileSync(dataFile, dest);
    return dest;
  } catch (err) { console.error("Could not copy the unreadable data file:", err); return null; }
}

let writeInFlight = false;
let pendingWrite = null;
// Every save gets a number, in the order the window sent it, and a save only replaces the data
// file if nothing newer is already there (0.9.114). Before, a save made on close (writeDataSync)
// could be followed by an older autosave that was still queued or being written, which then
// replaced the newer data; both also used the same temp file.
let saveSeq = 0;          // the number given to the latest save
let committedSeq = 0;     // the number of the save now in the data file
let inFlight = null;      // { seq, data } of the autosave being written
function writeData(data) {
  if (readOnly || mustReload || !stillOurs()) return false; // another computer owns the data file right now, or the window holds other data
  const seq = ++saveSeq;
  // Coalesce: if a write is already running, remember only the latest data and
  // write it once the current one finishes. Avoids piling up disk writes.
  if (writeInFlight) { pendingWrite = { seq, data }; return true; }
  return startWrite(seq, data);
}
// Write a file and wait until it is really on the disk. Swapping the new file in before
// that could leave an empty or half-written data file if the power goes out right then.
function writeAndSync(file, text, cb) {
  fs.open(file, "w", (err, fd) => {
    if (err) { cb(err); return; }
    fs.writeFile(fd, text, "utf8", (e1) => (e1 ? fs.close(fd, () => cb(e1)) : fs.fsync(fd, (e2) => fs.close(fd, (e3) => cb(e2 || e3 || null)))));
  });
}
function startWrite(seq, data) {
  writeInFlight = true; inFlight = { seq, data };
  const done = (err) => { writeInFlight = false; inFlight = null; reportSave(err || null); flushPending(); };
  try {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const target = dataFile; // where this save belongs, even if the data folder is switched while it's being written
    const tmp = target + ".tmp";
    // Compact JSON (no pretty-print) — the autosave file can be large with
    // attachments/logos; indentation roughly doubles size + serialize time for
    // no benefit here. Write async so the main process never blocks on disk
    // (which, combined with antivirus scanning a multi-MB write, caused UI jank).
    const json = JSON.stringify(data);
    writeAndSync(tmp, json, (err) => {
      if (err) { console.error("Could not write data file:", err); done(err); return; }
      // a newer save reached the file while this one was being written: keep the newer one
      if (committedSeq > seq) { fs.unlink(tmp, () => done(null)); return; }
      fs.rename(tmp, target, (err2) => {
        if (err2) console.error("Could not finalize data file:", err2);
        else { committedSeq = Math.max(committedSeq, seq); if (target === dataFile) noteDataFile(); }
        done(err2);
      });
    });
    return true;
  } catch (err) {
    console.error("Could not write data file:", err);
    writeInFlight = false; inFlight = null; reportSave(err);
    return false;
  }
}
// Tell the window whether the last autosave reached the disk. Before 0.9.91 a
// failed write (shared folder offline, disk full, file locked) was only logged,
// so someone could keep working for hours with nothing being saved.
function reportSave(err) {
  if (err) addSystemNotice("saveFail", `${String(err && err.message || err)} \u2014 recent changes may not be on disk. Check the data folder is reachable (Settings \u2192 Backup & Restore \u2192 Where your data lives).`);
  else clearSystemNotice("saveFail");
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("hestia:saveStatus", err ? { ok: false, error: String(err && err.message || err), file: dataFile } : { ok: true }); } catch {}
}
function flushPending() {
  if (pendingWrite === null) return;
  const { seq, data } = pendingWrite; pendingWrite = null;
  if (seq > committedSeq) startWrite(seq, data);
}

// ── automatic scheduled backups ───────────────────────────────────
// Auto-backups are written here (separate from manual "Save backup" files):
//   C:\Users\<you>\AppData\Roaming\Hestia\backups\
const backupDir = path.join(dataDir, "backups");
// The scheduler's own bookkeeping lives in its own file so it never collides
// with the renderer, which owns hestia-data.json.
const backupStateFile = path.join(dataDir, "backup-state.json");
let backupTimer = null;

function readBackupState() {
  try { if (fs.existsSync(backupStateFile)) return JSON.parse(fs.readFileSync(backupStateFile, "utf8")); }
  catch {}
  return { lastRun: null };
}
function writeBackupState(state) {
  try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(backupStateFile, JSON.stringify(state, null, 2), "utf8"); }
  catch (err) { console.error("Could not write backup state:", err); }
}

// Daily backups are kept 30 days; every 30 days one is also kept as a milestone
// for 2 years. The rule lives in backupRetention.js (replaced "keep the last N"
// in 0.9.92).
const retention = require("./backupRetention");
function listAutoBackups() { return retention.listBackupFiles(backupDir); }

// Embed the password vault (encrypted entries file) into a zip under vault/.
// Same non-portable caveat as mail passwords: the encryption is tied to the
// current Windows user, so a restore onto a different machine will need
// passwords re-entered — the vault's own reveal/verify tools make that quick.
function embedVaultData(zip) {
  try {
    const file = vaultStorage.entriesFile();
    if (!fs.existsSync(file)) return false;
    zip.addLocalFile(file, "vault");
    // the vault password (its scrypt hash) and the portable copy of the passwords, so the
    // backup's logins can be read on another computer with that password (0.9.114)
    for (const f of [vaultStorage.masterFile(), vaultStorage.portableFile()]) { try { if (fs.existsSync(f)) zip.addLocalFile(f, "vault"); } catch {} }
    return true;
  } catch (err) {
    console.error("Could not include the password vault in this backup:", err);
    return false;
  }
}
// Restore the vault's entries.json from an already-open zip. Never throws —
// a vault-restore problem must never block the CRM/mail restore that already
// succeeded.
function restoreVaultData(zip) {
  try {
    const entry = zip.getEntry("vault/entries.json");
    if (!entry) return false;
    fs.mkdirSync(vaultStorage.dataFolder(), { recursive: true });
    fs.writeFileSync(vaultStorage.entriesFile(), entry.getData());
    // The vault comes back as it was: with the backup's vault password and portable copy. A
    // backup made before 0.9.114 has neither; the vault password set here then stays, and an
    // old portable copy (made with another password) is removed so it can't be mistaken for this one.
    const master = zip.getEntry("vault/master.json"), port = zip.getEntry("vault/portable.json");
    if (master) fs.writeFileSync(vaultStorage.masterFile(), master.getData());
    if (port) fs.writeFileSync(vaultStorage.portableFile(), port.getData());
    else { try { fs.unlinkSync(vaultStorage.portableFile()); } catch {} }
    vaultUnlocked = false; vaultStorage.closePortable(); // the vault password may have changed
    return true;
  } catch (err) {
    console.error("Could not restore the password vault from this backup:", err);
    return false;
  }
}

// Write one automatic backup now as a plain .zip bundle containing the data
// JSON plus every stored document file, so a single backup restores everything.
// (`_keep` is still passed by the window but no longer used; see backupRetention.js.)
// Compressing is the slow part, so the zip is built on Node's thread pool (toBufferPromise) and
// written to a ".part" file, then renamed: the window stays responsive during a big backup, and a
// backup cut off half-way never looks like a finished one (0.9.114).
async function writeZipAsync(zip, dest) {
  const buf = await zip.toBufferPromise();
  const tmp = dest + ".part";
  await fs.promises.writeFile(tmp, buf);
  await fs.promises.rename(tmp, dest);
}
let autoBackupRunning = null; // one automatic backup at a time; a second ask waits for the first
function runAutoBackup(keep, offsiteDir) {
  if (autoBackupRunning) return autoBackupRunning;
  autoBackupRunning = runAutoBackupNow(keep, offsiteDir).finally(() => { autoBackupRunning = null; });
  return autoBackupRunning;
}
async function runAutoBackupNow(_keep, offsiteDir) {
  try {
    if (!fs.existsSync(dataFile)) return { ok: false, error: "no data yet" };
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const dest = path.join(backupDir, `auto-${stamp}.zip`);
    const AdmZip = require("adm-zip");
    const zip = new AdmZip();
    // 1. the catalog/CRM data
    zip.addLocalFile(dataFile, "", "hestia-data.json");
    // 2. all stored document files, under documents/
    const dir = docsRoot();
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        const fp = path.join(dir, f);
        try { if (fs.statSync(fp).isFile()) zip.addLocalFile(fp, "documents"); } catch {}
      }
    }
    // 3. the password vault (encrypted entries)
    const vaultIncluded = embedVaultData(zip);
    addAttachmentsToZip(zip);
    // 4. a small manifest so restore knows what this is
    zip.addFile("hestia-backup.json", Buffer.from(JSON.stringify({ app: "Hestia", kind: "full-backup", created: new Date().toISOString(), includesVault: vaultIncluded }, null, 2)));
    await writeZipAsync(zip, dest);
    const kept = retention.applyRetention(backupDir, path.basename(dest));
    const time = Date.now();
    // Second copy somewhere else (USB drive, OneDrive folder, network share) so
    // a failed disk or lost PC doesn't take the backups with it. A missing or
    // unwritable folder is reported, never fatal \u2014 the local copy is already done.
    let offsite = null;
    if (offsiteDir) {
      try {
        if (!fs.existsSync(offsiteDir)) throw new Error("folder not found (drive unplugged or network offline?)");
        // under a ".part" name first, like the backup itself: a copy cut off half-way (drive full or
        // pulled out) never looks like a finished backup
        const copy = path.join(offsiteDir, path.basename(dest)), part = copy + ".part";
        try { await fs.promises.copyFile(dest, part); await fs.promises.rename(part, copy); }
        catch (err) { try { fs.unlinkSync(part); } catch {} throw err; }
        const k2 = retention.applyRetention(offsiteDir, path.basename(dest));
        offsite = { ok: true, dir: offsiteDir, time, milestone: k2.milestone };
        clearSystemNotice("offsiteFail");
      } catch (err) {
        offsite = { ok: false, dir: offsiteDir, time, error: String(err && err.message || err) };
        addSystemNotice("offsiteFail", `Couldn't copy the backup to ${offsiteDir}: ${offsite.error}. The backup on this computer was saved.`);
      }
    }
    clearSystemNotice("backupFail");
    const prev = readBackupState();
    writeBackupState({ lastRun: new Date(time).toISOString(), lastOffsite: offsite || prev.lastOffsite || null, lastOffsiteOk: offsite && offsite.ok ? new Date(time).toISOString() : (prev.lastOffsiteOk || null) });
    return { ok: true, path: dest, time, offsite, milestone: kept.milestone, removed: kept.removed, milestoneError: kept.error || null };
  } catch (err) {
    addSystemNotice("backupFail", `${String(err && err.message || err)}. Your data is still there; try \u201cBack up now\u201d in Settings \u2192 Backup & Restore.`);
    return { ok: false, error: String(err) };
  }
}

// Decide whether a backup is due, based on the saved schedule config + last run.
function backupIsDue(cfg) {
  if (!cfg || !cfg.enabled) return false;
  const state = readBackupState();
  const last = state.lastRun ? new Date(state.lastRun).getTime() : 0;
  const now = Date.now();
  return now - last >= 864e5; // daily (the weekly option was removed in 0.9.92)
}

// Read the saved schedule config out of the data file (read-only; never writes it).
function readBackupCfg() {
  const d = readDataQuiet();
  return (d && d.data && d.data.settings && d.data.settings.backupCfg) || null;
}

// Check on an interval whether a scheduled backup is due, and run it if so.
function startBackupScheduler() {
  if (backupTimer) clearInterval(backupTimer);
  const check = () => {
    const cfg = readBackupCfg();
    if (backupIsDue(cfg)) runAutoBackup(cfg.keep, cfg.offsiteDir || null); // runAutoBackup records its own lastRun
  };
  check();                                   // check once shortly after launch
  backupTimer = setInterval(check, 60 * 60 * 1000); // and hourly thereafter
}

function createWindow() {
  const iconPath = resolveIconPath();
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#0f172a",
    title: "Hestia",
    ...(iconPath ? { icon: iconPath } : {}),
    autoHideMenuBar: true, // hide the default Electron menu bar
    // If auto-starting hidden, don't flash the window on boot. `showOnReady`
    // handles the normal case where we want the window to appear once React
    // is ready to paint.
    // Only when there's a tray icon to open it from, so Hestia is never running out of sight.
    show: !((() => { const st = loadSettings(); return st.autoStart && (st.enabled || st.runInBackground); })() && process.argv.some((a) => /--hidden/.test(a))),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;

  if (isDev) {
    win.loadURL("http://localhost:5173");
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  // Developer tools (Ctrl+Shift+I): in development, or in the installed app only when Hestia is
  // started with HESTIA_DEVTOOLS=1 (0.9.114). With them open anyone at the keyboard can run code
  // in Hestia's window, so the installed app no longer opens them for everyone.
  const { globalShortcut } = require("electron");
  const devToolsAllowed = isDev || !app.isPackaged || process.env.HESTIA_DEVTOOLS === "1";
  win.webContents.on("before-input-event", (_e, input) => {
    if (devToolsAllowed && input.control && input.shift && input.key.toLowerCase() === "i") {
      win.webContents.toggleDevTools();
    }
  });

  installContextMenu(win);

  // Close-to-tray: when the notifications feature (or background mode) is on
  // and the user clicks X, we hide the window instead of quitting. isQuitting
  // is set true from the tray Quit item so the real quit still works.
  win.on("close", (e) => {
    const s = loadSettings();
    if ((s.enabled || s.runInBackground) && !isQuitting) {
      e.preventDefault(); win.hide();
      // with an app password set, closing to the tray locks Hestia (0.9.114): before, the next
      // person to open it from the tray found it unlocked
      try { win.webContents.send("hestia:lockNow"); } catch {}
    }
  });

  // Navigation hardening: rendered email/letter HTML may contain links. Never let
  // them navigate the app frame or spawn app windows. http(s) links open in the
  // user's real browser; everything else is denied.
  // Only Hestia's own page counts (0.9.114): before, any file:// address did, so a link to some
  // other local .html file opened inside this window with Hestia's desktop bridge attached.
  const appFile = require("url").pathToFileURL(path.join(__dirname, "..", "dist", "index.html")).href;
  const isAppUrl = (u) => {
    const bare = String(u || "").split(/[?#]/)[0];
    if (isDev && /^http:\/\/localhost:5173(\/|$)/.test(bare)) return true;
    return bare === appFile;
  };
  win.webContents.on("will-navigate", (e, url) => {
    if (!isAppUrl(url)) { e.preventDefault(); try { const p = new URL(url).protocol; if (p === "http:" || p === "https:" || p === "mailto:") shell.openExternal(url); } catch {} }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    try { const p = new URL(url).protocol; if (p === "http:" || p === "https:" || p === "mailto:") shell.openExternal(url); } catch {}
    return { action: "deny" };
  });
}

// ── storage bridge (renderer asks main to read/write the data file) ──
ipcMain.handle("hestia:load", () => {
  const missing = dataLocationProblem();
  if (missing) return { locationUnavailable: missing };
  acquireLock();
  let d;
  try { d = readData(); }
  catch (err) {
    console.error("Could not read data file:", err);
    // Stop writes for this session so nothing overwrites the damaged file.
    readOnly = true;
    return { readError: { file: dataFile, error: String(err && err.message || err), copy: keepUnreadableCopy() } };
  }
  mustReload = false; noteDataFile(); // the window now gets what's in the file
  const meta = { readOnly, lockedBy: readOnly ? lockInfo : null, dataFile, shared: !!sharedDir };
  return d ? { ...d, _meta: meta } : (readOnly ? { _meta: meta } : null);
});
ipcMain.handle("hestia:retryLock", () => { const was = readOnly; acquireLock(); if (was && !readOnly) mustReload = true; return { readOnly, lockedBy: readOnly ? lockInfo : null }; });
ipcMain.handle("hestia:getDataLocation", () => ({ dir: path.dirname(dataFile), shared: !!sharedDir, localDir: dataDir, readOnly, lockedBy: readOnly ? lockInfo : null }));
// Look at a folder before switching to it: does it already hold Hestia data?
ipcMain.handle("hestia:chooseDataFolder", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({ title: "Choose a folder for Hestia's data", properties: ["openDirectory", "createDirectory"] });
  if (canceled || !filePaths || !filePaths[0]) return { ok: false };
  const dir = filePaths[0];
  const f = path.join(dir, "hestia-data.json");
  let existing = null;
  try { if (fs.existsSync(f)) { const st = fs.statSync(f); const j = JSON.parse(fs.readFileSync(f, "utf8")); existing = { modified: st.mtimeMs, contacts: ((j.data || {}).contacts || []).length }; } } catch { existing = { unreadable: true }; }
  return { ok: true, dir, existing };
});
// Copy a folder's files (and one level of subfolders, e.g. the documents' read text and
// thumbnails) into another, leaving files already there alone. Returns how many top-level files.
function copyTree(from, to) {
  let n = 0;
  if (!fs.existsSync(from) || path.resolve(from) === path.resolve(to)) return 0;
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) {
    const a = path.join(from, f), b = path.join(to, f);
    try {
      const st = fs.statSync(a);
      if (st.isFile()) { if (!fs.existsSync(b)) fs.copyFileSync(a, b); n++; }
      else if (st.isDirectory()) { fs.mkdirSync(b, { recursive: true }); for (const g of fs.readdirSync(a)) { const ga = path.join(a, g), gb = path.join(b, g); try { if (fs.statSync(ga).isFile() && !fs.existsSync(gb)) fs.copyFileSync(ga, gb); } catch {} } }
    } catch {}
  }
  return n;
}
// Switch the data file location. mode "copy" = copy this computer's current
// data there (refused if that folder already has data); "use" = start using
// the data already there. The old file is never deleted.
ipcMain.handle("hestia:setDataFolder", (_evt, dir, mode) => {
  try {
    finishSavesNow(); // the last autosave belongs to the folder being left (and is copied from there)
    const target = dir ? path.join(dir, "hestia-data.json") : path.join(dataDir, "hestia-data.json");
    let docsCopied = 0, attachmentsCopied = 0;
    if (dir && mode === "copy") {
      if (fs.existsSync(target)) return { ok: false, error: "That folder already has Hestia data. Choose \u201cuse the data already there\u201d instead, or pick an empty folder." };
      if (fs.existsSync(dataFile)) fs.copyFileSync(dataFile, target);
      // the files the data refers to go too (0.9.114): stored documents (with their read text and
      // thumbnails) unless a documents folder was chosen, and attachments. Copies: nothing here is removed.
      if (!chosenDocsRoot()) { docsCopied = copyTree(docsRoot(), path.join(dir, "documents")); try { fs.writeFileSync(docsSharedFile, JSON.stringify({ dir, copied: docsCopied, at: new Date().toISOString() })); } catch {} }
      attachmentsCopied = copyTree(attachmentsDir(), path.join(dir, "attachments"));
    } else if (dir) {
      // joining data that's already there: this computer's own documents belong to its own data
      try { fs.writeFileSync(docsSharedFile, JSON.stringify({ dir, copied: 0, at: new Date().toISOString() })); } catch {}
    }
    releaseLock();
    if (dir) fs.writeFileSync(dataLocFile, JSON.stringify({ dir, set: new Date().toISOString() }));
    else { try { fs.unlinkSync(dataLocFile); } catch {} }
    sharedDir = dir || null;
    dataFile = target;
    readOnly = false; lockInfo = null; mustReload = true; pendingWrite = null;
    return { ok: true, docsCopied, attachmentsCopied };
  } catch (err) { return { ok: false, error: String(err) }; }
});

// ── optional app password ──
// Stored as a scrypt hash on THIS computer (not in the data file). It gates the
// screen only; Windows file permissions still protect the data file itself.
const appLockFile = path.join(dataDir, "app-lock.json");
function readAppLock() { try { return JSON.parse(fs.readFileSync(appLockFile, "utf8")); } catch { return null; } }
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString("hex"); }
ipcMain.handle("hestia:appLockStatus", () => ({ enabled: !!(readAppLock() && readAppLock().hash) }));
ipcMain.handle("hestia:appLockVerify", (_evt, pw) => {
  const l = readAppLock(); if (!l || !l.hash) return { ok: true };
  try { const h = hashPw(pw, Buffer.from(l.salt, "hex")); return { ok: crypto.timingSafeEqual(Buffer.from(h, "hex"), Buffer.from(l.hash, "hex")) }; } catch { return { ok: false }; }
});
ipcMain.handle("hestia:appLockSet", (_evt, current, next) => {
  const l = readAppLock();
  if (l && l.hash) {
    let okCur = false;
    try { okCur = crypto.timingSafeEqual(Buffer.from(hashPw(current, Buffer.from(l.salt, "hex")), "hex"), Buffer.from(l.hash, "hex")); } catch {}
    if (!okCur) return { ok: false, error: "The current password isn\u2019t right." };
  }
  try {
    if (!next) { try { fs.unlinkSync(appLockFile); } catch {} return { ok: true, enabled: false }; }
    const salt = crypto.randomBytes(16);
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(appLockFile, JSON.stringify({ salt: salt.toString("hex"), hash: hashPw(next, salt), set: new Date().toISOString() }));
    return { ok: true, enabled: true };
  } catch (err) { return { ok: false, error: String(err) }; }
});
ipcMain.handle("hestia:save", (_evt, data) => writeData(data));
// Version/build info for the About screen. The renderer displays this so a user
// can confirm which build they're running without opening the console log.
ipcMain.handle("hestia:getBuildInfo", () => ({
  version: app.getVersion(),
  buildStamp: BUILD_STAMP,
  electron: process.versions.electron,
  chromium: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
  iconPath: resolveIconPath(),
}));
// Read the app icon and return it as a data URL so the About page can display it.
// This is a one-shot read at About-page open, not a hot path — no perf concern.
ipcMain.handle("hestia:getIconDataURL", () => {
  try {
    const p = resolveIconPath();
    if (!p) return null;
    // Prefer .png over .ico for browser rendering — some Chromium builds don't
    // decode .ico inline as an <img src>. resolveIconPath returns .png first
    // in its candidate list when available.
    const pngPath = p.endsWith(".png") ? p : p.replace(/\.ico$/i, ".png");
    const file = fs.existsSync(pngPath) ? pngPath : p;
    const bytes = fs.readFileSync(file);
    const mime = file.toLowerCase().endsWith(".ico") ? "image/x-icon" : "image/png";
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch (err) { console.error("icon read failed:", err); return null; }
});
// Synchronous save for shutdown — the async path can be cut off when the window
// closes, so the renderer's beforeunload flush uses this to guarantee the write.
// It is the newest save there is, so any autosave still queued is dropped, and one still being
// written is thrown away when it finishes instead of replacing this (0.9.114). Its own temp file,
// so it never writes into the file an autosave is still writing.
function writeDataSync(data, seq) {
  if (readOnly || mustReload || !stillOurs()) return false;
  const mySeq = seq || ++saveSeq;
  if (pendingWrite && pendingWrite.seq <= mySeq) pendingWrite = null;
  try {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const tmp = dataFile + ".sync.tmp";
    const fd = fs.openSync(tmp, "w");
    try { fs.writeFileSync(fd, JSON.stringify(data), "utf8"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } // on the disk first (see writeAndSync)
    fs.renameSync(tmp, dataFile); noteDataFile();
    committedSeq = Math.max(committedSeq, mySeq);
    return true;
  } catch (err) { console.error("Could not write data file (sync):", err); return false; }
}
// On quit, an autosave still being written (or waiting its turn) is finished here, before the
// process ends and cuts the async write off.
function finishSavesNow() {
  const last = pendingWrite || inFlight;
  if (last && last.seq > committedSeq) writeDataSync(last.data, last.seq);
}
ipcMain.handle("hestia:saveSync", (_evt, data) => writeDataSync(data));
// The window's save on close uses this: a truly synchronous message, so the window waits until
// the data is on disk before it goes away (the invoke above can be cut off by the closing window).
ipcMain.on("hestia:saveSyncNow", (evt, data) => { evt.returnValue = writeDataSync(data); });

// ── backup: write a copy somewhere the user chooses ──
ipcMain.handle("hestia:backup", async (_evt, payloadJson) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: "Save Hestia backup",
    defaultPath: `hestia-backup-${localDay()}.zip`, // local date (0.9.118, build list 83: UTC gave an evening backup tomorrow's date)
    filters: [{ name: "Hestia backup (zip)", extensions: ["zip"] }],
  });
  if (canceled || !filePath) return { ok: false };
  try {
    const AdmZip = require("adm-zip");
    const zip = new AdmZip();
    zip.addFile("hestia-data.json", Buffer.from(payloadJson, "utf8"));
    const dir = docsRoot();
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        const fp = path.join(dir, f);
        try { if (fs.statSync(fp).isFile()) zip.addLocalFile(fp, "documents"); } catch {}
      }
    }
    const vaultIncluded = embedVaultData(zip);
    addAttachmentsToZip(zip);
    zip.addFile("hestia-backup.json", Buffer.from(JSON.stringify({ app: "Hestia", kind: "full-backup", created: new Date().toISOString(), includesVault: vaultIncluded }, null, 2)));
    await writeZipAsync(zip, filePath);
    return { ok: true, path: filePath, vaultIncluded };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

// ── restore ──
// Reading a backup changes nothing on disk. Before 0.9.91, opening a .zip wrote
// its documents and password vault straight away — before the confirm step and
// before the safety backup — so cancelling still replaced the vault, and the
// safety copy already held the restored vault instead of the current one.
// Now the zip is held in memory under a token; hestia:restoreFiles(token) writes
// its documents and vault only after the person confirms and the safety backup
// is made. Holding it in memory also means the safety backup's pruning can't
// delete the very backup being restored.
const pendingRestores = new Map(); // token -> zip buffer
// Every Hestia backup has a contacts list. A file without one (some other .json picked by mistake)
// used to open as a backup of nothing, and restoring it emptied every list.
const NOT_A_BACKUP = { ok: false, error: "That file isn't a Hestia backup (there is no contacts list in it). Nothing was changed." };
function looksLikeBackup(x) { const d = x && typeof x === "object" ? x.data || x : null; return !!d && Array.isArray(d.contacts); }
function readBackupFile(p) {
  if (p.toLowerCase().endsWith(".zip")) {
    const AdmZip = require("adm-zip");
    const buf = fs.readFileSync(p);
    const zip = new AdmZip(buf);
    const dataEntry = zip.getEntry("hestia-data.json");
    if (!dataEntry) return { ok: false, error: "That zip isn't a Hestia backup (no data file inside)." };
    const data = JSON.parse(zip.readAsText(dataEntry));
    if (!looksLikeBackup(data)) return NOT_A_BACKUP;
    const docs = zip.getEntries().filter((e) => e.entryName.startsWith("documents/") && !e.isDirectory).length;
    const hasVault = !!zip.getEntry("vault/entries.json");
    const token = "r" + Date.now() + Math.random().toString(36).slice(2, 8);
    pendingRestores.clear(); pendingRestores.set(token, buf);
    return { ok: true, data, token, docs, hasVault };
  }
  const data = JSON.parse(fs.readFileSync(p, "utf8"));
  return looksLikeBackup(data) ? { ok: true, data } : NOT_A_BACKUP; // legacy plain-JSON backup: data only
}
ipcMain.handle("hestia:restore", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Choose a Hestia backup to restore",
    properties: ["openFile"],
    filters: [{ name: "Hestia backup", extensions: ["zip", "json"] }],
  });
  if (canceled || !filePaths || !filePaths[0]) return { ok: false };
  try { return readBackupFile(filePaths[0]); }
  catch (err) { return { ok: false, error: String(err) }; }
});
// Write a read backup's document files and password vault (after confirm).
ipcMain.handle("hestia:restoreFiles", (_evt, token) => {
  if (readOnly) return { ok: false, error: "Hestia is read-only on this computer right now." }; // the data itself wouldn't be saved either
  const buf = pendingRestores.get(token);
  if (!buf) return { ok: false, error: "That backup is no longer open — choose it again." };
  pendingRestores.delete(token);
  try {
    const AdmZip = require("adm-zip");
    const zip = new AdmZip(buf);
    const dir = docsRoot(); fs.mkdirSync(dir, { recursive: true });
    let docsRestored = 0, docsFailed = 0;
    for (const e of zip.getEntries()) {
      if (e.entryName.startsWith("documents/") && !e.isDirectory) {
        try { fs.writeFileSync(path.join(dir, path.basename(e.entryName)), e.getData()); docsRestored++; } catch { docsFailed++; }
      }
    }
    const vaultRestored = restoreVaultData(zip);
    const attachmentsRestored = restoreAttachmentsFromZip(zip);
    return { ok: true, docsRestored, docsFailed, vaultRestored, attachmentsRestored };
  } catch (err) { return { ok: false, error: String(err) }; }
});

// ── scheduled / automatic backups ──
// Run an automatic backup right now (used by "Back up now" and by the scheduler).
ipcMain.handle("hestia:autoBackupNow", (_evt, keep, offsiteDir) => runAutoBackup(keep, offsiteDir || null));
ipcMain.handle("hestia:backupStatus", () => readBackupState());
ipcMain.handle("hestia:chooseBackupFolder", async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({ title: "Choose a second place for automatic backups", properties: ["openDirectory", "createDirectory"] });
  if (canceled || !filePaths || !filePaths[0]) return { ok: false };
  const dir = filePaths[0];
  if (path.resolve(dir).toLowerCase().startsWith(path.resolve(dataDir).toLowerCase())) return { ok: false, error: "Pick a folder outside Hestia\u2019s own data folder \u2014 ideally a USB drive, OneDrive, or network folder." };
  try { const probe = path.join(dir, ".hestia-write-test"); fs.writeFileSync(probe, "ok"); fs.unlinkSync(probe); } catch (err) { return { ok: false, error: "Hestia can\u2019t write to that folder: " + String(err && err.message || err) }; }
  return { ok: true, dir };
});
// List the automatic backups on disk (name + timestamp), newest first.
ipcMain.handle("hestia:listBackups", () => listAutoBackups().map((b) => ({ name: b.name, time: b.time, kind: b.kind })));
// Read one of the automatic backups by file name (nothing is written; see hestia:restoreFiles).
ipcMain.handle("hestia:restoreAutoBackup", (_evt, name) => {
  try {
    const p = path.join(backupDir, path.basename(name));
    if (!fs.existsSync(p)) return { ok: false, error: "not found" };
    return readBackupFile(p);
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Recovery from an unreadable data file (the app hasn't opened): put an automatic
// backup's data file in its place. The unreadable file was already copied aside.
ipcMain.handle("hestia:replaceDataFromBackup", (_evt, name) => {
  try {
    const p = path.join(backupDir, path.basename(name));
    if (!fs.existsSync(p)) return { ok: false, error: "That backup isn't there any more." };
    const r = readBackupFile(p); pendingRestores.clear();
    if (!r.ok) return r;
    // not while another computer has the file open: it may only be half-copied here, and that
    // computer's work would be replaced
    if (!acquireLock()) return { ok: false, error: `Hestia is open on ${(lockInfo && lockInfo.host) || "another computer"}, which is using this data. Close it there, then try again.` };
    if (fs.existsSync(dataFile)) keepUnreadableCopy();
    readOnly = false; mustReload = false; // this window holds the lock; hestia:load re-checks it on reload
    if (!writeDataSync(r.data)) return { ok: false, error: "Couldn't write the data file." };
    try { if (p.toLowerCase().endsWith(".zip")) { const AdmZip = require("adm-zip"); restoreAttachmentsFromZip(new AdmZip(p)); } } catch {}
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Open the backups folder in Windows Explorer.
ipcMain.handle("hestia:openBackupFolder", () => {
  try { fs.mkdirSync(backupDir, { recursive: true }); shell.openPath(backupDir); return { ok: true }; }
  catch (err) { return { ok: false, error: String(err) }; }
});
// Delete every automatic backup file (does NOT touch current data).
ipcMain.handle("hestia:clearBackups", () => {
  try {
    const all = listAutoBackups();
    let removed = 0;
    for (const b of all) { try { fs.unlinkSync(b.path); removed++; } catch {} }
    return { ok: true, removed };
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Delete a single named backup file.
ipcMain.handle("hestia:deleteBackup", (_evt, name) => {
  try { fs.unlinkSync(path.join(backupDir, path.basename(name))); return { ok: true }; }
  catch (err) { return { ok: false, error: String(err) }; }
});

// ── Attachments (inventory photos/receipts, shop item photos) ────────────────
// Before 0.9.91 these were stored as base64 inside hestia-data.json, so a few
// phone photos made every autosave, backup and load several MB larger. Now each
// is a file in an "attachments" folder NEXT TO the data file (so it moves with a
// shared data folder) and the data keeps only the file name. Backups include it.
const SESSION_START = Date.now();
function attachmentsDir() { return path.join(path.dirname(dataFile), "attachments"); }
const ATT_MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", pdf: "application/pdf" };
function addAttachmentsToZip(zip) {
  const dir = attachmentsDir(); let n = 0;
  try { if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) { const fp = path.join(dir, f); try { if (fs.statSync(fp).isFile()) { zip.addLocalFile(fp, "attachments"); n++; } } catch {} } } catch {}
  return n;
}
function restoreAttachmentsFromZip(zip) {
  let n = 0; const dir = attachmentsDir();
  for (const e of zip.getEntries()) if (e.entryName.startsWith("attachments/") && !e.isDirectory) { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, path.basename(e.entryName)), e.getData()); n++; } catch {} }
  return n;
}
ipcMain.handle("hestia:saveAttachment", (_evt, { dataURL, prefix } = {}) => {
  try {
    if (readOnly) return { ok: false, error: "Hestia is read-only on this computer right now." };
    const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(String(dataURL || ""));
    if (!m) return { ok: false, error: "Not a file Hestia can store." };
    const ext = Object.keys(ATT_MIME).find((k) => ATT_MIME[k] === m[1].toLowerCase()) || "bin";
    const name = `att-${String(prefix || "file").replace(/[^a-z0-9]/gi, "").slice(0, 12)}-${Date.now()}${Math.random().toString(36).slice(2, 7)}.${ext}`;
    fs.mkdirSync(attachmentsDir(), { recursive: true });
    fs.writeFileSync(path.join(attachmentsDir(), name), Buffer.from(m[2], "base64"));
    return { ok: true, name };
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
});
ipcMain.handle("hestia:readAttachment", (_evt, name) => {
  try {
    const p = path.join(attachmentsDir(), path.basename(String(name || "")));
    if (!fs.existsSync(p)) return { ok: false, error: "missing" };
    const ext = path.extname(p).slice(1).toLowerCase();
    return { ok: true, dataURL: `data:${ATT_MIME[ext] || "application/octet-stream"};base64,${fs.readFileSync(p).toString("base64")}` };
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
});
ipcMain.handle("hestia:openAttachment", (_evt, name) => {
  try { const p = path.join(attachmentsDir(), path.basename(String(name || ""))); if (!fs.existsSync(p)) return { ok: false, error: "File not found." }; shell.openPath(p); return { ok: true }; }
  catch (err) { return { ok: false, error: String(err) }; }
});
// Start-up tidy: remove attachment files nothing refers to any more (a replaced or
// removed photo). Only "att-" files in the attachments folder are ever touched.
ipcMain.handle("hestia:cleanAttachments", (_evt, keep) => {
  try {
    if (readOnly || !Array.isArray(keep)) return { ok: false, removed: 0 };
    const dir = attachmentsDir(); if (!fs.existsSync(dir)) return { ok: true, removed: 0 };
    const k = new Set(keep.map((x) => path.basename(String(x || "")))); let removed = 0;
    // files written during this run are never touched (a photo added while the tidy runs)
    for (const f of fs.readdirSync(dir)) if (f.startsWith("att-") && !k.has(f)) { try { const fp = path.join(dir, f); if (fs.statSync(fp).mtimeMs < SESSION_START) { fs.unlinkSync(fp); removed++; } } catch {} }
    return { ok: true, removed };
  } catch (err) { return { ok: false, error: String(err), removed: 0 }; }
});

// ── Document Center ──────────────────────────────────────────────────────────
// Real files live on disk in userData/documents/. The app's JSON keeps only
// lightweight metadata, so autosave stays fast no matter how many/large the
// files are. Each stored file gets a unique name (id + original extension) to
// avoid collisions; the original filename is preserved in metadata.
// Documents live on disk. By default in userData/documents/, but the user can
// choose a centralized folder they can see in Explorer (docsRootFile records it).
// Each file can keep prior versions (revision control): a new upload of the same
// logical document is stored as a new version, old ones retained.
const docsRootFile = path.join(dataDir, "documents-root.json");
// With the data in a shared folder, documents live beside it (<shared>/documents) unless a
// documents folder was chosen: before 0.9.114 each computer kept its own, so the other computer
// saw every document listed but couldn't open any of them.
function defaultDocsRoot() { return path.join(sharedDir || dataDir, "documents"); }
function chosenDocsRoot() {
  try { if (fs.existsSync(docsRootFile)) { const r = JSON.parse(fs.readFileSync(docsRootFile, "utf8")); if (r && r.dir) return r.dir; } } catch {}
  return null;
}
function docsRoot() { return chosenDocsRoot() || defaultDocsRoot(); }
// A computer that was already using a shared data folder before 0.9.114 kept its documents in
// its own folder. Once, copy them beside the shared data (file names are unique, so two
// computers' documents simply sit together); the local copies stay where they were.
const docsSharedFile = path.join(dataDir, "documents-shared.json");
function shareLocalDocuments() {
  try {
    if (!sharedDir || chosenDocsRoot() || dataLocationProblem()) return;
    let done = null; try { done = JSON.parse(fs.readFileSync(docsSharedFile, "utf8")); } catch {}
    if (done && done.dir === sharedDir) return;
    const local = path.join(dataDir, "documents");
    const n = copyTree(local, path.join(sharedDir, "documents"));
    fs.writeFileSync(docsSharedFile, JSON.stringify({ dir: sharedDir, copied: n, at: new Date().toISOString() }));
    if (n) console.log(`[Hestia] copied ${n} document file(s) from this computer into the shared folder`);
  } catch (err) { console.error("Could not copy this computer's documents to the shared folder:", err); }
}
function humanSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}
// Let the user choose where documents are stored, and move existing files there.
ipcMain.handle("hestia:getDocumentsRoot", () => ({ ok: true, dir: docsRoot(), isDefault: !chosenDocsRoot(), shared: !!sharedDir && !chosenDocsRoot() }));
ipcMain.handle("hestia:chooseDocumentsRoot", async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({ title: "Choose a folder for your documents", properties: ["openDirectory", "createDirectory"] });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    const newDir = filePaths[0];
    const oldDir = docsRoot();
    fs.mkdirSync(newDir, { recursive: true });
    // Move existing stored files into the new location.
    // Copy everything first. If one file can't be copied (open in another program, no room), stay with
    // the old folder and say so: before, the folder was switched anyway and that document could no
    // longer be opened, with nothing said. The originals go only after the switch.
    let moved = 0; const copied = [];
    const moving = fs.existsSync(oldDir) && path.resolve(oldDir) !== path.resolve(newDir);
    if (moving) {
      const failed = [];
      for (const f of fs.readdirSync(oldDir)) {
        const from = path.join(oldDir, f), to = path.join(newDir, f);
        try { if (!fs.statSync(from).isFile()) continue; const had = fs.existsSync(to); fs.copyFileSync(from, to); copied.push({ from, to, had }); } catch (err) { failed.push(`${f} (${(err && err.code) || err})`); }
      }
      if (failed.length) {
        for (const c of copied) if (!c.had) { try { fs.unlinkSync(c.to); } catch {} }
        return { ok: false, error: `The documents were not moved: ${failed.length} file${failed.length === 1 ? "" : "s"} couldn't be copied (${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "\u2026" : ""}). They stay in ${oldDir}. Close any document that's open and try again.` };
      }
    }
    fs.writeFileSync(docsRootFile, JSON.stringify({ dir: newDir }, null, 2), "utf8");
    if (moving) {
      for (const c of copied) { try { fs.unlinkSync(c.from); } catch {} moved++; } // a leftover original does no harm
      try { docIndex.moveTo(oldDir, newDir); } catch {}
    }
    return { ok: true, dir: newDir, moved };
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Pick one or more files and copy them into the documents folder. Returns
// metadata objects for each stored file (the renderer adds them to documents[]).
// Copy files into the Document Center folder and start reading their words.
// Returns the new document entries (the window adds them to the list).
function storeDocFiles(filePaths) {
  const dir = docsRoot();
  fs.mkdirSync(dir, { recursive: true });
  const added = [];
  let known = {}; try { known = docPages.checksums(dir); } catch {} // storedName -> sha, for "already in the Document Center"
  const bySha = new Map(Object.entries(known).map(([sn, sha]) => [sha, sn]));
  for (const src of filePaths) {
    const orig = path.basename(src);
    const ext = path.extname(orig);
    const id = "doc" + Date.now() + Math.random().toString(36).slice(2, 7);
    const storedName = id + ext;
    const dest = path.join(dir, storedName);
    fs.copyFileSync(src, dest);
    let size = 0; try { size = fs.statSync(dest).size; } catch {}
    let checksum = ""; try { checksum = docPages.checksum(dest); } catch {}
    const dupOf = checksum && bySha.get(checksum);
    if (checksum && !dupOf) bySha.set(checksum, storedName);
    added.push({ id, name: orig, storedName, ext: ext.replace(/^\./, "").toLowerCase(), size, sizeLabel: humanSize(size), added: new Date().toISOString(), version: 1, history: [], tags: [], description: "", folderId: null, linkRef: null, expiry: "", checksum, ...(dupOf ? { duplicateOf: dupOf } : {}) });
  }
  docIndex.enqueue(added);
  return added;
}
ipcMain.handle("hestia:addDocument", async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: "Add document",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Documents", extensions: ["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt", "png", "jpg", "jpeg", "gif", "tif", "tiff", "rtf", "odt", "ods"] }, { name: "All files", extensions: ["*"] }],
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    return { ok: true, documents: storeDocFiles(filePaths) };
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Upload a NEW VERSION of an existing document: store the new file, return its
// stored name + metadata so the renderer can push the prior version into history.
ipcMain.handle("hestia:addDocumentVersion", async (_evt, forName) => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: "Upload new version" + (forName ? " of " + forName : ""),
      properties: ["openFile"],
      filters: [{ name: "All files", extensions: ["*"] }],
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    const dir = docsRoot();
    fs.mkdirSync(dir, { recursive: true });
    const src = filePaths[0];
    const orig = path.basename(src);
    const ext = path.extname(orig);
    const id = "doc" + Date.now() + Math.random().toString(36).slice(2, 7);
    const storedName = id + ext;
    fs.copyFileSync(src, path.join(dir, storedName));
    let size = 0; try { size = fs.statSync(path.join(dir, storedName)).size; } catch {}
    docIndex.enqueue([{ storedName, ext: ext.replace(/^\./, ""), name: orig }]);
    return { ok: true, file: { name: orig, storedName, ext: ext.replace(/^\./, "").toLowerCase(), size, sizeLabel: humanSize(size), added: new Date().toISOString() } };
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Open a stored document in the OS default application.
ipcMain.handle("hestia:openDocument", (_evt, storedName) => {
  try {
    const p = path.join(docsRoot(), path.basename(storedName || "")); // basename guards against path escapes
    if (!fs.existsSync(p)) return { ok: false, error: "File not found — it may have been moved or deleted." };
    shell.openPath(p); return { ok: true };
  } catch (err) { return { ok: false, error: String(err) }; }
});
// Delete one or more stored document files (metadata removal happens in renderer).
ipcMain.handle("hestia:deleteDocument", (_evt, storedNames) => {
  try {
    const list = Array.isArray(storedNames) ? storedNames : [storedNames];
    // try every file (one locked file used to stop the rest from being deleted)
    const failed = [];
    for (const sn of list) { const p = path.join(docsRoot(), path.basename(sn || "")); try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (err) { failed.push(path.basename(sn || "") + ": " + (err && err.code || err)); } }
    try { docIndex.remove(list); } catch {}
    return failed.length ? { ok: false, error: failed.length + " file" + (failed.length === 1 ? "" : "s") + " not deleted (" + failed.join("; ") + ")" } : { ok: true };
  } catch (err) { return { ok: false, error: String(err) }; }
});
ipcMain.handle("hestia:openDocumentsFolder", () => {
  try { const dir = docsRoot(); fs.mkdirSync(dir, { recursive: true }); shell.openPath(dir); return { ok: true }; }
  catch (err) { return { ok: false, error: String(err) }; }
});

// ── Document text: reading words out of documents (incl. OCR of scans), search,
// filing suggestions, and the scan folder. See electron/docindex/. Everything runs
// on this computer; nothing is sent anywhere.
const { createIndex } = require("./docindex");
const { createIntake, storedCopyOf } = require("./docindex/intake");
function sendToWindow(ch, payload) { try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(ch, payload); } catch {} }
// OCR languages (English always; others chosen in the Document Center): <userData>/doc-text-settings.json
const docTextSettingsFile = path.join(dataDir, "doc-text-settings.json");
const { LANGUAGES: OCR_LANGUAGES } = require("./docindex/extract");
function docTextSettings() { let s = {}; try { s = JSON.parse(fs.readFileSync(docTextSettingsFile, "utf8")) || {}; } catch {} const langs = ["eng", ...(Array.isArray(s.langs) ? s.langs : []).filter((l) => l !== "eng" && OCR_LANGUAGES[l])]; return { langs: [...new Set(langs)] }; }
const docIndex = createIndex({ docsRoot, cacheDir: path.join(dataDir, "ocr-cache"), langs: docTextSettings().langs, onStatus: (st) => sendToWindow("hestia:docTextStatus", st) });
const docPages = require("./docindex/pages");
// the slow ones (pdf-lib page work, hashing many files) run in a worker thread (0.9.114)
const pagesRun = require("./docindex/pagesrun").run;
const docIntake = createIntake({
  dataDir, docsRoot, humanSize,
  duplicateOf: (file) => storedCopyOf(docPages.checksum(file), docPages.checksums(docsRoot()), () => ((readDataQuiet() || {}).data || {}).deletedBin), // not counting Recently deleted
  canRun: () => !readOnly, // a second computer viewing shared data read-only leaves the scan folder alone
  onNew: (docs) => { docIndex.enqueue(docs); sendToWindow("hestia:intakeReady", { count: docs.length }); },
});
const docArgs = (fn) => (_evt, arg) => { try { return fn(arg || {}); } catch (err) { return { ok: false, error: String(err && err.message || err) }; } };
ipcMain.handle("hestia:docTextRead", docArgs(({ documents, force }) => ({ ok: true, queued: docIndex.enqueue(documents || [], { force: !!force }), status: docIndex.status() })));
ipcMain.handle("hestia:docTextStatus", docArgs(({ storedNames }) => ({ ok: true, status: docIndex.status(), files: storedNames ? docIndex.summary(storedNames) : undefined })));
ipcMain.handle("hestia:docTextSearch", docArgs(({ query, within }) => ({ ok: true, hits: docIndex.search(query, { within }) })));
ipcMain.handle("hestia:docText", docArgs(({ storedName }) => { const r = docIndex.get(storedName); return r ? { ok: true, ...r } : { ok: false, error: "This document hasn't been read yet." }; }));
ipcMain.handle("hestia:docSuggest", docArgs((a) => docIndex.suggestFor(a)));
ipcMain.handle("hestia:intakeInfo", docArgs(() => ({ ok: true, ...docIntake.info() })));
ipcMain.handle("hestia:intakeSet", docArgs(({ enabled }) => ({ ok: true, ...docIntake.setConfig({ enabled: !!enabled }) })));
ipcMain.handle("hestia:intakeChoose", async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({ title: "Choose the scan folder", properties: ["openDirectory", "createDirectory"] });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    const dir = filePaths[0];
    if (path.resolve(dir) === path.resolve(docsRoot()) || path.resolve(dir).startsWith(path.resolve(docsRoot()) + path.sep)) return { ok: false, error: "Choose a different folder: this one is where Hestia keeps its own copies of documents." };
    return { ok: true, ...docIntake.setConfig({ dir, enabled: true }) };
  } catch (err) { return { ok: false, error: String(err) }; }
});
ipcMain.handle("hestia:intakeCheckNow", async () => {
  try {
    // A file must look the same twice before it is taken (the scanner may still be writing it).
    let taken = docIntake.scan();
    await new Promise((r) => setTimeout(r, 3500));
    taken = taken.concat(docIntake.scan());
    return { ok: true, taken: taken.length, ...docIntake.info() };
  } catch (err) { return { ok: false, error: String(err) }; }
});
ipcMain.handle("hestia:intakeTake", docArgs(() => ({ ok: true, documents: docIntake.take() })));
// ── previews, thumbnails, page tools, duplicates ──
const storedPath = (sn) => path.join(docsRoot(), path.basename(String(sn || "")));
const newStored = (ext) => "doc" + Date.now() + Math.random().toString(36).slice(2, 7) + ext;
const fileMeta = (storedName, name) => { let size = 0; try { size = fs.statSync(path.join(docsRoot(), storedName)).size; } catch {} let checksum = ""; try { checksum = docPages.checksum(path.join(docsRoot(), storedName)); } catch {} return { name, storedName, ext: path.extname(storedName).slice(1).toLowerCase(), size, sizeLabel: humanSize(size), added: new Date().toISOString(), checksum }; };
const docAsync = (fn) => async (_evt, arg) => { try { return await fn(arg || {}); } catch (err) { return { ok: false, error: String(err && err.message || err) }; } };
ipcMain.handle("hestia:docBytes", docArgs(({ storedName }) => {
  const p = storedPath(storedName); if (!fs.existsSync(p)) return { ok: false, error: "File not found — it may have been moved or deleted." };
  const size = fs.statSync(p).size; if (size > 80 * 1024 * 1024) return { ok: false, error: "This file is too large to preview here. Open it instead." };
  return { ok: true, bytes: new Uint8Array(fs.readFileSync(p)) };
}));
ipcMain.handle("hestia:thumbGet", docArgs(({ storedNames }) => ({ ok: true, thumbs: docIndex.thumbs(storedNames || []) })));
ipcMain.handle("hestia:thumbSave", docArgs(({ storedName, dataUrl }) => { docIndex.saveThumb(storedName, dataUrl); return { ok: true }; }));
ipcMain.handle("hestia:docPageInfo", docAsync(async ({ storedName }) => ({ ok: true, pages: await pagesRun("pageCount", [storedPath(storedName)]), ...docIndex.separatorsFor(storedName) })));
ipcMain.handle("hestia:docEditPages", docAsync(async ({ storedName, name, rotate, remove }) => {
  const sn = newStored(".pdf");
  const r = await pagesRun("editPages", [storedPath(storedName), path.join(docsRoot(), sn), { rotate, remove }]);
  docIndex.enqueue([{ storedName: sn, ext: "pdf", name }]);
  return { ok: true, pages: r.pages, file: fileMeta(sn, name) };
}));
ipcMain.handle("hestia:docSplit", docAsync(async ({ storedName, name, groups }) => {
  const base = String(name || "Document").replace(/\.pdf$/i, "");
  const made = (groups || []).map(() => newStored(".pdf")); // one name per part, decided here; the worker writes them
  const parts = await pagesRun("splitPdf", [storedPath(storedName), groups, made.map((sn) => path.join(docsRoot(), sn))]);
  const files = parts.map((p, k) => fileMeta(made[k], `${base} (part ${k + 1} of ${parts.length}).pdf`));
  docIndex.enqueue(files);
  return { ok: true, files };
}));
ipcMain.handle("hestia:docMerge", docAsync(async ({ storedNames, name }) => {
  const sn = newStored(".pdf");
  await pagesRun("mergePdfs", [(storedNames || []).map(storedPath), path.join(docsRoot(), sn)]);
  const file = fileMeta(sn, /\.pdf$/i.test(name || "") ? name : (name || "Combined") + ".pdf");
  docIndex.enqueue([file]);
  return { ok: true, file };
}));
ipcMain.handle("hestia:docChecksums", docAsync(async ({ storedNames }) => ({ ok: true, checksums: await pagesRun("checksums", [docsRoot(), storedNames]) })));
ipcMain.handle("hestia:docTextSettings", docArgs(() => ({ ok: true, ...docTextSettings(), available: OCR_LANGUAGES })));
ipcMain.handle("hestia:docTextSetLanguages", docArgs(({ langs }) => {
  const clean = ["eng", ...[...new Set(langs || [])].filter((l) => l !== "eng" && OCR_LANGUAGES[l])];
  fs.writeFileSync(docTextSettingsFile, JSON.stringify({ langs: clean }, null, 2), "utf8");
  docIndex.setLanguages(clean);
  return { ok: true, langs: clean, available: OCR_LANGUAGES };
}));
ipcMain.handle("hestia:docRuleTest", docArgs(({ rule, within }) => ({ ok: true, matches: docIndex.ruleMatches(rule, within) })));
// Export: copies of the files (in folders like the Document Center's) + documents.csv with every detail.
ipcMain.handle("hestia:docExport", docAsync(async ({ files, csv, texts }) => {
  const { canceled, filePaths } = await dialog.showOpenDialog({ title: "Choose where to put the export", properties: ["openDirectory", "createDirectory"] });
  if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
  const stamp = localDay(); // local date, like the backup name (0.9.118)
  let out = path.join(filePaths[0], `Hestia documents ${stamp}`); let n = 1;
  while (fs.existsSync(out)) { n++; out = path.join(filePaths[0], `Hestia documents ${stamp} (${n})`); }
  fs.mkdirSync(out, { recursive: true });
  const safe = (p) => String(p || "").split(/[\\/]+/).map((part) => part.replace(/[<>:"|?*\x00-\x1f]/g, "_").replace(/^\.+$/, "_").replace(/[. ]+$/, "").slice(0, 120) || "_").join(path.sep);
  const unique = (rel) => { let p = path.join(out, safe(rel)); const ext = path.extname(p); const base = p.slice(0, p.length - ext.length); let k = 1; while (fs.existsSync(p)) { k++; p = `${base} (${k})${ext}`; } return p; };
  let copied = 0; const failed = []; const where = {};
  for (const f of files || []) {
    try { const dest = unique(f.relPath); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(storedPath(f.storedName), dest); if (!where[f.storedName]) where[f.storedName] = path.relative(out, dest); copied++; }
    catch (err) { failed.push(`${f.relPath}: ${err.code || err.message}`); }
  }
  for (const t of texts || []) {
    const r = docIndex.get(t.storedName); if (!r || !(r.text || "").trim()) continue;
    try { const dest = unique(t.relPath); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, r.text, "utf8"); } catch {}
  }
  // the CSV names each copy where it really landed (a clash may have added " (2)")
  const finalCsv = String(csv || "").replace(/\{\{file:([^}]+)\}\}/g, (_, sn) => (where[sn] || "").replace(/"/g, '""'));
  fs.writeFileSync(path.join(out, "documents.csv"), "\ufeff" + finalCsv, "utf8");
  shell.openPath(out);
  return { ok: true, dir: out, copied, failed };
}));
ipcMain.handle("hestia:separatorSheet", docAsync(async () => {
  const dest = path.join(dataDir, "Hestia separator sheet.pdf");
  await pagesRun("separatorSheet", [dest]); shell.openPath(dest);
  return { ok: true, file: dest };
}));
ipcMain.handle("hestia:intakeOpenFolder", docArgs(() => { const c = docIntake.config(); if (c.dir) shell.openPath(c.dir); return { ok: !!c.dir }; }));


// ── Password vault + letter-to-desktop-email handoff ─────────────────────────
// Hestia does not connect to any mailbox, send email, or store messages —
// generated letters are handed to the computer's own default email program
// (see openInClient below); nothing is sent through Hestia itself. The vault
// stores logins for things used OUTSIDE Hestia (hosting panel, social media,
// banking, etc.), encrypted with the same OS-level mechanism either way.
const vaultStorage = require("./vault/storage");
function ipcSafe(handler) {
  return async (_event, payload) => {
    try { return { ok: true, data: await handler(payload || {}) }; }
    catch (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; }
  };
}
// The vault password is checked HERE, not only in the window (0.9.114). Before, the window kept
// "unlocked" in its own state and this side revealed any password on request, so a script that
// got into the window (a booby-trapped letter template, say) could read every stored login.
// Now, while a vault password is set, the entries can be listed, read or changed only after it
// has been entered on this side, and only until the window locks the vault again (leaving the
// Password Vault page, or the app lock). With no vault password set there is nothing to check,
// as before: the window's set-up screen is all that stands in front of the vault.
let vaultUnlocked = false;
function vaultGate() {
  if (vaultStorage.hasMasterPassword() && !vaultUnlocked) throw new Error("The Password Vault is locked. Open it in Hestia and enter the vault password first.");
}
const gated = (fn) => ipcSafe(async (p) => { vaultGate(); return fn(p); });
ipcMain.handle("vault:list", gated(async () => vaultStorage.listEntries()));
ipcMain.handle("vault:add", gated(async (entry) => vaultStorage.addEntry(entry)));
ipcMain.handle("vault:update", gated(async ({ id, patch }) => vaultStorage.updateEntry(id, patch)));
ipcMain.handle("vault:remove", gated(async ({ id }) => vaultStorage.removeEntry(id)));
// Undo from Change history: leaving the vault page locks the vault, so there it is always locked and
// this always refused. The vault password can come with the request instead; the vault stays locked.
ipcMain.handle("vault:revert", ipcSafe(async ({ changeId, password }) => {
  if (vaultUnlocked || !password) { vaultGate(); return vaultStorage.revertChange(changeId); }
  if (!vaultStorage.verifyMasterPassword(password)) throw new Error("The vault password isn't right.");
  try { vaultStorage.openPortable(password); return vaultStorage.revertChange(changeId); } finally { vaultStorage.closePortable(); }
}));
ipcMain.handle("vault:reveal", gated(async ({ id }) => vaultStorage.revealPassword(id)));
ipcMain.handle("vault:generatePassword", ipcSafe(async ({ length } = {}) => vaultStorage.generatePassword(length || 20)));
ipcMain.handle("vault:hasMasterPassword", ipcSafe(async () => vaultStorage.hasMasterPassword()));
ipcMain.handle("vault:verifyMasterPassword", ipcSafe(async ({ password }) => {
  const good = vaultStorage.verifyMasterPassword(password);
  if (good) {
    vaultUnlocked = true;
    // passwords restored from another computer's backup are re-stored for this one (0.9.114)
    try { const n = vaultStorage.openPortable(password); if (n) addSystemNotice("vaultMoved", `${n} saved password${n === 1 ? " was" : "s were"} brought over from the backup and can now be shown on this computer.`); } catch (err) { console.error("Vault: portable copy:", err); }
  }
  return good;
}));
ipcMain.handle("vault:setMasterPassword", ipcSafe(async ({ newPassword, currentPassword }) => { const r = vaultStorage.setMasterPassword(newPassword, currentPassword); vaultUnlocked = true; return r; }));
ipcMain.handle("vault:lock", ipcSafe(async () => { vaultUnlocked = false; vaultStorage.closePortable(); return true; }));
// "Forgot password" removes the gate, so it is confirmed in a Windows dialog that only a person
// can answer; the window's typed RESET alone could be faked by a script.
ipcMain.handle("vault:resetMasterPassword", ipcSafe(async () => {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  const opts = { type: "warning", buttons: ["Cancel", "Remove the vault password"], defaultId: 0, cancelId: 0, noLink: true,
    title: "Password Vault", message: "Remove the vault password?",
    detail: "Anyone using Hestia on this computer will be able to open the Password Vault until a new vault password is set. Your saved logins are not deleted." };
  const res = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
  if (!res || res.response !== 1) throw new Error("The vault password was not removed.");
  vaultUnlocked = false;
  return vaultStorage.resetMasterPassword();
}));

// Open a single pre-filled message in the user's DEFAULT email program (Outlook,
// Mail, Thunderbird, etc.) — this is the ONLY email-related capability Hestia
// has. Plain text only, and mailto: links have a real length ceiling (Outlook
// is the strictest, ~2000 chars for the whole link) — the renderer warns if a
// message is getting close.
ipcMain.handle("letters:openInClient", ipcSafe(async ({ to, subject, body }) => {
  if (!to) throw new Error("No email address for this recipient.");
  const url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject || "")}&body=${encodeURIComponent(body || "")}`;
  await shell.openExternal(url);
  return true;
}));

function installContextMenu(win) {
  win.webContents.on("context-menu", (_e, p) => {
    const canEdit = p.isEditable;
    const hasSel = !!(p.selectionText && p.selectionText.trim());
    const items = [];
    if (canEdit) {
      items.push(new MenuItem({ label: "Cut", role: "cut", enabled: hasSel && p.editFlags && p.editFlags.canCut }));
      items.push(new MenuItem({ label: "Copy", role: "copy", enabled: hasSel && p.editFlags && p.editFlags.canCopy }));
      items.push(new MenuItem({ label: "Paste", role: "paste", enabled: p.editFlags && p.editFlags.canPaste }));
      items.push(new MenuItem({ type: "separator" }));
      items.push(new MenuItem({ label: "Select all", role: "selectAll" }));
    } else if (hasSel) {
      items.push(new MenuItem({ label: "Copy", role: "copy" }));
    }
    if (p.linkURL && /^https?:/.test(p.linkURL)) {
      if (items.length) items.push(new MenuItem({ type: "separator" }));
      items.push(new MenuItem({ label: "Copy link", click: () => { require("electron").clipboard.writeText(p.linkURL); } }));
      items.push(new MenuItem({ label: "Open link in browser", click: () => shell.openExternal(p.linkURL) }));
    }
    if (!items.length) return;
    Menu.buildFromTemplate(items).popup({ window: win });
  });
}

// ── tray icon + close-to-tray + auto-start ──
// The tray is created lazily, only when notifications OR close-to-tray is on.
// This keeps behavior unchanged for users who don't want either.
let tray = null;
let mainWindow = null;
let isQuitting = false;

function ensureTray() {
  if (tray) return tray;
  try {
    // Locate the icon in both dev (build/icon.png next to the source) and
    // packaged (resources/build/icon.png inside the installed app) layouts.
    const iconPath = resolveIconPath();
    const img = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    tray = new Tray(img);
    tray.setToolTip("Hestia");
    const rebuild = () => {
      const state = normalizeNotifState(readNotifState());
      const unread = (state.items || []).filter((it) => !it.silent && !state.dismissed[it.key] && !(state.snoozed[it.key] && state.snoozed[it.key] > Date.now())).length;
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: `Hestia${unread ? ` — ${unread} alert${unread === 1 ? "" : "s"}` : ""}`, enabled: false },
        { type: "separator" },
        { label: "Show Hestia", click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } } },
        { label: "Check now", click: () => runNotificationCheck(true) },
        { type: "separator" },
        { label: "Quit Hestia", click: () => { isQuitting = true; app.quit(); } },
      ]));
    };
    rebuild();
    tray.on("click", () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } });
    tray.on("double-click", () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } });
    tray._rebuild = rebuild;
  } catch (err) { console.error("tray init failed:", err); }
  return tray;
}
function refreshTray() { if (tray && tray._rebuild) tray._rebuild(); }
function destroyTray() { if (tray) { try { tray.destroy(); } catch {} tray = null; } }

// ── notifications engine ──
// Called by a periodic timer while the app is running. Compares the current
// snapshot the renderer holds (contacts / grants / documents / tasks / donations)
// against the notification settings; anything newly relevant and NOT already
// alerted / snoozed / dismissed gets an item AND an OS toast.
let notifTimer = null;
let latestSnapshot = null;                 // renderer pushes this via IPC
const DEFAULT_NOTIF_SETTINGS = {
  enabled: false,                          // master switch — off by default (safer)
  runInBackground: false,                  // close-to-tray instead of quit
  autoStart: false,                        // launch on Windows startup
  renewalsSoon: { on: true, days: 30 },
  renewalsOverdue: { on: true },
  grantDeadlines: { on: true, days: 14 },
  documentsExpiring: { on: true, days: 14 },
  tasksDue: { on: true, days: 3 },
  donationsAckNeeded: { on: false },
  committeeReminders: { on: true },
};
function loadSettings() {
  const s = readNotifState();
  return { ...DEFAULT_NOTIF_SETTINGS, ...(s.settings || {}) };
}
function saveSettings(next) {
  const s = readNotifState();
  s.settings = { ...DEFAULT_NOTIF_SETTINGS, ...(s.settings || {}), ...next };
  writeNotifState(s);
  return s.settings;
}
// A stable per-item key so we don't re-alert the same thing every check.
function itemKey(kind, refId, extra) { return `${kind}:${refId}${extra ? ":" + extra : ""}`; }
// When a committee's repeating meeting next falls (same rule as nextMeetingDate in src/lib/calendar.js).
function nextMeetingDate(rem) {
  const d = new Date(rem.nextDate + "T12:00:00"); if (isNaN(d)) return "";
  const iso = () => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date(); now.setHours(0, 0, 0, 0); if (d >= now) return rem.nextDate;
  if (rem.frequency === "once") return "";
  const day = d.getDate(); const step = rem.frequency === "weekly" ? 7 : rem.frequency === "biweekly" ? 14 : 0;
  while (d < now) {
    if (step) d.setDate(d.getDate() + step);
    else { d.setDate(1); d.setMonth(d.getMonth() + 1); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
  }
  return iso();
}
function dayStartLocal(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}
// Since 0.9.93 the in-app Notifications page always fills in while Hestia is
// open; the master switch (settings.enabled) only controls Windows pop-ups,
// the tray, and running in the background. The per-type switches still apply.
function computeCandidates(snap, settings) {
  if (!snap) return [];
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const days = (iso) => { const d = dayStartLocal(iso); return d ? Math.round((d - now) / 864e5) : null; };
  const out = [];
  const leadDays = (v, fallback) => (v === "" || v == null || isNaN(Number(v)) ? fallback : Number(v)); // 0 = only on the day (it used to mean the default 14 or 30)
  const nameOf = (c) => c.org || `${c.first || ""} ${c.last || ""}`.trim(); // as everywhere in Hestia: an organization goes by its name
  const members = (snap.contacts || []).filter((c) => c.level && !c.deceased && !c.familyOf && !c.lifetime); // lifetime members don't renew; covered family members: the primary gets the reminder
  if (settings.renewalsSoon && settings.renewalsSoon.on) {
    const lead = leadDays(settings.renewalsSoon.days, 30);
    for (const c of members) { const dd = days(c.renews); if (dd != null && dd >= 0 && dd <= lead) out.push({ key: itemKey("renewSoon", c.id, c.renews), kind: "renewSoon", title: "Membership renewal coming up", body: `${nameOf(c)} — renews in ${dd} day${dd === 1 ? "" : "s"}`, page: "membership", refId: c.id, when: c.renews }); }
  }
  if (settings.renewalsOverdue && settings.renewalsOverdue.on) {
    for (const c of members) { const dd = days(c.renews); if (dd != null && dd < 0) out.push({ key: itemKey("renewOver", c.id, c.renews), kind: "renewOver", title: "Membership overdue", body: `${nameOf(c)} — ${-dd} day${dd === -1 ? "" : "s"} past renewal`, page: "membership", refId: c.id, when: c.renews }); }
  }
  if (settings.grantDeadlines && settings.grantDeadlines.on) {
    const lead = leadDays(settings.grantDeadlines.days, 14);
    for (const g of (snap.grants || [])) {
      if (g.reportDue) { const dd = days(g.reportDue); if (dd != null && dd <= lead) out.push({ key: itemKey("grantReport", g.id, g.reportDue), kind: "grant", title: dd < 0 ? "Grant report overdue" : "Grant report due soon", body: `${g.funder || "grant"} — report due ${dd < 0 ? -dd + " days ago" : "in " + dd + " days"}`, page: "grants", refId: g.id, when: g.reportDue }); }
      for (const arr of Object.values(g.checklist || {})) for (const it of (arr || [])) if (!it.done && it.due) { const dd = days(it.due); if (dd != null && dd <= lead) out.push({ key: itemKey("grantCheck", g.id, it.due + ":" + (it.label || "")), kind: "grant", title: dd < 0 ? "Grant task overdue" : "Grant task due", body: `${g.funder || "grant"}: ${it.label || "task"} — ${dd < 0 ? -dd + " days ago" : "in " + dd + " days"}`, page: "grants", refId: g.id, when: it.due }); }
      // 0.9.106: each report the funder asks for, and each promised deliverable
      for (const r of (g.reports || [])) if (r.due && !r.submitted) { const dd = days(r.due); if (dd != null && dd <= lead) out.push({ key: itemKey("grantRep", g.id, r.id + ":" + r.due), kind: "grant", title: dd < 0 ? "Grant report overdue" : "Grant report due soon", body: `${g.funder || "grant"} \u2014 ${(r.kind || "").toLowerCase() || "the"} report ${dd < 0 ? "was due " + -dd + " days ago" : dd === 0 ? "is due today" : "is due in " + dd + " days"}`, page: "grants", refId: g.id, when: r.due }); }
      for (const d of (g.deliverables || [])) if (d.due && !d.done) { const dd = days(d.due); if (dd != null && dd <= lead) out.push({ key: itemKey("grantDel", g.id, d.id + ":" + d.due), kind: "grant", title: dd < 0 ? "Grant deliverable overdue" : "Grant deliverable due", body: `${g.funder || "grant"}: ${d.text || "deliverable"} \u2014 ${dd < 0 ? -dd + " days ago" : dd === 0 ? "today" : "in " + dd + " days"}`, page: "grants", refId: g.id, when: d.due }); }
    }
  }
  // 0.9.106: grant library opportunities you're watching or planning to apply for (upcoming only)
  if (settings.grantDeadlines && settings.grantDeadlines.on) {
    const lead = leadDays(settings.grantDeadlines.days, 14);
    for (const o of (snap.grantOpps || [])) for (const [what, due] of [["Application", o.due], ["Letter of inquiry", o.loi]]) {
      const dd = days(due); if (dd == null || dd < 0 || dd > lead) continue;
      out.push({ key: itemKey("grantOpp", o.id, what + ":" + due), kind: "grant", title: `${what} deadline coming up`, body: `${o.funder || "grant"}${o.program ? " \u2014 " + o.program : ""} (library: ${o.status}) \u2014 ${dd === 0 ? "today" : "in " + dd + " days"}`, page: "grants", refId: o.id, when: due });
    }
  }
  if (settings.documentsExpiring && settings.documentsExpiring.on) {
    const lead = leadDays(settings.documentsExpiring.days, 14);
    for (const d of (snap.documents || [])) if (d.expiry) { const dd = days(d.expiry); if (dd != null && dd <= lead) out.push({ key: itemKey("docExp", d.id, d.expiry), kind: "document", title: dd < 0 ? "Document past review date" : "Document expiring", body: `${d.name || "file"} — ${dd < 0 ? -dd + " days ago" : "in " + dd + " days"}`, page: "documents", refId: d.id, when: d.expiry }); }
  }
  if (settings.tasksDue && settings.tasksDue.on) {
    const lead = leadDays(settings.tasksDue.days, 3);
    for (const t of (snap.tasks || [])) if (!t.done && t.due) {
      const dd = days(t.due);
      if (dd != null && dd <= lead) out.push({ key: itemKey("task", t.id, t.due), kind: "task", title: dd < 0 ? "Task overdue" : "Task due", body: `${t.title || t.label || "task"} \u2014 ${dd < 0 ? (dd === -1 ? "yesterday" : -dd + " days ago") : dd === 0 ? "today" : dd === 1 ? "tomorrow" : "in " + dd + " days"}`, page: "tasks", refId: t.id, when: t.due });
    }
  }
  if (settings.donationsAckNeeded && settings.donationsAckNeeded.on) {
    const ack = (snap.donations || []).filter((d) => !d.ack).length;
    if (ack > 0) out.push({ key: itemKey("acks", "ack", localDay()), kind: "donations", title: "Thank-you letters needed", body: `${ack} donation${ack === 1 ? "" : "s"} awaiting acknowledgement`, page: "giving", refId: null, when: null });
  }
  // Committee meeting reminders — email + calendar + desktop notification
  if (settings.committeeReminders && settings.committeeReminders.on) {
    for (const c of (snap.committees || [])) {
      for (const rem of (c.reminders || [])) {
        if (!rem.enabled || !rem.nextDate) continue;
        const nextDate = nextMeetingDate(rem); if (!nextDate) continue;
        const meetingDays = days(nextDate);
        if (meetingDays == null) continue;
        // Bell/toast item: fires once the meeting is within 3 days.
        const calDue = meetingDays >= 0 && meetingDays <= 3;
        if (calDue) {
          out.push({ key: itemKey("committeeRem", rem.id, nextDate), kind: "committeeReminder", title: rem.title || "Committee meeting", body: `${c.name || "Committee"} — ${meetingDays === 0 ? "today" : meetingDays === 1 ? "tomorrow" : "in " + meetingDays + " days"}${rem.time ? " at " + rem.time : ""}`, page: "committees", refId: c.id, when: nextDate });
        }
      }
    }
  }
  return out;
}
function runNotificationCheck(force) {
  try {
    const settings = loadSettings();
    // Before the window has sent its first snapshot there is nothing to compare
    // against; checking then would empty the list and lose read/unread marks.
    if (!latestSnapshot) return { checked: 0, new: 0, waiting: true };
    const state = normalizeNotifState(readNotifState());
    const candidates = computeCandidates(latestSnapshot, settings);
    // Merge into state.items: keep existing metadata (alerted, seen), drop items
    // that no longer apply (user handled them), add newcomers.
    const byKey = new Map((state.items || []).map((i) => [i.key, i]));
    const kept = [];
    const newlyAlerting = [];
    for (const cand of candidates) {
      const existing = byKey.get(cand.key);
      if (existing) { kept.push({ ...existing, ...cand }); }
      else {
        kept.push({ ...cand, addedAt: Date.now(), seen: false });
        newlyAlerting.push(cand);
      }
    }
    // App notices (failed backup, failed save…) aren't recomputed from data;
    // they stay until they're resolved, dismissed, or 30 days old.
    for (const it of (state.items || [])) if (it.system && Date.now() - (it.addedAt || 0) < 30 * 864e5) kept.push(it);
    state.items = kept;
    writeNotifState(state);
    showToasts(newlyAlerting, state, settings);
    refreshTray();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("notif:update");
    return { checked: candidates.length, new: newlyAlerting.length };
  } catch (err) { console.error("notification check failed:", err); return { checked: 0, new: 0, error: String(err) }; }
}
function normalizeNotifState(s) {
  s = s && typeof s === "object" ? s : {};
  return { ...s, alerted: s.alerted || {}, snoozed: s.snoozed || {}, dismissed: s.dismissed || {}, items: Array.isArray(s.items) ? s.items : [] };
}
// Windows pop-ups for new items — only when notifications are switched on in
// Settings (the master switch). Capped per check so first setup doesn't flood.
// "Supporter" wording for pop-ups (0.9.105) — the same rule as src/lib/wording.js, which the main
// process can't import: member(s)/membership become supporter(s)/support, except board, committee,
// team, staff, family… members and "member of".
function wordForToast(text) {
  if (!latestSnapshot || latestSnapshot.wording !== "supporter" || !text || !/member/i.test(text)) return text;
  const other = /\b(board|committee|committees|team|staff|council|crew|panel|family|household|cast|faculty|club|group)\s+$/i;
  const otherShip = /\b(board|committee|committees|team|staff|council|crew|panel|cast|faculty|club|group)\s+$/i;
  const caseOf = (src, w) => (src === src.toUpperCase() && /[A-Z]/.test(src) ? w.toUpperCase() : src[0] === src[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w);
  return String(text).replace(/\b(non-?)?(member)(ship)?(s)?\b/gi, (m, non, base, ship, plural, off, whole) => {
    if ((ship ? otherShip : other).test(whole.slice(Math.max(0, off - 24), off))) return m;
    if (!ship && /^\s+of\b/i.test(whole.slice(off + m.length, off + m.length + 4))) return m;
    let out = caseOf(base, ship ? "support" : plural ? "supporters" : "supporter");
    if (non) out = caseOf(non, "non-") + out.toLowerCase();
    return out;
  });
}
function showToasts(items, state, settings) {
  if (!settings.enabled) return;
  try {
    const { Notification } = require("electron");
    if (Notification.isSupported()) {
      let fired = 0;
      for (const it of items) {
        if (it.silent) continue; // email-only trigger — no bell/toast, just the email
        if (state.dismissed[it.key]) continue;
        if (state.snoozed[it.key] && state.snoozed[it.key] > Date.now()) continue;
        if (fired >= 5) break;
        try {
          const n = new Notification({ title: wordForToast(it.title), body: wordForToast(it.body), silent: false });
          n.on("click", () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); mainWindow.webContents.send("notif:jump", { page: it.page, refId: it.refId }); } });
          n.show();
          fired++;
        } catch (err) { console.error("notif show failed:", err); }
      }
    }
  } catch (err) { console.error("notif toasts failed:", err); }
}

// ── app notices: things Hestia itself needs you to know (0.9.93) ──
// A failed automatic backup, a failed copy to the second backup folder, a
// failed save. Each kind has one live notice; a later success clears it.
// Keys carry the date so dismissing today's doesn't hide a new one tomorrow.
const NOTICE_TEXT = {
  backupFail: { title: "Automatic backup failed", page: "settings", refId: "backup" },
  offsiteFail: { title: "Backup copy to your second folder failed", page: "settings", refId: "backup" },
  saveFail: { title: "Hestia couldn't save your changes", page: "settings", refId: "backup" },
  vaultMoved: { title: "Saved passwords brought over", page: "vault" },
};
const liveNotices = new Set(); // kinds with a live notice, so routine successes needn't read the file
function addSystemNotice(kind, body) {
  try {
    const meta = NOTICE_TEXT[kind]; if (!meta) return;
    const state = normalizeNotifState(readNotifState());
    const key = `sys:${kind}:${localDay()}`;
    const existing = state.items.find((i) => i.key === key);
    state.items = state.items.filter((i) => !(i.system && i.notice === kind && i.key !== key));
    if (existing) { existing.body = body; existing.lastAt = Date.now(); }
    const item = existing || { key, kind: "system", notice: kind, system: true, title: meta.title, body, page: meta.page, refId: meta.refId, addedAt: Date.now(), seen: false };
    if (!existing) state.items.push(item);
    writeNotifState(state);
    liveNotices.add(kind);
    if (!existing) showToasts([item], state, loadSettings());
    refreshTray();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("notif:update");
  } catch (err) { console.error("notice failed:", err); }
}
function clearSystemNotice(kind) {
  if (!liveNotices.has(kind)) return;
  liveNotices.delete(kind);
  try {
    const state = normalizeNotifState(readNotifState());
    const before = state.items.length;
    state.items = state.items.filter((i) => !(i.system && i.notice === kind));
    if (state.items.length !== before) {
      writeNotifState(state); refreshTray();
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("notif:update");
    }
  } catch {}
}
function loadLiveNotices() {
  try { for (const i of normalizeNotifState(readNotifState()).items) if (i.system && i.notice) liveNotices.add(i.notice); } catch {}
}

// Checks run whenever Hestia is open (the list in the app always fills in):
// shortly after startup, a few seconds after data changes, and hourly so date
// thresholds (due tomorrow → due today) move on even when nothing is edited.
let snapshotCheckTimer = null;
function startNotifTimer() {
  if (notifTimer) return;
  setTimeout(() => runNotificationCheck(false), 15 * 1000);
  notifTimer = setInterval(() => runNotificationCheck(false), 60 * 60 * 1000);
}
function stopNotifTimer() { if (notifTimer) { clearInterval(notifTimer); notifTimer = null; } }

// Apply the master notification settings to the app (auto-start, tray).
function applyNotifSettings(s) {
  try {
    // auto-start (Windows: registry; macOS: LoginItems; Linux: no-op)
    if (process.platform === "win32" || process.platform === "darwin") {
      // Windows ignores openAsHidden (macOS only), so Hestia is started with --hidden, which the
      // window checks to stay in the tray (0.9.114; before, it always opened on screen). Windows
      // matches the login entry by its arguments too, so they're the same when turning it off.
      app.setLoginItemSettings({ openAtLogin: !!s.autoStart, openAsHidden: !!s.autoStart, args: ["--hidden"] });
    }
  } catch (err) { console.error("setLoginItemSettings failed:", err); }
  // tray on if either background OR notifications is on
  if (s.enabled || s.runInBackground) { ensureTray(); refreshTray(); }
  else destroyTray();
  startNotifTimer(); // in-app notifications always run while Hestia is open
}

// ── notification IPC ──
// Tell the window the list changed, so the bell, the menu count and the page all agree.
function notifChanged() { try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("notif:update"); } catch {} }
ipcMain.handle("notif:getSettings", () => loadSettings());
ipcMain.handle("notif:saveSettings", (_e, next) => { const s = saveSettings(next); applyNotifSettings(s); return s; });
ipcMain.handle("notif:setSnapshot", (_e, snap) => {
  const first = !latestSnapshot; latestSnapshot = snap;
  if (snapshotCheckTimer) clearTimeout(snapshotCheckTimer);
  snapshotCheckTimer = setTimeout(() => { snapshotCheckTimer = null; runNotificationCheck(false); }, first ? 500 : 3000);
  return true;
});
ipcMain.handle("notif:list", () => {
  const s = normalizeNotifState(readNotifState());
  const now = Date.now();
  return (s.items || []).filter((it) => !it.silent).map((it) => ({ ...it, dismissed: !!s.dismissed[it.key], snoozedUntil: s.snoozed[it.key] || null, active: !s.dismissed[it.key] && !(s.snoozed[it.key] && s.snoozed[it.key] > now) }));
});
ipcMain.handle("notif:snooze", (_e, { key, hours }) => {
  const s = normalizeNotifState(readNotifState());
  s.snoozed[key] = Date.now() + (Number(hours) || 24) * 3600 * 1000;
  writeNotifState(s); refreshTray(); notifChanged(); return true;
});
ipcMain.handle("notif:dismiss", (_e, { key }) => {
  const s = normalizeNotifState(readNotifState());
  s.dismissed[key] = true;
  writeNotifState(s); refreshTray(); notifChanged(); return true;
});
ipcMain.handle("notif:clearAll", (_e, keys) => {
  const s = normalizeNotifState(readNotifState());
  const only = Array.isArray(keys) ? new Set(keys) : null; // a list = just those (the page's "Dismiss all shown")
  for (const it of s.items) if (!only || only.has(it.key)) s.dismissed[it.key] = true;
  writeNotifState(s); refreshTray(); notifChanged(); return true;
});
// Mark items read (the bell's count and the page's bold rows). No list = all.
ipcMain.handle("notif:markSeen", (_e, keys) => {
  const s = normalizeNotifState(readNotifState());
  const only = Array.isArray(keys) ? new Set(keys) : null;
  let changed = false;
  for (const it of s.items) if (!it.seen && (!only || only.has(it.key))) { it.seen = true; changed = true; }
  if (changed) { writeNotifState(s); refreshTray(); notifChanged(); }
  return true;
});
// Bring a snoozed or dismissed item back to "Needs attention".
ipcMain.handle("notif:restore", (_e, { key }) => {
  const s = normalizeNotifState(readNotifState());
  delete s.dismissed[key]; delete s.snoozed[key];
  writeNotifState(s); refreshTray(); notifChanged(); return true;
});
ipcMain.handle("notif:runNow", () => runNotificationCheck(true));

// Single-instance lock: if you launch Hestia again (say, from the Start menu
// while it's running in the tray), just show the existing window instead of
// starting a second process.
// ── Claude connector (0.9.112): Claude desktop on this computer can use Hestia ──
// electron/claude/server.js; the tools run in the window (src/lib/claudetools.js).
const { createClaudeServer } = require("./claude/server");
const { openInClaude } = require("./claude/finddesktop");
const claude = createClaudeServer({
  dataDir,
  getWindow: () => mainWindow,
  storeFile: (p) => storeDocFiles([p])[0],
  removeStored: (storedName) => { const f = path.join(docsRoot(), path.basename(String(storedName))); if (fs.existsSync(f)) fs.unlinkSync(f); },
  launch: { exe: process.execPath, args: app.isPackaged || typeof app.getAppPath !== "function" ? [] : [app.getAppPath()] },
  version: app.getVersion(),
  onActivity: (a) => sendToWindow("hestia:claudeActivity", a),
  openFile: (p) => openInClaude(p, { openPath: (f) => shell.openPath(f) }), // "" when it opened; Claude desktop shows its install window
  revealFile: (p) => shell.showItemInFolder(p),
});
ipcMain.handle("hestia:claudeStatus", async () => ({ ok: true, ...claude.status() }));
ipcMain.handle("hestia:claudeSetEnabled", async (_e, on) => { try { return { ok: true, ...(await claude.setEnabled(!!on)) }; } catch (err) { return { ok: false, error: String(err && err.message || err) }; } });
ipcMain.handle("hestia:claudeNewKey", async () => { try { return { ok: true, ...(await claude.newKey()) }; } catch (err) { return { ok: false, error: String(err && err.message || err) }; } });
ipcMain.handle("hestia:claudeConnectDesktop", async () => { try { return await claude.connectDesktop(); } catch (err) { return { ok: false, error: String(err && err.message || err) }; } });
ipcMain.handle("hestia:claudeDisconnectDesktop", async () => { try { return claude.disconnectDesktop(); } catch (err) { return { ok: false, error: String(err && err.message || err) }; } });
ipcMain.handle("hestia:claudeShowExtension", async () => { try { return claude.showExtensionFile(); } catch (err) { return { ok: false, error: String(err && err.message || err) }; } });
ipcMain.on("hestia:claudeReply", (_e, { callId, result, error }) => { claude.reply(callId, error ? { error } : { result }); });

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show(); mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    loadLiveNotices();
    shareLocalDocuments();
    createWindow();
    startBackupScheduler(); // begin checking whether a scheduled backup is due
    docIntake.start();      // look in the scan folder, if one is set
    claude.init().catch((err) => console.error("Claude connector:", err)); // listens only if turned on in Settings › Claude
    applyNotifSettings(loadSettings()); // wire tray/auto-start based on saved settings
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
    });
  });

  app.on("before-quit", () => { isQuitting = true; finishSavesNow(); if (!readOnly) stillOurs(); quitting = true; releaseLock(); docIntake.stop(); docIndex.stop(); claude.stop(); });

  app.on("window-all-closed", () => {
    // With close-to-tray in effect, `close` on the main window is prevented, so
    // this handler runs only on true quit (user chose Quit from tray, or the
    // OS is shutting down). Keep the mac behavior.
    if (process.platform !== "darwin") app.quit();
  });
}

