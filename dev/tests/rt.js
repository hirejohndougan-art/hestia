const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [ { id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: ['Member'], family: [], level: 'Patron', status: 'active' }, { id: 'c2', first: 'Bob', last: 'Beta', type: 'Individual', email: 'bob@x.org', tags: [], family: [] } ],
  levels: [{ name: 'Student', dues: 12, term: '1 year' }, { name: 'Patron', dues: 175, term: '1 year' }], contactTags: ['Member'], orgInfo: { name: 'Testville Society', addr1: '1 Main', city: 'Dickinson', state: 'TX', zip: '77539' } } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  const dialogs = []; p.on('dialog', async (d) => { dialogs.push(d.message().slice(0, 80)); await d.dismiss(); });
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  // 1. LEVELS (shared level list) reaches the contact editor: its Level dropdown lists YOUR levels with prices
  await nav('People', 'Contacts');
  await p.getByText('Ann Alpha').first().click(); await p.waitForTimeout(400);
  await p.locator('button').filter({ hasText: /^\s*(✏️\s*)?Edit\s*$/ }).first().click(); await p.waitForTimeout(400);
  const opts = await p.locator('select').filter({ has: p.locator('option[value="Patron"]') }).first().locator('option').allInnerTexts().catch(() => []);
  ok(opts.some((t) => t.includes('Patron') && t.includes('$175.00')) && !opts.some((t) => /not a configured level/.test(t)), 'contact editor level list = saved levels: ' + JSON.stringify(opts));
  // 2. appAlert is the in-app dialog, not a native alert: blank the name and save
  for (const ph of ['First', 'Last']) { const f = p.locator(`input[placeholder="${ph}"]`); if (await f.count()) await f.first().fill(''); }
  const inputs = p.locator('input'); const n = await inputs.count();
  for (let i = 0; i < n; i++) { const v = await inputs.nth(i).inputValue().catch(() => null); if (v === 'Ann' || v === 'Alpha') await inputs.nth(i).fill(''); }
  await p.getByText('Save contact').click(); await p.waitForTimeout(500);
  const body = await p.locator('body').innerText();
  ok(/Enter a first name, last name, or organization before saving/.test(body) && dialogs.length === 0, 'missing-name warning shows in the app (native dialogs: ' + JSON.stringify(dialogs) + ')');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  const okBtn = p.locator('button').filter({ hasText: /^OK$/ }); if (await okBtn.count()) await okBtn.first().click();
  await p.waitForTimeout(200);
  // 3. print preview handler + ORG_NAME: Visitor Log -> Print summary opens the in-app preview with the org name
  const cancel = p.locator('button').filter({ hasText: /^Cancel$/ }); if (await cancel.count()) { await cancel.first().click(); await p.waitForTimeout(300); }
  await nav('Museum', 'Visitor Log');
  await p.locator('button').filter({ hasText: /^Print summary$/ }).first().click(); await p.waitForTimeout(700);
  const docs = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || (f.contentDocument && f.contentDocument.documentElement.outerHTML) || ''));
  if (process.env.DBG) { console.log(docs.map((d) => d.slice(0, 300))); await p.screenshot({ path: '/tmp/claude-0/rt.png' }); }
  const prev = docs.find((h) => /pp-page/.test(h) && /Museum visitors/.test(h)) || '';
  ok(!!prev, 'Print summary opens the in-app print preview (' + docs.length + ' frames)');
  ok(/Testville Society/.test(prev), 'printout carries the organization name');
  const real = errs.filter((e) => !/document is sandboxed/.test(e)); // print-preview iframe is sandboxed on purpose
  ok(real.length === 0, 'no errors ' + JSON.stringify(real));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
