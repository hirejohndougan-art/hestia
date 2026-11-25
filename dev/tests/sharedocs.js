// dev/tests/sharedocs.js — a computer that was already using a shared data folder before 0.9.114
// kept its documents in its own folder. On the first start of 0.9.114 they're copied beside the
// shared data, once. Runs the real electron/main.js against a stubbed `electron` (like mainproc.js).
const fs = require('fs'); const path = require('path'); const os = require('os'); const Module = require('module');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const root = path.resolve(__dirname, '../..');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'hshare-ud-'));
const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'hshare-net-'));
// before: data in the shared folder, documents in this computer's own folder
fs.writeFileSync(path.join(ud, 'data-location.json'), JSON.stringify({ dir: shared }));
fs.writeFileSync(path.join(shared, 'hestia-data.json'), JSON.stringify({ app: 'Hestia', version: 1, data: { contacts: [], documents: [{ id: 'd1', storedName: 'docold1.pdf' }] } }));
fs.mkdirSync(path.join(ud, 'documents'), { recursive: true }); fs.writeFileSync(path.join(ud, 'documents', 'docold1.pdf'), 'pdf');
fs.mkdirSync(path.join(shared, 'documents'), { recursive: true }); fs.writeFileSync(path.join(shared, 'documents', 'docother.pdf'), 'from the other computer');

const handlers = {}; let readyCb = null;
class BW { constructor() { this.webContents = { on() {}, send() {}, setWindowOpenHandler() {}, openDevTools() {}, toggleDevTools() {} }; } loadFile() {} loadURL() {} on() {} isDestroyed() { return false; } show() {} focus() {} static getAllWindows() { return []; } }
const electron = {
  app: { on() {}, getPath: () => ud, getVersion: () => 'test', requestSingleInstanceLock: () => true, quit() {}, whenReady: () => ({ then: (cb) => { readyCb = cb; } }), setLoginItemSettings() {} },
  ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, on() {} },
  dialog: { showMessageBox: async () => ({ response: 0 }) }, Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({ popup() {} }) }, MenuItem: class {}, Tray: class {}, shell: { openPath() {}, openExternal() {} },
  nativeImage: { createFromPath: () => ({}), createEmpty: () => ({}) }, BrowserWindow: BW, globalShortcut: {},
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('enc:' + s), decryptString: (b) => b.toString().slice(4) },
  Notification: class { static isSupported() { return false; } },
};
const origLoad = Module._load; Module._load = function (req, ...a) { return req === 'electron' ? electron : origLoad.call(this, req, ...a); };
const realErr = console.error; console.error = () => {}; const realLog = console.log; console.log = (...a) => { if (/^(PASS|FAIL|\n)/.test(String(a[0]))) realLog(...a); };
require(path.join(root, 'electron/main.js'));
readyCb && readyCb();
const call = (ch, ...args) => handlers[ch]({}, ...args);
(async () => {
  const r = await call('hestia:getDocumentsRoot');
  ok(r.dir === path.join(shared, 'documents') && r.shared, 'with shared data, the documents folder is the one beside it');
  ok(fs.existsSync(path.join(shared, 'documents', 'docold1.pdf')), "this computer's documents were copied there on start");
  ok(fs.readFileSync(path.join(shared, 'documents', 'docother.pdf'), 'utf8') === 'from the other computer', "the other computer's documents there are left as they were");
  ok(fs.existsSync(path.join(ud, 'documents', 'docold1.pdf')), 'the local copy is kept');
  const mark = JSON.parse(fs.readFileSync(path.join(ud, 'documents-shared.json'), 'utf8'));
  ok(mark.dir === shared && mark.copied === 1, 'it is recorded, so it happens once');
  console.error = realErr; console.log = realLog;
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.error = realErr; console.log = realLog; console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
