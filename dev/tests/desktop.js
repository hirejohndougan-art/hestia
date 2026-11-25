const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Desktop bridge review fixes (0.9.91): unreadable data file, failed autosave, two-step restore, committee weekday
const SEED = { app: 'Hestia', version: 1, data: { contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', tags: [], family: [] }],
  committees: [{ id: 'k1', name: 'Programs', memberIds: [], reminders: [{ id: 'r1', title: 'Programs meeting', frequency: 'weekly', dayOfWeek: '2', nextDate: '2099-10-15', time: '18:00', enabled: true }] }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.__log = []; const log = (x) => window.__log.push(x);
  window.hestia = { isDesktop: true, load: async () => opts.readError ? { readError: { file: 'C:\\data\\hestia-data.json', error: 'Unexpected end of JSON input', copy: 'C:\\data\\hestia-data.unreadable.json' } } : JSON.parse(localStorage.getItem(KEY)),
    save: async (d) => { log('save'); localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { log('saveSync'); localStorage.setItem(KEY, JSON.stringify(d)); return true; },
    getBuildInfo: async () => ({}), getIconDataURL: async () => null, appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '',
    listBackups: async () => [{ name: 'auto-1.zip', time: Date.now() - 864e5 }],
    autoBackupNow: async () => { log('safetyBackup'); return { ok: true, time: Date.now() }; },
    backupStatus: async () => ({}),
    restore: async () => { log('readFile'); return { ok: true, token: 't1', docs: 3, hasVault: true, data: { app: 'Hestia', version: 1, data: { contacts: [{ id: 'z1', first: 'Zed', last: 'Zulu', tags: [], family: [] }] } } }; },
    restoreAutoBackup: async () => { log('readAuto'); return { ok: true, token: 't2', docs: 0, hasVault: true, data: { app: 'Hestia', version: 1, data: { contacts: [], committees: opts.seed.data.committees } } }; }, // a restore replaces committees too (0.9.114), so the backup carries the one step 5 opens
    restoreFiles: async (t) => { log('files:' + t); return { ok: true, docsRestored: 3, vaultRestored: true }; },
    replaceDataFromBackup: async (n) => { log('replace:' + n); return { ok: false, error: 'test stop' }; },
    onSaveStatus: (cb) => { window.__saveStatus = cb; return () => {}; } };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const open = async (o) => { const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED, ...o });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.__errs = []; p.on('pageerror', (e) => p.__errs.push(e.message.slice(0, 200)));
    await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300); return p; };
  const btnT = (p, re) => p.locator('button').filter({ hasText: re });
  const logOf = (p) => p.evaluate(() => window.__log);
  // 1. unreadable data file: recovery screen, nothing saved
  let p = await open({ readError: true });
  let t = await p.locator('body').innerText();
  ok(/can’t read its data file/.test(t) && /hestia-data\.unreadable\.json/.test(t), 'unreadable data file: recovery screen with the kept copy');
  await p.waitForTimeout(1200);
  ok(!(await logOf(p)).includes('save'), 'nothing is autosaved over it');
  await btnT(p, /^Use this backup$/).first().click(); await btnT(p, /^OK$/).first().click(); await p.waitForTimeout(300);
  ok((await logOf(p)).includes('replace:auto-1.zip'), 'an automatic backup can be put in its place');
  // 2. failed autosave shows a banner; a good save clears it
  p = await open({});
  await p.evaluate(() => window.__saveStatus({ ok: false, error: 'EACCES: permission denied' })); await p.waitForTimeout(200);
  ok(/Your changes aren’t being saved/.test(await p.locator('body').innerText()), 'failed autosave: banner shown');
  await p.evaluate(() => window.__saveStatus({ ok: true })); await p.waitForTimeout(200);
  ok(!/Your changes aren’t being saved/.test(await p.locator('body').innerText()), 'banner clears after a good save');
  // 3. restore from a file: documents + vault written only after confirm, after the safety backup
  await btnT(p, /^\W*Settings\s*\d*$/).first().click(); await p.waitForTimeout(400);
  await btnT(p, /^Backup & Restore$/).click(); await p.waitForTimeout(400);
  await btnT(p, /Restore from (a )?backup|Choose backup|Restore from file/i).first().click(); await p.waitForTimeout(400);
  t = await p.locator('body').innerText();
  ok(/Password vault\s*included — replaces this computer’s vault/.test(t) && /Document files\s*3/.test(t), 'preview says the vault and 3 documents are in it');
  await btnT(p, /^Cancel$/).first().click(); await p.waitForTimeout(300);
  ok(!(await logOf(p)).some((x) => x.startsWith('files:')), 'cancelled: no documents or vault written');
  await btnT(p, /Restore from (a )?backup|Choose backup|Restore from file/i).first().click(); await p.waitForTimeout(400);
  await btnT(p, /^Replace and restore$/).click(); await p.waitForTimeout(800);
  let lg = await logOf(p);
  ok(lg.indexOf('safetyBackup') >= 0 && lg.indexOf('files:t1') > lg.indexOf('safetyBackup'), 'confirmed: safety backup first, then documents + vault (' + lg.join(',') + ')');
  // 4. restore an automatic backup: read before the safety backup (which may prune it)
  await p.evaluate(() => { window.__log.length = 0; });
  await p.locator('tr').filter({ hasText: 'auto-1.zip' }).locator('button', { hasText: 'Restore' }).click().catch(async () => { await btnT(p, /^Restore$/).first().click(); });
  await btnT(p, /^OK$/).first().click(); await p.waitForTimeout(800);
  lg = await logOf(p);
  ok(lg.indexOf('readAuto') >= 0 && lg.indexOf('readAuto') < lg.indexOf('safetyBackup') && lg.indexOf('files:t2') > lg.indexOf('safetyBackup'), 'automatic backup: read, safety backup, then files (' + lg.join(',') + ')');
  ok(/password vault was restored/.test(await p.locator('body').innerText()), 'says the vault was restored');
  // 5. committee reminder weekday follows the date
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const it = p.locator('button').filter({ hasText: /^\W*Committees\s*\d*$/ }); if (!(await it.first().isVisible().catch(() => false))) await grp('People'); await it.first().click(); await p.waitForTimeout(600);
  await p.locator('text=Programs').first().click(); await p.waitForTimeout(500);
  t = await p.locator('body').innerText();
  ok(/Weekly \(Thu\)/.test(t), 'reminder shows the weekday of its next date, not the stored one (' + ((t.match(/Weekly \(\w+\)/) || [''])[0]) + ')');
  ok(p.__errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(p.__errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
