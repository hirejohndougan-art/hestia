const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// After 0.9.116 (build list 79, 78, 61, 60, 57): Membership home with tabs; object donations; real tabs;
// Settings side list; contact header with a More menu.
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const m = (id, first, last, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', ...A(id + ' St'), ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 30, term: '1 year' }, { name: 'Family', dues: 45, term: '1 year' }, { name: 'Student & Senior', dues: 20, term: 'lifetime' }],
  orgInfo: { name: 'Test Society' },
  contacts: [
    m('ind', 'Ida', 'Individual'),
    m('soon', 'Sue', 'Soon', { renews: iso(10) }),
    m('lap1', 'Lou', 'Lapsed', { status: 'lapsed', renews: iso(-400) }),
    m('lap2', 'Lee', 'Later', { status: 'lapsed', renews: iso(-90) }),
    m('lap3', 'Lyn', 'Nodate', { status: 'lapsed', renews: '' }),
    m('sen', 'Sam', 'Senior', { level: 'Student & Senior', status: 'lifetime', renews: '' }),
    m('fam', 'Fay', 'Family', { level: 'Family' }), // a check: family level, nobody covered
    { id: 'don', first: 'Dee', last: 'Donor', type: 'Individual', email: 'dee@x.org', tags: ['Donor'], family: [], level: '', ...A('9 D St') } ],
  donations: [
    { id: 'g1', contact: 'Dee Donor', contactId: 'don', amount: 0, fund: 'General', method: 'In-kind', inkind: true, desc: 'Photograph album, 1910s', museumObject: true, accession: '', date: iso(-20), ack: false },
    { id: 'g2', contact: 'Ida Individual', contactId: 'ind', amount: 50, fund: 'General', method: 'In-kind', inkind: true, desc: 'Oak filing cabinet', date: iso(-10), ack: true },
    { id: 'g3', contact: 'Ida Individual', contactId: 'ind', amount: 0, fund: 'General', method: 'In-kind', inkind: true, desc: 'Railroad lantern', museumObject: true, accession: '2026.003', deedDate: iso(-5), date: iso(-6), ack: true } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const body = async () => p.locator('body').innerText();
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&()]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const tab = async (name) => { await p.locator('[role=tab]').filter({ hasText: new RegExp('^' + name) }).first().click(); await p.waitForTimeout(400); };
  const selectedTab = async () => (await p.locator('[role=tab][aria-selected=true]').first().innerText()).trim();

  // ── 79: Membership home ──
  await nav('Fundraising', 'Membership');
  const tabs = (await p.locator('[role=tab]').allInnerTexts()).map((s) => s.replace(/\d+/g, '').trim());
  ok(JSON.stringify(tabs) === JSON.stringify(['Overview', 'Members', 'Renewals', 'Lapsed', 'Thank-yous', 'Cards', 'Checks']), '79 seven tabs: ' + JSON.stringify(tabs));
  ok(/^Overview/.test(await selectedTab()) && /Membership status/.test(await body()) && !/Find members/.test(await body()), '79 opens on Overview; the member search is on its own tab');
  await tab('Members'); ok(/Find members/.test(await body()), '79 Members tab has the search');
  await tab('Renewals'); let t = await body();
  ok(/Renewal run this month/.test(t) && /First notice[\s\S]{0,90}?1 ready/.test(t) && /Renew in the next 30 days \(1\)/.test(t), '79 Renewals tab: stage counts and the next 30 days');
  await tab('Lapsed'); t = await body();
  const order = ['Lee Later', 'Lou Lapsed', 'Lyn Nodate'].map((n) => t.indexOf(n));
  ok(/Lapsed members \(3\)/.test(t) && order.every((x) => x > 0) && order[0] < order[1] && order[1] < order[2], '79 Lapsed tab: three, most recently lapsed first, no-date last');
  ok(/no renewal date on file/.test(t), '79 a lapsed member with no date is flagged');
  await tab('Cards'); ok(/Membership cards/.test(await body()), '79 Cards tab');
  await tab('Checks'); t = await body();
  ok(/Family level, nobody covered \(1\)/.test(t) && /Fay Family/.test(t), '79 Checks tab shows the membership checks');
  // a Dashboard jump with a status filter lands on Members
  await nav('', 'Dashboard');
  const lapsedStat = p.locator('button').filter({ has: p.locator('div', { hasText: /^Lapsed$/ }) }).first();
  if (await lapsedStat.count()) { await lapsedStat.click(); await p.waitForTimeout(600); ok(/^Members/.test(await selectedTab()) && /Find members/.test(await body()), '79 Dashboard → Lapsed opens Membership → Members, filtered'); }
  else ok(false, '79 Dashboard Lapsed stat found');

  // ── 78: object donations ──
  await nav('Museum', 'Object donations');
  t = await body();
  ok(/Object donations/.test(await p.locator('h1').first().innerText()), '78 Museum → Object donations opens');
  ok(/Photograph album/.test(t) && /Railroad lantern/.test(t) && !/Oak filing cabinet/.test(t), '78 lists only gifts marked as museum objects');
  ok(/2026\.003/.test(t) && /not signed/.test(t) && /none yet/.test(t), '78 shows accession numbers and what is missing');
  await p.locator('button').filter({ has: p.locator('div', { hasText: /^No signed deed of gift$/ }) }).first().click(); await p.waitForTimeout(300);
  t = await body(); ok(/Waiting for a signed deed of gift/.test(t) && /Photograph album/.test(t) && !/Railroad lantern/.test(t), '78 the count filters to gifts with no deed');
  // recording one from the gift form
  await nav('Fundraising', 'Giving');
  await p.locator('button').filter({ hasText: /^\s*\+?\s*Record donation\s*$/ }).first().click(); await p.waitForTimeout(400);
  await p.getByText('Donated items (in-kind)', { exact: true }).click(); await p.waitForTimeout(200);
  await p.locator('input[placeholder="Type a name or email…"]').last().fill('Dee'); await p.waitForTimeout(200); await p.locator('button:has-text("Dee Donor")').last().click(); await p.waitForTimeout(200);
  await p.locator('textarea').last().fill('Church bell, 1902');
  await p.getByText('A museum object', { exact: false }).click(); await p.waitForTimeout(200);
  await p.locator('input[aria-label="Accession number"]').fill('2026.020');
  await p.locator('button').filter({ hasText: /^\s*Record in-kind gift\s*$/ }).click(); await p.waitForTimeout(1800);
  let saved = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')));
  const bell = (saved.data.donations || []).find((d) => /Church bell/.test(d.desc || ''));
  ok(!!bell && bell.museumObject === true && bell.accession === '2026.020' && !bell.deedDate, '78 the gift form saves a museum object with its accession number');

  // ── 61: real tabs ──
  await nav('Correspondence', 'Letters');
  ok(await p.locator('[role=tablist][aria-label=Letters] [role=tab]').count() === 3, '61 Letters uses tabs for templates / invoices / headers');
  await nav('People', 'Contacts');
  await p.locator('button').filter({ hasText: /^Clean up contacts/ }).click(); await p.waitForTimeout(400);
  ok(await p.locator('[role=tablist] [role=tab]').count() === 3, '61 Clean up contacts uses tabs');
  await p.locator('button').filter({ hasText: /^\W*Back\s*$/ }).first().click().catch(() => {}); await p.waitForTimeout(300);

  // ── 57: contact header ──
  await nav('People', 'Contacts');
  await p.locator('tr.hrow').filter({ hasText: 'Ida Individual' }).click(); await p.waitForTimeout(500);
  const header = await p.locator('main, body').first().innerText();
  ok(await p.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.innerText.trim() === 'Delete' && getComputedStyle(x).borderTopStyle === 'solid' && !x.closest('[role=menu]')).length) === 0, '57 the outlined Delete button is gone from the contact header (row Delete links remain)');
  ok(await p.locator('button').filter({ hasText: /^Edit$/ }).count() >= 1 && await p.locator('button').filter({ hasText: /^Letter$/ }).count() >= 1, '57 Edit and Letter stay on the header');
  await p.locator('button[aria-haspopup=menu]').filter({ hasText: /^More/ }).first().click(); await p.waitForTimeout(200);
  const items = (await p.locator('[role=menuitem]').allInnerTexts()).map((s) => s.trim());
  ok(JSON.stringify(items) === JSON.stringify(['Mailing label', 'Membership card', 'Print this record', 'Delete']), '57 More menu: ' + JSON.stringify(items));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.locator('[role=menu]').count() === 0, '57 Escape closes the menu');
  void header;

  // ── 60: Settings side list ──
  await nav('', 'Settings');
  const groups = (await p.locator('[data-settings-nav] > div > div:first-child').allInnerTexts()).map((s) => s.trim().toLowerCase());
  ok(groups.length === 7 && groups[0] === 'organization' && groups.includes('data & backup'), '60 Settings has a grouped side list: ' + JSON.stringify(groups));
  await p.locator('[data-settings-nav] button').filter({ hasText: /^Membership Levels$/ }).click(); await p.waitForTimeout(300);
  ok(/Renewal dates/.test(await body()), '60 picking a section shows it');
  ok(await p.locator('[data-settings-nav] button').count() === 14, '60 all 14 sections are reachable');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
