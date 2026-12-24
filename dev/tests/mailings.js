const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Labels + Envelopes line-by-line review fixes (0.9.91)
const A = { addr1: '1 Main St', city: 'Dickinson', state: 'TX', zip: '77539' };
const M = { type: 'Individual', tags: ['Member'], family: [], level: 'Individual', status: 'active' };
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [
    { id: 'c1', first: 'John', last: 'Smith', email: 'home@x.org', spouseId: 'c2', ...M, ...A },
    { id: 'c2', first: 'Mary', last: 'Smith', email: 'HOME@x.org', spouseId: 'c1', ...M, ...A },
    { id: 'c3', first: 'Ann', last: '<Hara & Co>', email: 'ann@x.org', emailOptOut: true, ...M, addr1: '5 Elm', city: 'Hitchcock', state: 'TX', zip: '77563' },
    { id: 'c4', first: 'Pete', last: 'Jones', email: 'pete@x.org', spouseId: 'c5', ...M, addr1: '7 Oak', city: '', state: 'TX', zip: '77539' },
    { id: 'c5', first: 'Rita', last: 'Jones', email: 'rita@x.org', spouseId: 'c4', deceased: true, ...M, addr1: '7 Oak', city: '', state: 'TX', zip: '77539' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { await require('./pw').go(p, item); await p.waitForTimeout(300); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const lastDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  const closePreview = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
  await nav('Correspondence', 'Labels');
  // 1. one label per household, widow(er) not addressed with the late spouse, text escaped, no ", TX"
  await btnT(/^Print 3 labels$/).click(); await p.waitForTimeout(600);
  let doc = await lastDoc();
  ok(/John and Mary Smith/.test(doc) && !/>Mary Smith</.test(doc), 'couple gets one label addressed to both');
  ok(/>Pete Jones</.test(doc) && !/Rita/.test(doc), 'widower\'s label does not name the late spouse');
  ok(/Ann &lt;Hara &amp; Co&gt;/.test(doc) && /TX 77539/.test(doc) && !/, TX 77539/.test(doc.replace(/Dickinson, TX 77539/g, '')), 'label text escaped; no stray comma when city is blank');
  await closePreview();
  // 2. household toggle off -> one each
  await p.getByText('One per household (couples get a single piece addressed to both)').click(); await p.waitForTimeout(300);
  ok(await btnT(/^Print 4 labels$/).count() === 1, 'household toggle off prints one label per person');
  // 3. Email this group skips opted-out and deceased, one per inbox
  await btnT(/^Email$/).first().click(); await p.waitForTimeout(300); ok(/2 emails to send/.test(await body()) && /all 2 on BCC/.test(await body()), 'email group: John/Mary share one inbox, Ann opted out, Rita deceased -> 2: ' + ((await body()).match(/\d+ emails? to send/) || [''])[0]);
  await btnT(/^Labels$/).first().click(); await p.waitForTimeout(300); await btnT(/Labels printing off center/).click(); await p.waitForTimeout(200);
  // 4. all columns off -> print refuses with a message instead of misplacing labels
  const boxes = p.locator('label').filter({ hasText: /^\s*Print\s*$/ }).locator('input[type=checkbox]');
  const n = await boxes.count(); for (let i = 0; i < n; i++) { await boxes.nth(i).uncheck(); await p.waitForTimeout(150); }
  await btnT(/^Print \d+ labels/).first().click(); await p.waitForTimeout(400);
  ok(n === 3 && /All label columns are turned off/.test(await body()), 'all columns off: print explains instead of misplacing labels (' + n + ' columns)');
  await btnT(/^OK$/).first().click().catch(() => {}); await p.waitForTimeout(200);
  // 5. envelopes: escaped, household, and the reset dot clears BOTH offsets
  await nav('Correspondence', 'Envelopes');
  await p.getByText('One per household (couples get a single piece addressed to both)').click(); await p.waitForTimeout(300); await btnT(/^Print 3 envelopes$/).click(); await p.waitForTimeout(600);
  doc = await lastDoc();
  ok(/John and Mary Smith/.test(doc) && /Ann &lt;Hara &amp; Co&gt;/.test(doc), 'envelopes: one per household and escaped');
  await closePreview();
  await btnT(/Printer alignment/).first().click(); await p.waitForTimeout(200);
  const pad = p.locator('div').filter({ hasText: /^Recipient address/ }).first();
  await pad.locator('button', { hasText: '→' }).click(); await p.waitForTimeout(150);
  await pad.locator('button', { hasText: '↓' }).click(); await p.waitForTimeout(150);
  await pad.locator('button', { hasText: '•' }).click(); await p.waitForTimeout(1300);
  const es = (await data()).envSettings || {};
  ok((Number(es.toX) || 0) === 0 && (Number(es.toY) || 0) === 0, 'envelope reset clears both across and down: ' + JSON.stringify({ toX: es.toX, toY: es.toY }));
  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
