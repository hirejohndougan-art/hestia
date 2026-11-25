// dev/tests/monthend.js — dates that step by months keep the day of the month, or the month's
// last day when it is shorter (0.9.114). Before, Jan 31 + 1 month was Mar 3.
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
process.removeAllListeners('warning'); process.on('warning', () => {});
const lib = (f) => import(require('path').resolve(__dirname, '../../src/lib', f));
(async () => {
  const { pledgeStatus } = await lib('pledges.js');
  const { nextOccurrence } = await lib('calendar.js').catch(() => ({}));
  const { rebuildTerms } = await lib('terms.js');
  const c = { id: 'c1' };
  const p = { id: 'pl1', amount: 100, start: '2026-01-31', frequency: 'monthly', status: 'open', total: 1200 };
  const gifts = (n) => Array.from({ length: n }, () => ({ contactId: 'c1', pledgeId: 'pl1', amount: 100, date: '2026-02-01' }));
  const due = (n) => pledgeStatus(p, c, gifts(n), null, '2026-02-01').nextDue;
  ok(due(1) === '2026-02-28', 'monthly pledge from Jan 31, 1 paid: next due Feb 28 (' + due(1) + ')');
  ok(due(2) === '2026-03-31' && due(3) === '2026-04-30', '…then Mar 31 and Apr 30, back on the 31st where the month has one');
  const q = { ...p, start: '2025-11-30', frequency: 'quarterly' };
  ok(pledgeStatus(q, c, gifts(1), null, '2026-01-01').nextDue === '2026-02-28', 'quarterly from Nov 30: Feb 28');
  if (nextOccurrence) {
    ok(nextOccurrence('2026-01-31', { type: 'monthly' }) === '2026-02-28', 'a monthly task due Jan 31 comes back Feb 28 (' + nextOccurrence('2026-01-31', { type: 'monthly' }) + ')');
    ok(nextOccurrence('2026-03-15', { type: 'monthly' }) === '2026-04-15', 'an ordinary date steps a month as before');
  } else ok(false, 'calendar.js exports nextOccurrence');
  const plan = rebuildTerms([{ id: 'm1', first: 'A', last: 'B', level: 'Monthly', joined: '2025-08-31' }],
    [{ contact: 'm1', src: 'dues', what: 'Monthly membership dues', amt: 5, date: '2025-08-31' }],
    { levels: [{ name: 'Monthly', dues: 5, term: '6 months' }] });
  const t = plan[0] && plan[0].terms[0];
  ok(t && t.end === '2026-02-28', 'a rebuilt 6-month term from Aug 31 ends Feb 28, not Mar 3 (' + (t && t.end) + ')');
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
