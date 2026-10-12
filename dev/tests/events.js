const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Events line-by-line review fixes (0.9.91)
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [{ id: 'c1', first: 'Ann', last: 'Smith & <b>Sons</b>', type: 'Individual', tags: [], family: [], addr1: '1 Main St', city: 'Dickinson', province: 'TX', zip: '77539' }],
  events: [{ id: 'e1', name: 'Storm Lecture', date: '2030-05-01', time: '', location: '', capacity: 0, ticket: 10, notes: '', regs: [{ id: 'r1', name: 'Ann Smith', contactId: 'c1', attended: false, paid: 10, method: 'Cash' }], waitlist: [], expenses: [{ id: 'x1', desc: 'Chairs', amount: 40 }] }] } };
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
  // 1. postcards escape names/addresses and include a state stored as "province"
  await nav('Correspondence', 'Postcards');
  await btnT(/^Print 1 postcard$/).click(); await p.waitForTimeout(700);
  const docs = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || ''));
  const pc = docs.find((h) => /pc-addr/.test(h)) || '';
  ok(/Smith &amp; &lt;b&gt;Sons&lt;\/b&gt;/.test(pc) && /Dickinson, TX 77539/.test(pc), 'postcard address is escaped and has the state');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // 2. removing a paid registration asks and warns the payment stays
  await nav('Fundraising', 'Events');
  await p.locator('.hrow').filter({ hasText: 'Storm Lecture' }).first().click(); await p.waitForTimeout(400);
  await p.locator('div').filter({ hasText: /^Ann Smith/ }).locator('xpath=..').locator('button', { hasText: 'Remove' }).first().click(); await p.waitForTimeout(300);
  const warn = /Remove Ann Smith's registration\? Their \$10\.00 ticket payment stays in income/.test(await body());
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(900);
  ok(warn && (await data()).events[0].regs.length === 1, 'remove registration asks first, warns about the payment, Cancel keeps it');
  // 3. expense remove asks
  await p.locator('div').filter({ hasText: /^Chairs/ }).locator('button', { hasText: 'Remove' }).first().click(); await p.waitForTimeout(300);
  const askedExp = /Remove the expense “Chairs”/.test(await body());
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(900);
  ok(askedExp && (await data()).events[0].expenses.length === 1, 'expense remove asks first');
  // 4. delete the event -> Recently deleted -> restore
  await btnT(/^Delete$/).first().click(); await p.waitForTimeout(300);
  const delMsg = /Delete “Storm Lecture” with its 1 registration\? The 1 ticket payment already recorded stays in income/.test(await body());
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(1000);
  let d = await data();
  ok(delMsg && d.events.length === 0 && (d.deletedBin || []).some((e) => e.kind === 'event' && e.record.id === 'e1'), 'event can be deleted, goes to Recently deleted');
  await nav('Settings', 'Settings');
  await btnT(/^Recently deleted$/).first().click(); await p.waitForTimeout(400);
  await btnT(/^Events \(1\)$/).first().click(); await p.waitForTimeout(200);
  await btnT(/^Restore$/).first().click(); await p.waitForTimeout(1000);
  d = await data();
  ok(d.events.length === 1 && d.events[0].regs.length === 1 && !(d.deletedBin || []).length, 'event restored with its registrations');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
