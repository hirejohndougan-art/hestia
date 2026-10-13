const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.91 follow-ups: waitlist payment method, Grants pending, Customize checklist by item,
// inventory attachments as files, cash refunds out of the drawer, register dues/gifts recorded as such.
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const STRUCT = { stages: [{ name: 'Drafting', tone: 'orange' }, { name: 'Under review', tone: 'accent' }, { name: 'Awarded', tone: 'green' }, { name: 'Closed', tone: 'muted' }],
  deadlines: [], narrative: [], checklist: [{ section: 'Docs', items: ['A', 'B', 'C'] }], funderTypes: ['Foundation'], awardedStages: ['Awarded'], closedStages: ['Closed'] };
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }], contactTags: ['Member'],
  contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: '2030-01-01' },
    { id: 'c2', first: 'Wes', last: 'Wait', type: 'Individual', tags: [], family: [] }],
  events: [{ id: 'e1', name: 'Full Talk', date: '2030-05-01', time: '', location: '', capacity: 1, ticket: 10, notes: '', regs: [{ id: 'r1', name: 'Ann Alpha', contactId: 'c1', attended: false, paid: 10, method: 'Cash' }], waitlist: [{ id: 'w1', name: 'Wes Wait', contactId: 'c2', added: '2030-04-01' }], expenses: [] }],
  grants: [
    { id: 'g1', funder: 'Review Fund', program: '', funderType: 'Foundation', stage: 'Under review', amount: 5000, amountAwarded: 0, deadlines: {}, narrative: {}, structure: STRUCT,
      checklist: { Docs: [{ label: 'A', done: true, custom: false }, { label: 'X', done: true, custom: true }, { label: 'B', done: false, custom: false }, { label: 'C', done: true, custom: false }] }, budget: { lineItems: [] } },
    { id: 'g2', funder: 'Old Fund', program: '', funderType: 'Foundation', stage: 'Submitted', amount: 1000, amountAwarded: 0, deadlines: {}, narrative: {}, checklist: {}, budget: { lineItems: [] } } ],
  inventory: [{ id: 'i1', name: 'Old projector', cat: 'Equipment', location: 'Office', qty: 1, value: 100, acquired: '2020-01-01', source: 'Purchased', vendor: '', photo: PIXEL, receipt: true, receiptImg: PIXEL, notes: '' }],
  catalog: [{ id: 'p1', name: 'History mug', code: 'MUG1', price: 10, stock: 5, cat: 'Merch' }],
  discounts: [{ id: 'd-member', name: 'Member', kind: 'percent', amount: 10 }],
  posSettings: { taxRate: 10, taxDefaultOn: true } } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.__att = {}; window.__clean = null;
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '',
    saveAttachment: async ({ dataURL, prefix }) => { const name = 'att-' + prefix + '-' + Object.keys(window.__att).length + '.png'; window.__att[name] = dataURL; return { ok: true, name }; },
    readAttachment: async (n) => window.__att[n] ? { ok: true, dataURL: window.__att[n] } : { ok: false },
    openAttachment: async () => ({ ok: true }), cleanAttachments: async (keep) => { window.__clean = keep; return { ok: true, removed: 0 }; } };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1800);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  // 0. start-up: inline photo + receipt moved out of the data file
  let d = await data();
  const i1 = d.inventory[0];
  ok(!i1.photo && !i1.receiptImg && /^att-inv-/.test(i1.photoFile || '') && /^att-rcpt-/.test(i1.receiptFile || ''), 'start-up moves an inline photo and receipt into attachment files (' + JSON.stringify({ photoFile: i1.photoFile, receiptFile: i1.receiptFile, photo: (i1.photo || '').slice(0, 10) }) + ')');
  const kept = await p.evaluate(() => window.__clean);
  ok(Array.isArray(kept) && kept.includes(i1.photoFile) && kept.includes(i1.receiptFile), 'tidy keeps the files the data refers to');
  // 1. waitlist: "Give a place" asks how they paid
  await nav('Fundraising', 'Events');
  await p.locator('.hrow').filter({ hasText: 'Full Talk' }).first().click(); await p.waitForTimeout(400);
  await p.locator('button').filter({ hasText: /^Remove$/ }).first().evaluate(() => {}); // (layout settle)
  await btnT(/^Give a place$/).first().click(); await p.waitForTimeout(300);
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'Credit card' }) }).last().selectOption('Check'); await p.waitForTimeout(150);
  await p.locator('input[placeholder="e.g. 1042"]').last().fill('2207');
  await btnT(/^Give a place & charge \$10\.00$/).click(); await p.waitForTimeout(1300);
  d = await data();
  const pay = d.payments.find((x) => x.who === 'Wes Wait');
  ok(pay && pay.type === 'Check' && pay.checkNumber === '2207' && pay.src === 'event', 'waitlist promotion records the chosen method and check number (' + (pay && pay.type) + ')');
  // 2. Grants pending counts every "with the funder" stage
  await nav('Fundraising', 'Grants');
  ok(/\$6,?000(\.00)?\s*Pending/.test(await body()), 'Pending counts "Under review" and "Submitted" ($6,000)');
  // 3. per-grant Customize: edit/remove the template item, and the grant's matching entry follows
  await p.locator('.hrow').filter({ hasText: 'Review Fund' }).first().click(); await p.waitForTimeout(400);
  await btnT(/Customize/).first().click(); await p.waitForTimeout(400);
  await btnT(/^Checklist$/).first().click(); await p.waitForTimeout(300);
  const bInput = p.locator('input[value="B"]').first(); await bInput.fill('B2'); await p.waitForTimeout(1200);
  d = await data(); let cl = d.grants.find((g) => g.id === 'g1').checklist.Docs;
  ok(cl.map((x) => x.label).join(',') === 'A,X,B2,C' && cl[1].done && cl[0].done, 'renaming template item B renames the grant\'s B, not the custom item at that position (' + cl.map((x) => x.label + (x.done ? '✓' : '')).join(',') + ')');
  await p.locator('input[value="C"]').first().locator('xpath=..').locator('button').first().click(); await p.waitForTimeout(1200);
  d = await data(); cl = d.grants.find((g) => g.id === 'g1').checklist.Docs;
  ok(cl.map((x) => x.label).join(',') === 'A,X,B2', 'removing template item C removes the grant\'s C (' + cl.map((x) => x.label).join(',') + ')');
  // 4. inventory: a new photo is stored as a file
  await nav('Office', 'Supplies and Equipment').catch(async () => { await p.locator('button').filter({ hasText: /Supplies and Equipment/ }).first().click(); });
  await p.waitForTimeout(400);
  await btnT(/Add item|\+ Add/).first().click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="What is it?"]').fill('Ladder');
  await p.locator('input[type=file][accept="image/*"]').nth(1).setInputFiles({ name: 'l.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL.split(',')[1], 'base64') }); await p.waitForTimeout(800);
  await btnT(/^Save item$/).click(); await p.waitForTimeout(1300);
  d = await data(); const lad = d.inventory.find((x) => x.name === 'Ladder');
  ok(lad && !lad.photo && /^att-inv-/.test(lad.photoFile || ''), 'new inventory photo saved as a file, not in the data (' + (lad && lad.photoFile) + ')');
  ok(await p.locator('img[alt="Ladder"]').count() > 0, 'and shown from the file');
  // 5. register: discount only on shop items; dues and gift recorded as such, only when the sale completes
  await nav('Store', 'Register');
  await p.locator('input[placeholder="0.00"]').first().fill('100'); await btnT(/^Open drawer/).first().click(); await p.waitForTimeout(400);
  await p.locator('button.hrow:has-text("History mug")').click(); await p.waitForTimeout(150);
  await btnT(/^🎟️ Membership$/).click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await p.waitForTimeout(200); await p.locator('button:has-text("Ann Alpha")').first().click();
  await btnT(/^Add \$35\.00 to sale$/).click(); await p.waitForTimeout(400);
  const donBtn = btnT(/Donation$/).first(); await donBtn.click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await p.waitForTimeout(200); await p.locator('button:has-text("Ann Alpha")').first().click();
  await p.locator('.modal-card input[placeholder="0.00"]').first().fill('20');
  await btnT(/^Add .* to sale$/).last().click(); await p.waitForTimeout(400);
  await p.locator('select').filter({ has: p.locator('option[value="d-member"]') }).first().selectOption('d-member');
  await p.waitForTimeout(300);
  let t = await body();
  // mug 10 - 10% = 9, tax 10% = 0.90, + 35 + 20 = 64.90
  ok(/Total\s*\$64\.90/.test(t), 'member discount applies to the mug only; dues and gift untouched (total $64.90)');
  d = await data();
  ok(!d.donations || d.donations.length === 0, 'the gift isn\'t recorded until the sale is completed');
  await btnT(/Charge|Take payment|Tender|Continue to payment/i).first().click().catch(() => {}); await p.waitForTimeout(300);
  await p.locator('input[placeholder="0.00"]').last().fill('70'); await p.waitForTimeout(200);
  await btnT(/Complete|Finish|Record sale/i).first().click(); await p.waitForTimeout(1500);
  d = await data();
  const shop = d.payments.find((x) => x.src === 'sale' && /Shop sale/.test(x.what)); const dues = d.payments.find((x) => x.src === 'dues' && x.saleId);
  ok(shop && Math.abs(shop.amt - 9.9) < 0.001, 'shop sale payment is only the mug + tax ($9.90) (' + (shop && shop.amt) + ')');
  ok(dues && dues.amt === 35 && dues.contact === 'c1', 'dues recorded as a dues payment for Ann ($35)');
  const gift = (d.donations || []).find((x) => x.saleId);
  ok(gift && gift.amount === 20 && gift.method === 'Cash' && gift.contactId === 'c1', 'gift recorded at completion, paid by Cash');
  // 6. refunding that cash sale takes the cash out of the open drawer, and reverses each part
  await btnT(/New sale|Next sale|Done/i).first().click().catch(() => {});
  await nav('Reports', 'Sales & register'); await p.waitForTimeout(300);
  const sid = d.salesHistory[0].id;
  await p.locator(`tr.hrow:has-text("${sid}")`).first().click(); await p.waitForTimeout(300);
  await p.getByText('Refund / void').click(); await p.waitForTimeout(200); await btnT(/^Refund \$/).click(); await p.waitForTimeout(1300);
  d = await data();
  const rd = d.payments.filter((x) => x.refund && x.saleId === sid);
  ok(rd.some((x) => x.src === 'sale' && Math.abs(x.amt + 9.9) < 0.001) && rd.some((x) => x.src === 'dues' && x.amt === -35) && !(d.donations || []).some((x) => x.saleId === sid), 'refund reverses shop part and dues; the gift goes to Recently deleted');
  await nav('Store', 'Register'); await btnT(/^Start & End Day$/).first().click();
  await p.waitForTimeout(400);
  t = await body();
  ok(/Cash refunds \(1\)\s*−\$64\.90/.test(t) && /Expected in drawer \(cash\)\s*\$100\.00/.test(t), 'drawer: cash refund subtracted, expected back to $100.00');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
