const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Document Center review fixes (0.9.91)
const contacts = Array.from({ length: 260 }, (_, i) => ({ id: 'c' + i, first: 'P' + i, last: 'Zed' + String(i).padStart(3, '0'), type: 'Individual', tags: [], family: [] }));
contacts.push({ id: 'cA', first: 'Amy', last: 'Aaron', type: 'Individual', tags: [], family: [] });
const SEED = { app: 'Hestia', version: 1, data: { contacts, levels: [],
  docFolders: [{ id: 'f1', name: '2025', parent: null }, { id: 'f2', name: 'Minutes', parent: 'f1' }, { id: 'f3', name: '2026', parent: null }, { id: 'f4', name: 'Minutes', parent: 'f3' }],
  documents: [{ id: 'd1', name: 'Board minutes.pdf', storedName: 'x1.pdf', ext: 'pdf', size: 1000, added: '2026-01-01T00:00:00Z', folderId: 'f4', tags: [], linkRef: { type: 'contact', id: 'c250' } }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.hestia.addDocument = async () => ({ ok: false }); window.hestia.getDocumentsRoot = async () => ({ ok: true, dir: 'C:/docs', isDefault: true });
  window.hestia.deleteDocument = async () => ({ ok: false, error: 'EBUSY: resource busy or locked' }); window.hestia.openDocument = async () => ({ ok: true });
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  await btnT(/^\W*Document Center\s*\d*$/).first().click(); await p.waitForTimeout(600);
  // details: linked contact #250 is shown (list was cut at 200), contacts sorted, folders shown with their path
  await p.locator('button[title^="Details"]').first().click(); await p.waitForTimeout(300);
  const linkSel = p.locator('select').filter({ has: p.locator('option[value="contact:c250"]') });
  ok(await linkSel.count() === 1 && await linkSel.first().inputValue() === 'contact:c250', 'link to the 251st contact is listed and selected');
  const cOpts = await linkSel.first().locator('optgroup[label="Contacts"] option').allInnerTexts();
  ok(cOpts[0] === 'Amy Aaron' && cOpts.length === 261, 'contacts sorted by last name, all listed (' + cOpts.length + ')');
  const fOpts = await p.locator('select').filter({ has: p.locator('option[value="f4"]') }).first().locator('option').allInnerTexts();
  ok(fOpts.includes('2025 / Minutes') && fOpts.includes('2026 / Minutes'), 'same-named sub-folders show their path: ' + JSON.stringify(fOpts));
  await btnT(/^Done$/).click(); await p.waitForTimeout(200);
  // delete whose file can't be removed from disk -> says so
  await p.locator('button[title="Remove"]').first().click(); await p.waitForTimeout(200);
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(500);
  await btnT(/Recently deleted \(1\)$/).click(); await btnT(/^Delete for good$/).click(); await btnT(/^OK$/).last().click(); await p.waitForTimeout(500);
  ok(/couldn't be deleted from this computer \(EBUSY/.test(await body()), 'failed file delete is reported (when it is deleted for good)');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
