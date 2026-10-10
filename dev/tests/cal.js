const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const today = new Date(); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const SEED = { app: 'Hestia', version: 1, data: { contacts: [ { id: 'c1', first: 'Dead', last: 'Member', type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(new Date(today.getTime() + 3*864e5)), deceased: true } ], levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  calEvents: [ { id: 'ce1', title: 'Board meeting', type: 'Meeting', date: iso(today), allDay: false, start: '14:00', end: '15:30', repeat: 'weekly', repeatUntil: '', notes: '' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1300);
  await p.locator('button').filter({ hasText: /^\W*Calendar\s*$/ }).first().click(); await p.waitForTimeout(500);
  await p.locator('button').filter({ hasText: /^Agenda$/ }).click(); await p.waitForTimeout(300);
  const ag = await p.locator('body').innerText();
  ok(/Board meeting\s*2:00pm/.test(ag), 'agenda shows Board meeting at 2:00pm (not All day)');
  ok(!/Dead Member/.test(ag), 'deceased member renewal not on calendar');
  await p.locator('button').filter({ hasText: /^Week$/ }).click(); await p.waitForTimeout(300);
  const twoPmCellHasIt = await p.locator('div:has(> div:text-is("2pm"))').first().innerText();
  ok(/Board meeting/.test(twoPmCellHasIt), 'week view shows it in the 2pm row');
  await p.getByText('Export', { exact: true }).click(); await p.waitForTimeout(300);
  const dlBtn = p.locator('button').filter({ hasText: /Download|\.ics|Export/ }).last();
  const [dl] = await Promise.all([p.waitForEvent('download'), dlBtn.click()]);
  const ics = require('fs').readFileSync(await dl.path(), 'utf8');
  const uids = (ics.match(/UID:[^\r\n]+/g) || []).filter((u) => u.includes('ce1'));
  ok(uids.length >= 4 && new Set(uids).size === uids.length, `ICS: ${uids.length} weekly occurrences with distinct UIDs`);
  ok(/DTSTART:\d{8}T140000/.test(ics) && /DTEND:\d{8}T153000/.test(ics), 'ICS has timed start and end');
  // delete asks first
  await p.locator('button').filter({ hasText: /^Agenda$/ }).click(); await p.waitForTimeout(300);
  await p.getByText('Board meeting').first().click(); await p.waitForTimeout(300);
  await p.getByText('Delete', { exact: true }).click(); await p.waitForTimeout(300);
  ok(/every date in the series will be removed/.test(await p.locator('body').innerText()), 'delete of repeating event asks and warns about the series');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); console.log(`${pass} passed, ${fail} failed`); process.exit(1); });
