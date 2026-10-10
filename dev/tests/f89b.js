const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [ { id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: [], family: [] }, { id: 'c2', first: 'Bob', last: 'Beta', type: 'Individual', email: 'bob@x.org', tags: [], family: [] } ],
  levels: [{ name: 'Student', dues: 12, term: '1 year' }, { name: 'Patron', dues: 175, term: '1 year' }], contactTags: ['Member'] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  // Membership page -> Record membership
  await nav('Fundraising', 'Membership');
  const rec = p.locator("button").filter({ hasText: /^\+ Record membership$/ });
  console.log('record buttons:', await rec.allInnerTexts());
  await rec.first().click(); await p.waitForTimeout(500);
  ok(errs.length === 0, 'Record membership opens when no level is named "Individual" ' + JSON.stringify(errs));
  const opts = await p.locator('select').filter({ has: p.locator('option[value="Patron"]') }).first().locator('option').allInnerTexts().catch(() => []);
  ok(opts.some((t) => t.includes('Patron') && t.includes('$175.00')), 'level list uses YOUR levels with prices: ' + JSON.stringify(opts));
  await p.screenshot({ path: 'rm1.png' });
  if (errs.length === 0) {
    await p.locator('select').filter({ has: p.locator('option[value="Patron"]') }).first().selectOption('Patron');
    await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await p.waitForTimeout(200); await p.locator('button:has-text("Ann Alpha")').first().click();
    await p.getByText('Gift membership — someone else is paying').click();
    await p.locator('input[placeholder="Type a name or email…"]').last().fill('Bob'); await p.waitForTimeout(200); await p.locator('button:has-text("Bob Beta")').last().click();
    ok(await p.locator('input[aria-label="Dues amount"]').inputValue() === '175', 'dues prefilled $175 from Patron');
    await p.locator('button').filter({ hasText: /^Record \$175\.00/ }).click(); await p.waitForTimeout(1500);
    const d = await data();
    const pay = (d.payments || []).find((x) => x.src === 'dues');
    ok(pay && pay.who === 'Bob Beta' && pay.contact === 'c2' && pay.forContact === 'c1' && pay.amt === 175, 'gift payment under giver, linked to member: ' + JSON.stringify(pay));
    const ann = d.contacts.find((c) => c.id === 'c1');
    ok(ann.level === 'Patron' && ann.giftedBy && ann.giftedBy.contactId === 'c2', 'member record notes the giver');
  }
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
