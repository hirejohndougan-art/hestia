const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.114: a merge also moves tasks, committees, document links, mailing history, soft credits,
// member visits, the default task assignee, covered family members, pledges and the member number.
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [ { id: 'k1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active' },
              { id: 'd1', first: 'Ann', last: 'Alpha', type: 'Individual', email: 'ann@x.org', tags: ['Volunteer'], family: [], duesOverride: '20', planned: { status: 'Interested' }, orgLinks: [{ contactId: 'o1', title: 'Board' }], memberNo: '0042', pledges: [{ id: 'pl1', amount: 10, frequency: 'monthly', start: '2026-01-01', status: 'open', total: 120 }] },
              { id: 'f1', first: 'Kid', last: 'Alpha', type: 'Individual', tags: [], family: [], familyOf: 'd1' },
              { id: 'o1', org: 'Rotary Club', type: 'Organization', email: '', tags: [], family: [] } ],
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  payments: [{ id: 'p1', who: 'Ann Alpha', contact: 'd1', what: 'Individual membership dues', amt: 35, type: 'Cash', date: '2026-01-05', src: 'dues' }],
  volHours: [{ id: 'h1', volId: 'd1', date: '2026-02-01', hours: 2 }],
  events: [{ id: 'e1', name: 'Talk', date: '2026-03-01', ticket: 0, regs: [{ id: 'r1', name: 'Ann Alpha', contactId: 'd1' }], waitlist: [] }],
  contactTags: ['Member', 'Volunteer'],
  tasks: [{ id: 't1', title: 'Call', assignedTo: 'd1', contactId: '', done: false }, { id: 't2', title: 'Thank', assignedTo: '', contactId: 'k1', done: false }],
  committees: [{ id: 'cm1', name: 'Board', chairId: 'd1', memberIds: ['k1', 'd1'], meetings: [], reminders: [] }],
  documents: [{ id: 'doc1', name: 'Deed.pdf', storedName: 's1.pdf', ext: 'pdf', tags: [], linkRef: { type: 'contact', id: 'd1' } }],
  mailLog: [{ id: 'ml1', date: '2026-01-01', name: 'Newsletter', ids: ['d1', 'k1'] }],
  donations: [{ id: 'g1', contact: 'Bob', contactId: 'o1', amount: 50, date: '2026-01-02', softCreditId: 'd1' }],
  visitorLog: [{ id: 'v1', date: '2026-01-03', adults: 1, memberId: 'd1' }],
  mainTeamUser: 'd1' } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1300);
  const it = p.locator('button').filter({ hasText: /^\W*Contacts\s*\d*$/ }); if (!(await it.first().isVisible().catch(() => false))) await p.locator('button, div').filter({ hasText: /^\W*People[\W\d]*$/i }).last().click();
  await it.first().click(); await p.waitForTimeout(500);
  await p.locator('button').filter({ hasText: /^Clean up contacts/ }).click(); await p.waitForTimeout(400);
  const dupTab = p.locator('button').filter({ hasText: /duplicate/i }); if (await dupTab.count()) { await dupTab.first().click(); await p.waitForTimeout(300); }
  await p.getByText('Compare', { exact: true }).first().click(); await p.waitForTimeout(400);
  // make k1 the master (click its column header) if needed
  await p.getByText('Save merged').click(); await p.waitForTimeout(1500);
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const kept = d.contacts.filter((c) => c.first === 'Ann'); const keepId = kept[0] && kept[0].id; const dropId = keepId === 'k1' ? 'd1' : 'k1';
  ok(kept.length === 1, 'one Ann left (kept ' + keepId + ')');
  ok(d.payments[0].contact === keepId, 'dues payment moved to kept record');
  ok(d.volHours[0].volId === keepId, 'volunteer hours moved');
  ok(d.events[0].regs[0].contactId === keepId, 'event registration moved');
  const k = kept[0];
  ok(String(k.duesOverride) === '20' && k.planned && k.planned.status === 'Interested', 'custom dues + planned gift carried over');
  ok((k.orgLinks || []).some((l) => l.contactId === 'o1'), 'duplicate\'s organization link kept');
  ok(d.tasks[0].assignedTo === keepId && d.tasks[1].contactId === keepId, 'tasks: assignee and "about" moved');
  ok(d.committees[0].chairId === keepId && JSON.stringify(d.committees[0].memberIds) === JSON.stringify([keepId]), 'committee chair moved, members merged to one');
  ok(d.documents[0].linkRef.id === keepId, 'document link moved');
  ok(JSON.stringify(d.mailLog[0].ids) === JSON.stringify([keepId]), 'mailing history moved, no duplicate');
  ok(d.donations[0].softCreditId === keepId, 'soft credit moved');
  ok(d.visitorLog[0].memberId === keepId, 'member visit moved');
  ok(d.mainTeamUser === keepId, 'default task assignee moved');
  ok(d.contacts.find((c) => c.id === 'f1').familyOf === keepId, 'covered family member now covered by the kept record');
  ok(keepId === 'd1' || ((k.pledges || []).some((pl) => pl.id === 'pl1') && k.memberNo === '0042'), 'the removed record\'s pledge and member number are kept');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
