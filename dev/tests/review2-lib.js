// Dues, giving, pledges and dates: the rules in src/lib, called directly (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, lib } = require('./review2-kit');
(async () => {
  const L = lib();
  // the gift form saves a yearly recurring gift as "annual"
  { const r = L.pledges.recurringExpected([{ id: 'd1', contactId: 'c1', contact: 'Ann', amount: 100, date: '2026-01-10', recurring: true, recurFreq: 'annual' }], { today: '2026-06-01' })[0];
    ok(r.expected === '2027-01-10' && !r.overdue, 'an annual recurring donor is next expected a year later, not a month later (' + r.expected + ')'); }
  done();
})().catch(crash);
