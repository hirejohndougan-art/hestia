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

  // ── a covered family member gets a membership of their own ──
  a = await app({ ...BASE, contacts: [P('f1', 'Fay', 'First', { level: 'Family', family: ['kid'], renews: iso(40) }), P('kid', 'Kid', 'First', { level: 'Family', familyOf: 'f1', renews: iso(40) })] });
  await a.nav('Membership'); await a.p.locator('button', { hasText: /Record membership$/ }).click(); await a.p.waitForTimeout(300);
  await a.p.locator('input[placeholder="Type a name or email…"]').first().fill('Kid'); await a.p.waitForTimeout(250); await a.p.locator('button', { hasText: 'Kid First' }).first().click();
  await a.p.locator('button', { hasText: /^Record \$35\.00$/ }).click(); await a.p.waitForTimeout(300);
  ok(/covered by Fay First/.test(await a.body()), 'recording a membership for a covered family member asks first');
  await a.p.locator('button', { hasText: /^(OK|Yes|Confirm)$/ }).last().click({ timeout: 2000 }).catch(() => {}); await a.p.locator('button', { hasText: /^Done$/ }).click(); await a.p.waitForTimeout(300);
  // the family is renewed / edited afterwards
  await a.openContact('Fay'); await a.p.locator('button', { hasText: /^Edit$/ }).first().click(); await a.p.waitForTimeout(300); await a.p.locator('button', { hasText: /^Save contact$/ }).click();
  d = await a.data(); const kid = d.contacts.find((c) => c.id === 'kid');
  ok(kid.level === 'Individual' && !kid.familyOf && kid.renews !== iso(40) && kid.renews > iso(300), 'their own paid membership and renewal date stay after the family record is saved (' + kid.level + ', ' + kid.renews + ')');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();

  // ── a gift membership needs its giver ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha'), P('g1', 'Gil', 'Giver')] });
  await a.nav('Membership'); await a.p.locator('button', { hasText: /Record membership$/ }).click(); await a.p.waitForTimeout(300);
  await a.p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await a.p.waitForTimeout(250); await a.p.locator('button', { hasText: 'Ann Alpha' }).first().click();
  await a.p.locator('label', { hasText: 'Gift membership' }).locator('input').check(); await a.p.waitForTimeout(150);
  const recBtn = a.p.locator('button', { hasText: /^Record \$35\.00$/ });
  ok(await recBtn.isDisabled(), 'a gift membership can\'t be recorded until the giver is picked (it was saved as paid by the member)');
  await a.p.locator('input[placeholder="Type a name or email…"]').last().fill('Gil'); await a.p.waitForTimeout(250); await a.p.locator('button', { hasText: 'Gil Giver' }).last().click();
  await recBtn.click(); await a.p.waitForTimeout(300); await a.p.locator('button', { hasText: /^Print thank-you/ }).click(); await a.p.waitForTimeout(600);
  let letter = await a.body(); for (const f of a.p.frames()) letter += await f.locator('body').innerText().catch(() => '');
  ok(/Thank you for giving Ann Alpha an Individual membership/.test(letter) && !/for renewing/i.test(letter), "the giver's letter thanks them for the gift, not for renewing");
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();

  // ── paid late, continuing from the old renewal date ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha', { status: 'due', renews: iso(-25) })] });
  await a.openContact('Ann'); await a.p.locator('button', { hasText: /^Mark dues paid$/ }).click(); await a.p.waitForTimeout(300);
  await a.p.locator('button', { hasText: /^Continue from the old renewal date/ }).click(); await a.p.waitForTimeout(200);
  ok(/Continuing from their old renewal date/.test(await a.body()) && !/pro-rated/i.test(await a.body()), "continuing from the old renewal date doesn't offer a lower, pro-rated amount"); await a.close();

  // ── a ZIP code stored as a number ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha', { zip: 77539 })] });
  await a.openContact('Ann'); await a.p.locator('button', { hasText: /^Edit$/ }).first().click(); await a.p.waitForTimeout(300);
  ok(a.errs.length === 0 && /Edit Ann Alpha/.test(await a.body()), 'editing a contact whose ZIP is stored as a number works ' + JSON.stringify(a.errs)); await a.close();

  // ── a renewal paid in-kind is marked non-cash; changing it to a check unmarks it ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha', { status: 'due', renews: iso(-5) })] });
  await a.openContact('Ann'); await a.p.locator('button', { hasText: /^Mark dues paid$/ }).click(); await a.p.waitForTimeout(300);
  await a.p.locator('select').filter({ has: a.p.locator('option', { hasText: /^In-kind$/ }) }).last().selectOption('In-kind'); await a.p.locator('button', { hasText: /^Confirm renewal$/ }).click();
  d = await a.data(); ok(d.payments[0].noncash === true && !d.payments[0].receiptNo, 'a renewal paid in-kind is saved as non-cash');
  await a.p.locator('button', { hasText: /^Done$/ }).click(); await a.p.waitForTimeout(200);
  await a.tab('Dues & gifts'); await a.p.locator('div').filter({ hasText: 'membership dues' }).filter({ has: a.p.locator('button', { hasText: /^Edit$/ }) }).last().locator('button', { hasText: /^Edit$/ }).first().click(); await a.p.waitForTimeout(300);
  await a.p.locator('select').filter({ has: a.p.locator('option', { hasText: /^In-kind$/ }) }).last().selectOption('Check'); await a.p.locator('button', { hasText: /^Save changes$/ }).click();
  d = await a.data(); ok(d.payments[0].type === 'Check' && !d.payments[0].noncash, 'changing it to a check makes it cash dues again'); await a.close();

  // ── contact search finds a landline ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha', { landline: '(409) 555-0142' }), P('k2', 'Bea', 'Beta')] });
  await a.nav('Contacts'); await a.p.locator('input[placeholder^="Search name, nickname"]').fill('555-0142'); await a.p.waitForTimeout(300);
  ok(await a.p.locator('tr.hrow').count() === 1, 'searching Contacts by a landline number finds the person'); await a.close();

  // ── renaming a contact list ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha', { tags: ['Newsletter'] })], selections: [{ id: 's1', name: 'News people', who: 'everyone', statuses: [], levels: [], list: 'Newsletter', renews: { from: '', to: '' }, gave: 'any' }] });
  await a.nav('Lists'); await a.p.locator('button', { hasText: /^Manage contact lists$/ }).click(); await a.p.waitForTimeout(300);
  const rowBtn = (name) => a.p.locator('div').filter({ hasText: /^Newsletter/ }).filter({ has: a.p.locator('button', { hasText: name }) }).last().locator('button', { hasText: name });
  await rowBtn(/^Remove$/).click(); await a.p.waitForTimeout(200);
  ok(/News people/.test(await a.body()), 'removing a list says which saved selections use it'); await a.p.locator('button', { hasText: /^Cancel$/ }).last().click();
  await rowBtn(/^Rename$/).click(); await a.p.locator('.modal-card input').fill('Bulletin'); await a.p.locator('.modal-card button', { hasText: /^Rename$/ }).click();
  d = await a.data();
  ok(d.contacts[0].tags.join() === 'Bulletin' && d.selections[0].list === 'Bulletin', 'renaming a list renames it in saved selections too');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();
  done();
})().catch(crash);
