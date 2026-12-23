const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Membership page, member cards, in-kind receipts and catalog import review fixes (0.9.91)
const thisYear = new Date().getFullYear();
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }],
  contacts: [
    { id: 'm1', first: 'Ann', last: 'Alive', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: thisYear + '-12-31',
      address: { line1: '12 Main St', city: 'Dickinson', state: 'ND', zip: '58601' } },
    { id: 'm2', first: 'Dee', last: 'Departed', type: 'Individual', tags: ['Member'], family: [], level: 'Family', status: 'active', deceased: true },
    { id: 'm3', first: 'Lou', last: 'Lapsed', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'lapsed' } ],
  payments: [
    { id: 'p1', who: 'Ann Alive', contactId: 'm1', amt: 35, date: thisYear + '-03-01', type: 'Cash', src: 'dues' },
    { id: 'p2', who: 'Ann Alive', contactId: 'm1', amt: 60, date: (thisYear - 1) + '-03-01', type: 'Cash', src: 'dues' } ],
  donations: [{ id: 'd1', contact: 'Ann Alive', contactId: 'm1', anonymous: true, amt: 0, date: thisYear + '-02-02', method: 'In-kind', inkind: true, desc: 'Quilt', fund: 'General', ack: true }],
  catalog: [{ id: 'k1', name: 'Loose item with no code', price: 1, stock: 1, cat: 'Misc' }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const lastDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  // 1. dues revenue is this (fiscal) year's only
  await nav('Fundraising', 'Membership');
  const t = await body();
  ok(new RegExp('Dues revenue \\(' + thisYear + '\\)\\s*\\$35\\.00\\s*1 payment\\b').test(t), 'dues revenue counts only this year (' + (t.match(/Dues revenue[^\n]*\n[^\n]*\n[^\n]*/) || [''])[0].replace(/\n/g, ' | ') + ')');
  // 2. member cards: no card for the deceased or the lapsed
  await p.locator('[role=tab]').filter({ hasText: /^Cards/ }).first().click(); await p.waitForTimeout(300); // Membership has tabs since (after 0.9.116) (79)
  await btnT(/^Print all current/).click(); await p.waitForTimeout(500); // 0.9.99: the cards panel replaced the header button
  let doc = await lastDoc();
  ok(/Ann Alive/.test(doc) && !/Dee Departed/.test(doc) && !/Lou Lapsed/.test(doc), 'cards: living current member only');
  ok(new RegExp('Dec 31, ' + thisYear).test(doc), 'card expiry printed readably');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const close = btnT(/^(Close|✕|×)$/); if (await close.first().isVisible().catch(() => false)) await close.first().click();
  await p.waitForTimeout(300);
  // 3. in-kind receipt names the donor (anonymous only hides public recognition) and prints an address stored as an object
  await nav('Fundraising', 'Giving'); await p.waitForTimeout(300);
  await btnT(/^Reprint receipt$/).first().click(); await p.waitForTimeout(500);
  doc = await lastDoc();
  ok(/Ann Alive/.test(doc), 'in-kind receipt names the donor');
  ok(/12 Main St/.test(doc) && /Dickinson, ND 58601/.test(doc), 'in-kind receipt prints the donor address');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  if (await close.first().isVisible().catch(() => false)) await close.first().click();
  // 4. catalog import: existing product without a code doesn't crash; codes repeated in the file are skipped
  await btnT(/^\W*Settings\s*\d*$/).first().click(); await p.waitForTimeout(500);
  await btnT(/^Import & Export$/).click(); await p.waitForTimeout(300);
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'Shop catalog' }) }).first().selectOption('Shop catalog'); await p.waitForTimeout(300);
  await btnT(/^Import CSV$/).first().click();
  await p.waitForTimeout(300);
  await p.locator('input[type=file]').first().setInputFiles({ name: 'cat.csv', mimeType: 'text/csv', buffer: Buffer.from('code,name,category,price,stock\nA1,Mug,Merch,10,3\na1,Mug again,Merch,11,4\n,Tote,Merch,15,2\n') });
  await p.waitForTimeout(600);
  ok(/1 row repeats an item code/.test(await body()), 'repeated code in the file is reported');
  await btnT(/^Import/).last().click(); await p.waitForTimeout(1300);
  const d = await data(); const codes = d.catalog.map((x) => (x.code || '').toLowerCase());
  ok(d.catalog.length === 3 && codes.filter((c) => c === 'a1').length === 1 && d.catalog.some((x) => x.name === 'Tote' && /^SKU-\d{4}$/.test(x.code)), 'imported once per code, code-less row gets a SKU (' + d.catalog.map((x) => x.name + ':' + x.code).join(', ') + ')');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
