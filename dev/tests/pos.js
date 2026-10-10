const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [ { id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active' } ],
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }], contactTags: ['Member'],
  catalog: [ { id: 'p1', name: 'History mug', code: 'MUG1', price: 10, stock: 2, cat: 'Merch' }, { id: 'p2', name: 'Postcard set', code: 'PC1', price: 5, stock: 9, cat: 'Postcards' } ],
  salesHistory: [
    { id: 'S0043', iso: '2026-09-01T15:00:00.000Z', dateStr: '9/1/2026', time: '10:00', lines: [{ id: 'p2', name: 'Postcard set', qty: 1, price: 5, ext: 5 }], subtotal: 5, tax: 0.41, total: 5.41, tender: 'Cash', tenderId: 'cash', taxed: true },
    { id: 'S0043', iso: '2026-09-02T15:00:00.000Z', dateStr: '9/2/2026', time: '10:00', lines: [{ id: 'p2', name: 'Postcard set', qty: 1, price: 5, ext: 5 }], subtotal: 5, tax: 0.41, total: 5.41, tender: 'Cash', tenderId: 'cash', taxed: true } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g,'\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  await nav('Store', 'Register');
  await p.locator('input[placeholder="0.00"]').first().fill('100'); await p.locator('button').filter({ hasText: /^Open drawer/ }).first().click(); await p.waitForTimeout(400);
  const mug = p.locator('button.hrow:has-text("History mug")');
  await mug.click(); await mug.click(); await mug.click(); await p.waitForTimeout(200);
  const body1 = await p.locator('body').innerText();
  ok(/Only 2 of History mug in stock/.test(body1), 'third mug refused: only 2 in stock');
  // membership line
  await p.locator('button').filter({ hasText: /^🎟️ Membership$/ }).click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await p.waitForTimeout(200); await p.locator('button:has-text("Ann Alpha")').first().click();
  await p.locator('button').filter({ hasText: /^Add \$35\.00 to sale$/ }).click(); await p.waitForTimeout(400);
  const body2 = await p.locator('body').innerText();
  // subtotal 20 + 35 = 55; tax only on 20 => 1.65; total 56.65
  ok(/Tax \(8\.25%\)\s*\$1\.65/.test(body2) && /Total\s*\$56\.65/.test(body2), 'membership not taxed: tax $1.65 on mugs only, total $56.65');
  await p.locator('button').filter({ hasText: /Charge|Take payment|Tender|Continue to payment/i }).first().click().catch(async () => {}); await p.waitForTimeout(300);
  if (!(await p.getByText('How did they pay?').count())) { const btns = await p.locator('button').allInnerTexts(); console.log('buttons', btns.filter(t=>/\$/.test(t)).slice(0,10)); }
  await p.locator('input[placeholder="0.00"]').last().fill('60'); await p.waitForTimeout(200);
  await p.locator('button').filter({ hasText: /Complete|Finish|Record sale/i }).first().click(); await p.waitForTimeout(1500);
  let d = await data();
  const mugStock = d.catalog.find((x) => x.id === 'p1').stock;
  ok(mugStock === 0, 'sale reduced mug stock 2 -> 0 (got ' + mugStock + ')');
  const newSale = d.salesHistory[0];
  ok(newSale.id === 'S0044', 'new sale number continues past history: ' + newSale.id);
  // refund one of the duplicate S0043 sales
  await nav('Reports', 'Sales & register'); await p.waitForTimeout(300);
  const rows = p.locator('tr.hrow:has-text("S0043")');
  ok(await rows.count() === 2, 'both old S0043 sales listed separately');
  await rows.nth(1).click(); await p.waitForTimeout(300);
  await p.getByText('Refund / void').click(); await p.waitForTimeout(200); await p.locator('button').filter({ hasText: /^Refund \$/ }).click(); await p.waitForTimeout(1200);
  d = await data();
  ok(d.salesHistory.filter((x) => x.id === 'S0043' && x.refunded).length === 1, 'refund marked exactly one S0043');
  ok(d.catalog.find((x) => x.id === 'p2').stock === 10, 'refund restocked postcard set 9 -> 10');
  // stock adjust logs reason
  await nav('Store', 'Shop Catalog'); await p.locator('tr:has-text("Postcard set") button:has-text("Adjust")').click(); await p.waitForTimeout(200);
  await p.locator('input[type=number]').last().fill('12'); await p.getByText('Save adjustment').click(); await p.waitForTimeout(1200);
  d = await data(); const pc = d.catalog.find((x) => x.id === 'p2');
  ok(pc.stock === 12 && (pc.stockLog || []).length === 1 && pc.stockLog[0].reason === 'Restock' && pc.stockLog[0].from === 10, 'adjustment saved with reason in stock log');
  await p.locator('tr:has-text("Postcard set") button:has-text("Edit")').click(); await p.waitForTimeout(300);
  ok(await p.locator('select').filter({ has: p.locator('option[value="Postcards"]') }).first().inputValue() === 'Postcards', 'item editor keeps the "Postcards" category');
  await p.getByText('Cancel', { exact: true }).click();
  // cash-out requires a count
  await nav('Store', 'Register'); await p.getByText('Start & End Day').click(); await p.waitForTimeout(300);
  await p.getByText('Count & close drawer').click(); await p.waitForTimeout(300);
  ok(await p.locator('button').filter({ hasText: /^Close drawer$/ }).isDisabled(), 'Close drawer disabled until cash is counted');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 400)); console.log(`${pass} passed, ${fail} failed`); process.exit(1); });
