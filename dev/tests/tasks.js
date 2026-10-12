const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Tasks + Committees review fixes (0.9.91)
const SEED = { app: 'Hestia', version: 1, data: { levels: [],
  contacts: [{ id: 'v1', first: 'Vera', last: 'Vol', type: 'Individual', tags: ['Volunteer'], family: [] }],
  committees: [{ id: 'cm1', name: 'Events', description: '', chairId: '', memberIds: ['v1'], meetings: [], reminders: [] }],
  tasks: [
    { id: 't1', title: 'Weekly sweep', description: '', contact: '', priority: 'Medium', due: '2026-10-05', reminder: '', done: false, assignedTo: '', assignedToCommittee: '', recurrence: { type: 'weekly' }, completionNotes: '' },
    { id: 't2', title: 'Order chairs', description: '', contact: '', priority: 'High', due: '2030-01-01', reminder: '', done: false, assignedTo: 'Vera Vol', assignedToCommittee: 'cm1', recurrence: { type: 'none' }, completionNotes: '' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  await nav('People', 'Tasks');
  // 1. task page stays current; complete -> reopen -> complete makes ONE next occurrence
  await p.locator('tr').filter({ hasText: 'Weekly sweep' }).first().click(); await p.waitForTimeout(300);
  await btnT(/^Mark complete$/).click(); await p.waitForTimeout(300);
  const flipped = await btnT(/^Mark pending$/).count() === 1;
  await btnT(/^Mark pending$/).click(); await p.waitForTimeout(300);
  await btnT(/^Mark complete$/).click(); await p.waitForTimeout(1000);
  const nexts = (await data()).tasks.filter((t) => t.title === 'Weekly sweep' && t.due === '2026-10-12');
  ok(flipped && nexts.length === 1, 'task page updates; repeating task gets exactly one next occurrence (' + nexts.length + ')');
  await p.locator('button').filter({ hasText: /Back$/ }).first().click(); await p.waitForTimeout(300);
  // 2. older committee task stored the assignee's NAME: shown and filterable
  ok(/Order chairs[\s\S]*Vera Vol/.test(await body()), 'legacy name-assigned task shows its assignee');
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'All people' }) }).first().selectOption('v1'); await p.waitForTimeout(300);
  ok(/Order chairs/.test(await body()), 'person filter finds the legacy name-assigned task');
  // 3. committee: print shows the name, editor resolves to the id and saves the id
  await nav('People', 'Committees');
  await p.getByText('Events', { exact: true }).first().click(); await p.waitForTimeout(400);
  await btnT(/Print tasks/).click(); await p.waitForTimeout(600);
  const docs = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || ''));
  ok((docs.find((h) => /Task list/.test(h)) || '').includes('Vera Vol'), 'committee print names the assignee');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.locator('button[title="Edit"]').first().click(); await p.waitForTimeout(300);
  const v = await p.locator('select').filter({ has: p.locator('option', { hasText: 'Whole committee' }) }).first().inputValue();
  await btnT(/^Save task$/).click(); await p.waitForTimeout(900);
  ok(v === 'v1' && (await data()).tasks.find((t) => t.id === 't2').assignedTo === 'v1', 'committee task editor stores the contact id: ' + v);
  // 4. deleting the committee really clears the link
  await btnT(/^Delete committee$/).first().click(); await p.waitForTimeout(200);
  await btnT(/^Delete committee$/).last().click(); await p.waitForTimeout(900);
  ok((await data()).tasks.find((t) => t.id === 't2').assignedToCommittee === '', 'deleted committee: its tasks lose the link (as the dialog says)');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
