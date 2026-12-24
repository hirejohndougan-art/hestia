const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.105: visitor sign-in sheet (print + enter back in) and the Member/Supporter wording switch.
const Y = new Date().getFullYear();
const SEED = { app: 'Hestia', version: 1, data: { levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }],
  contacts: [
    { id: 'ann', first: 'Ann', last: 'Able', type: 'Individual', level: 'Individual', status: 'active', memberNo: '1001', tags: ['Member'], family: [], renews: (Y + 1) + '-01-01' },
    { id: 'bo', first: 'Bo', last: 'Board', type: 'Individual', tags: [], family: [], email: 'bo@x.org' } ],
  committees: [{ id: 'k1', name: 'Events', memberIds: ['ann'] }],
  contactTags: ['Member'], orgInfo: { name: 'Dickinson Historical Society' }, settings: { dark: false } } };
const mock = (opts) => { const KEY = 'hx'; try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed)); } catch { return; }
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], appLockStatus: async () => ({ enabled: false }) };
  window.api = { openInClient: async () => ({}) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const body = () => p.locator('body').innerText();
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { await require('./pw').go(p, item); await p.waitForTimeout(300); };
  const previewDoc = async () => { const d = await p.evaluate(() => [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || '')); return d[d.length - 1] || ''; };
  const field = (label) => p.locator('label').filter({ hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::input').last(); // the sign-in form is below "Record visitors"

  // ── 1. the printed sign-in sheet holds everything the Visitor Log records, plus the join pitch
  await nav('Museum', 'Visitor Log');
  await btnT(/^Print sign-in sheet$/).first().click(); await p.waitForTimeout(700);
  let doc = await previewDoc();
  const txt = doc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok(['Name', 'Email', 'Phone', 'ZIP', 'Adults', 'Children', 'Seniors', 'First visit?', 'Member #', 'Send me membership info', 'Email newsletter', 'volunteer', 'School / tour group', 'Group size', 'How did you hear about us', 'Date:', 'Notes'].every((w) => txt.includes(w)), 'the sheet asks for every Visitor Log item (date, adults/children/seniors, group and size, member #, notes) plus name, email, phone, ZIP, first visit and interests');
  ok(/Become a member today/.test(txt) && /Individual \$35 \/ year/.test(txt) && /Family \$60 \/ year/.test(txt), 'the sheet invites visitors to join, listing the levels and dues');
  ok(/size:11in 8\.5in/.test(doc) && (doc.match(/<tr>/g) || []).length >= 15, 'a landscape page with 14 lines to fill in');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);

  // ── 2. typing a filled-in sheet back in
  await btnT(/Type in a filled sign-in sheet/).click(); await p.waitForTimeout(300); await field('Name').fill('Cara Curious'); await field('Email').fill('cara@x.org'); await field('ZIP').fill('77539');
  await field('Adults').fill('2'); await field('Children').fill('1');
  await p.getByLabel('First visit').check(); await p.getByLabel('Send me membership info').check(); await p.getByLabel('Email newsletter').check(); await p.getByLabel(/like to volunteer/).check();
  await field('How they heard about us').fill('Facebook');
  await btnT(/^Add this line$/).click(); await p.waitForTimeout(1500); // autosave
  let d = await data(); let cara = d.contacts.find((c) => c.email === 'cara@x.org');
  ok(cara && cara.first === 'Cara' && cara.last === 'Curious' && cara.zip === '77539' && !cara.level, 'a new visitor becomes a contact (not a member)');
  ok(cara && ['Visitor', 'Membership prospect', 'Newsletter', 'Volunteer'].every((t) => cara.tags.includes(t)) && cara.vol && cara.vol.status === 'Prospective', 'ticked boxes put them on the Visitor, Membership prospect, Newsletter and Volunteer lists (prospective volunteer)');
  ok(cara && /First visit/.test(cara.notes) && /Facebook/.test(cara.notes), 'first visit and how they heard are kept in their notes');
  let v = d.visitorLog.find((x) => x.contactId === (cara && cara.id));
  ok(v && v.adults === 2 && v.children === 1, 'their party is counted in the day\'s visitors');
  ok(['Membership prospect', 'Newsletter', 'Volunteer', 'Visitor'].every((t) => d.contactTags.includes(t)), 'the lists exist for Letters and mailings');
  ok(/1 membership prospect/.test(await body()), 'the panel counts membership prospects');
  // an existing member by member #: a member visit, no new contact
  const before = d.contacts.length;
  await field('Member # \\(if a member\\)').fill('1001'); await field('Adults').fill('1');
  await btnT(/^Add this line$/).click(); await p.waitForTimeout(1500); // autosave
  d = await data();
  ok(d.contacts.length === before && d.visitorLog.some((x) => x.memberId === 'ann' && x.adults === 1 && /Member visit/.test(x.notes)), 'a member # finds the member and records a member visit');
  // an existing contact by email: matched, not duplicated (a different name with that email is a new contact: review3-desk.js)
  await field('Name').fill('Bo Board'); await field('Email').fill('BO@x.org'); await p.getByLabel('Email newsletter').check();
  await btnT(/^Add this line$/).click(); await p.waitForTimeout(1500); // autosave
  d = await data();
  ok(d.contacts.length === before && d.contacts.find((c) => c.id === 'bo').tags.includes('Newsletter'), 'an existing contact is matched by email (no duplicate) and gets the new list');

  // ── 3. Member / Supporter wording
  await nav('Settings', 'Settings');
  await p.locator('[data-memberword="supporter"]').click(); await p.waitForTimeout(1500);
  d = await data();
  ok(d.orgInfo.memberWord === 'supporter', 'the choice is saved with the organization details');
  let t = await body();
  ok(/The legal difference/.test(t) && /22\.151/.test(t) && /22\.351/.test(t) && /1\.170A-13\(f\)\(8\)/.test(t) && /not legal advice/.test(t), 'the Settings panel explains the legal and tax differences (TBOC 22.151, 22.351; Treas. Reg. 1.170A-13(f)(8))');
  ok(/“Members”, “membership”/.test(t), 'the explanation itself keeps both words as written');
  await p.locator('nav button, [data-topnav] button').filter({ hasText: /^\s*Support\s*$/ }).first().click(); await p.waitForTimeout(500);
  t = await body(); ok(/current supporter/.test(t), 'the Overview heading says supporter');
  await p.locator('[role=tab]').nth(1).click(); await p.waitForTimeout(300); // the search is on the second tab since (after 0.9.116) (79)
  t += '\n' + await body();
  ok(/Support/.test(t) && /Find supporters/.test(t) && !/\bMembers?\b/.test(t.replace(/Board member|committee member/gi, '')), 'the Membership page reads Support / supporters throughout');
  await nav('People', 'Committees');
  ok(/member/i.test(await body()), 'committee members are still called members');
  await nav('', 'Reports'); await require('./pw').reportCat(p, 'contact'); await p.waitForTimeout(400); await p.locator('[data-report="memroster"]').click(); await p.waitForTimeout(400);
  await btnT(/^Print$/).click(); await p.waitForTimeout(700);
  doc = await previewDoc();
  ok(/Supporter list/.test(doc) && !/Member list/.test(doc), 'printed reports use the supporter wording too');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  await nav('Museum', 'Visitor Log');
  await btnT(/^Print sign-in sheet$/).first().click(); await p.waitForTimeout(700);
  doc = (await previewDoc()).replace(/<[^>]+>/g, ' ');
  ok(/Become a supporter today/.test(doc) && /Supporter #/.test(doc), 'the sign-in sheet says supporter');
  await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(300);
  await nav('Settings', 'Settings');
  await p.locator('[data-memberword="member"]').click(); await p.waitForTimeout(600);
  await nav('Fundraising', 'Membership');
  t = await body();
  ok(/current members?/.test(t) && !/supporter/i.test(t), 'switching back restores "member" everywhere at once');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
