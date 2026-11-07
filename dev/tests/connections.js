const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.108: Connections page and free tagging on every contact.
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }],
  contacts: [
    { id: 'ann', first: 'Ann', last: 'Able', type: 'Individual', level: 'Individual', status: 'active', tags: ['Member'], family: [], renews: '2030-01-01' },
    { id: 'bo', first: 'Bo', last: 'Board', type: 'Individual', tags: [], family: [], email: 'bo@x.org', cell: '(409) 555-0101' } ],
  contactTags: ['Member', 'Donor'], orgInfo: { name: 'Dickinson Historical Society' }, settings: { dark: false } } };
const mock = (opts) => { const KEY = 'hx'; try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed)); } catch { return; }
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], appLockStatus: async () => ({ enabled: false }) };
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const body = () => p.locator('body').innerText();
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const field = (label) => p.locator('label').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::input').first();
  const tag = async (t) => { await p.locator('[data-tag-input]').first().fill(t); await p.locator('[data-tag-input]').first().press('Enter'); await p.waitForTimeout(100); };

  // ── 1. the Connections page and adding people
  await nav('People', 'Connections');
  ok(/No connections yet/.test(await body()), 'People has a Connections page, empty to start');
  await p.locator('[data-add-connection]').click(); await p.waitForTimeout(300);
  await field('First name').fill('Ed'); await field('Last name').fill('Sparks'); await field('Company / organization').fill('Gulf Coast Electric');
  await p.locator('[data-conn-trade]').fill('Electrician'); await field('How we know them').fill('Rewired the depot in 2025');
  await tag('Electrician'); await tag('Galveston County'); await tag('Recommended');
  ok(await p.locator('[data-tag-chip]').count() === 3, 'typing a tag and pressing Enter adds it');
  await p.locator('[data-tag-chip="Recommended"] button').click();
  ok(await p.locator('[data-tag-chip]').count() === 2, 'a tag can be removed with its ×');
  await field('Cell').fill('4095550199'); await field('Email').fill('ed@gce.com');
  await p.locator('[data-conn-notes]').fill('Licensed; does after-hours calls. Ask for Ed.');
  await p.locator('button[aria-label="5 of 5"]').click();
  await p.locator('[data-save-connection]').click(); await p.waitForTimeout(1500);
  let d = await data(); let ed = d.contacts.find((c) => c.first === 'Ed');
  ok(ed && ed.connection && ed.connection.trade === 'Electrician' && ed.connection.company === 'Gulf Coast Electric' && ed.connection.rating === 5 && ed.cell === '(409) 555-0199', 'a connection is saved as a contact with what they do, company, rating and a tidied phone');
  ok(ed && ed.tags.join('|') === 'Electrician|Galveston County' && /after-hours/.test(ed.notes), 'its tags and notes are saved');
  ok(['Electrician', 'Galveston County'].every((t) => d.contactTags.includes(t)) && !d.contactTags.includes('Recommended'), 'new tags join the shared tag list (a removed one does not)');
  t = await body();
  ok(/Ed Sparks/.test(t) && /Gulf Coast Electric/.test(t) && /Rewired the depot/.test(t) && /★★★★★/.test(t), 'the saved connection opens with its details');
  ok(await p.locator('a[href="tel:4095550199"]').count() === 1 && await p.locator('a[href="mailto:ed@gce.com"]').count() === 1, 'phone and email are clickable');
  await btnT(/Back$/).first().click(); await p.waitForTimeout(300);
  // a business, reusing a tag typed in different case
  await p.locator('[data-add-connection]').click(); await p.waitForTimeout(300);
  await btnT(/^A business or organization$/).click();
  await field('Business / organization name').fill('Ace Plumbing'); await p.locator('[data-conn-trade]').fill('Plumber');
  await p.locator('[data-tag-input]').fill('galv'); await p.waitForTimeout(200);
  ok(await p.locator('[data-tag-suggest="Galveston County"]').count() === 1, 'typing suggests existing tags');
  await p.locator('[data-tag-input]').fill('galveston county'); await p.locator('[data-tag-input]').press('Enter'); await p.waitForTimeout(100);
  await tag('Plumber');
  await p.locator('[data-save-connection]').click(); await p.waitForTimeout(1500);
  d = await data(); const ace = d.contacts.find((c) => c.org === 'Ace Plumbing');
  ok(ace && ace.type === 'Organization' && ace.tags.includes('Galveston County') && !ace.tags.includes('galveston county') && d.contactTags.filter((t) => /galveston/i.test(t)).length === 1, 'a tag typed in different case matches the existing one (no duplicate spelling)');
  await btnT(/Back$/).first().click(); await p.waitForTimeout(300);

  // ── 2. finding them
  ok(await p.locator('[data-conn]').count() === 2, 'both are listed');
  await p.locator('[data-conn-search]').fill('plumb'); await p.waitForTimeout(200);
  ok(await p.locator('[data-conn]').count() === 1, 'search finds by what they do');
  await p.locator('[data-conn-search]').fill('after-hours'); await p.waitForTimeout(200);
  ok(await p.locator('[data-conn]').count() === 1 && /Ed Sparks/.test(await p.locator('[data-conn]').first().innerText()), 'search looks in notes');
  await p.locator('[data-conn-search]').fill(''); await p.waitForTimeout(200);
  await p.locator('[data-tag-filter="Galveston County"]').click(); await p.waitForTimeout(200);
  ok(await p.locator('[data-conn]').count() === 2, 'clicking a tag shows everyone with it');
  await p.locator('[data-tag-filter="Electrician"]').click(); await p.waitForTimeout(200);
  ok(await p.locator('[data-conn]').count() === 1, 'clicking a second tag narrows to people with both');
  await btnT(/^Clear$/).click(); await p.waitForTimeout(200);

  // ── 3. remove from Connections keeps the contact
  await p.locator('[data-conn]').filter({ hasText: 'Ace Plumbing' }).click(); await p.waitForTimeout(300);
  await btnT(/^Remove from Connections$/).click(); await p.waitForTimeout(300); await btnT(/^(OK|Yes|Confirm)$/).first().click(); await p.waitForTimeout(1500);
  d = await data(); const ace2 = d.contacts.find((c) => c.org === 'Ace Plumbing');
  ok(ace2 && !ace2.connection && ace2.tags.includes('Plumber') && await p.locator('[data-conn]').count() === 1, 'Remove from Connections keeps the contact and its tags');

  // ── 4. tags on every contact
  await nav('People', 'Contacts');
  await p.locator('input[placeholder^="Search name"]').fill('electrician'); await p.waitForTimeout(300);
  ok(/Ed Sparks/.test(await body()) && !/Ann Able/.test(await body()), 'Contacts search finds people by tag');
  await p.locator('input[placeholder^="Search name"]').fill(''); await p.waitForTimeout(200);
  await p.locator('[data-contacts-show] select').selectOption('connections'); await p.waitForTimeout(300);
  t = await body(); ok(/Ed Sparks/.test(t) && !/Ann Able/.test(t) && !/Bo Board/.test(t), 'Show: Connections only');
  await p.locator('[data-contacts-show] select').selectOption('noconnections'); await p.waitForTimeout(300);
  t = await body(); ok(!/Ed Sparks/.test(t) && /Ann Able/.test(t), 'Show: Leave out connections');
  await p.locator('[data-contacts-show] select').selectOption('all'); await p.waitForTimeout(300);
  await p.locator('tr').filter({ hasText: 'Bo Board' }).first().click(); await p.waitForTimeout(400);
  await btnT(/^Edit$/).first().click(); await p.waitForTimeout(400);
  await tag('County Historical Commission');
  await p.locator('button').filter({ hasText: /^Connection$/ }).click(); await p.waitForTimeout(200);
  await p.locator('[data-is-connection]').check(); await p.waitForTimeout(100);
  await p.locator('input[list="conn-kinds-ed"]').fill('Historian');
  await btnT(/^Save contact$/).click(); await p.waitForTimeout(1500);
  d = await data(); const bo = d.contacts.find((c) => c.id === 'bo');
  ok(bo.tags.includes('County Historical Commission') && d.contactTags.includes('County Historical Commission'), 'any contact can get a brand-new tag typed in, and it joins the tag list');
  ok(bo.connection && bo.connection.trade === 'Historian', 'any contact can be put in Connections from its Connection tab');
  ok(/Historian/.test(await body()) && /Open Connections/.test(await body()), 'the contact page shows the connection details');
  await nav('People', 'Connections');
  ok(await p.locator('[data-conn]').count() === 2, 'and they appear on the Connections page');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 400)); process.exit(1); });
let t;
