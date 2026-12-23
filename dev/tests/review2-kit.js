// dev/tests/review2-kit.js — shared by the review2-*.js tests (code review of 2026-12-22, lane 2).
// Not a suite of its own; run by itself it only checks that it loads.
//   lib()      -> the real src/lib modules, by file name
//   app(seed)  -> Hestia in a browser on made-up data: { p, data, nav, tab, body, errs, close }
// HESTIA_TEST_PAGE / HESTIA_TEST_SRC point the tests at another build, to prove a test fails without its fix.
const { execFileSync } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = path.resolve(__dirname, '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const done = () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(0); };
const crash = (e) => { console.log('CRASH', String((e && e.stack) || e).slice(0, 500)); process.exit(1); };
const iso = (days, from) => { const d = from ? new Date(from + 'T00:00:00') : new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function lib() {
  const src = path.join(process.env.HESTIA_TEST_SRC || root, 'src/lib');
  const mods = fs.readdirSync(src).filter((f) => /\.js$/.test(f));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hreview2-')); const entry = path.join(dir, 'e.js'), out = path.join(dir, 'o.cjs');
  fs.writeFileSync(entry, mods.map((m, i) => `import * as m${i} from ${JSON.stringify(path.join(src, m))};`).join('\n') + `\nmodule.exports = {${mods.map((m, i) => `${JSON.stringify(m.replace(/\.js$/, ''))}: m${i}`).join(',')}};\n`);
  execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', '--outfile=' + out, '--loader:.woff2=file', '--log-level=error'], { cwd: root });
  const { JSDOM } = require(path.join(root, 'node_modules/jsdom')); global.window = new JSDOM('<!doctype html><body></body>').window;
  const m = require(out); fs.rmSync(dir, { recursive: true, force: true }); return m;
}
const mock = (opts) => { if (window.top !== window) return; const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
async function app(data, { timezoneId, at } = {}) {
  const { chromium } = require('./pw');
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 }, ...(timezoneId ? { timezoneId } : {}) });
  await ctx.addInitScript(mock, { seed: { app: 'Hestia', version: 1, data } });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  if (at) await p.clock.install({ time: new Date(at) });
  await p.goto('file://' + (process.env.HESTIA_TEST_PAGE || path.join(__dirname, 'test.html'))); await p.waitForTimeout(1300);
  const nav = async (item) => { await p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&()]/g, '\\$&') + '\\s*\\d*$') }).first().click(); await p.waitForTimeout(500); };
  return { p, errs, nav, close: () => b.close(),
    data: async () => { await p.waitForTimeout(1200); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); },
    body: () => p.locator('body').innerText(),
    tab: async (name) => { await p.locator('[role=tab]').filter({ hasText: new RegExp('^' + name) }).first().click(); await p.waitForTimeout(350); },
    report: async (cat, id) => { await nav('Reports'); await p.locator(`[data-report-cat=${cat}]`).click(); await p.waitForTimeout(300); if (id) { await p.locator(`[data-report=${id}]`).click(); await p.waitForTimeout(400); } },
    openContact: async (name) => { await nav('Contacts'); if (await p.locator('input[placeholder^="Search name, nickname"]').count() === 0) await nav('Contacts'); await p.locator('input[placeholder^="Search name, nickname"]').fill(name); await p.waitForTimeout(250); await p.locator('tr.hrow').first().click(); await p.waitForTimeout(400); } };
}
module.exports = { ok, done, crash, iso, lib, app };
if (require.main === module) { ok(typeof lib === 'function' && typeof app === 'function', 'review2-kit loads (helpers, not a suite)'); }
