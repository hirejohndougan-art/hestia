// dev/tests/mainproc.js — runs the real electron/main.js and vault storage in plain Node
// against a stubbed `electron` module and a temp folder, then calls the IPC handlers.
const fs = require('fs'); const path = require('path'); const os = require('os'); const Module = require('module');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const root = path.resolve(__dirname, '../..');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'hmain-'));
let machine = 'A';
const handlers = {}; const sent = []; let readyCb = null; let dialogAnswer = 0; const wcOn = {}; const appOn = {};
class BW { constructor() { this.webContents = { on: (ev, fn) => { wcOn[ev] = fn; }, send: (ch, p) => sent.push([ch, p]), setWindowOpenHandler() {}, openDevTools() {}, toggleDevTools() {} }; } loadFile() {} loadURL() {} on() {} isDestroyed() { return false; } show() {} focus() {} static getAllWindows() { return []; } }
const electron = {
  app: { on: (ev, fn) => { appOn[ev] = fn; }, getPath: () => ud, getVersion: () => 'test', requestSingleInstanceLock: () => true, quit() {}, whenReady: () => ({ then: (cb) => { readyCb = cb; } }), setLoginItemSettings() {} },
  ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, on() {} },
  dialog: { showMessageBox: async () => ({ response: dialogAnswer }) }, Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({ popup() {} }) }, MenuItem: class {}, Tray: class {}, shell: { openPath() {}, openExternal() {} },
  nativeImage: { createFromPath: () => ({}), createEmpty: () => ({}) }, BrowserWindow: BW, globalShortcut: {},
  // each "computer" has its own keys: what one encrypts, another can't read (like Windows' keys)
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('enc:' + machine + ':' + s), decryptString: (b) => { const t = b.toString(); const pre = 'enc:' + machine + ':'; if (!t.startsWith(pre)) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.'); return t.slice(pre.length); } },
  Notification: class { static isSupported() { return false; } },
};
const origLoad = Module._load; Module._load = function (req, ...a) { return req === 'electron' ? electron : origLoad.call(this, req, ...a); };
const realErr = console.error; console.error = () => {};
require(path.join(root, 'electron/main.js'));
readyCb && readyCb(); // creates the (stub) window so main can report save status
const call = (ch, ...args) => handlers[ch]({}, ...args);
const dataFile = path.join(ud, 'hestia-data.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const AdmZip = require(path.join(root, 'node_modules/adm-zip'));
(async () => {
  // 1. unreadable data file: reported, copied aside, never overwritten
  fs.writeFileSync(dataFile, '{"app":"Hestia","data":{"contacts":[{"id":"c1"'); // truncated
  const before = fs.readFileSync(dataFile, 'utf8');
  const r = await call('hestia:load');
  ok(r && r.readError && /JSON|Unexpected|end/i.test(r.readError.error), 'damaged data file is reported, not treated as "no data yet"');
  ok(r.readError.copy && fs.readFileSync(r.readError.copy, 'utf8') === before, 'an untouched copy is kept beside it');
  const sv = await call('hestia:save', { app: 'Hestia', data: { contacts: [] } }); await wait(200);
  ok(sv === false && fs.readFileSync(dataFile, 'utf8') === before, 'autosave refuses to overwrite the damaged file');
  // recovery: replace from an automatic backup
  const bdir = path.join(ud, 'backups'); fs.mkdirSync(bdir, { recursive: true });
  const z = new AdmZip(); z.addFile('hestia-data.json', Buffer.from(JSON.stringify({ app: 'Hestia', version: 1, data: { contacts: [{ id: 'b1', first: 'Back' }] } })));
  z.addFile('vault/entries.json', Buffer.from(JSON.stringify([{ id: 'v-from-backup', title: 'From backup', secret: '' }]))); z.addFile('documents/doc1.txt', Buffer.from('backup doc'));
  z.writeZip(path.join(bdir, 'auto-2026-01-01T00-00-00.zip'));
  const rr = await call('hestia:replaceDataFromBackup', 'auto-2026-01-01T00-00-00.zip');
  const r2 = await call('hestia:load');
  ok(rr.ok && r2 && r2.data && r2.data.contacts[0].id === 'b1', 'recovery puts an automatic backup in place and Hestia loads it');
  // 2. a failed autosave is reported to the window, and a later good one clears it
  fs.mkdirSync(dataFile + '.tmp'); // the temp file can't be written
  sent.length = 0; await call('hestia:save', { app: 'Hestia', data: { contacts: [{ id: 'x' }] } }); await wait(300);
  const st = sent.filter(([c]) => c === 'hestia:saveStatus').pop();
  ok(st && st[1].ok === false && st[1].error, 'failed autosave reported to the window (' + (st && st[1].error) + ')');
  fs.rmdirSync(dataFile + '.tmp');
  sent.length = 0; await call('hestia:save', { app: 'Hestia', data: { contacts: [{ id: 'y' }] } }); await wait(300);
  const st2 = sent.filter(([c]) => c === 'hestia:saveStatus').pop();
  ok(st2 && st2[1].ok === true && JSON.parse(fs.readFileSync(dataFile, 'utf8')).data.contacts[0].id === 'y', 'next good save reported ok');
  // 3. reading a backup writes nothing; files are restored only on request
  const vault = require(path.join(root, 'electron/vault/storage.js'));
  vault.addEntry({ title: 'Current', password: 'pw' });
  const vfile = vault.entriesFile(); const vBefore = fs.readFileSync(vfile, 'utf8');
  const docDir = path.join(ud, 'documents');
  const rb = await call('hestia:restoreAutoBackup', 'auto-2026-01-01T00-00-00.zip');
  ok(rb.ok && rb.token && rb.hasVault && rb.docs === 1, 'backup read: data, document count and vault flag returned');
  ok(fs.readFileSync(vfile, 'utf8') === vBefore && !fs.existsSync(path.join(docDir, 'doc1.txt')), 'reading a backup changes neither the vault nor documents');
  fs.unlinkSync(path.join(bdir, 'auto-2026-01-01T00-00-00.zip')); // e.g. pruned by the safety backup
  const rf = await call('hestia:restoreFiles', rb.token);
  ok(rf.ok && rf.vaultRestored && JSON.parse(fs.readFileSync(vfile, 'utf8'))[0].id === 'v-from-backup' && fs.readFileSync(path.join(docDir, 'doc1.txt'), 'utf8') === 'backup doc', 'files restored on request, even after the backup file was pruned');
  ok((await call('hestia:restoreFiles', rb.token)).ok === false, 'a restore token works once');
  // 4. auto backup keep=0 never deletes the backup it just made
  const ab = await call('hestia:autoBackupNow', 0, null);
  ok(ab.ok && fs.existsSync(ab.path), 'keep 0 still keeps the newest backup');
  // 4b. retention: daily kept 30 days, a milestone every 30 days, milestones kept 2 years
  const ret = require(path.join(root, 'electron/backupRetention.js'));
  const rdir = fs.mkdtempSync(path.join(os.tmpdir(), 'hret-')); const D = 864e5; const now = Date.parse('2026-10-14T12:00:00Z');
  const nm = (kind, t) => kind + '-' + new Date(t).toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.zip';
  const mk = (kind, daysAgo) => { const n = nm(kind, now - daysAgo * D); fs.writeFileSync(path.join(rdir, n), 'x'); return n; };
  const d10 = mk('auto', 10), d29 = mk('auto', 29), d31 = mk('auto', 31), d90 = mk('auto', 90);
  const m20 = mk('milestone', 20), m700 = mk('milestone', 700), m740 = mk('milestone', 740);
  fs.writeFileSync(path.join(rdir, 'auto-legacy.json'), '{}'); fs.utimesSync(path.join(rdir, 'auto-legacy.json'), (now - 60 * D) / 1000, (now - 60 * D) / 1000);
  fs.writeFileSync(path.join(rdir, 'hestia-backup-2025-01-01.zip'), 'manual'); // a manual backup someone saved here
  const today = mk('auto', 0);
  const a1 = ret.applyRetention(rdir, today, now); const has = (n) => fs.existsSync(path.join(rdir, n));
  ok(has(today) && has(d10) && has(d29) && !has(d31) && !has(d90) && !has('auto-legacy.json'), 'daily backups older than 30 days are deleted, newer ones kept');
  ok(has(m20) && has(m700) && !has(m740), 'milestones kept for 2 years, older ones deleted');
  ok(a1.milestone === null && a1.removed === 4, 'no new milestone while the newest is under 30 days old');
  ok(has('hestia-backup-2025-01-01.zip'), 'files that are not automatic backups are never touched');
  fs.unlinkSync(path.join(rdir, m20));
  const a2 = ret.applyRetention(rdir, today, now);
  ok(a2.milestone === 'milestone-' + today.slice(5) && has(a2.milestone), 'a milestone is made when the newest is 30+ days old');
  const later = now + 31 * D; const t2 = nm('auto', later); fs.writeFileSync(path.join(rdir, t2), 'x');
  ok(ret.applyRetention(rdir, t2, later).milestone, 'and again once 30 more days have passed');
  ok(!has(today) && has('milestone-' + today.slice(5)), 'the daily copy is deleted once over 30 days old, but its milestone stays');
  ok(ret.planRetention([{ name: 'auto-old.zip', time: 0, kind: 'daily' }], now, 'auto-old.zip').remove.length === 0, 'the backup just made is never deleted');
  const lb = await call('hestia:listBackups');
  ok(Array.isArray(lb) && lb.every((b) => b.kind === 'daily' || b.kind === 'milestone') && lb.some((b) => b.kind === 'milestone'), 'backup list reports daily vs milestone (first real backup became a milestone)');
  // 5. document delete keeps going past a file it can't delete
  fs.writeFileSync(path.join(docDir, 'a.txt'), 'a'); fs.mkdirSync(path.join(docDir, 'locked.txt')); fs.writeFileSync(path.join(docDir, 'c.txt'), 'c');
  const dd = await call('hestia:deleteDocument', ['a.txt', 'locked.txt', 'c.txt']);
  ok(dd.ok === false && /1 file not deleted/.test(dd.error) && !fs.existsSync(path.join(docDir, 'a.txt')) && !fs.existsSync(path.join(docDir, 'c.txt')), 'delete tries every file and reports the one it couldn\'t delete');
  // 6. vault: damaged entries file is never replaced; damaged master keeps it locked
  fs.writeFileSync(vfile, '[{"id":"half'); const vDamaged = fs.readFileSync(vfile, 'utf8');
  let threw = false; try { vault.addEntry({ title: 'New', password: 'x' }); } catch (e) { threw = /damaged/.test(e.message); }
  ok(threw && fs.readFileSync(vfile, 'utf8') === vDamaged, 'adding to a damaged vault file refuses and leaves the file alone');
  const lr = await call('vault:list', {});
  ok(lr.ok === false && /damaged/.test(lr.error), 'listing a damaged vault reports an error instead of an empty vault');
  fs.writeFileSync(path.join(vault.dataFolder(), 'master.json'), '{not json');
  ok(vault.hasMasterPassword() === true && vault.verifyMasterPassword('') === false, 'damaged master password file keeps the vault locked');
  // 7. attachments: files next to the data file, in backups, tidy keeps referenced + new ones
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const sa = await call('hestia:saveAttachment', { dataURL: png, prefix: 'inv' });
  const attDir = path.join(path.dirname(dataFile), 'attachments');
  ok(sa.ok && /^att-inv-.*\.png$/.test(sa.name) && fs.existsSync(path.join(attDir, sa.name)), 'attachment saved as a file beside the data file (' + sa.name + ')');
  const ra = await call('hestia:readAttachment', sa.name);
  ok(ra.ok && ra.dataURL === png, 'attachment reads back as the same image');
  const ab2 = await call('hestia:autoBackupNow', 5, null);
  ok(new AdmZip(ab2.path).getEntry('attachments/' + sa.name), 'automatic backups include attachments');
  fs.writeFileSync(path.join(attDir, 'att-old-unused.png'), 'x'); const past = (Date.now() - 864e5) / 1000; fs.utimesSync(path.join(attDir, 'att-old-unused.png'), past, past);
  fs.writeFileSync(path.join(attDir, 'att-new-unref.png'), 'x'); fs.writeFileSync(path.join(attDir, 'notmine.txt'), 'x'); fs.utimesSync(path.join(attDir, 'notmine.txt'), past, past);
  const cl = await call('hestia:cleanAttachments', [sa.name]);
  ok(cl.removed === 1 && !fs.existsSync(path.join(attDir, 'att-old-unused.png')) && fs.existsSync(path.join(attDir, sa.name)) && fs.existsSync(path.join(attDir, 'att-new-unref.png')) && fs.existsSync(path.join(attDir, 'notmine.txt')), 'tidy removes only old unreferenced att- files');
  // 8. notifications (0.9.93): in-app list works with pop-ups off; read / restore / dismiss-shown; app notices
  const nfile = path.join(ud, 'hestia-notifications.json'); const nstate = () => JSON.parse(fs.readFileSync(nfile, 'utf8'));
  ok(!nstate().items.some((i) => i.notice === 'saveFail'), 'the failed-save notice from step 2 cleared itself after the next good save');
  ok((await call('notif:getSettings')).enabled === false, 'pop-ups are off by default');
  const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const snap = { contacts: [{ id: 'n1', first: 'Nora', last: 'Notice', level: 'Individual', renews: soon }], tasks: [{ id: 't1', title: 'Order brochures', done: false, due: new Date(Date.now() + 864e5).toISOString().slice(0, 10) }] }; // tasks: 3 days ahead by default
  ok((await call('notif:list')).filter((i) => !i.system).length === 0, 'nothing listed before the window sends its data');
  await call('notif:setSnapshot', snap); await wait(800);
  let nl = await call('notif:list');
  ok(nl.some((i) => i.key.startsWith('renewSoon:n1')) && nl.some((i) => i.key.startsWith('task:t1')), 'with pop-ups off the in-app list still fills in (from the data the window sent)');
  ok(nl.every((i) => i.seen === false), 'new items start unread');
  await call('notif:markSeen', [nl.find((i) => i.kind === 'task').key]);
  nl = await call('notif:list');
  ok(nl.find((i) => i.kind === 'task').seen === true && nl.find((i) => i.kind === 'renewSoon').seen === false, 'mark read only marks the items named');
  const rk = nl.find((i) => i.kind === 'renewSoon').key;
  await call('notif:dismiss', { key: rk });
  ok((await call('notif:list')).find((i) => i.key === rk).active === false, 'dismissed item is no longer active');
  await call('notif:restore', { key: rk });
  ok((await call('notif:list')).find((i) => i.key === rk).active === true, 'restore brings a dismissed item back');
  await call('notif:snooze', { key: rk, hours: 24 }); await call('notif:restore', { key: rk });
  ok((await call('notif:list')).find((i) => i.key === rk).active === true, 'restore wakes a snoozed item');
  await call('notif:clearAll', [rk]);
  nl = await call('notif:list');
  ok(nl.find((i) => i.key === rk).active === false && nl.find((i) => i.kind === 'task').active === true, 'dismiss-shown dismisses only the keys given');
  sent.length = 0; await call('notif:markSeen');
  ok(sent.some(([c]) => c === 'notif:update'), 'changes tell the window to refresh (bell, menu count and page agree)');
  await call('notif:setSnapshot', { ...snap, tasks: [{ ...snap.tasks[0], done: true }] }); await wait(3500);
  ok(!(await call('notif:list')).some((i) => i.kind === 'task'), 'an item leaves the list once it no longer applies (task done)');
  // app notices: a failed backup / second-folder copy is listed, and a later success clears it
  const bdir2 = path.join(ud, 'backups'); fs.renameSync(bdir2, bdir2 + '-aside'); fs.writeFileSync(bdir2, 'not a folder');
  const bf = await call('hestia:autoBackupNow', 30, null);
  nl = await call('notif:list'); const bn = nl.find((i) => i.notice === 'backupFail');
  ok(bf.ok === false && bn && bn.active && bn.page === 'settings' && bn.refId === 'backup', 'a failed automatic backup is listed, pointing at Backup & Restore');
  fs.unlinkSync(bdir2); fs.renameSync(bdir2 + '-aside', bdir2);
  const missing = path.join(ud, 'no-such-usb');
  const bo = await call('hestia:autoBackupNow', 30, missing);
  nl = await call('notif:list');
  ok(bo.ok && !nl.some((i) => i.notice === 'backupFail'), 'the next good backup clears the failure notice');
  ok(nl.some((i) => i.notice === 'offsiteFail' && /no-such-usb/.test(i.body)), 'a failed copy to the second folder is listed');
  fs.mkdirSync(missing); await call('hestia:autoBackupNow', 30, missing);
  ok(!(await call('notif:list')).some((i) => i.notice === 'offsiteFail'), 'and clears once the copy works');
  await call('notif:setSnapshot', snap); await wait(3500);
  await call('hestia:autoBackupNow', 30, path.join(ud, 'gone-again'));
  await call('notif:setSnapshot', { ...snap }); await wait(3500);
  ok((await call('notif:list')).some((i) => i.notice === 'offsiteFail'), 'app notices survive the regular re-check');
  // 0.9.106: grant reports, deliverables and grant-library deadlines
  const dIn = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }; // local date, like the app
  await call('notif:setSnapshot', { grants: [{ id: 'gA', funder: 'Moody', reports: [{ id: 'r1', kind: 'Final', due: dIn(-2), submitted: '' }, { id: 'r2', kind: 'Interim', due: dIn(3), submitted: dIn(-1) }], deliverables: [{ id: 'd1', text: 'Digitize photos', due: dIn(6), done: false }] }],
    grantOpps: [{ id: 'oA', funder: 'Houston Endowment', program: 'Arts', status: 'Watching', due: dIn(9), loi: '' }, { id: 'oB', funder: 'Far Off', status: 'Watching', due: dIn(90), loi: '' }] }); await wait(3500);
  nl = (await call('notif:list')).filter((i) => i.active);
  ok(nl.some((i) => i.key.startsWith('grantRep:gA:r1') && /overdue/.test(i.title) && /final report was due 2 days ago/.test(i.body)) && !nl.some((i) => i.key.startsWith('grantRep:gA:r2')), 'an overdue grant report is listed; a submitted one is not');
  ok(nl.some((i) => i.key.startsWith('grantDel:gA:d1') && /Digitize photos/.test(i.body)), 'a deliverable coming due is listed');
  ok(nl.some((i) => i.key.startsWith('grantOpp:oA') && i.refId === 'oA' && /Houston Endowment/.test(i.body)) && !nl.some((i) => i.key.startsWith('grantOpp:oB')), 'a grant-library deadline inside the lead time is listed; a far one is not');
  // 0.9.114: a save made on close is never replaced by an older autosave
  {
    const big = (tag) => ({ app: 'Hestia', tag, data: { contacts: Array.from({ length: 60000 }, (_, i) => ({ id: 'c' + i, first: tag, last: 'x'.repeat(80) })) } });
    const onDisk = () => { try { return JSON.parse(fs.readFileSync(dataFile, 'utf8')).tag; } catch (e) { return 'unreadable'; } };
    call('hestia:save', big('A')); call('hestia:save', big('B')); // one autosave writing, one queued
    const s1 = await call('hestia:saveSync', big('C')); await wait(1500);
    ok(s1 === true && onDisk() === 'C', 'save on close while two autosaves are in progress: the newest data stays (' + onDisk() + ')');
    call('hestia:save', big('D')); await wait(1500);
    ok(onDisk() === 'D', 'a later autosave still saves normally');
    call('hestia:save', big('E')); call('hestia:save', big('F')); // quitting with an autosave writing and one queued
    appOn['before-quit'] && appOn['before-quit']();
    ok(onDisk() === 'F', 'quitting finishes the newest autosave before Hestia closes (' + onDisk() + ')');
    await wait(1500); ok(onDisk() === 'F', '…and the older one still being written does not replace it afterwards');
  }
  // 0.9.114: the vault password is checked on the desktop side, not only in the window
  {
    const vs = require(path.join(root, 'electron/vault/storage.js'));
    try { fs.unlinkSync(path.join(vs.dataFolder(), 'master.json')); } catch {}
    fs.writeFileSync(vs.entriesFile(), '[]'); vs.addEntry({ title: 'Bank', username: 'frontdesk', password: 'hunter2' });
    const id = vs.listEntries()[0].id;
    ok((await call('vault:reveal', { id })).data === 'hunter2', 'with no vault password set, the vault opens as before');
    ok((await call('vault:setMasterPassword', { newPassword: 'open sesame' })).ok, 'setting a vault password works');
    await call('vault:lock');
    const rv = await call('vault:reveal', { id }); const ls = await call('vault:list'); const rm = await call('vault:remove', { id });
    ok(!rv.ok && /locked/.test(rv.error) && !ls.ok && !rm.ok && vs.listEntries().length === 1, 'locked: reveal, list and remove are all refused on the desktop side');
    ok((await call('vault:verifyMasterPassword', { password: 'wrong' })).data === false && !(await call('vault:reveal', { id })).ok, 'a wrong vault password unlocks nothing');
    ok((await call('vault:verifyMasterPassword', { password: 'open sesame' })).data === true && (await call('vault:reveal', { id })).data === 'hunter2', 'the right vault password unlocks it');
    await call('vault:lock'); ok(!(await call('vault:reveal', { id })).ok, 'locking again (leaving the page, app lock) closes it');
    dialogAnswer = 0; const rs = await call('vault:resetMasterPassword');
    ok(!rs.ok && vs.hasMasterPassword() && !(await call('vault:reveal', { id })).ok, '"Forgot password" cancelled in the Windows dialog removes nothing');
    dialogAnswer = 1; ok((await call('vault:resetMasterPassword')).ok && !vs.hasMasterPassword(), 'confirmed in the Windows dialog, the vault password is removed');
  }
  // 0.9.114: a backup's saved passwords can be read on another computer, with the vault password
  {
    const vs = require(path.join(root, 'electron/vault/storage.js'));
    const vdir = vs.dataFolder();
    for (const f of fs.readdirSync(vdir)) fs.unlinkSync(path.join(vdir, f));
    machine = 'A';
    vs.addEntry({ title: 'Bank', username: 'frontdesk', password: 'hunter2' });
    ok(!fs.existsSync(vs.portableFile()), 'with no vault password there is no portable copy (nothing to lock it with)');
    await call('vault:setMasterPassword', { newPassword: 'open sesame' });
    await call('vault:add', { title: 'Grants portal', username: 'jd', password: 'tr0ub4dor' });
    const port = JSON.parse(fs.readFileSync(vs.portableFile(), 'utf8'));
    ok(Object.keys(port.entries).length === 2 && !JSON.stringify(port).includes('hunter2') && !JSON.stringify(port).includes('tr0ub4dor'), 'the portable copy has both passwords, and neither is readable in it');
    await call('vault:lock');
    const ab = await call('hestia:autoBackupNow', 30, null);
    const zn = new AdmZip(ab.path).getEntries().map((e) => e.entryName);
    ok(ab.ok && zn.includes('vault/entries.json') && zn.includes('vault/master.json') && zn.includes('vault/portable.json'), 'a backup carries the vault, its password and the portable copy');
    // another computer: its own keys, its own (empty) vault and its own vault password
    machine = 'B';
    for (const f of fs.readdirSync(vdir)) fs.unlinkSync(path.join(vdir, f));
    await call('vault:setMasterPassword', { newPassword: 'new pc' }); await call('vault:lock');
    const rb = await call('hestia:restoreAutoBackup', path.basename(ab.path));
    const rf = await call('hestia:restoreFiles', rb.token);
    ok(rf.ok && rf.vaultRestored, 'the backup is restored on the other computer');
    const ids = vs.listEntries().map((e) => e.id);
    ok(!(await call('vault:reveal', { id: ids[0] })).ok, 'after the restore the vault is locked');
    ok((await call('vault:verifyMasterPassword', { password: 'new pc' })).data === false, "the other computer's old vault password no longer opens the restored vault");
    ok((await call('vault:verifyMasterPassword', { password: 'open sesame' })).data === true, "the backup's vault password opens it");
    const shown = []; for (const id of ids) shown.push((await call('vault:reveal', { id })).data);
    ok(shown.sort().join(',') === 'hunter2,tr0ub4dor', 'both passwords can be shown on the other computer');
    ok(vs.readEntries().every((e) => Buffer.from(e.secret, 'base64').toString().startsWith('enc:B:')), "they are now stored with the other computer's keys");
    await call('vault:lock'); await call('vault:verifyMasterPassword', { password: 'open sesame' });
    ok((await call('vault:reveal', { id: ids[0] })).ok, 'opening the vault again changes nothing more');
    // changing the vault password makes a new key: the copy opens with the new one only
    await call('vault:setMasterPassword', { newPassword: 'changed', currentPassword: 'open sesame' });
    const p2 = JSON.parse(fs.readFileSync(vs.portableFile(), 'utf8'));
    ok(p2.salt !== port.salt && Object.keys(p2.entries).length === 2, 'a new vault password rewrites the portable copy with a new key');
    dialogAnswer = 1; await call('vault:resetMasterPassword'); dialogAnswer = 0;
    ok(!fs.existsSync(vs.portableFile()), '"Forgot password" removes the portable copy (it opened only with the forgotten password)');
    machine = 'A';
  }
  // 0.9.114: with the data in a shared folder, documents and attachments are shared too
  {
    const loc0 = await call('hestia:getDataLocation');
    const local = (await call('hestia:getDocumentsRoot')).dir;
    fs.mkdirSync(local, { recursive: true }); fs.writeFileSync(path.join(local, 'docshare1.pdf'), 'pdf bytes');
    fs.mkdirSync(path.join(local, '.hestia-text'), { recursive: true }); fs.writeFileSync(path.join(local, '.hestia-text', 'docshare1.pdf.json'), '{"text":"words"}');
    const att = path.join(loc0.dir, 'attachments'); fs.mkdirSync(att, { recursive: true }); fs.writeFileSync(path.join(att, 'att-share.png'), 'png');
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'hshared-'));
    const sw = await call('hestia:setDataFolder', shared, 'copy');
    const root2 = await call('hestia:getDocumentsRoot');
    ok(sw.ok && sw.docsCopied >= 1 && sw.attachmentsCopied >= 1, 'switching to a shared folder copies the documents and attachments too (' + sw.docsCopied + ' documents, ' + sw.attachmentsCopied + ' attachments)');
    ok(root2.dir === path.join(shared, 'documents') && root2.shared && fs.existsSync(path.join(shared, 'documents', 'docshare1.pdf')) && fs.existsSync(path.join(shared, 'documents', '.hestia-text', 'docshare1.pdf.json')) && fs.existsSync(path.join(shared, 'attachments', 'att-share.png')), 'documents (with their read text) now live beside the shared data');
    ok(fs.existsSync(path.join(local, 'docshare1.pdf')), "this computer's own copies are left where they were");
    const ck = await call('hestia:docChecksums', { storedNames: ['docshare1.pdf'] });
    ok(ck.ok && /^[0-9a-f]{64}$/.test(ck.checksums['docshare1.pdf'] || ''), 'the Document Center reads them from the shared folder');
    const back = await call('hestia:setDataFolder', null, 'use');
    ok(back.ok && (await call('hestia:getDocumentsRoot')).dir === local, "going back to this computer's data goes back to its documents");
  }
  // 0.9.114: only Hestia's own page may load in the window
  {
    const nav = (url) => { let stopped = false; wcOn['will-navigate']({ preventDefault: () => { stopped = true; } }, url); return !stopped; };
    const own = require('url').pathToFileURL(path.join(root, 'dist', 'index.html')).href;
    ok(nav(own) && nav(own + '#contacts'), "Hestia's own page may load (also with a #section)");
    ok(!nav('file:///C:/Users/someone/Downloads/page.html') && !nav(require('url').pathToFileURL(path.join(ud, 'x.html')).href), 'any other local file is refused');
    ok(!nav('https://example.org/') && !nav('http://localhost:5173/'), 'web pages (and the dev server, outside dev mode) never load in the window');
  }
  // 0.9.118 (build list 85): after a crash, this computer's own leftover lock is taken over
  {
    const loc = await call('hestia:getDataLocation'); const lp = path.join(loc.dir, 'hestia.lock');
    const me = { host: os.hostname(), user: (() => { try { return os.userInfo().username; } catch { return ''; } })() };
    fs.writeFileSync(lp, JSON.stringify({ ...me, pid: 999999, since: new Date().toISOString(), beat: Date.now() - 20000 }));
    const r1 = await call('hestia:retryLock');
    ok(r1 && r1.readOnly === false && JSON.parse(fs.readFileSync(lp, 'utf8')).pid === process.pid, 'a fresh lock left by this computer and user (old process) is taken over, not read-only');
    fs.writeFileSync(lp, JSON.stringify({ host: 'OTHER-PC', user: me.user, pid: 4242, since: new Date().toISOString(), beat: Date.now() - 20000 }));
    const r2 = await call('hestia:retryLock');
    ok(r2 && r2.readOnly === true && r2.lockedBy && r2.lockedBy.host === 'OTHER-PC', "another computer's fresh lock still makes this copy read-only");
    fs.writeFileSync(lp, JSON.stringify({ host: me.host, user: me.user + '-someone-else', pid: 4243, since: new Date().toISOString(), beat: Date.now() - 20000 }));
    const r3 = await call('hestia:retryLock');
    ok(r3 && r3.readOnly === true, "another Windows user's fresh lock on this computer still makes this copy read-only");
    fs.writeFileSync(lp, JSON.stringify({ host: 'OTHER-PC', user: me.user, pid: 4242, since: new Date().toISOString(), beat: Date.now() - 3 * 60 * 1000 }));
    const r4 = await call('hestia:retryLock');
    ok(r4 && r4.readOnly === false, "another computer's stale lock (over 2 minutes) is taken over");
  }
  console.error = realErr;
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.error = realErr; console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
