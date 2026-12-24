// The contact page, merging, families and lists (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app, lib } = require('./review2-kit');
const P = (id, first, last, x) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', addr1: id + ' St', city: 'Dickinson', state: 'TX', zip: '77539', ...x });
const BASE = { orgInfo: { name: 'Test Society' }, levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }], contactTags: ['Member', 'Volunteer', 'Newsletter'] };
const pay = (id, who, contact, amt, x) => ({ id, who, contact, what: 'Individual membership dues', amt, type: 'Check', date: iso(-30), src: 'dues', ...x });
(async () => {
  // ── two people with one name ──
  let a = await app({ ...BASE, contacts: [P('sr', 'John', 'Smith', { city: 'Oldtown' }), P('jr', 'John', 'Smith', { city: 'Newtown' })],
    payments: [pay('p1', 'John Smith', 'sr', 37), pay('p2', 'John Smith', 'jr', 20), pay('p3', 'John Smith', undefined, 12, { src: 'sale', what: 'Shop sale S0044' })] });
  await a.nav('Contacts'); await a.p.locator('tr.hrow', { hasText: 'Newtown' }).click(); await a.p.waitForTimeout(400); await a.tab('Dues & gifts');
  let t = await a.body();
  ok(/\$20\.00 total/.test(t) && !/\$37\.00/.test(t), "the dues history of one John Smith doesn't include the other's payment");
  await a.tab('History'); t = await a.body();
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
    await m.nav('Contacts'); await require('./pw').more(m.p, /^Clean up contacts/); await m.p.waitForTimeout(300);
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
  { const { kept } = await merge({ spouseId: 'd1', level: 'Family', family: ['d1'] }, { spouseId: 'k1', familyOf: 'k1', level: 'Family', status: 'active', renews: iso(200) });
    ok(!kept.spouseId && !kept.familyOf && !(kept.family || []).length, 'merging two records linked as spouses/family: nobody ends up as their own spouse'); }
  { const { kept } = await merge({ familyOf: 'd1', level: 'Family' }, { level: 'Family', status: 'active', renews: iso(200), family: ['k1'] });
    ok(!kept.familyOf && kept.level === 'Family', "merging a covered member with the family's primary: they pay their own dues, not covered by themselves"); }
  { const { kept } = await merge({ level: '', status: '', renews: '' }, { level: 'Family', status: 'active', renews: iso(200), familyOf: 'pp' }, { contacts: [P('pp', 'Pat', 'Primary', { level: 'Family', family: ['d1'] })] });
    ok(kept.level === 'Family' && kept.familyOf === 'pp', "a covered family member's coverage carries over (they don't start owing dues)"); }
  { const { out, kept } = await merge({ spouseId: 'yy' }, { spouseId: 'xx' }, { contacts: [P('xx', 'Xavier', 'X', { spouseId: 'd1' }), P('yy', 'Yves', 'Y', { spouseId: 'k1' })] });
    ok(kept.spouseId === 'yy' && !out.contacts.find((c) => c.id === 'xx').spouseId, "the duplicate's other spouse isn't left linked one way"); }
  { const { kept } = await merge({ vol: { status: 'Active', roles: ['Events'], emergencyName: '' }, customData: { f1: '', f2: 'mine' } },
      { vol: { status: 'Prospective', emergencyName: 'Pat', bgCheck: true, bgCheckExpires: '2027-01-01' }, connection: { trade: 'Electrician', company: 'Ace', rating: 4 }, customData: { f1: 'theirs', f2: 'no' } });
    ok(kept.vol.status === 'Active' && kept.vol.emergencyName === 'Pat' && kept.vol.bgCheckExpires === '2027-01-01', "merge fills in the duplicate's volunteer details (emergency contact, background check)");
    ok(kept.connection && kept.connection.trade === 'Electrician' && kept.connection.rating === 4, 'merge keeps the Connections details');
    ok(kept.customData.f1 === 'theirs' && kept.customData.f2 === 'mine', 'merge: a blank custom field takes the duplicate\'s value'); }
  { const { out } = await merge({}, {}, { payments: [pay('p1', 'Annie Alpha', undefined, 35), pay('p2', 'Zoe Zed', undefined, 35)] });
    ok(out.payments.find((x) => x.id === 'p1').contact === 'k1' && !out.payments.find((x) => x.id === 'p2').contact, "merge: an older dues payment with only the duplicate's name moves to the kept record"); }

  // ── "Delete duplicate" cleans up and can be restored, as Delete on a contact's own page does ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha', { email: 'same@x.org' }), P('d1', 'Ann', 'Alpha', { email: 'same@x.org', level: 'Family', family: ['kid'] }), P('kid', 'Kid', 'Alpha', { level: 'Family', familyOf: 'd1' })],
    volHours: [{ id: 'h1', volId: 'd1', date: '2026-02-01', hours: 2 }], events: [{ id: 'e1', name: 'Talk', date: '2026-03-01', ticket: 0, regs: [{ id: 'r1', name: 'Ann Alpha', contactId: 'd1' }], waitlist: [] }] });
  await a.nav('Contacts'); await require('./pw').more(a.p, /^Clean up contacts/); await a.p.waitForTimeout(300);
  await a.tab('Duplicates'); await a.p.getByText('Compare', { exact: true }).first().click(); await a.p.waitForTimeout(300);
  await a.p.locator('button', { hasText: /^Delete duplicate$/ }).click(); await a.p.waitForTimeout(200); await a.p.locator('button', { hasText: /^(OK|Yes|Confirm|Delete)$/ }).last().click();
  let d = await a.data(); const kid = d.contacts.find((c) => c.id === 'kid');
  ok(!d.contacts.some((c) => c.id === 'd1') && !kid.familyOf && !kid.level, 'delete duplicate: the family it covered is no longer pointing at a deleted contact');
  ok(d.volHours.length === 0 && d.events[0].regs.length === 0 && d.deletedBin[0].related.volHours.length === 1 && d.deletedBin[0].related.eventRegs.length === 1, 'delete duplicate: its hours and sign-ups go to Recently deleted with it');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();

  // ── an organization created from a person's record isn't a member ──
  a = await app({ ...BASE, contacts: [P('k1', 'Ann', 'Alpha')] });
  await a.openContact('Ann'); await a.tab('Family & organizations'); await a.p.locator('input[placeholder^="Search organizations"]').fill('Rotary Club'); await a.p.waitForTimeout(200);
  await a.p.locator('button', { hasText: /as a new organization$/ }).dispatchEvent('mousedown'); d = await a.data();
  const org = d.contacts.find((c) => c.org === 'Rotary Club');
  ok(org && org.status === '' && d.contacts[0].orgLinks.length === 1, 'an organization created from a person\'s record has no membership status');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close();
  done();
})().catch(crash);
