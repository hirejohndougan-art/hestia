// Editing a gift (Giving → Edit, and Edit on an in-kind gift from a contact's page) keeps what isn't on the form.
const { ok, done, crash, iso, app } = require('./review2-kit');
const SEED = { orgInfo: { name: 'Test Society' }, levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [
    { id: 'ann', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: [], family: [], level: '', status: '',
      pledges: [{ id: 'pl1', amount: 100, frequency: 'once', total: 100, start: iso(-90), status: 'closed', fund: 'General' }] },
    { id: 'bob', first: 'Bob', last: 'Beta', type: 'Individual', email: 'bob@x.org', tags: [], family: [], level: '', status: '' } ],
  payments: [{ id: 'p1', who: 'Bob Beta', contact: 'bob', what: 'Individual dues (in-kind: printing)', amt: 35, type: 'In-kind', noncash: true, src: 'dues', date: iso(-20) }],
  donations: [
    { id: 'g1', contact: 'Ann Alpha', contactId: 'ann', amount: 100, fund: 'General', method: 'Check', checkNumber: '1234', note: 'Check #1234', date: iso(-30), receiptNo: '2026-0001',
      ack: true, ackDate: iso(-25), ackTemplate: 'Built-in thank-you', ackCopy: '<p>the letter we sent</p>', tribute: 'memory', honoree: 'Old Joe', notify: 'The Joes', tributeNotified: iso(-24), pledgeId: 'pl1' },
    { id: 'g2', contact: 'Bob Beta', contactId: 'bob', amount: 35, fund: 'General', method: 'In-kind', inkind: true, duesInkind: true, desc: 'Printing', date: iso(-20), receiptNo: '2026-0002', ack: false },
    { id: 'g3', contact: 'Bob Beta', contactId: 'bob', amount: 12, fund: 'General', method: 'Register', date: iso(-10), receiptNo: '2026-0003', ack: true } ] };
(async () => {
  const a = await app(SEED); const { p } = a;
  const editRow = async (text) => { await p.locator('div').filter({ hasText: text }).filter({ has: p.locator('button', { hasText: /^Edit$/ }) }).last().locator('button', { hasText: /^Edit$/ }).first().click(); await p.waitForTimeout(400); };
  const saveGift = async () => { await p.locator('button', { hasText: /^Save changes$/ }).click(); await p.waitForTimeout(300); };
  const gift = async (id) => (await a.data()).donations.find((d) => d.id === id);
  await a.nav('Giving');
  await editRow('#2026-0003');
  const method = p.locator('select').filter({ has: p.locator('option', { hasText: /^Credit card$/ }) }).last();
  ok(await method.locator('option:checked').innerText() === 'Register', 'a gift rung up at the register shows "Register" as its method, not Cash');
  await p.locator('button', { hasText: /^Cancel$/ }).last().click();
  await a.openContact('Bob');
  await p.locator('div').filter({ hasText: 'Register' }).filter({ has: p.locator('button', { hasText: /^Edit$/ }) }).last().locator('button', { hasText: /^Edit$/ }).first().click(); await p.waitForTimeout(300);
  ok(await p.locator('select').filter({ has: p.locator('option', { hasText: /^Credit card$/ }) }).last().locator('option:checked').innerText() === 'Register', 'the same on the contact page');
  await p.locator('button', { hasText: /^Cancel$/ }).last().click();
  await a.nav('Giving');
  await editRow('#2026-0001');
  await p.locator('input[placeholder^="Check #1234"]').fill('Check #1234, corrected'); await saveGift();
  let g = await gift('g1');
  ok(g.note === 'Check #1234, corrected', 'the edit itself is saved');
  ok(g.ack === true && g.ackDate === iso(-25) && g.ackTemplate === 'Built-in thank-you' && g.ackCopy === '<p>the letter we sent</p>', 'thank-you date, letter name and stored letter survive an edit');
  ok(g.pledgeId === 'pl1', 'a gift that paid off a finished pledge stays on that pledge');
  ok(g.tributeNotified === iso(-24) && g.checkNumber === '1234', '"family notified" and the check number survive an edit');
  await editRow('#2026-0002'); await saveGift();
  g = await gift('g2');
  ok(g.duesInkind === true, 'an in-kind dues gift is still marked as dues after an edit');
  await a.report('financial', 'treasurer');
  ok(/In-kind contributions[^$]*\$35\.00/.test(await a.body()), "Treasurer's report still counts the in-kind dues once ($35, not $70)");
  // taking the tribute off really takes it off
  await a.nav('Giving'); await editRow('#2026-0001');
  await p.locator('select').filter({ has: p.locator('option[value="memory"]') }).selectOption('none'); await saveGift();
  g = await gift('g1');
  ok(!g.tribute && !g.honoree && !g.tributeNotified, 'choosing "Not a tribute gift" removes the tribute');
  // a cleared date can't be saved
  await editRow('#2026-0001');
  await p.locator('input[type=date]').first().fill('');
  ok(await p.locator('button', { hasText: /^Save changes$/ }).isDisabled(), 'a gift with its date cleared can\'t be saved');
  await p.locator('button', { hasText: /^Cancel$/ }).last().click();
  // a gift recorded for the wrong person, corrected by typing the right name
  await editRow('#2026-0001');
  await p.locator('button', { hasText: /^Enter name$/ }).click();
  await p.locator('input[placeholder="First Last or organization name"]').fill('Carl Gamma'); await saveGift();
  g = await gift('g1');
  ok(g.contact === 'Carl Gamma' && !g.contactId, 'retyping the donor unlinks the gift from the old donor');
  await a.openContact('Bob');
  await p.locator('div').filter({ hasText: 'Register' }).filter({ has: p.locator('button', { hasText: /^Edit$/ }) }).last().locator('button', { hasText: /^Edit$/ }).first().click(); await p.waitForTimeout(300);
  await p.locator('input[type=date]').last().fill(''); await saveGift();
  g = await gift('g3');
  ok(g.date === iso(-10) && /Enter the date before saving/.test(await a.body()), 'the same on the contact page: it asks for the date');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close(); done();
})().catch(crash);
