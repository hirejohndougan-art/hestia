const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.100: several pledges with gifts toward them, reminders and write-off; recurring next-gift
// dates; soft credit to a contact; fund editor with account codes; batch entry against a deposit
// slip; donation import with matching and duplicate review; member visits in the Visitor Log.
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const m = (id, first, last, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Donor'], family: [], ...A(id + ' St'), ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [
    m('pat', 'Pat', 'Pledger', { pledge: { amount: 25, frequency: 'monthly', total: 300, start: iso(-120) } }),   // the old single pledge
    m('rae', 'Rae', 'Recurring'),
    m('sam', 'Sam', 'Solicitor'),
    m('mia', 'Mia', 'Member', { tags: ['Member'], level: 'Individual', status: 'active', renews: iso(200), memberNo: '1007' }),
    m('ivy', 'Ivy', 'Import') ],
  donations: [
    { id: 'g1', contact: 'Pat Pledger', contactId: 'pat', amount: 25, fund: 'General', method: 'Check', date: iso(-100) },
    { id: 'g2', contact: 'Rae Recurring', contactId: 'rae', amount: 20, fund: 'General', method: 'Cash', date: iso(-50), recurring: true, recurFreq: 'monthly' },
    { id: 'g3', contact: 'Ivy Import', contactId: 'ivy', amount: 40, fund: 'Building', method: 'Check', date: '2024-05-01' } ],
  letterTemplates: [{ id: 't1', name: 'Pledge reminder', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, your next {pledge_amount} is due {pledge_next_due}; balance {pledge_balance}.</p>' }] } };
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
  const openContact = async (name) => { await nav('People', 'Contacts'); await p.locator(`tr.hrow:has-text("${name}")`).first().click(); await p.waitForTimeout(500); };
  const pick = async (title) => { await p.locator(`[data-report="${RID[title] || title}"]`).first().click(); await p.waitForTimeout(400); };

  // ── 1. the old single pledge still shows, with progress since its start
  await openContact('Pat Pledger');
  let t = await body();
  ok(/Pledges[\s\S]*\$25\.00 monthly[\s\S]*\$25\.00 paid of \$300\.00/.test(t), 'the old pledge shows with $25 of $300 paid');
  // ── 2. add a second pledge, then a gift toward it
  await btnT(/^\+ Add pledge$/).click(); await p.waitForTimeout(300);
  await p.getByLabel('Pledge amount').fill('50'); await p.getByLabel('Pledge total').fill('300');
  await p.locator('.modal-card input[type=date]').fill(iso(-62));
  await btnT(/^Add pledge$/).click(); await p.waitForTimeout(500);
  let d = await db(); let pat = d.contacts.find((c) => c.id === 'pat');
  ok(Array.isArray(pat.pledges) && pat.pledges.length === 2 && !pat.pledge && pat.pledges.find((x) => x.amount === 25).legacyCount, 'two pledges now; the old one converted and still counts its gifts');
  const newPl = pat.pledges.find((x) => x.amount === 50);
  await nav('Fundraising', 'Giving');
  await btnT(/^\+ Record donation$/).click(); await p.waitForTimeout(300);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Pat'); await p.waitForTimeout(200); await p.locator('button:has-text("Pat Pledger")').first().click(); await p.waitForTimeout(300);
  const toward = p.getByLabel('Toward pledge');
  ok(await toward.count() === 1, 'recording a gift from someone with open pledges asks "Toward a pledge?"');
  await toward.selectOption(newPl.id);
  await p.locator('input[placeholder="0.00"]').first().fill('50');
  await btnT(/^Record \$/).last().click(); await p.waitForTimeout(600);
  d = await db(); const gift = d.donations.find((x) => x.contactId === 'pat' && x.amount === 50);
  ok(gift && gift.pledgeId === newPl.id, 'the gift is linked to the pledge');
  await openContact('Pat Pledger');
  t = await body();
  ok(/\$50\.00 paid of \$300\.00 · balance \$250\.00 · next payment/.test(t) && /payment overdue/.test(t), 'pledge shows $50 paid, $250 balance, and the second payment overdue');
  // ── 3. dashboard, report, reminder letter
  await nav('', 'Dashboard');
  ok(/pledge payments? due/.test(await body()), 'Dashboard lists pledge payments due');
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400); await pick('Pledges');
  await btnT(/^Print$/).click(); await p.waitForTimeout(600);
  let doc = await lastDoc();
  ok(/Pat Pledger|Pledger, Pat/.test(doc) && /\$250\.00/.test(doc) && /overdue/.test(doc), 'Pledges report lists balance and overdue payment');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  await nav('Correspondence', 'Letters');
  await btnT(/^Generate$/).first().click(); await p.waitForTimeout(400);
  await btnT(/^A group$/).click(); await p.waitForTimeout(200);
  await p.locator('select').filter({ has: p.locator('option[value="pledges_due"]') }).first().selectOption('pledges_due'); await p.waitForTimeout(300);
  ok(/Print 1 letter/.test(await body()), 'Letters group "Pledge payments due" has Pat');
  await btnT(/^Print 1 letter/).click(); await p.waitForTimeout(600);
  doc = await lastDoc();
  ok(/your next \$25\.00 is due/.test(doc) || /your next \$50\.00 is due/.test(doc), 'pledge merge fields fill in: ' + (doc.match(/your next[^<]*/) || [''])[0]);
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  await p.locator('button').filter({ hasText: /Back$/ }).first().click().catch(() => {}); await p.waitForTimeout(300);

  // ── 4. recurring donor late
  await nav('Fundraising', 'Giving');
  ok(/Rae Recurring[\s\S]{0,120}overdue — expected/.test(await body()), "Rae's monthly gift is overdue (last one 50 days ago)");
  await nav('', 'Dashboard');
  ok(/recurring donor's next gift is overdue/.test(await body()), 'Dashboard flags the late recurring donor');

  // ── 5. funds editor: rename moves gifts, account code goes to the accounting export
  await nav('Fundraising', 'Giving');
  await btnT(/^Edit funds$/).click(); await p.waitForTimeout(300);
  await p.getByLabel('Fund name Building').fill('Building Fund'); await p.getByLabel('Fund name Building').blur().catch(() => {}); await p.keyboard.press('Tab'); await p.waitForTimeout(400);
  await p.getByLabel('Account code for General').fill('4010'); await p.waitForTimeout(400);
  d = await db();
  ok(d.donations.find((x) => x.id === 'g3').fund === 'Building Fund' && d.orgInfo.funds.find((f) => f.name === 'General').code === '4010', 'renaming moved the gift; account code saved');
  await nav('', 'Reports'); await p.locator('[data-report-cat="financial"]').click(); await p.waitForTimeout(400); await pick('Accounting export (CSV)');
  await p.locator('input[type=date]').first().fill('2020-01-01'); await p.waitForTimeout(200);
  await btnT(/^Download CSV/).first().click(); await p.waitForTimeout(500);
  const acsv = (await p.evaluate(() => window.__dl)).pop() || '';
  ok(/Account code/.test(acsv.split('\n')[0]) && /,General,4010,/.test(acsv), 'accounting export has the account code column');

  // ── 6. batch entry against a deposit slip
  await nav('Fundraising', 'Giving');
  await btnT(/^Enter a batch$/).click(); await p.waitForTimeout(300);
  await p.getByLabel('Deposit slip total').fill('110');
  const searches = p.locator('input[placeholder="Type a name or email…"]');
  await searches.nth(0).fill('Sam'); await p.waitForTimeout(200); await p.locator('button:has-text("Sam Solicitor")').first().click(); await p.waitForTimeout(200);
  await p.getByLabel('Amount 1').fill('60'); await p.getByLabel('Check number 1').fill('1201');
  await searches.nth(0).fill('Mia'); await p.waitForTimeout(200); await p.locator('button:has-text("Mia Member")').first().click(); await p.waitForTimeout(200);
  await p.getByLabel('Amount 2').fill('40'); await p.waitForTimeout(200);
  ok(/\$10\.00 short of the deposit slip/.test(await body()), 'shows the batch is $10 short of the slip');
  await p.getByLabel('Amount 2').fill('50'); await p.waitForTimeout(200);
  ok(/matches the deposit slip/.test(await body()), 'then matches');
  await btnT(/^Save 2 gifts$/).click(); await p.waitForTimeout(600);
  d = await db(); ok(d.donations.filter((x) => x.contactId === 'sam' || x.contactId === 'mia').length === 2 && d.donations.some((x) => x.contactId === 'sam' && x.checkNumber === '1201'), 'two gifts saved, check number kept');

  // ── 7. soft credit to a contact shows on their timeline
  await btnT(/^\+ Record donation$/).click(); await p.waitForTimeout(300);
  await searches.nth(0).fill('Mia'); await p.waitForTimeout(200); await p.locator('button:has-text("Mia Member")').first().click(); await p.waitForTimeout(200);
  await p.locator('input[placeholder="0.00"]').first().fill('100');
  await p.locator('input[placeholder="Credit to a contact: type a name…"]').fill('Sam'); await p.waitForTimeout(200); await p.locator('button:has-text("Sam Solicitor")').first().click(); await p.waitForTimeout(200);
  await btnT(/^Record \$/).last().click(); await p.waitForTimeout(600);
  d = await db(); ok(d.donations.some((x) => x.contactId === 'mia' && x.amount === 100 && x.softCreditId === 'sam'), 'soft credit linked to Sam\'s record');
  await openContact('Sam Solicitor');
  ok(/Soft credit[\s\S]{0,60}\$100\.00 from Mia Member/.test(await body()), "Sam's timeline shows the soft credit");

  // ── 8. donation import: match by email and name, flag a duplicate
  await nav('', 'Settings'); await btnT(/^Import & Export$/).click(); await p.waitForTimeout(300);
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'Donations' }) }).first().selectOption({ label: 'Donations' }); await p.waitForTimeout(200);
  await btnT(/^Import CSV$/).click(); await p.waitForTimeout(300);
  const csvText = 'Donor,Email,Amount,Date,Fund\nSomebody,rae@x.org,30,2025-02-01,General\nIvy Import,,40,2024-05-01,Building Fund\nNew Person,,15,2025-03-03,General\n';
  await p.locator('input[type=file]').setInputFiles({ name: 'gifts.csv', mimeType: 'text/csv', buffer: Buffer.from(csvText) }); await p.waitForTimeout(600);
  t = await body();
  ok(/Import 2 gifts/.test(t) && /duplicate\?/.test(t), 'two gifts to import; Ivy\'s matches a gift already recorded and is held back');
  ok(/email/.test(t) && /no match/.test(t), 'shows how each row matched');
  await btnT(/^Import 2 gifts$/).click(); await p.waitForTimeout(300); await btnT(/^OK$/).click(); await p.waitForTimeout(400);
  await btnT(/^OK$/).first().click().catch(() => {}); await p.waitForTimeout(400);
  d = await db();
  ok(d.donations.some((x) => x.contactId === 'rae' && x.amount === 30 && x.ack && x.imported) && d.donations.some((x) => !x.contactId && x.contact === 'New Person' && x.amount === 15) && d.donations.filter((x) => x.contactId === 'ivy').length === 1, 'imported: Rae by email (marked thanked), New Person by name only, no duplicate for Ivy');

  // ── 9. member visit by number
  await nav('Museum', 'Visitor Log');
  await p.getByLabel('Member # or scan card').fill('1007'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok(/Current member/.test(await body()), 'scanning 1007 finds Mia and shows she is current');
  await p.getByLabel('Party size').fill('2');
  await btnT(/^Record visit$/).click(); await p.waitForTimeout(500);
  d = await db(); const v = (d.visitorLog || [])[0] || {};
  ok(v.memberId === 'mia' && v.adults === 2, 'visit recorded for Mia, party of 2');
  await openContact('Mia Member');
  ok(/Museum visits\s*1 this year/.test(await body()), "Mia's record shows her visits");

  // ── 10. write off the rest of a pledge
  await openContact('Pat Pledger');
  await btnT(/^Write off balance$/).last().click(); await p.waitForTimeout(300); await btnT(/^OK$/).click(); await p.waitForTimeout(500);
  d = await db(); pat = d.contacts.find((c) => c.id === 'pat');
  ok(pat.pledges.some((x) => x.status === 'written off' && x.writtenOff > 0), 'a pledge balance can be written off');

  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 600)); process.exit(1); });
