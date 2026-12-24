const { chromium, go, who, tab, rowMenu } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.122, the new look: the blue theme on first opening, undo in the top bar, the Dashboard's buttons, printing
// several thank-yous at once, picking people in Contacts, one mailing page, the visitor counter, finding a report.
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mock = (opts) => { if (window.top !== window) return; const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}) };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
const c = (id, first, last, x) => ({ id, first, last, type: 'Individual', email: `${id}@x.org`, addr1: '1 Main', city: 'Dickinson', state: 'TX', zip: '77539', tags: [], level: '', status: '', commPref: 'Email', ...x });
const seed = (theme) => ({ app: 'Hestia', version: 1, data: { settings: { navMode: 'top', dark: true, accentTheme: theme }, orgInfo: { name: 'Test Society', addr1: '1 A St', city: 'Dickinson', state: 'TX', zip: '77539' },
  levels: [{ name: 'Individual', dues: 30, term: '1 year' }], letterTemplates: [{ id: 't1', name: 'Hello letter', kind: 'letter', body: '<p>Dear {first_name}, hello.</p>' }],
  contacts: [c('ann', 'Ann', 'Able', { level: 'Individual', status: 'active', renews: day(200), tags: ['Member'], cardDue: true }), c('bo', 'Bo', 'Board', { level: 'Individual', status: 'lapsed', renews: day(-300) }), c('cy', 'Cy', 'Cole', { addr1: '', city: '', zip: '' }), c('di', 'Di', 'Dunn', {})],
  donations: [{ id: 'g1', contact: 'Ann Able', contactId: 'ann', amount: 50, date: day(-5), fund: 'General', method: 'Check', receiptNo: '2026-0001', ack: false }, { id: 'g2', contact: 'Di Dunn', contactId: 'di', amount: 75, date: day(-4), fund: 'General', method: 'Cash', receiptNo: '2026-0002', ack: false }, { id: 'g3', contact: 'Bo Board', contactId: 'bo', amount: 20, date: day(-3), fund: 'General', method: 'Cash', receiptNo: '2026-0003', ack: false }],
  payments: [] } });
(async () => {
  const b = await chromium.launch(); const errs = [];
  const open = async (theme) => { const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }); await ctx.addInitScript(mock, { seed: seed(theme) }); const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300); return p; };
  const p = await open('crimson');
  const btn = (re) => p.locator('button').filter({ hasText: re }); const body = () => p.locator('body').innerText();
  const db = async () => { await p.waitForTimeout(1500); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); };
  const lastDoc = () => p.evaluate(() => { const d = [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || ''); return d[d.length - 1] || ''; });
  const blue = await p.locator('main button').filter({ hasText: /^Record gift$/ }).evaluate((e) => getComputedStyle(e).backgroundColor);
  ok(blue === 'rgb(47, 111, 214)', 'the old standard red opens as the new blue: ' + blue);
  { const q = await open('sky'); const t = await q.evaluate(() => JSON.parse(localStorage.getItem('hx')).data.settings.accentTheme); ok(t === 'sky', 'a theme somebody chose stays'); await q.context().close(); }
  // Dashboard
  let t = await body();
  ok(/Needs doing/.test(t) && /3\s*Donations need a thank-you/.test(t) && /1\s*Member card to print/.test(t), 'the Dashboard lists what needs doing');
  ok(/1\s*current members/.test(t) && /\$145\s*gifts in/.test(t), 'and where things stand');
  // thank-yous, some at once
  await p.locator('main button').filter({ hasText: /^Print thank-yous$/ }).first().click(); await p.waitForTimeout(500);
  await p.locator('tr[data-gift=g1] input[type=checkbox]').check(); await p.locator('tr[data-gift=g2] input[type=checkbox]').check();
  await btn(/^Print 2 thank-yous$/).click(); await p.waitForTimeout(700);
  const doc = await lastDoc(); ok(/Dear Ann/.test(doc) && /Dear Di/.test(doc) && !/Dear Bo/.test(doc) && (doc.match(/class="label-sheet"/g) || []).length === 2, 'two ticked gifts print two letters, each on its own page');
  await btn(/^Print…$/).click(); await p.waitForTimeout(500); await btn(/^Mark as sent$/).click();
  let d = await db(); const g = (id) => d.donations.find((x) => x.id === id);
  ok(g('g1').ack && g('g2').ack && g('g1').ackDate === day(0) && /Dear Ann/.test(g('g1').ackCopy) && !/Dear Di/.test(g('g1').ackCopy) && !g('g3').ack, 'Mark as sent thanks those two, each with its own copy kept');
  ok(d.mailLog.length === 1 && d.mailLog[0].ids.length === 2, 'and it is one past mailing with two people');
  // undo from the top bar
  await p.locator('[data-topnav] button[aria-label=Undo]').click(); d = await db();
  ok(!g('g1').ack && !g('g2').ack, 'Undo in the top bar takes it back'); ok(await p.locator('[data-topnav] button[aria-label=Redo]').isEnabled(), 'and Redo is ready');
  // Record a gift: save and print
  await go(p, 'Giving'); await btn(/^Record gift$/).click(); await p.waitForTimeout(300);
  ok(!/Appeal \/ source/.test(await body()), 'the gift form starts short');
  await p.locator('input[placeholder="Type a name or email…"]').last().fill('Cy'); await p.waitForTimeout(250); await btn(/Cy Cole/).last().click();
  await p.locator('input[placeholder="0.00"]').last().fill('12'); await p.getByLabel('How they paid').selectOption('Check'); await p.getByLabel('Check number').fill('778');
  await btn(/^Save and print thank-you$/).click(); await p.waitForTimeout(700); ok(/\$12\.00/.test(await lastDoc()) && /Dear Cy/.test(await lastDoc()), 'Save and print thank-you opens the letter');
  await btn(/^Cancel$/).first().click(); d = await db(); ok(d.donations.some((x) => x.contactId === 'cy' && x.checkNumber === '778' && x.receiptNo && !x.ack), 'the gift is saved with its check number and receipt number');
  // Contacts: filters and picked people
  await go(p, 'Contacts'); await btn(/^Lapsed 1$/).click(); await p.waitForTimeout(300); ok(await p.locator('tr.hrow').count() === 1 && /Bo Board/.test(await p.locator('tr.hrow').innerText()), 'one tap shows the lapsed members');
  await btn(/^Everyone 4$/).click(); await p.getByLabel('Pick Ann Able').check(); await p.getByLabel('Pick Cy Cole').check(); ok(/2 picked/.test(await body()), 'ticking people shows what can be done with them');
  await p.getByLabel('Add to list').selectOption('Donor'); d = await db(); ok(['ann', 'cy'].every((id) => d.contacts.find((x) => x.id === id).tags.includes('Donor')) && !d.contacts.find((x) => x.id === 'di').tags.includes('Donor'), 'Add to list adds just those two');
  await btn(/^Send a mailing$/).click(); await p.waitForTimeout(500); t = await body();
  ok(/2 picked contacts/.test(t) && /1 letter to print/.test(t) && /1 with no usable mailing address/.test(t), 'the mailing has those people and says who is left out');
  await btn(/^Email the 1 with no address instead$/).click(); await p.waitForTimeout(300); ok(/1 email to send/.test(await body()), 'the one with no address can be emailed instead');
  await who(p, 'Lapsed members'); await btn(/^Labels$/).first().click(); await p.waitForTimeout(300); await btn(/^Print 1 label$/).click(); await p.waitForTimeout(600); ok(/Bo Board/.test(await lastDoc()), 'labels print for the group picked'); await btn(/^Cancel$/).first().click(); await p.waitForTimeout(200);
  await go(p, 'Past mailings'); ok(/Past mailings/.test(await p.locator('h1').innerText()), 'Past mailings opens');
  // contact page
  await go(p, 'Contacts'); await p.locator('tr.hrow', { hasText: 'Ann Able' }).click(); await p.waitForTimeout(400); await tab(p, 'Dues & gifts'); ok(/\$50\.00/.test(await body()) && !/Contact detail/.test(await body()), 'a person\'s page has tabs');
  // Museum counter
  await go(p, 'Visitor Log'); const more = p.getByLabel('One more adult'); await more.click(); await more.click(); await p.getByLabel('One more child').click(); await p.getByLabel('One fewer adult').click(); d = await db();
  ok(d.visitorLog.length === 1 && d.visitorLog[0].adults === 1 && d.visitorLog[0].children === 1 && d.visitorLog[0].date === day(0), 'the + and − buttons keep one count for the day');
  await p.getByLabel('One fewer adult').click(); await p.getByLabel('One fewer child').click(); d = await db(); ok(d.visitorLog.length === 0, 'back to nobody leaves no empty entry');
  // Reports
  await go(p, 'Reports'); await p.getByLabel('Find a report').fill('birth'); await p.waitForTimeout(200); ok(/No report has that/.test(await body()), 'searching reports says when there is none');
  await p.getByLabel('Find a report').fill('paid dues'); await p.waitForTimeout(200); await p.locator('[data-report=duespaid]').click(); await p.waitForTimeout(400); ok(/Who has paid dues/.test(await p.locator('main h2').first().innerText()), 'and finds one by part of its name');
  // nothing small, nothing wide
  for (const page of ['Dashboard', 'Contacts', 'Membership', 'Giving', 'New mailing', 'Visitor Log', 'Reports', 'Grants', 'Document Center']) { await go(p, page); const r = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('main *')].filter((e) => e.offsetParent && !e.closest('[data-noterm],svg,iframe,.letter-page') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12 && !e.getAttribute('aria-hidden')).map((e) => e.innerText.slice(0, 20)) })); ok(r.wide <= 0 && !r.small.length, `${page}: fits the window, no tiny text ${r.wide > 0 ? r.wide : ''} ${r.small.slice(0, 3)}`); }
  // the app password: the top bar has a Lock button too
  { const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }); await ctx.addInitScript(mock, { seed: seed('hestia') });
    await ctx.addInitScript(() => { window.hestia.appLockStatus = async () => ({ enabled: true }); window.hestia.appLockVerify = async () => ({ ok: true }); });
    const q = await ctx.newPage(); q.setDefaultTimeout(6000); await q.goto(p.url()); await q.locator('[data-lockscreen] input').fill('x'); await q.getByText('Unlock').click(); await q.locator('[data-topnav] button[aria-label="Lock Hestia"]').click();
    ok(/Hestia is locked/.test(await q.locator('body').innerText()), 'the top bar can lock Hestia'); await ctx.close(); }
  ok(await p.locator('[data-topnav] button[aria-label="Lock Hestia"]').count() === 0, 'and has no Lock button without a password');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(0);
})().catch((e) => { console.log('CRASH', e.message.slice(0, 500)); process.exit(1); });
