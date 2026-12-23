const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.116 (build list 80, 74, 75, 72): People → Lists; the Renewal run's counts on the Dashboard;
// {member_no} and {renew_url}; Contacts → Clean up → Membership checks with one-click fixes.
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const m = (id, first, last, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', ...A(id + ' St'), ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 30, term: '1 year' }, { name: 'Family', dues: 45, term: '1 year' }, { name: 'Student & Senior', dues: 20, term: 'lifetime' }],
  orgInfo: { name: 'Test Society', website: 'example.org', renewUrl: 'example.org/join' },
  contactTags: ['Member', 'Volunteer'],
  letterTemplates: [{ id: 't1', name: 'Card note', kind: 'letter', headerId: '', body: '<p>Member {member_no}: renew at {renew_url}.</p>' }],
  contacts: [
    m('ind', 'Ida', 'Individual', { memberNo: '1001' }),
    m('soon', 'Sue', 'Soon', { renews: iso(10) }),                 // First notice
    m('due', 'Dot', 'Due', { status: 'due', renews: iso(-10) }),   // Second notice
    m('lap', 'Lou', 'Lapsed', { status: 'lapsed', renews: iso(-400) }), // Lapsed appeal
    m('sen', 'Sam', 'Senior', { level: 'Student & Senior', status: 'lifetime', renews: iso(-100) }), // lifetime with a date
    m('fam', 'Fay', 'Family', { level: 'Family' }),                 // family level, nobody covered
    m('odd', 'Otto', 'Odd', { level: 'Senior Citizen' }),           // level not in Settings
    m('paid', 'Pat', 'Paid', { status: 'lapsed', renews: iso(150) }), // renewal ahead, status lapsed
    m('gone', 'Nell', 'Nowhere', { email: '', addr1: '', city: '', zip: '' }), // no address, no email
    { id: 'vol', first: 'Val', last: 'Volunteer', type: 'Individual', email: 'val@x.org', tags: ['Volunteer'], family: [], level: '', status: 'active', ...A('7 V St') },
    { id: 'org', first: '', last: '', org: 'Bayou Bank', type: 'Organization', email: 'b@x.org', tags: [], family: [], level: '', ...A('1 Main') } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  // ── 75: the two new merge fields (pure library, no browser) ──
  const os = require('os'), path = require('path'), fs = require('fs');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hx-')), 'letters.cjs');
  require('child_process').execFileSync(path.resolve(__dirname, '../../node_modules/.bin/esbuild'), [path.resolve(__dirname, '../../src/lib/letters.js'), '--bundle', '--platform=node', '--format=cjs', '--outfile=' + out, '--loader:.woff2=file', '--log-level=error']);
  const L = require(out);
  const f = (k) => L.LETTER_FIELDS.find((x) => x.key === k);
  ok(!!f('member_no') && f('member_no').get({ memberNo: '1042' }) === '1042', '75 {member_no} gives the member number');
  ok(!!f('renew_url') && f('renew_url').get({}, { orgInfo: { renewUrl: 'example.org/join', website: 'example.org' } }) === 'example.org/join', '75 {renew_url} gives the join/renew page');
  ok(f('renew_url').get({}, { orgInfo: { website: 'example.org' } }) === 'example.org', '75 {renew_url} falls back to the website');

  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const body = async () => p.locator('body').innerText();
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&()]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };

  // ── 74: Dashboard line for the Renewal run ──
  const t = await body();
  const line = (t.match(/Renewal run: [^\n]*/) || [''])[0];
  ok(/Renewal run: 3 notices ready/.test(line), '74 Dashboard says 3 renewal notices are ready: ' + line);
  ok(/First notice 1/.test(line) && /Second notice 1/.test(line) && /Lapsed appeal 1/.test(line), '74 broken down by stage');
  // the Renewal run itself lists the same people
  await p.locator('button').filter({ hasText: /Renewal run: 3 notices ready/ }).first().click(); await p.waitForTimeout(800);
  const rr = await body();
  ok(/Renewal run/.test(rr) && /First notice\s*1 to print/.test(rr) && /Second notice\s*1 to print/.test(rr) && /Final notice\s*0 to print/.test(rr) && /Lapsed appeal\s*1 to print/.test(rr), '74 the line opens the Renewal run, which counts the same');

  // ── 80: People → Lists ──
  await nav('People', 'Lists');
  const lt = await body();
  ok(/Lists/.test(await p.locator('h1').first().innerText()), '80 People → Lists opens');
  ok(/Non-members \(no level\)\s*2/.test(lt), '80 Lists shows 2 non-members');
  ok(/Members \(any status\)\s*9/.test(lt), '80 and 9 members');
  ok(/Manage contact lists/.test(lt), '80 Manage contact lists is on the Lists page');
  await p.locator('div').filter({ hasText: /^Non-members \(no level\)/ }).locator('xpath=..').getByText('Show in Contacts').first().click(); await p.waitForTimeout(700);
  const names = (await p.locator('tr.hrow td:first-child').allInnerTexts()).map((s) => s.trim());
  ok(names.length === 2 && names.some((n) => /Bayou Bank/.test(n)) && names.some((n) => /Val Volunteer/.test(n)), '80 Show in Contacts opens the non-members: ' + JSON.stringify(names));
  await nav('People', 'Lists');
  await p.locator('div').filter({ hasText: /^Non-members \(no level\)/ }).locator('xpath=..').getByText('Save as a selection').first().click(); await p.waitForTimeout(500);
  ok(/New saved selection/.test(await body()), '80 Save as a selection opens a new selection');
  await p.locator('button').filter({ hasText: /^\s*Save\s*$/ }).first().click(); await p.waitForTimeout(1800); // autosave
  let saved = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')));
  ok((saved.data.selections || []).some((s) => s.name === 'Non-members' && s.who === 'nonmembers'), '80 the Non-members selection is saved');
  // Letters' Saved selections button now goes to People → Lists
  await nav('Correspondence', 'Letters');
  await p.locator('button').filter({ hasText: /^\s*Saved selections\s*$/ }).first().click(); await p.waitForTimeout(600);
  ok(/Lists/.test(await p.locator('h1').first().innerText()), '80 Letters → Saved selections opens People → Lists');

  // ── 75: the setting ──
  await nav('', 'Settings'); await p.waitForTimeout(300);
  ok(/Join \/ renew online page/.test(await body()), '75 Settings → Organization has the join/renew page');

  // ── 72: Clean up contacts → Membership ──
  await nav('People', 'Contacts');
  await p.locator('button').filter({ hasText: /^Clean up contacts/ }).click(); await p.waitForTimeout(400);
  await p.locator('[role=tab]').filter({ hasText: /^Membership/ }).click(); await p.waitForTimeout(400);
  const ct = await p.locator('[data-membership-checks]').innerText();
  for (const [re, who] of [[/Status with no membership level \(1\)/, 'Val Volunteer'], [/Lifetime member with a renewal date \(1\)/, 'Sam Senior'], [/Level not in Settings \(1\)/, 'Otto Odd'], [/Family level, nobody covered \(1\)/, 'Fay Family'], [/Renewal date ahead, status says due or lapsed \(1\)/, 'Pat Paid'], [/Member with no address and no email \(1\)/, 'Nell Nowhere']]) ok(re.test(ct) && ct.includes(who), '72 check found: ' + re.source.replace(/\\/g, '') + ' — ' + who);
  ok(!/Ida Individual/.test(ct) && !/Sue Soon/.test(ct), '72 healthy members are not listed');
  const fixRow = (who) => p.locator('[data-membership-checks] div').filter({ hasText: new RegExp('^' + who) }).locator('xpath=..');
  await fixRow('Val Volunteer').getByRole('button', { name: 'Clear the status' }).click(); await p.waitForTimeout(500);
  await fixRow('Sam Senior').getByRole('button', { name: 'Make lifetime, clear the date' }).click(); await p.waitForTimeout(500);
  await fixRow('Pat Paid').getByRole('button', { name: 'Mark active' }).click(); await p.waitForTimeout(1800); // autosave
  saved = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')));
  const C = (id) => saved.data.contacts.find((c) => c.id === id) || {};
  ok(C('vol').status === '', '72 fix: status cleared on the no-level contact');
  ok(C('sen').renews === '' && C('sen').status === 'lifetime', '72 fix: lifetime member made lifetime, date cleared');
  ok(C('paid').status === 'active', '72 fix: paid-ahead member marked active');
  ok(C('odd').level === 'Senior Citizen' && C('gone').status === 'active', '72 nothing else changed');
  const ct2 = await p.locator('[data-membership-checks]').innerText();
  ok(!/Val Volunteer/.test(ct2) && !/Sam Senior/.test(ct2) && !/Pat Paid/.test(ct2), '72 fixed records leave the list');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
