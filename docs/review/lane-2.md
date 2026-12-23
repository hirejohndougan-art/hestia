Status: DONE

# Lane 2: contacts, membership, dues, giving, register, reports, dates

Code review of 2026-12-22, branch `fix/review-2`, from f93ba1d (0.9.118). 48 fixes, each reproduced with made-up data first and covered by a test that fails without it. No existing data is rewritten on start.

## Fixed

### High

- **Editing a gift erased parts of it.** Giving → Edit, or Edit on an in-kind gift from a contact, saved only what is on the form. The thank-you date, letter name and stored copy of the letter, "family notified", check number and the in-kind dues link were lost. After losing that link, an in-kind dues gift counted twice in the Treasurer's report. (`giving.jsx`, e5eed37)
- **Shop item price went up ten times while typing.** Shop Catalog → Edit: typing 12.05 became 125 and 10.00 became 100. (`pos.jsx`, 4a4e6db)
- **Updating prices from a CSV set stock to 0.** Import catalog → Update, with a file that has no stock (or category) column, set those items to 0 in stock and category Misc. (`pos.jsx`, 571ae7b)
- **Merging contacts lost pledges.** An old-style (single) pledge on the removed record was dropped; one on the kept record was hidden once the other had pledges. (`contacts.jsx`, 31596a9)
- **Merging contacts lost other details.** The duplicate's Connections details were dropped, its volunteer details too when both had some, and blank custom fields won over filled ones. (`contacts.jsx`, 474d09b)
- **A covered family member's own paid membership was overwritten.** Recording a membership for someone covered by a family left them on the family; the next save of the family put its level and date back. Hestia now asks first and takes them off the family. (`giving.jsx`, fe3d344)
- **Sales tax: wrong month.** A sale after 6 or 7 PM was dated the next day (UTC), so evening sales on the last day of a month went into the next filing period. (`reports.jsx`, 249538e)
- **Sales tax: taxable sales too high.** Dues, donations and tax-exempt items in a taxed sale were counted as taxable sales. They are on their own lines now. The tax collected figure was right. (`reports.jsx`, d113e42)
- **Compare two periods left out renewals.** Renewals, Rejoined and Lapsed always showed a dash: a comment had swallowed that line of code. (`reports.jsx`, 26905e1)
- **Dues met in-kind counted as money.** Membership revenue, the Dashboard chart, Annual Report, Board Packet and the dues reports added in-kind dues to cash. They are listed apart now, as the form promises. Renewals paid in-kind are now marked non-cash. (`giving.js, giving.jsx, reports.jsx, dashboard.jsx`, a71e96e, 6c1a3b2, 14d2e2f)

### Med

- **Lifetime members counted as due, lapsed or owing.** A lifetime-level member with an old date or status showed as due, lapsed, renewing soon or owing dues. Also: someone renewing today was "overdue", and the 30-day list left them out while the Dashboard counted them. (`giving.jsx, dashboard.jsx, reports.jsx`, a7b5541)
- **Correcting a gift's donor kept the old link.** Typing a different donor name left the gift linked to, and counted for, the first person. (`giving.jsx`, 857285c)
- **A gift came off a finished pledge when edited.** Its paid total dropped. (`giving.jsx`, 78eb1da)
- **Receipt numbers were reused.** Deleting the newest gift gave its receipt number to the next donor. Register gifts still need the change below. (`giving.js, giving.jsx, contacts.jsx`, 4ec34ef)
- **Two new members in one sale got the same member number.** (`pos.jsx, giving.jsx`, d9a47d8)
- **Merging linked spouses or family.** Someone could become their own spouse or be covered by themselves, a covered member could lose the coverage and start owing dues, or a third person was left linked one way. (`contacts.jsx`, 2af8fe2)
- **Merging: older dues payments.** Payments with only the duplicate's name stayed behind. (`contacts.jsx`, 14d101a)
- **Delete duplicate left loose ends.** Hours, sign-ups and covered family kept pointing at the deleted contact, and restoring it didn't put its links back. (`contacts.jsx`, 884f156)
- **Moving someone to another family from the edit form.** The first family kept listing them and took them back on its next save. (`contacts.jsx`, 40318a3)
- **Dues history mixed up two people with one name.** (`contacts.jsx`, 1f1f6d9)
- **Yearly recurring donors showed as overdue.** A month after their gift. (`pledges.js`, 85a00c5)
- **A dues refund looked like a payment to thank.** It got a receipt number and appeared in Dues to thank; so did the refunded payment. (`giving.js`, 411f7e8)
- **Who has paid dues.** Two payments in the period showed only the latest, and refunded dues counted as paid. (`reports.jsx`, 3358d80)
- **Who has paid dues: CSV export.** It was not protected against spreadsheet formulas (list item 27 missed it). (`reports.jsx`, a6e29e2)
- **Dues by level.** Payments went under the payer's level today, so an upgrade moved last year's dues; gift memberships counted for the giver. (`reports.jsx`, da502ce)
- **Gift membership thank-you.** The letter described the giver's own level, date and member number, or thanked them for renewing. Gift memberships always use the built-in letter now. (`receipts.js, giving.jsx`, b1c38f4)
- **Gift membership with no giver picked.** It was saved as paid by the member. (`giving.jsx`, 261d867)
- **Saved selections: status "lifetime" matched nobody at DHS.** It looked at the status only, not the level. (`groups.js`, b9ee4d1)
- **Renaming a contact list emptied saved selections that use it.** Removing a list now says which selections use it. (`contacts.jsx`, 9880280)
- **Renewal run days couldn't be typed over.** Typing -45 over -60 gave -6045. (`renewals.jsx`, a143a03)
- **Pledge total typed "1,200".** It was saved as open-ended. (`giving.jsx`, 05de828)
- **A cleared date could be saved.** The gift or payment then dropped out of dated reports. (`giving.jsx`, d2a35fd)

### Low

- **Refunded register dues said "Walk-in".** (`reports.jsx, giving.js`, c33067c)
- **Check number on a register gift was lost.** The deposit slip said "missing". Membership history also always said Cash. (`pos.jsx, giving.js`, 9a30e35)
- **Sales records totals included refunded sales.** (`pos.jsx`, 260a91b)
- **Edit forms showed Cash for other methods.** Such as Register or Stock. (`giving.jsx`, 2c18826)
- **Dashboard counts.** Statuses to review didn't match the review; the dues thank-you line opened the wrong tab. (`dashboard.jsx`, 8440d66)
- **Renewal rate.** A renewal paid more than 120 days early counted as not renewed. (`terms.js`, 31d28b0)
- **Late renewal, continuing from the old date.** It offered a lower, pro-rated amount for a full term. (`giving.jsx`, 6267540)
- **Older-style dates ("Aug 12, 2025").** Left out of Dashboard giving, the history rebuild, saved selections and welcome calls. (`dashboard.jsx, giving.jsx, terms.js, groups.js`, a4067a1, db518b4)
- **New organization got status "active".** When created from a person's record (list item 67 missed it). (`contacts.jsx`, cf4320c)
- **Timeline.** Shop sales and tickets were called "Dues payment", and evening changes had the next day's date. (`contacts.jsx`, f4d137f, b9b094d)
- **Household panel.** Everyone with the same town and no street was one household. (`contacts.js`, 88e9651)
- **Contacts search skipped landlines.** (`contacts.jsx`, 951de55)
- **Money gifts to a fund named "In-kind".** Left out of income reports. (`giving.js`, 341b5ae)
- **Year over year chart left out grants.** (`reports.jsx`, d06bf39)
- **Tribute notice in someone's honor closed "With sympathy".** (`receipts.js`, 050f397)
- **Crashes on odd data.** A Connections rating over 5; a ZIP stored as a number. (`connections.jsx, contacts.jsx`, cd9b8e0, d4e3d60)

## Needs John

Not changed; each needs a choice.

1. **Renewal date when a payment is entered late.** In Renew, the new renewal date counts from today even after you change the payment date. Claude's connector already counts from the day paid. Choice: count from the day paid (recommended), or keep today.
2. **Refunding a membership at the register** gives the money back but leaves the person a paid-up member. Choice: also undo the membership, ask each time, or leave it.
3. **Record membership starts on "Individual"** even when you pick someone on another level, so a Patron can be recorded as Individual by accident. Choice: start on their own level (recommended), or leave it.
4. **"Member since" for people who were contacts first.** New contacts get today's date in it even with no level. If they join years later, their card and "New members this year" use the old date. Choice: set it when they join, or leave it.
5. **Anonymous gifts recorded from a contact's page** say no name will be kept, but the gift stays linked to that contact. Choice: drop the link, or change the wording.
6. **Donated items in recognition levels.** "Donors by giving level" and the Dashboard's "Giving this year" include donors' estimated values of donated items. The chart on the Donations report uses cash only. Choice: include or leave out in all.
7. **Renaming or removing the "Volunteer" list** empties the Volunteers roster, which looks for that exact name. Choice: lock that name, or warn first.
8. **The + button on a dues line at the register** charges twice for one membership. Choice: hide it on dues lines, or leave it.

## For the combining chat

These are in other lanes' files. The patch was applied to a scratch copy: it builds, `claude.js` passes 50 of 50, and the checks below gave the results shown. If a lane already fixed one, keep theirs.

- **Receipt numbers reused (`src/HestiaApp.jsx`).** `addPayment` and `addDonation` must pass `deletedBin`. Prove: ring up a $50 gift at the register, refund it, ring up another. Before: both 2026-0001. After: 2026-0002.
- **Register badge ignores cash refunds (`src/HestiaApp.jsx` plus `src/screens/pos.jsx`).** Prove: open with $100, sell $50 cash, refund it. Before: "Drawer open · $150.00" while Start & End Day says $100. After: $100.00.
- **Amounts jump while typing (`src/screens/events.jsx`, `src/screens/grants.jsx`).** Same cause as the shop price. Prove by typing with the keyboard (Playwright `fill` doesn't show it): ticket price 12.05 became 125, grant amount 10000.00 became 100000. The two amount boxes in `src/screens/grantlib.jsx` (lines 168-169) also lose a decimal point: read in the code, not tested.
- **Dues recorded by Claude are never on "Dues to thank" and get no receipt number (`src/lib/claudetools.js`, `record_membership_payment`).** Use `A.addPayment`. The same patch marks in-kind dues non-cash and refuses a payment for a covered family member (its result would be overwritten by the family). Read in the code; the patch passes `claude.js`, but there is no test for this yet.

```diff
diff --git a/src/HestiaApp.jsx b/src/HestiaApp.jsx
index 3f70a96..38e2360 100644
--- a/src/HestiaApp.jsx
+++ b/src/HestiaApp.jsx
@@ -145,8 +145,8 @@ export default function HestiaApp() {
   const [payments, setPayments] = useState([]);
   // Central date normalization: every payment/donation stores ISO, no matter
   // which screen wrote it (POS sale/refund were still passing yearless "Aug 14").
-  const addPayment = (p) => setPayments((prev) => [withDuesReceipt({ id: "pay" + Date.now() + Math.random().toString(36).slice(2, 5), ...p, date: toISODate(p.date) || todayISO() }, prev), ...prev]);
-  const addDonation = (d) => setDonations((prev) => [{ id: "don" + Date.now() + Math.random().toString(36).slice(2, 5), receiptNo: nextReceiptNo(d.date, prev), ...d, date: toISODate(d.date) || todayISO() }, ...prev]);
+  const addPayment = (p) => setPayments((prev) => [withDuesReceipt({ id: "pay" + Date.now() + Math.random().toString(36).slice(2, 5), ...p, date: toISODate(p.date) || todayISO() }, prev, deletedBin), ...prev]);
+  const addDonation = (d) => setDonations((prev) => [{ id: "don" + Date.now() + Math.random().toString(36).slice(2, 5), receiptNo: nextReceiptNo(d.date, prev, deletedBin), ...d, date: toISODate(d.date) || todayISO() }, ...prev]);
   const [backupCfg, setBackupCfg] = useState({ enabled: true, frequency: "daily", keep: 30, lastRun: null });
   const [posSettings, setPosSettings] = useState({ taxRate: 8.25, taxDefaultOn: true });
   const [discounts, setDiscounts] = useState([
@@ -943,7 +943,7 @@ export default function HestiaApp() {
         {page === "tasks" && <Tasks T={T} tasks={tasks} setTasks={setTasks} contacts={contacts} committees={committees} mainTeamUser={mainTeamUser} goReports={() => setPage("reports")} />}
         {page === "connections" && <Connections T={T} />}
         {page === "committees" && <div data-noterm>{/* committee members are not dues-paying members */}<Committees T={T} committees={committees} setCommittees={setCommittees} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} tasks={tasks} setTasks={setTasks} calEvents={calEvents} setCalEvents={setCalEvents} mainTeamUser={mainTeamUser} letterheads={letterheads} orgInfo={orgInfo} letterLogo={letterLogo} go={(p, id) => { if (id) setSel(id); setPage(p); }} /></div>}
-        {page === "pos" && <POS T={T} stock={stock} setStock={setStock} addPayment={addPayment} addDonation={addDonation} saveContact={saveContact} recordSale={(s) => setSalesHistory((h) => [s, ...h])} salesHistory={salesHistory} till={till} setTill={setTill} sales={posSales} setSales={setPosSales} goEndOfDay={() => setPage("endofday")} contacts={contacts} discounts={discounts} posSettings={posSettings} />}
+        {page === "pos" && <POS T={T} stock={stock} setStock={setStock} addPayment={addPayment} addDonation={addDonation} saveContact={saveContact} recordSale={(s) => setSalesHistory((h) => [s, ...h])} salesHistory={salesHistory} till={till} setTill={setTill} sales={posSales} setSales={setPosSales} drawerRefunds={drawerRefunds} goEndOfDay={() => setPage("endofday")} contacts={contacts} discounts={discounts} posSettings={posSettings} />}
         {page === "catalog" && <CatalogManager T={T} stock={stock} setStock={setStock} />}
         {(page === "reports" || page.startsWith("reports-") || page === "recordsreports" || page === "financialreports" || page === "contactreports") && <ReportsCenter T={T} salesHistory={salesHistory} setSalesHistory={setSalesHistory} addPayment={addPayment} onCashRefund={till !== null ? (r) => setDrawerRefunds((prev) => [...prev, r]) : null} stock={stock} setStock={setStock} contacts={contacts} saveContact={saveContact} donations={donations} payments={payments} levels={levels} givingTiers={givingTiers} inventory={inventory} drawerHistory={drawerHistory} contactTags={contactTags} tasks={tasks} committees={committees} volHours={volHours} grants={grants} grantConfig={grantConfig} events={events} orgInfo={orgInfo} startBatchEmail={(ids, label) => { setBatchEmailIntent({ ids, label }); setPage("batchemail"); }} initialCat={page.startsWith("reports-") ? page.slice(8) : page === "financialreports" ? "financial" : page === "recordsreports" ? "pos" : page === "contactreports" ? "contact" : "contact"} />}
         {page === "giving" && <GivingPage T={T} intent={navIntent && navIntent.page === "giving" ? navIntent : null} contacts={contacts} donations={donations} setDonations={setDonations} addActivity={addActivity} payments={payments} />}
diff --git a/src/lib/claudetools.js b/src/lib/claudetools.js
index 1730ef8..556953d 100644
--- a/src/lib/claudetools.js
+++ b/src/lib/claudetools.js
@@ -402,6 +402,8 @@ const WRITES = {
     const lvl = level || c.level;
     if (!lvl) throw new Error(`${fullName(c)} has no membership level; give level.`);
     if (!(A.levels || []).some((l) => l.name === lvl)) throw new Error(`"${lvl}" isn't a membership level. Levels: ${(A.levels || []).map((l) => l.name).join(", ")}.`);
+    const primary = c.familyOf && (A.contacts || []).find((x) => x.id === c.familyOf);
+    if (primary) throw new Error(`${fullName(c)} is covered by ${fullName(primary)}'s family membership. Record it for ${fullName(primary)}, or take ${fullName(c)} off that membership first.`);
     const base = { ...c, level: lvl };
     const amt = amount != null ? Number(amount) : duesForContact(base, A.levels);
     if (!(amt > 0)) throw new Error("Give the amount paid.");
@@ -412,7 +414,7 @@ const WRITES = {
     const start = c.renews && c.renews > paid ? c.renews : paid;
     const tender = method || "Cash";
     A.saveContact({ ...base, status: "active", renews: end, terms: addTerm(c, { level: lvl, start, end, paidISO: paid, amount: amt, tender }), cardDue: true, ...(c.memberNo ? {} : { memberNo: nextMemberNo(A.contacts) }) });
-    A.S.payments((prev) => [{ id: newId("pay"), who: fullName(c), contact: c.id, what: `${lvl} membership dues`, amt, type: tender, date: paid, src: "dues", ...(checkNumber ? { checkNumber: String(checkNumber) } : {}), ...(note ? { note } : {}) }, ...(prev || [])]);
+    A.addPayment({ id: newId("pay"), who: fullName(c), contact: c.id, what: `${lvl} membership dues`, amt, type: tender, date: paid, src: "dues", ...(tender === "In-kind" ? { noncash: true } : {}), ...(checkNumber ? { checkNumber: String(checkNumber) } : {}), ...(note ? { note } : {}) });
     return { renewed: fullName(c), level: lvl, paid: money(amt), method: tender, date: paid, renewsNow: end, memberCard: "A new member card is marked to print." };
   },
   register_for_event(A, { eventId, contactId, name, count, paid }) {
diff --git a/src/screens/events.jsx b/src/screens/events.jsx
index 7088220..62945ea 100644
--- a/src/screens/events.jsx
+++ b/src/screens/events.jsx
@@ -412,7 +412,7 @@ function EventEdit({ T, init, onSave, onCancel }) {
         <div style={{ marginTop: 12 }}><Field T={T} label="Location" value={e.location} onChange={(v) => set("location", v)} placeholder="e.g. Dickinson Library, Room A" /></div>
         <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
           <Field T={T} label="Capacity (0 = unlimited)" value={String(e.capacity)} onChange={(v) => set("capacity", parseInt(v, 10) || 0)} type="number" />
-          <Field T={T} label="Ticket price ($, 0 = free)" value={String(e.ticket)} onChange={(v) => set("ticket", Number(v) || 0)} type="number" />
+          <Field T={T} label="Ticket price ($, 0 = free)" value={Number(e.ticket) || 0} onChange={(v) => set("ticket", Number(v) || 0)} type="number" />
         </div>
         {Number(e.ticket) > 0 && (
           <div style={{ marginTop: 12, padding: "12px 14px", background: T.surfaceAlt, border: `1px solid ${Number(e.ticket) > 75 && (e.fmvPerTicket === undefined || e.fmvPerTicket === "") ? T.orange : T.border}`, borderRadius: T.radiusMd }}>
diff --git a/src/screens/grants.jsx b/src/screens/grants.jsx
index 544573a..5e27231 100644
--- a/src/screens/grants.jsx
+++ b/src/screens/grants.jsx
@@ -477,7 +477,7 @@ function GrantWizard({ T, grant: g, update, boiler, cfg, onExit, onFinish }) {
       <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
         <Select T={T} label="Funder type" value={g.funderType} onChange={(v) => set("funderType", v)} options={withCurrent(C.funderTypes || [], g.funderType, "not in the list")} />
         <Select T={T} label="Stage" value={g.stage} onChange={(v) => set("stage", v)} options={withCurrent(STAGES, g.stage, "not in this grant’s stages")} />
-        <Field T={T} label="Amount requested ($)" value={String(g.amount)} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
+        <Field T={T} label="Amount requested ($)" value={Number(g.amount) || 0} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
       </div>
       <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginTop: 12 }}>
         {DL.map((d) => <Field key={d.key} T={T} label={d.label} value={(g.deadlines || {})[d.key] || ""} onChange={(v) => update({ deadlines: { ...(g.deadlines || {}), [d.key]: v } })} type="date" />)}
@@ -542,8 +542,8 @@ function GrantEdit({ T, init, cfg, onSave, onCancel }) {
           <Select T={T} label="Stage" value={g.stage} onChange={(v) => set("stage", v)} options={withCurrent((C.stages || []).map((s) => s.name), g.stage, "not in this grant’s stages")} />
         </div>
         <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
-          <Field T={T} label="Amount requested ($)" value={String(g.amount)} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
-          <Field T={T} label="Amount awarded ($)" value={String(g.amountAwarded || 0)} onChange={(v) => set("amountAwarded", Number(v) || 0)} type="number" />
+          <Field T={T} label="Amount requested ($)" value={Number(g.amount) || 0} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
+          <Field T={T} label="Amount awarded ($)" value={Number(g.amountAwarded) || 0} onChange={(v) => set("amountAwarded", Number(v) || 0)} type="number" />
         </div>
         <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
           <Field T={T} label="Funder website" value={g.website} onChange={(v) => set("website", v)} placeholder="https://" w={2} />
diff --git a/src/screens/pos.jsx b/src/screens/pos.jsx
index 2386587..8be2a4f 100644
--- a/src/screens/pos.jsx
+++ b/src/screens/pos.jsx
@@ -83,7 +83,7 @@ function EndOfDay({ T, till, setTill, sales, setSales, recordDrawerClose, drawer
   );
 }
 // ════ POINT OF SALE ════
-function POS({ T, stock, setStock, addPayment, addDonation, saveContact, recordSale, salesHistory, till, setTill, sales, setSales, goEndOfDay, contacts, discounts, posSettings }) {
+function POS({ T, stock, setStock, addPayment, addDonation, saveContact, recordSale, salesHistory, till, setTill, sales, setSales, drawerRefunds, goEndOfDay, contacts, discounts, posSettings }) {
   const [cart, setCart] = useState({});
   const [custom, setCustom] = useState({ name: "", amt: "" });
   const [shopQ, setShopQ] = useState("");      // register item search
@@ -250,7 +250,7 @@ function POS({ T, stock, setStock, addPayment, addDonation, saveContact, recordS
   // ── cash-out math ──
   const cashSales = sales.filter((s) => s.tenderId === "cash");
   const cashTaken = cashSales.reduce((a, s) => a + s.total, 0);
-  const expectedDrawer = (till || 0) + cashTaken; // change is already netted in total vs tendered; expected = opening + cash sales
+  const expectedDrawer = (till || 0) + cashTaken - (drawerRefunds || []).reduce((a, r) => a + (Number(r.amount) || 0), 0); // change is already netted in total vs tendered; expected = opening + cash sales
 
   // ── DRAWER NOT OPEN: count the cash and open the drawer right here ──
   if (till === null) {
```

- **Lifetime members in mailings and counts.** To match a7b5541, these should also leave out `isLifetime(c)`: `letters.jsx` groups `members_due` (line 544) and `lapsing`; `mailings.jsx` lines 48 and 441 and `events.jsx` line 117 (`lapsed`); `HestiaApp.jsx` `membersDue`; `claudetools.js` overview (`renewingWithin30Days`, `pastRenewalDate`, `lapsed`). "Active members" in the same mailing lists (`c.status === "active"`) misses members whose status is "lifetime"; use `(c.status === "active" || isLifetime(c)) && c.level`. Prove with a "lifetime" level member whose status is "lapsed", then "lifetime". Read in the code, not tested.
- **Thank-you badge (`HestiaApp.jsx` `ackNeeded`)** counts anonymous gifts; every other place leaves them out (`!d.anonymous && d.contact !== "Anonymous"`). Read in the code.
- `src/lib/giving.js` has two new exports (`isCashDues`, `isNoncashPay`), so `units.snapshot.json` gained 48 entries. No existing entry changed. If it conflicts, take either side and run `node dev/tests/units.mjs --update`.

## New test files

Not in `dev/run-all.sh`. Please add: `review2-lib`, `review2-gifts`, `review2-reports`, `review2-contacts`, `review2-people`, `review2-register`, `review2-membership`. `review2-kit.js` holds their shared helpers.

## Test results

Run on the final code (Linux, Chromium): every suite in `dev/run-all.sh` except the packaged-Electron smoke test, plus the new ones.

- sweep2: no problems, no runtime errors. Unit snapshot: all modules match.
- Other suites: 1,121 checks passed, 1 failed: `drawer.js`, "after a restart the drawer is still open".
- That one is unreliable, and was before this branch: run three times alone, it failed in one of three runs on this branch and in one of three on f93ba1d.
- Lint: 0 errors, the same 6 warnings. No raw escapes.

## Not covered

- Nothing was tried on Windows or in real Electron.
- Printed pages were checked as text, not on paper.
- Renaming a fund doesn't rename it on pledges (the pledge keeps the old fund name). Not fixed.
- Deleting an in-kind dues payment leaves its matching gift, which then isn't counted anywhere. Not fixed.
