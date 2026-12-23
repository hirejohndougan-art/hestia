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
]);
