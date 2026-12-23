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
  // thank-you letters for dues
  { const giver = { id: 'g1', first: 'Gil', last: 'Giver', level: 'Patron', renews: '2027-03-01', memberNo: '1007' };
    const text = (p, c) => L.receipts.duesAckHTML(p, c).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const gift = text({ id: 'p1', src: 'dues', amt: 60, type: 'Check', date: '2026-06-01', contact: 'g1', forContact: 'c2', what: 'Family gift membership for Jane Doe', receiptNo: 'M-2026-0003' }, giver);
    ok(/giving Jane Doe a Family membership/.test(gift) && /\$60\.00/.test(gift) && /M-2026-0003/.test(gift) && !/Patron|1007|Mar 1, 2027/.test(gift), "a gift membership's thank-you is about the gift, not the giver's own membership");
    ok(/giving Jane Doe a Family membership/.test(text({ amt: 60, date: '2026-06-01', contact: 'g1', forContact: 'c2', what: 'Family membership dues (gift for Jane Doe)' }, giver)), 'the same for one rung up at the register');
    const own = text({ id: 'p2', src: 'dues', amt: 35, type: 'Cash', date: '2026-01-01', contact: 'g1', what: 'Individual membership dues' }, giver);
    ok(/your Individual membership dues of \$35\.00/.test(own) && /1007/.test(own), 'an earlier payment is thanked for the level it paid for, not the level they have now'); }
  // saved selections: status "lifetime" and "lapsed"
  { L.runtime.setLEVELS([{ name: 'Individual', dues: 35, term: '1 year' }, { name: 'Student & Senior', dues: 20, term: 'lifetime' }]);
    const sen = { id: 's1', level: 'Student & Senior', status: 'active' }, senL = { id: 's2', level: 'Student & Senior', status: 'lapsed' }, ind = { id: 'i1', level: 'Individual', status: 'lapsed' };
    const pick = (st) => [sen, senL, ind].filter(L.groups.selectionFilter({ who: 'members', statuses: st }, [])).map((c) => c.id).join();
    ok(pick(['lifetime']) === 's1,s2' && pick(['lapsed']) === 'i1' && pick(['active']) === 's1', 'saved selection "lifetime" finds lifetime-level members, "lapsed" leaves them out (' + [pick(['lifetime']), pick(['lapsed']), pick(['active'])] + ')'); }
  // households
  { const town = [{ id: 'a', city: 'Dickinson', zip: '77539' }, { id: 'b', city: 'Dickinson', zip: '77539' }], st = [{ id: 'c', addr1: '1 Main St', city: 'Dickinson', zip: '77539' }, { id: 'd', addr1: '1 main st', city: 'Dickinson', zip: '77539' }];
    const hh = L.contacts.findHouseholds([...town, ...st]);
    ok(hh.length === 1 && hh[0].map((c) => c.id).join() === 'c,d', 'people with a town but no street address are not one household'); }
  // dates saved years ago as "Aug 12, 2025"
  { const LV = [{ name: 'Individual', dues: 35, term: '1 year' }]; const c = { id: 'c1', first: 'Ann', last: 'A', level: 'Individual', joined: '2020-01-01' };
    const plan = L.terms.rebuildTerms([c], [{ id: 'p1', src: 'dues', amt: 35, contact: 'c1', date: 'Aug 12, 2024' }, { id: 'p2', src: 'dues', amt: 35, contact: 'c1', date: '2025-08-10' }], { levels: LV });
    ok(plan.length === 1 && plan[0].terms.length === 2 && plan[0].terms[0].start === '2024-08-12' && plan[0].terms[1].kind === 'renewal', 'rebuilding membership history uses payments with older-style dates');
    const sel = L.groups.selectionFilter({ who: 'everyone', gave: 'last' }, [{ contactId: 'c1', date: 'Aug 12, 2025' }], '2026-06-01');
    ok(sel(c), 'saved selection "gave last year" sees a gift with an older-style date');
    ok(L.terms.welcomeList([c], [{ id: 'g0', contactId: 'c1', date: 'Aug 12, 2019', amount: 5 }, { id: 'g1', contactId: 'c1', date: '2026-05-20', amount: 5 }], { today: '2026-06-01' }).length === 0, "someone with an older gift isn't a first-time donor to welcome"); }
  // a money gift to a fund that happens to be called "In-kind"
  { const rows = L.giving.incomeRows([], [{ id: 'd1', amount: 75, fund: 'In-kind', method: 'Check', date: '2026-01-02' }, { id: 'd2', amount: 60, fund: 'In-kind', method: 'In-kind', inkind: true, date: '2026-01-02' }]);
    ok(rows.length === 1 && rows[0].id === 'd1', 'a check given to a fund named "In-kind" is counted as income; old in-kind dues still are not'); }
  // renewal rate: someone who renewed five months early did renew
  { const t = (id, start, end, kind, recorded) => ({ id, start, end, level: 'Individual', kind, recorded, amount: 35, tender: 'Check' });
    const c = { id: 'c1', level: 'Individual', terms: [t('a', '2024-01-01', '2025-01-01', 'new', '2024-01-01'), t('b', '2025-01-01', '2026-01-01', 'renewal', '2024-08-01')] };
    const r = L.terms.renewalRates([c], '2025-01-01', '2025-01-31', {});
    ok(r.overall.due === 1 && r.overall.renewed === 1, 'renewal rate counts a renewal paid more than 120 days early (' + r.overall.renewed + ' of ' + r.overall.due + ')'); }
  // tribute notices
  { let html = ''; L.runtime.setPrintPreviewHandler((j) => { html = j.bodyHTML; });
    L.receipts.printTributeNotice({ tribute: 'honor', honoree: 'Aunt May', contact: 'Ann' }, null); const honor = html;
    L.receipts.printTributeNotice({ tribute: 'memory', honoree: 'Old Joe', contact: 'Ann' }, null);
    ok(!/sympathy/i.test(honor) && /sympathy/i.test(html), 'a notice for a gift in honor of someone doesn\'t offer sympathy; one in memory does'); }
  done();
})().catch(crash);
