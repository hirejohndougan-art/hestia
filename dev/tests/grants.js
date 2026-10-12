const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Grants line-by-line review fixes (0.9.91)
const CFG = { stages: [{ name: 'Researching', tone: 'orange' }, { name: 'Drafting', tone: 'orange' }, { name: 'Submitted', tone: 'accent' }, { name: 'Awarded', tone: 'green' }, { name: 'Declined', tone: 'red' }, { name: 'Closed', tone: 'muted' }],
  deadlines: [{ key: 'loi', label: 'LOI due' }], narrative: [], checklist: [{ section: 'Extra Docs', items: ['Map'] }],
  funderTypes: ['Foundation', 'Other'], awardedStages: ['Awarded'], closedStages: ['Closed', 'Declined'] };
const SEED = (today) => ({ app: 'Hestia', version: 1, data: { contacts: [], levels: [{ name: 'Individual', dues: 35, term: '1 year' }], grantConfig: CFG,
  grants: [
    { id: 'g1', funder: 'Legacy Fund', program: '', funderType: 'Foundation', stage: 'Drafting', amount: 5000, amountAwarded: 0, deadlines: { loi: today }, narrative: {}, checklist: {}, budget: { lineItems: [] } },
    { id: 'g2', funder: 'Edit Fund', program: 'Roof', funderType: 'Foundation', stage: 'Submitted', amount: 1000, amountAwarded: 0, deadlines: {}, narrative: {}, checklist: {}, budget: { lineItems: [] } } ] } });
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 }, timezoneId: 'America/Chicago' });
  const d0 = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const today = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  await ctx.addInitScript(mock, { seed: SEED(today) });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const okBtn = () => p.locator('button').filter({ hasText: /^OK$/ });
  await nav('Fundraising', 'Grants');
  // 1. a deadline that is TODAY still counts as the next deadline (UTC parsing dropped it in Texas)
  const row = await p.locator('.hrow').filter({ hasText: 'Legacy Fund' }).first().innerText();
  ok(/LOI due in 0d/.test(row) && /LOI due soon/.test(row), 'deadline due today shows as next deadline + soon badge: ' + JSON.stringify(row.replace(/\n/g, ' | ')));
  // 2. wizard step for a template section the (older) grant has no data for: Add used to crash
  await p.locator('.hrow').filter({ hasText: 'Legacy Fund' }).first().click(); await p.waitForTimeout(400);
  await p.locator('button').filter({ hasText: /Wizard$/ }).first().click(); await p.waitForTimeout(300);
  await p.locator('button').filter({ hasText: /^Extra Docs ›$/ }).first().click(); await p.waitForTimeout(300);
  await p.locator('input[placeholder="+ Add custom item"]').first().fill('Survey');
  await p.locator('button').filter({ hasText: /^Add$/ }).first().click(); await p.waitForTimeout(800);
  let d = await data();
  ok(errs.length === 0 && ((d.grants.find((g) => g.id === 'g1').checklist || {})['Extra Docs'] || []).some((i) => i.label === 'Survey'), 'wizard: add item to a section with no data yet works ' + JSON.stringify(errs));
  await p.locator('button').filter({ hasText: /^Exit wizard$/ }).click(); await p.waitForTimeout(300);
  // 3. budget line delete asks first
  await p.locator('button').filter({ hasText: /^Budget$/ }).first().click(); await p.waitForTimeout(300);
  await p.locator('button').filter({ hasText: /^\+ Add line$/ }).click(); await p.waitForTimeout(200);
  await p.locator('table input').first().fill('Printing'); await p.waitForTimeout(200);
  await p.locator('table button').filter({ hasText: '✕' }).first().click(); await p.waitForTimeout(300);
  const asked = /Remove the budget line/.test(await p.locator('body').innerText());
  await p.locator('button').filter({ hasText: /^Cancel$/ }).first().click(); await p.waitForTimeout(800);
  d = await data();
  ok(asked && (d.grants.find((g) => g.id === 'g1').budget.lineItems || []).length === 1, 'budget line delete asks, Cancel keeps it');
  // 4. Edit details -> Awarded offers to record income (was silently skipped)
  await p.locator('button').filter({ hasText: /Back$/ }).first().click(); await p.waitForTimeout(400);
  await p.locator('.hrow').filter({ hasText: 'Edit Fund' }).first().click(); await p.waitForTimeout(400);
  await p.locator('button').filter({ hasText: /^Edit details$/ }).click(); await p.waitForTimeout(300);
  await p.locator('select').filter({ has: p.locator('option[value="Awarded"]') }).first().selectOption('Awarded');
  await p.locator('button').filter({ hasText: /^Save grant$/ }).click(); await p.waitForTimeout(400);
  const prompt = /Record the \$1000\.00 award from Edit Fund as income\?/.test(await p.locator('body').innerText());
  if (await okBtn().count()) await okBtn().first().click(); await p.waitForTimeout(900);
  d = await data();
  const pay = (d.payments || []).find((x) => x.src === 'grant');
  const g2 = d.grants.find((g) => g.id === 'g2');
  ok(prompt && pay && pay.amt === 1000 && /^\d{4}-\d{2}-\d{2}$/.test(pay.date) && g2.stage === 'Awarded' && g2.recorded, 'Edit details -> Awarded records income once: ' + JSON.stringify(pay));
  // 5. renaming the grant's current stage keeps the grant in it and keeps it "awarded"
  await p.locator('button').filter({ hasText: /^Customize$/ }).click(); await p.waitForTimeout(300);
  await p.locator('input[value="Awarded"]').first().fill('Funded'); await p.waitForTimeout(1500);
  d = await data();
  const s2 = d.grants.find((g) => g.id === 'g2');
  ok(s2.stage === 'Funded' && s2.structure && JSON.stringify(s2.structure.awardedStages) === '["Funded"]' && s2.structure.checklist.some((c) => c.section === 'Extra Docs'), 'rename current stage: grant follows, still awarded, built from YOUR template: ' + JSON.stringify({ stage: s2.stage, aw: s2.structure && s2.structure.awardedStages }));
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
