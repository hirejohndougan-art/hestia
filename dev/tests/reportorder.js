const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Every report lists people A–Z by last name and named things A–Z (John, 2026-10-26: "all reports in
// alphabetical order"). Names come from the contacts, so "Ann Van Dyke" files under V and an
// organisation without a tell-tale word ("Whitaker & Sons Hardware") files under W.
const Y = String(new Date().getFullYear()), LY = String(new Date().getFullYear() - 1);
const vol = (id, first, last, extra) => ({ id, first, last, addr1: '1 Main St', city: 'Dickinson', state: 'TX', zip: '77539', type: 'Individual', tags: ['Volunteer', 'Member'], family: [], level: 'Individual', status: 'active', renews: '2030-01-01', vol: { status: 'Active' }, ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }], contactTags: ['Member', 'Volunteer', 'Zeta list', 'Alpha list'],
  contacts: [
    vol('zy', 'Zed', 'Young', { vol: { status: 'Active', bgCheckDate: '2020-01-01', bgCheckExpires: '2021-01-01' }, tags: ['Volunteer', 'Member', 'Zeta list'] }),
    vol('av', 'Ann', 'Van Dyke', { planned: { status: 'Intended', type: 'Bequest' }, tags: ['Volunteer', 'Member', 'Alpha list'] }),
    vol('bc', 'Bob', 'Carter', { status: 'due', renews: '2020-01-01', planned: { status: 'Confirmed', type: 'Bequest' } }),
    { id: 'de', first: 'Dan', last: 'Evans', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: '2030-01-01' },
    { id: 'st', first: 'Sue', last: 'Taylor', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: '2030-01-01' },
    { id: 'ws', org: 'Whitaker & Sons Hardware', addr1: '9 Bay Rd', city: 'Dickinson', state: 'TX', zip: '77539', type: 'Organization', tags: ['Member'], family: [], level: 'Family', status: 'active', renews: '2030-01-01' } ],
  donations: [
    { id: 'd1', contact: 'Zed Young', contactId: 'zy', amount: 500, fund: 'General', method: 'Check', date: Y + '-01-05' },
    { id: 'd2', contact: 'Whitaker & Sons Hardware', contactId: 'ws', amount: 50, fund: 'General', method: 'Check', date: Y + '-02-05' },
    { id: 'd3', contact: 'Ann Van Dyke', contactId: 'av', amount: 100, fund: 'General', method: 'Cash', date: Y + '-03-05' },
    { id: 'd4', contact: 'Bob Carter', contactId: 'bc', amount: 900, fund: 'General', method: 'Cash', date: LY + '-03-05' },
    { id: 'd5', contact: 'Zed Young', contactId: 'zy', amount: 700, fund: 'General', method: 'Cash', date: LY + '-04-05' },
    { id: 'd7', contact: 'Dan Evans', contactId: 'de', amount: 10, fund: 'General', method: 'Cash', date: Y + '-04-05' },
    { id: 'd8', contact: 'Sue Taylor', contactId: 'st', amount: 15, fund: 'General', method: 'Cash', date: Y + '-04-06' },
    { id: 'd6', contact: 'Ann Van Dyke', contactId: 'av', amount: 20, fund: 'General', method: 'Cash', date: LY + '-05-05' } ],
  payments: [
    { id: 'p1', who: 'Zed Young', contact: 'zy', amt: 35, date: Y + '-01-02', type: 'Cash', src: 'dues' },
    { id: 'p2', who: 'Ann Van Dyke', contact: 'av', amt: 35, date: Y + '-03-02', type: 'Cash', src: 'dues' },
    { id: 'p3', who: 'Bob Carter', contact: 'bc', amt: 35, date: Y + '-02-02', type: 'Cash', src: 'dues' } ],
  tasks: [
    { id: 't1', title: 'Zip up the archive boxes', priority: 'Low', due: Y + '-01-01', done: false },
    { id: 't2', title: 'Order brochures', priority: 'High', due: Y + '-12-01', done: false },
    { id: 't3', title: 'Audit the shop', priority: 'Medium', due: Y + '-06-01', done: false } ],
  grants: [
    { id: 'g1', funder: 'Moody Foundation', program: 'Small grants', stage: 'Submitted', amount: 90000 },
    { id: 'g2', funder: 'Humanities Texas', program: 'Mini', stage: 'Submitted', amount: 2000 },
    { id: 'g3', funder: 'Brown Foundation', program: 'Arts', stage: 'Submitted', amount: 50000 } ],
  volHours: [
    { id: 'h1', volId: 'zy', date: Y + '-02-01', hours: 40, taskId: 't1' },
    { id: 'h2', volId: 'av', date: Y + '-02-03', hours: 2, taskId: 't2' },
    { id: 'h3', volId: 'bc', date: Y + '-02-02', hours: 10, taskId: 't3' },
    { id: 'h4', volId: 'av', date: Y + '-02-09', hours: 1 } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const pick = async (title) => { await p.locator(`[data-report="${RID[title] || title}"]`).first().click(); await p.waitForTimeout(450); };
  // column `col` (by header text) of the visible on-screen table that has it
  const column = (col) => p.evaluate((col) => { const t = [...document.querySelectorAll('table')].find((x) => x.offsetParent && [...x.querySelectorAll('th')].some((h) => h.textContent.trim() === col)); if (!t) return null; const i = [...t.querySelectorAll('thead th')].findIndex((h) => h.textContent.trim() === col); return [...t.querySelectorAll('tbody tr')].map((r) => (r.cells[i] ? r.cells[i].textContent.replace(/\s+/g, ' ').trim() : '')); }, col);
  const previewCol = async (col) => { await p.locator('button').filter({ hasText: /^Print$/ }).click(); await p.waitForTimeout(600);
    const html = await p.evaluate(() => { const d = [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || ''); return d[d.length - 1] || ''; });
    const sort = await p.locator('#pp-sort option:checked').innerText().catch(() => '');
    await p.locator('button').filter({ hasText: /^Cancel$/ }).first().click(); await p.waitForTimeout(300);
    const doc = new (require('jsdom').JSDOM)(html).window.document; const t = [...doc.querySelectorAll('table')].find((x) => [...x.querySelectorAll('th')].some((h) => h.textContent.trim() === col));
    if (!t) return { sort, rows: null }; const i = [...t.querySelectorAll('thead th')].findIndex((h) => h.textContent.trim() === col);
    return { sort, rows: [...t.querySelectorAll('tbody tr')].map((r) => r.cells[i].textContent.trim()) }; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // the old guess filed Van Dyke under D (before Evans) and the store under S (before Taylor)
  const PEOPLE = ['Carter, Bob', 'Evans, Dan', 'Taylor, Sue', 'Van Dyke, Ann', 'Whitaker & Sons Hardware', 'Young, Zed'];

  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400);
  await pick('Membership roster');
  let r = await column('Member'); ok(same(r, PEOPLE), 'roster lists people "Last, First" A–Z, "Van Dyke" under V, the hardware store under W as written: ' + r.join(' · '));
  // "Only members with an address" leaves out Dan Evans and Sue Taylor (no street address), on screen and in print
  const box = p.getByLabel(/Only members with an address/);
  ok(!(await box.isChecked()), 'roster address box starts unticked (everyone listed)');
  await box.check(); await p.waitForTimeout(400);
  r = await column('Member'); ok(same(r, ['Carter, Bob', 'Van Dyke, Ann', 'Whitaker & Sons Hardware', 'Young, Zed']), 'ticked: members without an address are left out: ' + r.join(' · '));
  ok(/2 without an address left out/.test(await p.locator('body').innerText()), 'the roster says how many were left out');
  r = await previewCol('Member'); ok(same(r.rows, ['Carter, Bob', 'Van Dyke, Ann', 'Whitaker & Sons Hardware', 'Young, Zed']), 'the printed roster leaves them out too');
  await box.uncheck(); await p.waitForTimeout(400);
  r = await column('Member'); ok(same(r, PEOPLE), 'unticked: everyone is back');
  await pick('Donor giving history');
  r = await column('Donor'); ok(same(r, PEOPLE), 'donor giving history A–Z (was: biggest donor first): ' + r.join(' · '));
  await pick('Lists summary');
  r = await previewCol('List'); ok(same(r.rows.slice(0, 2), ['Alpha list', 'Member']) && /^List$/.test(r.sort), 'lists summary sorts by list name, not by "Contacts" as if it were names: ' + r.sort + ' / ' + (r.rows || []).join(' · '));
  await pick('Membership summary');
  r = await previewCol('Level'); ok(!/by last name/.test(r.sort) && same(r.rows, ['Individual', 'Family']), 'membership summary keeps the levels in their set order (the "Members" count column is not a name column): ' + r.sort);
  await pick('Planned giving');
  r = await column('Name'); ok(same(r, ['Carter, Bob', 'Van Dyke, Ann']), 'planned giving by last name (was by first name): ' + r.join(' · '));
  await pick('Volunteer background checks');
  r = await column('Volunteer'); ok(same(r, ['Carter, Bob', 'Van Dyke, Ann', 'Young, Zed']), 'background checks A–Z (was: expired first): ' + r.join(' · '));

  await nav('', 'Reports'); await p.locator('[data-report-cat="financial"]').click(); await p.waitForTimeout(400);
  await pick('Payments ledger');
  r = await previewCol('From'); ok(/From \(by last name\)/.test(r.sort) && same(r.rows, ['Carter, Bob', 'Van Dyke, Ann', 'Young, Zed']), 'payments ledger prints A–Z by name (it opened in date order before): ' + (r.rows || []).join(' · '));
  await pick('Donations & dues combined');
  r = await column('Who'); ok(same(r.filter((x, i) => r.indexOf(x) === i), PEOPLE), 'donations & dues combined grouped A–Z on screen: ' + r.join(' · '));

  await nav('', 'Reports'); await p.locator('[data-report-cat="volunteers"]').click(); await p.waitForTimeout(400);
  r = await column('Volunteer'); ok(same(r, ['Carter, Bob', 'Van Dyke, Ann', 'Young, Zed']), 'volunteer hours by volunteer A–Z (was: most hours first): ' + r.join(' · '));
  await nav('', 'Reports'); await p.locator('[data-report-cat="tasks"]').click(); await p.waitForTimeout(400);
  r = await column('Task'); ok(same(r, ['Audit the shop', 'Order brochures', 'Zip up the archive boxes']), 'task report A–Z by task (was: by due date): ' + r.join(' · '));
  await nav('', 'Reports'); await p.locator('[data-report-cat="grants"]').click(); await p.waitForTimeout(400);
  r = await column('Funder'); ok(same(r, ['Brown Foundation', 'Humanities Texas', 'Moody Foundation']), 'grants A–Z by funder (was: biggest request first): ' + r.join(' · '));

  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
