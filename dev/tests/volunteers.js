const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Volunteers review fixes (0.9.91)
const Y = String(new Date().getFullYear());
const SEED = { app: 'Hestia', version: 1, data: { levels: [],
  contacts: [
    { id: 'v1', first: 'Vera', last: 'Vol', type: 'Individual', tags: ['Volunteer'], family: [], vol: { status: 'Active' } },
    { id: 'v2', first: 'Dan', last: 'Gone', type: 'Individual', tags: ['Volunteer'], family: [], deceased: true, vol: { status: 'Active' } } ],
  volHours: [{ id: 'h1', volId: 'v1', date: Y + '-01-05', hours: 3 }, { id: 'h2', volId: 'v1', date: Y + '-02-05', hours: 2 }],
  shifts: [{ id: 's1', date: '2099-01-01', start: '09:00', end: '12:00', role: 'Docent', slots: 2, signups: ['v1'] }, { id: 's0', date: '2001-01-01', start: '09:00', end: '12:00', role: 'Docent', slots: 2, signups: ['v1'] }] } };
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
  await nav('People', 'Volunteers');
  ok(!/Dan Gone/.test(await body()), 'deceased volunteer not on the roster');
  // hours: delete asks; zero hours refused
  await btnT(/^Hours$/).click(); await p.waitForTimeout(300);
  await p.locator('tr').filter({ hasText: '3.0' }).locator('button', { hasText: 'Delete' }).first().click(); await p.waitForTimeout(300);
  const asked = /Delete 3\.0 hours on/.test(await body());
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(800);
  ok(asked && (await data()).volHours.length === 2, 'hours delete asks first');
  await btnT(/^\+ Log hours$/).click(); await p.waitForTimeout(200);
  await p.locator('select').filter({ has: p.locator('option[value="v1"]') }).first().selectOption('v1');
  await p.locator('label', { hasText: /^Hours$/ }).locator('xpath=..').locator('input').fill('0');
  await btnT(/^Save$/).click(); await p.waitForTimeout(300);
  ok(/greater than zero/.test(await body()) && (await data()).volHours.length === 2, 'zero hours refused');
  await btnT(/^OK$/).first().click().catch(() => {}); await btnT(/^Cancel$/).first().click().catch(() => {});
  // remove from volunteers keeps past hours and past shifts; drops the upcoming shift
  await btnT(/^Roster$/).click(); await p.waitForTimeout(200);
  await p.locator('tr.hrow').filter({ hasText: 'Vera Vol' }).click(); await p.waitForTimeout(300);
  await btnT(/Remove from volunteers/).click(); await p.waitForTimeout(300);
  const msg = /Their past hours stay in your reports/.test(await body());
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(1000);
  const d = await data();
  ok(msg && d.volHours.length === 2, 'removing a volunteer keeps their past hours');
  ok(d.shifts.find((s) => s.id === 's1').signups.length === 0 && d.shifts.find((s) => s.id === 's0').signups.length === 1, 'upcoming shift sign-up dropped, past one kept');
  // reports still name them
  await nav('Reports', 'Volunteer hours');
  ok(/Vera Vol/.test(await body()) && !/Unknown/.test(await body()), 'hours report still names a former volunteer');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
