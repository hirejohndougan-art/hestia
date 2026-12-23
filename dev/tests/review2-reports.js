// Reports that gave wrong or missing figures (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app } = require('./review2-kit');
const Y = new Date().getFullYear();
const term = (id, start, end, kind, amount) => ({ id, start, end, level: 'Individual', kind, recorded: start, amount, tender: 'Check' });
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539', type: 'Individual', tags: ['Member'], family: [] });
const SEED = { orgInfo: { name: 'Test Society' }, levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Patron', dues: 150, term: '1 year' }],
  contacts: [
    { id: 'ann', first: 'Ann', last: 'Alpha', email: 'ann@x.org', level: 'Individual', status: 'active', renews: iso(300), joined: `${Y - 1}-01-05`, ...A('1 A St'),
      terms: [term('t1', `${Y - 1}-01-05`, `${Y}-01-05`, 'new', 35), term('t2', `${Y}-01-05`, iso(300), 'renewal', 35)] },
    { id: 'bob', first: 'Bob', last: 'Beta', email: 'bob@x.org', level: 'Individual', status: 'active', renews: iso(200), joined: `${Y - 3}-01-05`, ...A('2 B St'),
      terms: [term('t3', `${Y}-01-06`, iso(200), 'rejoin', 35)] } ],
  payments: [
    { id: 'p1', who: 'Ann Alpha', contact: 'ann', what: 'Individual membership dues', amt: 35, type: 'Check', src: 'dues', date: iso(0) },
    { id: 'p2', who: 'Bob Beta', contact: 'bob', what: 'Individual dues (in-kind: printing)', amt: 1000, type: 'In-kind', noncash: true, src: 'dues', date: iso(0) } ],
  donations: [{ id: 'g1', contact: 'Bob Beta', contactId: 'bob', amount: 1000, fund: 'General', method: 'In-kind', inkind: true, duesInkind: true, desc: 'printing', date: iso(0), ack: true }] };
(async () => {
  const a = await app(SEED); const { p } = a;
  await a.report('financial', 'compare');
  const cell = async (label, n) => (await p.locator('tr').filter({ has: p.locator('td', { hasText: new RegExp('^' + label + '$') }) }).locator('td').nth(n).innerText()).trim();
  ok(await cell('Renewals', 2) === '1' && await cell('Renewals', 1) === '0', 'Compare two periods: renewals are counted (this year 1, last year 0), not "\u2014"');
  ok(await cell('Rejoined', 2) === '1', 'Compare two periods: rejoins are counted');
  ok(/^\d+$/.test(await cell('Lapsed \\(grace period over\\)', 2)), 'Compare two periods: lapses are counted');
  // dues met in-kind ($1,000 of printing) are never cash dues
  const after = async (label) => ((await a.body()).split(label)[1] || '').trim().split('\n')[0].trim();
  await a.report('financial', 'dues');
  ok(await after('Total dues collected') === '$35.00' && await after('Dues met in-kind (donor-estimated, not cash)') === '$1,000.00', 'Dues payments received: total is the money ($35.00), in-kind on its own line');
  await a.report('financial', 'donsdues');
  ok(await after('Total income') === '$35.00' && await after('Donated items (not income, not included above)') === '$1,000.00', 'Dues and donations: in-kind dues are not income, and are listed once');
  await a.report('contact', 'mem');
  ok(await after('Total collected') === '$35.00', 'Member counts by level: total collected is the money');
  await a.nav('Membership');
  ok(/Dues revenue[^$]*\$35\.00/.test(await a.body()), 'Membership: dues revenue is the money');
  await a.report('annual'); await p.locator('button', { hasText: /^Print \d+ report$/ }).click(); await p.waitForTimeout(700);
  const printed = async () => { let t = await a.body(); for (const f of p.frames()) { if (f !== p.mainFrame()) t += await f.locator('body').innerText().catch(() => ''); } return t; };
  let t = await printed();
  ok(/Dues collected\s*\$35\.00/.test(t) && /Dues \+ donations\s*\$35\.00/.test(t), 'Annual report: dues and total revenue are the money');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close(); done();
})().catch(crash);
