// dev/tests/review1-harness.js — not a test: starts the real electron/main.js in plain Node with a
// stubbed `electron`, a temp folder as userData, and the pieces the review1 tests need.
const fs = require('fs'); const path = require('path'); const os = require('os'); const Module = require('module');
const root = path.resolve(__dirname, '../..');
function start({ ud = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-')), prepare } = {}) {
  const h = { ud, root, handlers: {}, listeners: {}, sent: [], appOn: {}, wcOn: {}, wcOnce: {}, winOn: {}, openPick: null, loading: false, toasts: [] };
  if (prepare) prepare(ud);
  let readyCb = null;
  class BW { constructor() { h.win = this; this.webContents = { on: (ev, fn) => { h.wcOn[ev] = fn; }, once: (ev, fn) => { h.wcOnce[ev] = fn; }, isLoadingMainFrame: () => h.loading, send: (ch, p) => { h.sent.push([ch, p]); if (h.onSend) h.onSend(ch, p); }, setWindowOpenHandler() {}, openDevTools() {}, toggleDevTools() {} }; } loadFile() {} loadURL() {} on(ev, fn) { h.winOn[ev] = fn; } isDestroyed() { return false; } isMinimized() { return false; } hide() {} show() {} focus() {} static getAllWindows() { return []; } }
  const electron = {
    app: { on: (ev, fn) => { h.appOn[ev] = fn; }, getPath: () => ud, getVersion: () => 'test', requestSingleInstanceLock: () => true, quit() {}, whenReady: () => ({ then: (cb) => { readyCb = cb; } }), setLoginItemSettings() {} },
    ipcMain: { handle: (ch, fn) => { h.handlers[ch] = fn; }, on: (ch, fn) => { h.listeners[ch] = fn; } },
    dialog: { showMessageBox: async () => ({ response: 1 }), showOpenDialog: async () => (h.openPick ? { canceled: false, filePaths: [h.openPick] } : { canceled: true }), showSaveDialog: async () => ({ canceled: true }) },
    Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({ popup() {} }) }, MenuItem: class {}, Tray: class { setToolTip() {} setContextMenu() {} on() {} destroy() {} }, shell: { openPath() {}, openExternal() {} },
    nativeImage: { createFromPath: () => ({}), createEmpty: () => ({}) }, BrowserWindow: BW, globalShortcut: {},
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('enc:' + s), decryptString: (b) => b.toString().slice(4) },
    Notification: class { constructor(o) { h.toasts.push(o); } static isSupported() { return true; } on() {} show() {} },
  };
  const orig = Module._load; Module._load = function (req, ...a) { return req === 'electron' ? electron : orig.call(this, req, ...a); };
  if (!process.env.R1_VERBOSE) { console.error = () => {}; }
  const log = console.log; console.log = (...a) => { if (!/^\[Hestia\]/.test(String(a[0]))) log(...a); };
  require(path.join(root, 'electron/main.js'));
  if (readyCb) readyCb();
  h.call = (ch, ...args) => h.handlers[ch]({}, ...args);
  h.saveOnClose = (data) => { const e = {}; h.listeners['hestia:saveSyncNow'](e, data); return e.returnValue; };
  h.dataFile = path.join(ud, 'hestia-data.json');
  return h;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (contacts, extra) => ({ app: 'Hestia', version: 1, data: { contacts, ...(extra || {}) } });
const firstId = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).data.contacts[0].id; } catch (e) { return 'unreadable: ' + e.message; } };
function reporter() { const r = { pass: 0, fail: 0, ok: (c, m) => { if (c) r.pass++; else r.fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); }, end: () => { console.log(`\n${r.pass} passed, ${r.fail} failed`); process.exit(r.fail ? 1 : 0); } }; return r; }
module.exports = { start, wait, wrap, firstId, reporter, root };
