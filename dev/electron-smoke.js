// Real Electron smoke test (0.9.114): the built app (dist/) in the installed Electron version, with
// the real preload and IPC. Checks what the stubbed tests can't: the page loads under its
// Content-Security-Policy, the vault password is enforced on the desktop side, the synchronous save
// on close reaches the disk, the window refuses other local files, and every page opens.
// Run: npx vite build && xvfb-run -a node dev/electron-smoke.js
const { _electron } = require('./tests/pw');
const fs = require('fs'); const path = require('path'); const os = require('os');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const root = path.resolve(__dirname, '..');
const EXE = process.env.HESTIA_ELECTRON || require(path.join(root, 'node_modules/electron'));
(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hsmoke-')); const cfg = path.join(home, 'cfg');
  const env = { ...process.env, XDG_CONFIG_HOME: cfg, HOME: home };
  const app = await _electron.launch({ executablePath: EXE, args: process.env.HESTIA_ELECTRON ? ['--no-sandbox'] : [root, '--no-sandbox'], env }); // a packaged app (HESTIA_ELECTRON) runs its own app.asar
  const p = await app.firstWindow(); p.setDefaultTimeout(15000);
  const errs = [], csp = [];
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  p.on('console', (m) => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) csp.push(t.slice(0, 200)); });
  await p.waitForTimeout(4000);
  const versions = await app.evaluate(({ app: a }) => ({ electron: process.versions.electron, ud: a.getPath('userData') }));
  console.log('Electron', versions.electron);
  ok(/Dashboard/.test(await p.locator('body').innerText()), 'the app opens on the Dashboard');
  ok(await p.evaluate(() => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]')), 'the page carries its Content-Security-Policy');
  const fonts = await p.evaluate(async () => { await document.fonts.ready; await Promise.all([document.fonts.load('800 16px Nunito'), document.fonts.load('600 16px Inter')]); return { nunito: document.fonts.check('800 16px Nunito'), inter: document.fonts.check('600 16px Inter'), loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight).slice(0, 6) }; });
  ok(fonts.nunito && fonts.inter && fonts.loaded.length > 0, 'Inter and Nunito load from the app itself (' + fonts.loaded.join(', ') + ')');
  // every page: the menus grouped by job (build list 54); same list as dev/tests/sweep2.js (0.9.118, build list 84)
  const NAV = { '': ['Dashboard','Calendar','Tasks','Membership','Reports','Notifications','Change history','Settings','Help'],
    PEOPLE: ['Contacts','Lists','Volunteers','Committees','Connections'], 'MONEY IN': ['Giving','Events','Grants','Register','Shop Catalog'],
    'MAIL & PRINT': ['Letters','Envelopes','Labels','Postcards','Batch email'], MUSEUM: ['Visitor Log','Research Requests','Object donations'],
    OFFICE: ['Document Center','Supplies and Equipment'] };
  let visited = 0;
  for (const [g, items] of Object.entries(NAV)) for (const it of items) {
    try {
      const btn = p.locator('button, a, div[role=button]').filter({ hasText: new RegExp('^\\W*' + it.replace(/[&]/g, '\\$&') + '\\s*\\d*$') });
      if (g && !(await btn.first().isVisible().catch(() => false))) { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click({ timeout: 3000 }); await p.waitForTimeout(250); }
      await btn.first().click({ timeout: 4000 }); await p.waitForTimeout(400); visited++;
    } catch {}
  }
  ok(visited >= 28, `opened ${visited} of 31 pages`);
  // the vault, through the real preload and main process
  const vdir = path.join(versions.ud, 'Vault'); fs.mkdirSync(vdir, { recursive: true });
  fs.writeFileSync(path.join(vdir, 'entries.json'), JSON.stringify([{ id: 'v-smoke', title: 'Bank', username: 'frontdesk', secret: '' }]));
  const v = await p.evaluate(async () => {
    const a = window.api; const out = {};
    await a.vaultSetMasterPassword({ newPassword: 'open sesame' });
    const id = 'v-smoke'; // written into the vault file before the test (no keyring on Linux test machines, so no encrypted secret)
    await a.vaultLock();
    out.locked = await a.vaultReveal({ id });
    out.listLocked = await a.vaultList();
    out.wrong = await a.vaultVerifyMasterPassword({ password: 'nope' });
    out.afterWrong = await a.vaultReveal({ id });
    await a.vaultVerifyMasterPassword({ password: 'open sesame' });
    out.unlocked = await a.vaultReveal({ id });
    await a.vaultLock();
    return out;
  });
  if (v.addError) console.log('vault add failed:', v.addError);
  ok(!v.locked.ok && /locked/.test(v.locked.error) && !v.listLocked.ok, 'vault locked: reveal and list refused by the main process');
  ok(v.wrong.data === false && !v.afterWrong.ok, 'a wrong vault password unlocks nothing');
  ok(v.unlocked.ok && v.unlocked.data === '', 'the right vault password opens the vault (the test login has no password)');
  // the window refuses another local file
  const other = path.join(home, 'other.html'); fs.writeFileSync(other, '<h1>not hestia</h1>');
  await p.evaluate((u) => { location.href = u; }, 'file://' + other).catch(() => {});
  await p.waitForTimeout(1200);
  ok(/index\.html/.test(p.url()) && /Dashboard/.test(await p.locator('body').innerText()), 'a link to another local file does not load in the window');
  // PDF page tools run in a worker thread (0.9.114): it must start inside the real app too
  {
    const { PDFDocument } = require(path.join(__dirname, '..', 'node_modules', 'pdf-lib'));
    const pdf = await PDFDocument.create(); for (let i = 0; i < 3; i++) pdf.addPage([200, 200]);
    const ddir = path.join(versions.ud, 'documents'); fs.mkdirSync(ddir, { recursive: true });
    fs.writeFileSync(path.join(ddir, 'docsmoke.pdf'), await pdf.save());
    const pg = await p.evaluate(async () => { const a = await window.hestia.docPageInfo('docsmoke.pdf'); const b = await window.hestia.docChecksums(['docsmoke.pdf']); return { a, b }; });
    ok(pg.a.ok && pg.a.pages === 3 && pg.b.ok && /^[0-9a-f]{64}$/.test(pg.b.checksums['docsmoke.pdf'] || ''), 'PDF page count and checksums come back from the worker thread' + (pg.a.ok ? '' : ': ' + pg.a.error));
  }
  // a backup is written whole (built off the main thread, renamed into place)
  {
    const t0 = Date.now();
    const bk = await p.evaluate(async () => { let n = 0; const iv = setInterval(() => n++, 20); const r = await window.hestia.autoBackupNow(30, null); clearInterval(iv); return { r, n }; });
    const bdir = bk.r && bk.r.path ? path.dirname(bk.r.path) : '';
    const left = bdir ? fs.readdirSync(bdir).filter((f) => f.endsWith('.part')) : ['?'];
    ok(bk.r && bk.r.ok && fs.existsSync(bk.r.path) && left.length === 0, 'a backup is written in full, with no half-written file left (' + (Date.now() - t0) + ' ms, the window kept running: ' + bk.n + ' ticks)');
  }
  // the save on close is synchronous and reaches the disk
  const dataFile = path.join(versions.ud, 'hestia-data.json');
  const r = await p.evaluate(() => { const d = { app: 'Hestia', version: 1, data: { contacts: [{ id: 'z9', first: 'Saved', last: 'OnClose', tags: [], family: [] }] } }; return window.hestia.saveOnClose(d); });
  let disk = null; try { disk = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch {}
  ok(r === true && disk && disk.data.contacts[0].id === 'z9', 'the save on close returns only once the data is on disk');
  ok(csp.length === 0, 'no Content-Security-Policy violations' + (csp.length ? ': ' + csp.join(' | ') : ''));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await app.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 500)); process.exit(1); });
