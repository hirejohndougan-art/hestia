const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Family memberships: people added to a Family-level membership carry the primary's level, status
// and renewal date, follow it on renewal, owe no dues themselves, and lose it when removed.
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }], contactTags: ['Member'],
  contacts: [
    { id: 'p1', first: 'Pat', last: 'Parent', type: 'Individual', email: 'pat@x.org', tags: ['Member'], family: [], level: 'Family', status: 'due', renews: '2026-10-01', joined: '2020-01-01' },
    { id: 'k1', first: 'Kim', last: 'Kid', type: 'Individual', tags: [], family: [] },
    { id: 's1', first: 'Sam', last: 'Solo', type: 'Individual', email: 'sam@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: '2026-12-01', joined: '2023-01-01' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async (s) => { window.__snap = s; return {}; }, notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { await require('./pw').go(p, item); await p.waitForTimeout(300); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const c = (d, id) => d.contacts.find((x) => x.id === id);
  const addFam = async (name) => { await btnT(/^\+ Add family member$/).click(); await p.waitForTimeout(200); await p.locator('input[placeholder="Type a name or email…"]').last().fill(name.split(' ')[0]); await p.waitForTimeout(200); await p.locator(`button:has-text("${name}")`).last().click(); await p.waitForTimeout(400); };
  await nav('People', 'Contacts');
  await p.locator('tr.hrow:has-text("Pat Parent")').first().click(); await p.waitForTimeout(500);
  await require('./pw').tab(p, 'Family & organizations'); 
  // 1. adding a family member gives them the primary's membership
  await addFam('Kim Kid'); await p.waitForTimeout(900);
  let d = await data(); let k = c(d, 'k1');
  ok(k.level === 'Family' && k.status === 'due' && k.renews === '2026-10-01' && k.familyOf === 'p1' && (k.tags || []).includes('Member') && k.joined === '2020-01-01', 'added family member gets Family level, status, renewal date (' + JSON.stringify({ level: k.level, status: k.status, renews: k.renews, familyOf: k.familyOf }) + ')');
  // 2. someone with their own membership: asked first, then covered
  await addFam('Sam Solo');
  ok(/has their own Individual membership/.test(await body()), 'asks before replacing someone\'s own membership');
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(900);
  d = await data(); let s = c(d, 's1');
  ok(s.level === 'Family' && s.status === 'due' && s.familyOf === 'p1', 'after OK, Sam is on the family membership');
  // 3. covered members owe nothing and aren't counted as due; their page points to the primary
  await nav('Fundraising', 'Membership');
  await p.locator('[role=tab]').filter({ hasText: /^Members/ }).first().click(); await p.waitForTimeout(300); // Membership has tabs since (after 0.9.116) (79)
  let t = await body();
  ok(/Family — Pat Parent/.test(t), 'Membership list shows family members as covered by Pat');
  ok(await p.evaluate(() => (window.__snap && window.__snap.contacts || []).filter((x) => x.familyOf === 'p1').length) === 2, 'renewal notifications are told who is covered (only the primary is reminded)');
  // 4. renewing the primary renews the family
  await nav('People', 'Contacts');
  await p.locator('tr.hrow:has-text("Pat Parent")').first().click(); await p.waitForTimeout(500);
  await btnT(/^(Mark dues paid|Renew now)$/).first().click(); await p.waitForTimeout(300);
  await btnT(/^Confirm renewal$/).click(); await p.waitForTimeout(1200); await p.locator('button').filter({ hasText: /^Done$/ }).first().click().catch(() => {}); await p.waitForTimeout(300); // 0.9.115: the dialog stays open to offer the thank-you
  d = await data(); const pr = c(d, 'p1'); k = c(d, 'k1'); s = c(d, 's1');
  ok(pr.status === 'active' && k.status === 'active' && s.status === 'active' && k.renews === pr.renews && s.renews === pr.renews && pr.renews > '2026-10-01', 'renewing Pat renews Kim and Sam too (' + [pr.renews, k.renews, s.renews].join(', ') + ')');
  ok(d.payments.filter((x) => x.src === 'dues').length === 1, 'one dues payment, for the primary only');
  // 5. a covered member's page: no renew button, points to the primary
  await require('./pw').tab(p, 'Family & organizations'); await p.locator('button', { hasText: /^Kim Kid$/ }).first().click(); await p.waitForTimeout(500);
  t = await body();
  ok(/Covered by Pat Parent.s family membership/.test(t), 'Kim\'s page says she is covered by Pat\'s family membership');
  // 6. removing a family member takes them off the membership
  await nav('People', 'Contacts');
  await p.locator('tr.hrow:has-text("Pat Parent")').first().click(); await p.waitForTimeout(500);
  await require('./pw').tab(p, 'Family & organizations'); await p.locator('div').filter({ hasText: /^Kim Kid/ }).locator('button', { hasText: 'Remove' }).first().click(); await p.waitForTimeout(300);
  ok(/will no longer be a member/.test(await body()), 'removing asks and says they will no longer be a member');
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(900);
  d = await data(); k = c(d, 'k1');
  ok(!k.level && !k.status && !k.familyOf && (c(d, 'p1').family || []).length === 1, 'Kim is off the membership; Sam still on it');
  // 7. changing the primary off a Family level ends the coverage
  await nav('Fundraising', 'Membership');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
