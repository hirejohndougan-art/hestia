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
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close(); done();
})().catch(crash);
