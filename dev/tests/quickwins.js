const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.96: contact lists in every mailing picker; Postcards picker and exclusions; benefits value and
// the dues tax statement; Export CSV from the print preview; addressee/greeting overrides;
// "No solicitations"; family handover when the primary dies; member discount suggestion;
// thank-you letters state goods/services received.
const A = (s, z) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: z || '77539' });
const mk = (id, first, last, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: [], family: [], ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }, { name: 'Patron', dues: 150, term: '1 year', benefitValue: 40 }],
  contactTags: ['Member', 'Donor', 'Volunteer', 'Gala guests'],
  contacts: [
    mk('ann', 'Ann', 'Able', { tags: ['Member', 'Gala guests'], level: 'Patron', status: 'due', renews: '2026-01-01', ...A('1 A St') }),
    mk('bob', 'Bob', 'Baker', { tags: ['Member', 'Gala guests'], level: 'Individual', status: 'due', renews: '2026-01-01', noSolicit: true, ...A('2 B St') }),
    mk('cy', 'Cy', 'Cole', { tags: ['Gala guests'], commPref: 'No contact', ...A('3 C St') }),
    mk('di', 'Di', 'Dunn', { tags: ['Member'], level: 'Individual', status: 'active', renews: '2027-01-01', addressee: 'Mrs. Robert Dunn', salutation: 'Mrs. Dunn', ...A('4 D St') }),
    mk('ed', 'Ed', 'Eads', { tags: ['Member'], level: 'Family', status: 'active', renews: '2027-05-01', family: ['fay'], spouseId: 'fay', ...A('5 E St') }),
    mk('fay', 'Fay', 'Eads', { tags: ['Member'], level: 'Family', status: 'active', renews: '2027-05-01', familyOf: 'ed', spouseId: 'ed', ...A('5 E St') }),
    mk('gus', 'Gus', 'Gale', { tags: ['Gala guests'], addressBad: true, ...A('7 G St') }) ],
  donations: [ { id: 'd1', contact: 'Di Dunn', contactId: 'di', amount: 200, fund: 'General', method: 'Check', date: '2026-03-01', quidDesc: 'Gala dinner for two', quidValue: 80 } ],
  catalog: [ { id: 'p1', name: 'History mug', code: 'MUG1', price: 10, stock: 9, cat: 'Merch' } ],
  letterTemplates: [
    { id: 't1', name: 'Renewal reminder', kind: 'letter', headerId: '', body: '<p>Dear {first_name}, please renew.</p>' },
    { id: 't2', name: 'Dues thanks', kind: 'letter', headerId: '', body: '<p>Dear {first_name}. {dues_tax_statement}</p>' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({}), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) };
  window.__dl = []; const ou = URL.createObjectURL; URL.createObjectURL = (blob) => { blob.text().then((t) => window.__dl.push(t)); return ou.call(URL, blob); }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 }, acceptDownloads: true }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const lastDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  const closePreview = async () => { const c = btnT(/^Cancel$/); if (await c.count()) { await c.first().click(); await p.waitForTimeout(250); } };
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);

  // ── 1. Letters: a contact list is a group; "No contact" left out; renewal letter skips "No solicitations"
  await nav('Correspondence', 'Letters');
  await p.locator('div:has(> div:text-is("Renewal reminder")), div').filter({ hasText: /^Renewal reminder/ }).first().locator('xpath=..').locator('button:has-text("Generate")').first().click().catch(async () => { await btnT(/^Generate$/).first().click(); });
  await p.waitForTimeout(400);
  await btnT(/^A group$/).click(); await p.waitForTimeout(200);
  const sendTo = p.locator('select').filter({ has: p.locator('option[value="list:Gala guests"]') }).first();
  ok(await sendTo.count() === 1, 'Letters: "List: Gala guests" is offered as a group');
  await sendTo.selectOption('list:Gala guests'); await p.waitForTimeout(300);
  const askBox = p.getByLabel(/asks for money/);
  ok(await askBox.isChecked(), 'a "Renewal reminder" letter is treated as an ask by default');
  let t = await body();
  ok(/Print 1 letter/.test(t), 'list letter: only Ann (Cy is "No contact", Bob "No solicitations", Gus has a bad address): ' + (t.match(/Print \d+ letters?/) || [''])[0]);
  await askBox.uncheck(); await p.waitForTimeout(200);
  ok(/Print 2 letters/.test(await body()), 'unticking "asks for money" brings Bob back');
  await p.locator('button').filter({ hasText: /Back$/ }).first().click(); await p.waitForTimeout(300);

  // ── 2. Batch Email offers lists
  await btnT(/^Batch email$/i).first().click(); await p.waitForTimeout(400);
  ok(await p.locator('select option[value="list:Gala guests"]').count() === 1, 'Batch Email: lists are offered');
  await p.locator('select').filter({ has: p.locator('option[value="list:Gala guests"]') }).first().selectOption('list:Gala guests'); await p.waitForTimeout(300);
  t = await body(); ok(/Start \u2014 3 recipients/.test(t), 'Batch Email list: Ann, Bob, Gus (bad postal address is fine for email); Cy (No contact) left out: ' + (t.match(/Start \u2014 \d+ recipients?/) || [''])[0]);

  // ── 3. Labels: lists + addressee override on the label
  await nav('Correspondence', 'Labels');
  ok(/List: Gala guests/.test(await body()), 'Labels: lists appear in "Choose a group"');
  await btnT(/^Active members/).first().click(); await p.waitForTimeout(300);
  await btnT(/^Print labels/).first().click(); await p.waitForTimeout(600);
  let doc = await lastDoc();
  ok(/Mrs\. Robert Dunn/.test(doc) && !/>Di Dunn</.test(doc), 'addressee override prints on the label');
  ok(/Ed (and|&amp;|&) Fay Eads|Ed and Fay Eads/.test(doc), 'couple still gets one household label');
  await closePreview();

  // ── 4. Postcards: group picker, exclusions, household
  await nav('Correspondence', 'Postcards');
  const pcSel = p.locator('select').filter({ has: p.locator('option[value="list:Gala guests"]') }).first();
  ok(await pcSel.count() === 1, 'Postcards: has a "Send to" picker with lists');
  t = await body();
  ok(/Print 4 postcards/.test(t), 'Postcards (all contacts): Ann, Bob, Di, Eads household — not Cy (No contact) or Gus (bad address): ' + (t.match(/Print \d+ postcards?/) || [''])[0]);
  ok(/1 marked “No contact”/.test(t) && /1 sharing a card/.test(t), 'Postcards explains who was skipped');
  await pcSel.selectOption('list:Gala guests'); await p.waitForTimeout(250);
  await p.getByLabel(/asks for money/).check(); await p.waitForTimeout(250);
  ok(/Print 1 postcard\b/.test(await body()), 'Postcards list + ask: only Ann');

  // ── 5. Dues tax statement from the level's benefits value
  await nav('Correspondence', 'Letters');
  await p.locator('div').filter({ hasText: /^Dues thanks/ }).first().locator('xpath=..').locator('button:has-text("Generate")').first().click().catch(async () => { await btnT(/^Generate$/).nth(1).click(); });
  await p.waitForTimeout(400);
  await p.locator('input[placeholder="Type a name or email…"]').first().fill('Ann'); await p.waitForTimeout(250);
  await p.locator('button:has-text("Ann Able")').first().click(); await p.waitForTimeout(300);
  await btnT(/^Print 1/).first().click(); await p.waitForTimeout(600);
  doc = await lastDoc();
  ok(/estimated value of \$40\.00/.test(doc) && /\$110\.00/.test(doc), 'Patron ($150, benefits $40): letter states $110 deductible');
  await closePreview();
  await p.locator('button').filter({ hasText: /Back$/ }).first().click().catch(() => {}); await p.waitForTimeout(300);

  // ── 6. Settings: benefits value column
  await nav('', 'Settings'); await btnT(/^Membership Levels$/).click(); await p.waitForTimeout(400);
  const bv = p.getByLabel('Benefits value for Individual');
  ok(await bv.count() === 1, 'Membership Levels has a Benefits value per level');
  await bv.fill('5'); await p.waitForTimeout(2500);
  ok(((await db()).levels.find((l) => l.name === 'Individual') || {}).benefitValue === 5, 'benefits value is saved');

  // ── 7. Export CSV from the print preview (re-sorted order, names Last, First)
  await nav('Reports', 'Membership & contacts');
  await p.locator('[data-report="memroster"]').click(); await p.waitForTimeout(400);
  await btnT(/^Print$/).click(); await p.waitForTimeout(600);
  await btnT(/^Export CSV$/).click(); await p.waitForTimeout(500);
  const csv = (await p.evaluate(() => window.__dl)).pop() || '';
  const lines = csv.replace(/^﻿/, '').trim().split(/\r?\n/);
  ok(lines[0] === 'Member,Level,Status,Since,Renews' && /^"Able, Ann",Patron,due/.test(lines[1]), 'roster CSV: header row, then "Able, Ann" first: ' + JSON.stringify(lines.slice(0, 2)));
  ok(lines.length === 6, 'roster CSV has every member row (5): ' + (lines.length - 1));
  await closePreview();

  // ── 8. Greeting override in the thank-you letter, and goods received stated
  await nav('Fundraising', 'Giving'); await p.waitForTimeout(300);
  await btnT(/Send ack/).first().click(); await p.waitForTimeout(600);
  doc = await lastDoc();
  ok(/Dear Mrs\. Dunn/.test(doc), 'greeting override used in the thank-you letter');
  ok(/you received Gala dinner for two, with an estimated value of \$80\.00/.test(doc) && /\(\$120\.00\)/.test(doc) && !/No goods or services were provided/.test(doc), 'thank-you letter discloses goods received and the deductible $120');
  await closePreview();

  // ── 9. Family primary dies → hand the membership to the spouse
  await nav('People', 'Contacts');
  await p.locator('tr.hrow:has-text("Ed Eads")').first().click(); await p.waitForTimeout(400);
  await btnT(/Edit$/).first().click(); await p.waitForTimeout(400);
  await p.getByText('Deceased', { exact: true }).click(); await p.waitForTimeout(200);
  await btnT(/^Save/).first().click(); await p.waitForTimeout(400);
  ok(/Make Fay Eads the primary member\?/.test(await body()), 'marking the family primary deceased offers to hand over to the spouse');
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(900);
  const fay = (await db()).contacts.find((c) => c.id === 'fay');
  ok(fay.level === 'Family' && fay.status === 'active' && fay.renews === '2027-05-01' && !fay.familyOf, 'Fay is now the primary with the same level and renewal date: ' + JSON.stringify({ l: fay.level, s: fay.status, r: fay.renews, f: fay.familyOf }));

  // ── 10. Register suggests the member discount for a current member, not a lapsed one
  await nav('Store', 'Register');
  const open = p.locator('input[placeholder="0.00"]').first(); if (await open.count()) { await open.fill('50'); await btnT(/^Open drawer/).first().click(); await p.waitForTimeout(400); }
  await p.locator('button.hrow:has-text("History mug")').click(); await p.waitForTimeout(200);
  const memberSel = p.locator('select').filter({ has: p.locator('option', { hasText: 'Walk-in (no member)' }) }).first();
  await memberSel.selectOption('ann'); await p.waitForTimeout(250);
  ok(/member pricing doesn.t apply/.test(await body()) && !(await btnT(/^Current member/).count()), 'a member whose dues are due gets a note, no discount button');
  await memberSel.selectOption('di'); await p.waitForTimeout(250);
  const apply = btnT(/^Current member/);
  ok(await apply.count() === 1, 'a current member gets "apply member discount" (not applied on its own)');
  await apply.click(); await p.waitForTimeout(250);
  ok(/-?\$1\.00|−\$1\.00/.test(await body()), 'clicking it applies the discount ($1 off a $10 mug)');

  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
