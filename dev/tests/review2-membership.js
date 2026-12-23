// Membership and Dashboard counts: lifetime members, "today", 30 days (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, app } = require('./review2-kit');
const P = (id, first, last, x) => ({ id, first, last, type: 'Individual', email: id + '@x.org', tags: ['Member'], family: [], level: 'Individual', status: 'active', renews: iso(200), joined: '2021-01-01', addr1: id + ' St', city: 'Dickinson', state: 'TX', zip: '77539', ...x });
const SEED = { orgInfo: { name: 'Test Society' }, donations: [{ id: 'g1', contact: 'Ida Individual', contactId: 'ind', amount: 40, fund: 'General', method: 'Cash', date: 'Jan 1, ' + new Date().getFullYear(), ack: true }], levels: [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Student & Senior', dues: 20, term: 'lifetime' }, { name: 'Family', dues: 60, term: '1 year' }], payments: [{ id: 'p1', who: 'Ida Individual', contact: 'ind', what: 'Individual membership dues', amt: 35, type: 'Cash', src: 'dues', date: iso(-1), ack: false, receiptNo: 'M-2026-0001' }], contacts: [
  P('fam', 'Fay', 'Family', { level: 'Family', renews: iso(-10), family: ['kid'] }), P('kid', 'Kid', 'Family', { level: 'Family', familyOf: 'fam', renews: iso(-10) }),
  P('ind', 'Ida', 'Individual'), P('tod', 'Tom', 'Today', { renews: iso(0) }), P('d30', 'Theo', 'Thirty', { renews: iso(30) }), P('lap', 'Lou', 'Lapsed', { status: 'lapsed', renews: iso(-400) }),
  P('l1', 'Sam', 'Senior', { level: 'Student & Senior', status: 'lapsed', renews: iso(-300) }), P('l2', 'Sue', 'Senior', { level: 'Student & Senior', status: 'due', renews: iso(5) }) ] };
(async () => {
  const a = await app(SEED); const { p } = a;
  const stat = async (label) => (await p.locator('button').filter({ has: p.locator('div', { hasText: new RegExp('^' + label + '$') }) }).first().innerText()).replace(/\s+/g, ' ').trim();
  ok(/^2\b/.test(await stat('Renewing in 30 days')), 'Dashboard: renewing in 30 days counts today and day 30, not a lifetime member with an old date (' + await stat('Renewing in 30 days') + ')');
  ok(/^1\b/.test(await stat('Lapsed')) && /^0\b/.test(await stat('Dues due')), "Dashboard: a lifetime member isn't lapsed or due (" + await stat('Lapsed') + ', ' + await stat('Dues due') + ')');
  ok(/^\$40\b/.test(await stat('Giving this year')), 'Dashboard: giving this year includes a gift with an older-style date (' + await stat('Giving this year') + ')');
  await p.locator('button').filter({ has: p.locator('div', { hasText: /^Renewing in 30 days$/ }) }).first().click(); await p.waitForTimeout(500);
  ok(/2 of 8 members match/.test(await a.body()) && /Tom Today/.test(await a.body()), 'its list shows the same two, including the one renewing today');
  await p.locator('select').filter({ has: p.locator('option[value="overdue"]') }).selectOption('overdue'); await p.waitForTimeout(300);
  ok(!/Tom Today/.test(await p.locator('tbody').first().innerText()), 'someone renewing today is not "Overdue"');
  await a.tab('Overview'); const t = await a.body();
  ok(/Outstanding\s*\$35\.00\s*1 member owe/.test(t), 'Membership: lifetime members owe nothing (' + (/Outstanding[\s\S]{0,60}/.exec(t) || [''])[0].replace(/\s+/g, ' ') + ')');
  // statuses to fix: the Dashboard's number is the review's number
  await a.nav('Dashboard'); const drift = +((/(\d+) member(?:'s|s') status(?:es)? do/.exec(await a.body()) || [])[1] || 0);
  await a.report('contact', 'statusreview'); const review = +((/(\d+) need review/.exec(await a.body()) || [])[1] || 0);
  ok(drift > 0 && drift === review, 'Dashboard "status doesn\'t match" counts what the review lists (' + drift + ', ' + review + ')');
  await a.nav('Dashboard'); await p.locator('button', { hasText: /dues payment needs? a thank-you|dues payment need a thank-you/ }).click(); await p.waitForTimeout(500);
  ok(/Dues to thank \(1\)/.test(await a.body()), 'Dashboard "dues payment needs a thank-you" opens the list to thank from');
  await a.report('contact', 'due');
  ok(/1 member owe dues/.test(await a.body()), 'Members who owe dues leaves out lifetime members');
  await a.report('contact', 'memroster'); await p.locator('select').filter({ has: p.locator('option', { hasText: /^lifetime$/ }) }).selectOption('lifetime'); await p.waitForTimeout(300);
  ok(/2 members/.test(await a.body()), 'Member list with status "lifetime" finds lifetime-level members');
  // the renewal run's window can be typed
  await a.nav('Membership'); await a.tab('Renewals'); await p.locator('button', { hasText: /^Open the renewal run$/ }).click(); await p.waitForTimeout(500);
  const box = p.locator('input[aria-label="First notice from"]'); await box.click(); await p.keyboard.press('Control+A'); await p.keyboard.type('-45'); await p.keyboard.press('Tab'); await p.waitForTimeout(200);
  const st = ((await a.data()).orgInfo.renewalStages || []).find((x) => x.id === 'n1') || {};
  ok(Number(st.from) === -45 && await box.inputValue() === '-45', 'renewal run: typing -45 over -60 works (' + st.from + ')');
  ok(a.errs.length === 0, 'no errors ' + JSON.stringify(a.errs)); await a.close(); done();
})().catch(crash);
