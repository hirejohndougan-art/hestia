// Dues, giving, pledges and dates: the rules in src/lib, called directly (code review of 2026-12-22, lane 2).
const { ok, done, crash, iso, lib } = require('./review2-kit');
(async () => {
  const L = lib();
  // the gift form saves a yearly recurring gift as "annual"
  { const r = L.pledges.recurringExpected([{ id: 'd1', contactId: 'c1', contact: 'Ann', amount: 100, date: '2026-01-10', recurring: true, recurFreq: 'annual' }], { today: '2026-06-01' })[0];
    ok(r.expected === '2027-01-10' && !r.overdue, 'an annual recurring donor is next expected a year later, not a month later (' + r.expected + ')'); }
  // dues rung up at the register, then refunded
  { const paid = { id: 'p1', src: 'dues', amt: 35, contact: 'c1', saleId: 'S0044', date: '2026-06-01', receiptNo: 'M-2026-0001', ack: false };
    const refund = L.giving.withDuesReceipt({ id: 'p2', src: 'dues', amt: -35, contact: 'c1', saleId: 'S0044', refund: true, date: '2026-06-02' }, [paid]);
    ok(!refund.receiptNo && refund.ack === undefined, 'a dues refund gets no receipt number');
    ok(L.giving.duesAwaitingThanks([{ ...refund, ack: false }]).length === 0, 'a refund is never waiting for a thank-you (also ones saved before this fix)');
    ok(L.giving.duesAwaitingThanks([paid, refund]).length === 0, 'the refunded payment is not waiting for a thank-you either');
    ok(L.giving.duesAwaitingThanks([paid, { ...refund, contact: 'c2' }]).length === 1, "someone else's refund leaves it on the list"); }
  // a renewal paid "In-kind" before the flag existed
  { const old = { id: 'p1', src: 'dues', amt: 60, type: 'In-kind' };
    ok(L.giving.isCashDues && !L.giving.isCashDues(old) && L.giving.isCashDues({ src: 'dues', amt: 35, type: 'Cash' }), 'an in-kind renewal is not cash dues, even without the non-cash flag'); }
  done();
})().catch(crash);
