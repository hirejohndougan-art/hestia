const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Password Vault review fixes (0.9.91)
const SEED = { app: 'Hestia', version: 1, data: { contacts: [], levels: [] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.__clip = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip = t; }, readText: async () => window.__clip }, configurable: true });
  const mode = localStorage.getItem('vaultMode') || 'error';
  window.api = { openInClient: async () => ({}),
    vaultHasMasterPassword: async () => mode === 'error' ? { ok: false, error: 'disk busy' } : { ok: true, data: true },
    vaultVerifyMasterPassword: async ({ password }) => ({ ok: true, data: password === 'pw1234' }),
    vaultSetMasterPassword: async () => ({ ok: true }), vaultResetMasterPassword: async () => ({ ok: false, error: 'locked file' }),
    vaultList: async () => ({ ok: true, data: [{ id: 'v1', title: 'Bank', username: 'dhs' }] }), vaultReveal: async () => ({ ok: true, data: 's3cret!' }) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.clock.install();
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.clock.runFor(1500);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const go = async () => { const it = btnT(/^\W*Password Vault\s*\d*$/); await it.first().click(); await p.clock.runFor(800); };
  // 1. an error while checking for a vault password keeps it locked (was: "set up a new password")
  await go();
  let t = await body();
  ok(/Vault locked/.test(t) && !/Set up a vault password/.test(t), 'check error -> stays locked');
  // 2. reset failure is reported
  await btnT(/^Forgot your password\?$/).click(); await p.locator('input').last().fill('RESET');
  await btnT(/^Reset password$/).click(); await p.clock.runFor(500);
  ok(/Couldn't reset the vault password: locked file/.test(await body()), 'reset failure is reported');
  await btnT(/^OK$/).first().click().catch(() => {});
  // 3. copy clears the clipboard after 30 s
  await p.evaluate(() => localStorage.setItem('vaultMode', 'ok')); await p.reload(); await p.clock.runFor(1500);
  await go();
  await p.locator('input[type=password]').first().fill('pw1234'); await btnT(/^Unlock$/).click(); await p.clock.runFor(800);
  await btnT(/^COPY$/).first().click(); await p.clock.runFor(300);
  const c1 = await p.evaluate(() => window.__clip);
  ok(c1 === 's3cret!' && /cleared from the clipboard in 30 seconds/.test(await body()), 'password copied');
  await btnT(/^OK$/).first().click().catch(() => {});
  await p.clock.runFor(31000);
  ok((await p.evaluate(() => window.__clip)) === '', 'clipboard cleared after 30 seconds');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
