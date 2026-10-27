const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.97: mailing history ("Mark as sent"), the Renewal run, dated thank-yous with a chosen
// template and a stored copy, tribute "family notified".
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const m = (id, first, last, renews, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews, joined: '2020-01-01', ...A(id + ' St'), ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }],
  contacts: [
    m('amy', 'Amy', 'Ames', iso(30), { level: 'Family', family: ['fin'] }),          // first notice
    m('fin', 'Fin', 'Ames', iso(30), { level: 'Family', familyOf: 'amy' }),           // covered: never
    m('ben', 'Ben', 'Bell', iso(-10), { status: 'due' }),                              // second notice
    m('cal', 'Cal', 'Cole', iso(-45), { status: 'due' }),                              // final notice
    m('dot', 'Dot', 'Dean', iso(-200), { status: 'lapsed' }),                          // lapsed appeal
    m('eve', 'Eve', 'Eck', iso(200)),                                                  // nothing yet
    m('gil', 'Gil', 'Gray', iso(20), { noSolicit: true }),                             // never
    m('hal', 'Hal', 'Hart', '', { level: 'Life', status: 'lifetime' }) ],              // never
  donations: [
    { id: 'd1', contact: 'Eve Eck', contactId: 'eve', amount: 120, fund: 'General', method: 'Check', date: iso(-3), receiptNo: '2026-0007' },
    { id: 'd2', contact: 'Ben Bell', contactId: 'ben', amount: 50, fund: 'General', method: 'Cash', date: iso(-2), tribute: 'memory', honoree: 'Rose Bell', notify: 'The Bell family' } ],
  letterTemplates: [
    { id: 't1', name: 'Renewal reminder', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, your membership renews {renews}.</p>' },
    { id: 't2', name: 'Final notice', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, last chance.</p>' },
    { id: 't3', name: 'We miss you', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, come back.</p>' },
    { id: 't4', name: 'Gift thanks', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, thank you for {gift_amount} to {gift_fund} (receipt {receipt_no}). {gift_tax_statement}</p>' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const lastDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  const db = async () => { await p.waitForTimeout(1500); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); };
  const stageCount = async (label) => { const t = await body(); const mm = t.match(new RegExp(label + '\\s*\\n?\\s*(\\d+) to print')); return mm ? Number(mm[1]) : -1; };
  const printAndMark = async (mark) => { await btnT(/^Print…$/).click(); await p.waitForTimeout(500); const asked = /print correctly\?/.test(await body()); await btnT(mark ? /^Mark as sent$/ : /^Not now$/).click(); await p.waitForTimeout(500); return asked; };

  // ── Renewal run
  await nav('Correspondence', 'Letters');
  await btnT(/^Renewal run$/).click(); await p.waitForTimeout(500);
  ok(await stageCount('First notice') === 1 && await stageCount('Second notice') === 1 && await stageCount('Final notice') === 1 && await stageCount('Lapsed appeal') === 1,
    'one member per stage (covered family member, No solicitations, lifetime and not-yet-due left out): ' + [await stageCount('First notice'), await stageCount('Second notice'), await stageCount('Final notice'), await stageCount('Lapsed appeal')].join('/'));
  ok(await p.getByLabel('Final notice letter').inputValue() === 't2' && await p.getByLabel('Lapsed appeal letter').inputValue() === 't3' && await p.getByLabel('First notice letter').inputValue() === 't1', 'each stage picks a sensible letter by name');
  await btnT(/^Print 1 letter$/).first().click(); await p.waitForTimeout(600);
  ok(/Dear Amy, your membership renews/.test(await lastDoc()), 'first notice letter merges for Amy');
  ok(await printAndMark(true), 'after Print… it asks whether it printed correctly');
  let d = await db();
  const e1 = (d.mailLog || [])[0] || {};
  ok(d.mailLog.length === 1 && e1.kind === 'renewal' && e1.stage === 'n1' && JSON.stringify(e1.ids) === '["amy"]' && e1.date === iso(0), 'Mark as sent records the notice (stage n1, Amy, today): ' + JSON.stringify(e1).slice(0, 160));
  ok(await stageCount('First notice') === 0 && /Marked sent: First notice/.test(await body()), 'Amy is off the first-notice list; envelopes/labels offered for the batch');
  // Not now records nothing
  await p.locator('div').filter({ hasText: /^Second notice/ }).first().locator('xpath=ancestor::div[.//button[starts-with(normalize-space(.),"Print 1")]][1]').locator('button', { hasText: /^Print 1 letter$/ }).first().click(); await p.waitForTimeout(600);
  await printAndMark(false);
  d = await db();
  ok(d.mailLog.length === 1 && await stageCount('Second notice') === 1, '"Not now" records nothing; Ben stays on the second-notice list');
  // contact timeline shows the notice
  await nav('People', 'Contacts');
  await p.locator('tr.hrow:has-text("Amy Ames")').first().click(); await p.waitForTimeout(500);
  ok(/Renewal notice[\s\S]{0,40}First notice/.test(await body()), "Amy's timeline shows the renewal notice");

  // ── Thank-you with a chosen template, Mark as sent → dated, copy kept
  await nav('Fundraising', 'Giving');
  await p.getByLabel('Thank-you letter').selectOption('t4'); await p.waitForTimeout(400);
  await btnT(/^Send ack$/).first().click(); await p.waitForTimeout(600);
  const ack = await lastDoc();
  ok(/thank you for \$120\.00 to General \(receipt 2026-0007\)\. No goods or services were provided/.test(ack), 'thank-you uses the chosen template with gift fields filled in');
  d = await db(); ok(!(d.donations.find((x) => x.id === 'd1') || {}).ack, 'not marked thanked just by printing');
  await printAndMark(true);
  d = await db(); const g1 = d.donations.find((x) => x.id === 'd1');
  ok(g1.ack && g1.ackDate === iso(0) && g1.ackTemplate === 'Gift thanks' && /\$120\.00/.test(g1.ackCopy || ''), 'Mark as sent: thanked, dated, letter name and a copy stored');
  ok(/Thanked /.test(await body()) && await btnT(/^Reprint letter$/).count() >= 1, 'Giving shows "Thanked <date>" and Reprint letter');
  ok((d.mailLog || []).some((e) => e.kind === 'ack' && e.giftId === 'd1' && e.ids[0] === 'eve'), 'thank-you is in the mailing history');

  // ── Tribute notice: dashboard item until the family is notified
  await nav('', 'Dashboard');
  ok(/1 tribute notice to send to the family/.test(await body()), 'Dashboard lists the tribute notice to send');
  await nav('Fundraising', 'Giving');
  await btnT(/^Tribute notice$/).first().click(); await p.waitForTimeout(600);
  ok(/in loving memory[\s\S]*Rose Bell/.test(await lastDoc()) && !/\$50/.test(await lastDoc()), 'tribute notice names the honoree, never the amount');
  await printAndMark(true);
  d = await db(); ok((d.donations.find((x) => x.id === 'd2') || {}).tributeNotified === iso(0), 'Mark as sent records "family notified"');
  await nav('', 'Dashboard');
  ok(!/tribute notice to send/.test(await body()), 'Dashboard item clears');

  // ── a Letters group run is logged for everyone who got a copy
  await nav('Correspondence', 'Letters');
  await btnT(/^Generate$/).first().click(); await p.waitForTimeout(400);
  await btnT(/^A group$/).click(); await p.waitForTimeout(200);
  await p.locator('select').filter({ has: p.locator('option[value="all_members"]') }).first().selectOption('all_members'); await p.waitForTimeout(300);
  const ask = p.getByLabel(/asks for money/); if (await ask.isChecked()) await ask.uncheck();
  await btnT(/^Print \d+ letters?/).first().click(); await p.waitForTimeout(600);
  await printAndMark(true);
  d = await db(); const run = (d.mailLog || []).find((e) => e.kind === 'letter');
  ok(run && run.ids.length >= 6 && /All members/.test(run.name), 'group letter run logged with its group name: ' + (run ? run.name + ' / ' + run.ids.length : 'none'));

  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
