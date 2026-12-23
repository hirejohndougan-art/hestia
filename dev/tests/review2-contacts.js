// The contact page, merging, families and lists (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app } = require('./review2-kit');
const P = (id, first, last, x) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', addr1: id + ' St', city: 'Dickinson', state: 'TX', zip: '77539', ...x });
const BASE = { orgInfo: { name: 'Test Society' }, levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }], contactTags: ['Member', 'Volunteer', 'Newsletter'] };
const pay = (id, who, contact, amt, x) => ({ id, who, contact, what: 'Individual membership dues', amt, type: 'Check', date: iso(-30), src: 'dues', ...x });
(async () => {
  // ── two people with one name ──
  let a = await app({ ...BASE, contacts: [P('sr', 'John', 'Smith', { city: 'Oldtown' }), P('jr', 'John', 'Smith', { city: 'Newtown' })],
    payments: [pay('p1', 'John Smith', 'sr', 37), pay('p2', 'John Smith', 'jr', 20), pay('p3', 'John Smith', undefined, 12, { src: 'sale', what: 'Shop sale S0044' })] });
  await a.nav('Contacts'); await a.p.locator('tr.hrow', { hasText: 'Newtown' }).click(); await a.p.waitForTimeout(400);
  let t = await a.body();
  ok(/\$20\.00 total/.test(t) && !/\$37\.00/.test(t), "the dues history of one John Smith doesn't include the other's payment");
  ok(/Shop sale\s*\$12\.00 by Check/.test(t), 'a shop sale on the timeline is called a shop sale, not a dues payment');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();

  // ── something done at 9 PM Central is dated that evening, not the next day ──
  a = await app({ ...BASE, contacts: [P('sr', 'Zed', 'Smith')], activityLog: [{ id: 'x1', ts: '2026-09-02T02:00:00.000Z', kind: 'status_change', who: 'Zed Smith', desc: 'Marked due' }] }, { timezoneId: 'America/Chicago' });
  await a.openContact('Zed');
  ok(/Marked due\s*Sep 1, 2026/.test(await a.body()), 'timeline: an evening change shows that day (Sep 1), not the next');
  await a.close();
  done();
})().catch(crash);
