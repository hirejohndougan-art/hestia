// dev/tests/review1-shell.js — the app shell and shared pieces: a password turned on in Settings works
// at once; a click on a menu that hovering opened doesn't close it; pasted tags are all kept; a page
// that hits an error doesn't take the menu with it; search finds more than contacts.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter(); const who = (n) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, first: 'Ann' + i, last: 'Galveston', type: 'Individual', tags: [], family: [] }));
(async () => {
  const b = await chromium.launch(); let d;
  // app password
  let p = await open(b, { seed: { contacts: who(1) }, extra: () => { let on = false; window.hestia.appLockStatus = async () => ({ enabled: on }); window.hestia.appLockSet = async (_c, n) => { on = !!n; return { ok: true, enabled: on }; }; window.hestia.appLockVerify = async (x) => ({ ok: !on || x === 'secret1' }); } });
  await p.nav('Settings'); await p.btn(/^Backup & Restore$/).click(); await p.waitForTimeout(400);
  const pws = p.locator('input[type=password]'); await pws.nth(0).fill('secret1'); await pws.nth(1).fill('secret1'); await p.btn(/^Turn on$/).click(); await p.waitForTimeout(500);
  t.ok(await p.btn(/Lock$/).count() === 1, 'turning on the password shows the Lock button at once');
  await p.evaluate(() => window.__fire('lockNow')); await p.waitForTimeout(300);
  t.ok(/Hestia is locked/.test(await p.text()), 'and closing to the tray locks Hestia, without restarting it first');
  if (/Hestia is locked/.test(await p.text())) { await p.locator('[data-lockscreen] input').fill('secret1'); await p.btn(/^Unlock$/).click(); await p.waitForTimeout(400); }
  await p.nav('Settings'); await p.btn(/^Backup & Restore$/).click(); await p.waitForTimeout(400);
  await p.locator('input[type=password]').nth(0).fill('secret1'); if (await p.btn(/^Turn off/).count()) await p.btn(/^Turn off/).click(); await p.waitForTimeout(400);
  await p.evaluate(() => window.__fire('lockNow')); await p.waitForTimeout(300);
  t.ok(!/Hestia is locked/.test(await p.text()), 'turned off, it no longer locks');
  await p.context().close();
  // top menu
  p = await open(b, { seed: { settings: { navMode: 'top' }, contacts: [] }, viewport: { width: 1280, height: 800 } });
  const money = p.btn(/^\s*Money in\W*$/).first(); await money.hover(); await p.waitForTimeout(250); await money.click(); await p.waitForTimeout(250);
  t.ok(await p.btn(/^\W*Shop Catalog\s*$/).count() === 1, 'clicking a menu that hovering opened leaves it open');
  await money.click(); await p.waitForTimeout(250); t.ok(await p.btn(/^\W*Shop Catalog\s*$/).count() === 0, 'and a second click closes it');
  await p.context().close();
  // tags pasted with commas
  p = await open(b, { seed: { contacts: who(1), contactTags: ['Donor'] } });
  await p.nav('Contacts'); await p.locator('tr.hrow').first().click(); await p.waitForTimeout(300); await p.btn(/^Edit$/).first().click(); await p.waitForTimeout(400);
  const tag = p.locator('[data-tag-input]').first(); if (!(await tag.count())) { for (const x of await p.locator('[role=tab]').all()) { await x.click(); await p.waitForTimeout(150); if (await tag.count()) break; } }
  await tag.fill('Plumber, Electrician, Roofer, '); await p.waitForTimeout(200);
  const chips = await p.locator('[data-tag-chip]').evaluateAll((x) => x.map((y) => y.getAttribute('data-tag-chip')));
  t.ok(['Plumber', 'Electrician', 'Roofer'].every((x) => chips.includes(x)), 'several tags pasted at once are all added (' + chips.join(', ') + ')');
  await p.context().close();
  // a page that crashes
  p = await open(b, { seed: { contacts: who(1), tasks: [{ id: 't1', title: { odd: 'data' }, due: '2026-12-01' }] } });
  await p.nav('Tasks'); await p.waitForTimeout(300); const txt = await p.text();
  t.ok(/Something went wrong/.test(txt) && await p.btn(/^\W*Contacts\s*\d*$/).count() >= 1, 'a page that hits an error says so and the menu stays');
  if (await p.btn(/^\W*Contacts\s*\d*$/).count()) { await p.nav('Contacts'); t.ok(/Galveston/.test(await p.text()) && !/Something went wrong/.test(await p.text()), 'and the other pages still work'); } else t.ok(false, 'and the other pages still work');
  await p.context().close();
  // search
  p = await open(b, { seed: { contacts: who(60), events: [{ id: 'e1', name: 'Galveston Day', date: '2026-12-30', regs: [] }] } });
  await p.locator('input[aria-label="Search everything"]').fill('galveston'); await p.waitForTimeout(300);
  t.ok(/Galveston Day/.test(await p.text()), 'an event is found even when many contacts match');
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 700)); process.exit(1); });
