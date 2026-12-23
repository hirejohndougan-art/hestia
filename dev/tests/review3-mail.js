// dev/tests/review3-mail.js — letters, labels, envelopes, postcards and batch email.
// Lane 3 of the 2026-12-22 code review: each check fails on 0.9.118 before its fix. Shared parts: review3-lib.js.
const { suite } = require('./review3-lib');
const LEVELS = [{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Family', dues: 60, term: '1 year' }, { name: 'Student & Senior', dues: 100, term: 'lifetime' }];
const A = { city: 'Dickinson', state: 'TX', zip: '77539', type: 'Individual', family: [] };
const C = (id, first, last, more) => ({ id, first, last, tags: [], ...A, ...more });
suite('review3-mail', [
  ['postcards print the apartment or suite line', { data: { contacts: [C('c1', 'Ann', 'Hale', { addr1: '12 Oak St', addr2: 'Apt 4B' }), C('c2', 'Bo', 'Reed', { addr1: 'PO Box 9', city: '' })] } }, async ({ ok, nav, btn, printed }) => {
    await nav('Postcards'); await btn(/^Print 2 postcards$/).click(); const doc = await printed();
    ok(/12 Oak St/.test(doc) && /Apt 4B/.test(doc), 'postcard address includes the second address line');
    ok(!/<div>, TX 77539/.test(doc) && /<div>TX 77539<\/div>/.test(doc), 'postcard with no city has no stray comma');
  }],
  ['emailed letters fill in the same fields as printed ones', { data: { levels: LEVELS, customFields: [{ id: 'cf1', label: 'Table', type: 'text' }], orgInfo: { name: 'Test Society', website: 'example.org', renewUrl: 'https://example.org/renew' },
    contacts: [C('c1', 'Ann', 'Hale', { email: 'ann@x.org', customData: { cf1: 'Seven' }, pledges: [{ id: 'p1', amount: 100, total: 300, frequency: 'monthly', start: '2026-01-01', status: 'open' }] })],
    donations: [{ id: 'd1', contact: 'Ann Hale', contactId: 'c1', amount: 100, date: '2026-01-05', fund: 'General', method: 'Check', pledgeId: 'p1' }],
    letterTemplates: [{ id: 't1', name: 'Pledge note', kind: 'letter', body: 'Balance {pledge_balance}. Table {custom_table}. Renew at {renew_url}' }] } }, async ({ p, ok, nav, btn, pick, wait }) => {
    await nav('Letters'); await btn(/^Generate$/).first().click(); await pick('Ann', 'Ann Hale');
    await btn(/^Email in batches/).click(); await wait(300); await btn(/^Open this batch/).click(); await wait(600);
    const m = (await p.evaluate(() => window.__mail))[0] || {};
    ok(/Balance \$200\.00/.test(m.body || ''), 'emailed letter has the real pledge balance: ' + m.body);
    ok(/Table Seven/.test(m.body || '') && /https:\/\/example\.org\/renew/.test(m.body || ''), 'emailed letter has the custom field and the renewal page');
  }],
  ['"Active members" includes lifetime members', { data: { levels: LEVELS, contacts: [C('c1', 'Ann', 'Hale', { addr1: '1 A St', level: 'Individual', status: 'active' }), C('c2', 'Lou', 'Senior', { addr1: '2 B St', level: 'Student & Senior', status: 'lifetime' }), C('c3', 'Old', 'Lapsed', { addr1: '3 C St', level: 'Individual', status: 'lapsed' })] } }, async ({ ok, nav, btn, choose }) => {
    await nav('Labels'); ok(await btn(/^Print labels \(2\)$/).count() === 1, 'labels for Active members: the paid member and the lifetime member');
    await nav('Envelopes'); ok(await btn(/^Print envelopes \(2\)$/).count() === 1, 'envelopes for Active members: both');
    await nav('Postcards'); await choose('active'); ok(await btn(/^Print 2 postcards$/).count() === 1, 'postcards for Active members: both');
  }],
  ['"No letterhead" on a template is respected', { data: { orgInfo: { name: 'Dickinson Historical Society' }, contacts: [C('c1', 'Ann', 'Hale', { addr1: '1 A St' })],
    letterheads: [{ id: 'lh1', name: 'Standard', isDefault: true, showName: true }], letterTemplates: [{ id: 't1', name: 'Plain', kind: 'letter', headerId: 'lh1', body: '<p>Hello {first_name}</p>' }, { id: 't2', name: 'Older one', kind: 'letter', headerId: '', body: '<p>Hi</p>' }] } }, async ({ p, ok, nav, btn, pick, wait, printed, saved }) => {
    await nav('Letters'); await btn(/^Edit$/).first().click(); await wait(500);
    await p.locator('select').filter({ has: p.locator('option', { hasText: 'No letterhead' }) }).first().selectOption({ label: 'No letterhead' });
    await btn(/^\s*Save template\s*$/).dispatchEvent('mousedown'); await wait(400);
    await btn(/^Generate$/).first().click(); await pick('Ann', 'Ann Hale'); await btn(/^Print 1/).click();
    ok(!/lh-name">Dickinson/.test(await printed()), 'letter saved with "No letterhead" prints without one');
    await p.keyboard.press('Escape'); await wait(300);
    await p.locator('button').filter({ hasText: /Back$/ }).first().click(); await wait(300);
    await btn(/^Edit$/).first().click(); await wait(500);
    ok(await p.locator('select').filter({ has: p.locator('option', { hasText: 'No letterhead' }) }).first().evaluate((s) => s.options[s.selectedIndex].text) === 'No letterhead', 'reopening the template still says "No letterhead"');
    await btn(/← Back/).first().dispatchEvent('mousedown'); await wait(300);
    await btn(/^Generate$/).nth(1).click(); await pick('Ann', 'Ann Hale'); await btn(/^Print 1/).click();
    ok(/lh-name">Dickinson/.test(await printed()), 'a template that never picked one still uses the default letterhead');
  }],
  ['"Addressee on mail" is used for a single label and with households off', { data: { contacts: [C('c1', 'Jane', 'Smith', { addr1: '1 A St', addressee: 'Mrs. John Smith', level: 'Individual', status: 'active' })] } }, async ({ p, ok, nav, btn, printed, wait }) => {
    await nav('Labels'); await p.getByText('One per household (couples get a single piece addressed to both)').click(); await wait(200);
    await btn(/^Print labels \(1\)$/).click(); ok(/Mrs\. John Smith/.test(await printed()), 'households off: label uses the addressee'); await p.keyboard.press('Escape'); await wait(200);
    await nav('Contacts'); await p.locator('tr', { hasText: 'Smith' }).first().click(); await wait(500);
    await btn(/More/).first().click(); await wait(200); await btn(/Mailing label/).first().click(); await wait(500);
    await btn(/^Print labels/).first().click(); ok(/Mrs\. John Smith/.test(await printed()), 'one label from the contact page uses the addressee');
  }],
  ['labels sent from Letters match the letters that were printed', { data: { contacts: [C('c1', 'John', 'Smith', { addr1: '1 A St', spouseId: 'c2', tags: ['Donor'] }), C('c2', 'Mary', 'Smith', { addr1: '1 A St', spouseId: 'c1', tags: ['Donor'] })], letterTemplates: [{ id: 't1', name: 'Note', kind: 'letter', body: 'Dear {first_name}' }] } }, async ({ p, ok, nav, btn, choose, wait, printed }) => {
    const toGroup = async (oneEach) => { await nav('Letters'); await btn(/^Generate$/).first().click(); await wait(300); await btn(/^A group$/).click(); await choose('donors'); if (oneEach) { await p.getByText('One letter per household (couples get a single copy)').click(); await wait(200); } };
    await toGroup(true); ok(await btn(/^Print 2 letters$/).count() === 1, 'two letters, one each');
    await p.locator('button').filter({ hasText: /^Labels$/ }).last().click(); await wait(500);
    ok(await btn(/^Print labels \(2\)$/).count() === 1, 'two letters to a couple get two labels');
    await toGroup(false); await p.locator('button').filter({ hasText: /^Envelopes$/ }).last().click(); await wait(500);
    await btn(/^Print envelopes \(1\)$/).click(); ok(/John and Mary Smith/.test(await printed()), 'one household letter gets one envelope addressed to both');
  }],
  ['one letter per household goes to the partner who can get mail', { data: { contacts: [C('c1', 'Al', 'Smith', { addr1: '', spouseId: 'c2', tags: ['Donor'] }), C('c2', 'Mary', 'Smith', { addr1: '1 A St', spouseId: 'c1', tags: ['Donor'] }), C('c3', 'Dan', 'West', { addr1: '5 B St', deceased: true, spouseId: 'c4', tags: ['Donor'] }), C('c4', 'Eve', 'West', { addr1: '5 B St', spouseId: 'c3', tags: ['Donor'] })], letterTemplates: [{ id: 't1', name: 'Note', kind: 'letter', body: 'Dear {first_name}' }] } }, async ({ p, ok, nav, btn, choose, wait, printed, saved }) => {
    await nav('Letters'); await btn(/^Generate$/).first().click(); await wait(300); await btn(/^A group$/).click(); await choose('donors');
    await p.getByText('Skip contacts with no street address').click(); await wait(300);
    const n = await btn(/^Print 2 letters$/).count(); ok(n === 1, 'Mary and Eve each get their household\'s letter: ' + (await btn(/^Print \d/).first().innerText()));
    await btn(/^Print \d/).first().click(); const doc = await printed(); ok(/Dear Mary/.test(doc) && /Dear Eve/.test(doc), 'addressed to the partner with an address');
    await btn(/^Print…$/).click(); await wait(300); await btn(/^Mark as sent$/).click();
    const log = ((await saved()).mailLog || [])[0] || {}; ok(log.ids && !log.ids.includes('c3') && log.ids.includes('c4'), 'the mailing history leaves out a partner who has died: ' + JSON.stringify(log.ids));
  }],
  ['"Print only" people are left out of emailed group letters', { data: { contacts: [C('c1', 'Ann', 'Hale', { email: 'a@x.org', addr1: '1 A St', tags: ['Donor'] }), C('c2', 'Pat', 'Paper', { email: 'p@x.org', addr1: '2 B St', commPref: 'Print only', tags: ['Donor'] })], letterTemplates: [{ id: 't1', name: 'Note', kind: 'letter', body: 'Dear {first_name}' }] } }, async ({ ok, nav, btn, choose, wait, pick, body }) => {
    await nav('Letters'); await btn(/^Generate$/).first().click(); await wait(300); await btn(/^A group$/).click(); await choose('donors');
    ok(await btn(/^Email in batches \(1\)$/).count() === 1, 'group email skips "Print only": ' + (await btn(/^Email in batches/).innerText()));
    ok(/\n1\s*need to be printed \(incl\. 1 excluded/.test(await body()) || /1\s+need to be\s+printed/.test(await body()), 'and "Who this reaches" counts them as printed');
    await btn(/^One contact$/).click(); await pick('Pat', 'Pat Paper'); ok(await btn(/^Email in batches \(1\)$/).count() === 1, 'one person picked by hand can still be emailed');
  }],
  ['"asks for money" works on a list sent to Batch email', { data: { levels: LEVELS, contacts: [C('c1', 'Ann', 'Hale', { email: 'a@x.org', addr1: '', tags: ['Donor'] }), C('c2', 'Nora', 'Nosolicit', { email: 'n@x.org', addr1: '', noSolicit: true, tags: ['Donor'] })], letterTemplates: [{ id: 't1', name: 'Newsletter', kind: 'letter', body: 'Hi' }] } }, async ({ p, ok, nav, btn, choose, wait }) => {
    await nav('Letters'); await btn(/^Generate$/).first().click(); await wait(300); await btn(/^A group$/).click(); await choose('donors');
    await btn(/^Email them instead$/).click(); await wait(500);
    ok(await btn(/^Start — 2 recipients$/).count() === 1, 'both people arrive in Batch email');
    await p.getByText(/This email asks for money/).click(); await wait(300);
    ok(await btn(/^Start — 1 recipient$/).count() === 1, 'ticking the box leaves out "No solicitations": ' + (await btn(/^Start/).innerText()));
  }],
  ['year-end statements: no statement for "Anonymous"', { data: { contacts: [C('c1', 'Ann', 'Hale', {})], donations: [{ id: 'd1', contact: 'Ann Hale', contactId: 'c1', amount: 100, date: '2025-03-01' }, { id: 'd2', contact: 'Anonymous', anonymous: true, amount: 40, date: '2025-04-01' }, { id: 'd3', contact: 'Anonymous', anonymous: true, amount: 60, date: '2025-05-01' }] } }, async ({ ok, nav, btn, choose, printed, body, wait }) => {
    await nav('Letters'); await btn(/^Year-end statements$/).click(); await wait(200); await choose('2025'); await btn(/^Generate statements$/).click(); const doc = await printed();
    ok(/Dear Ann/.test(doc) && !/Dear Anonymous/.test(doc), 'anonymous gifts don\'t get a "Dear Anonymous" statement');
    ok(/2 anonymous gifts were left out/.test(await body()), 'and Hestia says they were left out');
  }],
  ['year-end statements say when something was received in return', { data: { contacts: [C('c1', 'Ann', 'Hale', {}), C('c2', 'Bo', 'Reed', {})], donations: [{ id: 'd1', contact: 'Ann Hale', contactId: 'c1', amount: 200, inkind: true, method: 'In-kind', desc: 'Piano', quidDesc: 'two gala tickets', date: '2025-03-01' }, { id: 'd2', contact: 'Bo Reed', contactId: 'c2', amount: 100, method: 'Check', quidDesc: 'a dinner', quidValue: 30, date: '2025-04-01' }] } }, async ({ ok, nav, btn, choose, printed, wait }) => {
    await nav('Letters'); await btn(/^Year-end statements$/).click(); await wait(200); await choose('2025'); await btn(/^Generate statements$/).click(); const doc = await printed();
    const [ann, bo] = [doc.split('Dear Ann')[1] || '', doc.split('Dear Bo')[1] || ''];
    ok(/two gala tickets/.test(ann.split('Giving Statement')[0]) && !/No goods or services were provided in exchange/.test(ann.split('Giving Statement')[0]), 'item gift with a benefit but no dollar value isn\'t called "no goods or services"');
    ok(/a dinner valued at \$30\.00/.test(bo) && !/No goods or services were provided in exchange/.test(bo), 'a cash gift with a benefit says so too');
  }],
  ['dragging a picture in the letter editor can\'t crash the page', { data: { letterTemplates: [{ id: 't1', name: 'Pic', kind: 'letter', body: '<p>Hi</p><div data-floating-imgs style="display:none">' + encodeURIComponent(JSON.stringify([{ id: 'f1', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', x: 100, y: 100, w: 100, h: 100, v: 2 }])) + '</div>' }] } }, async ({ p, ok, nav, btn, wait, errs }) => {
    await nav('Letters'); await btn(/^Edit$/).first().click(); await wait(600);
    const left = await p.evaluate(async () => { const el = document.querySelector('[data-fltimg]'); const r = el.getBoundingClientRect(); const ev = (t, x) => new MouseEvent(t, { bubbles: true, clientX: r.left + x, clientY: r.top + 5 });
      el.dispatchEvent(ev('mousedown', 5)); await new Promise((z) => setTimeout(z, 50)); for (let i = 1; i <= 5; i++) window.dispatchEvent(ev('mousemove', 5 + i * 10)); window.dispatchEvent(ev('mouseup', 55)); // a quick flick: all before the page redraws
      await new Promise((z) => setTimeout(z, 300)); const e2 = document.querySelector('[data-fltimg]'); return e2 ? e2.style.left : 'gone'; });
    ok(left === '150px' && errs.length === 0, 'picture moved 50px and the editor is still there: ' + left + ' ' + JSON.stringify(errs));
  }],
  ['lifetime members don\'t get "lapsing" or dues letters', { at: '2026-12-22T12:00:00-06:00', data: { levels: LEVELS, contacts: [C('c1', 'Ann', 'Hale', { addr1: '1 A St', level: 'Individual', status: 'active', renews: '2027-01-05' }), C('c2', 'Lou', 'Senior', { addr1: '2 B St', level: 'Student & Senior', status: 'due', renews: '2027-01-05' })], letterTemplates: [{ id: 't1', name: 'Newsletter', kind: 'letter', body: 'Hi' }] } }, async ({ ok, nav, btn, choose, wait }) => {
    await nav('Letters'); await btn(/^Generate$/).first().click(); await wait(300); await btn(/^A group$/).click(); await choose('lapsing');
    ok(/^Print 1 /.test(await btn(/^Print \d/).first().innerText()), 'lapsing within 30 days leaves out the lifetime member: ' + await btn(/^Print \d/).first().innerText());
    await choose('members_due'); ok(/^Print 0 /.test(await btn(/^Print \d/).first().innerText()), 'dues due leaves out the lifetime member');
  }],
  ['batch email keeps text typed in angle brackets', { data: { orgInfo: { name: 'Test Society' }, contacts: [C('c1', 'Ann', 'Hale', { email: 'a@x.org' })] } }, async ({ p, ok, nav, btn, wait }) => {
    await nav('Batch email'); await p.locator('input').last().fill('Hello').catch(() => {}); await p.getByLabel('Subject').fill('Hello'); await p.locator('textarea').first().fill('Dear {first_name},\nReply to Jo <jo@example.org> & bring a friend.');
    await btn(/^Start — 1 recipient$/).click(); await wait(300); await btn(/^Open this batch/).click(); await wait(600);
    const m = (await p.evaluate(() => window.__mail))[0] || {}; ok(m.body === 'Dear Ann,\nReply to Jo <jo@example.org> & bring a friend.', 'message arrives as typed: ' + JSON.stringify(m.body));
  }],
  ['"Supporter" wording never changes a name or your own postcard words', { data: { orgInfo: { name: 'Test Society', memberWord: 'supporter' }, contacts: [C('c1', '', '', { org: 'Members Choice Credit Union', type: 'Organization', addr1: '1 A St' })] } }, async ({ p, ok, nav, btn, printed, wait, body }) => {
    await nav('Labels'); await btn(/All contacts/).first().click(); await wait(300); await btn(/^Print labels \(1\)$/).click(); ok(/Members Choice Credit Union/.test(await printed()), 'label'); await p.keyboard.press('Escape'); await wait(200);
    await nav('Envelopes'); await btn(/All contacts/).first().click(); await wait(300); await btn(/^Print envelopes \(1\)$/).click(); ok(/Members Choice Credit Union/.test(await printed()), 'envelope'); await p.keyboard.press('Escape'); await wait(200);
    await nav('Postcards'); await p.locator('textarea').first().fill('A night for members'); await btn(/^Print 1 postcard$/).click(); const d = await printed(); ok(/Members Choice Credit Union/.test(d) && /A night for members/.test(d), 'postcard address and message');
  }],
  ['a QR code with accents or curly quotes holds the real text', { data: { letterTemplates: [{ id: 't1', name: 'QR', kind: 'letter', body: '<p>Hi</p>' }] } }, async ({ p, ok, nav, btn, wait }) => {
    const qr = (await import(require('url').pathToFileURL(require('path').resolve(__dirname, '../../src/vendor/qrcode.mjs')).href)).default; const bytes = qr.stringToBytesFuncs['UTF-8'];
    const want = (s) => { const was = qr.stringToBytes; qr.stringToBytes = bytes; const c = qr(0, 'M'); c.addData(s); c.make(); qr.stringToBytes = was; return c.createDataURL(5, 8); };
    await nav('Letters'); await btn(/^Edit$/).first().click(); await wait(500); await btn(/QR$/).dispatchEvent('mousedown'); await wait(200); await p.locator('input[placeholder="https://…"]').fill('Café “José”'); await btn(/^Insert QR$/).click(); await wait(300);
    ok(await p.locator('[data-fltimg] img').getAttribute('src') === want('Café “José”'), 'the code is made from the text as UTF-8, the way phones read it');
  }],
]);
