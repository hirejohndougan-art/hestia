// dev/tests/review1-choices.js — John's choices of 2026-12-22: saves wait for the disk, the idle lock
// keeps a half-typed form, Change history has a size limit, a party is one entry per person.
const fs = require('fs'); const { chromium, open } = require('./review1-browser'); const { restart } = require('./pw'); const { start, wait, wrap, firstId, reporter } = require('./review1-harness');
const t = reporter();
(async () => {
  // 1. on the disk before the new file takes the old one's place
  const h = start(); const ev = []; const o = { f: fs.fsync, fs: fs.fsyncSync, r: fs.rename, rs: fs.renameSync };
  await h.call('hestia:load');
  const data = (p) => /hestia-data/.test(String(p));
  fs.fsync = (fd, cb) => { ev.push('sync'); return o.f(fd, cb); }; fs.fsyncSync = (fd) => { ev.push('sync'); return o.fs(fd); };
  fs.rename = (a, b, cb) => { if (data(b)) ev.push('swap'); return o.r(a, b, cb); }; fs.renameSync = (a, b) => { if (data(b)) ev.push('swap'); return o.rs(a, b); };
  await h.call('hestia:save', wrap([{ id: 'a' }])); await wait(300); const auto = ev.join(); ev.length = 0;
  h.saveOnClose(wrap([{ id: 'b' }])); const close = ev.join(); Object.assign(fs, { fsync: o.f, fsyncSync: o.fs, rename: o.r, renameSync: o.rs });
  t.ok(auto === 'sync,swap' && firstId(h.dataFile) === 'b', 'an autosave is on the disk before it replaces the data file (' + auto + ')');
  t.ok(close === 'sync,swap', 'so is the save on close (' + close + ')');

  const b = await chromium.launch();
  // 2. the lock keeps the form, but not an open vault
  let p = await open(b, { seed: { contacts: [], orgInfo: { name: 'T' } }, extra: () => { window.hestia.appLockStatus = async () => ({ enabled: true }); window.hestia.appLockVerify = async (x) => ({ ok: x === 'secret1' });
    window.api.vaultHasMasterPassword = async () => ({ ok: true, data: true }); window.api.vaultVerifyMasterPassword = async () => ({ ok: true, data: true }); window.api.vaultList = async () => ({ ok: true, data: [{ id: 'v', title: 'Bank' }] }); window.api.vaultReveal = async () => ({ ok: true, data: 'hunter2' }); } });
  const unlock = async () => { await p.locator('input[aria-label="Password"]').fill('secret1'); await p.btn(/^Unlock$/).click(); await p.waitForTimeout(400); };
  t.ok(await p.locator('main').count() === 0, 'nothing is loaded behind the lock when Hestia starts'); await unlock();
  await p.nav('Tasks'); await p.btn(/New task/).first().click(); await p.waitForTimeout(300);
  const box = p.locator('main input[type=text], main input:not([type])').last(); await box.fill('Half-typed'); 
  await p.evaluate(() => window.__fire('lockNow')); await p.waitForTimeout(300);
  t.ok(/Hestia is locked/.test(await p.text()) && !/Tasks/.test(await p.text()) && !(await p.locator('main').isVisible()), 'locked: the page is hidden');
  await p.locator('body').press('Control+k'); await unlock();
  t.ok(await p.evaluate(() => [...document.querySelectorAll('main input')].some((x) => x.value === 'Half-typed')), 'unlocked: the half-typed form is still there');
  await restart(p); await p.waitForTimeout(1200); await unlock();
  await p.nav('Password Vault'); await p.locator('main input[type=password]').fill('x'); await p.btn(/^Unlock$/).click(); await p.waitForTimeout(300); await p.btn(/^SHOW$/).click(); await p.waitForTimeout(200);
  await p.evaluate(() => window.__fire('lockNow')); await p.waitForTimeout(300);
  t.ok(!(await p.content()).includes('hunter2'), 'a shown vault password is gone when Hestia locks'); await unlock();
  t.ok(/Vault locked/.test(await p.text()), 'and the vault asks for its password again');
  await p.context().close();
  // 3. history limit
  const rec = (i) => ({ id: 'n' + i, first: 'P' + i, last: 'x'.repeat(60000) }); const old = Array.from({ length: 400 }, (_, i) => ({ id: 'g' + i, at: new Date(Date.now() - i * 1000).toISOString(), by: 'you', label: 'edit ' + i, changes: [{ key: 'contacts', id: 'n' + i, name: 'P' + i, before: null, after: rec(i) }] }));
  const mk = `() => { const real = window.hestia.load; let first = null; const save = (d) => { window.__saved = d; return Promise.resolve(true); }; window.hestia.save = save; window.hestia.saveSync = save; window.hestia.saveOnClose = (d) => { window.__saved = d; return true; };
    window.hestia.load = async () => { const d = await real(); const x = 'x'.repeat(60000); d.data.changeLog = Array.from({ length: 400 }, (_, i) => ({ id: 'g' + i, at: new Date(Date.now() - i * 1000).toISOString(), by: 'you', label: 'edit ' + i, changes: [{ key: 'contacts', id: 'n' + i, name: 'P' + i, before: null, after: { id: 'n' + i, first: 'P' + i, last: x } }] })); return d; }; }`;
  p = await open(b, { seed: { contacts: [], orgInfo: { name: 'T' } }, extra: mk });
  await p.nav('Settings'); await p.locator('input[aria-label="EIN / Tax ID"]').fill('1'); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => { const l = window.__saved.data.changeLog; return { n: l.length, size: JSON.stringify(l).length, first: !!l[1].changes[0].after, last: l[l.length - 1], }; });
  t.ok(r.size < 21e6 && r.n >= 400, 'Change history stays under about 20 MB, with every change still listed (' + (r.size / 1e6).toFixed(1) + ' MB, ' + r.n + ' entries)');
  t.ok(r.first && !r.last.changes[0].after && r.last.changes[0].big && r.last.changes[0].name === 'P399', 'the newest can be undone; the oldest keep only what they were');
  await p.context().close();
  // 4. a party
  p = await open(b, { seed: { contacts: [{ id: 'c1', first: 'Jane', last: 'Smith', type: 'Individual', tags: [], family: [] }], events: [{ id: 'e1', name: 'Gala', date: '2027-01-05', ticket: 40, capacity: 3, regs: [], waitlist: [] }] } });
  let a = await p.claude('register_for_event', { eventId: 'e1', contactId: 'c1', count: 2, paid: true, method: 'Check' }); let d = await p.data();
  const e = () => d.events[0]; const pays = () => d.payments.filter((x) => x.src === 'event');
  t.ok(e().regs.map((x) => x.name).join('|') === 'Jane Smith|Guest of Jane Smith' && e().regs[0].contactId === 'c1' && !e().regs[1].contactId, 'a party of two is two entries (' + e().regs.map((x) => x.name).join(', ') + ')');
  t.ok(pays().length === 2 && pays().every((x) => x.amt === 40 && x.contact === 'c1') && new Set(pays().map((x) => x.regId)).size === 2 && /80\.00/.test(JSON.stringify(a)), 'with two $40 tickets paid by Jane');
  a = await p.claude('register_for_event', { eventId: 'e1', name: 'Bob Jones', count: 3, paid: true }); d = await p.data();
  t.ok(e().regs.length === 3 && e().waitlist.map((x) => x.name).join('|') === 'Guest of Bob Jones|Guest 2 of Bob Jones' && pays().length === 3, 'a party too big for the room fills the last place; the rest wait, unpaid');
  await b.close(); t.end();
})().catch((x) => { console.log('CRASH ' + x.stack.slice(0, 600)); process.exit(1); });
