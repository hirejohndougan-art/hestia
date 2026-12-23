const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Reports line-by-line review fixes (0.9.91)
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const Y = String(new Date().getFullYear());
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }], contactTags: ['Newsletter'],
  contacts: [
    { id: 'ann', first: 'Ann', last: 'Able', type: 'Individual', level: 'Individual', status: 'due', tags: [], family: [], ...A('1 A St') },
    { id: 'don', first: 'Don', last: 'Dead', type: 'Individual', level: 'Individual', status: 'due', deceased: true, tags: ['Newsletter'], family: [], ...A('2 B St') },
    { id: 'gina', first: 'Gina', last: 'Gift', type: 'Individual', level: 'Individual', status: 'active', tags: [], family: [], ...A('3 C St') },
    { id: 'pat', first: 'Pat', last: 'Payer', type: 'Individual', tags: [], family: [] },
    { id: 'lou', first: 'Lou', last: 'Life', type: 'Individual', level: 'Individual', status: 'lifetime', tags: [], family: [] },
    { id: 'bob', first: 'Bob', last: 'Bad', type: 'Individual', tags: ['Newsletter'], family: [], addressBad: true, ...A('4 D St') },
    { id: 'gail', first: 'Gail', last: 'Good', type: 'Individual', tags: ['Newsletter'], family: [], ...A('5 E St') } ],
  donations: [
    { id: 'd1', contact: 'Ann Able', contactId: 'ann', amount: 100, fund: 'General', method: 'Check', date: Y + '-03-01' },
    { id: 'd2', contact: 'Ann Able', contactId: 'ann', amount: 200, inkind: true, method: 'In-kind', desc: 'Piano', date: Y + '-03-05' },
    { id: 'd3', contact: 'Secret Sam', anonymous: true, amount: 500, fund: 'General', method: 'Cash', date: Y + '-04-01' },
    { id: 'd4', contact: 'Gail Good', contactId: 'gail', amount: 50, fund: 'General', method: 'Cash', date: 'Mar 9, ' + Y },
    { id: 'd5', contact: 'Gail Good', contactId: 'gail', amount: '25', fund: 'General', method: 'Cash', date: Y + '-05-01' } ],
  payments: [
    { id: 'p1', who: 'Pat Payer', contact: 'pat', forContact: 'gina', what: 'Individual gift membership for Gina Gift', amt: 35, type: 'Cash', src: 'dues', date: Y + '-02-01' },
    { id: 'p2', who: 'Walk-in', what: 'Shop sale S1', amt: 30, type: 'Cash', date: Y + '-01-10' },
    { id: 'p3', who: 'Walk-in', what: 'Refund — sale S1', amt: -30, type: 'Cash', date: Y + '-01-11' },
    { id: 'p4', who: 'Walk-in', what: 'Shop sale S2', amt: 20, type: 'Venmo', date: Y + '-02-10' } ],
  salesHistory: [
    { id: 'S1', iso: Y + '-01-10T10:00:00', taxed: true, tax: 2, subtotal: 28, total: 30, refunded: true, lines: [] },
    { id: 'S2', iso: Y + '-02-10T10:00:00', taxed: true, tax: 1.5, subtotal: 18.5, total: 20, lines: [] },
    { id: 'S3', iso: (Number(Y) - 1) + '-06-01T10:00:00', taxed: true, tax: 1, subtotal: 10, total: 11, lines: [] } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => [], vaultHasMasterPassword: async () => false }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const pick = async (title) => { await p.locator(`[data-report="${RID[title] || title}"]`).first().click(); await p.waitForTimeout(400); };
  const body = async () => p.locator('body').innerText();
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400);
  await pick('Members due');
  let t = await body();
  ok(/Ann Able|Able, Ann/.test(t) && !/Don Dead|Dead, Don/.test(t), 'members due leaves out the deceased');
  await pick('Dues paid');
  await p.locator('select').filter({ has: p.locator('option[value="unpaid"]') }).first().selectOption('unpaid'); await p.waitForTimeout(300);
  t = await body();
  ok(/Ann Able|Able, Ann/.test(t) && !/Gina Gift|Gift, Gina/.test(t) && !/Lou Life|Life, Lou/.test(t) && !/Don Dead|Dead, Don/.test(t), 'not-paid list: gift membership credited to member, no lifetime, no deceased');
  ok(await p.locator('select').filter({ has: p.locator('option', { hasText: 'All lists' }) }).count() === 0 && await p.locator('input[type=date]').count() === 0, 'Dues paid shows only its own boxes, not the shared filters it ignores');
  await pick('List mailing sheet'); // 0.9.101: pick the report first; only the filters it uses appear
  await p.locator('select').filter({ has: p.locator('option', { hasText: 'All lists' }) }).first().selectOption('Newsletter'); await p.waitForTimeout(200);
  t = await body();
  ok(/Gail Good|Good, Gail/.test(t) && !/Bob Bad|Bad, Bob/.test(t) && !/Don Dead|Dead, Don/.test(t), 'mailing sheet: no bad addresses, no deceased');
  await pick('Donors by giving level');
  t = await body();
  ok(!/Secret Sam/.test(t) && /1 anonymous gift/.test(t), 'donor wall never names an anonymous donor');
  ok(/Gail Good|Good, Gail/.test(t) && /\$75\.00/.test(t), 'older "Mar 9, YYYY" date counted; string amount added as a number');
  await nav('', 'Reports'); await p.locator('[data-report-cat="financial"]').click(); await p.waitForTimeout(400);
  await pick('Giving report');
  t = await body();
  ok(/\$675\.00 in cash gifts/.test(t) && /Donated items \(donor-estimated, not cash\)\s*\$200\.00/.test(t), 'giving report: cash total excludes donated items');
  await pick('Sales report');
  t = await body();
  ok(/Venmo\s*\$20\.00/.test(t) && /Net sales\s*\$20\.00/.test(t), 'shop sales: refund subtracted, other payment types listed');
  await p.locator('input[type=date]').nth(0).fill(Y + '-01-01'); await p.locator('input[type=date]').nth(1).fill(Y + '-12-31'); await p.waitForTimeout(200);
  await pick('Sales tax collected');
  ok(await p.locator('input[type=date]').nth(0).inputValue() === Y + '-01-01', 'a date range carries over between reports that both use dates');
  t = await body();
  ok(/Sales tax collected\s*\$1\.50/.test(t) && /1 refunded sale excluded/.test(t), 'sales tax: date range applies, refunded sale excluded');
  ok((await body()).match(/Reports — Financial|Reports — Membership/g).length === 1, 'Financial: one page heading');
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400); await pick('Donors by giving level'); await p.locator('input[type=date]').count() === 0 || await p.locator('input[type=date]').nth(0).fill(Y + '-01-01');
  await pick('Membership summary'); await p.locator('input[type=date]').nth(0).fill(Y + '-01-01'); await p.waitForTimeout(150);
  await pick('Membership roster');
  ok(await p.locator('input[type=date]').nth(0).inputValue() === '' && /Renews from/.test(await body()), 'switching to a report whose dates mean renewal dates clears the range and says so');
  ok((await body()).match(/Reports — Financial|Reports — Membership/g).length === 1 && ((await body()).match(/\nReports\n/g) || []).length <= 1, 'one page heading, not a second "Reports" inside it (the one allowed is the menu entry, build list 54)');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
