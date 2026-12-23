// Families, spouses, lists and saved selections (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app, lib } = require('./review2-kit');
const P = (id, first, last, x) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', addr1: id + ' St', city: 'Dickinson', state: 'TX', zip: '77539', ...x });
const BASE = { orgInfo: { name: 'Test Society' }, levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }], contactTags: ['Member', 'Volunteer', 'Newsletter'] };
const pay = (id, who, contact, amt, x) => ({ id, who, contact, what: 'Individual membership dues', amt, type: 'Check', date: iso(-30), src: 'dues', ...x });
(async () => {
  let a, d;
  // ── moving someone to another family from the edit form ──
  a = await app({ ...BASE, contacts: [P('f1', 'Fay', 'First', { level: 'Family', family: ['kid'] }), P('f2', 'Gus', 'Second', { level: 'Family', renews: iso(100) }), P('kid', 'Kid', 'First', { level: 'Family', familyOf: 'f1' })] });
  await a.openContact('Gus'); await a.p.locator('button', { hasText: /^Edit$/ }).first().click(); await a.p.waitForTimeout(300);
  await a.p.locator('button', { hasText: /^Spouses & Family$/ }).click(); await a.p.locator('button', { hasText: /Add family member$/ }).click();
  await a.p.locator('input[placeholder="Type a name or email…"]').last().fill('Kid'); await a.p.waitForTimeout(250); await a.p.locator('button', { hasText: 'Kid First' }).first().click(); await a.p.waitForTimeout(250);
  await a.p.locator('button', { hasText: /^(OK|Yes|Confirm|Move)$/ }).last().click(); await a.p.waitForTimeout(250);
  await a.p.locator('button', { hasText: /^Save contact$/ }).click(); d = await a.data(); const by = (id) => d.contacts.find((c) => c.id === id);
  ok(by('kid').familyOf === 'f2' && by('kid').renews === iso(100) && !by('f1').family.includes('kid') && by('f2').family.includes('kid'), 'moved to the second family, and off the first family\'s list');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();
  done();
})().catch(crash);
