const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.99: member numbers + barcodes + card options + "waiting" queue; register lookup; retention
// split (and the listName crash); welcome calls; tasks about a contact; custom fields everywhere;
// saved selections.
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const Y = new Date().getFullYear();
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const m = (id, first, last, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', cell: '409-555-0' + id.length + '00', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', ...A(id + ' St'), ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year', reciprocal: 'NARM' }],
  customFields: [{ id: 'cf1', label: 'Favorite era', type: 'text' }],
  contacts: [
    m('zed', 'Zed', 'Zane', { renews: iso(40), customData: { cf1: 'Victorian' } }),
    m('amy', 'Amy', 'Ames', { level: 'Family', family: ['kit'], spouseId: 'kit' }),
    m('kit', 'Kit', 'Ames', { level: 'Family', familyOf: 'amy', spouseId: 'amy' }),
    { id: 'don', first: 'Dee', last: 'Donor', type: 'Individual', email: 'dee@x.org', cell: '409-555-0199', tags: ['Donor'], family: [], ...A('9 D St') } ],
  donations: [
    { id: 'g1', contact: 'Dee Donor', contactId: 'don', amount: 75, fund: 'General', method: 'Check', date: iso(-5) },
    { id: 'g2', contact: 'Zed Zane', contactId: 'zed', amount: 20, fund: 'General', method: 'Cash', date: `${Y - 1}-03-01` },
    { id: 'g3', contact: 'Amy Ames', contactId: 'amy', amount: 20, fund: 'General', method: 'Cash', date: `${Y - 2}-03-01` },
    { id: 'g4', contact: 'Amy Ames', contactId: 'amy', amount: 20, fund: 'General', method: 'Cash', date: `${Y - 1}-03-01` },
    { id: 'g5', contact: 'Amy Ames', contactId: 'amy', amount: 20, fund: 'General', method: 'Cash', date: `${Y}-03-01` } ],
  catalog: [ { id: 'p1', name: 'History mug', code: 'MUG1', price: 10, stock: 9, cat: 'Merch' } ],
  letterTemplates: [{ id: 't1', name: 'Era note', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, we know you love the {custom_favorite_era} era.</p>' }],
  tasks: [{ id: 'tk1', title: 'Ask Zed about the photo album', contactId: 'zed', priority: 'Medium', due: iso(3), done: false, description: '', contact: '' }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) };
  window.__dl = []; const ou = URL.createObjectURL; URL.createObjectURL = (blob) => { blob.text().then((t) => window.__dl.push(t)); return ou.call(URL, blob); }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&()]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const lastDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  const db = async () => { await p.waitForTimeout(1500); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); };
  const pick = async (title) => { await p.locator(`[data-report="${RID[title] || title}"]`).first().click(); await p.waitForTimeout(400); };

  // ── 1. member numbers
  await nav('Fundraising', 'Membership');
  await p.locator('[role=tab]').filter({ hasText: /^Cards/ }).first().click(); await p.waitForTimeout(300); // Membership has tabs since (after 0.9.116) (79)
  await btnT(/^Give 2 members a number$/).click(); await p.waitForTimeout(300); await btnT(/^OK$/).click(); await p.waitForTimeout(500);
  let d = await db(); const no = (id) => (d.contacts.find((c) => c.id === id) || {}).memberNo;
  ok(no('amy') === '1001' && no('zed') === '1002' && !no('kit'), 'numbers 1001 up, A–Z by last name; the covered family member shares the primary\'s card: ' + [no('amy'), no('zed'), no('kit')].join(','));

  // ── 2. cards: waiting queue, both names, reciprocal mark, barcode; Mark as sent clears the queue
  await btnT(/^\+ Record membership$/).first().click(); await p.waitForTimeout(400);
  await btnT(/^New person$/).first().click(); await p.waitForTimeout(200);
  await p.locator('input[placeholder="First Last"]').first().fill('Nia New');
  await btnT(/^Record \$/).first().click(); await p.waitForTimeout(1200);
  const doneB = btnT(/^Done$/); if (await doneB.count()) { await doneB.first().click(); await p.waitForTimeout(300); }
  d = await db(); const nia = d.contacts.find((c) => c.first === 'Nia');
  ok(nia && nia.memberNo === '1003' && nia.cardDue === true, 'a new member gets the next number and is waiting for a card');
  await btnT(/^Print 1 waiting$/).click(); await p.waitForTimeout(600);
  let doc = await lastDoc();
  ok(/Nia New/.test(doc) && /<svg[^>]*>.*1003/.test(doc.replace(/\n/g, '')), 'waiting card prints with the member number as a barcode');
  await btnT(/^Print…$/).click(); await p.waitForTimeout(400); await btnT(/^Mark as sent$/).click(); await p.waitForTimeout(500);
  d = await db(); ok(!d.contacts.find((c) => c.first === 'Nia').cardDue && /Print 0 waiting/.test(await body()), 'Mark as sent clears "waiting"');
  await btnT(/^Print all current/).click(); await p.waitForTimeout(600);
  doc = await lastDoc();
  ok(/Amy Ames &amp; Kit Ames/.test(doc) && (doc.match(/class="mcard"/g) || []).length === 3, 'one card per family with both names (3 cards: Ames family, Zed, Nia)');
  ok(/mc-recip">NARM</.test(doc) && (doc.match(/mc-recip">/g) || []).length === 1, 'the NARM mark prints only on the Family level card');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);

  // ── 3. register: scan / type a member number
  await nav('Store', 'Register');
  const open = p.locator('input[placeholder="0.00"]').first(); if (await open.count()) { await open.fill('50'); await btnT(/^Open drawer/).first().click(); await p.waitForTimeout(400); }
  await p.locator('button.hrow:has-text("History mug")').click(); await p.waitForTimeout(200);
  await p.getByLabel('Member number or scan').fill('1002'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok(await p.locator('select').filter({ has: p.locator('option', { hasText: 'Walk-in (no member)' }) }).first().inputValue() === 'zed', 'typing/scanning 1002 + Enter attaches Zed to the sale');

  // ── 4. contacts search by number; custom field and linked task on the contact page
  await nav('People', 'Contacts');
  await p.locator('input[placeholder*="Search" i]:not([aria-label="Search everything"])').first().fill('#1002'); await p.waitForTimeout(300);
  ok(await p.locator('tr.hrow').count() === 1 && /Zed Zane/.test(await p.locator('tr.hrow').first().innerText()), 'searching #1002 finds Zed');
  await p.locator('tr.hrow').first().click(); await p.waitForTimeout(500);
  const zt = await body();
  ok(/Favorite era\s*Victorian/.test(zt), 'custom field value shows on the contact page');
  ok(/Open tasks[\s\S]*Ask Zed about the photo album/.test(zt), "a task about Zed shows on Zed's page");
  ok(/Member #\s*1002/.test(zt), 'member number shows on the contact page');

  // ── 5. custom field as a merge field; and in the contact export
  await nav('Correspondence', 'Letters');
  await btnT(/^Generate$/).first().click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Zed'); await p.waitForTimeout(250);
  await p.locator('button:has-text("Zed Zane")').first().click(); await p.waitForTimeout(300);
  await btnT(/^Print 1/).first().click(); await p.waitForTimeout(600);
  ok(/love the Victorian era/.test(await lastDoc()), '{custom_favorite_era} merges into a letter');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  await p.locator('button').filter({ hasText: /Back$/ }).first().click().catch(() => {}); await p.waitForTimeout(300);
  await nav('', 'Settings'); await btnT(/^Import & Export$/).click(); await p.waitForTimeout(400);
  await btnT(/^Export CSV$/).first().click(); await p.waitForTimeout(500);
  const csv = (await p.evaluate(() => window.__dl)).pop() || '';
  const head = csv.split('\n')[0];
  ok(/memberNo/.test(head) && /spouse/.test(head) && /custom: Favorite era/.test(head) && /Victorian/.test(csv) && /Kit Ames/.test(csv), 'contact CSV has member #, spouse/family links and custom fields');

  // ── 6. donor retention: the split, and no crash with rows (listName was shadowed)
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400);
  await pick('Donor retention (LYBUNT / SYBUNT)');
  const rt = await body();
  ok(/Repeat donors kept\s*100%/.test(rt) && /New donors kept\s*0%/.test(rt) && /First-time donors\s*1/.test(rt), 'retention split: Amy (repeat) kept, Zed (new last year) not, Dee first-time this year');
  ok(/Zane, Zed/.test(rt), 'LYBUNT table renders names (was a crash)');

  // ── 7. welcome calls
  await nav('', 'Dashboard');
  ok(/new donors? or members? to welcome/.test(await body()), 'Dashboard: new donors/members to welcome');
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400); await pick('Welcome calls');
  ok(/Donor, Dee[\s\S]*First gift/.test(await body()) && /New, Nia[\s\S]*New member/.test(await body()), 'Welcome calls lists Dee (first gift) and Nia (new member)');
  await p.locator('tr:has-text("Donor, Dee") button:has-text("Log call")').click(); await p.waitForTimeout(500);
  ok(!/Donor, Dee/.test(await body()), 'logging the call takes Dee off the list');
  d = await db(); ok((d.contacts.find((c) => c.id === 'don').commLog || [])[0].note === 'Welcome call', 'the call is in her communication log');

  // ── 8. saved selection: renewing within 60 days → in the Labels picker
  await nav('Correspondence', 'Letters');
  await btnT(/^Saved selections$/).click(); await p.waitForTimeout(300);
  await btnT(/^\+ New selection$/).click(); await p.waitForTimeout(300);
  await p.locator('input:not([aria-label="Search everything"])').filter({ hasText: '' }).first().fill('Renewing soon');
  await p.getByLabel('Renewal from (days)').fill('0'); await p.getByLabel('Renewal to (days)').fill('60'); await p.waitForTimeout(300);
  ok(/Matches today\s*1/.test(await body()), 'preview: Zed (renews in 40 days) only');
  await btnT(/^Save$/).click(); await p.waitForTimeout(400);
  await nav('Correspondence', 'Labels');
  ok(/Saved: Renewing soon\s*1/.test(await body()), 'the selection appears in Labels with its count');

  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 600)); process.exit(1); });
