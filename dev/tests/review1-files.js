// dev/tests/review1-files.js — copies that fail part-way: the second backup folder never gets half a
// backup that looks finished; moving the documents folder never leaves documents behind; and a
// backup isn't put over a data file another computer has open.
const fs = require('fs'); const path = require('path'); const os = require('os');
const { start, wrap, firstId, reporter } = require('./review1-harness');
const t = reporter(); const h = start(); const only = process.argv[2];
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), 'r1-' + n + '-'));
(async () => {
  fs.writeFileSync(h.dataFile, JSON.stringify(wrap([{ id: 'now' }]))); await h.call('hestia:load');
  if (!only || only === 'offsite') { // the USB drive fills up (or is pulled out) half-way
    const usb = tmp('usb'); const real = fs.promises.copyFile;
    fs.promises.copyFile = async (a, b) => { fs.writeFileSync(b, fs.readFileSync(a).subarray(0, 40)); throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
    const r = await h.call('hestia:autoBackupNow', 30, usb); fs.promises.copyFile = real;
    t.ok(r.ok && r.offsite && !r.offsite.ok, 'the failed copy to the second folder is reported');
    t.ok(!fs.readdirSync(usb).some((f) => /\.zip$/.test(f)), 'and no half backup is left there looking like a good one (' + fs.readdirSync(usb).join(', ') + ')');
    await new Promise((r2) => setTimeout(r2, 1100));
    const r3 = await h.call('hestia:autoBackupNow', 30, usb);
    t.ok(r3.offsite.ok && fs.readdirSync(usb).filter((f) => /^auto-.*\.zip$/.test(f)).length === 1 && !fs.readdirSync(usb).some((f) => /part$/.test(f)), 'the next copy works as before');
  }
  if (!only || only === 'docs') { // one document is locked by another program
    const docs = path.join(h.ud, 'documents'); fs.mkdirSync(docs, { recursive: true }); for (const n of ['a.txt', 'b.txt', 'c.txt']) fs.writeFileSync(path.join(docs, n), n);
    const to = tmp('docs'); h.openPick = to; const real = fs.copyFileSync;
    fs.copyFileSync = (a, b, ...x) => { if (/b\.txt$/.test(a)) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }); return real(a, b, ...x); };
    const r = await h.call('hestia:chooseDocumentsRoot'); fs.copyFileSync = real;
    const root = (await h.call('hestia:getDocumentsRoot')).dir;
    t.ok(['a.txt', 'b.txt', 'c.txt'].every((n) => fs.existsSync(path.join(root, n))), 'every document is still in the folder Hestia uses (' + fs.readdirSync(root).filter((f) => /txt$/.test(f)).join(', ') + ')');
    t.ok(!r.ok && /b\.txt/.test(r.error || ''), 'and the move is refused, naming the file: ' + (r.error || JSON.stringify(r)));
    const r2 = await h.call('hestia:chooseDocumentsRoot'); const root2 = (await h.call('hestia:getDocumentsRoot')).dir;
    t.ok(r2.ok && r2.moved === 3 && root2 === to && ['a.txt', 'b.txt', 'c.txt'].every((n) => fs.existsSync(path.join(to, n)) && !fs.existsSync(path.join(docs, n))), 'once it is free the move works');
  }
  if (!only || only === 'replace') {
    await h.call('hestia:autoBackupNow', 30, null); const name = (await h.call('hestia:listBackups')).find((x) => x.kind === 'daily').name;
    fs.writeFileSync(h.dataFile, '{"half'); const lock = path.join(h.ud, 'hestia.lock');
    fs.writeFileSync(lock, JSON.stringify({ host: 'FRONT-DESK', user: 'x', pid: 5, beat: Date.now() }));
    const l = await h.call('hestia:load'); t.ok(!!l.readError, 'the file reads as damaged (the other computer is copying it, say)');
    const r = await h.call('hestia:replaceDataFromBackup', name);
    t.ok(!r.ok && /FRONT-DESK/.test(r.error || '') && fs.readFileSync(h.dataFile, 'utf8') === '{"half', 'a backup is not put over it while the other computer has it open');
    fs.unlinkSync(lock); const r2 = await h.call('hestia:replaceDataFromBackup', name);
    t.ok(r2.ok && firstId(h.dataFile) === 'now', 'and works once it is closed there');
  }
  t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
