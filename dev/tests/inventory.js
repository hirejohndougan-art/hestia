const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Supplies & Equipment + Visitor Log review fixes (0.9.91)
const SEED = { app: 'Hestia', version: 1, data: { contacts: [], levels: [],
  inventory: [
    { id: 'i1', name: 'Projector <HD>', cat: 'Equipment', location: 'Hall', qty: 2, value: '150', acquired: '2026-01-02', source: 'Purchased', receipt: false },
    { id: 'i2', name: 'Donated piano', cat: 'Donated', qty: 1, value: 800, acquired: '2026-02-02', source: 'Donated', vendor: 'Ann', receipt: false } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  await btnT(/^\W*Supplies and Equipment\s*\d*$/).first().click(); await p.waitForTimeout(600);
  let t = await body();
  ok(/\$1,?100\.00/.test(t), 'total value correct (2 × 150 + 800 = $1,100)');
  ok(await btnT(/^Donated$/).count() === 1, 'donated items get their own category button');
  await p.locator('button.tile').filter({ hasText: 'Donated piano' }).click(); await p.waitForTimeout(300);
  await btnT(/^Edit$/).click(); await p.waitForTimeout(300);
  const catVal = await p.locator('select').filter({ has: p.locator('option[value="Furniture"]') }).first().inputValue();
  ok(catVal === 'Donated', 'edit form keeps category "Donated" (showed "Equipment"): ' + catVal);
  await btnT(/^Cancel$/).click(); await p.waitForTimeout(300);
  await btnT(/^Remove this item$/).click(); await p.waitForTimeout(300);
  const asked = /Remove “Donated piano” from Supplies and Equipment\?/.test(await body());
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(900);
  ok(asked && (await data()).inventory.length === 2, 'remove asks first; Cancel keeps the item');
  await btnT(/^Print$/).click(); await p.waitForTimeout(600);
  const docs = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || ''));
  const tag = docs.find((h) => /Donated piano/.test(h)) || '';
  ok(tag && !/undefined/.test(tag), 'printed tag has no "undefined" for missing fields');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // visitor log: double-count warning
  await nav('Museum', 'Visitor Log');
  const fld = (lbl) => p.locator('label', { hasText: lbl }).locator('xpath=..').locator('input').first();
  await fld('Children').fill('25'); await fld('Group size').fill('25');
  await btnT(/^Add 50 visitors$/).click(); await p.waitForTimeout(300);
  ok(/counted twice/.test(await body()), 'visitor log warns when a group may be counted twice');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(800);
  ok(((await data()).visitorLog || []).length === 0, 'Cancel records nothing');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
