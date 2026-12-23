// dev/tests/review1-alerts.js — Notifications: an organization's renewal names it, a lifetime member
// is never "overdue", and the thank-you reminder opens Giving and is one a day by this computer's date.
const { chromium, open } = require('./review1-browser'); const { start, wait, reporter } = require('./review1-harness');
const t = reporter();
(async () => {
  const b = await chromium.launch(); const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const p = await open(b, { seed: { levels: [{ name: 'Business', dues: 100, term: '1 year' }, { name: 'Senior', dues: 10, term: 'lifetime' }],
    contacts: [{ id: 'o1', org: 'Rotary Club', type: 'Organization', level: 'Business', status: 'active', renews: day(5), tags: [], family: [] }, { id: 'l1', first: 'Lou', last: 'Life', level: 'Senior', status: 'active', renews: day(-40), tags: [], family: [] }, { id: 'a1', first: 'Ann', last: 'Alpha', level: 'Business', status: 'due', renews: day(-3), tags: [], family: [] }],
    donations: [{ id: 'd1', amount: 5, date: day(-1), contact: 'Ann Alpha', contactId: 'a1' }] }, extra: () => { window.hestia.notifSetSnapshot = async (s) => { window.__snap = s; }; } });
  await p.waitForTimeout(1500); const snap = await p.evaluate(() => window.__snap); await b.close();
  const h = start(); await h.call('notif:saveSettings', { donationsAckNeeded: { on: true } });
  // 8 PM in Texas is already tomorrow in UTC: the reminder dismissed this afternoon must not come back tonight
  await h.call('notif:setSnapshot', snap); await wait(900); const list = await h.call('notif:list');
  const of = (k) => list.filter((x) => x.kind === k);
  t.ok(of('renewSoon').length === 1 && /Rotary Club/.test(of('renewSoon')[0].body), 'an organization due to renew is named (' + (of('renewSoon')[0] || {}).body + ')');
  t.ok(of('renewOver').length === 1 && /Ann Alpha/.test(of('renewOver')[0].body), 'a lifetime member with an old renewal date is not "overdue" (' + of('renewOver').map((x) => x.body).join('; ') + ')');
  t.ok(of('donations')[0] && of('donations')[0].page === 'giving', 'the thank-you reminder opens Giving (' + (of('donations')[0] || {}).page + ')');
  t.ok(of('donations')[0] && of('donations')[0].key.endsWith(day(0)), "and is one a day by this computer's date (" + (of('donations')[0] || {}).key + ')');
  t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
