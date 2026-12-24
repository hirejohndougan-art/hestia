import { Glyph } from "../ui/glyph.jsx";
import { isLifetime } from "../lib/dues.js";
import { SortTable } from "../ui/sorttable.jsx";
import { Badge, Field, Page, Panel, Stat, Select, Td, Th, Barcode } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { KV, btn, statRow, tiny, two, PRow, linkBtn, muted2, lblS } from "../ui/style.jsx";
import { money, escHtml, todayISO, fmtDate, fmtAnyDate } from "../lib/format.js";
import React, { useState } from "react";
import { appAlert, ORG_NAME, appConfirm } from "../lib/runtime.js";
import { printHTML } from "../lib/receipts.js";
import { DENOMS, TENDER_TYPES } from "../lib/giving.js";
import { RecordDonation, RecordMembership } from "./giving.jsx";
import { fullName, byLastName, findByMemberNo, nextMemberNo } from "../lib/contacts.js";
import { listName } from "../lib/tablesort.js";
import { barcodeSVG } from "../lib/print.js";
import { parseCSV, readCSVText } from "../lib/csvimport.js";
import { AttImg, storeAttachment } from "../lib/attachments.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ════ END OF DAY (open the drawer in the morning, close & count at night) ════
function EndOfDay({ T, till, setTill, sales, setSales, recordDrawerClose, drawerRefunds, setDrawerRefunds }) {
  const [tillInput, setTillInput] = useState("100.00");
  const [closing, setClosing] = useState(false);

  const cashSales = sales.filter((s) => s.tenderId === "cash");
  const cashTaken = cashSales.reduce((a, s) => a + s.total, 0);
  // cash handed back for refunds while the drawer is open (from Sales records) — it left the drawer
  const cashRefunds = (drawerRefunds || []).reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const expectedDrawer = Math.round(((till || 0) + cashTaken - cashRefunds) * 100) / 100;
  const cardTotal = sales.filter((s) => s.tenderId === "credit").reduce((a, s) => a + s.total, 0);
  const checkTotal = sales.filter((s) => s.tenderId === "check").reduce((a, s) => a + s.total, 0);
  const salesTotal = sales.reduce((a, s) => a + s.total, 0);

  // closing the drawer reuses the CashOut counting screen
  if (closing && till !== null) {
    return <CashOut T={T} till={till} expectedDrawer={expectedDrawer} cashTaken={cashTaken} cashRefunds={cashRefunds} cardTotal={cardTotal} checkTotal={checkTotal} sales={sales}
      recordDrawerClose={recordDrawerClose} back={() => setClosing(false)}
      onClosed={() => { setTill(null); setSales([]); if (setDrawerRefunds) setDrawerRefunds([]); setClosing(false); }} />;
  }

  // ── drawer closed: open it ──
  if (till === null) {
    return (
      <Page T={T} title="Start & End Day" help={HELP.endofday} sub="Open the cash drawer to start selling, and close it out to count cash at the end of the day.">
        <Panel T={T} title="Open the drawer">
          <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 14px", maxWidth: 520 }}>Enter the starting cash in the till. Hestia uses this to tell you how much should be in the drawer when you close out.</p>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", maxWidth: 360 }}>
            <Field T={T} label="Opening till amount" value={tillInput} onChange={setTillInput} type="number" />
            <button onClick={() => setTill(Number(tillInput) || 0)} style={btn(T)}>Open drawer</button>
          </div>
          <p style={tiny(T)}>A common starting till is $100 to $150 in small bills and coins for making change. Once open, ring up sales on the Point of Sale page.</p>
        </Panel>
      </Page>
    );
  }

  // ── drawer open: show the day so far + close button ──
  return (
    <Page T={T} title="Start & End Day" help={HELP.endofday} sub="The drawer is open. Ring up sales on Point of Sale; come back here to close out and count."
      action={<Badge T={T} tone={T.green}>Drawer open · {money(expectedDrawer)}</Badge>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={money(till)} l="Opening till" />
        <Stat T={T} n={sales.length} l="Sales today" />
        <Stat T={T} n={money(salesTotal)} l="Total sales" />
        <Stat T={T} n={money(expectedDrawer)} l="Expected in drawer" />
      </div>
      <div className="two-col" style={two}>
        <Panel T={T} title="Today so far">
          <KV T={T} k="Opening till" v={money(till)} />
          <KV T={T} k="Cash sales" v={money(cashTaken)} />
          {cashRefunds > 0 && <KV T={T} k={`Cash refunds (${(drawerRefunds || []).length})`} v={"−" + money(cashRefunds)} />}
          <KV T={T} k="Card sales" v={money(cardTotal)} />
          <KV T={T} k="Check sales" v={money(checkTotal)} />
          <KV T={T} k="Expected in drawer (cash)" v={money(expectedDrawer)} />
          <p style={tiny(T)}>Expected drawer is the opening till plus cash sales, less cash refunds given while it's open. Card and check totals don't sit in the drawer; they're shown so your close-out report is complete.</p>
        </Panel>
        <Panel T={T} title="Close the drawer">
          <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.6, margin: "0 0 14px" }}>At the end of the day, count the cash in the drawer and record it. Hestia compares your count against what's expected and saves an over/short record to the cash drawer history.</p>
          {sales.length === 0 && <p style={{ fontSize: 14, color: T.textDim, margin: "0 0 12px" }}>No sales recorded yet today, but you can still close out.</p>}
          <button onClick={() => setClosing(true)} style={btn(T)}>Count & close drawer</button>
        </Panel>
      </div>
    </Page>
  );
}
// ════ POINT OF SALE ════
function POS({ T, stock, setStock, addPayment, addDonation, saveContact, recordSale, salesHistory, till, setTill, sales, setSales, drawerRefunds, goEndOfDay, contacts, discounts, posSettings }) {
  const [cart, setCart] = useState({});
  const [custom, setCustom] = useState({ name: "", amt: "" });
  const [shopQ, setShopQ] = useState("");      // register item search
  const [shopPage, setShopPage] = useState(0); // register item pagination
  const [stage, setStage] = useState("sale");
  const [tender, setTender] = useState("cash");
  const [tendered, setTendered] = useState("");
  const [ref, setRef] = useState("");
  const [done, setDone] = useState(null);
  const [openCount, setOpenCount] = useState({}); // denomination counts for opening the drawer
  const [openManual, setOpenManual] = useState(""); // manual opening amount (alternative to counting)
  const [memberId, setMemberId] = useState("");     // optional member attached to the sale
  const [memberScan, setMemberScan] = useState(""); // member number typed or scanned from a card
  const [discountId, setDiscountId] = useState(""); // optional applied discount
  const [taxOn, setTaxOn] = useState(posSettings?.taxDefaultOn ?? true); // per-sale tax toggle
  const [regModal, setRegModal] = useState(null); // "membership" | "donation" | null — tab-launched windows
  const [cashier, setCashier] = useState(""); // who is ringing up sales this session

  const taxRate = (posSettings?.taxRate ?? 8.25) / 100;
  const lines = Object.entries(cart).map(([id, l]) => ({ ...l, id, ext: l.price * l.qty }));
  const itemCount = lines.reduce((a, l) => a + l.qty, 0); // running count of items being purchased
  const subtotal = lines.reduce((a, l) => a + l.ext, 0);
  // Membership dues and donations rung up here aren't shop sales: a shop discount doesn't
  // reduce them (a "Member 10%" discount used to take 10% off a donation), they're never
  // taxed, and when the sale completes they're recorded as dues and gifts, not shop income.
  const shopLines = lines.filter((l) => l.kind !== "nonsale");
  const shopSub = shopLines.reduce((a, l) => a + l.ext, 0);
  const otherSub = subtotal - shopSub;
  const disc = (discounts || []).find((d) => d.id === discountId) || null;
  const discountAmt = !disc ? 0 : Math.round((disc.kind === "fixed" ? Math.min(disc.amount, shopSub) : shopSub * (disc.amount / 100)) * 100) / 100;
  const shopAfterDisc = Math.max(0, shopSub - discountAmt);
  // tax-exempt items: only the non-exempt portion of the (discounted) shop subtotal is taxed
  const exemptSub = shopLines.filter((l) => l.taxExempt).reduce((a, l) => a + l.ext, 0);
  const taxableShare = shopSub > 0 ? (shopSub - exemptSub) / shopSub : 0; // discount spread proportionally
  const taxBase = Math.max(0, shopAfterDisc * taxableShare);
  const tax = taxOn ? Math.round(taxBase * taxRate * 100) / 100 : 0;
  const total = Math.round((shopAfterDisc + tax + otherSub) * 100) / 100;
  const member = (contacts || []).find((c) => c.id === memberId) || null;
  const tt = TENDER_TYPES.find((x) => x.id === tender);
  // compare in whole cents so exact change isn't seen as a penny short (float rounding)
  const tenderedCents = Math.round((Number(tendered) || 0) * 100);
  const totalCents = Math.round(total * 100);
  const change = tt?.builtin && tendered !== "" ? (tenderedCents - totalCents) / 100 : 0;
  const needsRef = !tt.builtin;

  // Never sell more than are on hand (items with no stock count are untracked).
  const onHand = (pid) => { const p = (stock || []).find((x) => x.id === pid); return p && typeof p.stock === "number" ? p.stock : Infinity; };
  const addProduct = (p) => {
    const have = (cart[p.id]?.qty || 0);
    if (have + 1 > onHand(p.id)) { setScanMsg({ ok: false, text: `Only ${onHand(p.id)} of ${p.name} in stock` }); return; }
    setCart((c) => ({ ...c, [p.id]: { name: p.name, price: p.price, qty: (c[p.id]?.qty || 0) + 1, taxExempt: !!p.taxExempt, productId: p.id } }));
  };
  // add an arbitrary priced line (used by the Membership/Donation tabs)
  // dues/donations: never sales-taxed. `meta` says what it is ({ kind: "dues" | "donation", ... });
  // `meta.apply` (membership bookkeeping) and the gift record run only when the sale completes.
  const addLine = ({ name, price, meta }) => { const id = "ln" + Date.now() + Math.random().toString(36).slice(2, 5); setCart((c) => ({ ...c, [id]: { name, price: Number(price) || 0, qty: 1, taxExempt: true, kind: "nonsale", meta: meta || null } })); };

  // ── barcode scanner support ──
  // A USB scanner types the code fast and presses Enter. We buffer rapid
  // keystrokes and, on Enter, match the buffer to an item code and add one.
  // Slow typing (a human in the search box) is ignored, so it never interferes.
  const [scanMsg, setScanMsg] = useState(null); // { ok, text } feedback flash
  const scanBuf = React.useRef({ str: "", last: 0 });
  React.useEffect(() => {
    if (till === null || stage !== "sale") return; // only listen while the register is ready to sell
    const onKey = (e) => {
      // ignore typing in real inputs (search, custom amount, etc.)
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const now = Date.now();
      const b = scanBuf.current;
      if (now - b.last > 120) b.str = ""; // gap too long → new entry (not part of a scan burst)
      b.last = now;
      if (e.key === "Enter") {
        const code = b.str.trim();
        b.str = "";
        if (!code) return;
        const p = stock.find((x) => (x.code || "").toLowerCase() === code.toLowerCase());
        if (p && p.stock !== 0) {
          addProduct(p);
          setScanMsg({ ok: true, text: `Added ${p.name}` });
        } else if (p && p.stock === 0) {
          setScanMsg({ ok: false, text: `${p.name} is out of stock` });
        } else {
          setScanMsg({ ok: false, text: `No item with code ${code}` });
        }
        e.preventDefault();
      } else if (e.key.length === 1) {
        b.str += e.key; // build up the scanned code
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [till, stage, stock]);
  // auto-dismiss the scan flash
  React.useEffect(() => {
    if (!scanMsg) return;
    const t = setTimeout(() => setScanMsg(null), 2200);
    return () => clearTimeout(t);
  }, [scanMsg]);
  const addCustom = () => {
    if (!(Number(custom.amt) > 0)) { setScanMsg({ ok: false, text: "Enter an amount greater than $0" }); return; }
    const id = "custom" + Date.now();
    setCart((c) => ({ ...c, [id]: { name: custom.name || "Custom amount", price: Number(custom.amt), qty: 1 } }));
    setCustom({ name: "", amt: "" });
  };
  const dec = (id) => { const q = (cart[id]?.qty || 0) - 1; const n = { ...cart }; q <= 0 ? delete n[id] : (n[id] = { ...n[id], qty: q }); setCart(n); };
  const canTender = lines.length > 0 && (tt.builtin ? tenderedCents >= totalCents : !needsRef || ref.trim());

  const complete = () => {
    const now = new Date();
    // Number from ALL past sales, not just this drawer session — sessions used to
    // restart at S0043, giving many sales the same number (and refunding one
    // marked them all refunded).
    const nextSaleNum = [...(sales || []), ...(salesHistory || [])].reduce((max, s) => { const n = parseInt(String(s.id || "").replace(/\D/g, ""), 10); return Number.isFinite(n) && n > max ? n : max; }, 42) + 1;
    const plainLines = lines.map(({ meta, ...l }) => meta ? { ...l, lineKind: meta.kind, contactId: meta.contactId || meta.donation?.contactId || undefined, level: meta.level, fund: meta.donation?.fund } : l);
    const sale = { id: "S" + String(nextSaleNum).padStart(4, "0"), lines: plainLines, subtotal, discountName: disc ? disc.name : "", discountAmt, taxed: taxOn, member: member ? fullName(member) : "", memberId: memberId || "", cashier: cashier || "", tax, total, tender: tt.label, tenderId: tender, ref: needsRef ? ref : "", cash: tt.builtin ? Number(tendered) : 0, change: tt.builtin ? change : 0, time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), iso: now.toISOString(), dateStr: now.toLocaleDateString() };
    setSales([sale, ...sales]); setDone(sale); setStage("done");
    if (recordSale) recordSale(sale); // persist to historical Records
    // Take sold items out of stock (sales never reduced stock before 0.9.90; refunds added it back).
    if (setStock) setStock((st) => st.map((p) => { const sold = lines.filter((l) => (l.productId || l.id) === p.id).reduce((a, l) => a + l.qty, 0); return sold && typeof p.stock === "number" ? { ...p, stock: Math.max(0, p.stock - sold) } : p; }));
    // Income by kind (before 0.9.91 the whole total was one "Shop sale" payment, so register
    // dues and gifts showed as shop sales and dues never reached Membership's dues revenue).
    const shopAmt = Math.round((total - otherSub) * 100) / 100;
    if (addPayment && shopAmt !== 0) addPayment({ who: member ? fullName(member) : "Walk-in", what: `Shop sale ${sale.id}`, amt: shopAmt, type: tt.label, ref: needsRef ? ref : "", date: todayISO(), src: "sale", saleId: sale.id });
    // Two new members in one sale were each given the next free member number when their line was
    // added, so both got the same one (and one card scanned as the other person).
    const known = (contacts || []).slice();
    const ownNumber = (c) => {
      const clash = c.memberNo && known.some((x) => x.id !== c.id && String(x.memberNo || "").trim() === String(c.memberNo).trim());
      // and the membership's history says how this sale was paid (it always said Cash)
      const newest = (c.terms || []).length - 1; const was = (contacts || []).find((x) => x.id === c.id);
      const terms = newest >= 0 && (c.terms || []).length > (((was || {}).terms) || []).length ? c.terms.map((t, i) => i === newest ? { ...t, tender: tt.label } : t) : c.terms;
      const next = { ...c, ...(terms ? { terms } : {}), ...(clash ? { memberNo: nextMemberNo(known) } : {}) };
      known.push(next); return next;
    };
    lines.filter((l) => l.kind === "nonsale").forEach((l) => {
      const m = l.meta || {};
      if (m.kind === "dues") {
        if (m.apply) m.apply(ownNumber);
        if (addPayment) addPayment({ who: m.payerName || m.who || (member ? fullName(member) : "Walk-in"), contact: m.payerId || m.contactId || undefined, forContact: m.payerId ? m.contactId : undefined, what: `${m.level || ""} membership dues${m.payerId ? " (gift for " + (m.who || "") + ")" : ""}`.trim(), amt: l.ext, type: tt.label, ref: needsRef ? ref : "", date: todayISO(), src: "dues", saleId: sale.id });
      } else if (m.kind === "donation" && m.donation) {
        if (addDonation) addDonation({ ...m.donation, amount: l.ext, method: tt.label, ...(needsRef && ref.trim() ? (tender === "check" ? { checkNumber: ref.trim() } : { ref: ref.trim() }) : {}), date: todayISO(), saleId: sale.id });
      } else if (addPayment) {
        // an older/unknown non-sale line: keep it out of shop sales
        addPayment({ who: member ? fullName(member) : "Walk-in", what: `${l.name} (sale ${sale.id})`, amt: l.ext, type: tt.label, ref: needsRef ? ref : "", date: todayISO(), src: "other", saleId: sale.id });
      }
    });
  };
  const reset = () => { setCart({}); setTendered(""); setRef(""); setTender("cash"); setStage("sale"); setDone(null); setMemberId(""); setDiscountId(""); setTaxOn(posSettings?.taxDefaultOn ?? true); };

  const printReceipt = (s) => printHTML(`Receipt ${s.id}`, `
    <h1>Receipt</h1><div class="sub">${s.id} · ${s.dateStr || new Date().toLocaleDateString()} ${s.time}</div>
    <table><tbody>${(s.lines || []).map(l => `<tr><td>${l.qty}× ${escHtml(l.name)}</td><td style="text-align:right">${money(l.ext)}</td></tr>`).join("")}</tbody></table>
    <div class="row"><span class="k">Subtotal</span><span>${money(s.subtotal)}</span></div>
    ${s.discountAmt ? `<div class="row"><span class="k">Discount${s.discountName ? " (" + s.discountName + ")" : ""}</span><span>−${money(s.discountAmt)}</span></div>` : ""}
    ${s.taxed ? `<div class="row"><span class="k">Tax</span><span>${money(s.tax)}</span></div>` : `<div class="row"><span class="k">Tax</span><span>Exempt</span></div>`}
    <div class="row tot"><span>Total</span><span>${money(s.total)}</span></div>
    ${s.member ? `<div class="row"><span class="k">Member</span><span>${escHtml(s.member)}</span></div>` : ""}
    <div class="row"><span class="k">Paid by</span><span>${escHtml(s.tender)}${s.ref ? " · ref " + escHtml(s.ref) : ""}</span></div>
    ${s.tenderId === "cash" ? `<div class="row"><span class="k">Tendered</span><span>${money(s.cash)}</span></div><div class="row"><span class="k">Change</span><span>${money(s.change)}</span></div>` : ""}
    <p style="text-align:center;color:#64748b;margin-top:24px">Thank you for supporting ${escHtml(ORG_NAME || "us")}.</p>`);

  // ── cash-out math ──
  const cashSales = sales.filter((s) => s.tenderId === "cash");
  const cashTaken = cashSales.reduce((a, s) => a + s.total, 0);
  const cashBack = (drawerRefunds || []).reduce((a, r) => a + (Number(r.amount) || 0), 0); // cash refunds, as Start & End Day counts them
  const expectedDrawer = Math.round(((till || 0) + cashTaken - cashBack) * 100) / 100; // change is already netted in total vs tendered; expected = opening + cash sales - cash refunds

  // ── DRAWER NOT OPEN: count the cash and open the drawer right here ──
  if (till === null) {
    const countTotal = DENOMS.reduce((a, d) => a + d.v * (Number(openCount[d.id]) || 0), 0);
    const usingCount = Object.values(openCount).some((n) => Number(n) > 0);
    const openingAmount = usingCount ? countTotal : (Number(openManual) || 0);
    const open = () => { setTill(Math.round(openingAmount * 100) / 100); setOpenCount({}); setOpenManual(""); };
    return (
      <Page T={T} title="Register" help={HELP.pos} sub="Open the cash drawer to start ringing up sales.">
        <div className="two-col" style={two}>
          <Panel T={T} title="Count the drawer">
            <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Count what's in the till and enter how many of each. Hestia adds it up for you. Or skip this and type the total on the right.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {DENOMS.map((d) => (
                <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 48, fontSize: 14, fontWeight: 700, color: T.text }}>{d.label}</span>
                  <span style={{ color: T.textDim, fontSize: 14 }}>×</span>
                  <input type="number" min="0" value={openCount[d.id] || ""} onChange={(e) => setOpenCount({ ...openCount, [d.id]: e.target.value })} placeholder="0"
                    style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 14.5, color: T.text, outline: "none" }} />
                  <span style={{ marginLeft: "auto", fontSize: 14, color: T.textMuted, fontFamily: T.fontDisplay, fontWeight: 700 }}>{money(d.v * (Number(openCount[d.id]) || 0))}</span>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", borderTop: `1px solid ${T.border}`, marginTop: 12, paddingTop: 12 }}>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700 }}>Counted total</span>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>{money(countTotal)}</span>
            </div>
          </Panel>
          <Panel T={T} title="Open the drawer">
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Starting amount in the drawer</label>
            <div style={{ display: "flex", alignItems: "center", border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, background: T.bg, padding: "0 13px", marginBottom: 6 }}>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 20, color: T.textMuted }}>$</span>
              <input data-plain type="number" value={usingCount ? countTotal.toFixed(2) : openManual} onChange={(e) => { setOpenManual(e.target.value); setOpenCount({}); }} placeholder="0.00"
                style={{ flex: 1, border: "none", background: "none", padding: "12px 7px", fontSize: 20, fontFamily: T.fontDisplay, fontWeight: 800, color: T.text, outline: "none", width: "100%" }} />
            </div>
            <p style={tiny(T)}>{usingCount ? "Using your counted total from the left. Edit a count to change it, or clear the counts to type an amount instead." : "Type the starting cash, or count it bill-by-bill on the left and it fills in here."}</p>
            <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "11px 13px", margin: "8px 0 14px", fontSize: 14, color: T.textMuted, lineHeight: 1.5 }}>A common starting till is $100 to $150 in small bills and coins for making change. Hestia uses this opening amount to tell you how much should be in the drawer at close.</div>
            <button onClick={open} disabled={openingAmount <= 0} style={{ ...btn(T), width: "100%", opacity: openingAmount > 0 ? 1 : 0.5 }}>Open drawer with {money(openingAmount)}</button>
          </Panel>
        </div>
      </Page>
    );
  }

  // ── REGISTER ──
  return (
    <Page T={T} title="Register" help={HELP.pos} sub="Gift-shop register. Cash math built in, card and check recorded by reference."
      action={<>
        <Badge T={T} tone={T.green}>Drawer open · {money(expectedDrawer)}</Badge>
        <button onClick={goEndOfDay} style={{ ...btn(T, "secondary"), whiteSpace: "nowrap" }}>Start &amp; End Day</button>
      </>}>
      {regModal === "membership" && <RecordMembership T={T} contacts={contacts} saveContact={saveContact} addDonation={addDonation} onAddToSale={addLine} onClose={() => setRegModal(null)} />}
      {regModal === "donation" && <RecordDonation T={T} contacts={contacts} onSave={(d) => addDonation && addDonation(d)} onAddToSale={addLine} onClose={() => setRegModal(null)} />}
      <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 16 }}>
        <div>
          {(() => {
            const PER = 12;
            const filtered = stock.filter((p) => !shopQ || p.name.toLowerCase().includes(shopQ.toLowerCase()) || (p.code || "").toLowerCase().includes(shopQ.toLowerCase()) || (p.cat || "").toLowerCase().includes(shopQ.toLowerCase()));
            const pageCount = Math.max(1, Math.ceil(filtered.length / PER));
            const page = Math.min(shopPage, pageCount - 1);
            const shown = filtered.slice(page * PER, page * PER + PER);
            return (
              <Panel T={T} title="Shop items" pad={14} head={<span style={{ fontSize: 14, color: T.textMuted }}>{filtered.length} item{filtered.length === 1 ? "" : "s"}</span>}>
                <div style={{ display: "flex", gap: 6, marginBottom: 12, borderBottom: `1px solid ${T.border}`, paddingBottom: 12 }}>
                  <button style={{ ...btn(T, "primary", "sm"), flex: 1 }}>Catalog</button>
                  <button onClick={() => setRegModal("membership")} style={{ ...btn(T, "secondary", "sm"), flex: 1 }}>Membership</button>
                  <button onClick={() => setRegModal("donation")} style={{ ...btn(T, "secondary", "sm"), flex: 1 }}>Donation</button>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <input value={shopQ} onChange={(e) => { setShopQ(e.target.value); setShopPage(0); }} placeholder="Search items by name, code, or category…"
                    style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 13px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, color: T.textDim, marginTop: 7 }}><span style={{ fontSize: 14 }}><Glyph e="📷" size={20} /></span>Scanner ready — scan a barcode to add the item automatically.</div>
                </div>
                {filtered.length === 0 ? (
                  <div style={{ color: T.textDim, fontSize: 14, textAlign: "center", padding: "30px 0" }}>{stock.length === 0 ? "No items in the catalog yet. Add them under Shop Catalog." : "No items match your search."}</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {shown.map((p) => {
                      const low = p.stock <= 3;
                      return (
                        <button key={p.id} disabled={p.stock === 0} onClick={() => addProduct(p)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", opacity: p.stock === 0 ? 0.5 : 1, cursor: p.stock === 0 ? "not-allowed" : "pointer", width: "100%" }}>
                          {(p.photo || p.photoFile) ? <AttImg file={p.photoFile} inline={p.photo} style={{ width: 40, height: 40, borderRadius: T.radiusSm, objectFit: "cover", flexShrink: 0 }} />
                            : <div style={{ width: 40, height: 40, borderRadius: T.radiusSm, background: T.surfaceAlt, display: "grid", placeItems: "center", fontSize: 16, flexShrink: 0, color: T.textDim }}><Glyph e="🏷️" size={20} /></div>}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 14.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
                            <div style={{ fontSize: 14, color: T.textDim }}>{p.code}{low && p.stock > 0 ? ` · ${p.stock} left` : ""}{p.stock === 0 ? " · out of stock" : ""}</div>
                          </div>
                          <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 800 }}>{money(p.price)}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
                {pageCount > 1 && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 14 }}>
                    <button onClick={() => setShopPage(Math.max(0, page - 1))} disabled={page === 0} style={{ ...btn(T, "secondary", "sm"), opacity: page === 0 ? 0.4 : 1 }}>‹ Prev</button>
                    <span style={{ fontSize: 14, color: T.textMuted }}>Page {page + 1} of {pageCount}</span>
                    <button onClick={() => setShopPage(Math.min(pageCount - 1, page + 1))} disabled={page >= pageCount - 1} style={{ ...btn(T, "secondary", "sm"), opacity: page >= pageCount - 1 ? 0.4 : 1 }}>Next ›</button>
                  </div>
                )}
              </Panel>
            );
          })()}
        </div>

        <div style={{ height: "fit-content", position: "sticky", top: 20 }}>
          {stage === "sale" && (
            <Panel T={T} title="Custom amount" pad={14}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <Field T={T} label="Description (optional)" value={custom.name} onChange={(v) => setCustom({ ...custom, name: v })} placeholder="Special item, not in catalog…" w={2} />
                <Field T={T} label="Amount" value={custom.amt} onChange={(v) => setCustom({ ...custom, amt: v })} placeholder="0.00" type="number" w={1} />
                <button onClick={addCustom} style={btn(T)}>Add</button>
              </div>
              <p style={tiny(T)}>For a shop item that isn't in the catalog. Membership dues go under Memberships and donations under Donors & Giving, so they're tracked properly.</p>
            </Panel>
          )}
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 18, boxShadow: T.shadow }}>
          {stage === "sale" && (<>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700 }}>Current sale {itemCount > 0 && <span style={{ fontSize: 14, color: T.textMuted, fontWeight: 600 }}>· {itemCount} item{itemCount === 1 ? "" : "s"}</span>}</span>
              {lines.length > 0 && <button onClick={() => setCart({})} style={linkBtn(T)}>clear</button>}
            </div>
            {scanMsg && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: scanMsg.ok ? T.green + "1a" : T.red + "1a", border: `1px solid ${scanMsg.ok ? T.green : T.red}55`, color: scanMsg.ok ? T.green : T.red, borderRadius: T.radiusMd, padding: "8px 11px", fontSize: 14, fontWeight: 600, marginBottom: 10 }}>
                <span style={{ fontSize: 15 }}>{scanMsg.ok ? "✓" : "⚠"}</span>{scanMsg.text}
              </div>
            )}
            <div style={{ maxHeight: 320, overflowY: "auto", marginBottom: 8, marginRight: -4, paddingRight: 4 }}>
              {lines.length === 0 && <div style={{ color: T.textDim, fontSize: 14, textAlign: "center", padding: "30px 0" }}>Tap a product or add a custom amount.</div>}
              {lines.map((l) => (
                <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.name}</div><div style={muted2(T)}>{money(l.price)} × {l.qty}</div></div>
                  <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                    <button onClick={() => dec(l.id)} style={{ width: 22, height: 22, borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, fontSize: 15, lineHeight: 1 }}>–</button>
                    <span style={{ width: 16, textAlign: "center", fontSize: 14, fontWeight: 700 }}>{l.qty}</span>
                    <button onClick={() => { if (l.productId && l.qty + 1 > onHand(l.productId)) { setScanMsg({ ok: false, text: `Only ${onHand(l.productId)} of ${l.name} in stock` }); return; } setCart((c) => ({ ...c, [l.id]: { ...c[l.id], qty: c[l.id].qty + 1 } })); }} style={{ width: 22, height: 22, borderRadius: T.radiusSm, border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, fontSize: 15, lineHeight: 1 }}>+</button>
                  </div>
                  <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 800, width: 56, textAlign: "right" }}>{money(l.ext)}</div>
                </div>
              ))}
            </div>
            {/* member, discount, and tax controls */}
            <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              <div>
                <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Cashier (optional)</label>
                <input value={cashier} onChange={(e) => setCashier(e.target.value)} placeholder="Who's ringing up?" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Member (optional)</label>
                <input aria-label="Member number or scan" value={memberScan} placeholder="Member # or scan card, then Enter" onChange={(e) => setMemberScan(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { const hit = findByMemberNo(contacts, memberScan); if (hit) { setMemberId(hit.id); setMemberScan(""); } else if (memberScan.trim()) appAlert(`No member has number ${memberScan.trim()}.`); } }}
                  style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 14, color: T.text, outline: "none", marginBottom: 6 }} />
                <select value={memberId} onChange={(e) => setMemberId(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14, color: T.text, outline: "none" }}>
                  <option value="">Walk-in (no member)</option>
                  {(contacts || []).filter((c) => (c.level || (c.tags && c.tags.includes("Member"))) && !c.deceased).sort(byLastName).map((c) => <option key={c.id} value={c.id}>{listName(c)}</option>)}
                </select>
                {(() => {
                  // Suggest the member discount when a current member is attached; never apply it on its own.
                  const m = memberId && (contacts || []).find((c) => c.id === memberId);
                  if (!m) return null;
                  const current = m.status === "active" || isLifetime(m);
                  const md = (discounts || []).find((d) => /member/i.test(d.name || ""));
                  if (!current) return <div style={{ fontSize: 14, color: T.orange, marginTop: 5 }}>Membership is {m.status || "not current"}{m.renews ? ` (renewal date ${fmtAnyDate(m.renews)})` : ""} {"\u2014"} member pricing doesn{"\u2019"}t apply until they renew.</div>;
                  if (!md || discountId || !(shopSub > 0)) return null;
                  return <button onClick={() => setDiscountId(md.id)} style={{ ...btn(T, "secondary", "sm"), marginTop: 6, width: "100%" }}>Current member {"\u2014"} apply {"\u201c"}{md.name}{"\u201d"}</button>;
                })()}
              </div>
              <div>
                <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Discount</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <select value={discountId} onChange={(e) => setDiscountId(e.target.value)} style={{ flex: 1, border: `1px solid ${disc ? T.accent : T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14, color: T.text, outline: "none" }}>
                    <option value="">No discount</option>
                    {(discounts || []).map((d) => <option key={d.id} value={d.id}>{d.name} ({d.kind === "fixed" ? money(d.amount) : d.amount + "%"})</option>)}
                  </select>
                  {disc && <button onClick={() => setDiscountId("")} title="Remove discount" style={{ border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.red, borderRadius: T.radiusSm, padding: "0 11px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Remove</button>}
                </div>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 14, color: T.text }}>
                <input type="checkbox" checked={taxOn} onChange={(e) => setTaxOn(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                Apply sales tax ({(taxRate * 100).toFixed(2).replace(/\.?0+$/, "")}%){!taxOn && <span style={{ color: T.orange, fontWeight: 600 }}>· tax off</span>}
              </label>
            </div>
            <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10, marginTop: 8 }}>
              <PRow T={T} l="Subtotal" v={money(subtotal)} />
              {disc && <PRow T={T} l={`Discount (${disc.name})`} v={`−${money(discountAmt)}`} />}
              <PRow T={T} l={taxOn ? `Tax (${(taxRate * 100).toFixed(2).replace(/\.?0+$/, "")}%)` : "Tax (off)"} v={taxOn ? money(tax) : "—"} />
              <PRow T={T} l="Total" v={money(total)} big />
            </div>
            <button disabled={!lines.length} onClick={() => setStage("tender")} style={{ marginTop: 12, width: "100%", background: lines.length ? T.accentFill : T.surfaceAlt, color: lines.length ? "#fff" : T.textDim, border: "none", padding: "13px", borderRadius: T.radiusMd, fontSize: 15, fontWeight: 700 }}>Take payment · {money(total)}</button>
          </>)}
          {stage === "tender" && (<>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Payment<button onClick={() => setStage("sale")} style={linkBtn(T)}>back</button></div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 32, fontWeight: 800, textAlign: "center", margin: "4px 0 14px" }}>{money(total)}</div>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 500, display: "block", marginBottom: 6 }}>How did they pay?</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7, marginBottom: 14 }}>
              {TENDER_TYPES.map((x) => <button key={x.id} onClick={() => { setTender(x.id); setTendered(""); setRef(""); }} style={{ border: `1px solid ${tender === x.id ? T.accent : T.border}`, background: tender === x.id ? T.accentSoft : T.surfaceAlt, color: tender === x.id ? T.accent : T.text, padding: "10px 6px", borderRadius: T.radiusMd, fontSize: 14, fontWeight: 600 }}>{x.label}</button>)}
            </div>
            {tt.builtin ? (<>
              <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 500, display: "block", marginBottom: 6 }}>Cash tendered</label>
              <div style={{ display: "flex", alignItems: "center", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "0 13px" }}>
                <span style={{ fontFamily: T.fontDisplay, fontSize: 20, color: T.textMuted }}>$</span>
                <input autoFocus type="number" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder="0.00" style={{ flex: 1, border: "none", background: "none", padding: "12px 7px", fontSize: 20, fontFamily: T.fontDisplay, fontWeight: 800, color: T.text, outline: "none", width: "100%" }} />
              </div>
              {tendered !== "" && <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, textAlign: "center", marginTop: 12, color: change < 0 ? T.red : T.green }}>{change < 0 ? `${money(Math.abs(change))} short` : `Change due ${money(change)}`}</div>}
            </>) : (<>
              <div style={{ fontSize: 14, color: T.textMuted, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", lineHeight: 1.45, marginBottom: 12 }}>Run the {tt.label.toLowerCase()} on your own device, then record it here. Hestia logs the sale, it does not process the payment.</div>
              <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 500, display: "block", marginBottom: 6 }}>{tender === "check" ? "Check number" : "Reference number (optional)"}</label>
              <input autoFocus value={ref} onChange={(e) => setRef(e.target.value)} placeholder={tender === "check" ? "Check no." : "Last 4, auth code…"} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 13px", fontSize: 15, color: T.text, outline: "none" }} />
            </>)}
            <button disabled={!canTender} onClick={complete} style={{ marginTop: 12, width: "100%", background: canTender ? T.accentFill : T.surfaceAlt, color: canTender ? "#fff" : T.textDim, border: "none", padding: "13px", borderRadius: T.radiusMd, fontSize: 15, fontWeight: 700 }}>Record sale</button>
          </>)}
          {stage === "done" && done && (
            <div style={{ textAlign: "center", paddingTop: 6 }}>
              <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 10px" }}>✓</div>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Sale recorded</div><div style={muted2(T)}>{done.id}</div>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 30, fontWeight: 800, margin: "14px 0 4px" }}>{money(done.total)}</div>
              <div style={muted2(T)}>{done.tender}{done.ref && ` · ref ${done.ref}`}</div>
              {done.tenderId === "cash" && <div style={{ color: T.green, fontSize: 14, marginTop: 4 }}>Change given {money(done.change)}</div>}
              <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
                <button onClick={() => printReceipt(done)} style={{ ...btn(T, "secondary"), flex: 1 }}>Print receipt</button>
                <button onClick={reset} style={{ ...btn(T), flex: 1 }}>New sale</button>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </Page>
  );
}
function SalesRecords({ T, salesHistory, onRefund, tabs, embedded }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null);
  const [refunding, setRefunding] = useState(null); // sale being refunded (modal)
  const [showAdv, setShowAdv] = useState(false);
  const [fFrom, setFFrom] = useState("");       // date from (yyyy-mm-dd)
  const [fTo, setFTo] = useState("");           // date to
  const [fTender, setFTender] = useState("");   // payment type
  const [fMin, setFMin] = useState("");         // min total
  const [fMax, setFMax] = useState("");         // max total
  const [fItem, setFItem] = useState("");       // item name contains
  const [fMember, setFMember] = useState("");   // member name contains
  const hist = salesHistory || [];
  const clearAdv = () => { setFFrom(""); setFTo(""); setFTender(""); setFMin(""); setFMax(""); setFItem(""); setFMember(""); };
  const advActive = fFrom || fTo || fTender || fMin || fMax || fItem || fMember;

  const reprint = (s) => printHTML(`Receipt ${s.id}`, `
    <h1>Receipt</h1><div class="sub">${s.id} · ${s.dateStr || ""} ${s.time || ""}</div>
    <table><tbody>${(s.lines || []).map(l => `<tr><td>${l.qty}× ${escHtml(l.name)}</td><td style="text-align:right">${money(l.ext)}</td></tr>`).join("")}</tbody></table>
    <div class="row"><span class="k">Subtotal</span><span>${money(s.subtotal)}</span></div>
    ${s.discountAmt ? `<div class="row"><span class="k">Discount${s.discountName ? " (" + escHtml(s.discountName) + ")" : ""}</span><span>−${money(s.discountAmt)}</span></div>` : ""}
    <div class="row"><span class="k">Tax</span><span>${s.taxed === false ? "Exempt" : money(s.tax)}</span></div>
    <div class="row tot"><span>Total</span><span>${money(s.total)}</span></div>
    <div class="row"><span class="k">Paid by</span><span>${escHtml(s.tender)}${s.ref ? " · ref " + escHtml(s.ref) : ""}</span></div>
    ${s.refunded ? `<p style="text-align:center;color:#dc2626;font-weight:700">REFUNDED${s.refundReason ? " — " + escHtml(s.refundReason) : ""}</p>` : ""}
    ${s.tenderId === "cash" ? `<div class="row"><span class="k">Tendered</span><span>${money(s.cash)}</span></div><div class="row"><span class="k">Change</span><span>${money(s.change)}</span></div>` : ""}
    <p style="text-align:center;color:#64748b;margin-top:24px">Thank you for supporting ${escHtml(ORG_NAME || "us")}.</p>`);

  const matches = (s) => {
    // quick search box
    if (q) {
      const query = q.toLowerCase().trim();
      const idNorm = (s.id || "").toLowerCase().replace(/^s0*/, "");
      const qNorm = query.replace(/^s0*/, "").replace(/^0+/, "");
      const hay = `${s.id} ${s.dateStr || ""} ${s.tender || ""} ${s.ref || ""} ${s.member || ""} ${(s.lines || []).map((l) => l.name).join(" ")}`.toLowerCase();
      if (!(qNorm && idNorm === qNorm) && !hay.includes(query)) return false;
    }
    // advanced filters (use the sale's ISO timestamp for reliable date compare)
    const d = s.iso ? new Date(s.iso) : (s.dateStr ? new Date(s.dateStr) : null);
    if (fFrom && d && d < new Date(fFrom + "T00:00:00")) return false;
    if (fTo && d && d > new Date(fTo + "T23:59:59")) return false;
    if (fTender && (s.tender || "") !== fTender) return false;
    if (fMin !== "" && (s.total || 0) < Number(fMin)) return false;
    if (fMax !== "" && (s.total || 0) > Number(fMax)) return false;
    if (fItem && !(s.lines || []).some((l) => (l.name || "").toLowerCase().includes(fItem.toLowerCase()))) return false;
    if (fMember && !(s.member || "").toLowerCase().includes(fMember.toLowerCase())) return false;
    return true;
  };
  const rows = hist.filter(matches);
  const saleKey = (s) => (s.id || "") + "|" + (s.iso || ""); // sale ids repeated before 0.9.90
  const rowsTotal = rows.filter((s) => !s.refunded).reduce((a, s) => a + (s.total || 0), 0); // net of refunds, like the total beside it
  const totalAll = hist.filter((s) => !s.refunded).reduce((a, s) => a + (s.total || 0), 0); // net of refunds
  const itemsSold = hist.filter((s) => !s.refunded).reduce((a, s) => a + (s.lines || []).reduce((b, l) => b + l.qty, 0), 0);

  const printList = () => printHTML("Sales records", `
    <h1>Sales records</h1><div class="sub">${rows.length} sale${rows.length === 1 ? "" : "s"}${q ? ` matching “${q}”` : ""}</div>
    <table><thead><tr><th>Sale</th><th>Date</th><th>Items</th><th>Paid by</th><th>Total</th></tr></thead><tbody>
    ${rows.map(s => `<tr><td>${s.id}${s.refunded ? " (refunded)" : ""}</td><td>${s.dateStr || ""} ${s.time || ""}</td><td>${(s.lines || []).reduce((b, l) => b + l.qty, 0)}</td><td>${s.tender}${s.ref ? " · " + s.ref : ""}</td><td>${money(s.total)}</td></tr>`).join("")}
    </tbody></table>
    <div class="row tot"><span>${rows.some((s) => s.refunded) ? "Total (refunded sales left out)" : "Total"}</span><span>${money(rowsTotal)}</span></div>`);

  // detail view of a single sale
  if (sel) {
    const s = hist.find((x) => saleKey(x) === saleKey(sel)) || sel;
    const doRefund = () => {
      if (s.refunded || !onRefund) return;
      setRefunding({ sale: s, reason: "" });
    };
    return (
      <Page T={T} title={`Sale ${s.id}`} sub={`${s.dateStr || ""} ${s.time || ""}`} back={() => setSel(null)}
        action={<>
          {!s.refunded && onRefund && <button onClick={doRefund} style={{ ...btn(T, "secondary"), color: T.red }}>Refund / void</button>}
          <button onClick={() => reprint(s)} style={btn(T)}>Reprint receipt</button>
        </>}>
        {s.refunded && (
          <div style={{ background: T.red + "1a", border: `1px solid ${T.red}55`, color: T.red, borderRadius: T.radiusMd, padding: "11px 14px", fontSize: 14, fontWeight: 600, marginBottom: 14 }}>
            This sale was refunded{s.refundReason ? ` — ${s.refundReason}` : ""}. The payment was reversed and items restocked.
          </div>
        )}
        <div className="two-col" style={two}>
          <Panel T={T} title="Items">
            {(s.lines || []).map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${T.border}`, fontSize: 14.5 }}>
                <span>{l.qty}× {l.name}</span><strong style={{ color: T.text }}>{money(l.ext)}</strong>
              </div>
            ))}
            <div style={{ marginTop: 10, paddingTop: 8 }}>
              <PRow T={T} l="Subtotal" v={money(s.subtotal)} />{s.discountAmt ? <PRow T={T} l={`Discount${s.discountName ? " (" + s.discountName + ")" : ""}`} v={`−${money(s.discountAmt)}`} /> : null}<PRow T={T} l="Tax" v={s.taxed === false ? "Exempt" : money(s.tax)} /><PRow T={T} l="Total" v={money(s.total)} big />
            </div>
          </Panel>
          <Panel T={T} title="Payment">
            <KV T={T} k="Paid by" v={s.tender} />
            {s.ref && <KV T={T} k="Reference" v={s.ref} />}
            {s.tenderId === "cash" && <><KV T={T} k="Tendered" v={money(s.cash)} /><KV T={T} k="Change given" v={money(s.change)} /></>}
            <KV T={T} k="Date" v={`${s.dateStr || ""} ${s.time || ""}`} />
            {s.cashier && <KV T={T} k="Cashier" v={s.cashier} />}
            {s.member && <KV T={T} k="Member" v={s.member} />}
            {s.refunded && <KV T={T} k="Status" v={<Badge T={T} tone={T.red}>Refunded</Badge>} />}
          </Panel>
        </div>
        {refunding && (
          <div onClick={() => setRefunding(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px", overflow: "auto" }}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Refund sale {refunding.sale.id}?</div>
              <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>This reverses the {money(refunding.sale.total)} payment and restocks the items. You can note an optional reason.</p>
              <label style={lblS(T)}>Reason (optional)</label>
              <textarea value={refunding.reason} autoFocus onChange={(e) => setRefunding({ ...refunding, reason: e.target.value })} rows={2} placeholder="e.g. customer returned item" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14.5, color: T.text, outline: "none", resize: "vertical", boxSizing: "border-box", fontFamily: "inherit" }} />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
                <button onClick={() => setRefunding(null)} style={btn(T, "secondary")}>Cancel</button>
                <button onClick={() => { onRefund(refunding.sale, refunding.reason); setRefunding(null); }} style={{ ...btn(T), background: T.red }}>Refund {money(refunding.sale.total)}</button>
              </div>
            </div>
          </div>
        )}
      </Page>
    );
  }

  return (
    <Page T={T} embedded={embedded} title="POS Records" help={HELP.recordsreports} sub="Every completed shop sale, kept for your records. Look up a receipt by number, item, or date and reprint it."
      action={<button onClick={printList} style={btn(T, "secondary")} disabled={!rows.length}>Print list</button>}>
      {tabs}
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={hist.length} l="Sales recorded" />
        <Stat T={T} n={money(totalAll)} l="Total sales (net of refunds)" />
        <Stat T={T} n={itemsSold} l="Items sold" />
        {(q || advActive) && <Stat T={T} n={money(rowsTotal)} l={`Matching (${rows.length})`} tone={T.accent} />}
      </div>
      <div style={{ marginBottom: 14, maxWidth: 560 }}>
        <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Look up a receipt</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Receipt number (e.g. 43 or S0043), item, date, member, or payment…"
            style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surface, padding: "11px 13px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
          <button onClick={() => setShowAdv((v) => !v)} style={{ ...btn(T, advActive ? "primary" : "secondary"), whiteSpace: "nowrap" }}>{showAdv ? "Hide filters" : "Advanced"}{advActive ? " •" : ""}</button>
        </div>
      </div>
      {showAdv && (
        <Panel T={T} title="Advanced search" head={advActive ? <button onClick={clearAdv} style={linkBtn(T)}>Clear filters</button> : null}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
            <Field T={T} label="Date from" value={fFrom} onChange={setFFrom} type="date" />
            <Field T={T} label="Date to" value={fTo} onChange={setFTo} type="date" />
            <Select T={T} label="Paid by" value={fTender} onChange={setFTender} options={Array.from(new Set(["", "Cash", "Credit card", "Check", ...hist.map((s) => s.tender).filter(Boolean)]))} />
            <Field T={T} label="Min total ($)" value={fMin} onChange={setFMin} type="number" placeholder="0.00" />
            <Field T={T} label="Max total ($)" value={fMax} onChange={setFMax} type="number" placeholder="0.00" />
            <Field T={T} label="Item contains" value={fItem} onChange={setFItem} placeholder="e.g. mug" />
            <Field T={T} label="Member contains" value={fMember} onChange={setFMember} placeholder="e.g. Smith" />
          </div>
          <p style={tiny(T)}>Filters combine: a sale must match every field you fill in. Leave a field blank to ignore it. The quick box above still applies on top of these.</p>
        </Panel>
      )}
      <Panel T={T} pad={6}>
        {hist.length === 0 ? (
          <div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}>
            <div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}><Glyph e="🧮" size={20} /></div>
            <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>No sales recorded yet</div>
            <div style={{ fontSize: 14, marginTop: 4 }}>Completed sales on the Register are saved here automatically.</div>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: "center", padding: "30px", color: T.textMuted, fontSize: 14.5 }}>No sales match your search.</div>
        ) : (
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr>{["Sale", "Date", "Items", "Paid by", "Total", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={saleKey(s)} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setSel(s)}>
                  <Td T={T} name>{s.id} {s.refunded && <Badge T={T} tone={T.red}>refunded</Badge>}</Td>
                  <Td T={T}>{s.dateStr || ""} <span style={{ color: T.textDim }}>{s.time || ""}</span></Td>
                  <Td T={T}>{(s.lines || []).reduce((b, l) => b + l.qty, 0)}</Td>
                  <Td T={T}><Badge T={T}>{s.tender}</Badge></Td>
                  <Td T={T}><strong style={{ color: s.refunded ? T.textDim : T.text, textDecoration: s.refunded ? "line-through" : "none" }}>{money(s.total)}</strong></Td>
                  <Td T={T}><button onClick={(e) => { e.stopPropagation(); reprint(s); }} style={linkBtn(T)}>Reprint</button></Td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        )}
      </Panel>
      <p style={tiny(T)}>Sales records are kept even after the drawer is closed, so you always have a history. Click a sale to see its full detail, or reprint its receipt.</p>
    </Page>
  );
}
// ── Catalog manager: edit price/stock, adjust inventory, barcodes ──
function CatalogManager({ T, stock, setStock, back, openId, onOpened }) {
  const [adjust, setAdjust] = useState(null);   // product being stock-adjusted
  const [editItem, setEditItem] = useState(null); // product being edited (full editor)
  // picked in Search everything (or on the calendar): open that one
  React.useEffect(() => { if (!openId) return; const p = (stock || []).find((x) => x.id === openId); if (p) setEditItem(p); if (onOpened) onOpened(); }, [openId]);
  const [showBarcodes, setShowBarcodes] = useState(false);
  const [picked, setPicked] = useState({});     // id -> qty of barcodes to print
  const [q, setQ] = useState("");

  const edit = (id, patch) => setStock(stock.map((p) => p.id === id ? { ...p, ...patch } : p));
  const saveItem = (item) => { setStock((s) => s.some((p) => p.id === item.id) ? s.map((p) => p.id === item.id ? item : p) : [...s, item]); setEditItem(null); };
  const newItem = () => setEditItem({ id: "p" + Date.now(), name: "", code: "SKU-" + Math.floor(1000 + Math.random() * 9000), price: 0, stock: 0, cat: "Misc", photo: "" });
  const rows = stock.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.code || "").toLowerCase().includes(q.toLowerCase()) || (p.cat || "").toLowerCase().includes(q.toLowerCase()));

  const togglePick = (id) => setPicked((p) => { const n = { ...p }; n[id] ? delete n[id] : (n[id] = stock.find((s) => s.id === id).stock || 1); return n; });
  const totalLabels = Object.values(picked).reduce((a, q) => a + Number(q), 0);

  const printBarcodes = () => {
    const items = stock.filter((p) => picked[p.id]);
    // Build rows for 3-column Avery 5160-style barcode labels using table layout
    const bCells = [];
    items.forEach((p) => { for (let i = 0; i < Number(picked[p.id]); i++) bCells.push(`<td class="lbl"><div class="nm">${escHtml(p.name)}</div><div class="pr">${money(p.price)}</div>${barcodeSVG(p.code, 36, 1.1)}</td>`); });
    while (bCells.length % 3 !== 0) bCells.push(`<td class="lbl"></td>`);
    const bRows = [];
    for (let r = 0; r < bCells.length / 3; r++) bRows.push(`<tr>${bCells.slice(r*3, r*3+3).join("")}</tr>`);
    printHTML("Barcode labels", `<style>
      @page{size:8.5in 11in;margin:0.5in 0.19in;}
      body{margin:0;padding:0;font-family:Arial,sans-serif;}
      .label-table{border-collapse:collapse;border-spacing:0;table-layout:fixed;width:100%;}
      .lbl{width:2.625in;height:1in;box-sizing:border-box;padding:0.06in 0.1in;overflow:hidden;vertical-align:middle;text-align:center;}
      .nm{font-size:8px;font-weight:600;line-height:1.1;} .pr{font-size:9px;font-weight:700;}
    </style><table class="label-table"><tbody>${bRows.join("")}</tbody></table>`);
  };

  if (showBarcodes) {
    return (
      <Page T={T} title="Print barcodes" sub="Pick items and how many labels of each. Barcodes encode the item code in Code 128, the format retail scanners read." back={() => setShowBarcodes(false)}
        action={<button disabled={!totalLabels} onClick={printBarcodes} style={{ ...btn(T), opacity: totalLabels ? 1 : 0.5 }}>Print {totalLabels || ""} labels</button>}>
        <Panel T={T} pad={6}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr>{["Print", "Item", "Code", "Barcode", "Qty"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {stock.map((p) => (
                <tr key={p.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}><input type="checkbox" checked={!!picked[p.id]} onChange={() => togglePick(p.id)} style={{ width: 16, height: 16, accentColor: T.accent }} /></Td>
                  <Td T={T} name>{p.name}</Td><Td T={T}>{p.code}</Td>
                  <Td T={T}><div style={{ background: "#fff", padding: "4px 6px", borderRadius: 4, display: "inline-block" }}><Barcode value={p.code} height={32} scale={1.0} /></div></Td>
                  <Td T={T}>{picked[p.id] ? (
                    <input type="number" value={picked[p.id]} min={1} onChange={(e) => setPicked({ ...picked, [p.id]: e.target.value })} style={{ width: 56, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "5px 8px", fontSize: 14, color: T.text }} />
                  ) : <span style={{ color: T.textDim }}>—</span>}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <p style={tiny(T)}>Labels print on Avery 5160 (3 × 10). The barcode shown is real and scannable. On the Register, scanning a label adds that item to the sale.</p>
      </Page>
    );
  }

  if (editItem) return <CatalogItemEdit T={T} item={editItem} onSave={saveItem} onCancel={() => setEditItem(null)} />;

  return (
    <Page T={T} title="Shop catalog" help={HELP.catalog} sub="The items you sell. Edit details, add a photo, and manage stock here; ring them up on the register." back={back}
      action={<><button onClick={() => setShowBarcodes(true)} style={btn(T, "secondary")} disabled={!stock.length}>Print barcodes</button><button onClick={newItem} style={btn(T)}>+ Add item</button></>}>
      {adjust && <StockAdjust T={T} product={adjust} onSave={(newStock, reason) => { edit(adjust.id, { stock: newStock, stockLog: [...(adjust.stockLog || []), { date: todayISO(), from: Number(adjust.stock) || 0, to: newStock, reason }].slice(-200) }); setAdjust(null); }} onClose={() => setAdjust(null)} />}
      <div style={{ marginBottom: 14, maxWidth: 380 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalog…"
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surface, padding: "10px 13px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
      </div>
      <Panel T={T} pad={6}>
        {stock.length === 0 ? (
          <div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}>
            <div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}><Glyph e="🏷️" size={20} /></div>
            <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>No items yet</div>
            <div style={{ fontSize: 14, marginTop: 4 }}>Add your first shop item to start selling on the register.</div>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: "center", padding: "30px", color: T.textMuted, fontSize: 14.5 }}>No items match your search.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr>{["", "Item", "Code", "Category", "Price", "In stock", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}>{(p.photo || p.photoFile) ? <AttImg file={p.photoFile} inline={p.photo} style={{ width: 38, height: 38, borderRadius: T.radiusSm, objectFit: "cover" }} /> : <div style={{ width: 38, height: 38, borderRadius: T.radiusSm, background: T.surfaceAlt, display: "grid", placeItems: "center", fontSize: 15, color: T.textDim }}><Glyph e="🏷️" size={20} /></div>}</Td>
                  <Td T={T} name>{p.name}</Td>
                  <Td T={T}>{p.code}</Td>
                  <Td T={T}>{p.cat}</Td>
                  <Td T={T}>{money(p.price)}</Td>
                  <Td T={T}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      {p.stock <= 3 ? <Badge T={T} tone={T.orange}>{p.stock}</Badge> : <span style={{ fontWeight: 700, color: T.text }}>{p.stock}</span>}
                      <button onClick={() => setAdjust(p)} style={linkBtn(T)}>Adjust</button>
                    </span>
                  </Td>
                  <Td T={T}>
                    <button onClick={() => setEditItem(p)} style={linkBtn(T)}>Edit</button>
                    <button onClick={() => { appConfirm(`Remove ${p.name}?`).then((ok) => { if (ok) setStock(stock.filter((x) => x.id !== p.id)); }); }} style={{ ...linkBtn(T), color: T.red, marginLeft: 12 }}>Remove</button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <p style={tiny(T)}>Use Edit to change an item's name, price, category, and photo. Use Adjust to change stock with a reason (restock, correction, shrinkage) so the count stays auditable. Low stock is flagged, never auto-reordered.</p>
    </Page>
  );
}
// ── full catalog item editor with photo ──
function CatalogItemEdit({ T, item, onSave, onCancel }) {
  const [p, setP] = useState(item);
  const set = (k, v) => setP({ ...p, [k]: v });
  const fileRef = React.useRef(null);
  // stored as a file beside the data file on the desktop (was: inside the data file)
  const [busy, setBusy] = useState(false);
  const onPhoto = (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => { setBusy(true); const a = await storeAttachment(String(reader.result), "shop"); setBusy(false);
      if (a.error) appAlert("The photo couldn’t be saved as a file (" + a.error + "), so it’s kept inside the data file instead.");
      setP((cur) => ({ ...cur, photo: a.inline || "", photoFile: a.file || null })); };
    reader.readAsDataURL(f);
  };
  const hasPhoto = !!(p.photo || p.photoFile);
  const isNew = !item.name;
  return (
    <Page T={T} title={isNew ? "New shop item" : `Edit ${p.name || "item"}`} sub="Name, price, category, stock, and a photo for the register and shelf." back={onCancel}>
      <div className="two-col" style={two}>
        <Panel T={T} title="Details">
          <Field T={T} label="Item name" value={p.name} onChange={(v) => set("name", v)} placeholder="e.g. Galveston 1900 photo book" />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <Field T={T} label="Item code / SKU" value={p.code} onChange={(v) => set("code", v)} />
            <Select T={T} label="Category" value={p.cat || "Misc"} onChange={(v) => set("cat", v)} options={Array.from(new Set(["Books", "Cards", "Merch", "Prints", "Apparel", "Misc", ...(p.cat ? [p.cat] : [])]))} />
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            {/* the number itself, not String(): as text, "12.0" snapped back to "12" while typing, so 12.05 became 125 and 10.00 became 100 */}
            <Field T={T} label="Price" value={Number(p.price) || 0} onChange={(v) => set("price", Math.max(0, Number(v) || 0))} type="number" />
            <Field T={T} label="In stock" value={String(p.stock)} onChange={(v) => set("stock", parseInt(v, 10) || 0)} type="number" />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={!!p.taxExempt} onChange={(e) => set("taxExempt", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
            <span style={{ fontSize: 14.5, fontWeight: 600 }}>Tax-exempt item</span>
          </label>
          {(p.stockLog || []).length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: T.textMuted, marginBottom: 4 }}>Stock adjustments</div>
              {(p.stockLog || []).slice(-8).reverse().map((h, i) => <div key={i} style={{ fontSize: 14, color: T.textMuted, padding: "3px 0", borderBottom: `1px solid ${T.border}` }}>{fmtDate(h.date)} · {h.from} → {h.to} · {h.reason}</div>)}
            </div>
          )}
          <p style={tiny(T)}>Check this for items that shouldn't be taxed (some publications are exempt in Texas). Exempt items are never taxed at the register, even when tax is on for the sale.</p>
        </Panel>
        <Panel T={T} title="Photo">
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            {busy ? <div style={{ height: 180, display: "grid", placeItems: "center", color: T.textDim, fontSize: 14 }}>Saving photo…</div> : hasPhoto ? (
              <AttImg file={p.photoFile} inline={p.photo} style={{ width: "100%", maxWidth: 220, height: 180, objectFit: "cover", borderRadius: T.radiusMd, border: `1px solid ${T.border}` }} />
            ) : (
              <div style={{ width: "100%", maxWidth: 220, height: 180, borderRadius: T.radiusMd, background: T.surfaceAlt, border: `2px dashed ${T.borderMid}`, display: "grid", placeItems: "center", color: T.textDim, fontSize: 32 }}><Glyph e="🏷️" size={20} /></div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => fileRef.current && fileRef.current.click()} style={btn(T, "secondary", "sm")}>{hasPhoto ? "Replace photo" : "Add photo"}</button>
              {hasPhoto && <button onClick={() => setP({ ...p, photo: "", photoFile: null })} style={{ ...btn(T, "secondary", "sm"), color: T.red }}>Remove</button>}
            </div>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} style={{ display: "none" }} />
            <p style={tiny(T)}>Use a photo from this device or take one with the camera. It shows on the register tile and the shelf label.</p>
          </div>
        </Panel>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
        <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
        <button onClick={() => onSave(p)} disabled={busy || !p.name.trim()} style={{ ...btn(T), opacity: !busy && p.name.trim() ? 1 : 0.5 }}>Save item</button>
      </div>
    </Page>
  );
}
// ── Stock adjustment with reason (auditable, never silent) ──
function StockAdjust({ T, product, onSave, onClose }) {
  const [val, setVal] = useState(String(product.stock));
  const [reason, setReason] = useState("Restock");
  const n = Number(val);
  const valid = val !== "" && Number.isInteger(n) && n >= 0;
  const delta = valid ? n - (Number(product.stock) || 0) : 0;
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 2 }}>Adjust inventory</div>
        <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 16 }}>{product.name}</div>
        <div style={{ display: "flex", gap: 12, marginBottom: 14, alignItems: "flex-end" }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>New count</label>
            <input type="number" value={val} onChange={(e) => setVal(e.target.value)} autoFocus style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 16, fontWeight: 700, color: T.text, outline: "none" }} />
          </div>
          <div style={{ paddingBottom: 10, fontSize: 14, color: delta === 0 ? T.textDim : delta > 0 ? T.green : T.orange, fontWeight: 700 }}>
            {delta === 0 ? "no change" : `${delta > 0 ? "+" : ""}${delta}`}
          </div>
        </div>
        <Select T={T} label="Reason" value={reason} onChange={setReason} options={["Restock", "Correction", "Shrinkage", "Damage", "Returned"]} />
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 18 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => valid && delta !== 0 && onSave(n, reason)} disabled={!valid || delta === 0} style={{ ...btn(T), opacity: valid && delta !== 0 ? 1 : 0.5 }}>Save adjustment</button>
        </div>
        <p style={tiny(T)}>{valid ? "The change and its reason are recorded on the item (see Edit) so inventory stays auditable." : "Enter a whole number, 0 or more."}</p>
      </div>
    </div>
  );
}
// ── end-of-day cash-out ──
function CashOut({ T, till, expectedDrawer, cashTaken, cashRefunds = 0, cardTotal, checkTotal, sales, recordDrawerClose, back, onClosed }) {
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const countedOk = counted !== "" && Number.isFinite(Number(counted)) && Number(counted) >= 0;
  const variance = countedOk ? Math.round((Number(counted) - expectedDrawer) * 100) / 100 : null;
  // Payment types added in Settings (e.g. Square) weren't in the totals before.
  const otherTotal = (sales || []).filter((s) => !["cash", "credit", "check"].includes(s.tenderId)).reduce((a, s) => a + (s.total || 0), 0);
  const salesTotal = cashTaken + cardTotal + checkTotal + otherTotal;
  const closeDrawer = () => {
    // A close-out without a count used to be saved as "counted $0, over/short $0" — looked balanced.
    if (!countedOk) { appAlert("Count the cash in the drawer and enter the total before closing."); return; }
    if (recordDrawerClose) recordDrawerClose({
      date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      till: till || 0, cashSales: cashTaken, cashRefunds, cardTotal, checkTotal, otherTotal, iso: new Date().toISOString(),
      expected: expectedDrawer, counted: Number(counted) || 0,
      variance: variance === null ? 0 : variance, salesCount: sales.length, note: reason,
    });
    printReport();
    onClosed();
  };
  const printReport = () => printHTML("Cash-out report", `
    <h1>End-of-day cash-out</h1><div class="sub">${new Date().toLocaleDateString()} · ${sales.length} sales</div>
    <div class="row"><span class="k">Opening till</span><span>${money(till)}</span></div>
    <div class="row"><span class="k">Cash sales</span><span>${money(cashTaken)}</span></div>
    ${cashRefunds ? `<div class="row"><span class="k">Cash refunds given</span><span>−${money(cashRefunds)}</span></div>` : ""}
    <div class="row tot"><span>Expected in drawer</span><span>${money(expectedDrawer)}</span></div>
    <div class="row"><span class="k">Counted</span><span>${money(Number(counted) || 0)}</span></div>
    <div class="row" style="font-weight:700;color:${variance < 0 ? "#dc2626" : "#16a34a"}"><span>Over / short</span><span>${variance === null ? "—" : (variance >= 0 ? "+" : "") + money(variance)}</span></div>
    ${reason ? `<div class="row"><span class="k">Note</span><span>${escHtml(reason)}</span></div>` : ""}
    <h1 style="font-size:16px;margin-top:24px">By payment type</h1>
    <div class="row"><span class="k">Cash</span><span>${money(cashTaken)}</span></div>
    <div class="row"><span class="k">Credit card</span><span>${money(cardTotal)}</span></div>
    <div class="row"><span class="k">Check</span><span>${money(checkTotal)}</span></div>
    ${otherTotal ? `<div class="row"><span class="k">Other payment types</span><span>${money(otherTotal)}</span></div>` : ""}
    <div class="row tot"><span>Total sales</span><span>${money(salesTotal)}</span></div>`);
  return (
    <Page T={T} title="Close drawer" sub="Count the cash in the till. Hestia compares it to what should be there and records any difference." back={back}>
      <div className="two-col" style={two}>
        <Panel T={T} title="Cash reconciliation">
          <KV T={T} k="Opening till" v={money(till)} />
          <KV T={T} k="Cash sales today" v={money(cashTaken)} />
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: `1px solid ${T.border}`, fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>
            <span>Expected in drawer</span><span>{money(expectedDrawer)}</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <Field T={T} label="Counted cash in drawer" value={counted} onChange={setCounted} placeholder="0.00" type="number" />
          </div>
          {variance !== null && (
            <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: T.radiusMd, background: variance === 0 ? T.greenSoft : T.orangeSoft, border: `1px solid ${(variance === 0 ? T.green : T.orange)}55` }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, color: variance === 0 ? T.green : (variance < 0 ? T.red : T.orange) }}>
                <span>{variance === 0 ? "Balanced" : variance < 0 ? "Short" : "Over"}</span>
                <span>{variance >= 0 ? "+" : ""}{money(variance)}</span>
              </div>
              {variance !== 0 && <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional note (miscount, wrong change…)" style={{ width: "100%", marginTop: 10, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surface, padding: "8px 11px", fontSize: 14, color: T.text, outline: "none" }} />}
            </div>
          )}
          <p style={tiny(T)}>A difference does not stop you from closing out. The over or short is recorded on the report so the numbers stay honest.</p>
        </Panel>
        <Panel T={T} title="Day summary">
          <KV T={T} k="Sales recorded" v={sales.length} />
          <KV T={T} k="Cash" v={money(cashTaken)} />
          <KV T={T} k="Credit card" v={money(cardTotal)} />
          <KV T={T} k="Check" v={money(checkTotal)} />
          {otherTotal ? <KV T={T} k="Other payment types" v={money(otherTotal)} /> : null}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>
            <span>Total sales</span><span>{money(salesTotal)}</span>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button onClick={printReport} style={{ ...btn(T, "secondary"), flex: 1 }}>Print report</button>
            <button onClick={closeDrawer} disabled={!countedOk} title={countedOk ? "" : "Enter the counted cash first"} style={{ ...btn(T), flex: 1, opacity: countedOk ? 1 : 0.5 }}>Close drawer</button>
          </div>
        </Panel>
      </div>
    </Page>
  );
}
// ════ SETTINGS (import/export, backup/restore, schedule) ════
// ── Point of Sale settings: tax and member discounts ──
function POSSettings({ T, posSettings, setPosSettings, discounts, setDiscounts }) {
  const set = (k, v) => setPosSettings({ ...posSettings, [k]: v });
  const editD = (id, patch) => setDiscounts(discounts.map((d) => d.id === id ? { ...d, ...patch } : d));
  const addD = () => setDiscounts([...discounts, { id: "d" + Date.now(), name: "New discount", kind: "percent", amount: 10 }]);
  const removeD = (id) => setDiscounts(discounts.filter((d) => d.id !== id));
  return (
    <>
      <Panel T={T} title="Sales tax">
        <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Set your sales-tax rate and whether tax is applied automatically on a new sale. You can still toggle tax on or off for any individual sale at the register.</p>
        <div style={{ display: "flex", gap: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ width: 160 }}>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Tax rate (%)</label>
            <input type="number" step="0.01" min="0" max="25" value={posSettings.taxRate} onChange={(e) => set("taxRate", Math.min(25, Math.max(0, Number(e.target.value) || 0)))}
              style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 15, color: T.text, outline: "none", boxSizing: "border-box" }} />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", paddingBottom: 10 }}>
            <input type="checkbox" checked={!!posSettings.taxDefaultOn} onChange={(e) => set("taxDefaultOn", e.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
            <span style={{ fontSize: 14.5, fontWeight: 600 }}>Apply tax by default on new sales</span>
          </label>
        </div>
        <p style={tiny(T)}>Texas state sales tax is 6.25%; with local rates many areas reach 8.25%. Check your jurisdiction. Some items (like certain publications) may be exempt — toggle tax off at the register for those.</p>
      </Panel>

      <Panel T={T} title="Member & other discounts" head={<button onClick={addD} style={btn(T)}>+ Add discount</button>}>
        <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Set up the discounts you can apply at the register, each as a percentage off or a fixed dollar amount. Pick one per sale when ringing up.</p>
        {discounts.length === 0 ? (
          <div style={{ fontSize: 14.5, color: T.textMuted, padding: "8px 0" }}>No discounts yet. Add one to use it at the register.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr>{["Name", "Type", "Amount", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {discounts.map((d) => (
                <tr key={d.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}><input value={d.name} onChange={(e) => editD(d.id, { name: e.target.value })} style={{ width: 160, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 14.5, color: T.text, outline: "none" }} /></Td>
                  <Td T={T}>
                    <select value={d.kind} onChange={(e) => editD(d.id, { kind: e.target.value })} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 14, color: T.text }}>
                      <option value="percent">Percent off</option>
                      <option value="fixed">Fixed $ off</option>
                    </select>
                  </Td>
                  <Td T={T}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      {d.kind === "fixed" && <span style={{ color: T.textDim }}>$</span>}
                      <input type="number" min="0" value={d.amount} onChange={(e) => { const v = Math.max(0, Number(e.target.value) || 0); editD(d.id, { amount: d.kind === "percent" ? Math.min(100, v) : v }); }} style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 14.5, color: T.text, outline: "none" }} />
                      {d.kind === "percent" && <span style={{ color: T.textDim }}>%</span>}
                    </span>
                  </Td>
                  <Td T={T}><button onClick={() => removeD(d.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p style={tiny(T)}>These appear as choices at the register. Applying one is optional and only affects that sale; you can remove it before taking payment.</p>
      </Panel>
    </>
  );
}
// catalog CSV import — reads a real file (columns: code, name, category, price, stock)
function CatalogImport({ T, stock, setStock, done }) {
  const [step, setStep] = useState(0); // 0 = choose file, 1 = review, 2 = done
  const [parsed, setParsed] = useState([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [decisions, setDecisions] = useState({});

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name); setError("");
    readCSVText(f).then((text) => {
      try {
        const rows = parseCSV(text);
        if (rows.length < 2) { setError("That file has no data rows."); return; }
        const hdr = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
        const idx = (names) => hdr.findIndex((h) => names.includes(h));
        const ci = idx(["code", "sku", "itemcode"]); const ni = idx(["name", "item", "product", "title"]);
        const cati = idx(["category", "cat", "type"]); const pi = idx(["price", "cost", "amount"]); const si = idx(["stock", "qty", "quantity", "count", "onhand"]);
        if (ni === -1) { setError("Could not find a name/product column in that file."); return; }
        const recs = rows.slice(1).map((r) => ({
          code: ci >= 0 ? (r[ci] || "").trim() : "",
          name: (r[ni] || "").trim(),
          cat: cati >= 0 ? (r[cati] || "").trim() : "Misc",
          price: pi >= 0 ? Number(String(r[pi]).replace(/[^0-9.]/g, "")) || 0 : 0,
          stock: si >= 0 ? parseInt(String(r[si]).replace(/[^0-9-]/g, ""), 10) || 0 : 0,
          // what this row really says: updating an existing item changes only these. A price list with no
          // stock column used to set every updated item's stock to 0 (and category to Misc).
          given: [["name", ni], ["cat", cati], ["price", pi], ["stock", si]].filter(([, i]) => i >= 0 && String(r[i] === undefined ? "" : r[i]).trim() !== "").map(([k]) => k),
        })).filter((r) => r.name);
        setParsed(recs); setStep(1);
      } catch (err) { setError("Could not read that file as CSV. " + String(err)); }
    }, () => setError("Could not read the file."));
  };

  const hasCode = (r) => r.code && r.code.trim() !== "";
  const lc = (v) => String(v || "").toLowerCase(); // products without a code used to crash this
  const isDup = (r) => hasCode(r) && stock.some((p) => lc(p.code) === lc(r.code));
  const dups = parsed.filter(isDup);
  // a code repeated inside the file keeps only its first row (duplicate codes break barcode scanning)
  const seenCodes = new Set(); let repeatedInFile = 0;
  const fresh = parsed.filter((r) => { if (isDup(r)) return false; if (hasCode(r)) { if (seenCodes.has(lc(r.code))) { repeatedInFile++; return false; } seenCodes.add(lc(r.code)); } return true; });
  const doImport = () => {
    const used = new Set([...stock.map((p) => lc(p.code)), ...fresh.map((r) => lc(r.code)).filter(Boolean)]);
    const newCode = () => { let c; do { c = "SKU-" + Math.floor(1000 + Math.random() * 9000); } while (used.has(lc(c))); used.add(lc(c)); return c; };
    const adds = fresh.map((r) => ({ id: "p" + Date.now() + Math.random().toString(36).slice(2, 7), code: r.code || newCode(), name: r.name, cat: r.cat, price: r.price, stock: r.stock }));
    setStock((s) => [...s, ...adds]);
    dups.forEach((r, i) => { if (decisions[i] === "update") setStock((s) => s.map((p) => lc(p.code) === lc(r.code) ? { ...p, ...Object.fromEntries(r.given.map((k) => [k, r[k]])) } : p)); });
    setStep(2);
  };
  const addedCount = fresh.length + Object.values(decisions).filter((d) => d === "update").length;

  return (
    <Panel T={T} title="Import catalog from CSV" head={<button onClick={done} style={linkBtn(T)}>Cancel</button>}>
      {step === 0 && (<>
        <label style={{ display: "block", border: `2px dashed ${T.borderMid}`, borderRadius: T.radiusLg, padding: "34px 20px", textAlign: "center", cursor: "pointer" }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}><Glyph e="📄" size={20} /></div>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Choose a catalog CSV</div>
          <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 14 }}>Columns: code, name, category, price, stock. A header row is required.</div>
          <span style={btn(T)}>Browse for a file</span>
          <input type="file" accept=".csv,text/csv" onChange={onFile} style={{ display: "none" }} />
        </label>
        {error && <p style={{ fontSize: 14, color: T.red, marginTop: 12 }}>{error}</p>}
      </>)}

      {step === 1 && (<>
        <div className="stat-row" style={statRow}>
          <Stat T={T} n={fresh.length} l="New products" tone={T.green} />
          <Stat T={T} n={dups.length} l="Already in catalog" tone={dups.length ? T.orange : undefined} />
          <Stat T={T} n={parsed.length} l={`Rows in ${fileName}`} />
        </div>
        {repeatedInFile > 0 && <p style={{ fontSize: 14, color: T.orange, margin: "0 0 12px" }}>{repeatedInFile} row{repeatedInFile === 1 ? " repeats" : "s repeat"} an item code used earlier in the file and {repeatedInFile === 1 ? "is" : "are"} skipped — each code must be unique for barcode scanning.</p>}
        {dups.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Matches by item code, your decision:</div>
            {dups.map((r, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.code} · {r.name}</div><div style={muted2(T)}>matches an existing item</div></div>
                <button onClick={() => setDecisions({ ...decisions, [i]: "skip" })} style={btn(T, decisions[i] === "skip" || decisions[i] === undefined ? "primary" : "secondary", "sm")}>Skip</button>
                <button onClick={() => setDecisions({ ...decisions, [i]: "update" })} style={btn(T, decisions[i] === "update" ? "primary" : "secondary", "sm")}>Update</button>
              </div>
            ))}
          </div>
        )}
        {fresh.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr>{["Code", "Item", "Price", "Stock"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{fresh.slice(0, 50).map((r, i) => <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T}>{r.code || "—"}</Td><Td T={T} name>{r.name}</Td><Td T={T}>{money(r.price)}</Td><Td T={T}>{r.stock}</Td></tr>)}</tbody>
          </table>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={() => setStep(0)} style={btn(T, "secondary")}>Back</button>
          <button onClick={doImport} disabled={addedCount === 0} style={{ ...btn(T), opacity: addedCount ? 1 : 0.5 }}>Import {addedCount} item{addedCount === 1 ? "" : "s"}</button>
        </div>
      </>)}

      {step === 2 && (
        <div style={{ textAlign: "center", padding: "26px 20px" }}>
          <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 12px" }}>✓</div>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Catalog imported</div>
          <div style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>{addedCount} item{addedCount === 1 ? "" : "s"} added or updated.</div>
          <button onClick={done} style={{ ...btn(T), marginTop: 18 }}>Done</button>
        </div>
      )}
    </Panel>
  );
}

// ── exports ──
export { EndOfDay, CashOut, POS, SalesRecords, CatalogManager, CatalogItemEdit, StockAdjust, POSSettings, CatalogImport };
