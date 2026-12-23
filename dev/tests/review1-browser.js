// dev/tests/review1-browser.js — not a test: opens the built page with a mocked desktop for the review1 browser tests.
const { chromium } = require('./pw'); const path = require('path');
const mock = ({ seed, extra }) => {
  const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(seed));
  window.__log = []; window.__subs = {}; const sub = (n) => (cb) => { (window.__subs[n] = window.__subs[n] || []).push(cb); return () => { window.__subs[n] = window.__subs[n].filter((x) => x !== cb); }; };
  window.__fire = (n, p) => (window.__subs[n] || []).forEach((cb) => cb(p));
  const put = (d) => localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)),
    save: async (d) => { window.__log.push('save'); put(d); return true; }, saveSync: async (d) => { window.__log.push('saveSync'); put(d); return true; }, saveOnClose: (d) => { window.__log.push('saveOnClose'); put(d); localStorage.setItem('closed', '1'); return true; },
    getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({ ok: true, time: Date.now() }), backupStatus: async () => ({}),
    getDataLocation: async () => ({ dir: 'C:/data', shared: false, readOnly: !!window.__ro }), appLockStatus: async () => ({ enabled: false }),
    notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], getDocumentsRoot: async () => '',
    onSaveStatus: sub('saveStatus'), onLockLost: sub('lockLost'), onLockNow: sub('lockNow'), onClaudeCall: sub('claude'), claudeReply: (id, p) => { window.__replies = window.__replies || {}; window.__replies[id] = p; } };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }), vaultLock: async () => { window.__log.push('vaultLock'); return { ok: true, data: true }; } };
  if (extra) (0, eval)('(' + extra + ')')();
};
async function open(b, { seed, extra, viewport } = {}) {
  const ctx = await b.newContext({ viewport: viewport || { width: 1400, height: 950 } });
  await ctx.addInitScript(mock, { seed: { app: 'Hestia', version: 1, data: seed || { contacts: [] } }, extra: extra ? extra.toString() : null });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + path.resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  p.btn = (re) => p.locator('button').filter({ hasText: re });
  p.data = async (ms = 1300) => { await p.waitForTimeout(ms); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); };
  p.text = () => p.locator('body').innerText();
  p.nav = async (label) => { await p.btn(new RegExp('^\\W*' + label + '\\s*\\d*$')).first().click(); await p.waitForTimeout(400); };
  p.claude = (tool, args) => p.evaluate(async ([tool, args]) => { const id = 'k' + Math.random(); window.__fire('claude', { callId: id, tool, args }); for (let i = 0; i < 400; i++) { if (window.__replies && window.__replies[id]) return window.__replies[id]; await new Promise((r) => setTimeout(r, 20)); } return { error: 'timeout' }; }, [tool, args || {}]);
  return p;
}
module.exports = { chromium, open };
