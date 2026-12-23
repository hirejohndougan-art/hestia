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
  payments: [], donations: [] };
(async () => {
  const a = await app(SEED); const { p } = a;
  await a.report('financial', 'compare');
  const cell = async (label, n) => (await p.locator('tr').filter({ has: p.locator('td', { hasText: new RegExp('^' + label + '$') }) }).locator('td').nth(n).innerText()).trim();
  ok(await cell('Renewals', 2) === '1' && await cell('Renewals', 1) === '0', 'Compare two periods: renewals are counted (this year 1, last year 0), not "\u2014"');
  ok(await cell('Rejoined', 2) === '1', 'Compare two periods: rejoins are counted');
  ok(/^\d+$/.test(await cell('Lapsed \\(grace period over\\)', 2)), 'Compare two periods: lapses are counted');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close(); done();
})().catch(crash);
