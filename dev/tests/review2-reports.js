// Reports that gave wrong or missing figures (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app } = require('./review2-kit');
const Y = new Date().getFullYear();
const thisYear = (n) => (iso(n) < `${Y}-01-01` ? `${Y}-01-01` : iso(n)); // n days from today, but never last year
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
  ok(/\$35\.00 in dues this year/.test(await a.body()), 'Membership: dues revenue is the money');
  await a.report('annual'); await p.locator('button', { hasText: /^Print \d+ report$/ }).click(); await p.waitForTimeout(700);
  const printed = async () => { let t = await a.body(); for (const f of p.frames()) { if (f !== p.mainFrame()) t += await f.locator('body').innerText().catch(() => ''); } return t; };
  let t = await printed();
  ok(/Dues collected\s*\$35\.00/.test(t) && /Dues \+ donations\s*\$35\.00/.test(t), 'Annual report: dues and total revenue are the money');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs));
  await a.close();

  // ── who and what a dues payment is for ──
  const du = await app({ ...SEED, contacts: [...SEED.contacts, { id: 'gil', first: 'Gil', last: 'Giver', email: '', level: '', status: '', type: 'Individual', tags: [], family: [], connection: { trade: 'Electrician', company: 'Ace Electric', rating: 10 } }, { id: 'up', first: 'Uma', last: 'Upgraded', email: '', level: 'Patron', status: 'active', renews: iso(200), ...A('3 C St') }], donations: [],
    payments: [
      { id: 'q0', who: 'Moody Foundation', what: 'Grant: Exhibit', amt: 5000, type: 'Check', src: 'grant', date: thisYear(0) },
      { id: 'q1', who: 'Uma Upgraded', contact: 'up', what: 'Individual membership dues', amt: 35, type: 'Check', src: 'dues', date: thisYear(-20) },
      { id: 'q2', who: 'Uma Upgraded', contact: 'up', what: 'Patron membership dues', amt: 150, type: 'Check', src: 'dues', date: thisYear(-2), checkNumber: '=HYPERLINK("http://x.example","click")' },
      { id: 'q3', who: 'Gil Giver', contact: 'gil', forContact: 'bob', what: 'Individual gift membership for Bob Beta', amt: 35, type: 'Check', src: 'dues', date: thisYear(-3) },
      { id: 'q4', who: 'Ann Alpha', contact: 'ann', what: 'Individual membership dues', amt: 35, type: 'Cash', src: 'dues', date: thisYear(-4), saleId: 'S0044' },
      { id: 'q5', who: 'Walk-in', contact: 'ann', what: 'Refund \u2014 Individual membership dues \u2014 Ann Alpha (sale S0044)', amt: -35, type: 'Cash', src: 'dues', refund: true, date: thisYear(-4), saleId: 'S0044' } ] });
  await du.report('financial', 'dues');
  const levels = await du.p.locator('svg[aria-label="Dues collected by level"]').innerHTML();
  ok(/Individual<\/text>.*?\$70/.test(levels) && /Patron<\/text>.*?\$150/.test(levels), 'dues by level go by the level each payment was for (Individual $70, Patron $150)');
  await du.report('financial', 'yoy');
  const yoy = await du.p.locator('svg[aria-label="Cash income by year"]').innerHTML();
  ok(/\$5,220/.test(yoy) && /Grants and other/.test(await du.body()), 'Year over year: the bars add up to total cash income, grants included');
  await du.nav('Connections');
  ok(/Ace Electric/.test(await du.body()), 'Connections opens with a rating over 5');
  await du.report('contact', 'duespaid');
  const uma = await du.p.locator('tr', { hasText: 'Upgraded' }).innerText();
  ok(/\$185\.00 \(2 payments\)/.test(uma) && /\$220\.00\s*received/.test(await du.body()), 'Who has paid dues: two payments add up (' + uma.replace(/\s+/g, ' ') + ')');
  ok(!/Alpha/.test(await du.p.locator('tbody').last().innerText()), 'Who has paid dues: fully refunded dues are not "paid"');
  await du.p.evaluate(() => { window.__csv = ''; URL.createObjectURL = (b) => { b.text().then((x) => { window.__csv = x; }); return 'blob:x'; }; });
  await du.p.locator('button', { hasText: /^Export CSV$/ }).click(); await du.p.waitForTimeout(300);
  const csv = await du.p.evaluate(() => window.__csv);
  ok(/Uma Upgraded/.test(csv) && !/(^|,)"?=HYPERLINK/m.test(csv) && /HYPERLINK/.test(csv), 'Who has paid dues: the CSV can\'t run a formula typed into a reference (' + (csv.split('\n').find((x) => /HYPER/.test(x)) || '').slice(0, 90) + ')');
  await du.report('contact', 'mem');
  const duLine = async (label) => ((await du.body()).split(label)[1] || '').trim().split('\n')[0].trim();
  ok(await duLine('Members who have paid') === '2' && await duLine('Total collected') === '$220.00', 'member counts: a gift membership counts as paid for the member (' + await duLine('Members who have paid') + ', ' + await duLine('Total collected') + ')');
  ok(du.errs.length === 0, 'no errors ' + JSON.stringify(du.errs));
  await du.close();

  // ── Sales tax: Texas time. A sale at 8:30 PM on Aug 31 is saved as Sept 1 01:30 UTC ──
  const line = (name, ext, extra) => ({ id: name, name, qty: 1, price: ext, ext, ...extra });
  const sale = (id, when, lines, tax, total, extra) => ({ id, iso: when, dateStr: '', time: '', lines, subtotal: lines.reduce((x, l) => x + l.ext, 0), discountAmt: 0, tax, total, taxed: true, tender: 'Cash', tenderId: 'cash', ...extra });
  const tx = await app({ ...SEED, salesHistory: [
    sale('S0050', '2026-09-01T01:30:00.000Z', [line('Mug', 10)], 0.83, 10.83),
    sale('S0051', '2026-09-10T15:00:00.000Z', [line('Mug', 100), line('Book', 50, { taxExempt: true }), line('Dues', 35, { taxExempt: true, kind: 'nonsale', lineKind: 'dues' })], 7.43, 177.43, { discountAmt: 15 }) ] }, { timezoneId: 'America/Chicago', at: '2026-10-05T10:00:00-05:00' });
  await tx.report('financial', 'salestax');
  await tx.p.locator('input[type=date]').nth(0).fill('2026-09-01'); await tx.p.locator('input[type=date]').nth(1).fill('2026-09-30'); await tx.p.waitForTimeout(400);
  const tax = async (label) => ((await tx.body()).split(label)[1] || '').trim().split('\n')[0].trim();
  ok(/1 sale,/.test(await tx.body()), 'September sales tax leaves out the sale rung up on the evening of Aug 31');
  ok(await tax('Taxable sales (net of discounts)') === '$90.00', 'taxable sales: the taxed item less its share of the discount, not the book or the dues (' + await tax('Taxable sales (net of discounts)') + ')');
  ok(await tax('Tax-exempt / untaxed sales') === '$45.00' && await tax('Dues and donations taken at the register (not sales)') === '$35.00', 'the exempt book and the dues are on their own lines');
  ok(tx.errs.length === 0, 'no errors ' + JSON.stringify(tx.errs));
  await tx.close(); done();
})().catch(crash);
