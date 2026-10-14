const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Settings review fixes (0.9.91)
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Family', dues: 60, term: '1 year' }, { name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [{ id: 'm1', first: 'Fay', last: 'Fam', type: 'Individual', tags: ['Member'], family: [], level: 'Family', status: 'active' }],
  customFields: [{ id: 'cf1', label: 'Shirt size', type: 'select', options: ['S', 'M'] }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.__backups = 0; window.hestia.autoBackupNow = async () => { window.__backups++; return { ok: true, time: Date.now() }; };
  window.hestia.restoreAutoBackup = async () => ({ ok: true, data: { app: 'Hestia', version: 1, data: { contacts: [], levels: [] } } });
  window.hestia.listBackups = async () => [{ name: 'auto-1.json', time: Date.now() - 864e5, kind: 'daily' }, { name: 'milestone-2026-09-20T00-00-00.zip', time: Date.now() - 20 * 864e5, kind: 'milestone' }];
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  await btnT(/^\W*Settings\s*\d*$/).first().click(); await p.waitForTimeout(500);
  // 1. renaming a level moves its members
  await btnT(/^Membership Levels$/).click(); await p.waitForTimeout(300);
  const nm = p.locator('table input').first(); await nm.click(); await nm.fill(''); await nm.pressSequentially('Individual Plus'); await nm.press('Tab'); await p.waitForTimeout(1300);
  let d = await data();
  ok(d.levels.some((l) => l.name === 'Individual Plus') && d.contacts[0].level === 'Individual Plus', 'typed rename (passing through an existing name): member moves with it (' + d.contacts[0].level + ')');
  // 2. rename onto an existing level name is refused
  const nm2 = p.locator('table input').first(); await nm2.click(); await nm2.fill('Individual'); await nm2.press('Tab'); await p.waitForTimeout(300);
  ok(/already a level named/.test(await body()), 'rename onto another level\'s name refused');
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(900);
  d = await data();
  ok(d.contacts[0].level === 'Individual Plus' && d.levels.some((l) => l.name === 'Individual Plus'), 'duplicate name put back; member not merged into the other level');
  // 3. removing a level asks and says who is on it
  await p.locator('tr').filter({ has: p.locator('input[value="Individual Plus"]') }).locator('button', { hasText: 'Remove' }).click(); await p.waitForTimeout(300);
  ok(/1 member is on it/.test(await body()), 'remove level asks and counts its members');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  // 4. custom field delete asks
  await btnT(/^Custom Fields$/).click(); await p.waitForTimeout(300);
  await p.locator('div').filter({ hasText: /^Shirt size/ }).locator('button', { hasText: 'Delete' }).first().click(); await p.waitForTimeout(300);
  ok(/Delete the custom field “Shirt size”/.test(await body()), 'custom field delete asks first');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  // 5. restore saves the current data first
  await btnT(/^Backup & Restore$/).click(); await p.waitForTimeout(500);
  ok(/Daily backups are kept for 30 days/.test(await body()) && /kept for 2 years/.test(await body()) && !/Keep last/.test(await body()), 'backup panel states the 30-day / 2-year rule (no "keep last" box)');
  ok(/Milestone/.test(await p.locator('tr').filter({ hasText: 'milestone-2026-09-20' }).innerText()) && /Daily/.test(await p.locator('tr').filter({ hasText: 'auto-1.json' }).innerText()), 'backup list labels daily and milestone backups');
  await p.locator('tr').filter({ hasText: 'auto-1.json' }).locator('button', { hasText: 'Restore' }).click(); await p.waitForTimeout(300);
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(800);
  ok(await p.evaluate(() => window.__backups) === 1, 'a backup of the current data is made before restoring');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
