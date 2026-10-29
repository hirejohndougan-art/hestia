const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ExcelJS = require(path.resolve(__dirname, '../../node_modules/exceljs'));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.106: grant library (with Excel import/export), funders, reporting & compliance, grant tasks.
const Y = new Date().getFullYear();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const lastYearSoon = (() => { const d = new Date(); d.setDate(d.getDate() + 5); d.setFullYear(d.getFullYear() - 1); return iso(d); })();
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [{ id: 'v1', first: 'Vera', last: 'Volunteer', type: 'Individual', tags: ['Volunteer'], family: [] }],
  grants: [{ id: 'g1', funder: 'Moody Foundation', program: 'Roof', funderType: 'Foundation', stage: 'Awarded', amount: 10000, amountAwarded: 8000, deadlines: {}, narrative: {}, checklist: {}, budget: { lineItems: [{ id: 'l1', category: 'Roof', desc: '', amount: 8000, spent: 1500 }] } }],
  grantOpps: [
    { id: 'op1', funder: 'Houston Endowment', program: 'Arts & culture', funderType: 'Foundation', amountMin: 5000, amountMax: 25000, deadline: lastYearSoon, cycle: 'yearly', fit: 4, status: 'Planning to apply', grantIds: [] },
    { id: 'op2', funder: 'Moody Foundation', program: 'Community', amountMax: 50000, deadline: '', cycle: 'rolling', fit: 2, status: 'Watching', grantIds: [] } ],
  contactTags: ['Volunteer'], orgInfo: { name: 'Dickinson Historical Society' }, settings: { dark: false } } };
const mock = (opts) => { const KEY = 'hx'; try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed)); } catch { return; }
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], appLockStatus: async () => ({ enabled: false }), openDocument: async () => ({ ok: true }) };
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hgl-'));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + path.resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const body = () => p.locator('body').innerText();
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const field = (label) => p.locator('label').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::input').first();
  const okBtn = async () => { await btnT(/^(OK|Yes|Confirm)$/).first().click(); await p.waitForTimeout(400); };

  // ── 1. the library
  await nav('Fundraising', 'Grants');
  await p.locator('[data-grant-view="library"]').click(); await p.waitForTimeout(300);
  let t = await body();
  ok(/Grant library/.test(t) && /Houston Endowment/.test(t) && /Moody Foundation/.test(t), 'the Grants page has a Grant library tab listing opportunities');
  const rowTxt = await p.locator('[data-opp="op1"]').innerText();
  ok(rowTxt.includes('$5,000') && rowTxt.includes('$25,000') && /Every year/.test(rowTxt) && /★★★★☆/.test(rowTxt), 'a row shows the amount range, cycle and fit');
  const nextYear = String(Number(lastYearSoon.slice(0, 4)) + 1);
  ok(rowTxt.includes(nextYear) || rowTxt.includes(nextYear.slice(2)), 'a yearly deadline that passed last year rolls forward to this year: ' + rowTxt.replace(/\s+/g, ' '));
  ok(/1\s*\n?\s*Deadlines in the next 60 days/.test(t), 'the stats count deadlines in the next 60 days');
  // add one
  await btnT(/^\+ Add opportunity$/).click(); await p.waitForTimeout(300);
  await field('Funder').fill('Texas Historical Commission'); await field('Program').fill('Preservation Trust Fund');
  await field('Amount max \\(\\$\\)').fill('20000'); await field('Deadline').fill(inDays(40));
  await p.locator('button[aria-label="Fit 5 of 5"]').click();
  await btnT(/^Save opportunity$/).click(); await p.waitForTimeout(1500);
  let d = await data(); let thc = d.grantOpps.find((o) => o.funder === 'Texas Historical Commission');
  ok(thc && thc.amountMax === 20000 && thc.fit === 5 && thc.status === 'Watching', 'a new opportunity is saved to the library');
  // start an application from it
  await btnT(/^Start application$/).click(); await p.waitForTimeout(1500);
  d = await data(); thc = d.grantOpps.find((o) => o.id === thc.id);
  const app = d.grants.find((g) => g.oppId === thc.id);
  ok(app && app.funder === 'Texas Historical Commission' && app.program === 'Preservation Trust Fund' && app.amount === 20000, 'Start application creates a tracked application with funder, program and amount');
  ok(thc.status === 'Applied' && thc.grantIds.includes(app && app.id), 'the library entry is marked Applied and linked to the application');
  ok(/Reporting & compliance/.test(await body()) && /Preservation Trust Fund/.test(await body()), 'the new application opens');

  // ── 2. Excel export, edit, import
  await btnT(/^← |^Back$|^‹/).first().click().catch(() => {}); await p.waitForTimeout(300);
  await nav('Fundraising', 'Grants');
  await p.locator('[data-grant-view="library"]').click(); await p.waitForTimeout(300);
  const [dl] = await Promise.all([p.waitForEvent('download'), btnT(/^Export to Excel$/).click()]);
  const xf = path.join(tmp, 'lib.xlsx'); await dl.saveAs(xf);
  ok(/^grant-library-\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()), 'Export to Excel downloads an .xlsx named by date');
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(xf);
  const ws = wb.getWorksheet('Grant library');
  const hdr = ws.getRow(1).values.slice(1);
  ok(ws && ws.rowCount === 4 && hdr.includes('Funder') && hdr.includes('ID') && hdr.includes('Deadline') && wb.getWorksheet('About these columns'), 'a real workbook: 3 opportunities, a header row, and an "About these columns" sheet');
  const col = (h) => hdr.indexOf(h) + 1;
  // change one row, add a new row, add a bad-date row and a row with no funder
  ws.eachRow((r, i) => { if (i > 1 && r.getCell(col('Funder')).value === 'Moody Foundation') r.getCell(col('Fit (1-5)')).value = 4; });
  const add = (vals) => { const r = ws.addRow([]); Object.entries(vals).forEach(([h, v]) => { r.getCell(col(h)).value = v; }); };
  add({ Funder: 'Brown Foundation', Program: 'Small grants', 'Amount max': 15000, Deadline: new Date(Date.UTC(Y + 1, 2, 1)), Cycle: 'Every year', Status: 'Watching' });
  add({ Funder: 'Kempner Fund', Deadline: 'not a date' });
  add({ Program: 'Orphan row' });
  const xf2 = path.join(tmp, 'lib2.xlsx'); await wb.xlsx.writeFile(xf2);
  await p.locator('[data-import-file]').setInputFiles(xf2); await p.waitForTimeout(1500);
  t = await body();
  ok(/Import grant library/.test(t) && /Nothing is saved until you choose Import/.test(t), 'importing shows a preview first');
  ok(await p.locator('[data-import-row="new"]').count() === 2 && await p.locator('[data-import-row="update"]').count() === 1 && await p.locator('[data-import-row="skip"]').count() === 1, 'the preview shows 2 new, 1 update, 1 skipped');
  ok(/Kempner Fund/.test(t) && /left blank/.test(t), 'a bad date is pointed out rather than guessed');
  d = await data(); ok(d.grantOpps.length === 3, 'nothing is saved before Import');
  await btnT(/^Import 3 rows$/).first().click(); await p.waitForTimeout(600); await okBtn(); await p.waitForTimeout(1200);
  d = await data();
  const brown = d.grantOpps.find((o) => o.funder === 'Brown Foundation');
  ok(d.grantOpps.length === 5 && brown && brown.amountMax === 15000 && brown.deadline === `${Y + 1}-03-01` && brown.cycle === 'yearly', 'Import adds new rows (amount, date and cycle read correctly)');
  ok(d.grantOpps.find((o) => o.id === 'op2').fit === 4 && d.grantOpps.filter((o) => o.funder === 'Moody Foundation').length === 1, 'an exported row coming back updates the same entry (no duplicate)');
  // CSV too
  fs.writeFileSync(path.join(tmp, 'x.csv'), 'Funder,Program,Amount max\n"Summerlee Foundation","Texas history",10000\n');
  await p.locator('[data-import-file]').setInputFiles(path.join(tmp, 'x.csv')); await p.waitForTimeout(1000);
  ok(await p.locator('[data-import-row="new"]').count() === 1, 'a .csv file imports the same way');
  ok(/Not imported yet/.test(await body()) && await btnT(/^Import 1 row$/).count() === 3, 'the preview says plainly it is not imported yet, with the Import button at the top, in the header and at the bottom');
  await nav('Fundraising', 'Giving'); await nav('Fundraising', 'Grants'); await p.locator('[data-grant-view="library"]').click(); await p.waitForTimeout(400);
  ok(await p.locator('[data-import-pending]').count() === 1 && (await data()).grantOpps.length === 5, 'leaving and coming back keeps the preview waiting (nothing imported, nothing lost)');
  await btnT(/^Import 1 row$/).last().click(); await p.waitForTimeout(600); await okBtn(); await p.waitForTimeout(1200);
  ok((await data()).grantOpps.some((o) => o.funder === 'Summerlee Foundation') && await p.locator('[data-import-pending]').count() === 0, 'Import from the bottom button adds it and closes the preview');
  const [dl2] = await Promise.all([p.waitForEvent('download'), btnT(/^Blank template$/).click()]);
  const tf = path.join(tmp, 't.xlsx'); await dl2.saveAs(tf); const twb = new ExcelJS.Workbook(); await twb.xlsx.readFile(tf);
  ok(twb.getWorksheet('Grant library').rowCount === 2, 'the blank template has the columns and one example row');

  // ── 2b. start an application by searching the library
  await p.locator('[data-grant-view="list"]').click(); await p.waitForTimeout(300);
  await p.locator('[data-start-from-library]').click(); await p.waitForTimeout(300);
  ok(await p.locator('[data-pick]').count() === 6, 'Start from library lists the library (best fit first)');
  await p.locator('[data-picker-search] input').fill('texas history'); await p.waitForTimeout(300);
  ok(await p.locator('[data-pick]').count() === 1 && /Summerlee/.test(await p.locator('[data-pick]').first().innerText()), 'searching narrows it to the match');
  await p.locator('[data-pick]').first().locator('button').click(); await p.waitForTimeout(1500);
  d = await data();
  ok(d.grants.some((g) => g.funder === 'Summerlee Foundation' && g.oppId) && d.grantOpps.find((o) => o.funder === 'Summerlee Foundation').status === 'Applied' && /Reporting & compliance/.test(await body()), 'choosing one starts the application and opens it');
  await btnT(/Back$/).first().click(); await p.waitForTimeout(400);

  // ── 3. funders
  await p.locator('[data-grant-view="funders"]').click(); await p.waitForTimeout(300);
  t = await body();
  ok(/Funders \(\d+\)/.test(t) && await p.locator('[data-funder="Moody Foundation"]').count() === 1, 'Funders lists every funder named in applications and the library, once each');
  await p.locator('[data-funder="Moody Foundation"]').click(); await p.waitForTimeout(400);
  t = await body();
  ok(/Not saved as a funder yet/.test(t) && /Roof/.test(t) && /Community/.test(t), 'a funder page shows its applications and library entries');
  ok(/100%/.test(t), 'win rate counts the awarded application');
  await field('Name').nth(0).fill('Moody Foundation'); // unchanged name
  await p.locator('label').filter({ hasText: /^Title$/ }).locator('xpath=following-sibling::input').fill('Program officer');
  await p.locator('label').filter({ hasText: /^Email$/ }).locator('xpath=following-sibling::input').fill('po@moody.org');
  await btnT(/^Save as funder$/).click(); await p.waitForTimeout(1500);
  d = await data(); const fr = (d.funders || []).find((f) => f.name === 'Moody Foundation');
  ok(fr && fr.contactEmail === 'po@moody.org' && fr.contactTitle === 'Program officer', 'Save as funder keeps the record with its contact person');
  ok(d.grants.find((g) => g.id === 'g1').funderId === fr.id && d.grantOpps.find((o) => o.id === 'op2').funderId === fr.id, 'the funder\'s application and library entries are linked to the record');

  // ── 4. reporting & compliance
  await p.locator('.hrow').filter({ hasText: 'Roof' }).first().click(); await p.waitForTimeout(400);
  await p.locator('[data-grant-tab="reporting"]').click(); await p.waitForTimeout(300);
  await field('Amount received \\(\\$\\)').fill('5000'); await field('Check # / reference').fill('1042');
  await btnT(/^Record payment received$/).click(); await p.waitForTimeout(1500);
  d = await data(); const pay = (d.payments || []).find((x) => x.grantId === 'g1');
  ok(pay && pay.amt === 5000 && pay.src === 'grant' && pay.ref === '1042', 'a payment received is recorded as grant income, tied to the grant');
  t = await body();
  ok(/\$5000\.00\s*\n?\s*Received/.test(t) && /\$3000\.00\s*\n?\s*Still to come/.test(t) && /\$3500\.00\s*\n?\s*Unspent restricted funds/.test(t), 'awarded / received / still to come / unspent restricted funds are worked out');
  await btnT(/^\+ Add report$/).click(); await p.waitForTimeout(300);
  await p.locator('[data-report-row]').first().locator('input[type=date]').first().fill(inDays(-2)); await p.waitForTimeout(300);
  ok(/overdue/.test(await body()), 'an unsubmitted report past its due date is flagged overdue');
  await btnT(/^\+ Add deliverable$/).click(); await p.waitForTimeout(300);
  await p.locator('input[placeholder="What will be delivered"]').fill('Replace roof on depot'); await p.waitForTimeout(1500);
  d = await data(); const g1 = d.grants.find((g) => g.id === 'g1');
  ok(g1.reports.length === 1 && g1.reports[0].due === inDays(-2) && g1.deliverables[0].text === 'Replace roof on depot', 'reports and deliverables are saved on the grant');

  // ── 5. tasks
  await p.locator('[data-grant-tab="tasks"]').click(); await p.waitForTimeout(300);
  await field('Task').fill('Photograph the finished roof'); await field('Due').fill(inDays(10));
  await p.locator('label').filter({ hasText: /^Who$/ }).locator('xpath=following-sibling::select').selectOption('v1');
  await btnT(/^Add task$/).click(); await p.waitForTimeout(1500);
  d = await data(); const tk = d.tasks.find((x) => x.grantId === 'g1');
  ok(tk && tk.title === 'Photograph the finished roof' && tk.assignedTo === 'v1' && tk.due === inDays(10), 'a grant task is an ordinary task, assigned and dated, tied to the grant');
  ok(/Vera Volunteer/.test(await p.locator('[data-grant-task]').first().innerText()), 'the grant\'s Tasks tab lists it with who it\'s assigned to');
  await btnT(/^Open the Tasks page$/).click(); await p.waitForTimeout(600);
  await p.locator('tr').filter({ hasText: 'Photograph the finished roof' }).first().click(); await p.waitForTimeout(400);
  ok(await p.locator('[data-task-grant]').count() === 1, 'the Tasks page shows which grant a task is for');
  await p.locator('[data-task-grant]').click(); await p.waitForTimeout(600);
  ok(/Moody Foundation/.test(await body()) && /Reporting & compliance/.test(await body()), 'and links back to the grant');

  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 400)); process.exit(1); });
