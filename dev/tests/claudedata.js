// dev/tests/claudedata.js — Claude can change data itself, without the mouse (0.9.120): membership levels and
// giving tiers kept without an id, many records in one step, merging two contacts, renaming lists and funds,
// and the tool list coming from the running Hestia instead of the installed extension.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const { TOOLS } = require('../../electron/claude/tools.js'); const { createClaudeServer } = require('../../electron/claude/server.js');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const t = reporter(); const ok = (c, m) => t.ok(!!c, m);
const C = (id, first, last, x) => ({ id, first, last, type: 'Individual', tags: [], family: [], level: '', status: '', ...x });
const SEED = { orgInfo: { name: 'Test' }, contactTags: ['Board', 'Newsletter', 'Volunteer'],
  levels: [{ name: 'Individual', dues: 30, term: '1 year' }, { name: 'Student & Senior', dues: 20, term: 'lifetime' }, { name: 'Empty', dues: 5, term: '1 year' }],
  givingTiers: [{ name: 'Friend', min: 0 }, { name: 'Patron', min: 500 }],
  contacts: [C('a', 'Ann', 'Alpha', { level: 'Student & Senior', status: 'active', tags: ['Newsletter'] }), C('b', 'Bob', 'Beta', { level: 'Student & Senior', status: 'active', renews: '2027-08-14' }),
    C('c', 'Cy', 'Gamma', { level: 'Student & Senior', status: 'lapsed' }), C('d', 'Dee', 'Delta', { level: 'Individual', status: 'active', renews: '2027-09-01', tags: ['Newsletter'] }),
    C('k', 'Kay', 'Dupe', { email: 'kay@old.org', city: 'Dickinson', notes: 'Met at tea', memberNo: '' }), C('r', 'Kay', 'Dupe', { email: 'kay@new.org', city: 'League City', cell: '(281) 555-0101', notes: 'Quilts', memberNo: '1007' })],
  donations: [{ id: 'g1', contactId: 'r', contact: 'Kay Dupe', amount: 50, date: '2026-05-01', fund: 'Building' }], payments: [{ id: 'p1', contact: 'r', who: 'Kay Dupe', amt: 30, date: '2026-05-01', what: 'dues', src: 'dues' }],
  volHours: [{ id: 'v1', volId: 'r', hours: 2, date: '2026-05-02' }], tasks: [{ id: 't1', title: 'Call Kay', contactId: 'r' }], selections: [{ id: 's1', name: 'News', list: 'Newsletter' }] };
(async () => {
  const b = await chromium.launch(); const p = await open(b, { seed: SEED }); let r, d; const con = (id) => d.contacts.find((x) => x.id === id);
  // levels with no id
  r = await p.claude('list_records', { collection: 'membership_levels' });
  ok(r.result.records.every((l) => l.id === l.name), 'levels kept without an id are shown with one Claude can use');
  r = await p.claude('update_record', { collection: 'membership_levels', id: 'Student & Senior', changes: { term: '1 year' } }); d = await p.data();
  ok(!r.error && d.levels[1].term === '1 year', 'Claude changes a level from lifetime to 1 year (' + (r.error || d.levels[1].term) + ')');
  ok(d.levels.length === 3 && d.levels.every((l) => !('id' in l)) && d.levels[0].dues === 30, 'the other levels are as they were, and no id is written into them');
  ok(r.result && r.result.members === 3 && /1 active one has no renewal date/.test(r.result.note), 'it says what that means for the members on it');
  r = await p.claude('membership_renewals', { within_days: 730 }); ok(r.result.members.some((m) => m.id === 'b'), 'members at that level come up for renewal now');
  r = await p.claude('undo_change', {}); d = await p.data(); ok(d.levels[1].term === 'lifetime', 'and it can be undone');
  r = await p.claude('update_record', { collection: 'membership_levels', id: 'student & senior', changes: { term: 'annual' } }); d = await p.data(); ok(d.levels[1].term === '1 year', '"annual" is 1 year');
  r = await p.claude('update_record', { collection: 'membership_levels', id: 'Individual', changes: { term: 'whenever' } }); ok(/1 year/.test(r.error || ''), 'a term Hestia does not know is refused');
  r = await p.claude('update_record', { collection: 'membership_levels', id: 'Individual', changes: { name: 'Friend of DHS' } }); d = await p.data(); ok(d.levels[0].name === 'Friend of DHS' && con('d').level === 'Friend of DHS' && r.result.id === 'Friend of DHS', 'renaming one moves its members');
  r = await p.claude('delete_record', { collection: 'membership_levels', id: 'Friend of DHS' }); ok(/1 member is on/.test(r.error || ''), 'a level with members is not deleted');
  r = await p.claude('delete_record', { collection: 'membership_levels', id: 'Empty' }); d = await p.data(); ok(d.levels.length === 2 && !d.levels.some((l) => l.name === 'Empty'), 'an unused one is, and only that one');
  r = await p.claude('update_record', { collection: 'giving_tiers', id: 'Patron', changes: { min: 750 } }); d = await p.data(); ok(d.givingTiers[1].min === 750 && d.givingTiers[0].min === 0, 'giving tiers too');
  // many at once
  r = await p.claude('update_many', { collection: 'contacts', where: { level: 'Student & Senior', status: 'active', renews: { exists: false } }, changes: { renews: '8/31/2027' }, dry_run: true }); d = await p.data();
  ok(r.result && r.result.wouldChange === 1 && !con('a').renews, 'a trial run says who would change, and changes nothing');
  r = await p.claude('update_many', { collection: 'contacts', where: { level: 'Student & Senior' }, changes: { renews: '2027-08-31', city: 'Dickinson' }, request: 'all' }); d = await p.data();
  ok(r.result.count === 3 && ['a', 'b', 'c'].every((x) => con(x).renews === '2027-08-31' && con(x).city === 'Dickinson') && con('d').renews === '2027-09-01', 'one call changes everyone who matches and nobody else');
  const log = d.changeLog[0]; ok(log.by === 'Claude' && log.changes.length === 3, 'as one entry in Change history');
  await p.claude('undo_change', {}); d = await p.data(); ok(!con('a').renews && con('b').renews === '2027-08-14' && !con('c').city, 'one undo puts them all back');
  r = await p.claude('update_many', { collection: 'contacts', ids: ['a', 'nope'], changes: { city: 'X' } }); d = await p.data(); ok(/nope/.test(r.error || '') && !con('a').city, 'one wrong id and nothing changes');
  r = await p.claude('update_many', { collection: 'contacts', changes: { city: 'X' } }); d = await p.data(); ok(r.error && !d.contacts.some((c) => c.city === 'X'), 'with neither ids nor filters it refuses, rather than changing everybody');
  r = await p.claude('update_many', { collection: 'contacts', where: {}, changes: { city: 'X' } }); ok(r.error, 'nor with an empty filter');
  r = await p.claude('update_many', { collection: 'sales', where: { id: 'x' }, changes: { total: 1 } }); ok(/read-only/.test(r.error || ''), 'the register\'s sales stay read-only');
  r = await p.claude('create_many', { collection: 'contacts', records: [{ first: 'New', last: 'One', tags: ['Docents'] }, { first: 'Bad' , tags: 5 }] }); d = await p.data(); ok(/Record 2/.test(r.error || '') && !d.contacts.some((c) => c.last === 'One'), 'one bad record in a batch and none are added');
  r = await p.claude('create_many', { collection: 'contacts', records: [{ first: 'New', last: 'One', tags: ['Docents'] }, { first: 'New', last: 'Two' }] }); d = await p.data(); ok(r.result.count === 2 && d.contacts.filter((c) => c.first === 'New').length === 2 && d.contactTags.includes('Docents'), 'a good batch is added, and its new list joins the lists');
  r = await p.claude('create_many', { collection: 'gifts', records: [{ amount: 10, contactId: 'a', date: '2026-06-01' }, { amount: 20, contactId: 'd', date: '2026-06-01' }] }); d = await p.data(); const rc = d.donations.filter((g) => [10, 20].includes(g.amount)).map((g) => g.receiptNo); ok(rc.length === 2 && rc[0] && rc[0] !== rc[1], 'gifts added together get their own receipt numbers (' + rc.join(', ') + ')');
  // merge
  r = await p.claude('merge_contacts', { keepId: 'k', removeId: 'r' }); d = await p.data(); const k = con('k');
  ok(!con('r') && k.cell === '(281) 555-0101' && k.memberNo === '1007' && k.city === 'Dickinson', 'merging keeps one record and fills its blanks');
  ok(k.email === 'kay@old.org' && k.altEmail === 'kay@new.org' && /Met at tea/.test(k.notes) && /Quilts/.test(k.notes), 'both email addresses and both notes are kept');
  ok(d.donations.find((g) => g.id === 'g1').contactId === 'k' && d.payments.find((x) => x.id === 'p1').contact === 'k' && d.volHours[0].volId === 'k' && d.tasks[0].contactId === 'k', 'gifts, payments, hours and tasks move to it');
  ok(r.result.notKept.length === 1 && r.result.notKept[0].field === 'city', 'and it says what was not kept (' + JSON.stringify(r.result.notKept) + ')');
  await p.claude('undo_change', {}); d = await p.data(); ok(con('r') && con('k').email === 'kay@old.org' && !con('k').altEmail && d.donations.find((g) => g.id === 'g1').contactId === 'r', 'one undo brings the other record back');
  r = await p.claude('merge_contacts', { keepId: 'k', removeId: 'k' }); ok(r.error, 'a record is not merged with itself');
  // lists and funds
  r = await p.claude('change_list', { kind: 'contact_list', from: 'Newsletter', to: 'Email news' }); d = await p.data(); ok(d.contactTags.includes('Email news') && !d.contactTags.includes('Newsletter') && con('a').tags[0] === 'Email news' && d.selections[0].list === 'Email news' && r.result.contacts === 2, 'renaming a list renames it on everyone and in saved selections');
  r = await p.claude('change_list', { kind: 'contact_list', from: 'Volunteer', to: 'Helpers' }); ok(/Volunteers page/.test(r.error || ''), 'the Volunteer list keeps its name');
  r = await p.claude('change_list', { kind: 'fund', from: 'Building', to: 'Depot' }); d = await p.data(); ok(d.orgInfo.funds.some((f) => f.name === 'Depot') && d.donations.find((g) => g.id === 'g1').fund === 'Depot', 'renaming a fund moves its gifts');
  r = await p.claude('change_list', { kind: 'contact_list', from: 'Email news' }); ok(r.error, 'neither a new name nor remove: refused');
  ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs)); await b.close();
  // the tool list comes from the running Hestia
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hcd-'));
  const srv = createClaudeServer({ dataDir: dir, getWindow: () => null, storeFile: () => ({}), launch: {}, version: '9' }); await srv.setEnabled(true);
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'hext-')); fs.copyFileSync(path.join(__dirname, '../../electron/claude/hestia-mcp.js'), path.join(old, 'hestia-mcp.js')); fs.writeFileSync(path.join(old, 'tools.js'), 'module.exports = { TOOLS: [{ name: "hestia_overview", inputSchema: { type: "object" } }] };'); // an older extension
  const ask = () => new Promise((res) => { const c = spawn(process.execPath, [path.join(old, 'hestia-mcp.js')], { env: { ...process.env, HESTIA_DATA_DIR: dir } }); let o = ''; c.stdout.on('data', (x) => { o += x; if (o.includes('\n')) { c.kill(); res(JSON.parse(o).result.tools.map((x) => x.name)); } }); c.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n'); });
  let names = await ask(); ok(names.length === TOOLS.length && names.includes('update_many'), 'an older extension still offers the running Hestia\'s new tools (' + names.length + ')');
  await srv.setEnabled(false); names = await ask(); ok(names.length === 1, 'and falls back to its own list when Hestia is not there');
  t.end();
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
