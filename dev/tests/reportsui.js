const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.102 Reports: grouped list with plain names, click-to-sort columns (preview and live
// tables, print follows), date ranges on Dues paid / Every payment / Money in by payment type.
const Y = new Date().getFullYear();
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }],
  contacts: [
    { id: 'ann', first: 'Ann', last: 'Able', level: 'Individual', status: 'active', tags: [], family: [], renews: (Y + 1) + '-03-01' },
    { id: 'zed', first: 'Zed', last: 'Zane', level: 'Individual', status: 'due', tags: [], family: [], renews: (Y + 1) + '-01-01' },
    { id: 'bea', first: 'Bea', last: 'Moss', level: 'Family', status: 'active', tags: [], family: [], renews: (Y + 1) + '-02-01' } ],
  payments: [
    { id: 'p1', who: 'Ann Able', contact: 'ann', what: 'Individual dues', amt: 35, type: 'Check', src: 'dues', date: Y + '-02-03' },
    { id: 'p2', who: 'Bea Moss', contact: 'bea', what: 'Family dues', amt: 60, type: 'Cash', src: 'dues', date: Y + '-06-10' },
    { id: 'p3', who: 'Zed Zane', contact: 'zed', what: 'Individual dues', amt: 35, type: 'Cash', src: 'dues', date: (Y - 1) + '-12-15' } ] } };
const mock = (opts) => { try { localStorage.setItem('hx', JSON.stringify(opts.seed)); } catch { return; } // the print preview's sandboxed frame has no storage
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem('hx')), save: async () => true, saveSync: async () => true, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], appLockStatus: async () => ({ enabled: false }) };
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const body = () => p.locator('body').innerText();
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const pick = async (id) => { await p.locator(`[data-report="${id}"]`).click(); await p.waitForTimeout(400); };
  // first column of the on-screen table that has heading `col`
  const column = (col) => p.evaluate((col) => { const t = [...document.querySelectorAll('table')].find((x) => x.offsetParent && [...x.querySelectorAll('th')].some((h) => h.textContent.trim() === col)); if (!t) return null; const i = [...t.querySelectorAll('thead th')].findIndex((h) => h.textContent.trim() === col); return [...t.querySelectorAll('tbody tr')].map((r) => r.cells[i] ? r.cells[i].textContent.trim() : ''); }, col);
  const previewDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };

  // 1. the grouped list
  await nav('Reports', 'Membership & contacts');
  let t = await body();
  ok(['Members', 'Donors & gifts', 'Lists & mailing', 'Clean-up'].every((g) => new RegExp(g, 'i').test(t)), 'reports are listed in groups: Members, Donors & gifts, Lists & mailing, Clean-up');
  ok(await p.locator('[data-report]').count() >= 20 && await p.locator('select').filter({ has: p.locator('option', { hasText: 'Membership roster' }) }).count() === 0, 'every report is a button in the list (no long dropdown)');
  ok(/Member list/.test(t) && /Who has paid dues/.test(t) && /Gifts not yet thanked/.test(t), 'plain names (Member list, Who has paid dues, Gifts not yet thanked)');

  // 2. printable preview: click a heading to sort, again to reverse; print follows
  await pick('memroster');
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Able, Ann', 'Moss, Bea', 'Zane, Zed']), 'member list starts A–Z by last name');
  await p.locator('th[data-sortcol="Member"]').click(); await p.waitForTimeout(300);
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Zane, Zed', 'Moss, Bea', 'Able, Ann']), 'clicking the sorted heading reverses it (Z–A)');
  ok(await p.locator('th[data-sortcol="Member"]').getAttribute('data-sortdir') === 'desc', 'the heading shows which way it is sorted');
  await p.locator('th[data-sortcol="Renews"]').click(); await p.waitForTimeout(300);
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Zane, Zed', 'Moss, Bea', 'Able, Ann']) && JSON.stringify(await column('Renews')) === JSON.stringify(['Jan 1, ' + (Y + 1), 'Feb 1, ' + (Y + 1), 'Mar 1, ' + (Y + 1)]), 'clicking Renews sorts by date (soonest first)');
  await btnT(/^Print$/).click(); await p.waitForTimeout(600);
  const pd = await previewDoc(); const order = [...pd.matchAll(/<tr[^>]*>\s*<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1].trim());
  ok(JSON.stringify(order.slice(0, 3)) === JSON.stringify(['Zane, Zed', 'Moss, Bea', 'Able, Ann']), 'Print opens in the order chosen on screen: ' + order.slice(0, 3).join(' · '));
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);

  // 3. live table (Who has paid dues): click-to-sort and a date range
  await pick('duespaid');
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Able, Ann', 'Moss, Bea']), 'who has paid dues: this year, A–Z');
  ok(await p.locator('[data-sorthead="Amount"]').count() === 1 && (await column('Amount')) !== null, 'live table headings are clickable and keep their own text');
  await p.locator('[data-sorthead="Amount"]').click(); await p.waitForTimeout(200); await p.locator('[data-sorthead="Amount"]').click(); await p.waitForTimeout(200);
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Moss, Bea', 'Able, Ann']), 'Amount clicked twice: largest first');
  ok(await p.locator('select').filter({ has: p.locator('option', { hasText: 'Payment date' }) }).count() === 0, 'the separate "Sort by" box is gone');
  await p.locator('select').filter({ has: p.locator('option[value="custom"]') }).first().selectOption('custom'); await p.waitForTimeout(200);
  await p.locator('input[type=date]').nth(0).fill(Y + '-06-01'); await p.waitForTimeout(300);
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Moss, Bea']) && /1\s*paid/.test(await body()), 'dates I choose: only dues paid from June 1 on');
  await p.locator('input[type=date]').nth(0).fill((Y - 1) + '-12-01'); await p.locator('input[type=date]').nth(1).fill((Y - 1) + '-12-31'); await p.waitForTimeout(300);
  ok(JSON.stringify(await column('Member')) === JSON.stringify(['Zane, Zed']), 'a range in last December finds the payment made then');

  // 4. financial reports that had no dates
  await nav('Reports', 'Financial');
  ok(await p.locator('[data-report="peopleledger"]').count() === 0 && await p.locator('[data-report="donsdues"]').count() === 1, '"People payments" (same lines as "Dues and donations") is no longer listed separately');
  await pick('ledger');
  ok(await p.locator('input[type=date]').count() === 2, 'Every payment has a date range');
  ok((await column('From')).length === 3, 'every payment: all 3 before a range is set');
  await btnT(/^This year/).click(); await p.waitForTimeout(300);
  ok((await column('From')).length === 2 && !(await column('From')).includes('Zane, Zed'), 'This year: last December\'s payment drops out');
  await pick('payments');
  ok(await p.locator('input[type=date]').count() === 2 && /2 payments/.test(await body()), 'Money in, by payment type keeps the range (2 payments this year)');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
