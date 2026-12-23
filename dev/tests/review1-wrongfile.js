// dev/tests/review1-wrongfile.js — "Restore from backup" refuses a file that isn't a Hestia backup
// (it used to offer to replace everything with nothing), and does nothing while Hestia is read-only.
const fs = require('fs'); const path = require('path');
const { chromium, open } = require('./review1-browser'); const { start, wrap, reporter } = require('./review1-harness');
const t = reporter(); const h = start(); const AdmZip = require('adm-zip');
const file = (n, x) => { const p = path.join(h.ud, n); fs.writeFileSync(p, x); return p; };
(async () => {
  fs.writeFileSync(h.dataFile, JSON.stringify(wrap([{ id: 'now' }]))); await h.call('hestia:load');
  const pick = async (p) => { h.openPick = p; return h.call('hestia:restore'); };
  let r = await pick(file('package.json', JSON.stringify({ name: 'something', version: '1' })));
  t.ok(!r.ok && /isn.t a Hestia backup/.test(r.error || ''), 'some other .json file is refused');
  r = await pick(file('null.json', 'null')); t.ok(!r.ok && /isn.t a Hestia backup/.test(r.error || ''), 'an empty one too');
  r = await pick(file('list.json', '[1,2]')); t.ok(!r.ok, 'and a list');
  r = await pick(file('old.json', JSON.stringify({ contacts: [{ id: 'a' }] }))); t.ok(r.ok && r.data.contacts.length === 1, 'an old plain backup still opens');
  r = await pick(file('good.json', JSON.stringify(wrap([{ id: 'a' }])))); t.ok(r.ok, 'a current one too');
  // read-only: another computer has the data
  const z = new AdmZip(); z.addFile('hestia-data.json', Buffer.from(JSON.stringify(wrap([{ id: 'b' }])))); z.addFile('documents/d1.txt', Buffer.from('old text')); z.addFile('vault/entries.json', Buffer.from('[]'));
  const zp = path.join(h.ud, 'b.zip'); z.writeZip(zp); r = await pick(zp);
  fs.writeFileSync(path.join(h.ud, 'hestia.lock'), JSON.stringify({ host: 'FRONT-DESK', user: 'x', pid: 5, beat: Date.now() })); await h.call('hestia:retryLock');
  const f = await h.call('hestia:restoreFiles', r.token);
  t.ok(!f.ok && !fs.existsSync(path.join(h.ud, 'documents', 'd1.txt')), 'read-only: the documents and vault in a backup are not written either');

  const b = await chromium.launch();
  const p = await open(b, { seed: { contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', tags: [], family: [] }] }, extra: () => { window.__ro = true; window.hestia.autoBackupNow = async () => { window.__log.push('backup'); return { ok: true, time: Date.now() }; }; window.hestia.restore = async () => ({ ok: true, token: 't', docs: 0, data: { data: { contacts: [] } } }); window.hestia.restoreFiles = async () => { window.__log.push('files'); return { ok: true }; }; } });
  await p.nav('Settings'); await p.btn(/^Backup & Restore$/).click(); await p.waitForTimeout(300); await p.btn(/^Choose backup file/).click(); await p.waitForTimeout(400);
  await p.btn(/^Replace and restore$/).click(); await p.waitForTimeout(700);
  t.ok(/read-only/i.test(await p.text()) && !(await p.evaluate(() => window.__log)).includes('files'), 'the window says it is read-only and restores nothing');
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
