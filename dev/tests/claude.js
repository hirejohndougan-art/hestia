// dev/tests/claude.js — the Claude connector's tools (run in the window, as Claude desktop's
// calls arrive) and the Change history (every change kept, undoable one by one). Desktop mocked.
const { chromium, restart } = require('./pw');
const path = require('path');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [
    { id: 'c1', first: 'Ann', last: 'Van Dyke', type: 'Individual', level: 'Individual', status: 'active', renews: '2026-11-20', email: 'ann@example.org', tags: ['Member'], family: [] },
    { id: 'c2', first: 'Bob', last: 'Smith', type: 'Individual', tags: ['Volunteer'], family: [], spouseId: 'c3' },
    { id: 'c3', first: 'Bea', last: 'Smith', type: 'Individual', tags: [], family: [], spouseId: 'c2' },
  ],
  levels: [{ id: 'l1', name: 'Individual', dues: 25, term: '1 year' }],
  donations: [], payments: [],
  events: [{ id: 'e1', name: 'Fall Lecture', date: '2026-12-01', regs: [] }],
  letterTemplates: [{ id: 'lt1', name: 'Thank you', body: 'Dear {first_name},\nThank you for your support.' }],
  documents: [{ id: 'd1', name: 'Old deed.pdf', storedName: 's1.pdf', ext: 'pdf', size: 1000, added: '2026-01-01T00:00:00Z', tags: [] }],
  salesHistory: [{ id: 'sale1', total: 12 }],
} };
const mock = (seed) => {
  const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(seed));
  window.__replies = {}; window.__calls = {};
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({ version: '0.9.112' }),
    onClaudeCall: (cb) => { window.__claude = cb; return () => {}; },
    claudeReply: (id, payload) => { window.__replies[id] = payload; },
    claudeStatus: async () => ({ ok: true, enabled: !!window.__on, running: !!window.__on, port: 4242, recent: window.__on ? [{ at: '2026-11-15T22:00:00Z', tool: 'create_record', ok: true, summary: 'add Cara' }] : [], desktop: { found: true, installed: !!window.__conn, current: !!window.__conn, installedVersion: window.__conn ? '0.9.113' : null, legacy: [], entry: { command: 'C:/Hestia/Hestia.exe', args: ['hestia-mcp.js'], env: { ELECTRON_RUN_AS_NODE: '1' } } } }),
    claudeSetEnabled: async (on) => { window.__on = on; return { ok: true, ...(await window.hestia.claudeStatus()) }; },
    claudeConnectDesktop: async () => { window.__conn = true; return { ok: true, file: 'C:/Users/x/AppData/Roaming/hestia/hestia.mcpb', opened: true, removed: [], failed: [] }; },
    claudeDisconnectDesktop: async () => { window.__conn = false; return { ok: true, removed: [], failed: [], stillInstalled: false }; },
    claudeShowExtension: async () => ({ ok: true, file: 'C:/Users/x/AppData/Roaming/hestia/hestia.mcpb' }),
    onClaudeActivity: () => () => {},
    docTextSearch: async (q) => ({ ok: true, hits: /depot/i.test(q) ? [{ storedName: 's1.pdf', score: 2, snippet: 'the depot was sold' }] : [] }),
    docText: async () => ({ ok: true, text: 'WARRANTY DEED\nthe depot was sold', method: 'ocr', pages: 1, confidence: 90 }),
    autoBackupNow: async () => { window.__calls.backup = true; return { ok: true, path: 'C:/backups/x.zip' }; },
    deleteDocument: async () => ({ ok: true }), getDocumentsRoot: async () => ({ ok: true, dir: 'C:/docs', isDefault: true }),
  };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [{ id: 'v1', title: 'Bank portal', username: 'dhs', url: 'https://bank', category: 'Money', notes: 'PIN 1234' }] }) };
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, SEED);
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + path.resolve(__dirname, 'test.html')); await p.waitForTimeout(1500);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const data = async () => { await p.waitForTimeout(1300); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); };
  const call = (tool, args) => p.evaluate(async ([tool, args]) => {
    const id = 'k' + Math.random(); window.__claude({ callId: id, tool, args });
    for (let i = 0; i < 400; i++) { if (window.__replies[id]) return window.__replies[id]; await new Promise((r) => setTimeout(r, 20)); }
    return { error: 'timeout' };
  }, [tool, args || {}]);

  // ── reading ──
  let r = await call('hestia_overview');
  ok(r.result && r.result.counts.contacts === 3 && r.result.counts.gifts === 0 && r.result.collections.contacts && r.result.membership.renewingWithin30Days >= 0, 'overview: counts, collections, membership');
  r = await call('list_records', { collection: 'contacts', search: 'van dyke' });
  ok(r.result.total === 1 && r.result.records[0].name === 'Ann Van Dyke', 'search contacts by name (computed name included)');
  r = await call('list_records', { collection: 'contacts', where: { tags: 'volunteer' } });
  ok(r.result.total === 1 && r.result.records[0].id === 'c2', 'where on a list field (any item, any case)');
  r = await call('list_records', { collection: 'contacts', where: { email: { exists: false } }, sort: 'first', fields: ['first'] });
  ok(r.result.total === 2 && r.result.records[0].first === 'Bea' && !('last' in r.result.records[0]), 'exists:false, sort, fields');
  r = await call('describe_collection', { collection: 'contacts' });
  ok(r.result.fields.first.count === 3 && r.result.fields.renews.example === '2026-11-20', 'describe_collection lists fields actually used');
  r = await call('list_records', { collection: 'nonsense' });
  ok(/no collection called/.test(r.error), 'unknown collection is explained: ' + r.error);
  r = await call('list_vault_logins');
  ok(r.result.logins.length === 1 && r.result.logins[0].title === 'Bank portal' && !JSON.stringify(r.result).includes('PIN'), 'vault: names only, never notes or passwords');
  r = await call('fill_letter', { template: 'thank', contactId: 'c1' });
  ok(/Dear Ann,/.test(r.result.text), 'fill_letter merges a template: ' + JSON.stringify(r.result || r.error));
  r = await call('search_documents_text', { query: 'depot' });
  ok(r.result.found === 1 && r.result.documents[0].id === 'd1', 'search inside documents maps to document ids');
  r = await call('read_document_text', { id: 'd1' });
  ok(/depot was sold/.test(r.result.text), 'read a document');
  r = await call('get_calendar', { from: '2026-11-01', to: '2026-12-31' });
  ok(r.result.items.some((i) => i.title === 'Fall Lecture' && i.date === '2026-12-01'), 'calendar includes events: ' + JSON.stringify((r.result || r).items || r.error).slice(0, 200));
  r = await call('membership_renewals', { within_days: 30 });
  ok(r.result.members.length === 1 && r.result.members[0].dues === 25, 'renewals due with dues');

  // ── changing ──
  r = await call('create_record', { collection: 'contacts', record: { first: 'Cara', last: 'Lopez', email: 'cara@example.org' }, request: 'add Cara Lopez' });
  const caraId = r.result && r.result.id;
  let d = await data();
  ok(d.contacts.some((c) => c.id === caraId && c.first === 'Cara'), 'create a contact: saved');
  ok(d.changeLog && d.changeLog[0].by === 'Claude' && d.changeLog[0].note === 'Asked: add Cara Lopez' && /new contact Cara Lopez/.test(d.changeLog[0].label), 'change log: marked Claude, with the request: ' + JSON.stringify(d.changeLog && d.changeLog[0] && { by: d.changeLog[0].by, label: d.changeLog[0].label, note: d.changeLog[0].note }));
  r = await call('create_record', { collection: 'gifts', record: { amount: 50, contactId: 'c1', method: 'Check', date: '2026-11-10' } });
  d = await data(); const gift = d.donations[0];
  ok(gift && gift.receiptNo && gift.contact === 'Ann Van Dyke' && gift.amount === 50, 'a gift gets a receipt number and the donor name: ' + JSON.stringify(gift));
  r = await call('create_record', { collection: 'gifts', record: { amount: 0 } });
  ok(/amount above 0/.test(r.error), 'bad gift refused');
  r = await call('update_record', { collection: 'contacts', id: 'c1', changes: { last: 'Van Dyke-Ross' } });
  d = await data();
  ok(r.result.changed[0].field === 'last' && d.donations[0].contact === 'Ann Van Dyke-Ross', 'renaming a contact updates the name on their gifts (same as the app)');
  r = await call('record_membership_payment', { contactId: 'c1', method: 'Check', checkNumber: '1042', date: '2026-11-12' });
  d = await data(); const ann = d.contacts.find((c) => c.id === 'c1');
  ok(r.result && ann.renews === '2027-11-20' && ann.status === 'active' && d.payments[0].amt === 25 && d.payments[0].checkNumber === '1042' && (ann.terms || []).length === 1, 'renew: dues paid, renewal moves on a year from the old date, term kept: ' + JSON.stringify(r.result || r.error));
  await call('register_for_event', { eventId: 'e1', contactId: 'c2', count: 2 });
  await call('log_volunteer_hours', { contactId: 'c2', hours: 3, task: 'Archive' });
  d = await data();
  ok(d.events[0].regs[0].contactId === 'c2' && d.events[0].regs.length === 2 /* one entry per person: John, 2026-12-22 */ && d.volHours[0].hours === 3, 'event registration and volunteer hours');
  r = await call('delete_record', { collection: 'contacts', id: 'c2' });
  d = await data();
  const binC = d.deletedBin.find((e) => e.kind === 'contact');
  ok(!d.contacts.some((c) => c.id === 'c2') && binC && !d.contacts.find((c) => c.id === 'c3').spouseId && !d.events[0].regs.some((x) => x.contactId === 'c2') && d.events[0].regs.length === 1 /* their guest's own entry stays */ && d.volHours.length === 0, 'delete a contact the Contacts-page way: to Recently deleted, links/regs/hours cleared');
  r = await call('restore_deleted', { id: binC.id });
  d = await data();
  ok(d.contacts.some((c) => c.id === 'c2') && d.contacts.find((c) => c.id === 'c3').spouseId === 'c2' && d.events[0].regs.filter((x) => x.contactId === 'c2').length === 1 && d.events[0].regs.length === 2 && d.volHours.length === 1, 'restore puts the contact and their links back');
  r = await call('create_record', { collection: 'sales', record: { total: 5 } });
  ok(/read-only/.test(r.error), 'register sales are read-only for Claude');
  r = await call('update_setting', { name: 'organization', changes: { phone: '281-555-0100' } });
  d = await data(); ok(d.orgInfo.phone === '281-555-0100', 'change a setting');
  r = await call('backup_now'); ok(r.result && r.result.backedUp && (await p.evaluate(() => window.__calls.backup)), 'back up now');
  r = await call('list_changes', { by: 'claude' });
  ok(r.result.changes.length >= 8 && r.result.changes.every((c) => c.by === 'Claude') && r.result.changes.find((c) => /edit to contact .* and edit to gift/.test(c.label)).touched.some((t) => (t.fields || []).includes('last')), 'list_changes shows what each touched');
  // Claude undoes its own last change (the setting)
  r = await call('undo_change', {});
  d = await data(); ok(r.result && !d.orgInfo.phone, 'undo_change undoes the most recent change by Claude: ' + JSON.stringify(r.result || r.error));

  // ── Change history page ──
  await btnT(/Change history/).first().click(); await p.waitForTimeout(500);
  let txt = await body();
  ok(/Change history/.test(txt) && (await p.locator('[data-change]').count()) >= 10 && /Claude/.test(txt) && /Asked: add Cara Lopez/.test(txt), 'Change history lists the changes, marked Claude, with the request');
  const giftRow = p.locator('[data-change]').filter({ hasText: /new gift \$50/ }).first();
  await giftRow.locator('button', { hasText: /^Details$/ }).click(); await p.waitForTimeout(200);
  ok(/Added gift/.test(await giftRow.innerText()) && /Amount: 50/.test(await giftRow.innerText()), 'details show what was added: ' + (await giftRow.innerText()).slice(0, 300));
  const editRow = p.locator('[data-change]').filter({ hasText: /edit to contact Ann Van Dyke-Ross and edit to gift/ }).first();
  await editRow.locator('button', { hasText: /^Details$/ }).click(); await p.waitForTimeout(200);
  ok(/Last name\s*Van Dyke\s*Van Dyke-Ross/.test(await editRow.innerText()), 'an edit shows the old value beside the new: ' + (await editRow.innerText()).replace(/\s+/g, ' ').slice(0, 200));
  // undo the rename from the log: only the name goes back; the later renewal (other fields) stays
  await editRow.locator('button', { hasText: /^Undo this change$/ }).click(); await p.waitForTimeout(1500);
  d = await data();
  const ann2 = d.contacts.find((c) => c.id === 'c1');
  ok(ann2.last === 'Van Dyke' && ann2.renews === '2027-11-20' && d.donations[0].contact === 'Ann Van Dyke', 'undo the rename: name back (on the gift too), later renewal kept');
  ok(d.changeLog[0].label.startsWith('Undo from the change log') && d.changeLog.find((e) => e.by === 'Claude' && /^edit to contact Ann Van Dyke-Ross and edit to gift/.test(e.label)).undone && d.changeLog.find((e) => e.label === 'Undo from the change log: change to organization details').by === 'Claude', 'the undo is listed; the original is marked Undone; an undo Claude made is marked Claude: ' + JSON.stringify(d.changeLog.slice(0, 3).map((e) => [e.label, e.by, e.undone, e.reverts])));
  // the same field changed again later: explained, nothing changed until Undo anyway
  await call('update_record', { collection: 'contacts', id: 'c1', changes: { email: 'one@example.org' } });
  await call('update_record', { collection: 'contacts', id: 'c1', changes: { email: 'two@example.org' } });
  await btnT(/Change history/).first().click(); await p.waitForTimeout(400);
  const firstEmail = p.locator('[data-change]').filter({ hasText: /edit to contact Ann Van Dyke/ }).nth(1);
  await firstEmail.locator('button', { hasText: /^Undo this change$/ }).click(); await p.waitForTimeout(400);
  ok(/Not undone: contact Ann Van Dyke: email changed again later/.test(await firstEmail.innerText()), 'the same field changed again later: explained, nothing changed: ' + (await firstEmail.innerText()).replace(/\s+/g, ' ').slice(0, 220));
  d = await data(); ok(d.contacts.find((c) => c.id === 'c1').email === 'two@example.org', '…really unchanged');
  await firstEmail.locator('button', { hasText: /^Undo anyway$/ }).click(); await btnT(/^OK$/).first().click(); await p.waitForTimeout(1500);
  d = await data(); ok(d.contacts.find((c) => c.id === 'c1').email === 'ann@example.org', 'Undo anyway puts the field back');
  // undo the gift (nothing touched it since) — it goes away
  await giftRow.locator('button', { hasText: /^Undo this change$/ }).click(); await p.waitForTimeout(1500);
  d = await data(); ok(d.donations.length === 0, 'undo a single earlier change (the gift) without touching anything else');
  ok(d.contacts.find((c) => c.id === 'c1').renews === '2027-11-20', '…the later renewal is still there');
  // Who filter
  await p.locator('select[aria-label="Who"]').selectOption('you'); await p.waitForTimeout(200);
  ok((await p.locator('[data-change]').count()) >= 2 && !(await p.locator('[data-change]').filter({ hasText: /^.*Claude/ }).count()), 'filter: changes by people only');
  await p.locator('select[aria-label="Who"]').selectOption('all');
  // Ctrl+Z is logged too
  const before = (await data()).changeLog.length;
  await p.locator('body').click({ position: { x: 700, y: 20 } }); await p.keyboard.press('Control+z'); await p.waitForTimeout(1500);
  d = await data(); ok(d.changeLog.length === before + 1 && /^Undo: /.test(d.changeLog[0].label) && d.donations.length === 1, 'Ctrl+Z undoes and is listed in Change history');
  // it lasts after closing
  await restart(p); await p.waitForTimeout(1500);
  await btnT(/Change history/).first().click(); await p.waitForTimeout(400);
  // wait for the list rather than a fixed pause (failed now and then on a busy machine, main included)
  await p.waitForFunction((n) => document.querySelectorAll('[data-change]').length === n, d.changeLog.length, { timeout: 6000 }).catch(() => {});
  ok((await p.locator('[data-change]').count()) === d.changeLog.length, 'Change history is still there after Hestia restarts');

  // ── Settings › Claude ──
  await btnT(/^\W*Settings$/).first().click(); await p.waitForTimeout(300);
  await btnT(/^Claude$/).click(); await p.waitForTimeout(400);
  ok(/Claude connector: Off/.test(await body()) && /Not connected yet/.test(await body()), 'Settings › Claude: off and not connected');
  await btnT(/^Turn on$/).click(); await p.waitForTimeout(300);
  await btnT(/^Connect to Claude desktop$/).click(); await p.waitForTimeout(400);
  txt = await body();
  ok(/Claude connector: On/.test(txt) && /Connected/.test(txt) && /Connected\. Start a new chat/.test(txt) && /added a record — add Cara/.test(txt), 'turn on, connect (the install is noticed by itself, 0.9.117), recent activity');
  // ── 0.9.114: field types and field names ──
  r = await call('update_record', { collection: 'contacts', id: 'c2', changes: { tags: 'Board' } }); await p.waitForTimeout(1300); // autosave
  let c2 = JSON.parse(await p.evaluate(() => localStorage.getItem('hx'))).data.contacts.find((c) => c.id === 'c2');
  ok(r.result && Array.isArray(c2.tags) && c2.tags.includes('Board'), 'tags given as text are stored as a list (' + JSON.stringify(c2.tags) + ')');
  r = await call('update_record', { collection: 'contacts', id: 'c2', changes: { tags: { a: 1 } } });
  ok(/must be a list/.test(r.error || ''), 'an object for tags is refused: ' + r.error);
  r = await call('create_record', { collection: 'gifts', record: { contactId: 'c2', amount: 'fifty', date: '2026-11-01' } });
  ok(/amount must be a number/.test(r.error || ''), 'a gift amount in words is refused: ' + r.error);
  r = await call('create_record', { collection: 'gifts', record: { contactId: 'c2', amount: '$1,200.50', date: '2026-11-01', appealId: 'ap1' } }); await p.waitForTimeout(1300);
  const g = JSON.parse(await p.evaluate(() => localStorage.getItem('hx'))).data.donations.find((d) => d.id === (r.result && r.result.id));
  ok(g && g.amount === 1200.5, '"$1,200.50" is stored as the number 1200.5');
  r = await call('update_setting', { name: 'organization', value: 'DHS' });
  ok(/must be an object/.test(r.error || ''), 'organization given as text is refused: ' + r.error);
  r = await call('update_setting', { name: 'contact_lists', value: 'Members only' });
  ok(/must be a list/.test(r.error || ''), 'contact lists given as text are refused: ' + r.error);
  r = await call('update_setting', { name: 'backups', changes: { enabled: false } });
  ok(/only be changed in Hestia/.test(r.error || ''), 'Claude can\'t turn backups off: ' + r.error);
  r = await call('create_record', { collection: 'tasks', record: { title: 'Call Bob', assignedTo: 'c2' } });
  r = await call('get_record', { collection: 'contacts', id: 'c2' });
  ok(r.result && (r.result.related && r.result.related.tasks || r.result.tasks || []).some((t) => t.title === 'Call Bob'), 'a task assigned to Bob shows on his record');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
})().catch((e) => { console.log('CRASH', e.message); process.exit(1); });
