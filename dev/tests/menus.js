const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Build list 54 (after 0.9.116): the menus grouped by job, in both layouts.
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
const seed = (navMode) => ({ app: 'Hestia', version: 1, data: { settings: { navMode, dark: false }, orgInfo: { name: 'Test Society' }, contacts: [] } });
(async () => {
  const b = await chromium.launch();
  // ── side menu ──
  let ctx = await b.newContext({ viewport: { width: 1400, height: 900 } }); await ctx.addInitScript(mock, { seed: seed('side') });
  let p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const heads = (await p.locator('nav [role=group]').evaluateAll((gs) => gs.map((g) => g.getAttribute('aria-label'))));
  ok(JSON.stringify(heads) === JSON.stringify(['Home', 'People', 'Money in', 'Mail & print', 'Museum', 'Office']), 'side menu groups: ' + JSON.stringify(heads));
  for (const item of ['Dashboard', 'Tasks', 'Lists', 'Membership', 'Register', 'New mailing', 'Past mailings', 'Donated objects', 'Reports', 'Document Center', 'Notifications', 'Change history', 'Settings', 'Help']) {
    ok(await p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }).first().isVisible(), 'side menu shows ' + item + ' without opening anything');
  }
  await p.locator('button').filter({ hasText: /^\W*Reports\s*$/ }).first().click(); await p.waitForTimeout(500);
  ok(await p.locator('button').filter({ hasText: /^\W*(Envelopes|Labels|Postcards|Batch email)\s*$/ }).count() === 0, 'the kinds of mailing are on New mailing, not in the menu');
  ok(await p.locator('[data-report-rail] [data-report-group]').count() === 8, 'Reports opens with one list in eight groups');
  await require('./pw').reportCat(p, 'board'); await p.waitForTimeout(400);
  ok(/Board packet/.test(await p.locator('main h2').first().innerText()), 'picking Board packet shows it');
  const repBtn = p.locator('button').filter({ hasText: /^\W*Reports\s*$/ }).first();
  ok(await repBtn.evaluate((el) => getComputedStyle(el).fontWeight >= 600 || el.style.background !== 'transparent'), 'Reports stays highlighted on a report category');
  await ctx.close();

  // ── top menu ──
  ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); await ctx.addInitScript(mock, { seed: seed('top') });
  p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const want = ['Home', 'People', 'Membership', 'Money in', 'Mail & print', 'Museum', 'Reports', 'Office'];
  const boxes = [];
  for (const w of want) { const el = p.locator('button').filter({ hasText: new RegExp('^\\s*' + w.replace('&', '\\&') + '\\W*$') }).first(); ok(await el.count() === 1, 'top menu has ' + w); const bb = await el.boundingBox(); boxes.push(bb); }
  ok(boxes.every((bb, i) => bb && (i === 0 || bb.x > boxes[i - 1].x)), 'top menu entries in order: ' + want.join(' · '));
  ok(boxes.every((bb) => bb && Math.abs(bb.y - boxes[0].y) < 4), 'all eight fit on one line at 1,280 px');
  for (const label of ['Change history', 'Settings', 'Help']) ok(await p.locator(`button[aria-label="${label}"]`).count() === 1, label + ' is an icon at the right');
  ok(await p.locator('button').filter({ hasText: /^\s*(Settings|Help|Change history)\s*$/ }).count() === 0, 'no separate text entries for Settings, Help or Change history');
  await p.locator('button').filter({ hasText: /^\s*Money in\W*$/ }).first().click(); await p.waitForTimeout(300);
  const items = (await p.locator('button').filter({ hasText: /^\W*(Giving|Events|Grants|Register|Shop Catalog)\s*$/ }).allInnerTexts()).map((s) => s.replace(/^\W+/, '').trim());
  ok(JSON.stringify(items) === JSON.stringify(['Giving', 'Events', 'Grants', 'Register', 'Shop Catalog']), 'Money in opens Giving, Events, Grants, Register, Shop Catalog');
  await p.locator('button').filter({ hasText: /^\W*Register\s*$/ }).first().click(); await p.waitForTimeout(400);
  ok(/Register|Point of Sale|Drawer/i.test(await p.locator('h1').first().innerText()), 'and Register opens');
  await p.locator('button[aria-label="Settings"]').click(); await p.waitForTimeout(400);
  ok(/Settings/.test(await p.locator('h1').first().innerText()), 'the Settings icon opens Settings');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
