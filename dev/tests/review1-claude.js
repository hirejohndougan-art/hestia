// dev/tests/review1-claude.js — the Claude connector does what the screens do: dues get a receipt
// number and wait for a thank-you, fields land where Hestia shows them, volunteers are found, undoing
// twice undoes two changes, pages it opens exist, and nothing runs before the data has loaded.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter(); const { PAGES } = require('../../electron/claude/tools.js');
const iso = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const SEED = { orgInfo: { name: 'Test' }, levels: [{ id: 'l1', name: 'Individual', dues: 25, term: '1 year' }, { id: 'l2', name: 'Senior', dues: 10, term: 'lifetime' }],
  contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', level: 'Individual', status: 'active', renews: iso(10), tags: ['Member'], family: [] },
    { id: 'c2', first: 'Vic', last: 'Volt', type: 'Individual', tags: ['Volunteer'], vol: { status: 'Active', skills: ['Archives'] }, family: [], cell: '(409) 555-0100' },
    { id: 'c3', first: 'Lou', last: 'Life', type: 'Individual', level: 'Senior', status: 'active', renews: iso(-60), tags: [], family: [] }],
  donations: [], payments: [], events: [{ id: 'e1', name: 'Gala', date: iso(20), ticket: 40, capacity: 1, regs: [], waitlist: [] }, { id: 'e2', name: 'Talk', date: iso(21), ticket: 0, capacity: 0, regs: [] }] };
(async () => {
  const b = await chromium.launch(); const p = await open(b, { seed: SEED }); let r, d;
  // dues
  r = await p.claude('record_membership_payment', { contactId: 'c1', method: 'Check', checkNumber: '9' }); d = await p.data();
  t.ok(/^M-\d{4}-0001$/.test(d.payments[0].receiptNo || '') && d.payments[0].ack === false, 'dues Claude records get a receipt number and wait under Dues to thank, as with the Renew button (' + d.payments[0].receiptNo + ', ack ' + d.payments[0].ack + ')');
  // event tickets
  r = await p.claude('register_for_event', { eventId: 'e1', contactId: 'c1', paid: true, method: 'Card' }); d = await p.data();
  const tick = d.payments.find((x) => x.src === 'event');
  t.ok(d.events[0].regs[0].paid === 40 && tick && tick.amt === 40 && tick.type === 'Card' && tick.regId === d.events[0].regs[0].id, 'a paid registration records the $40 ticket, as the Events page does (paid: ' + JSON.stringify(d.events[0].regs[0].paid) + ')');
  r = await p.claude('register_for_event', { eventId: 'e1', contactId: 'c2', paid: true }); d = await p.data();
  t.ok(d.events[0].regs.length === 1 && d.events[0].waitlist.length === 1 && /waitlist/i.test(JSON.stringify(r)) && d.payments.filter((x) => x.src === 'event').length === 1, 'a full event puts them on the waitlist, with no payment taken');
  // phone
  r = await p.claude('create_record', { collection: 'contacts', record: { first: 'Pat', last: 'Phone', phone: '4095550123' } }); d = await p.data();
  let c = d.contacts.find((x) => x.last === 'Phone'); t.ok(c.cell === '(409) 555-0123' && !('phone' in c), 'a phone number from Claude is stored where contacts show it (' + JSON.stringify({ phone: c.phone, cell: c.cell }) + ')');
  r = await p.claude('update_record', { collection: 'contacts', id: 'c1', changes: { phone: '281-555-0188' } }); d = await p.data();
  t.ok(d.contacts.find((x) => x.id === 'c1').cell === '(281) 555-0188', 'also when changing a contact');
  // volunteers
  r = await p.claude('list_records', { collection: 'volunteers' });
  t.ok(r.result.total === 1 && r.result.records[0].id === 'c2' && r.result.records[0].name === 'Vic Volt', 'volunteers are found (' + r.result.total + ')');
  r = await p.claude('hestia_overview'); t.ok(r.result.counts.volunteers === 1, 'and counted in the overview');
  r = await p.claude('create_record', { collection: 'volunteers', record: { name: 'Nobody Sees' } });
  t.ok(/contact/i.test(r.error || ''), 'adding one there says to use contacts, instead of saving a record no page shows');
  await p.claude('log_volunteer_hours', { contactId: 'c2', hours: 2, task: 'Archives', note: 'filed maps' }); d = await p.data();
  t.ok(d.volHours[0].role === 'Archives' && d.volHours[0].notes === 'filed maps', 'hours Claude logs show their work and note on the Volunteers page (' + JSON.stringify(d.volHours[0]) + ')');
  // renewals
  r = await p.claude('membership_renewals', { within_days: 60 });
  t.ok(!r.result.members.some((m) => m.id === 'c3'), 'a lifetime member is not listed as past renewal');
  // names
  await p.claude('create_record', { collection: 'events', record: { name: 'Spring Tea', date: iso(40) } }); r = await p.claude('create_record', { collection: 'membership_levels', record: { name: 'Patron', dues: 250, term: '1 year' } }); await p.claude('create_record', { collection: 'shop_items', record: { name: 'Mug', price: 9 } }); d = await p.data();
  t.ok(d.events.some((x) => x.name === 'Spring Tea') && d.catalog.some((x) => x.name === 'Mug') && d.levels.some((x) => x.name === 'Patron'), 'records Claude adds keep their name (events, shop items, levels…): ' + JSON.stringify(r.error || d.events[d.events.length - 1].name || 'no name'));
  // a new contact is complete; renaming a level moves its members
  r = await p.claude('create_record', { collection: 'contacts', record: { first: 'New', last: 'Neighbor' } }); await p.claude('show_in_hestia', { page: 'contacts', recordId: r.result.id }); await p.waitForTimeout(400);
  t.ok(!/undefined/.test(await p.locator('main').innerText()), 'a contact Claude adds has no "undefined" on its page');
  await p.claude('update_record', { collection: 'membership_levels', id: 'l1', changes: { name: 'Friend' } }); d = await p.data();
  t.ok(d.levels.some((l) => l.name === 'Friend') && d.contacts.find((x) => x.id === 'c1').level === 'Friend', 'renaming a level moves its members with it, as Settings does (' + d.contacts.find((x) => x.id === 'c1').level + ')');
  r = await p.claude('update_record', { collection: 'membership_levels', id: 'l1', changes: { name: 'Senior' } }); t.ok(/already/.test(r.error || ''), 'a name another level has is refused');
  // undo twice
  await p.claude('update_record', { collection: 'contacts', id: 'c2', changes: { city: 'One' } }); await p.waitForTimeout(100);
  await p.claude('update_record', { collection: 'contacts', id: 'c2', changes: { state: 'LA' } }); await p.waitForTimeout(100);
  await p.claude('undo_change', {}); await p.claude('undo_change', {}); d = await p.data(); c = d.contacts.find((x) => x.id === 'c2');
  t.ok(!c.city && !c.state, 'undoing the last change twice undoes the last two (city ' + c.city + ', state ' + c.state + ')');
  // pages
  const blank = []; for (const pg of [...PAGES, 'email']) { await p.claude('show_in_hestia', { page: pg }); await p.waitForTimeout(150); if (!(await p.locator('main').innerText()).trim()) blank.push(pg); }
  t.ok(blank.length === 0, 'every page Claude can open exists (blank: ' + blank.join(', ') + ')');
  t.ok(['lists', 'reports', 'postcards', 'objects', 'batchemail'].every((x) => PAGES.includes(x)), 'and the newer pages can be opened');
  t.ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs)); await p.context().close();
  // a call that arrives while the data is still loading (Claude opened Hestia itself)
  const q = await open(b, { seed: SEED, extra: () => { const real = window.hestia.load; window.hestia.load = async () => { await new Promise((r) => setTimeout(r, 3000)); return real(); }; } });
  const got = q.claude('list_records', { collection: 'contacts' }); const made = q.claude('create_record', { collection: 'tasks', record: { title: 'Early bird' } });
  r = await got; t.ok(r.result && r.result.total === 3, 'a question asked while Hestia is still loading waits for the data (' + JSON.stringify(r).slice(0, 80) + ')');
  await made; d = await q.data(1800); t.ok((d.tasks || []).some((x) => x.title === 'Early bird') && d.contacts.length === 3, 'and a change made then is kept');
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 700)); process.exit(1); });
