// dev/tests/review1-import2.js — John's import choices of 2026-12-22: two-digit years, a person with a
// company, and the fields Hestia exports (member number, addressee, greeting, no solicitations, custom).
const fs = require('fs'), path = require('path'), os = require('os'); const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1j-')); const file = (n, x) => { const f = path.join(dir, n); fs.writeFileSync(f, x); return f; };
(async () => {
  const b = await chromium.launch(); const CF = [{ id: 'cf1', label: 'Ward', type: 'text' }, { id: 'cf2', label: 'Joined board', type: 'date' }];
  const kind = async (p, k) => { await p.nav('Dashboard'); await p.nav('Settings'); await p.btn(/^Import & Export$/).click(); await p.waitForTimeout(300); await p.locator('select').first().selectOption(k); await p.waitForTimeout(200); };
  const bring = async (p, f, k) => { await kind(p, k || 'Contacts'); await p.btn(/^Import CSV$/).click(); await p.locator('input[type=file]').setInputFiles(f); await p.waitForTimeout(400); };
  const yr = new Date().getFullYear(); const yy = (n) => String(n % 100).padStart(2, '0');
  let p = await open(b, { seed: { contacts: [{ id: 'o1', org: 'Acme Hardware', type: 'Organization', tags: [], family: [] }, { id: 'm1', first: 'Mel', last: 'Member', type: 'Individual', memberNo: '1005', tags: [], family: [] }], customFields: CF, donations: [] } });
  await bring(p, file('a.csv', `First,Last,Company,Level,Renewal date,Member since,memberNo,addressee,salutation,noSolicit,custom: Ward,custom: Joined board,prefix\nJane,Smith,Acme Hardware,Individual,12/31/${yy(yr + 1)},5/1/98,1005,The Smiths,Mrs. Smith,true,Third,"Dec 3, 2024",Mrs.\nKim,Lee,Bayou Books,Individual,3/1/${yy(yr)},,1100,,,,,,\nLou,Low,Bayou Books,,,,1100,,,,,,\n,,Gulf Bank,,,,,,,,,,\n`));
  await p.btn(/^Review matches$/).click(); await p.waitForTimeout(300); const rev = await p.text();
  t.ok(/1005/.test(rev) && /Jane Smith/.test(rev) && /1100/.test(rev) && /already/i.test(rev), 'review lists member numbers someone already has');
  t.ok(/Bayou Books/.test(rev) && !/can.t read/.test(rev), 'and the company that will be added; the short dates are fine');
  await p.btn(/^Import 4 records$/).click(); let d = await p.data(); const by = (f) => d.contacts.find((c) => c.first === f); const J = by('Jane'), K = by('Kim'), L = by('Lou'); const orgs = d.contacts.filter((c) => c.org);
  t.ok(J.renews === `${yr + 1}-12-31` && J.joined === '1998-05-01' && K.renews === `${yr}-03-01`, `12/31/${yy(yr + 1)} is ${yr + 1}, 5/1/98 is 1998 (${J.renews}, ${J.joined})`);
  t.ok(J.type === 'Individual' && !J.org && J.orgLinks[0].contactId === 'o1', 'a person with a company is a person, linked to the company already in Hestia');
  const bb = orgs.filter((c) => c.org === 'Bayou Books'); t.ok(bb.length === 1 && bb[0].type === 'Organization' && K.orgLinks[0].contactId === bb[0].id && L.orgLinks[0].contactId === bb[0].id && orgs.filter((c) => c.org === 'Acme Hardware').length === 1, 'a new company is added once, for both its people');
  t.ok(orgs.some((c) => c.org === 'Gulf Bank' && c.type === 'Organization'), 'a row with only a company is still an organization');
  t.ok(!J.memberNo && K.memberNo === '1100' && !L.memberNo, `a member number someone has is left blank (${J.memberNo}|${K.memberNo}|${L.memberNo})`);
  t.ok(J.addressee === 'The Smiths' && J.salutation === 'Mrs. Smith' && J.prefix === 'Mrs.' && J.noSolicit === true && !K.noSolicit, 'addressee, greeting and no solicitations come in');
  t.ok(J.customData.cf1 === 'Third' && J.customData.cf2 === '2024-12-03', 'custom fields too (' + JSON.stringify(J.customData) + ')');
  // greeting column with no title column, as other systems export it, is the title
  await bring(p, file('b.csv', 'Salutation,First,Last\nDr.,Eve,Ning\n')); await p.btn(/^Review matches$/).click(); await p.waitForTimeout(200); await p.btn(/^Import 1 record$/).click(); d = await p.data(); t.ok(by('Eve').prefix === 'Dr.' && !by('Eve').salutation, '"Salutation" on its own is still the title (Dr.)');
  // gifts
  await bring(p, file('g.csv', `Date,Donor,Amount\n3/5/${yy(yr)},Kim Lee,20\n`), 'Donations'); await p.btn(/^Import 1 gift$/).click(); await p.waitForTimeout(200); await p.btn(/^OK$/).click(); await p.waitForTimeout(400); await p.btn(/^OK$/).click(); d = await p.data(); t.ok(d.donations[0] && d.donations[0].date === `${yr}-03-05`, 'gift dates too');
  // out and back in
  const mine = by('Jane'); await kind(p, 'Contacts'); const [dl] = await Promise.all([p.waitForEvent('download'), p.btn(/^Export CSV$/).click()]); const out = path.join(dir, 'o.csv'); await dl.saveAs(out); await p.context().close();
  p = await open(b, { seed: { contacts: [], customFields: CF } }); await bring(p, out); await p.btn(/^Review matches$/).click(); await p.waitForTimeout(300); await p.btn(/^Import \d+ records$/).click(); d = await p.data(); const J2 = by('Jane');
  t.ok(['addressee', 'salutation', 'noSolicit', 'renews', 'type'].every((k) => J2[k] === mine[k]) && JSON.stringify(J2.customData) === JSON.stringify(mine.customData) && by('Kim').memberNo === '1100', 'an exported file imports back with all of them');
  t.ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs)); await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 700)); process.exit(1); });
