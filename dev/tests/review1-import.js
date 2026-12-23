// dev/tests/review1-import.js — importing spreadsheets: Excel's plain CSV keeps accents, a blank
// column doesn't wipe a filled one, dates Hestia can't read are pointed out, a "Gift ID" isn't taken
// for the amount; and exported contacts come back the same.
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1i-')); const file = (n, x, enc) => { const f = path.join(dir, n); fs.writeFileSync(f, x, enc || 'utf8'); return f; };
(async () => {
  const b = await chromium.launch(); let p = await open(b, { seed: { contacts: [], donations: [] } });
  const pickKind = async (k) => { await p.nav('Dashboard'); await p.nav('Settings'); await p.btn(/^Import & Export$/).click(); await p.waitForTimeout(300); await p.locator('select').first().selectOption(k); await p.waitForTimeout(200); };
  // contacts, saved by Excel as "CSV (Comma delimited)": Windows-1252, not UTF-8
  await pickKind('Contacts'); await p.btn(/^Import CSV$/).click();
  await p.locator('input[type=file]').setInputFiles(file('excel.csv', 'First,Last,Phone,Home Phone,Address,Street,Level,Renewal date\r\nJos\u00e9,Mu\u00f1oz,4095550111,,12 Bay St,,Individual,12/31/26\r\nAmy,Plain,,4095550112,,9 Elm St,Individual,12/31/2026\r\n', 'latin1'));
  await p.waitForTimeout(400); await p.btn(/^Review matches$/).click(); await p.waitForTimeout(300);
  const rev = await p.text();
  t.ok(/12\/31\/26/.test(rev) && /can.t read|couldn.t read/i.test(rev), 'review: a date Hestia can\u2019t read is pointed out before importing');
  await p.btn(/^Import 2 records$/).click(); let d = await p.data();
  const jose = d.contacts.find((c) => c.zip !== undefined && /^12 Bay/.test(c.addr1)) || d.contacts[0], amy = d.contacts.find((c) => c.first === 'Amy');
  t.ok(jose.first === 'Jos\u00e9' && jose.last === 'Mu\u00f1oz', 'accents survive a CSV saved by Excel (' + jose.first + ' ' + jose.last + ')');
  t.ok(d.contacts.some((c) => c.landline === '(409) 555-0111') && d.contacts.some((c) => c.addr1 === '12 Bay St'), 'a blank second column does not wipe the filled one (' + d.contacts.map((c) => c.landline + ' / ' + c.addr1).join('; ') + ')');
  t.ok(amy && amy.landline === '(409) 555-0112' && amy.addr1 === '9 Elm St', 'and the second column is used when the first is blank');
  // gifts with an ID column before the amount
  await pickKind('Donations'); await p.btn(/^Import CSV$/).click();
  await p.locator('input[type=file]').setInputFiles(file('gifts.csv', 'Gift ID,Gift Date,Donor Name,Amount Paid,Gift Type\n1042,2026-03-01,Amy Plain,25.00,Check\n'));
  await p.waitForTimeout(400); const g = await p.text();
  t.ok(/\$25\.00/.test(g) && !/1,042/.test(g), '"Gift ID" is not taken for the amount');
  await p.btn(/^Import 1 gift$/).click(); await p.waitForTimeout(200); await p.btn(/^OK$/).click(); await p.waitForTimeout(300); d = await p.data();
  t.ok(d.donations[0] && d.donations[0].amount === 25 && d.donations[0].date === '2026-03-01' && d.donations[0].method === 'Check', 'the gift comes in right (' + JSON.stringify(d.donations[0] && { a: d.donations[0].amount, d: d.donations[0].date, m: d.donations[0].method }) + ')');
  await p.context().close();
  // export, then import the exported file
  p = await open(b, { seed: { contacts: [{ id: 'c1', first: 'Jos\u00e9', last: 'Mu\u00f1oz', type: 'Individual', tags: ['Donor'], family: [], notes: '=not a formula', orgLinks: [{ contactId: 'o1', title: 'Treasurer' }], cell: '', city: 'Dickinson', state: 'TX' }, { id: 'o1', org: 'Rotary', type: 'Organization', tags: [], family: [] }] } });
  await pickKind('Contacts'); const [dl] = await Promise.all([p.waitForEvent('download'), p.btn(/^Export CSV$/).click()]); const out = path.join(dir, 'out.csv'); await dl.saveAs(out); const raw = fs.readFileSync(out);
  t.ok(raw[0] === 0xef && raw[1] === 0xbb, 'exported contacts are marked UTF-8, so Excel shows accents');
  t.ok(/Rotary — Treasurer/.test(raw.toString('utf8')), "a person's title at their organization is in the export");
  await p.context().close(); p = await open(b, { seed: { contacts: [] } }); await pickKind('Contacts'); await p.btn(/^Import CSV$/).click(); await p.locator('input[type=file]').setInputFiles(out); await p.waitForTimeout(400); await p.btn(/^Review matches$/).click(); await p.waitForTimeout(300); await p.btn(/^Import 2 records$/).click(); d = await p.data();
  const back = d.contacts.find((c) => c.last === 'Mu\u00f1oz');
  t.ok(back && back.first === 'Jos\u00e9' && back.notes === '=not a formula', 'an exported file imports back the same (' + (back && back.notes) + ')');
  t.ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs)); await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 700)); process.exit(1); });
