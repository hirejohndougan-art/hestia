// The contact page, merging, families and lists (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app, lib } = require('./review2-kit');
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

  // ── merging: the duplicate (d1) goes into the kept record (k1) ──
  const merge = async (k, d, more) => {
    const m = await app({ ...BASE, ...more, contacts: [P('k1', 'Ann', 'Alpha', { email: 'same@x.org', ...k }), P('d1', 'Annie', 'Alpha', { email: 'same@x.org', level: '', status: '', renews: '', tags: [], ...d }), ...((more || {}).contacts || [])] });
    await m.nav('Contacts'); await m.p.locator('button').filter({ hasText: /^Clean up contacts/ }).click(); await m.p.waitForTimeout(300);
    await m.tab('Duplicates'); await m.p.getByText('Compare', { exact: true }).first().click(); await m.p.waitForTimeout(300);
    await m.p.getByText('Save merged').click(); const out = await m.data(); ok(m.errs.length === 0, 'merge: no errors ' + JSON.stringify(m.errs)); await m.close();
    return { out, kept: out.contacts.find((c) => c.id === 'k1') };
  };
  const L = lib();
  { const { out, kept } = await merge({ pledge: { amount: 25, frequency: 'monthly', total: 300, start: '2026-01-01', fund: 'General' } },
      { pledge: { amount: 50, frequency: 'monthly', total: 600, start: '2026-02-01', fund: 'Building' } },
      { donations: [{ id: 'g1', contact: 'Ann Alpha', contactId: 'k1', amount: 25, date: '2026-03-01', ack: true }, { id: 'g2', contact: 'Annie Alpha', contactId: 'd1', amount: 50, date: '2026-03-02', ack: true }] });
    const pls = L.pledges.pledgesOf(kept); const paid = (f) => { const x = pls.find((q) => q.fund === f); return x ? L.pledges.pledgeStatus(x, kept, out.donations, L.contacts.donationBelongsTo).paid : null; };
    ok(pls.length === 2 && paid('General') === 25 && paid('Building') === 50, 'merge keeps both records\' old-style pledges, each with its own gifts (' + JSON.stringify(pls.map((x) => [x.fund, paid(x.fund)])) + ')'); }
  { const { kept } = await merge({ pledge: { amount: 25, frequency: 'monthly', total: 300, start: '2026-01-01', fund: 'General' } }, { pledges: [{ id: 'pl9', amount: 10, frequency: 'monthly', start: '2026-01-01', status: 'open', fund: 'Building' }] });
    ok(L.pledges.pledgesOf(kept).length === 2, "merge doesn't hide the kept record's old-style pledge behind the duplicate's"); }
  done();
})().catch(crash);
