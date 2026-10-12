const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Letters line-by-line review fixes (0.9.91)
const ADDR = { addr1: '1 Main St', city: 'Dickinson', state: 'TX', zip: '77539' };
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [
    { id: 'c1', prefix: 'Mrs.', first: 'Ann', last: 'Smith', type: 'Individual', email: 'shared@x.org', tags: ['Donor'], family: [], ...ADDR },
    { id: 'c2', first: 'Ann', last: 'Smith', type: 'Individual', email: 'ann2@x.org', tags: ['Donor'], family: [], addr1: '9 Oak Ln', city: 'Hitchcock', state: 'TX', zip: '77563' },
    { id: 'c3', first: 'Bob', last: 'Smith', type: 'Individual', email: 'Shared@x.org', tags: [], family: [] } ],
  donations: [
    { id: 'd1', contact: 'Ann Smith', contactId: 'c1', amount: 100, fund: 'General', method: 'Check', date: '2025-03-01', receiptNo: '2025-0001' },
    { id: 'd2', contact: 'Ann Smith', contactId: 'c2', amount: 50, fund: 'General', method: 'Cash', date: '2025-04-01' },
    { id: 'd3', contact: 'Ann Smith', contactId: 'c1', amount: 200, fund: 'General', method: 'In-kind', inkind: true, desc: 'Television <42in>', date: '2025-05-01' },
    { id: 'd4', contact: '', amount: 20, fund: 'General', method: 'Cash', date: '2025-06-01' },
    { id: 'd5', contact: 'Ann Smith', contactId: 'c1', amount: 999, fund: 'General', method: 'Cash', date: '' } ],
  letterTemplates: [{ id: 't1', name: 'Thanks', kind: 'letter', headerId: '', body: '<p>Dear <span data-field="first_name">{first_name}</span>, thank you.</p><div data-floating-imgs style="display:none">%5B%5D</div>' }] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  await nav('Correspondence', 'Letters');
  // 1. template list shows readable text, not HTML or hidden image data
  const card = await body();
  ok(/Dear \{first_name\}, thank you\./.test(card) && !/data-floating|<p>|%5B/.test(card), 'template preview is readable text');
  // 2. year-end statements
  await btnT(/^Year-end statements$/).click(); await p.waitForTimeout(300);
  await p.locator('select').filter({ has: p.locator('option[value="2025"]') }).first().selectOption('2025');
  await btnT(/^Generate statements$/).click(); await p.waitForTimeout(900);
  const anonMsg = /1 anonymous gift was left out/.test(await body());
  const docs = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || ''));
  const st = docs.find((h) => /Giving Statement/.test(h)) || '';
  const parts = st.split('2025 Giving Statement</h1>').slice(1);
  const mine = parts.find((x) => /Dear Mrs\. Smith/.test(x)) || '';
  const annParts = parts.filter((x) => /Dear (Mrs\. Smith|Ann)\b/.test(x));
  ok(parts.length === 2 && annParts.length === 2 && annParts.some((x) => /\$50\.00/.test(x) && !/\$100\.00/.test(x)), 'two different Ann Smiths get separate statements (was merged by name): ' + parts.length + '/' + annParts.length);
  ok(/Total 2025 cash contributions<\/span><span>\$100\.00/.test(mine) && /Donated items/.test(mine) && /Television &lt;42in&gt;/.test(mine), 'cash total excludes donated items; items listed separately and escaped');
  ok(!/999/.test(st) && !/undefined/.test(st) && anonMsg, 'undated gift not included; anonymous gift left out with a note');
  ok(/<th>Date<\/th><th>Fund<\/th><th>Receipt<\/th><th style="text-align:right">Amount<\/th>/.test(mine), 'table headers match the four columns');
  for (const t of ['OK', 'Close', 'Cancel']) { const x = btnT(new RegExp('^' + t + '$')); if (await x.count()) { await x.first().click().catch(() => {}); await p.waitForTimeout(150); } }
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // 3. Generate for ONE contact with no address still prints
  await nav('Correspondence', 'Letters');
  await btnT(/^Generate$/).first().click(); await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Bob'); await p.waitForTimeout(250);
  await p.locator('button:has-text("Bob Smith")').first().click(); await p.waitForTimeout(300);
  const pb = btnT(/^Print 1/);
  ok(await pb.count() > 0 && await pb.first().isEnabled(), 'single contact without an address can still be printed');
  // 4. email in batches: one message per shared inbox
  const eb = btnT(/Email in batches/);
  await btnT(/^A group$/).click(); await p.waitForTimeout(200);
  await p.locator('select').filter({ has: p.locator('option[value="all"]') }).first().selectOption('all'); await p.waitForTimeout(300);
  await eb.first().click(); await p.waitForTimeout(400);
  const stepTxt = await body();
  ok(/0 of 2 opened/.test(stepTxt), 'shared inbox gets one message (3 contacts with email, 2 addresses): ' + (stepTxt.match(/\d+ of \d+ opened/) || [''])[0]);
  await btnT(/^Close$/).first().click(); await p.waitForTimeout(200);
  // 5. editor Back asks before discarding changes
  await p.locator('button').filter({ hasText: /Back$/ }).first().click(); await p.waitForTimeout(300);
  await btnT(/^Edit$/).first().click(); await p.waitForTimeout(600);
  await p.locator('.lbody').click(); await p.keyboard.type(' Extra words.'); await p.waitForTimeout(500);
  await btnT(/← Back/).first().dispatchEvent('mousedown'); await p.waitForTimeout(300);
  const asked = /Leave without saving\?/.test(await body());
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  ok(asked && await p.locator('.lbody').count() === 1, 'editor Back asks before discarding, Cancel stays in the editor');
  // OK discards; an untouched template then leaves without asking
  await btnT(/← Back/).first().dispatchEvent('mousedown'); await p.waitForTimeout(300);
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(400);
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data.letterTemplates[0].body);
  await btnT(/^Edit$/).first().click(); await p.waitForTimeout(600);
  await btnT(/← Back/).first().dispatchEvent('mousedown'); await p.waitForTimeout(300);
  ok(!/Extra words/.test(kept) && !/Leave without saving\?/.test(await body()) && /Letter templates/.test(await body()), 'discarded edits not saved; untouched template leaves without a prompt');
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
