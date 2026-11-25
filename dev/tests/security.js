const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.114: markup in a letter template or the organization's details can't run inside Hestia.
// Before, a template body with <img onerror=…> ran as soon as someone clicked Edit or looked at a
// preview, with full use of the window's desktop bridge (it read a Password Vault login).
const TRAP = '<img src="x" onerror="window.__ran = (window.__ran || 0) + 1"><a href="javascript:window.__ran=99">link</a>';
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [{ id: 'c1', first: 'Ann', last: 'Smith', type: 'Individual', email: 'a@x.org', tags: ['Donor'], family: [], addr1: '1 Main St', city: 'Dickinson', state: 'TX', zip: '77539' }],
  donations: [],
  orgInfo: { name: 'Society & Museum <img src="y" onerror="window.__ran = 50">', city: 'Dickinson', state: 'TX' },
  letterheads: [{ id: 'lh1', name: 'Main', showName: true, showAddress: true, logoAlign: 'center' }],
  letterTemplates: [{ id: 't1', name: 'Thanks', kind: 'letter', headerId: 'lh1', body: '<p>Dear {first_name}, <b>thank you</b>.</p><table border="1"><tr><td>cell</td></tr></table>' }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed)); const noop = async () => ({});
  window.hestia = new Proxy({ isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; },
    appLockStatus: async () => ({ enabled: false }), listBackups: async () => [], notifList: async () => [], getIconDataURL: async () => null,
    onClaudeCall: (cb) => { window.__claude = cb; return () => {}; }, claudeReply: (id, payload) => { (window.__replies = window.__replies || {})[id] = payload; } },
    { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('on') ? (() => () => {}) : noop)) });
  window.api = { openInClient: noop, vaultHasMasterPassword: async () => ({ ok: true, data: false }), vaultList: async () => ({ ok: true, data: [] }) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const ran = () => p.evaluate(() => window.__ran || 0);
  // 1. Claude (or an import) changes the template body to carry the trap
  const reply = await p.evaluate(async (body) => { window.__claude({ callId: 'k1', tool: 'update_record', args: { collection: 'letter_templates', id: 't1', changes: { body }, request: 'tidy the letter' } }); for (let i = 0; i < 60 && !(window.__replies || {}).k1; i++) await new Promise((r) => setTimeout(r, 100)); return (window.__replies || {}).k1; }, '<p>Dear {first_name}, <b>thank you</b>.</p><table border="1"><tr><td>cell</td></tr></table>' + TRAP);
  ok(reply && reply.result, 'the changed template was saved (the test reaches the trap)');
  await nav('Correspondence', 'Letters');
  // 2. the letterhead preview: the organization name is shown as text
  await btnT(/^Headers/).first().click(); await p.waitForTimeout(500);
  const t = await p.locator('body').innerText();
  ok(/Society & Museum <img src="y"/.test(t), 'markup in the organization name shows as text in the letterhead preview');
  ok((await ran()) === 0, 'nothing ran from the organization name');
  // 3. open the template in the editor
  await btnT(/^Letter templates/).first().click(); await p.waitForTimeout(400);
  await btnT(/^Edit$/).first().click(); await p.waitForTimeout(1200);
  ok((await ran()) === 0, 'nothing ran when the template was opened in the editor');
  const ed = await p.evaluate(() => ({ b: !!document.querySelector('.lbody b'), table: !!document.querySelector('.lbody table'), img: !!document.querySelector('.lbody img[src="x"]'), handler: !!document.querySelector('[onerror]'), js: !!document.querySelector('a[href^="javascript"]') }));
  ok(ed.b && ed.table && ed.img, 'the template still shows its formatting, table and picture');
  ok(!ed.handler && !ed.js, 'the onerror handler and the javascript: link were removed');
  // 4. the merged-letter preview (Generate)
  await p.reload(); await p.waitForTimeout(1300);
  await nav('Correspondence', 'Letters');
  await btnT(/^Generate$/).first().click(); await p.waitForTimeout(800);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await p.waitForTimeout(500);
  await btnT(/Ann Smith/).first().click();
  for (let i = 0; i < 24 && !/Dear Ann, thank you/.test(await p.locator('body').innerText()); i++) await p.waitForTimeout(250); // the preview fills in
  ok(/Dear Ann, thank you/.test(await p.locator('body').innerText()) && (await p.evaluate(() => !!document.querySelector('.letter-page img[src="x"]'))), 'the merged letter preview is shown, picture included');
  ok((await ran()) === 0, 'nothing ran in the letter preview');
  ok(!(await p.evaluate(() => !!document.querySelector('[onerror]'))), 'no event handler anywhere in the page');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
