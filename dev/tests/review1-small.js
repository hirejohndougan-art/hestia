// dev/tests/review1-small.js — "0 days ahead" means the day itself; Contacts in the top menu goes back to
// the list; the shared-folder text says documents go along.
const { chromium, open } = require('./review1-browser'); const { start, wait, reporter } = require('./review1-harness');
const t = reporter(); const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
(async () => {
  const h = start(); await h.call('notif:saveSettings', { tasksDue: { on: true, days: 0 }, renewalsSoon: { on: true, days: 0 }, documentsExpiring: { on: true, days: 0 }, grantDeadlines: { on: true, days: 0 } });
  await h.call('notif:setSnapshot', { tasks: [{ id: 't1', title: 'Today', due: day(0) }, { id: 't2', title: 'In two days', due: day(2) }], contacts: [{ id: 'c1', first: 'A', last: 'B', level: 'X', renews: day(9) }], documents: [{ id: 'd', name: 'Lease', expiry: day(9) }], grants: [{ id: 'g', funder: 'F', reportDue: day(9) }] });
  await wait(900); const l = await h.call('notif:list');
  t.ok(l.length === 1 && l[0].refId === 't1', '"0 days ahead" lists only what is due today (' + l.map((x) => x.body).join('; ') + ')');
  const b = await chromium.launch();
  const p = await open(b, { seed: { settings: { navMode: 'top' }, contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', type: 'Individual', tags: [], family: [] }, { id: 'c2', first: 'Bob', last: 'Beta', type: 'Individual', tags: ['Volunteer'], vol: { status: 'Prospective' }, family: [] }] }, viewport: { width: 1280, height: 800 }, extra: () => { window.hestia.getDataLocation = async () => ({ dir: 'C:/data', shared: false }); } });
  const people = async () => { await p.btn(/^\s*People\W*$/).first().click(); await p.waitForTimeout(250); await p.btn(/^\W*Contacts\s*$/).first().click(); await p.waitForTimeout(400); };
  await p.btn(/^\s*People\W*$/).first().click(); await p.waitForTimeout(250);
  t.ok(await p.btn(/^\W*Volunteers\s*1$/).count() === 1, 'the top menu counts prospective volunteers, as the side menu does'); await p.btn(/^\s*People\W*$/).first().click(); await p.waitForTimeout(250);
  await people(); await p.locator('tr.hrow').first().click(); await p.waitForTimeout(400); t.ok(/Contact detail/.test(await p.text()), 'a contact is open');
  await people(); t.ok(await p.locator('tr.hrow').count() === 2, 'Contacts in the top menu goes back to the list, as in the side menu');
  await p.locator('button[aria-label="Settings"]').click(); await p.waitForTimeout(300); await p.btn(/^Backup & Restore$/).click(); await p.waitForTimeout(400);
  t.ok(!/Documents are stored separately/.test(await p.text()) && /documents and attachments go along/i.test(await p.text()), 'the shared-folder panel says documents go along');
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 700)); process.exit(1); });
