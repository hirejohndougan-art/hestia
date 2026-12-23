const { chromium } = require('./pw');
const RID = {"Members due": "due", "Dues paid": "duespaid", "List mailing sheet": "listmailing", "Donors by giving level": "givingtiers", "Giving report": "giving", "Sales report": "sales", "Sales tax collected": "salestax", "Membership summary": "mem", "Membership roster": "memroster", "Dues collected": "dues", "Donor giving history": "donors", "Lists summary": "lists", "Planned giving": "planned", "Volunteer background checks": "bgchecks", "Payments ledger": "ledger", "Donations & dues combined": "donsdues", "Membership history (rebuild)": "termrebuild", "Membership activity": "memactivity", "Renewal rate": "renewalrate", "Membership status review": "statusreview", "Donor retention (LYBUNT / SYBUNT)": "retention", "Welcome calls": "welcome", "Pledges": "pledges", "Accounting export (CSV)": "acctexport", "Bad addresses": "badaddress", "Unreachable by mail": "unreachable", "Giving by appeal": "appeals", "Year over year": "yoy", "Bank deposits": "deposits", "Treasurer's report (income by category)": "treasurer", "Contact roster": "contactroster", "Acknowledgments needed": "acksneeded", "Tribute gifts": "tributes", "Payments by type": "payments", "Cash drawer history": "drawer", "People payments": "peopleledger"}; // 0.9.102: reports are picked from the grouped list by id (old names → ids)
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// 0.9.98: membership terms written when a membership is recorded or renewed; continue-from-old
// renewal date inside the grace period; rebuilt history (reviewed before saving); Membership
// activity and Renewal rate reports; shared grace period; lapse reasons.
const iso = (days, base) => { const d = base ? new Date(base + 'T00:00') : new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const T0 = iso(0);
const A = (s) => ({ addr1: s, city: 'Dickinson', state: 'TX', zip: '77539' });
const m = (id, first, last, extra) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', ...A(id + ' St'), ...extra });
const SEED = { app: 'Hestia', version: 1, data: {
  levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Patron', dues: 150, term: '1 year' }],
  contacts: [
    m('late', 'Lee', 'Late', { renews: iso(-10), joined: '2020-01-01', status: 'due' }),           // pays 10 days late → renewal
    m('old', 'Ola', 'Old', { renews: iso(-90), joined: '2019-01-01', status: 'lapsed' }),          // pays 90 days late → rejoin
    m('hist', 'Hal', 'Hist', { renews: iso(-400), joined: iso(-1500), status: 'lapsed' }),          // dues history only
    m('gone', 'Gina', 'Gone', { renews: iso(-60), joined: '2010-01-01', status: 'due' }) ],              // for the status review
  payments: [
    { id: 'p1', who: 'Hal Hist', contact: 'hist', what: 'Individual membership dues', amt: 35, type: 'Check', date: iso(-1500), src: 'dues' },
    { id: 'p2', who: 'Hal Hist', contact: 'hist', what: 'Individual membership dues', amt: 35, type: 'Cash', date: iso(-1135), src: 'dues' },
    { id: 'p3', who: 'Hal Hist', contact: 'hist', what: 'Patron membership dues', amt: 150, type: 'Check', date: iso(-770), src: 'dues' },
    { id: 'p4', who: 'Gina Gone', contact: 'gone', what: 'Individual membership dues', amt: 35, type: 'Cash', date: iso(-425), src: 'dues' } ] } };
const mock = (opts) => { const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {}, getDocumentsRoot: async () => '' };
  window.api = { openInClient: async () => ({ ok: true }), vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1450, height: 1000 } }); await ctx.addInitScript(mock, { seed: SEED });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const grp = async (g) => { await p.locator('button, div').filter({ hasText: new RegExp('^\\W*' + g + '[\\W\\d]*$', 'i') }).last().click(); await p.waitForTimeout(250); };
  const nav = async (g, item) => { const it = p.locator('button').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&()]/g, '\\$&') + '\\s*\\d*$') }); if (!(await it.first().isVisible().catch(() => false))) await grp(g); await it.first().click(); await p.waitForTimeout(600); };
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const db = async () => { await p.waitForTimeout(1500); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data); };
  const openContact = async (name) => { await nav('People', 'Contacts'); await p.locator(`tr.hrow:has-text("${name}")`).first().click(); await p.waitForTimeout(500); };
  const pick = async (title) => { await p.locator(`[data-report="${RID[title] || title}"]`).first().click(); await p.waitForTimeout(400); };
  const previewHTML = async () => { await btnT(/^Print$/).click(); await p.waitForTimeout(600); const h = await p.evaluate(() => { const d = [...document.querySelectorAll('iframe[sandbox]')].map((f) => f.getAttribute('srcdoc') || ''); return d[d.length - 1] || ''; }); await btnT(/^Cancel$/).first().click(); await p.waitForTimeout(250); return h; };

  // ── 1. renewing 10 days late (inside the 30-day grace): renewal, and offer to continue from the old date
  await openContact('Lee Late');
  await btnT(/^(Renew now|Mark dues paid)$/).first().click(); await p.waitForTimeout(300);
  const cont = btnT(/^Continue from the old renewal date/);
  ok(await cont.count() === 1 && /Paid 10 days after their renewal date/.test(await body()), 'late renewal (10 days, inside grace) offers "continue from the old renewal date"');
  await cont.click(); await p.waitForTimeout(200);
  const dates = await p.locator('input[type=date]').evaluateAll((els) => els.map((e) => e.value));
  ok(dates.includes(iso(355)), 'choosing it sets the new renewal date one year after the OLD date (' + iso(355) + '): ' + dates.join(','));
  await btnT(/^Confirm renewal$/).click(); await p.waitForTimeout(400); await p.locator('button').filter({ hasText: /^Done$/ }).first().click().catch(() => {}); await p.waitForTimeout(300); // 0.9.115: the dialog stays open to offer the thank-you
  let d = await db(); let lee = d.contacts.find((c) => c.id === 'late');
  ok((lee.terms || []).length === 1 && lee.terms[0].kind === 'renewal' && lee.terms[0].start === iso(-10) && lee.terms[0].end === iso(355) && lee.terms[0].amount === 35, 'a renewal term is recorded (start = old renewal date): ' + JSON.stringify(lee.terms));
  ok(/Membership history[\s\S]*Renewed/.test(await body()), "the contact page shows the membership history");

  // ── 2. paying 90 days late: rejoin
  await openContact('Ola Old');
  await btnT(/^(Renew now|Mark dues paid)$/).first().click(); await p.waitForTimeout(300);
  ok(await btnT(/^Continue from the old renewal date/).count() === 0, 'no "continue" offer once the grace period is over');
  await btnT(/^Confirm renewal$/).click(); await p.waitForTimeout(400); await p.locator('button').filter({ hasText: /^Done$/ }).first().click().catch(() => {}); await p.waitForTimeout(300); // 0.9.115: the dialog stays open to offer the thank-you
  d = await db(); const ola = d.contacts.find((c) => c.id === 'old');
  ok(ola.terms && ola.terms[0].kind === 'rejoin', 'paying after the grace period records a rejoin');

  // ── 3. a brand-new member via Record membership
  await nav('Fundraising', 'Membership');
  await btnT(/^\+ Record membership$/).first().click(); await p.waitForTimeout(400);
  await btnT(/^New person$/).first().click(); await p.waitForTimeout(200);
  await p.locator('input[placeholder="First Last"]').first().fill('Nia New');
  await btnT(/^Record \$/).first().click(); await p.waitForTimeout(1200);
  d = await db(); const nia = d.contacts.find((c) => c.first === 'Nia');
  ok(nia && nia.terms && nia.terms[0].kind === 'new' && nia.terms[0].amount === 35, 'recording a new member writes a "new" term' + (nia ? '' : ' (could not find the new-member form)'));
  const doneB = btnT(/^Done$/); if (await doneB.count()) { await doneB.first().click(); await p.waitForTimeout(300); }

  // ── 4. rebuild from dues history: review, then save
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400);
  await pick('Membership history (rebuild)');
  let t = await body();
  ok(/4 terms for 2 members/.test(t) && /1 marked Unknown/.test(t), 'rebuild proposes Hal\'s 3 payments and Gina\'s 1; Gina\'s is Unknown (she joined in 2010, long before it): ' + (t.match(/\d+ terms? for \d+ members?[^\n]*/) || [''])[0]);
  d = await db(); ok(!(d.contacts.find((c) => c.id === 'hist').terms || []).length, 'nothing is saved before you choose Save');
  await btnT(/^Save 4 rebuilt terms$/).click(); await p.waitForTimeout(300); await btnT(/^OK$/).click(); await p.waitForTimeout(500);
  d = await db(); const hal = d.contacts.find((c) => c.id === 'hist');
  ok(hal.terms.length === 3 && hal.terms.every((x) => x.reconstructed) && hal.terms.map((x) => x.kind).join(',') === 'new,renewal,upgrade', "Hal's rebuilt history: new, renewal, upgrade (Individual → Patron), all marked rebuilt: " + hal.terms.map((x) => x.kind).join(','));
  const gina = d.contacts.find((c) => c.id === 'gone');
  ok(gina.terms.length === 1 && gina.terms[0].kind === 'unknown', "Gina's single payment 425 days ago isn't within 45 days of a known join, so it's Unknown, not guessed: " + gina.terms[0].kind);

  // ── 5. Membership activity report
  await pick('Membership activity');
  let h = await previewHTML();
  ok(/Renewed<\/td><td>1<|Renewed<\/td>\s*<td>1</.test(h) && /Rejoined after lapsing<\/td><td>1</.test(h) && /New members<\/td><td>1</.test(h), 'activity (this fiscal year): 1 new, 1 renewed, 1 rejoined');
  ok(/Lee Late[\s\S]*Renewed/.test(h) || /Late, Lee[\s\S]*Renewed/.test(h), 'activity lists who');

  // ── 6. Renewal rate: last year Hal's Patron term ran out without renewal, comps left out
  await p.locator('input[type=date]').first().fill(iso(-1200)); await p.locator('input[type=date]').nth(1).fill(T0); await p.waitForTimeout(300);
  await pick('Renewal rate');
  h = await previewHTML();
  ok(/First-year members<\/td><td>1<\/td><td>1<\/td><td>100%/.test(h), "first-year: Hal's joining term was renewed (1 of 1, 100%)");
  ok(/Members of more than a year<\/td><td>3<\/td><td>1<\/td><td>33\.3%/.test(h), "later terms: Hal renewed once (upgrade), then let Patron run out; Gina didn't renew (1 of 3)");
  ok(/Didn.t renew[\s\S]*Hist/.test(h), "the not-renewed list names who didn't renew");

  // ── 7. shared grace period + lapse reason in the status review
  await nav('', 'Settings'); await btnT(/^Membership Levels$/).click(); await p.waitForTimeout(400);
  await p.locator('#grace-days').fill('45'); await p.waitForTimeout(1500);
  d = await db(); ok(d.orgInfo.graceDays === 45, 'grace period saved in Settings');
  await nav('', 'Reports'); await p.locator('[data-report-cat="contact"]').click(); await p.waitForTimeout(400);
  await pick('Membership status review');
  ok(await p.locator('input[type=number]').first().inputValue() === '45', 'status review uses the same grace period');
  const why = p.getByLabel(/Why .*Gone.* lapsed/);
  ok(await why.count() === 1, 'a lapsed suggestion offers "why they lapsed"');
  await why.selectOption('Moved away');
  await p.locator('tr:has-text("Gone") input[type=checkbox]').check();
  await btnT(/^Update 1 selected$/).click(); await p.waitForTimeout(300); await btnT(/^OK$/).click(); await p.waitForTimeout(500);
  d = await db(); const g2 = d.contacts.find((c) => c.id === 'gone');
  ok(g2.status === 'lapsed' && g2.lapseReason && g2.lapseReason.reason === 'Moved away' && g2.lapseReason.date === T0, 'status set to lapsed with the reason recorded');

  ok(errs.filter((e) => !/sandboxed/.test(e)).length === 0, 'no errors ' + JSON.stringify(errs.filter((e) => !/sandboxed/.test(e))));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 600)); process.exit(1); });
