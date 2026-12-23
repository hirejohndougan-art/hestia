const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.91: Undo / Redo (button, Ctrl+Z / Ctrl+Y, the short Undo note) and prorated dues with the renewal-date setting
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 36, term: '1 year' }, { name: 'Two-year', dues: 60, term: '2 years' }], contactTags: ['Member'],
  contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'due', renews: '2030-03-15' },
    { id: 'c2', first: 'Ned', last: 'New', type: 'Individual', tags: [], family: [] }],
  events: [{ id: 'e1', name: 'Storm Lecture', date: '2030-05-01', time: '', location: '', capacity: 0, ticket: 0, notes: '', regs: [], waitlist: [], expenses: [] }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1500);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  // 1. delete → note with Undo → undo brings it back (and out of Recently deleted)
  ok(await btnT(/^↶ Undo$/).first().isDisabled(), 'nothing to undo at start-up');
  await nav('Fundraising', 'Events');
  await p.locator('.hrow').filter({ hasText: 'Storm Lecture' }).first().click(); await p.waitForTimeout(400);
  await btnT(/^Delete$/).first().click(); await p.waitForTimeout(300); await btnT(/^OK$/).first().click(); await p.waitForTimeout(1300);
  let d = await data();
  ok(d.events.length === 0 && d.deletedBin.length === 1, 'event deleted');
  ok(/Saved: deleting event Storm Lecture/.test(await body()), 'note says what was saved, with Undo');
  await p.locator('[role=status] button', { hasText: 'Undo' }).click(); await p.waitForTimeout(1300);
  d = await data();
  ok(d.events.length === 1 && d.events[0].name === 'Storm Lecture' && d.deletedBin.length === 0, 'Undo puts the event back and takes it out of Recently deleted');
  ok(/Undid: deleting event Storm Lecture/.test(await body()), 'note says what was undone');
  // 2. Ctrl+Y redoes, Ctrl+Z undoes again (keyboard, focus not in a text box)
  await p.locator('body').click({ position: { x: 700, y: 900 } }).catch(() => {});
  await p.keyboard.press('Control+y'); await p.waitForTimeout(1300);
  d = await data(); ok(d.events.length === 0, 'Ctrl+Y redoes the delete');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(1300);
  d = await data(); ok(d.events.length === 1, 'Ctrl+Z undoes it again');
  // 3. typing in a box: Ctrl+Z is left to the box (no app undo)
  await nav('Fundraising', 'Events');
  await p.locator('.hrow').filter({ hasText: 'Storm Lecture' }).first().click(); await p.waitForTimeout(400);
  await btnT(/^Edit$/).first().click(); await p.waitForTimeout(300);
  const nameBox = p.locator('input[value="Storm Lecture"]').first(); await nameBox.click(); await p.keyboard.press('Control+z'); await p.waitForTimeout(800);
  d = await data(); ok(d.events.length === 1, 'Ctrl+Z inside a text box doesn\'t undo app changes');
  await btnT(/^Cancel$/).first().click().catch(() => {}); await p.waitForTimeout(300);
  // 4. prorated dues: everyone renews on Jan 1
  await btnT(/^\W*Settings\s*\d*$/).first().click(); await p.waitForTimeout(400);
  await btnT(/^Membership Levels$/).click(); await p.waitForTimeout(300);
  await p.getByText('Everyone renews on the same date').click(); await p.waitForTimeout(300);
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'September' }) }).last().selectOption('January'); await p.waitForTimeout(200);
  await p.locator('select').filter({ has: p.locator('option[value="31"]') }).last().selectOption('1'); await p.waitForTimeout(900);
  d = await data();
  ok(d.orgInfo.renewalMode === 'shared' && d.orgInfo.renewalMonth === 1 && d.orgInfo.renewalDay === 1, 'setting saved (shared, January 1)');
  const nextJan = `${Number(today.slice(0, 4)) + 1}-01-01`;
  const monthsLeft = Math.max(1, Math.round((new Date(nextJan + 'T00:00') - new Date(today + 'T00:00')) / 864e5 / 30.44));
  const pro = Math.round(36 / 12 * monthsLeft * 100) / 100;
  ok(new RegExp('Example: a Individual membership paid today renews').test(await body()), 'settings shows a worked example');
  await nav('Fundraising', 'Membership');
  await btnT(/^\+ Record membership$/).first().click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ned'); await p.waitForTimeout(200); await p.locator('button:has-text("Ned New")').first().click(); await p.waitForTimeout(300);
  let t = await body();
  ok(new RegExp(`prorated for ${monthsLeft} months?: \\$${pro.toFixed(2)}`).test(t), `new member offered prorated dues ($${pro.toFixed(2)} for ${monthsLeft} months)`);
  await btnT(/^Use prorated amount$/).click(); await p.waitForTimeout(200);
  await btnT(/^Record \$/).first().click(); await p.waitForTimeout(1300);
  d = await data();
  const ned = d.contacts.find((c) => c.id === 'c2'); const np = (d.payments || []).find((x) => x.contact === 'c2');
  ok(ned.renews === nextJan && np && Math.abs(np.amt - pro) < 0.001, `renews on the shared date (${ned.renews}) and paid the prorated amount (${np && np.amt})`);
  // 5. renewal of an existing member defaults to the next shared date after their current one (early renewal keeps their time)
  await btnT(/^Done$/).first().click(); await p.waitForTimeout(300);
  await p.locator('[role=tab]').filter({ hasText: /^Members/ }).first().click(); await p.waitForTimeout(300); // Membership has tabs since (after 0.9.116) (79)
  await p.locator('tr').filter({ hasText: 'Ann Alpha' }).locator('button', { hasText: 'Open' }).first().click(); await p.waitForTimeout(500);
  await btnT(/^(Renew now|Mark dues paid)$/).first().click(); await p.waitForTimeout(300);
  const rv = await p.locator('input[type=date]').evaluateAll((els) => els.map((e) => e.value));
  ok(rv.includes('2031-01-01'), 'early renewal (current 2030-03-15) defaults to the next shared date after it: 2031-01-01 (' + rv.join(',') + ')');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 1500)); process.exit(1); });
