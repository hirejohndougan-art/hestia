const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
// a background check that expires in 15 days from whenever the test runs (a fixed date went stale)
const SOON = (() => { const d = new Date(); d.setDate(d.getDate() + 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [
    { id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: ['Member', 'Volunteer'], family: [], level: 'Family', status: 'active', joined: '2024-03-01', addr1: '1 Main St', city: 'Dickinson', state: 'TX', zip: '77539', vol: { status: 'Active', bgCheck: true, bgCheckDate: '2024-10-01', bgCheckExpires: SOON } },
    { id: 'c2', first: 'Bob', last: 'Beta', type: 'Individual', email: 'bob@x.org', tags: ['Donor'], family: [] },
    { id: 'c3', first: 'Cara', last: 'Gamma', type: 'Individual', email: 'cara@x.org', tags: [], family: [] } ],
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }],
  contactTags: ['Member', 'Donor', 'Volunteer'],
  donations: [
    { id: 'dA', contact: 'Bob Beta', contactId: 'c2', amount: 100, fund: 'General', method: 'Check', note: '1001', date: '2025-11-02', ack: true, receiptNo: '2025-0001' },
    { id: 'dB', contact: 'Ann Alpha', contactId: 'c1', amount: 250, fund: 'General', method: 'Cash', date: '2026-09-15', ack: false, receiptNo: '2026-0001' } ],
  payments: [ { id: 'p1', who: 'Ann Alpha', contact: 'c1', what: 'Family membership dues', amt: 60, type: 'Check', checkNumber: '555', date: '2026-09-20', src: 'dues' } ],
  volHours: [ { id: 'h1', volId: 'c1', date: '2026-09-01', hours: 3 } ],
  events: [ { id: 'e1', name: 'Gala', date: '2026-11-01', capacity: 0, ticket: 100, regs: [], waitlist: [] } ],
  orgInfo: { name: 'Dickinson Historical Society', addr1: '218 FM 517 W', city: 'Dickinson', state: 'TX', zip: '77539', ein: '12-3456789' } } };
const mock = (opts) => {
  const KEY = 'hx';
  if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.__backupPayload = null; window.__saves = 0;
  window.hestia = { isDesktop: true,
    load: async () => opts.locationUnavailable ? { locationUnavailable: 'Z:\\Shared\\Hestia' } : opts.readOnly ? { ...JSON.parse(localStorage.getItem(KEY)), _meta: { readOnly: true, lockedBy: { host: 'FRONTDESK', user: 'staff', since: new Date().toISOString() } } } : JSON.parse(localStorage.getItem(KEY)),
    save: async (d) => { window.__saves++; localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; },
    saveSync: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; },
    backup: async (json) => { window.__backupPayload = json; return { ok: true }; },
    getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({ ok: true, time: Date.now() }), backupStatus: async () => ({}),
    getDataLocation: async () => ({ dir: 'C:\\Users\\x\\AppData\\Roaming\\Hestia', shared: false }), retryLock: async () => ({ readOnly: true, lockedBy: { host: 'FRONTDESK' } }),
    appLockStatus: async () => ({ enabled: !!opts.locked }), appLockVerify: async (pw) => ({ ok: pw === 'secret1' }), appLockSet: async () => ({ ok: true }),
    notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false };
};
(async () => {
  const b = await chromium.launch();
  const open = async (opts = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true });
    await ctx.addInitScript(mock, { seed: SEED, ...opts });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.__errs = []; p.on('pageerror', (e) => p.__errs.push(e.message.slice(0, 160)));
    await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1300); return p;
  };
  const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const settle = (p) => p.waitForTimeout(1300);
  const grp = async (p, g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (p, g, item) => { await require('./pw').go(p, item); await p.waitForTimeout(300); };
  const report = async (p, cat, title) => { await nav(p, '', 'Reports'); await require('./pw').reportCat(p, ({ 'Membership & contacts': 'contact', Financial: 'financial' })[cat] || cat); await p.waitForTimeout(400); await p.locator(`[data-report="${RID[title] || title}"]`).first().click(); await p.waitForTimeout(500); };
  const frameText = async (p) => { let t = ''; for (const fr of p.frames()) { try { t += await fr.locator('body').innerText(); } catch (e) {} } return t; };
  const closePreview = async (p) => { const c = p.getByText('Cancel', { exact: true }); if (await c.count()) await c.last().click(); await p.waitForTimeout(250); };
  const confirmYes = async (p) => { const btns = p.locator('button').filter({ hasText: /^(OK|Yes|Confirm|Continue)$/ }); await btns.last().click(); await p.waitForTimeout(300); };

  let p = await open();
  // --- full manual backup payload ---
  await nav(p, '', 'Settings'); await p.locator('button').filter({ hasText: /^\s*Backup & Restore\s*$/ }).first().click(); await p.waitForTimeout(400);
  await p.getByText('Save a backup file…').click(); await p.waitForTimeout(400);
  const bp = JSON.parse(await p.evaluate(() => window.__backupPayload) || '{}');
  ok(bp.data && Array.isArray(bp.data.events) && Array.isArray(bp.data.volHours) && Array.isArray(bp.data.visitorLog) && bp.data.settings, 'manual backup holds every collection (events, volHours, visitorLog, settings)');
  ok(await p.getByText('Second copy, off this hard drive').count() === 1, 'second backup location panel shown');
  ok(await p.getByText('Where your data lives').count() === 1 && await p.getByText('Password to open Hestia').count() === 1, 'data location + app password panels shown');

  // --- delete contact -> bin -> restore ---
  await nav(p, 'People', 'Contacts'); await p.locator('tr.hrow:has-text("Ann Alpha")').first().click(); await p.waitForTimeout(400);
  await p.locator('button[aria-haspopup=menu]').filter({ hasText: /^More/ }).first().click(); await p.waitForTimeout(200); // Delete lives in More since (after 0.9.116) (57)
  await p.locator('[role=menuitem]').filter({ hasText: /^Delete$/ }).first().click(); await p.waitForTimeout(300);
  ok((await p.locator('body').innerText()).includes('Recently deleted'), 'delete dialog mentions Recently deleted');
  await confirmYes(p); await settle(p);
  let d = await data(p);
  ok(!d.contacts.some((c) => c.id === 'c1') && !d.volHours.some((h) => h.volId === 'c1') && d.deletedBin.length === 1, 'contact + hours removed, bin has 1');
  await nav(p, '', 'Settings'); await p.locator('button').filter({ hasText: /^\s*Recently deleted\s*$/ }).first().click(); await p.waitForTimeout(300);
  await p.getByText('Restore', { exact: true }).first().click(); await settle(p);
  d = await data(p);
  ok(d.contacts.some((c) => c.id === 'c1') && d.volHours.some((h) => h.volId === 'c1') && d.deletedBin.length === 0, 'restore brings back contact and volunteer hours');

  // --- giving page: in-kind split, appeal, supplies ---
  await nav(p, 'Fundraising', 'Giving');
  await p.getByRole('button', { name: 'Record gift' }).first().click(); await p.waitForTimeout(300);
  await p.getByText('Donated items', { exact: true }).click();
  await p.locator('input[placeholder="Type a name or email…"]').last().fill('Bob'); await p.waitForTimeout(200); await p.locator('button:has-text("Bob Beta")').last().click();
  await p.locator('textarea').last().fill('Samsung 55" TV with remote');
  await p.locator('input[type=number]').last().fill('200');
  await p.getByText('Fund, appeal, tribute and more').click(); await p.locator('input[placeholder="or new appeal name"]').fill('Fall drive'); await p.getByText('Add', { exact: true }).click();
  await p.getByText('Also add it to').click();
  await p.getByText('Save only').click(); await settle(p);
  d = await data(p);
  const tv = d.donations.find((x) => x.inkind);
  ok(tv && tv.amount === 200 && tv.appealId && d.appeals.length === 1, 'in-kind gift saved with appeal');
  ok((d.inventory || []).some((i) => /Samsung/.test(i.name) && i.source === 'Donated' && i.value === 200), 'TV added to Supplies and Equipment');
  await require('./pw').tab(p, 'Funds and appeals'); const gtxt = await p.locator('body').innerText();
  ok(gtxt.includes('$350.00') && /All money gifts/.test(gtxt) && gtxt.includes('$200.00') && /Donated items \(1\)/.test(gtxt), 'Giving totals: cash $350 separate from in-kind $200');

  // --- treasurer includes Giving-page donations ---
  await report(p, 'Financial', "Treasurer's report (income by category)");
  let rt = await p.locator('body').innerText();
  ok(/Donations\s+2\s+\$350\.00/.test(rt) && /Total cash income\s+\$410\.00/.test(rt), "Treasurer's report includes Giving-page donations ($350 + $60 dues)");
  // fiscal buttons
  ok(await p.locator('button').filter({ hasText: /^This year \(\d{4}\)$/ }).count() === 1, 'This year button present (calendar fiscal year)');

  // --- deposits ---
  await report(p, 'Financial', 'Bank deposits');
  ok(/Not yet deposited/.test(await p.locator('body').innerText()), 'deposits screen renders');
  const nPending = await p.locator('table input[type=checkbox]').count();
  ok(nPending === 3, `3 undeposited cash/check items (got ${nPending})`);
  await p.getByText('Record deposit & print slip').click(); await p.waitForTimeout(300); await confirmYes(p); await p.waitForTimeout(600);
  const slip = await frameText(p); ok(/Bank deposit/.test(slip) && slip.includes('1001') && slip.includes('555') && slip.includes('$410.00'), 'deposit slip lists checks #1001, #555 and total $410');
  await closePreview(p); await settle(p);
  d = await data(p); ok(d.deposits.length === 1 && d.deposits[0].items.length === 3, 'deposit recorded with 3 items');

  // --- accounting export ---
  await report(p, 'Financial', 'Accounting export (CSV)');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button').filter({ hasText: /^Download CSV/ }).click()]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8');
  ok(csv.split(/\r?\n/)[0].startsWith('Date,Income category') && /Membership dues/.test(csv) && /Donations/.test(csv) && !/Samsung/.test(csv), 'accounting CSV has dues + donations, excludes in-kind by default');

  // --- other new reports render ---
  for (const [cat, t, needle] of [['Financial', 'Year over year', 'Total cash income'], ['Membership & contacts', 'Giving by appeal', 'Fall drive'], ['Membership & contacts', 'Donor retention (LYBUNT / SYBUNT)', 'LYBUNT'], ['Membership & contacts', 'Planned giving', 'Planned gifts (bequests)'], ['Membership & contacts', 'Volunteer background checks', 'expires in']]) {
    await report(p, cat, t); ok((await p.locator('body').innerText()).includes(needle), `report renders: ${t}`);
  }

  // --- event ticket value + receipt ---
  await nav(p, 'Fundraising', 'Events'); await p.getByText('Gala').first().click(); await p.waitForTimeout(400);
  ok((await p.locator('body').innerText()).includes('IRS requires a written statement'), 'event >$75 without value shows disclosure warning');
  await p.locator('button').filter({ hasText: /^\s*(✏️\s*)?Edit\s*$/ }).first().click(); await p.waitForTimeout(300);
  await p.locator('input[placeholder="e.g. 40"]').fill('40'); await p.locator('input[placeholder="e.g. dinner and wine"]').fill('dinner');
  await p.getByText('Save event').click(); await p.waitForTimeout(400);
  if (!(await p.getByText('Register someone').count())) { await p.getByText('Gala').first().click(); await p.waitForTimeout(300); }
  await p.getByText('Guest', { exact: true }).click(); await p.locator('input[placeholder="First Last"]').fill('Dana Delta');
  await p.locator('select').filter({ has: p.locator('option:text-is("Check")') }).last().selectOption('Check');
  await p.locator('input[placeholder="e.g. 1042"]').fill('2002');
  await p.locator('button').filter({ hasText: /^Register & charge/ }).click(); await settle(p);
  d = await data(p); const pay = d.payments.find((x) => x.what === 'Event: Gala');
  ok(pay && pay.type === 'Check' && pay.checkNumber === '2002' && pay.amt === 100, 'ticket payment recorded as Check #2002');
  await p.getByText('Receipt', { exact: true }).first().click(); await p.waitForTimeout(500);
  const rc = await frameText(p); ok(/Tax-deductible portion\s*\$60\.00/.test(rc) && /excess of the amount paid/.test(rc), 'ticket receipt states $60 deductible');
  await closePreview(p);

  // --- visitor log + research ---
  await nav(p, 'Museum', 'Visitor Log');
  await p.getByText('Group, note or another day').click(); await p.locator('input[placeholder="0"]').first().fill('12'); await p.locator('input[placeholder="0"]').nth(1).fill('5');
  await p.locator('button').filter({ hasText: /^Add 17 visitors$/ }).click(); await settle(p);
  d = await data(p); ok(d.visitorLog.length === 1 && d.visitorLog[0].adults === 12 && d.visitorLog[0].children === 5, 'visitor entry saved (12 adults, 5 children)');
  await nav(p, 'Museum', 'Research Requests'); await p.getByText('Add a request').click(); await p.waitForTimeout(300);
  await p.locator('input').filter({ hasNot: p.locator('xx') }).nth(1); // noop
  const fields = p.locator('label:has-text("Name") + input, label:has-text("Name") ~ input');
  await p.getByLabel ? null : null;
  await p.locator('div:has(> label:text-is("Name")) input').first().fill('Linda Hargrove');
  await p.locator('input[placeholder^="e.g. Family of"]').fill('Hargrove farm 1900s');
  await p.getByText('Save', { exact: true }).click(); await settle(p);
  d = await data(p); ok(d.researchRequests.length === 1 && d.researchRequests[0].topic === 'Hargrove farm 1900s', 'research request saved');

  // --- planned gift + gift membership ---
  await nav(p, 'People', 'Contacts'); await p.locator('tr.hrow:has-text("Bob Beta")').first().click(); await p.waitForTimeout(300);
  await p.locator('button').filter({ hasText: /^\s*(✏️\s*)?Edit\s*$/ }).first().click(); await p.waitForTimeout(300);
  await p.getByText('Planned gift (bequest or estate plan)').click(); await p.getByText('Save contact').click(); await settle(p);
  d = await data(p); ok(d.contacts.find((c) => c.id === 'c2').planned.status === 'Interested', 'planned gift saved on contact');
  // dashboard nudge for background check
  await nav(p, '', 'Dashboard'); ok(/volunteer background check/i.test(await p.locator('body').innerText()), 'dashboard nudges expiring background check');
  { const real = p.__errs.filter((e) => !/sandboxed and lacks the 'allow-same-origin'/.test(e)); ok(real.length === 0, 'no page errors (ignoring the test mock running inside the sandboxed print preview): ' + JSON.stringify(real)); }

  // --- read-only mode ---
  let q = await open({ readOnly: true });
  ok((await q.locator('body').innerText()).includes('Read-only.') && (await q.locator('body').innerText()).includes('FRONTDESK'), 'read-only banner names the other computer');
  await nav(q, 'People', 'Contacts'); await q.locator('tr.hrow').first().click(); await q.waitForTimeout(300);
  await q.locator('button').filter({ hasText: /^\s*(✏️\s*)?Edit\s*$/ }).first().click(); await q.getByText('Save contact').click(); await q.waitForTimeout(1500);
  ok(await q.evaluate(() => window.__saves) === 0, 'read-only: no saves sent');
  // --- lock screen ---
  q = await open({ locked: true });
  ok((await q.locator('body').innerText()).includes('Hestia is locked'), 'lock screen shown');
  await q.locator('input[type=password]').fill('wrong'); await q.getByText('Unlock').click(); await q.waitForTimeout(300);
  ok((await q.locator('body').innerText()).includes('isn’t right'), 'wrong password rejected');
  await q.locator('input[type=password]').fill('secret1'); await q.getByText('Unlock').click(); await q.waitForTimeout(500);
  ok((await q.locator('body').innerText()).includes('Dashboard'), 'right password unlocks');
  ok(await q.locator('button').filter({ hasText: /^\s*Lock$/ }).count() === 1, 'Lock button in menu');
  // --- location unavailable ---
  q = await open({ locationUnavailable: true });
  ok((await q.locator('body').innerText()).includes('Can’t reach Hestia’s data folder'), 'unreachable shared folder stops with a clear screen');
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 400)); console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); });
