const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Notifications page + bell (0.9.93). A fake main process keeps the list in the page
// (window.__n) and implements list / snooze / dismiss / restore / markSeen / clearAll.
const seed = (navMode) => ({ app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [{ id: 'c1', first: 'Rita', last: 'Renew', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active' }],
  settings: { navMode } } });
const mock = (opts) => { const KEY = 'hx'; localStorage.setItem(KEY, JSON.stringify(opts.seed));
  const H = 3600e3; const now = Date.now();
  window.__n = { items: [
    { key: 'renewSoon:c1:2026-11-01', kind: 'renewSoon', title: 'Membership renewal coming up', body: 'Rita Renew — renews in 12 days', page: 'contacts', refId: 'c1', addedAt: now - 2 * H, seen: false },
    { key: 'task:t1:2026-10-15', kind: 'task', title: 'Task due', body: 'Order brochures — in 1 days', page: 'tasks', refId: 't1', addedAt: now - 30 * H, seen: true },
    { key: 'sys:backupFail:2026-10-14', kind: 'system', notice: 'backupFail', system: true, title: 'Automatic backup failed', body: 'Disk full.', page: 'settings', refId: 'backup', addedAt: now - H, seen: false },
    { key: 'docExp:d1:2026-10-01', kind: 'document', title: 'Document past review date', body: 'Insurance policy', page: 'documents', refId: 'd1', addedAt: now - 90 * H, seen: true },
  ], dismissed: { 'docExp:d1:2026-10-01': true }, snoozed: {}, calls: [] };
  const N = window.__n; const upd = []; const fire = () => upd.forEach((f) => f());
  const list = () => N.items.map((it) => ({ ...it, dismissed: !!N.dismissed[it.key], snoozedUntil: N.snoozed[it.key] || null, active: !N.dismissed[it.key] && !(N.snoozed[it.key] > Date.now()) }));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async () => true, saveSync: async () => true, getBuildInfo: async () => ({}), getIconDataURL: async () => null,
    listBackups: async () => [], autoBackupNow: async () => ({ ok: true, time: Date.now() }), backupStatus: async () => ({}), appLockStatus: async () => ({ enabled: false }), getDocumentsRoot: async () => '',
    notifGetSettings: async () => ({ enabled: false, renewalsSoon: { on: true, days: 30 } }), notifSaveSettings: async (s) => s, notifSetSnapshot: async () => true,
    notifList: async () => list(),
    notifSnooze: async ({ key, hours }) => { N.snoozed[key] = Date.now() + hours * 3600e3; N.calls.push('snooze:' + key + ':' + hours); setTimeout(fire, 0); return true; },
    notifDismiss: async ({ key }) => { N.dismissed[key] = true; N.calls.push('dismiss:' + key); setTimeout(fire, 0); return true; },
    notifRestore: async ({ key }) => { delete N.dismissed[key]; delete N.snoozed[key]; N.calls.push('restore:' + key); setTimeout(fire, 0); return true; },
    notifMarkSeen: async (keys) => { for (const it of N.items) if (!keys || keys.includes(it.key)) it.seen = true; N.calls.push('seen:' + (keys || []).length); setTimeout(fire, 0); return true; },
    notifClearAll: async (keys) => { for (const it of N.items) if (!keys || keys.includes(it.key)) N.dismissed[it.key] = true; N.calls.push('clear:' + (keys ? keys.length : 'all')); setTimeout(fire, 0); return true; },
    notifRunNow: async () => ({ checked: 3, new: 0 }),
    onNotifUpdate: (cb) => { upd.push(cb); return () => {}; }, onNotifJump: () => () => {} };
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const errs = [];
  const open = async (navMode) => {
    const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: seed(navMode) });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
    await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300); return p;
  };
  // ── sidebar layout: menu item with unread count, the page and its tabs
  let p = await open('side');
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const calls = () => p.evaluate(() => window.__n.calls.slice());
  ok(/Notifications\s*2/.test(await btnT(/Notifications/).first().innerText()), 'sidebar shows Notifications with the unread count (2)');
  await btnT(/Notifications/).first().click(); await p.waitForTimeout(600);
  const rows = p.locator('[data-notif]');
  ok(await rows.count() === 3, 'Needs attention lists the 3 current items (' + await rows.count() + ')');
  ok(/Automatic backup failed/.test(await rows.first().innerText()), "Hestia's own notices are listed first");
  ok(await p.locator('[data-notif]', { hasText: 'New' }).count() === 2, 'the 2 unread items are marked New');
  ok((await calls()).includes('seen:2'), 'opening the page marks them read');
  await p.waitForTimeout(400);
  ok(!/Notifications\s*\d/.test(await btnT(/^\W*Notifications/).first().innerText()), 'menu count clears once read');
  ok(/Windows pop-ups are off/.test(await body()), 'says pop-ups are off, with a link to the settings');
  // filter chips
  await btnT(/^Tasks\s*1$/).click(); await p.waitForTimeout(200);
  ok(await rows.count() === 1 && /Order brochures/.test(await rows.first().innerText()), 'type filter narrows the list');
  await btnT(/^All\s*3$/).click(); await p.waitForTimeout(200);
  // snooze → Snoozed tab → wake
  await p.locator('[data-notif="task:t1:2026-10-15"]').locator('button', { hasText: 'Snooze 1 day' }).click(); await p.waitForTimeout(300);
  ok(await rows.count() === 2 && (await calls()).includes('snooze:task:t1:2026-10-15:24'), 'snooze moves it off Needs attention');
  await btnT(/^Snoozed/).click(); await p.waitForTimeout(200);
  ok(await rows.count() === 1 && /Snoozed until/.test(await rows.first().innerText()), 'Snoozed tab shows it with the time it comes back');
  await rows.first().locator('button', { hasText: 'Wake now' }).click(); await p.waitForTimeout(300);
  ok(await rows.count() === 0, 'Wake now brings it back');
  // dismissed tab → bring back
  await btnT(/^Dismissed/).click(); await p.waitForTimeout(200);
  ok(await rows.count() === 1 && /Insurance policy/.test(await rows.first().innerText()), 'Dismissed tab keeps what was dismissed');
  await rows.first().locator('button', { hasText: 'Bring back' }).click(); await p.waitForTimeout(300);
  await btnT(/^Needs attention/).click(); await p.waitForTimeout(200);
  ok(await rows.count() === 4, 'Bring back returns it to Needs attention');
  // dismiss all shown (filtered) asks first, and only dismisses what's shown
  await btnT(/^Documents\s*1$/).click(); await p.waitForTimeout(200);
  await btnT(/^Dismiss all shown$/).click(); await p.waitForTimeout(300);
  ok(/Dismiss all 1 shown\?/.test(await body()), 'Dismiss all shown asks, counting only what is shown');
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(400);
  ok((await calls()).includes('clear:1') && await rows.count() === 3, 'only the shown item was dismissed');
  // Open on a Hestia notice goes to Settings → Backup & Restore
  await p.locator('[data-notif^="sys:backupFail"]').locator('button', { hasText: 'Open' }).click(); await p.waitForTimeout(600);
  ok(/Automatic backups/.test(await body()) && /Restore from backup/.test(await body()), 'Open on a backup notice goes to Settings → Backup & Restore');
  await p.context().close();
  // ── top-menu layout: the bell
  p = await open('top');
  const btnP = (re) => p.locator('button').filter({ hasText: re });
  const bell = p.locator('button[title="Notifications"]');
  ok(/2/.test(await bell.innerText()), 'bell shows the unread count');
  ok(await btnP(/^\W*Notifications$/).count() === 0, 'top menu has no separate Notifications button (the bell covers it)');
  await bell.click(); await p.waitForTimeout(400);
  ok(/Automatic backup failed/.test(await p.locator('body').innerText()) && await btnP(/^See all$/).count() === 1, 'bell lists items with a See all link');
  ok((await p.evaluate(() => window.__n.calls)).includes('seen:2'), 'opening the bell marks items read');
  await btnP(/^See all$/).click(); await p.waitForTimeout(500);
  ok(await p.locator('[data-notif]').count() === 3, 'See all opens the Notifications page');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
