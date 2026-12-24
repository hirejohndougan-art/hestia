// dev/tests/review3-desk.js — calendar, tasks, committees, events, grants, visitors, volunteers.
// Lane 3 of the 2026-12-22 code review: each check fails on 0.9.118 before its fix. Shared parts: review3-lib.js.
const { suite } = require('./review3-lib');
const fs = require('fs');
const V = (id, first, last, more) => ({ id, first, last, type: 'Individual', tags: ['Volunteer'], family: [], ...more });
const task = (id, title, more) => ({ id, title, description: '', contact: '', priority: 'Medium', due: '', reminder: '', done: false, assignedTo: '', assignedToCommittee: '', recurrence: { type: 'none' }, ...more });
suite('review3-desk', [
  ['society events show their real time on the calendar and in the .ics file', { at: '2026-12-22T12:00:00-06:00', data: { events: [{ id: 'e1', name: 'Storm Lecture', date: '2026-12-22', time: '6:30 PM', regs: [] }, { id: 'e2', name: 'Open House', date: '2026-12-22', time: 'after church', regs: [] }, { id: 'e3', name: 'Tea', date: '2026-12-22', time: '2 - 4 pm', regs: [] }] } }, async ({ p, ok, nav, btn, body, wait }) => {
    await nav('Calendar'); const t = await body(); ok(/6:30pm Storm Lecture/.test(t) && !/NaN/.test(t), 'month view: ' + ((t.match(/.*Storm Lecture/) || [''])[0]));
    ok(/Open House/.test(t) && /2:00pm Tea/.test(t), 'a time in words shows as an all-day entry; "2 - 4 pm" starts at 2pm');
    await btn(/^Export$/).click(); await wait(200); const [dl] = await Promise.all([p.waitForEvent('download'), btn(/^Download \.ics$/).click()]); const ics = fs.readFileSync(await dl.path(), 'utf8');
    ok(/DTSTART:20261222T183000/.test(ics) && /DTSTART;VALUE=DATE:20261222/.test(ics) && !/T630 PM/.test(ics), 'calendar file has a valid start time: ' + (ics.match(/DTSTART.*/) || [''])[0]);
    await btn(/^Day$/).click(); await wait(300); const top = await p.evaluate(() => { const el = [...document.querySelectorAll('[title="Storm Lecture"]')].pop(); return el ? el.parentElement.parentElement.firstChild.innerText : ''; }); ok(top === '6pm', 'day view puts it at 6pm, not 6am: ' + top);
  }],
  ['calendar Next/Prev never skips a month', { at: '2027-01-31T12:00:00-06:00', data: {} }, async ({ ok, nav, btn, body, wait }) => {
    await nav('Calendar'); await btn(/Next/).click(); await wait(200); ok(/February 2027/.test(await body()), 'January 31, Next goes to February');
    await btn(/Next/).click(); await wait(200); ok(/March 2027/.test(await body()), 'then March'); await btn(/Prev/).click(); await wait(200); ok(/February 2027/.test(await body()), 'and Prev goes back to February');
  }],
  ['entries on the 1st still show when today is the 31st', { at: '2027-03-31T12:00:00-05:00', data: { tasks: [task('t1', 'First of March job', { due: '2027-03-01' }), task('t2', 'Late March job', { due: '2027-03-30' })] } }, async ({ ok, nav, body }) => {
    await nav('Calendar'); const t = await body(); ok(/Late March job/.test(t) && /First of March job/.test(t), 'March 1 task is on the March page on March 31');
  }],
  ['all-day entries export as a full day when the clocks change', { at: '2026-11-01T12:00:00-06:00', data: { tasks: [task('t1', 'Fall back', { due: '2026-11-01' })] } }, async ({ p, ok, nav, btn, wait }) => {
    await nav('Calendar'); await btn(/^Export$/).click(); await wait(200); const [dl] = await Promise.all([p.waitForEvent('download'), btn(/^Download \.ics$/).click()]); const ics = fs.readFileSync(await dl.path(), 'utf8');
    ok(/DTSTART;VALUE=DATE:20261101\r?\nDTEND;VALUE=DATE:20261102/.test(ics), 'Nov 1 to Nov 2: ' + (ics.match(/DTEND.*/) || [''])[0]);
  }],
  ['a calendar event can\'t be saved without a date', { data: {} }, async ({ p, ok, nav, btn, body, wait, saved }) => {
    await nav('Calendar'); await btn(/^New event$/).click(); await wait(200); await p.locator('input[placeholder="Event title"]').fill('Board retreat'); await p.locator('.modal-card input[type=date]').first().fill(''); await btn(/^Save$/).last().click(); await wait(300);
    ok(/Choose a date/i.test(await body()), 'Hestia asks for the date'); ok(!((await saved()).calEvents || []).length, 'nothing invisible is saved');
  }],
  ['a yearly task from February 29 comes back on February 28', null, async ({ ok, libs }) => {
    const { calendar } = libs(); const n = calendar.nextOccurrence('2028-02-29', { type: 'yearly' }); ok(n === '2029-02-28', 'next: ' + n); ok(calendar.nextOccurrence('2026-05-10', { type: 'yearly' }) === '2027-05-10', 'other dates unchanged');
  }],
  ['a task without a repeat setting opens for editing', { data: { tasks: [{ id: 't1', title: 'Call the printer', due: '2027-01-05', priority: 'High', done: false }] } }, async ({ p, ok, nav, btn, wait, body, errs, saved }) => {
    await nav('Tasks'); await p.locator('tr', { hasText: 'Call the printer' }).click(); await wait(300); await btn(/^Edit$/).click(); await wait(300);
    ok(/Edit task/.test(await body()) && errs.length === 0, 'the edit page opens (it went blank): ' + JSON.stringify(errs));
    await p.locator('select').filter({ has: p.locator('option[value="weekly"]') }).selectOption('weekly'); await btn(/^Save task$/).click(); ok(((await saved()).tasks[0].recurrence || {}).type === 'weekly', 'and a repeat can be set');
  }],
  ['finishing a repeating task on a grant makes the next one', { data: { grants: [{ id: 'g1', funder: 'Moody Foundation', program: 'Archives', stage: 'Drafting', amount: 100, deadlines: {}, checklist: {} }], tasks: [task('t1', 'Monthly report to funder', { due: '2027-01-31', grantId: 'g1', recurrence: { type: 'monthly' } })] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    await nav('Grants'); await p.locator('.hrow', { hasText: 'Moody Foundation' }).first().click(); await wait(300); await p.locator('[data-grant-tab=tasks]').click(); await wait(200); await p.getByLabel('Done: Monthly report to funder').first().click();
    const ts = (await saved()).tasks; ok(ts.length === 2 && ts.some((t) => !t.done && t.due === '2027-02-28' && t.grantId === 'g1') && ts.some((t) => t.id === 't1' && t.done), 'next one is due Feb 28 and still on the grant: ' + JSON.stringify(ts.map((t) => [t.due, t.done])));
  }],
  ['moving a committee meeting moves its calendar entry', { at: '2026-12-22T12:00:00-06:00', data: { committees: [{ id: 'c1', name: 'Finance', description: '', memberIds: [], reminders: [{ id: 'r1', title: 'Finance meeting', frequency: 'monthly', nextDate: '2027-01-12', time: '18:00', enabled: true }] }], calEvents: [{ id: 'ce1', _remKey: 'comrem:r1:2027-01-12', title: 'Finance meeting', type: 'Meeting', date: '2027-01-12', allDay: false, start: '18:00', end: '', repeat: 'none', repeatUntil: '', notes: 'Bring the budget' }, { id: 'ce0', _remKey: 'comrem:r1:2026-12-08', title: 'Finance meeting', type: 'Meeting', date: '2026-12-08', allDay: false, start: '18:00', repeat: 'none', notes: 'Finance meeting' }] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    const edit = async () => { await nav('Committees'); await p.getByText('Finance', { exact: true }).first().click(); await wait(300); await btn(/^Edit$/).click(); await wait(300); };
    await edit(); await p.locator('input[type=time]').fill('19:00'); await btn(/^Save$/).click(); let ev = (await saved()).calEvents;
    ok(ev.length === 2 && ev.find((e) => e.id === 'ce1').start === '19:00', 'new time reaches the calendar: ' + JSON.stringify(ev.map((e) => [e.date, e.start])));
    await edit(); await p.locator('input[type=date]').fill('2027-01-19'); await btn(/^Save$/).click(); ev = (await saved()).calEvents; const m = ev.find((e) => e.id === 'ce1') || {};
    ok(ev.length === 2 && m.date === '2027-01-19' && m.start === '19:00' && m.notes === 'Bring the budget', 'new date moves the entry instead of adding a second one, notes kept: ' + JSON.stringify(ev.map((e) => [e.date, e.start])));
    ok(ev.some((e) => e.id === 'ce0' && e.date === '2026-12-08'), 'the meeting already held stays where it was');
  }],
  ['more than one Awarded / Closed / Pending stage can be typed', { data: { grants: [{ id: 'g1', funder: 'Moody Foundation', program: '', stage: 'Researching', amount: 100, deadlines: {}, checklist: {} }] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    const typeIn = async (label) => { const i = p.locator('div', { has: p.locator(':scope > label', { hasText: label }) }).locator('input').first(); await i.click(); await i.fill(''); await p.keyboard.type('Under review, Site visit'); await p.keyboard.press('Tab'); await wait(200); return i.inputValue(); };
    await nav('Grants'); await require('./pw').more(p, /^Default template$/); await wait(300); ok(await typeIn('"Pending" stages') === 'Under review, Site visit', 'typed text stays as typed (commas and spaces)');
    ok(JSON.stringify((await saved()).grantConfig.pendingStages) === '["Under review","Site visit"]', 'default template saved: ' + JSON.stringify((await saved()).grantConfig.pendingStages));
    await p.locator('button').filter({ hasText: /Back$/ }).first().click(); await wait(200); await p.locator('.hrow', { hasText: 'Moody' }).first().click(); await wait(200); await btn(/^Customize$/).click(); await wait(200);
    await typeIn('"Closed/declined" stages'); ok(JSON.stringify((await saved()).grants[0].structure.closedStages) === '["Under review","Site visit"]', 'and for one grant: ' + JSON.stringify(((await saved()).grants[0].structure || {}).closedStages));
  }],
  ['the grant wizard shows the Budget checklist once and the budget table once', { data: { grants: [{ id: 'g1', funder: 'Moody Foundation', program: '', stage: 'Researching', amount: 100, deadlines: {}, checklist: { Budget: [{ label: 'Build line-item budget', done: false }] } }] } }, async ({ p, ok, nav, btn, wait, body }) => {
    await nav('Grants'); await p.locator('.hrow', { hasText: 'Moody' }).first().click(); await wait(200); await btn(/Wizard/).click(); await wait(200); const b = btn(/^Budget( ›)?$/); const seen = [];
    for (let i = 0; i < await b.count(); i++) { await b.nth(i).click(); await wait(200); const t = await body(); seen.push([/Build line-item budget/.test(t), /Budget line items/.test(t)]); }
    ok(JSON.stringify(seen) === '[[true,false],[false,true]]', 'checklist step, then the table step: ' + JSON.stringify(seen));
  }],
  ['a yearly grant\'s letter-of-inquiry date rolls forward with its deadline', null, async ({ ok, libs }) => {
    const { grantlib, format } = libs(); const y = Number(format.todayISO().slice(0, 4)); const cfg = { stages: [{ name: 'New' }], deadlines: [{ key: 'loi', label: 'LOI' }, { key: 'fullApp', label: 'App' }] };
    const g = grantlib.oppToGrant({ id: 'o1', funder: 'F', cycle: 'yearly', deadline: `${y - 2}-02-01`, loiDeadline: `${y - 3}-11-01` }, cfg); const due = Number(g.deadlines.fullApp.slice(0, 4));
    ok(due >= y && g.deadlines.loi === `${due - 1}-11-01`, `application due ${g.deadlines.fullApp}, letter ${g.deadlines.loi}`);
    const once = grantlib.oppToGrant({ id: 'o2', funder: 'F', cycle: 'once', deadline: `${y - 2}-02-01`, loiDeadline: `${y - 3}-11-01` }, cfg); ok(once.deadlines.loi === `${y - 3}-11-01`, 'one-time dates stay as entered');
  }],
  ['importing "Not applying" doesn\'t become "Planning to apply"', null, async ({ ok, libs }) => {
    const s = libs().grantlib.rowsToOpps([['Funder', 'Status'], ['a', 'Not applying'], ['b', "Won't apply"], ['c', 'Applying soon'], ['d', 'Applied'], ['e', 'Declined to apply'], ['f', 'Submitted']]).items.map((x) => x.opp.status);
    ok(JSON.stringify(s) === '["Not a fit","Not a fit","Planning to apply","Applied","Not a fit","Applied"]', JSON.stringify(s));
  }],
  ['someone added from the sign-in sheet isn\'t marked an active member', { data: { levels: [{ name: 'Individual', dues: 37.5, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }] } }, async ({ p, ok, nav, btn, saved, printed }) => {
    await nav('Visitor Log'); await btn(/Type in a filled sign-in sheet/).click(); await p.getByLabel('Name', { exact: true }).fill('Rosa Vela'); await btn(/^Add this line$/).click(); const c = (await saved()).contacts[0] || {};
    ok(c.first === 'Rosa' && c.level === '' && c.status === '', 'no level, so no membership status: ' + JSON.stringify([c.level, c.status]));
  }],
  ['two people sharing one email are told apart on the sign-in sheet', { data: { contacts: [{ id: 'c1', first: 'John', last: 'Hale', email: 'hales@x.org', tags: [], family: [] }, { id: 'c2', first: 'Mary', last: 'Hale', email: 'hales@x.org', tags: [], family: [] }] } }, async ({ p, ok, nav, btn, saved, body }) => {
    await nav('Visitor Log'); await btn(/Type in a filled sign-in sheet/).click(); await p.getByLabel('Name', { exact: true }).fill('Mary Hale'); await p.getByLabel('Email', { exact: true }).fill('hales@x.org'); await p.getByText('I’d like to volunteer').last().click(); await btn(/^Add this line$/).click(); const d = (await saved()).contacts;
    ok(d.find((c) => c.id === 'c2').tags.includes('Volunteer') && !d.find((c) => c.id === 'c1').tags.length, 'Mary is the volunteer, not John: ' + JSON.stringify(d.map((c) => [c.first, c.tags])));
  }],
  ['the sign-in sheet prints dues to the cent', { data: { levels: [{ name: 'Individual', dues: 37.5, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }] } }, async ({ ok, nav, btn, printed }) => {
    await nav('Visitor Log'); await btn(/^Print sign-in sheet$/).first().click(); const d = await printed(); ok(/\$37\.50 \/ year/.test(d) && /\$60 \/ year/.test(d), '$37.50 isn\'t printed as $38: ' + (d.match(/<b>Individual<\/b>[^<]*/) || [''])[0]);
  }],
  ['the volunteer hours CSV is exact and safe to open', { data: { contacts: [V('v1', 'Ann', 'Hale')], volHours: [{ id: 'h1', volId: 'v1', date: '2026-05-01', hours: 1.25, notes: '=HYPERLINK("http://x","y")' }, { id: 'h2', volId: 'v1', date: '2026-05-02', hours: 0.25, notes: 'front, desk' }] } }, async ({ p, ok, nav, btn, wait }) => {
    await nav('Volunteers'); await btn(/^Hours report$/).click(); await wait(200); const [dl] = await Promise.all([p.waitForEvent('download'), btn(/^Export CSV$/).click()]); const t = fs.readFileSync(await dl.path(), 'utf8');
    ok(/,"?1\.25"?,/.test(t) && /,"?0\.25"?,/.test(t), 'quarter hours aren\'t rounded'); ok(/"'=HYPERLINK/.test(t) && /"front, desk"/.test(t), 'a note starting with = isn\'t run as a formula: ' + t.split('\n')[2]);
  }],
  ['someone who has died isn\'t offered as a new volunteer', { data: { contacts: [{ id: 'c1', first: 'Rita', last: 'Late', deceased: true, tags: [], family: [] }, { id: 'c2', first: 'Rita', last: 'Lively', tags: [], family: [] }] } }, async ({ p, ok, nav, btn, wait }) => {
    await nav('Volunteers'); await btn(/^Add volunteer$/).first().click(); await wait(300); ok(await btn(/Rita Lively/).count() === 1 && await btn(/Rita Late/).count() === 0, 'only the living contact is listed');
  }],
  ['a full event says it will add to the waitlist, not charge', { data: { contacts: [], events: [{ id: 'e1', name: 'Gala', date: '2099-01-01', time: '', capacity: 1, ticket: 50, regs: [{ id: 'r1', name: 'Ann', paid: 50 }], waitlist: [] }] } }, async ({ p, ok, nav, btn, wait, body }) => {
    await nav('Events'); await p.locator('.hrow', { hasText: 'Gala' }).click(); await wait(300); ok(await btn(/^Add to the waitlist$/).count() === 1 && await btn(/^Register & charge/).count() === 0 && !/is recorded as a payment automatically/.test(await body()), 'button matches what happens');
  }],
  ['an event without a date doesn\'t show today\'s date', { at: '2026-12-22T12:00:00-06:00', data: { events: [{ id: 'e1', name: 'Someday Tour', date: '', regs: [] }] } }, async ({ p, ok, nav, body }) => {
    await nav('Events'); const t = await p.locator('.hrow', { hasText: 'Someday Tour' }).innerText(); ok(!/Dec\s+22/i.test(t) && /no\s+date/i.test(t), JSON.stringify(t));
  }],
  ['a shift saved without a number of slots can still be filled', { data: { contacts: [V('v1', 'Ann', 'Hale')], shifts: [{ id: 's1', date: '2099-01-05', role: 'Front desk', start: '10:00', end: '12:00', signups: [] }] } }, async ({ p, ok, nav, btn, wait, body, saved, choose }) => {
    await nav('Volunteers'); await btn(/^Schedule$/).click(); await wait(200); ok(/1 open/.test(await body()) && !/NaN/.test(await body()), 'counts as one open place, not "Full"'); await choose('v1'); await btn(/^Add$/).click(); ok((await saved()).shifts[0].signups[0] === 'v1', 'Ann can be added');
  }],
  ['an item with no category or location doesn\'t say "undefined"', { data: { inventory: [{ id: 'i1', name: 'Podium', qty: 1, value: 5 }, { id: 'i2', name: 'Easel', cat: 'Equipment', location: '', qty: 1, value: 5 }] } }, async ({ p, ok, nav, wait, body }) => {
    await nav('Supplies and Equipment'); const a = await body(); await p.locator('button.tile', { hasText: 'Podium' }).click(); await wait(300); const t = await body(); ok(!/undefined/.test(a + t) && !/Equipment · *\n/.test(a), (a + t).match(/.*undefined.*/) ? 'shows: ' + (a + t).match(/.*undefined.*/)[0] : 'clean');
  }],
  ['a visitor using someone else\'s email gets their own contact', { data: { contacts: [{ id: 'c1', first: 'John', preferred: 'Jack', last: 'Hale', email: 'hales@x.org', tags: [], family: [], notes: '' }, { id: 'o1', org: 'Acme', first: 'Al', last: 'Poe', email: 'al@x.org', tags: [], family: [] }] } }, async ({ p, ok, nav, btn, saved, body }) => {
    await nav('Visitor Log'); await btn(/Type in a filled sign-in sheet/).click(); const add = async (name, email) => { await p.getByLabel('Name', { exact: true }).fill(name); await p.getByLabel('Email', { exact: true }).fill(email); await p.getByText('I’d like to volunteer').last().click(); await btn(/^Add this line$/).click(); return (await saved()).contacts; };
    let d = await add('Mary Hale', 'Hales@x.org'); const m = d.find((c) => c.first === 'Mary') || {};
    ok(d.length === 3 && m.last === 'Hale' && m.email === 'Hales@x.org' && (m.tags || []).includes('Volunteer') && !d.find((c) => c.id === 'c1').tags.length, 'Mary has her own contact and John\'s record is untouched: ' + JSON.stringify(d.map((c) => [c.first, c.tags])));
    ok(/Mary Hale — new contact \(John Hale has the same email\)/.test(await body()), 'the page says whose email it also is');
    d = await add('', 'hales@x.org'); ok(d.length === 3 && d.find((c) => c.id === 'c1').tags.includes('Volunteer'), 'an email with no name still finds the person');
    for (const n of ['john hale', 'Jack Hale', 'John', 'John Q. Hale', 'John Hale']) { d = await add(n, 'hales@x.org'); ok(d.length === 3, `“${n}” is still John`); }
    d = await add('Al Poe', 'al@x.org'); ok(d.length === 3, 'the contact person of an organization is matched to it');
    d = await add('John Hale Jr.', 'hales@x.org'); ok(d.length === 4, 'a son with the same name is not put on his father\'s record');
  }],
  ['a monthly task on the 31st goes back to the 31st after a short month', { at: '2027-01-31T12:00:00-06:00', data: { tasks: [{ id: 't1', title: 'Close the books', due: '2027-01-31', priority: 'High', recurrence: { type: 'monthly' }, done: false }] } }, async ({ ok, nav, btn, saved }) => {
    await nav('Tasks'); const dues = []; let ts = []; for (let i = 0; i < 4; i++) { await btn(/^Done$/).first().click(); ts = (await saved()).tasks; dues.push((ts.find((t) => !t.done) || {}).due); }
    ok(dues.join() === '2027-02-28,2027-03-31,2027-04-30,2027-05-31', 'next dates: ' + dues.join(', ')); ok(ts.length === 5 && ts.find((t) => t.id === 't1').recurrence.day === undefined, 'one new task each time, and the finished ones aren\'t changed');
  }],
  ['changing the due date of a monthly task starts from the new day', { at: '2027-02-20T12:00:00-06:00', data: { tasks: [{ id: 't1', title: 'Close the books', description: '', due: '2027-02-28', priority: 'High', recurrence: { type: 'monthly', day: 31 }, done: false }] } }, async ({ p, ok, nav, btn, wait, saved, libs }) => {
    await nav('Tasks'); await p.getByText('Close the books').first().click(); await wait(300); await btn(/^Edit/).first().click(); await wait(300); await p.locator('input[type=date]').fill('2027-04-30'); await btn(/^Save task$/).click(); const t = (await saved()).tasks[0];
    ok(t.due === '2027-04-30' && t.recurrence.type === 'monthly' && !t.recurrence.day, 'the old 31st is forgotten: ' + JSON.stringify(t.recurrence));
    const n = libs().calendar.nextOccurrence; ok(n('2032-02-28', { type: 'yearly' }) === '2033-02-28' && n('2031-02-28', { type: 'yearly', day: 29 }) === '2032-02-29' && n('2027-02-15', { type: 'monthly', day: 31 }) === '2027-03-15', 'February 29 comes back in leap years; a day in mid-month is never moved');
  }],
  ['a repeating committee meeting shows its next date', { at: '2027-02-15T12:00:00-06:00', data: { committees: [{ id: 'c1', name: 'Finance', description: '', memberIds: [], reminders: [{ id: 'r1', title: 'Finance meeting', frequency: 'monthly', nextDate: '2027-01-12', time: '18:00', enabled: true }, { id: 'r2', title: 'Paused one', frequency: 'weekly', nextDate: '2027-01-12', enabled: false }, { id: 'r3', title: 'One-time one', frequency: 'once', nextDate: '2027-01-12', enabled: true }] }], calEvents: [{ id: 'ce1', _remKey: 'comrem:r1:2027-01-12', title: 'Finance meeting', type: 'Meeting', date: '2027-01-12', allDay: false, start: '18:00', end: '', repeat: 'none', repeatUntil: '', notes: 'Finance meeting' }] } }, async ({ p, ok, nav, btn, wait, saved, body }) => {
    await nav('Calendar'); await btn(/^Month$/).click(); ok(!/Finance meeting/.test(await body()), 'nothing on a date already past in February'); await btn(/^Next ›$/).click(); await wait(200); const t = await body();
    ok((t.match(/6:00pm Finance meeting/g) || []).length === 1 && !/Paused one|One-time one/.test(t), 'the March 12 meeting is on the Calendar once, at its time; paused and one-time ones aren\'t');
    await p.getByText(/Finance meeting/).first().click(); await wait(200); ok(/March 12, 2027/.test(await body()) && /From Committees/.test(await body()), 'its details say where it comes from'); await btn(/^Open record$/).click(); await wait(300); ok(/Committees/.test(await p.locator('h1,h2').first().innerText().catch(() => '')) || /Finance/.test(await body()), 'Open record goes to Committees');
    await nav('Committees'); await p.getByText('Finance', { exact: true }).first().click(); await wait(300); const c = await body(); ok(/Next: [^\n]*Mar[a-z]* 12/.test(c) && !/Finance meeting[^]*?Next: [^\n]*Jan/.test(c.split('Paused one')[0]), 'the committee page shows the same date: ' + (c.match(/Next: [^\n]*/) || [''])[0]);
    const d = await saved(); ok(d.committees[0].reminders[0].nextDate === '2027-01-12' && d.calEvents.length === 1, 'nothing was changed in the committee or the calendar records');
    await btn(/^Edit$/).click(); await wait(300); await btn(/^Save$/).click(); await saved(); await nav('Calendar'); await btn(/^Month$/).click(); await btn(/^Next ›$/).click(); await wait(200); ok(((await body()).match(/6:00pm Finance meeting/g) || []).length === 1, 'saving the committee doesn\'t show it twice');
  }],
  ['the next meeting date is worked out for every kind of repeat', null, async ({ ok, libs }) => {
    const n = libs().calendar.nextMeetingDate || (() => 'missing'); const r = (frequency, nextDate, today, more) => n({ frequency, nextDate, enabled: true, ...more }, today);
    ok(r('weekly', '2027-01-12', '2027-02-15') === '2027-02-16' && r('biweekly', '2027-01-12', '2027-02-15') === '2027-02-23' && r('monthly', '2027-01-31', '2027-02-15') === '2027-02-28' && r('monthly', '2027-01-31', '2027-03-01') === '2027-03-31', 'weekly, every 2 weeks, monthly, and monthly on the 31st');
    ok(r('monthly', '2027-02-15', '2027-02-15') === '2027-02-15' && r('weekly', '2027-05-01', '2027-02-15') === '2027-05-01', 'today\'s meeting and later ones stay as set');
    ok(r('once', '2027-01-12', '2027-02-15') === '' && r('weekly', '', '2027-02-15') === '' && r('weekly', 'soon', '2027-02-15') === '' && r('weekly', '2027-01-12', '2027-02-15', { enabled: false }) === '', 'one-time meetings already held, no date, a bad date, and paused ones give nothing');
  }],
]);
