// dev/tests/review3-lib.js — what the review3-*.js tests share (lane 3 of the 2026-12-22 code review).
// Not a test itself. suite(name, checks): each check is [what, options, async (tools) => {…}] and gets
// its own fresh copy of the app, so one failure can't hide another.
//   options: { data (the saved data), at (a fixed "now", Central time), bridge (extra desktop functions, as source text) }
//   R3_ONLY=<words> runs only the checks whose name has those words.
const path = require('path'); const fs = require('fs'); const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('./pw');
const root = path.resolve(__dirname, '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };

// src/lib modules (they're ES modules) bundled for Node: libs().print.letterBodyPlainText(…)
let bundled = null;
function libs() {
  if (bundled) return bundled;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r3-')); const out = path.join(dir, 'libs.cjs'); const entry = path.join(dir, 'entry.js');
  const names = ['print', 'letters', 'calendar', 'grantlib', 'format', 'wording'];
  fs.writeFileSync(entry, names.map((n) => `export * as ${n} from ${JSON.stringify(path.join(root, 'src/lib', n + '.js'))};`).join('\n'));
  execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', '--loader:.woff2=dataurl', '--loader:.webp=dataurl', '--outfile=' + out, '--log-level=error'], { cwd: root });
  bundled = require(out); return bundled;
}

const mock = (opts) => {
  const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.__mail = [];
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => ({ ok: true, dir: 'C:/docs', isDefault: true }) };
  window.api = { openInClient: async (m) => { window.__mail.push(m); return { ok: true }; }, vaultList: async () => [], vaultHasMasterPassword: async () => false };
  if (opts.bridge) Object.assign(window.hestia, (0, eval)('(' + opts.bridge + ')'));
};

async function suite(name, checks) {
  const only = String(process.env.R3_ONLY || '').toLowerCase(); let b = null;
  for (const [what, opts, fn] of checks) {
    if (only && !what.toLowerCase().includes(only)) continue;
    if (!opts) { try { await fn({ ok, libs, root, chromium }); } catch (e) { ok(false, `${what}: ${String(e && e.message || e).slice(0, 300)}`); } continue; }
    if (!b) b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 }, timezoneId: 'America/Chicago', acceptDownloads: true });
    await ctx.addInitScript(mock, { seed: { app: 'Hestia', version: 1, data: { contacts: [], levels: [], ...opts.data } }, bridge: opts.bridge || '' });
    const p = await ctx.newPage(); p.setDefaultTimeout(5000);
    if (opts.at) await p.clock.setFixedTime(new Date(opts.at));
    const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
    const btn = (re) => p.locator('button').filter({ hasText: re });
    const t = { p, ok, errs, btn, libs, ctx,
      wait: (ms) => p.waitForTimeout(ms),
      body: () => p.locator('body').innerText(),
      nav: async (item) => { await require('./pw').go(p, item); await p.waitForTimeout(300); },
      who: (w) => require('./pw').who(p, w),
      saved: async () => { await p.waitForTimeout(1500); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); },
      // what the print preview is showing (fonts left out)
      printed: async () => { await p.waitForTimeout(600); return ((await p.evaluate(() => { const f = document.querySelector('iframe[title="print preview"]'); return f ? f.getAttribute('srcdoc') : ''; })) || '').replace(/@font-face\{[^}]*\}/g, ''); },
      pick: async (q, label) => { await p.locator('input[placeholder="Type a name or email…"]').first().fill(q); await p.waitForTimeout(250); await p.locator(`button:has-text("${label}")`).first().click(); await p.waitForTimeout(300); },
      choose: async (value) => { await p.locator('select').filter({ has: p.locator(`option[value="${value}"]`) }).first().selectOption(value); await p.waitForTimeout(300); } };
    try { await p.goto('file://' + (process.env.HESTIA_TEST_HTML || path.join(__dirname, 'test.html'))); await p.waitForTimeout(1100); await fn(t); }
    catch (e) { ok(false, `${what}: ${String(e && e.message || e).split('\n')[0].slice(0, 300)}${errs.length ? ' | page error: ' + errs[0] : ''}`); }
    await ctx.close();
  }
  if (b) await b.close();
  console.log(`${name}: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
module.exports = { suite };
