// dev/tests/review4-combine.js — the fixes that touched more than one lane's files, made when the three
// lanes of the 2026-12-22 code review were combined. Each check failed before its fix. Shared parts: review3-lib.js.
const { suite } = require('./review3-lib');
const Y = new Date().getFullYear();
const LEVELS = [{ id: 'l1', name: 'Individual', dues: 35, term: '1 year' }, { id: 'l2', name: 'Family', dues: 60, term: '1 year' }, { id: 'l3', name: 'Student & Senior', dues: 100, term: 'lifetime' }];
const C = (id, first, last, more) => ({ id, first, last, type: 'Individual', tags: [], family: [], email: id + '@x.org', addr1: id + ' Oak St', city: 'Dickinson', state: 'TX', zip: '77539', ...more });
// the desktop side of the Claude connector, so a check can call Claude's tools
const claudeBridge = `() => { window.__cb = null; window.__re = {}; return { onClaudeCall: (cb) => { window.__cb = cb; return () => {}; }, claudeReply: (id, r) => { window.__re[id] = r; } }; }`.replace(/^\(\) => \{/, '(() => {').replace(/\}$/, '})()');
const claude = (p, tool, args) => p.evaluate(async ([tool, args]) => { const id = 'k' + Math.random(); window.__cb({ callId: id, tool, args }); for (let i = 0; i < 300; i++) { if (window.__re[id]) return window.__re[id]; await new Promise((r) => setTimeout(r, 20)); } return { error: 'no answer' }; }, [tool, args]);
const typeInto = async (p, box, text) => { await box.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(text); };

suite('review4-combine', [
  ['register: refunded gift', { data: { levels: LEVELS, contacts: [C('c1', 'Olga', 'Old')], drawer: { till: 100, sales: [], refunds: [] } } }, async ({ p, ok, nav, btn, wait, saved, body }) => {
    const gift = async () => {
      await p.locator('main button').filter({ hasText: /^Donation$/ }).click(); await wait(300); await p.locator('input[placeholder="Type a name or email…"]').first().fill('Olga'); await wait(250); await btn(/Olga Old/).first().click();
      await p.locator('.modal-card input[type=number]').first().fill('50'); await btn(/^Add \$50\.00 to sale$/).click(); await wait(300);
      await btn(/^Take payment/).click(); await wait(200); await p.locator('input[placeholder="0.00"]').last().fill('50'); await btn(/^Record sale$/).click(); await wait(300);
    };
    await nav('Register'); await gift(); let d = await saved(); const first = d.donations[0].receiptNo; const sale = d.salesHistory[0].id;
    await nav('Reports'); await require('./pw').reportCat(p, 'pos'); await wait(300); await p.locator('tr.hrow').filter({ hasText: sale }).first().click(); await wait(300);
    await p.getByText('Refund / void').click(); await wait(200); await btn(/^Refund \$/).click(); await wait(500);
    await nav('Register'); const t = await body(); const shown = (/Drawer open · (\$[\d.,]+)/.exec(t) || [])[1];
    ok(shown === '$100.00', 'the Register\'s "Drawer open" figure goes down when cash is given back (' + shown + ' after a $50 sale and its refund)');
    if (await btn(/^New sale$/).count()) await btn(/^New sale$/).click(); await wait(200); await gift(); d = await saved();
    ok(first === `${Y}-0001` && d.donations[0].receiptNo === `${Y}-0002`, 'a register gift isn\'t given the receipt number of a refunded one (' + first + ', then ' + d.donations[0].receiptNo + ')');
  }],
  ['typing amounts', { data: { events: [{ id: 'e1', name: 'Gala', date: `${Y + 1}-04-01`, ticket: 5, capacity: 0, regs: [], waitlist: [] }], grants: [{ id: 'g1', funder: 'Moody', program: 'Arts', amount: 500, amountAwarded: 0, stage: 'Researching', deadlines: {}, checklist: {} }], grantOpps: [{ id: 'o1', funder: 'Kempner', program: 'Ops', status: 'Watching', cycle: 'once', amountMin: 0, amountMax: 0 }] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    await nav('Events'); await p.getByText('Gala').first().click(); await wait(300); await btn(/^Edit$/).first().click(); await wait(300);
    const ticket = p.getByLabel('Ticket price ($, 0 = free)'); await typeInto(p, ticket, '12.05'); const one = await ticket.inputValue(); await typeInto(p, ticket, '10.00'); const two = await ticket.inputValue();
    ok(+one === 12.05 && +two === 10, 'an event ticket typed as 12.05 or 10.00 keeps its cents (' + one + ', ' + two + ')');
    await nav('Grants'); await p.getByText('Moody').first().click(); await wait(300); await btn(/^Edit/).first().click(); await wait(300);
    const got = []; for (const l of ['Amount requested ($)', 'Amount awarded ($)']) { const box = p.getByLabel(l); if (await box.count()) { await typeInto(p, box, '10000.00'); got.push(await box.inputValue()); } }
    ok(got.length === 2 && got.every((v) => +v === 10000), 'grant amounts typed as 10000.00 stay 10,000 (' + got.join(', ') + ')');
  }],
  ['grant library amounts', { data: { grantOpps: [{ id: 'o1', funder: 'Kempner', program: 'Ops', status: 'Watching', cycle: 'once', amountMin: 0, amountMax: 0 }] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    await nav('Grants'); await p.locator('[data-tab="library"]').click(); await wait(400); await p.getByText('Kempner').first().click(); await wait(300); await btn(/^Edit$/).first().click(); await wait(300);
    const min = p.getByLabel('Amount min ($)'), max = p.getByLabel('Amount max ($)'); await typeInto(p, min, '2500.50'); await typeInto(p, max, '10,000'); const mx = await max.inputValue(); await btn(/^Save/).first().click();
    const o = (await saved()).grantOpps[0]; ok(o.amountMin === 2500.5 && o.amountMax === 10000, 'grant library amounts keep the decimal point, and commas are still fine (' + o.amountMin + ', ' + o.amountMax + ')');
  }],
  ['shop catalog import', { data: { catalog: [] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    await nav('Settings'); await p.locator('main button, button', { hasText: /^Import & [Ee]xport/ }).last().click(); await wait(300);
    await p.locator('select').first().selectOption('Shop catalog'); await wait(200); await btn(/^Import CSV$/).click(); await wait(200);
    await p.locator('input[type=file]').first().setInputFiles({ name: 'shop.csv', mimeType: 'text/csv', buffer: Buffer.from('name,price\r\nCaf\xe9 mug,9\r\n', 'latin1') }); await wait(400);
    await btn(/^Import 1 item$/).click(); const d = await saved(); ok(d.catalog[0].name === 'Café mug', 'a shop catalog saved by Excel keeps accented letters (' + d.catalog[0].name + ')');
  }],
  ['Claude', { bridge: claudeBridge, data: { levels: LEVELS, orgInfo: { name: 'Test Society', renewUrl: 'https://example.org/join' }, customFields: [{ id: 'cf1', label: 'Table', type: 'text' }],
    contacts: [C('c1', 'Ann', 'Alpha', { level: 'Individual', status: 'active', renews: `${Y + 1}-01-01`, customData: { cf1: 'Nine' }, addr1: '1 Main St', memberNo: '7' }), C('fam', 'Pat', 'Prime', { level: 'Family', status: 'active', renews: `${Y + 1}-05-01`, family: ['kid'] }), C('kid', 'Kit', 'Prime', { level: 'Family', status: 'active', renews: `${Y + 1}-05-01`, familyOf: 'fam' }), C('life', 'Lou', 'Life', { level: 'Student & Senior', status: 'lapsed', renews: '2020-01-01' })],
    payments: [], deletedBin: [{ id: 'b1', kind: 'payment', label: 'x', deletedAt: new Date().toISOString(), at: Date.now(), record: { id: 'p0', src: 'dues', amt: 35, date: `${Y}-01-02`, receiptNo: `M-${Y}-0004` } }],
    letterTemplates: [{ id: 't1', name: 'Note', body: '<p>Dear {first_name},</p><p>{full_address}</p><p>{renew_url} {custom_table}</p><div data-floating-imgs="1" style="display:none">%5B%7B%22src%22%3A%22data%3Aimage%2Fpng%3Bbase64%2CAAAA%22%7D%5D</div>' }] } }, async ({ p, ok, saved }) => {
    let r = await claude(p, 'fill_letter', { template: 'Note', contactId: 'c1' }); const text = (r.result || {}).text || '';
    ok(/Dear Ann,\s*\n\s*1 Main St\s*\n\s*Dickinson, TX 77539/.test(text) && /example\.org\/join/.test(text) && /Nine/.test(text), 'a letter Claude fills in keeps its lines and fills the renewal page and custom fields (' + JSON.stringify(text.slice(0, 90)) + ')');
    ok(text && !/%5B|base64|AAAA/.test(text), 'and leaves out the hidden picture data');
    r = await claude(p, 'record_membership_payment', { contactId: 'c1', date: `${Y}-06-01` }); let d = await saved(); const pay = d.payments[0] || {};
    ok(pay.receiptNo === `M-${Y}-0005` && pay.ack === false, 'dues Claude records don\'t reuse the receipt number of a deleted payment (' + pay.receiptNo + ')');
    r = await claude(p, 'record_membership_payment', { contactId: 'c1', method: 'In-kind', amount: 35 }); d = await saved();
    ok(d.payments[0].type === 'In-kind' && d.payments[0].noncash === true && !d.payments[0].receiptNo, 'dues met in-kind are marked as not cash when Claude records them');
    r = await claude(p, 'record_membership_payment', { contactId: 'kid', amount: 35, level: 'Individual' }); d = await saved();
    ok(/Pat Prime/.test(r.error || '') && d.payments.length === 2 && d.contacts.find((c) => c.id === 'kid').level === 'Family', 'Claude is told a covered family member renews with the family, instead of recording dues the family then overwrites (' + (r.error || 'recorded') + ')');
    r = await claude(p, 'hestia_overview', {}); ok(r.result && r.result.membership.lapsed === 0, 'Claude\'s overview doesn\'t count a lifetime member as lapsed (' + JSON.stringify(r.result && r.result.membership) + ')');
  }],
  ['lifetime members and anonymous gifts in counts', { bridge: '({ notifSetSnapshot: async (s) => { window.__snap = s; return {}; } })', data: { levels: LEVELS, contacts: [C('life', 'Lou', 'Life', { level: 'Student & Senior', status: 'lapsed', renews: '2020-01-01' }), C('life2', 'Liz', 'Life', { level: 'Student & Senior', status: 'due' }), C('late', 'Lee', 'Late', { level: 'Individual', status: 'lapsed', renews: `${Y - 2}-01-01` })],
    donations: [{ id: 'd1', contact: 'Anonymous', anonymous: true, amount: 5, date: `${Y}-01-02`, fund: 'General', method: 'Cash', receiptNo: `${Y}-0001` }, { id: 'd2', contact: 'Lee Late', contactId: 'late', amount: 5, date: `${Y}-01-03`, fund: 'General', method: 'Cash', receiptNo: `${Y}-0002` }] } }, async ({ p, ok, nav, btn, wait, body }) => {
    await wait(1500); const snap = await p.evaluate(() => window.__snap); ok(snap && snap.donations.filter((d) => !d.ack).length === 1, 'the thank-you reminder doesn\'t count anonymous gifts (' + (snap && snap.donations.length) + ')');
    const seen = []; for (const page of ['Labels', 'Envelopes', 'Postcards']) { await nav(page); seen.push(((/Lapsed members\D{0,4}(\d+)/.exec(await body())) || [])[1]); }
    ok(seen.join() === '1,1,1', 'labels, envelopes and postcards for lapsed members leave out lifetime members (' + seen.join(', ') + ')');
  }],
  ['member cards with the Supporter wording', { data: { orgInfo: { name: 'Test', memberWord: 'supporter' }, levels: LEVELS, contacts: [C('o1', '', '', { org: 'Members Choice Credit Union', type: 'Organization', level: 'Individual', status: 'active', renews: `${Y + 1}-01-01`, memberNo: '9' })] } }, async ({ p, ok, nav, btn, wait, printed }) => {
    await btn(/^\W*(Membership|Support\w*)\s*\d*$/).first().click(); await wait(500); await p.locator('[role=tab]').filter({ hasText: /^Cards/ }).first().click(); await wait(300);
    await btn(/^Print all current/).first().click(); const doc = await printed();
    ok(/Members Choice Credit Union/.test(doc) && /Individual Supporter/.test(doc), 'the name on a card stays as it is; the level says Supporter');
  }],
]);
