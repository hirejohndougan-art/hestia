// The register, refunds and the shop catalog (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app } = require('./review2-kit');
const P = (id, first, last, x) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', ...x });
const BASE = { orgInfo: { name: 'Test Society' }, levels: [{ name: 'Individual', dues: 35, term: '1 year' }], contactTags: ['Member'], drawer: { till: 100, sales: [], refunds: [] },
  catalog: [{ id: 'p1', name: 'History mug', code: 'MUG1', price: 10, stock: 5, cat: 'Merch' }, { id: 'p2', name: 'Postcard set', code: 'PC1', price: 5, stock: 40, cat: 'Cards' }] };
(async () => {
  let a = await app({ ...BASE, contacts: [P('old', 'Olga', 'Old', { memberNo: '1001' })] }); let p = a.p;
  const memberLine = async (name) => { await p.locator('button').filter({ hasText: /Membership$/ }).filter({ hasText: '🎟' }).last().click(); await p.waitForTimeout(300); await p.locator('button', { hasText: /^New person$/ }).click();
    await p.locator('input[placeholder="First Last"]').fill(name); await p.locator('button', { hasText: /^Add \$35\.00 to sale$/ }).click(); await p.waitForTimeout(300); };
  const payBy = async (kind, ref) => { await p.locator('button', { hasText: /^Take payment/ }).click(); await p.waitForTimeout(200);
    if (kind === 'Cash') await p.locator('input[placeholder="0.00"]').last().fill('500'); else { await p.locator('button', { hasText: new RegExp('^' + kind + '$') }).click(); await p.locator('input[placeholder="Check no."], input[placeholder^="Last 4"]').fill(ref || '77'); }
    await p.locator('button', { hasText: /^Record sale$/ }).click(); await p.waitForTimeout(300); };
  await a.nav('Register'); await memberLine('Nan New'); await memberLine('Ned New'); await payBy('Cash');
  let d = await a.data(); const nos = d.contacts.map((c) => c.memberNo);
  ok(nos.length === 3 && new Set(nos).size === 3, 'two new members in one sale get different member numbers (' + nos.join(', ') + ')');
  // a gift and dues paid by check
  await p.locator('button', { hasText: /^New sale$/ }).click(); await p.waitForTimeout(200);
  await memberLine('Cal Check'); await p.locator('button').filter({ hasText: '🎁' }).last().click(); await p.waitForTimeout(300);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Olga'); await p.waitForTimeout(250); await p.locator('button', { hasText: 'Olga Old' }).first().click();
  await p.locator('.modal-card input[type=number]').first().fill('50'); await p.locator('button', { hasText: /^Add \$50\.00 to sale$/ }).click(); await p.waitForTimeout(300);
  await payBy('Check', '4321'); d = await a.data();
  ok(d.contacts.find((c) => c.first === 'Cal').terms[0].tender === 'Check', 'dues paid by check at the register say Check in the membership history');
  await a.report('financial', 'deposits');
  const giftRow = await p.locator('tr', { hasText: 'Donation' }).first().innerText();
  ok(d.donations[0].checkNumber === '4321' && /4321/.test(giftRow) && !/missing/.test(giftRow), "a gift paid by check at the register keeps its check number, so the deposit slip doesn't say \"missing\"");
  // refund the check sale
  await a.report('pos'); await p.locator('tr.hrow').filter({ hasText: d.salesHistory[0].id }).first().click(); await p.waitForTimeout(300);
  await p.getByText('Refund / void').click(); await p.waitForTimeout(200); await p.locator('button', { hasText: /^Refund \$/ }).click(); d = await a.data();
  const back = d.payments.find((x) => x.refund && x.src === 'dues');
  ok(back.who === 'Cal Check' && back.amt === -35 && back.contact === d.contacts.find((c) => c.first === 'Cal').id && !back.receiptNo, 'refunded dues are listed under the person who paid, not "Walk-in" (' + back.who + ')');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close();

  // ── a price list (no stock column) updating the catalog ──
  a = await app({ ...BASE, contacts: [] }); p = a.p;
  await a.nav('Settings'); await p.locator('main button, button', { hasText: /^Import & [Ee]xport/ }).last().click(); await p.waitForTimeout(300);
  await p.locator('select').first().selectOption('Shop catalog'); await p.waitForTimeout(200); await p.locator('button', { hasText: /^Import CSV$/ }).click(); await p.waitForTimeout(200);
  await p.locator('input[type=file]').first().setInputFiles({ name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from('code,name,price\nMUG1,History mug,12.50\n') }); await p.waitForTimeout(400);
  await p.locator('button', { hasText: /^Update$/ }).click(); await p.locator('button', { hasText: /^Import 1 item$/ }).click(); d = await a.data();
  const mug = d.catalog.find((x) => x.id === 'p1');
  ok(mug.price === 12.5 && mug.stock === 5 && mug.cat === 'Merch', 'updating prices from a CSV keeps the stock count and category (' + mug.price + ', ' + mug.stock + ', ' + mug.cat + ')');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close();

  // ── typing a price with cents in the item editor ──
  a = await app({ ...BASE, contacts: [] }); p = a.p;
  await a.nav('Shop Catalog'); await p.locator('tr', { hasText: 'History mug' }).locator('button', { hasText: /^Edit$/ }).click(); await p.waitForTimeout(200);
  const price = p.locator('input[type=number]').first(); const got = [];
  for (const v of ['12.05', '10.00', '0.50']) { await price.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(v); got.push(+(await price.inputValue())); }
  ok(got.join() === '12.05,10,0.5', 'typing 12.05, 10.00 and 0.50 as a price gives those prices, not 125 or 100 (' + got.join(', ') + ')');
  await price.click(); await p.keyboard.press('Control+A'); await p.keyboard.type('12.05'); await p.locator('button', { hasText: /^Save item$/ }).click(); d = await a.data();
  ok(d.catalog.find((x) => x.id === 'p1').price === 12.05, 'and saves $12.05');
  await a.close();

  // ── Sales records: a refunded sale isn't in the totals ──
  const sale = (n, total, x) => ({ id: 'S00' + n, iso: '2026-09-0' + (n - 50) + 'T15:00:00.000Z', dateStr: '9/' + (n - 50) + '/2026', time: '10:00', lines: [{ id: 'p2', name: 'Postcard set', qty: 1, price: total, ext: total }], subtotal: total, tax: 0, total, tender: 'Cash', tenderId: 'cash', taxed: false, ...x });
  a = await app({ ...BASE, contacts: [], salesHistory: [sale(51, 5), sale(52, 100, { refunded: true })] }); p = a.p;
  await a.report('pos'); await p.locator('input[placeholder^="Receipt number"]').fill('Postcard'); await p.waitForTimeout(300);
  ok(/\$5\.00\s*Matching \(2\)/i.test(await a.body()), 'Sales records: "Matching" leaves out the refunded $100 sale');
  await p.locator('button', { hasText: /^Print list$/ }).click(); await p.waitForTimeout(700);
  let txt = ''; for (const f of p.frames()) txt += await f.locator('body').innerText().catch(() => '');
  ok(/refunded sales left out\)\s*\$5\.00/.test(txt), 'Sales records: so does the printed total');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close(); done();
})().catch(crash);
