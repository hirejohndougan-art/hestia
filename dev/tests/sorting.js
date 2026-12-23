const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Printed reports: alphabetized by name by default, re-sortable by any column in the print preview.
const mk = (id, first, last, extra) => ({ id, first, last, type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active', ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }], contactTags: ['Member'],
  contacts: [
    mk('c1', 'Zed', 'Young', { renews: '2027-03-01', joined: '2020-01-01' }),
    mk('c2', 'Ann', 'Carter', { renews: '2026-12-01', joined: '2021-01-01', level: 'Family' }),
    mk('c3', 'Bob', 'Adams Jr.', { renews: '', joined: '2019-01-01' }),
    { id: 'c4', org: 'Rotary Club', type: 'Organization', tags: ['Member'], family: [], level: 'Family', status: 'active', renews: '2027-06-01', joined: '2018-01-01' },
    mk('c5', 'Cy', 'Baker', { renews: '2026-11-15', joined: '2022-01-01' }) ],
  payments: [
    { id: 'p1', who: 'Zed Young', contact: 'c1', amt: 35, date: '2026-01-05', type: 'Cash', src: 'dues' },
    { id: 'p2', who: 'Ann Carter', contact: 'c2', amt: 60, date: '2026-03-05', type: 'Check', src: 'dues' },
    { id: 'p3', who: 'Cy Baker', contact: 'c5', amt: 35, date: '2026-02-05', type: 'Cash', src: 'dues' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  // first-column order of the first table in an HTML string
  const firstCol = (html) => { const out = []; const tb = (html.match(/<tbody>([\s\S]*?)<\/tbody>/) || [, ''])[1]; for (const m of tb.matchAll(/<tr[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) out.push(m[1].replace(/<[^>]+>/g, '').trim()); return out; };
  const previewDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400);
  await p.locator('[data-report="memroster"]').click(); await p.waitForTimeout(400);
  const inline = await p.evaluate(() => { const t = [...document.querySelectorAll('table')].find((x) => /Renews/i.test(x.textContent)); return t ? [...t.querySelectorAll('tbody tr')].map((r) => r.cells[0].textContent.trim()) : []; });
  const alpha = ['Adams Jr., Bob', 'Baker, Cy', 'Carter, Ann', 'Rotary Club', 'Young, Zed'];
  ok(JSON.stringify(inline) === JSON.stringify(alpha), 'on-screen roster is alphabetical by last name, listed "Last, First" (orgs by name): ' + inline.join(' · '));
  await btnT(/^Print$/).click(); await p.waitForTimeout(600);
  ok(JSON.stringify(firstCol(await previewDoc())) === JSON.stringify(alpha), 'print preview opens in the same alphabetical order');
  ok(/Member \(by last name\)/.test(await p.locator('#pp-sort option:checked').innerText()), 'the sort menu shows the order being used');
  await p.locator('#pp-sort').selectOption({ label: 'Renews' }); await p.waitForTimeout(300);
  let order = firstCol(await previewDoc());
  ok(JSON.stringify(order) === JSON.stringify(['Baker, Cy', 'Carter, Ann', 'Young, Zed', 'Rotary Club', 'Adams Jr., Bob']), 'sorted by renewal date, blank last: ' + order.join(' · '));
  await btnT(/A–Z \/ low–high/).click(); await p.waitForTimeout(300);
  order = firstCol(await previewDoc());
  ok(JSON.stringify(order) === JSON.stringify(['Rotary Club', 'Young, Zed', 'Carter, Ann', 'Baker, Cy', 'Adams Jr., Bob']), 'reversed (blank still last): ' + order.join(' · '));
  await p.locator('#pp-sort').selectOption({ label: 'Level' }); await p.waitForTimeout(300);
  order = firstCol(await previewDoc());
  ok(order.slice(0, 2).every((n) => ['Carter, Ann', 'Rotary Club'].includes(n)) && order.length === 5, 'a new column starts A–Z: Family before Individual: ' + order.join(' · '));
  await p.locator('#pp-sort').selectOption({ value: '' }); await p.waitForTimeout(300);
  order = firstCol(await previewDoc());
  ok(JSON.stringify(order) === JSON.stringify(['Zed Young', 'Ann Carter', 'Bob Adams Jr.', 'Rotary Club', 'Cy Baker']), '"As built" restores the report\'s own order');
  // what's printed is what's shown
  await p.locator('#pp-sort').selectOption({ label: 'Member (by last name)' }); await p.waitForTimeout(300);
  await btnT(/^Print…$/).click(); await p.waitForTimeout(800);
  const printed = await p.evaluate(() => { const fs = [...document.querySelectorAll('iframe:not([sandbox])')]; const f = fs[fs.length - 1]; return f && f.contentDocument ? f.contentDocument.documentElement.outerHTML : ''; });
  ok(JSON.stringify(firstCol(printed)) === JSON.stringify(alpha), 'the printed page uses the chosen order');
  // a dated ledger keeps its date order by default; money sorts by value; total row stays last
  await nav('', 'Reports'); await p.locator('[data-report-cat="financial"]').click(); await p.waitForTimeout(400);
  await p.locator('[data-report="dues"]').click(); await p.waitForTimeout(400);
  await btnT(/^Print$/).click(); await p.waitForTimeout(600);
  order = firstCol(await previewDoc());
  ok(JSON.stringify(order) === JSON.stringify(['Baker, Cy', 'Carter, Ann', 'Young, Zed']) && (await p.locator('#pp-sort').inputValue()) === 'Member|last', 'dues collected: alphabetized by last name: ' + order.join(' · '));
  await p.locator('#pp-sort').selectOption({ label: 'Amount' }); await p.waitForTimeout(300); await btnT(/A–Z \/ low–high/).click(); await p.waitForTimeout(300);
  order = firstCol(await previewDoc());
  ok(order[0] === 'Carter, Ann', 'by amount, high to low: $60 first (' + order.join(' · ') + ')');
  await btnT(/^Cancel$/).first().click();
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
