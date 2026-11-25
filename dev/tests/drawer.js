const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.114: an open cash drawer survives closing Hestia; deleted default thank-you templates stay deleted.
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }], contacts: [{ id: 'c1', first: 'Ann', last: 'Smith', type: 'Individual', tags: [], family: [] }], donations: [],
  letterTemplates: [], catalog: [{ id: 's1', name: 'Mug', price: 10, stock: 5, category: 'Gifts' }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed)); const noop = async () => ({});
  window.hestia = new Proxy({ isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; },
    appLockStatus: async () => ({ enabled: false }), listBackups: async () => [], notifList: async () => [], getIconDataURL: async () => null },
    { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('on') ? (() => () => {}) : noop)) });
  window.api = new Proxy({}, { get: () => async () => ({ ok: true, data: [] }) }); };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1500);
  const go = async (grp, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$', 'i') }); if (!(await it.first().isVisible().catch(() => false))) { await p.locator('button').filter({ hasText: new RegExp('^\\W*' + grp + '\\W*$', 'i') }).first().click(); await p.waitForTimeout(200); } await it.first().click(); await p.waitForTimeout(600); };
  const saved = async () => JSON.parse(await p.evaluate(() => localStorage.getItem('hx'))).data;
  // templates: added on the first start, then gone for good once deleted
  await p.waitForTimeout(1200);
  ok((await saved()).letterTemplates.length === 2, 'the two default thank-you templates are added on the first start');
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('hx')); d.data.letterTemplates = []; localStorage.setItem('hx', JSON.stringify(d)); });
  await p.reload(); await p.waitForTimeout(2500);
  ok((await saved()).letterTemplates.length === 0, 'deleted, they stay deleted after a restart');
  // the drawer
  await go('STORE', 'Register');
  await p.locator('input[placeholder="0.00"]').first().fill('150'); await p.waitForTimeout(200);
  await p.locator('button').filter({ hasText: /Open drawer/ }).first().click(); await p.waitForTimeout(2000);
  const d1 = (await saved()).drawer;
  ok(d1 && d1.till === 150 && Array.isArray(d1.sales), 'opening the drawer saves it, with its $150 opening till');
  await p.reload(); await p.waitForTimeout(2500); await go('STORE', 'Register');
  let stillOpen = false; for (let i = 0; i < 20 && !stillOpen; i++) { stillOpen = !/Open the drawer/.test(await p.locator('body').innerText()); if (!stillOpen) await p.waitForTimeout(250); }
  ok(stillOpen, 'after a restart the drawer is still open');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
