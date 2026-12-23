// dev/tests/review1-restore.js — restoring a backup replaces everything: volunteer hours and shifts
// an older backup doesn't have, and the open cash drawer.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter();
const today = { contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', tags: ['Volunteer'], family: [] }], volHours: [{ id: 'h1', volId: 'c1', hours: 5, date: '2026-12-01' }], shifts: [{ id: 's1', title: 'Desk', date: '2026-12-02', signups: ['c1'] }] };
const withBackup = (data) => `() => { window.hestia.restore = async () => ({ ok: true, token: 't', docs: 0, data: ${JSON.stringify({ app: 'Hestia', version: 1, data })} }); window.hestia.restoreFiles = async () => { window.__log.push('files'); return { ok: true }; }; }`;
const restore = async (p) => { await p.nav('Settings'); await p.btn(/^Backup & Restore$/).click(); await p.waitForTimeout(300); await p.btn(/^Choose backup file/).click(); await p.waitForTimeout(400); };
(async () => {
  const b = await chromium.launch(); const who = [{ id: 'z1', first: 'Zed', last: 'Zulu', tags: [], family: [] }];
  let p = await open(b, { seed: today, extra: withBackup({ contacts: who }) });
  await restore(p); await p.btn(/^Replace and restore$/).click(); let d = await p.data(1800);
  t.ok(d.contacts[0].id === 'z1' && d.volHours.length === 0 && d.shifts.length === 0, `a backup with no volunteer hours or shifts leaves none (${d.volHours.length} hours, ${d.shifts.length} shifts)`);
  await p.context().close();
  // the backup was made with the cash drawer open: moving to a new computer keeps the session
  p = await open(b, { seed: { contacts: [] }, extra: withBackup({ contacts: who, drawer: { till: 75, sales: [{ id: 'S0001', total: 12, items: [], tender: 'Cash' }], refunds: [] } }) });
  await restore(p); await p.btn(/^Replace and restore$/).click(); d = await p.data(1800);
  t.ok(d.drawer && d.drawer.till === 75 && d.drawer.sales.length === 1, 'an open cash drawer in the backup is open again, with its sales');
  await p.context().close();
  p = await open(b, { seed: { ...today, drawer: { till: 50, sales: [{ id: 'S0009', total: 3, items: [], tender: 'Cash' }], refunds: [] } }, extra: withBackup({ contacts: who, drawer: null }) });
  await restore(p); await p.btn(/^Replace and restore$/).click(); d = await p.data(1800);
  t.ok(d.drawer === null, 'a backup made with the drawer closed closes it');
  await p.context().close(); await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
