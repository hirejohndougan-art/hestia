import { appAlert, appConfirm, ORG_NAME, LEVELS } from "../lib/runtime.js";
import { btn, lblS, tiny, linkBtn, two } from "../ui/style.jsx";
import { fullName, syncFamilyMembers, nextMemberNo, byLastName, hasMailingAddress } from "../lib/contacts.js";
import { todayISO, money, toISODate, escHtml, fmtAnyDate, fmtDate, dayStart } from "../lib/format.js";
import { packAck, unpackAck } from "../lib/ackcopy.js";
import { ActionRow, HBars, VBars, Chips, RowMenu } from "../ui/blocks.jsx";
import React, { useState } from "react";
import { hasDuesOverride, DONATION_FUNDS, DONATION_METHODS, INKIND_CONDITIONS, isInkind, withReceipt, withDuesReceipt, duesAwaitingThanks, isCashDues, levelLabel, fundNames, fundCode } from "../lib/giving.js";
import { pledgesOf, isOpen, pledgeId, pledgeStatus, recurringExpected } from "../lib/pledges.js";
import { HestiaCtx, MemberSearch, Panel, Badge, Page, Field, Select, Td, Th, Tabs } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { printHTML, printInkindReceipt, printMemberCards, printGiftAck, giftAckHTML, inkindReceiptHTML, printTributeNotice, printDuesAck } from "../lib/receipts.js";
import { duesForContact, fiscalYearRange, renewDateFor, proratedDuesFor, renewalPolicy, isLifetime } from "../lib/dues.js";
import { addTerm, graceDays, memberSince } from "../lib/terms.js";
import { membershipIssues } from "../lib/memberchecks.js";
import { renewalStages, stageMembers } from "../lib/renewals.js";
import { MembershipChecks } from "./memberchecks.jsx";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ── set/edit a recurring or campaign pledge for a contact (in-app modal; window.prompt doesn't work in Electron) ──
function PledgeModal({ T, contact, pledge, onSave, onClose }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const p = pledge || null;
  const [amount, setAmount] = useState(p ? String(p.amount || "") : "");
  const [frequency, setFrequency] = useState(p ? (p.frequency || "monthly") : "monthly");
  const [total, setTotal] = useState(p && p.total ? String(p.total) : "");
  const [start, setStart] = useState(p && p.start ? p.start : todayISO());
  const [fund, setFund] = useState(p && p.fund ? p.fund : "General");
  const [note, setNote] = useState(p && p.note ? p.note : "");
  const input = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const save = () => {
    const num = (v) => Number(String(v).replace(/[$,\s]/g, "")); // "1,000" is a thousand
    const amt = num(amount) || 0;
    if (amt <= 0) { appAlert("Enter a pledge amount greater than zero."); return; }
    // (a total Hestia couldn't read used to be saved as "open-ended" without a word)
    if (frequency !== "once" && String(total).trim() && !(num(total) >= 0)) { appAlert("The total pledged isn\u2019t a number. Type it like 1000, or leave it blank if open-ended."); return; }
    onSave({ ...(p || {}), id: p && p.id && p.id !== "legacy" ? p.id : pledgeId(), amount: amt, frequency: (frequency || "monthly").toLowerCase(), total: frequency === "once" ? amt : (num(total) || 0), start: start || todayISO(), fund, note: note.trim(), status: (p && p.status) || "open", ...(p && (p.id === "legacy" || p.legacyCount) ? { legacyCount: true } : {}) });
  };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflowY: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{p ? "Edit pledge" : "New pledge"}</div>
        <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 16 }}>{fullName(contact)}</div>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1 }}><label style={lblS(T)}>{frequency === "once" ? "Amount pledged" : "Amount per payment"}</label>
            <input aria-label="Pledge amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="e.g. 25" autoFocus style={input} /></div>
          <div style={{ flex: 1 }}><label style={lblS(T)}>How often</label>
            <select aria-label="Pledge frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)} style={input}>
              <option value="once">One time</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option>
            </select></div>
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1 }}><label style={lblS(T)}>{frequency === "once" ? "Due by" : "First payment"}</label><input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={input} /></div>
          <div style={{ flex: 1 }}><label style={lblS(T)}>Fund</label><select value={fund} onChange={(e) => setFund(e.target.value)} style={input}>{Array.from(new Set([...fundNames(ctx.orgInfo), fund])).map((f) => <option key={f}>{f}</option>)}</select></div>
        </div>
        {frequency !== "once" && <>
          <label style={{ ...lblS(T), marginTop: 12 }}>Total pledged <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
          <input aria-label="Pledge total" value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" placeholder="e.g. 300 — leave blank if open-ended" style={input} />
        </>}
        <label style={{ ...lblS(T), marginTop: 12 }}>Note <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Capital campaign 2026" style={input} />
        <p style={tiny(T)}>Record each payment as a normal donation and choose this pledge under {"\u201c"}Toward a pledge?{"\u201d"}. The next payment date and the balance follow from what{"\u2019"}s been paid.</p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} style={btn(T)}>{p ? "Save changes" : "Add pledge"}</button>
        </div>
      </div>
    </div>
  );
}
function RenewModal({ T, contact: rc, duesOf, nextRenewDate, proratedDues, saveContact, setPayments, addActivity, onClose }) {
  const levelDues = hasDuesOverride(rc) ? Number(rc.duesOverride) : duesOf(rc.level);
  const today = todayISO();
  const newRenews = nextRenewDate(rc.level, rc.renews); // early renewals continue from the current renewal date
  // Editable, prefilled from the level. If the level doesn't match a configured
  // level this comes up $0 — the person must type the real amount rather than
  // have a $0 "payment" quietly recorded.
  const [rdAmt, setRdAmt] = React.useState(levelDues ? String(levelDues) : "");
  const amt = Number(rdAmt) || 0;
  const [rdDate, setRdDate] = React.useState(today);
  const [rdNewRenews, setRdNewRenews] = React.useState(newRenews || "");
  const [rdMethod, setRdMethod] = React.useState("Cash");
  const [rdCheckNum, setRdCheckNum] = React.useState("");
  const [rdNote, setRdNote] = React.useState("");
  const rctx = React.useContext(HestiaCtx) || {};
  // Paying after the renewal date but inside the grace period: the new term normally starts from
  // the payment date; offer to continue from the old renewal date instead (never applied on its own).
  const lateDays = rc.renews ? Math.round(((dayStart(rdDate) || 0) - (dayStart(rc.renews) || 0)) / 864e5) : 0;
  const canContinue = rc.renews && lateDays > 0 && lateDays <= graceDays();
  const fromOld = canContinue ? renewDateFor(rc.level, { currentRenews: rc.renews, fromISO: rc.renews }) : "";
  const contFromOld = !!fromOld && rdNewRenews === fromOld;
  const commit = () => {
    if (amt <= 0) { appAlert(levelDues ? "Enter the dues amount paid." : `\u201c${rc.level}\u201d isn\u2019t one of your configured membership levels, so no dues amount is on file. Enter the amount paid, or fix the level under Settings \u2192 Membership Levels first.`); return; }
    const end = rdNewRenews || rc.renews;
    const start = rc.renews && rc.renews > rdDate ? rc.renews : contFromOld && rc.renews ? rc.renews : rdDate;
    saveContact({ ...rc, status: "active", renews: end, terms: addTerm(rc, { level: rc.level, start, end, paidISO: rdDate, amount: amt, tender: rdMethod }), cardDue: true, ...(rc.memberNo ? {} : { memberNo: nextMemberNo(rctx.contacts) }) });
    const payId = "pay" + Date.now() + Math.random().toString(36).slice(2,5);
    if (setPayments) setPayments((prev) => [withDuesReceipt({
      id: payId,
      who: fullName(rc), contact: rc.id, what: `${rc.level} membership dues`,
      amt, type: rdMethod, date: rdDate, src: "dues", ...(rdMethod === "In-kind" ? { noncash: true } : {}), checkNumber: rdCheckNum.trim() || undefined, note: rdNote || undefined
    }, prev, rctx.deletedBin), ...prev]);
    if (addActivity) addActivity({ kind: "renewal", who: fullName(rc), desc: `Renewed ${rc.level} membership. Dues ${money(amt)} paid by ${rdMethod} on ${rdDate}. Renews: ${rdNewRenews || "—"}.` });
    setSaved({ payId, renews: end }); // stay open to offer the thank-you and the card (0.9.115)
  };
  const [saved, setSaved] = React.useState(null);
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 28, width: 380, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        {saved ? (
          <div style={{ textAlign: "center", padding: "10px 4px" }}>
            <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 12px" }}>{"\u2713"}</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Membership renewed</div>
            <div style={{ fontSize: 14, color: T.textMuted, margin: "4px 0 16px" }}>{fullName(rc)} {"\u00b7"} {money(amt)} {"\u00b7"} {saved.renews ? `renews ${fmtAnyDate(saved.renews)}` : "no renewal date"}</div>
            <DuesThankActions T={T} paymentId={saved.payId} contactId={rc.id} />
            <div style={{ fontSize: 14, color: T.textMuted, marginTop: 12 }}>Not now? It waits under Membership {"\u2192"} Dues to thank.</div>
            <button onClick={onClose} style={{ ...btn(T, "secondary"), marginTop: 14 }}>Done</button>
          </div>
        ) : <>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 2 }}>Renew membership</div>
        <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 18 }}>{fullName(rc)} · {rc.level}{levelDues ? ` — ${money(levelDues)}` : ""}{hasDuesOverride(rc) ? " (custom rate)" : ""}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div>{lbl("Payment date")}<input type="date" value={rdDate} onChange={(e) => setRdDate(e.target.value)} style={fs} /></div>
          <div>{lbl("Dues amount")}<input value={rdAmt} onChange={(e) => setRdAmt(e.target.value)} inputMode="decimal" placeholder="0.00" style={{ ...fs, fontSize: 15, fontWeight: 700 }} />
            {!levelDues && <div style={{ fontSize: 14, color: T.orange, marginTop: 4 }}>No dues on file for level “{rc.level}” — enter the amount paid.</div>}
            {!!levelDues && amt > 0 && amt !== levelDues && <div style={{ fontSize: 14, color: T.orange, marginTop: 4 }}>Different from their usual {money(levelDues)} — this payment only. <button type="button" onClick={() => setRdAmt(String(levelDues))} style={{ ...linkBtn(T), fontSize: 14 }}>Reset</button></div>}
            {!!levelDues && (amt === levelDues || !amt) && <div style={{ fontSize: 14, color: T.textMuted, marginTop: 3 }}>Type a different amount to override it for this payment only.</div>}
          </div>
          <div>{lbl("Payment method")}
            <select value={rdMethod} onChange={(e) => setRdMethod(e.target.value)} style={fs}>
              {["Cash","Check","Credit card","Online","In-kind","Other"].map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>{lbl("New renewal date")}
            <input type="date" value={rdNewRenews} onChange={(e) => setRdNewRenews(e.target.value)} style={fs} />
            {canContinue && (contFromOld
              ? <div style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>Continuing from their old renewal date ({fmtAnyDate(rc.renews)}). <button type="button" onClick={() => setRdNewRenews(newRenews || "")} style={{ ...linkBtn(T), fontSize: 14 }}>Start from the payment date instead</button></div>
              : <div style={{ fontSize: 14, color: T.orange, marginTop: 4 }}>Paid {lateDays} day{lateDays === 1 ? "" : "s"} after their renewal date. <button type="button" onClick={() => setRdNewRenews(fromOld)} style={{ ...linkBtn(T), fontSize: 14 }}>Continue from the old renewal date ({fmtAnyDate(rc.renews)}) {"\u2192"} renews {fmtAnyDate(fromOld)}</button></div>)}
            <div style={{ fontSize: 14, color: T.textMuted, marginTop: 3 }}>{renewalPolicy().shared ? "Defaults to your shared renewal date (Settings → Membership Levels)." : "Defaults to one term from today, or from their current renewal date if that’s later."} Edit if needed.</div>
            {(() => {
              // Proration is offered, never applied silently: if the renewal date
              // is set short of a full term (a mid-cycle join on a shared renewal
              // date), show the pro-rated figure and let the person take it.
              const pr = proratedDues && rdNewRenews ? proratedDues(rc.level, rdNewRenews, levelDues, contFromOld ? rc.renews : undefined) : null; // continuing from the old date is a full term, not a short one
              if (!pr || pr.amount === amt) return null;
              return (
                <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 14, color: T.textMuted }}>
                  <span>Short of a full term — pro-rated for {pr.months} month{pr.months === 1 ? "" : "s"}: <b style={{ color: T.text }}>{money(pr.amount)}</b> (full: {money(pr.full)})</span>
                  <button type="button" onClick={() => setRdAmt(String(pr.amount))} style={{ ...linkBtn(T), fontSize: 14 }}>Use pro-rated amount</button>
                </div>
              );
            })()}
          </div>
          <div>{lbl("Check number")}<input value={rdCheckNum} onChange={(e) => setRdCheckNum(e.target.value)} placeholder="e.g. 1042" style={fs} />
            <div style={{ fontSize: 14, color: T.textMuted, marginTop: 3 }}>Always here, no matter which payment method is picked above — so a check number entered by mistake under "Cash" is never lost.</div>
          </div>
          <div>{lbl("Note (optional)")}<input value={rdNote} onChange={(e) => setRdNote(e.target.value)} placeholder="Any other remarks…" style={fs} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={commit} style={btn(T)}>Confirm renewal</button>
        </div>
        </>}
      </div>
    </div>
  );
}
// ── Transaction edit modal ──
function TxnEditModal({ T, kind, rec, setDonations, setPayments, addActivity, onClose }) {
  const isDonation = kind === "donation";
  const [draft, setDraft] = React.useState({ ...rec });
  const patch = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const save = () => {
    // a record with no date drops out of every report for a period
    if (rec.date && !draft.date) { appAlert("Enter the date before saving."); return; }
    if (isDonation) {
      if (setDonations) setDonations((prev) => prev.map((x) => x.id === draft.id ? { ...x, ...draft } : x));
      if (addActivity) addActivity({ kind: "donation_edited", who: draft.contact || "", desc: `Edited donation — ${money(Number(draft.amount))} on ${draft.date} (${draft.fund || "—"})` });
    } else {
      // Reports read checkNumber || ref || note. The Note box above edits `note`
      // but may have been showing a legacy `ref`; clear ref on save so the
      // edited text is what shows, not the stale original.
      if (setPayments) setPayments((prev) => prev.map((x) => x.id === draft.id ? { ...x, ...draft, ref: undefined, ...(draft.type !== rec.type ? { noncash: draft.type === "In-kind" ? true : undefined } : {}) } : x));
      if (addActivity) addActivity({ kind: "dues_edited", who: draft.who || "", desc: `Edited dues payment — ${money(Number(draft.amt))} on ${draft.date} via ${draft.type || "—"}` });
    }
    onClose();
  };
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 28, width: 380, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 18 }}>Edit {isDonation ? "donation" : "dues payment"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div>{lbl("Date")}<input type="date" value={draft.date || ""} onChange={(e) => patch("date", e.target.value)} style={fs} /></div>
          <div>{lbl("Amount")}<input type="number" step="0.01" min="0" value={isDonation ? (draft.amount ?? "") : (draft.amt ?? "")} onChange={(e) => patch(isDonation ? "amount" : "amt", parseFloat(e.target.value) || 0)} style={fs} /></div>
          {isDonation && <div>{lbl("Fund")}<input value={draft.fund || ""} onChange={(e) => patch("fund", e.target.value)} style={fs} /></div>}
          <div>{lbl("Payment method")}
            <select value={isDonation ? (draft.method || "Cash") : (draft.type || "Cash")} onChange={(e) => patch(isDonation ? "method" : "type", e.target.value)} style={fs}>
              {/* a method that isn't in the list (Stock, Register, Stripe) used to show as Cash */}
              {Array.from(new Set(["Cash","Check","Credit card","Online","In-kind","Other", (isDonation ? draft.method : draft.type) || "Cash"])).map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          {!isDonation && <div>{lbl("Check number")}<input value={draft.checkNumber || ""} onChange={(e) => patch("checkNumber", e.target.value)} placeholder="e.g. 1042" style={fs} />
            <div style={{ fontSize: 14, color: T.textMuted, marginTop: 3 }}>Always available here regardless of the payment method selected above.</div>
          </div>}
          <div>{lbl("Note")}<input value={draft.note || draft.ref || ""} onChange={(e) => patch("note", e.target.value)} placeholder={isDonation ? "Memo…" : "Any other remarks…"} style={fs} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} style={btn(T)}>Save changes</button>
        </div>
      </div>
    </div>
  );
}
// ── Record / renew a membership ──
// NOTE: reads the module-level LEVELS variable rather than a levels prop. That
// stays correct in practice ONLY because the root component reassigns
// LEVELS = levels on every render, and React always finishes a parent's
// render before descendants render, so by the time this mounts LEVELS already
// reflects the current state. It is a fragile pattern (an implicit global
// dependency with no compile-time link to the real data) rather than a
// confirmed bug — flagged for a future refactor to pass levels as a prop
// instead, not fixed here since it could not be cleanly reproduced as broken.
function RecordMembership({ T, contacts, saveContact, addPayment, addDonation, onAddToSale, onClose }) {
  const registerMode = !!onAddToSale; // opened from the register: add dues as a sale line, no separate payment
  const [mode, setMode] = useState("existing"); // existing | new
  const [contactId, setContactId] = useState("");
  const [newName, setNewName] = useState("");
  // Start on the first configured level — a level named "Individual" may not exist,
  // and the form used to crash (lvl undefined) when it didn't.
  const [level, setLevel] = useState(() => (LEVELS.find((l) => l.name === "Individual") || LEVELS[0] || { name: "" }).name);
  const lvl = LEVELS.find((l) => l.name === level) || { name: level, dues: 0, term: "1 year" };
  // Dues for THIS membership: the member's standing custom rate when they're
  // staying on the same level, otherwise the level price — and the person
  // recording can type a one-time amount over either.
  const pickedC = mode === "existing" && contactId ? (contacts || []).find((x) => x.id === contactId) : null;
  const usesCustomRate = !!pickedC && pickedC.level === level && hasDuesOverride(pickedC);
  const rate = usesCustomRate ? Number(pickedC.duesOverride) : (Number(lvl.dues) || 0); // (0.9.88 read `dues` here before it existed and crashed)
  const [amtStr, setAmtStr] = useState(null); // null = use rate
  React.useEffect(() => { setAmtStr(null); }, [contactId, level, mode]);
  const dues = amtStr === null ? rate : (Number(amtStr) || 0);
  const oneTime = amtStr !== null && dues !== rate;
  const today = todayISO();
  const yearOut = (() => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return todayISO(d); })();
  // Paid memberships renew per the level's term and the renewal setting (one shared date, or
  // the anniversary); an early renewal continues from the current date. (Was always a year
  // from today — a 2-year level got one year.)
  const paidRenew = renewDateFor(level, { currentRenews: pickedC && pickedC.level ? pickedC.renews : undefined }) || yearOut;
  const [tender, setTender] = useState("Cash");
  // Gift membership: someone else pays for this person's membership.
  const [isGift, setIsGift] = useState(false);
  const [giverId, setGiverId] = useState("");
  const giver = isGift && giverId ? (contacts || []).find((x) => x.id === giverId) : null;
  // non-cash extras
  const [compReason, setCompReason] = useState("");
  const [checkNo, setCheckNo] = useState("");
  const [inkindDesc, setInkindDesc] = useState("");
  const [inkindValue, setInkindValue] = useState("");
  // duration applies to the non-cash types: how long the comp/in-kind/free status lasts
  const [duration, setDuration] = useState("1 year"); // "1 year" | "Set end date" | "Permanent"
  const [endDate, setEndDate] = useState(yearOut);
  const [done, setDone] = useState(false);
  const savedPay = React.useRef(null); // { id, contactId } of the dues payment just recorded (0.9.115)

  const isCash = tender === "Cash" || tender === "Credit card" || tender === "Check";
  const isNonCash = !isCash;
  // Permanent non-cash membership behaves like lifetime: active, no renewal, never comes due.
  const isPermanent = isNonCash && duration === "Permanent";
  // The effective renewal date:
  //  - lifetime level or permanent comp/in-kind/free → none
  //  - non-cash with a set end date → that date
  //  - non-cash "1 year" → a year out
  //  - cash → a year out
  const renew = (lvl.term === "lifetime" || isPermanent) ? ""
    : isNonCash ? (duration === "Set end date" ? endDate : yearOut)
    : paidRenew;
  // joining partway through a shared membership year: offer the prorated amount (never applied silently)
  const pr = isCash && renew && !usesCustomRate ? proratedDuesFor(level, renew, { full: rate }) : null;
  const memberStatus = (lvl.term === "lifetime" || isPermanent) ? "lifetime" : "active";
  const shortDate = today; // ISO — was a yearless "Aug 12" label, which broke report date filters and giving statements
  const durationLabel = isPermanent ? "permanent" : duration === "Set end date" ? `through ${fmtDate(endDate)}` : "for one year";

  const save = async () => {
    // Someone covered by a family membership getting one of their own: they come off the family's list.
    // Left on it, the next change to the family put its level and renewal date back over the paid one.
    const primary = pickedC && pickedC.familyOf ? (contacts || []).find((x) => x.id === pickedC.familyOf) : null;
    if (primary && !await appConfirm(`${fullName(pickedC)} is covered by ${fullName(primary)}\u2019s family membership.\n\nRecord a ${level} membership of their own? They come off ${fullName(primary)}\u2019s family membership. To renew the family membership instead, choose Cancel and pick ${fullName(primary)}.`)) return;
    let who = newName.trim(); let whoId = "";
    // From the register, the member record is updated only when the sale is completed
    // (an abandoned sale used to leave someone marked as a paid-up member).
    const deferred = []; const doSave = registerMode && dues > 0 ? (c) => deferred.push(c) : saveContact;
    // note appended to the contact so staff can see how dues were met and for how long
    let memberNote = "";
    const span = isPermanent ? " (permanent)" : duration === "Set end date" ? ` through ${fmtDate(endDate)}` : " for one year";
    if (tender === "Comp") memberNote = `Complimentary membership${compReason ? " — " + compReason : ""}${span}.`;
    else if (tender === "In-kind") memberNote = `Dues met in-kind${inkindDesc ? " — " + inkindDesc : ""}${inkindValue ? ` (est. ${money(Number(inkindValue))})` : ""}${span}.`;
    else if (tender === "Free period") memberNote = `Complimentary${span}.`;

    if (mode === "existing" && contactId) {
      const c = { ...contacts.find((x) => x.id === contactId) };
      if (primary) { doSave({ ...primary, family: (primary.family || []).filter((x) => x !== c.id) }); }
      delete c.familyOf;
      who = fullName(c); whoId = c.id;
      const termArgs = { level, start: c.renews && c.level && c.renews > today ? c.renews : today, end: renew, paidISO: today, amount: isCash ? dues : tender === "In-kind" ? Number(inkindValue) || 0 : 0, tender, gift: !!giver };
      doSave({ ...c, terms: addTerm(c, termArgs), cardDue: true, memberNo: c.memberNo || nextMemberNo(contacts), ...(giver ? { giftedBy: { contactId: giver.id, name: fullName(giver), date: today } } : {}), level, status: memberStatus, joined: memberSince(c, today), renews: renew, tags: (c.tags || []).includes("Member") ? c.tags : [...(c.tags || []), "Member"], notes: memberNote ? (c.notes ? c.notes + " " + memberNote : memberNote) : c.notes });
    } else if (mode === "new" && newName.trim()) {
      const [first, ...rest] = newName.trim().split(" ");
      const nid = "c" + Date.now(); whoId = nid;
      doSave({ id: nid, cardDue: true, memberNo: nextMemberNo(contacts), terms: addTerm(null, { level, start: today, end: renew, paidISO: today, amount: isCash ? dues : tender === "In-kind" ? Number(inkindValue) || 0 : 0, tender, gift: !!giver }), first, last: rest.join(" "), org: "", type: "Individual", email: "", cell: "", work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: ["Member"], level, status: memberStatus, joined: today, renews: renew, commPref: "Email", notes: memberNote });
    }

    // Record the dues event according to how they were met:
    if (who) {
      if (registerMode && dues > 0) {
        // Ring it up on the register: do the member bookkeeping (done above) but
        // don't record a separate payment — add a line and let the sale collect it.
        onAddToSale({ name: `${level} membership dues — ${who}`, price: dues, meta: { kind: "dues", contactId: whoId, who, level, payerId: giver ? giver.id : undefined, payerName: giver ? fullName(giver) : undefined, apply: (fix) => deferred.forEach((c) => saveContact(fix ? fix(c) : c)) } });
        onClose();
        return;
      } else if (isCash && dues > 0) {
        const ck = tender === "Check" && checkNo.trim() ? { checkNumber: checkNo.trim() } : {};
        if (giver) { const pid = "pay" + Date.now() + Math.random().toString(36).slice(2, 5); savedPay.current = { id: pid, contactId: giver.id }; } // the giver is the one thanked
        if (giver) addPayment && addPayment({ id: savedPay.current.id, who: fullName(giver), contact: giver.id, forContact: whoId || undefined, what: `${level} gift membership for ${who}`, amt: dues, type: tender, ref: "", date: shortDate, src: "dues", ...ck });
        else { const pid = "pay" + Date.now() + Math.random().toString(36).slice(2, 5); savedPay.current = { id: pid, contactId: whoId }; addPayment && addPayment({ id: pid, who, contact: whoId || undefined, what: `${level} membership dues`, amt: dues, type: tender, ref: "", date: shortDate, src: "dues", ...ck }); }
      } else if (tender === "In-kind") {
        const val = Number(inkindValue) || 0;
        if (val > 0) {
          addPayment && addPayment({ who, contact: whoId || undefined, what: `${level} dues (in-kind${inkindDesc ? ": " + inkindDesc : ""})`, amt: val, type: "In-kind", ref: "", date: shortDate, noncash: true, src: "dues" });
          addDonation && addDonation({ contact: who, contactId: whoId || undefined, amount: val, fund: "General", method: "In-kind", date: shortDate, ack: false, inkind: true, duesInkind: true, desc: inkindDesc });
        }
      }
      // Comp and Free period: no payment recorded at all ($0 received).
    }
    setDone(true);
  };
  const canSave = ((mode === "existing" && contactId) || (mode === "new" && newName.trim())) && (tender !== "In-kind" || Number(inkindValue) > 0)
    && (!isGift || !!giver); // "someone else is paying" with nobody picked recorded it as paid by the member

  const summary = tender === "Comp" ? `Complimentary, ${durationLabel}`
    : tender === "Free period" ? `Free ${durationLabel}`
    : tender === "In-kind" ? `In-kind${inkindValue ? `, ${money(Number(inkindValue))} value (non-cash)` : ""}, ${durationLabel}`
    : `${money(dues)} via ${tender}`;

  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        {done ? (
          <div style={{ textAlign: "center", padding: "20px 10px" }}>
            <div style={{ width: 46, height: 46, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 23, margin: "0 auto 12px" }}>✓</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Membership recorded</div>
            <div style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>{level} membership, {summary}.{renew && ` Renews ${fmtDate(renew)}.`}</div>
            {savedPay.current && savedPay.current.contactId && <div style={{ marginTop: 16 }}><DuesThankActions T={T} paymentId={savedPay.current.id} contactId={savedPay.current.contactId} /></div>}
            <button onClick={onClose} style={{ ...btn(T, savedPay.current ? "secondary" : undefined), marginTop: 18 }}>Done</button>
          </div>
        ) : (<>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{registerMode ? "Add membership to sale" : "Record membership"}</div>
          <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 16 }}>{registerMode ? "Dues are added to the current sale; the membership is recorded when the sale is completed." : "Add or renew a membership and record the dues payment."}</div>

          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <button onClick={() => setMode("existing")} style={{ ...btn(T, mode === "existing" ? "primary" : "secondary", "sm"), flex: 1 }}>Existing contact</button>
            <button onClick={() => setMode("new")} style={{ ...btn(T, mode === "new" ? "primary" : "secondary", "sm"), flex: 1 }}>New person</button>
          </div>

          {mode === "existing" ? (
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Search for a member</label>
              <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} />
            </div>
          ) : (
            <div style={{ marginBottom: 12 }}>
              <Field T={T} label="Name" value={newName} onChange={setNewName} placeholder="First Last" />
            </div>
          )}

          <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
            <Select T={T} label="Level" value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l.name, label: levelLabel(l) }))} w={1.6} />
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Dues</label>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}><span style={{ color: T.textDim, fontWeight: 700 }}>$</span>
                <input value={amtStr === null ? String(rate) : amtStr} onChange={(e) => setAmtStr(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="Dues amount"
                  style={{ width: "100%", border: `1px solid ${oneTime ? T.orange : T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "7px 10px", fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, color: T.text, outline: "none" }} />
              </div>
            </div>
          </div>
          <div style={{ fontSize: 14, color: oneTime ? T.orange : T.textMuted, margin: "-4px 0 12px", lineHeight: 1.5 }}>
            {oneTime
              ? <>One-time amount — usual {usesCustomRate ? "custom rate" : `${level} price`} is {money(rate)}. <button type="button" onClick={() => setAmtStr(null)} style={{ ...linkBtn(T), fontSize: 14 }}>Reset</button></>
              : usesCustomRate
                ? <>{fullName(pickedC)} has a custom rate of {money(rate)} (the {level} price is {money(lvl ? lvl.dues : 0)}). Type over it to change this payment only.</>
                : <>Type a different amount to override it for this payment only. A standing custom rate is set on the contact’s Edit page.</>}
          </div>
          {pr && dues !== pr.amount && (
            <div style={{ fontSize: 14, color: T.textMuted, margin: "-6px 0 12px", lineHeight: 1.5, padding: "7px 10px", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm }}>
              Joining partway through the membership year (renews {fmtDate(renew)}) — prorated for {pr.months} month{pr.months === 1 ? "" : "s"}: <b style={{ color: T.text }}>{money(pr.amount)}</b> (full: {money(pr.full)}).{" "}
              <button type="button" onClick={() => setAmtStr(String(pr.amount))} style={{ ...linkBtn(T), fontSize: 14 }}>Use prorated amount</button>
            </div>
          )}

          {!registerMode && (
            <div style={{ marginBottom: 12, padding: "10px 12px", background: T.surfaceAlt, border: `1px solid ${isGift ? T.accent : T.border}`, borderRadius: T.radiusMd }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                <input type="checkbox" checked={isGift} onChange={(e) => { setIsGift(e.target.checked); if (!e.target.checked) setGiverId(""); }} style={{ width: 15, height: 15, accentColor: T.accent }} />
                Gift membership — someone else is paying
              </label>
              {isGift && <div style={{ marginTop: 8 }}>
                <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Paid for by</label>
                <MemberSearch T={T} contacts={contacts} value={giverId} onPick={setGiverId} />
                <p style={{ ...tiny(T), marginTop: 6 }}>The payment is recorded under the giver (it shows in both people’s dues history); the member’s record notes who gave it.</p>
              </div>}
            </div>
          )}
          {!registerMode && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Dues paid by</label>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {["Cash", "Credit card", "Check", "Comp", "In-kind", "Free period"].map((t) => (
                <button key={t} onClick={() => setTender(t)} style={{ ...btn(T, tender === t ? "primary" : "secondary", "sm"), flex: "1 0 28%" }}>{t}</button>
              ))}
            </div>
            {tender === "Check" && (
              <div style={{ marginTop: 10, maxWidth: 220 }}><Field T={T} label="Check number" value={checkNo} onChange={setCheckNo} placeholder="e.g. 1042" /></div>
            )}
            {tender === "Comp" && (
              <div style={{ marginTop: 10 }}>
                <Field T={T} label="Reason (optional)" value={compReason} onChange={setCompReason} placeholder="e.g. board member, honorary, press" />
              </div>
            )}
            {tender === "In-kind" && (
              <div style={{ marginTop: 10 }}>
                <Field T={T} label="What was given" value={inkindDesc} onChange={setInkindDesc} placeholder="e.g. printed the spring newsletter" />
                <Field T={T} label="Estimated value" value={inkindValue} onChange={setInkindValue} type="number" placeholder="0.00" />
              </div>
            )}
            {isNonCash && (
              <div style={{ marginTop: 12 }}>
                <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>For how long</label>
                <div style={{ display: "flex", gap: 7 }}>
                  {["1 year", "Set end date", "Permanent"].map((d) => (
                    <button key={d} onClick={() => setDuration(d)} style={{ ...btn(T, duration === d ? "primary" : "secondary", "sm"), flex: 1 }}>{d}</button>
                  ))}
                </div>
                {duration === "Set end date" && <div style={{ marginTop: 10 }}><Field T={T} label="Ends on" value={endDate} onChange={setEndDate} type="date" /></div>}
                <p style={tiny(T)}>
                  {tender === "In-kind"
                    ? "Counts as dues met; the value is recorded in giving history and flagged non-cash, never in cash totals. "
                    : "Membership is active with full benefits; no dues are recorded, so it never affects cash totals. "}
                  {isPermanent ? "Permanent: no renewal date, it will never come due." : duration === "Set end date" ? "Comes due on the end date you set." : "Comes due in one year unless renewed as comp again."}
                </p>
              </div>
            )}
          </div>
          )}

          {registerMode && (
            <div style={{ background: T.accentSoft, border: `1px solid ${T.accent}33`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 16, fontSize: 14, color: T.text }}>
              Adds <strong>{money(dues)}</strong> to the current sale for {level} dues. Payment is taken with the rest of the sale at the register.
            </div>
          )}

          <div style={{ fontSize: 14, color: T.textDim, marginBottom: 16 }}>
            {(lvl.term === "lifetime" || isPermanent) ? "No renewal date." : renew ? `Renews ${fmtDate(renew)}.` : "No renewal date."}
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={save} disabled={!canSave || (registerMode && dues <= 0)} style={{ ...btn(T), opacity: (canSave && !(registerMode && dues <= 0)) ? 1 : 0.5 }}>{registerMode ? `Add ${money(dues)} to sale` : isCash ? `Record ${money(dues)}` : tender === "In-kind" ? "Record in-kind" : "Record membership"}</button>
          </div>
        </>)}
      </div>
    </div>
  );
}
// Print a gift's thank-you (cash: the chosen "Thank-you letter" template or the built-in letter;
// in-kind: the non-cash receipt). Only "Mark as sent" afterwards marks the gift thanked, with the
// date, the letter used, and a copy of the printed letter for reprinting.
// ── Thank-you and receipt for a dues payment (0.9.115, build list 69) ──
// Uses Settings' dues thank-you template if one is chosen, else a saved template named
// like "Thank you for renewing your membership", else the built-in letter. Printing asks
// "Mark as sent?"; only then is the payment marked thanked.
function duesAckTemplate(c) {
  const list = c.letterTemplates || [];
  return list.find((t) => t.id === (c.orgInfo || {}).duesAckTemplateId) || list.find((t) => /renew\w* your membership|membership thank/i.test(t.name || "")) || null;
}
function ackDues(p, contact, ctx) {
  const c = ctx || {};
  // the saved letters are written to the member ("thank you for renewing your membership"): someone who
  // paid for another person's membership gets the built-in letter, which thanks them for the gift
  const tpl = p.forContact && !(contact && contact.id === p.forContact) ? null : duesAckTemplate(c);
  printDuesAck(p, contact, { template: tpl, mergeOpts: { orgInfo: c.orgInfo, levels: c.levels, contacts: c.contacts, customFields: c.customFields || [] },
    onSent: (entry) => c.setPayments && c.setPayments((prev) => prev.map((x) => x.id === p.id ? { ...x, ack: true, ackDate: entry.date, ackTemplate: entry.template || "" } : x)) });
}
const markDuesThanked = (p, ctx, how) => ctx.setPayments && ctx.setPayments((prev) => prev.map((x) => x.id === p.id ? { ...x, ack: true, ackDate: todayISO(), ackTemplate: how || "Thanked another way" } : x));
// The buttons shown right after a dues payment is saved: thank-you/receipt and the card.
function DuesThankActions({ T, paymentId, contactId }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const p = (ctx.payments || []).find((x) => x.id === paymentId);
  const c = (ctx.contacts || []).find((x) => x.id === contactId);
  if (!c) return null;
  const printCard = () => printMemberCards([c], (ctx.orgInfo || {}).name, { levels: ctx.levels, contacts: ctx.contacts, onSent: () => ctx.saveContact && ctx.saveContact({ ...((ctx.contacts || []).find((x) => x.id === c.id) || c), cardDue: false }) });
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
      {p && p.ack !== true && <button onClick={() => ackDues(p, c, ctx)} style={btn(T)}>Print thank-you & receipt</button>}
      {p && p.ack === true && <span style={{ fontSize: 14, color: T.green, alignSelf: "center" }}>{"\u2713"} Thanked {fmtAnyDate(p.ackDate)}</span>}
      <button onClick={printCard} style={btn(T, "secondary")}>Print membership card</button>
    </div>
  );
}
// Membership → Dues to thank: every dues payment recorded since 0.9.115 that hasn't been thanked.
function DuesToThank({ T, contacts, payments }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const rows = duesAwaitingThanks(payments).slice().sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  if (!rows.length) return <Panel T={T} title="Every dues payment has been thanked"><p style={{ margin: 0, color: T.textMuted, fontSize: 14.5 }}>New ones show up here when you record a membership.</p></Panel>;
  const contactOf = (p) => (contacts || []).find((c) => c.id === p.contact);
  return (
    <Panel T={T} title={`Dues to thank (${rows.length})`} head={<label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, color: T.textMuted }}>Letter
        <select aria-label="Dues thank-you letter" value={(ctx.orgInfo || {}).duesAckTemplateId || ""} onChange={(e) => ctx.setOrgInfo && ctx.setOrgInfo({ ...(ctx.orgInfo || {}), duesAckTemplateId: e.target.value })} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, color: T.text, padding: "4px 6px", fontSize: 14 }}>
          <option value="">{(() => { const t = duesAckTemplate({ ...ctx, orgInfo: { ...(ctx.orgInfo || {}), duesAckTemplateId: "" } }); return t ? `Automatic (${t.name})` : "Built-in letter"; })()}</option>
          {(ctx.letterTemplates || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.55 }}>Dues payments that haven{"\u2019"}t had a thank-you or receipt yet. Printing one asks {"\u201c"}Mark as sent?{"\u201d"} and then takes it off this list.</p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr>{["Date", "Member", "For", "Amount", "Receipt", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
        <tbody>{rows.map((p) => { const c = contactOf(p); return (
          <tr key={p.id} style={{ borderBottom: `1px solid ${T.border}` }}>
            <Td T={T}>{fmtAnyDate(p.date)}</Td>
            <Td T={T} name>{c ? <button onClick={() => ctx.openContact && ctx.openContact(c.id)} style={{ background: "none", border: "none", padding: 0, color: T.text, fontWeight: 600, cursor: "pointer", fontSize: 14 }}>{fullName(c)}</button> : (p.who || "")}</Td>
            <Td T={T}>{p.what}</Td><Td T={T}>{money(Number(p.amt) || 0)}</Td>
            <Td T={T}><span style={{ fontFamily: "monospace", fontSize: 14 }}>{p.receiptNo ? "#" + p.receiptNo : ""}</span></Td>
            <Td T={T}><span style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button onClick={() => ackDues(p, c, ctx)} style={btn(T, "secondary", "sm")}>Print thank-you</button>
              <button onClick={() => markDuesThanked(p, ctx)} title="Thanked in person, by phone or by email" style={linkBtn(T)}>Mark thanked</button>
            </span></Td>
          </tr>); })}</tbody>
      </table>
    </Panel>
  );
}
function ackGift(g, contact, ctx, setDonations) {
  const c = ctx || {};
  const tpl = (c.letterTemplates || []).find((t) => t.id === (c.orgInfo || {}).ackTemplateId) || null;
  // the copy kept for reprinting holds each picture once (lib/ackcopy.js, 0.9.114)
  const done = (entry, html) => {
    const packed = html ? packAck(html) : null;
    if (packed && c.setAckImages && Object.keys(packed.images).length) c.setAckImages((prev) => ({ ...(prev || {}), ...packed.images }));
    setDonations((prev) => prev.map((x) => x.id === g.id ? { ...x, ack: true, ackDate: entry.date, ackTemplate: entry.template || "", ...(packed ? { ackCopy: c.setAckImages ? packed.html : html } : {}) } : x));
  };
  if (isInkind(g)) printInkindReceipt(g, contact, (entry) => done(entry, null));
  else printGiftAck(g, contact, { template: tpl, mergeOpts: { orgInfo: c.orgInfo, levels: c.levels, contacts: c.contacts, customFields: c.customFields || [] }, onSent: done });
}
// Several thank-yous in one go (0.9.122): one letter to a page, each filled from its own gift, donated items
// with their receipt. "Mark as sent" after printing marks every one of them thanked and keeps each copy.
function ackGifts(list, contactOf, ctx, setDonations) {
  if (list.length === 1) { ackGift(list[0], contactOf(list[0]), ctx, setDonations); return; }
  const c = ctx || {};
  const template = (c.letterTemplates || []).find((t) => t.id === (c.orgInfo || {}).ackTemplateId) || null;
  const mergeOpts = { orgInfo: c.orgInfo, levels: c.levels, contacts: c.contacts, customFields: c.customFields || [] };
  const made = list.map((g) => ({ g, html: isInkind(g) ? inkindReceiptHTML(g, contactOf(g)) : giftAckHTML(g, contactOf(g), { template, mergeOpts }) }));
  printHTML(`Thank-you letters (${list.length})`, made.map((m) => `<div class="label-sheet">${m.html}</div>`).join(""), undefined, {
    kind: "ack", name: `Thank-you letters for ${list.length} gifts`, template: (template && template.name) || "Built-in thank-you", templateId: template && template.id,
    ids: Array.from(new Set(list.map((g) => (contactOf(g) || {}).id).filter(Boolean))),
    onSent: (entry) => {
      const done = new Map(); const images = {};
      made.forEach(({ g, html }) => { const p = isInkind(g) ? null : packAck(html); if (p) Object.assign(images, p.images); done.set(g.id, { ack: true, ackDate: entry.date, ackTemplate: isInkind(g) ? "In-kind receipt" : (entry.template || ""), ...(p ? { ackCopy: c.setAckImages ? p.html : html } : {}) }); });
      if (c.setAckImages && Object.keys(images).length) c.setAckImages((prev) => ({ ...(prev || {}), ...images }));
      setDonations((prev) => prev.map((x) => done.has(x.id) ? { ...x, ...done.get(x.id) } : x));
    } });
}
// ── Batch entry: a stack of checks typed in one go, totalled against the deposit slip ──
function BatchGiftEntry({ T, contacts, onSave, onClose }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const [date, setDate] = useState(todayISO());
  const [fund, setFund] = useState("General");
  const [method, setMethod] = useState("Check");
  const [appealId, setAppealId] = useState("");
  const [slip, setSlip] = useState("");
  const blankRow = () => ({ k: Math.random().toString(36).slice(2), contactId: "", amount: "", check: "" });
  const [rows, setRows] = useState([blankRow(), blankRow(), blankRow()]);
  const setRow = (k, patch) => setRows((rs) => { const next = rs.map((x) => x.k === k ? { ...x, ...patch } : x); return next[next.length - 1].contactId || next[next.length - 1].amount ? [...next, blankRow()] : next; });
  const ready = rows.filter((x) => x.contactId && Number(x.amount) > 0);
  const total = ready.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const slipN = Number(slip) || 0; const diff = Math.round((slipN - total) * 100) / 100;
  const partial = rows.filter((x) => (x.contactId || x.amount) && !(x.contactId && Number(x.amount) > 0)).length;
  const inp = { width: "100%", boxSizing: "border-box", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 14, color: T.text, outline: "none" };
  const save = () => {
    if (!ready.length) return;
    onSave(ready.map((x, i) => { const c = (contacts || []).find((y) => y.id === x.contactId); return { id: "d" + Date.now() + i + Math.random().toString(36).slice(2, 4), contact: fullName(c), contactId: c.id, anonymous: false, amount: Number(x.amount), fund, method, date, ack: false, ...(x.check.trim() ? { checkNumber: x.check.trim(), note: `Check #${x.check.trim()}` } : {}), ...(appealId ? { appealId } : {}) }; }));
  };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 20px", overflowY: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 720, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 32px rgba(0,0,0,.35)", padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Enter a batch of gifts</div>
        <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 12px" }}>For a stack of checks: set what they have in common once, then type each donor and amount. A new line appears as you fill the last one.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ flex: "0 0 150px" }}><label style={lblS(T)}>Date received</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inp} /></div>
          <div style={{ flex: "1 1 130px" }}><label style={lblS(T)}>Fund</label><select value={fund} onChange={(e) => setFund(e.target.value)} style={inp}>{fundNames(ctx.orgInfo).map((f) => <option key={f}>{f}</option>)}</select></div>
          <div style={{ flex: "1 1 120px" }}><label style={lblS(T)}>Method</label><select value={method} onChange={(e) => setMethod(e.target.value)} style={inp}>{DONATION_METHODS.filter((m) => m !== "In-kind").map((m) => <option key={m}>{m}</option>)}</select></div>
          <div style={{ flex: "1 1 160px" }}><label style={lblS(T)}>Appeal (optional)</label><select value={appealId} onChange={(e) => setAppealId(e.target.value)} style={inp}><option value="">None</option>{(ctx.appeals || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div style={{ flex: "0 0 140px" }}><label style={lblS(T)}>Deposit slip total</label><input aria-label="Deposit slip total" value={slip} onChange={(e) => setSlip(e.target.value)} inputMode="decimal" placeholder="optional" style={inp} /></div>
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr>{["Donor", "Amount", "Check #"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map((x, i) => (
            <tr key={x.k}>
              <td style={{ padding: "4px 6px 4px 0" }}><MemberSearch T={T} contacts={contacts || []} value={x.contactId} onPick={(id) => setRow(x.k, { contactId: id })} /></td>
              <td style={{ padding: "4px 6px", width: 120 }}><input aria-label={`Amount ${i + 1}`} value={x.amount} onChange={(e) => setRow(x.k, { amount: e.target.value })} inputMode="decimal" placeholder="0.00" style={inp} /></td>
              <td style={{ padding: "4px 0 4px 6px", width: 110 }}><input aria-label={`Check number ${i + 1}`} value={x.check} onChange={(e) => setRow(x.k, { check: e.target.value })} style={inp} /></td>
            </tr>))}</tbody>
        </table>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontSize: 14.5, color: T.text }}><strong>{ready.length}</strong> gift{ready.length === 1 ? "" : "s"} {"\u00b7"} <strong>{money(total)}</strong>
            {slipN > 0 && <span style={{ marginLeft: 8, color: diff === 0 ? T.green : T.orange, fontWeight: 700 }}>{diff === 0 ? "\u2713 matches the deposit slip" : `${money(Math.abs(diff))} ${diff > 0 ? "short of" : "over"} the deposit slip`}</span>}
            {partial > 0 && <span style={{ display: "block", fontSize: 14, color: T.orange }}>{partial} line{partial === 1 ? " needs" : "s need"} both a donor and an amount</span>}</div>
          <div style={{ display: "flex", gap: 8 }}><button onClick={onClose} style={btn(T, "secondary")}>Cancel</button><button onClick={save} disabled={!ready.length || partial > 0} style={{ ...btn(T), opacity: ready.length && !partial ? 1 : 0.5 }}>Save {ready.length} gift{ready.length === 1 ? "" : "s"}</button></div>
        </div>
      </div>
    </div>
  );
}
// ── Funds: the list gifts are coded to, each with an optional accounting code ──
// Renaming a fund moves its gifts with it (as renaming a membership level moves its members).
function FundsEditor({ T, donations, setDonations }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const o = ctx.orgInfo || {};
  const used = Array.from(new Set((donations || []).map((d) => d.fund).filter(Boolean)));
  const funds = Array.isArray(o.funds) && o.funds.length ? o.funds : Array.from(new Set([...DONATION_FUNDS, ...used])).map((name) => ({ name, code: "" }));
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const save = (list) => ctx.setOrgInfo && ctx.setOrgInfo({ ...o, funds: list });
  const count = (name) => (donations || []).filter((d) => d.fund === name).length;
  const rename = (i, to) => {
    const from = funds[i].name; to = String(to || "").trim();
    if (!to || to === from) return;
    if (funds.some((f, j) => j !== i && f.name.toLowerCase() === to.toLowerCase())) { appAlert(`There is already a fund named \u201c${to}\u201d.`); return; }
    save(funds.map((f, j) => j === i ? { ...f, name: to } : f));
    if (count(from) && setDonations) setDonations((prev) => prev.map((d) => d.fund === from ? { ...d, fund: to } : d));
  };
  const add = () => { const n = newName.trim(); if (!n) return; if (funds.some((f) => f.name.toLowerCase() === n.toLowerCase())) { appAlert(`There is already a fund named \u201c${n}\u201d.`); return; } save([...funds, { name: n, code: "" }]); setNewName(""); };
  const remove = (i) => { const n = count(funds[i].name); appConfirm(n ? `Remove \u201c${funds[i].name}\u201d from the list? Its ${n} gift${n === 1 ? " keeps" : "s keep"} the fund name; you just won\u2019t be able to pick it for new gifts.` : `Remove \u201c${funds[i].name}\u201d?`).then((ok) => { if (ok) save(funds.filter((_, j) => j !== i)); }); };
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 14, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="Funds" head={<button onClick={() => setOpen(!open)} style={linkBtn(T)}>{open ? "Done" : "Edit funds"}</button>}>
      {!open ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>{funds.map((f) => f.name + (f.code ? ` (${f.code})` : "")).join(" \u00b7 ")}</p> : <>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr>{["Fund", "Account code", "Gifts", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{funds.map((f, i) => (
            <tr key={f.name + i} style={{ borderBottom: `1px solid ${T.border}` }}>
              <td style={{ padding: "6px 8px" }}><input aria-label={`Fund name ${f.name}`} defaultValue={f.name} onBlur={(e) => rename(i, e.target.value)} style={{ ...inp, width: "100%" }} /></td>
              <td style={{ padding: "6px 8px", width: 150 }}><input aria-label={`Account code for ${f.name}`} value={f.code || ""} onChange={(e) => save(funds.map((x, j) => j === i ? { ...x, code: e.target.value } : x))} placeholder="e.g. 4010" style={{ ...inp, width: "100%" }} /></td>
              <td style={{ padding: "6px 8px", width: 70, color: T.textMuted }}>{count(f.name)}</td>
              <td style={{ padding: "6px 8px", width: 70 }}><button onClick={() => remove(i)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></td>
            </tr>))}</tbody>
        </table>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}><input aria-label="New fund name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New fund" style={inp} /><button onClick={add} style={btn(T, "secondary", "sm")}>+ Add fund</button></div>
        <p style={tiny(T)}>Account codes go into Reports {"\u2192"} Financial {"\u2192"} Accounting export, so your bookkeeper can post each gift to the right account. Renaming a fund moves its gifts with it.</p>
      </>}
    </Panel>
  );
}
function GivingPage({ T, contacts, donations, setDonations, addActivity, payments, intent }) {
  const ctx = React.useContext(HestiaCtx);
  const [showEntry, setShowEntry] = useState(intent && intent.record ? intent.kind || true : false);
  const [batchEntry, setBatchEntry] = useState(false); // quick entry for a stack of checks
  const [editRec, setEditRec] = useState(null);
  const [q, setQ] = useState("");
  const [fundFilter, setFundFilter] = useState("All");
  const SHOW = ["All gifts", "Needs a thank-you", "This year"];
  const [showFilter, setShowFilter] = useState(intent && SHOW.includes(intent.show) ? intent.show : "All gifts");
  React.useEffect(() => { if (!intent) return; if (SHOW.includes(intent.show)) setShowFilter(intent.show); if (intent.record) setShowEntry(intent.kind || true); }, [intent && intent.at]);

  const [tab, setTab] = useState("gifts");
  const [ticked, setTicked] = useState(() => new Set());
  const contactOf = (d) => d.contactId ? (contacts || []).find((c) => c.id === d.contactId) : (contacts || []).find((c) => fullName(c) === d.contact);
  const addDonation = (d, then) => {
    const rec = withReceipt(d, donations, ctx.deletedBin);
    setDonations((prev) => [rec, ...prev]);
    if (then === "thank") ackGift(rec, contactOf(rec), ctx, setDonations);
    if (addActivity) addActivity({ kind: "donation_added", who: d.contact, desc: `Recorded donation ${money(d.amount)} to ${d.fund} fund on ${d.date}${d.anonymous ? " (anonymous)" : ""}` });
    setShowEntry(false);
  };
  const updateDonation = (d) => {
    setDonations((prev) => prev.map((x) => x.id === d.id ? d : x));
    if (addActivity) addActivity({ kind: "donation_edited", who: d.contact, desc: `Edited donation ${money(d.amount)} on ${d.date}` });
    setEditRec(null);
  };
  const deleteDonation = (d) => {
    appConfirm(`Delete this ${money(d.amount)} gift to ${d.fund || "the general fund"} from ${fmtAnyDate(d.date)}?\n\nIt will be removed from giving totals and reports. You can restore it from Settings → Recently deleted.`).then((ok) => {
      if (!ok) return;
      if (ctx.binPut) ctx.binPut({ kind: "donation", label: `${money(d.amount)} gift from ${d.contact || "Anonymous"} (${fmtAnyDate(d.date)})`, record: d });
      setDonations((prev) => prev.filter((x) => x.id !== d.id));
      if (addActivity) addActivity({ kind: "donation_deleted", who: d.contact, desc: `Deleted donation ${money(d.amount)} on ${d.date}` });
    });
  };
  // "Send ack" here previously just flipped the ack flag with nothing ever
  // printed \u2014 the donor would be marked thanked without actually being
  // thanked. Now prints the same acknowledgment letter the contact's own
  // Giving panel produces, then marks it acknowledged.
  const ackDonation = (d) => {
    ackGift(d, contactOf(d), ctx, setDonations);
  };

  const ds = donations || [];
  const filtered = ds.filter((d) => {
    if (fundFilter !== "All" && d.fund !== fundFilter) return false;
    if (showFilter === "Needs a thank-you" && (d.ack || d.anonymous || d.contact === "Anonymous")) return false;
    if (showFilter === "This year" && !(toISODate(d.date) || "").startsWith(String(new Date().getFullYear()))) return false;
    if (!q) return true;
    const sq = q.toLowerCase();
    return (d.contact || "").toLowerCase().includes(sq) || (d.fund || "").toLowerCase().includes(sq) || (d.date || "").includes(sq);
  });

  const total = filtered.reduce((a, d) => a + (Number(d.amount) || 0), 0);
  // 50 gifts at a time, like Contacts (0.9.114): drawing all of them made the page slow to open
  // once there were thousands (15,000 gifts took 3 seconds and 225,000 page elements).
  const GIFTS_PER_PAGE = 50;
  const [giftPage, setGiftPage] = useState(0);
  React.useEffect(() => { setGiftPage(0); }, [q, fundFilter, showFilter]);
  const giftPages = Math.max(1, Math.ceil(filtered.length / GIFTS_PER_PAGE));
  const gp = Math.min(giftPage, giftPages - 1);
  const shownGifts = filtered.slice(gp * GIFTS_PER_PAGE, gp * GIFTS_PER_PAGE + GIFTS_PER_PAGE);
  // Funds actually used in the data, not just the built-in list — otherwise
  // gifts in a fund like "In-kind" (from older in-kind dues) can’t be filtered.
  const fundList = Array.from(new Set([...fundNames(ctx.orgInfo), ...ds.map((d) => d.fund).filter(Boolean)]));
  // Cash and donated items are reported separately: the TV someone gave is
  // not money in the bank, and its value is the donor’s own estimate.
  const cashGifts = ds.filter((d) => !isInkind(d));
  const inkindGifts = ds.filter((d) => isInkind(d));
  const cashTotal = cashGifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const inkindTotal = inkindGifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const byFund = fundList.map((f) => ({ fund: f, total: cashGifts.filter((d) => d.fund === f).reduce((a, d) => a + (Number(d.amount) || 0), 0) })).filter((f) => f.total > 0);
  const toThank = (d) => !d.ack && !d.anonymous && d.contact !== "Anonymous";
  const unacked = ds.filter(toThank).length;
  const thisYear = String(new Date().getFullYear()); const inYear = (d) => (toISODate(d.date) || "").startsWith(thisYear);
  const yearCash = cashGifts.filter(inYear);
  const picked = filtered.filter((d) => ticked.has(d.id) && toThank(d)); // only what is on the list now
  const waiting = filtered.filter(toThank);
  const printList = picked.length ? picked : waiting;
  const tick = (id) => setTicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const what = (d) => [d.tribute ? `${d.tribute === "memory" ? "In memory of" : "In honor of"} ${d.honoree}` : (d.fund || "General"), isInkind(d) ? `Donated items${d.desc ? `: ${d.desc}` : ""}` : "", d.softCredit ? `credit: ${d.softCredit}` : "", d.note || d.ref || ""].filter(Boolean).join(" \u00b7 ");
  const recCount = new Set(ds.filter((d) => d.recurring).map((d) => d.contact || "Anonymous")).size;

  const selStyle = { border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, background: T.bg, color: T.text, padding: "8px 11px", minHeight: 40, fontSize: 14.5 };

  return (
    <Page T={T} help={HELP.giving} title="Giving" sub={ds.length === 0 ? "Gifts of money and donated items." : `${money(yearCash.reduce((a, d) => a + (Number(d.amount) || 0), 0))} from ${yearCash.length} gift${yearCash.length === 1 ? "" : "s"} in ${thisYear}. ${unacked ? `${unacked} still to thank.` : "Everyone has been thanked."}`}
      action={<><button onClick={() => setBatchEntry(true)} style={btn(T, "secondary")}>Enter a stack of checks</button><button onClick={() => setShowEntry(true)} style={btn(T)}>Record gift</button></>}>
      {batchEntry && <BatchGiftEntry T={T} contacts={contacts} onSave={(list) => { setDonations((prev) => { let next = prev; list.forEach((d) => { next = [withReceipt(d, next, ctx.deletedBin), ...next]; }); return next; }); if (addActivity) addActivity({ kind: "donation_added", who: `${list.length} gifts`, desc: `Recorded a batch of ${list.length} gifts, ${money(list.reduce((a, d) => a + d.amount, 0))}` }); setBatchEntry(false); }} onClose={() => setBatchEntry(false)} />}
      <Tabs T={T} label="Giving" value={tab} onChange={setTab} tabs={[{ id: "gifts", label: "Gifts" }, { id: "recurring", label: "Recurring donors", count: recCount || "" }, { id: "funds", label: "Funds and appeals" }]} />

      {tab === "recurring" && (() => {
        const recDonors = ds.filter((d) => d.recurring);
        if (!recDonors.length) return <Panel T={T} title="No recurring donors yet"><p style={{ margin: 0, color: T.textMuted, fontSize: 14.5 }}>Tick {"\u201c"}Recurring donation{"\u201d"} when you record a gift someone gives regularly, and Hestia tells you when the next one is late.</p></Panel>;
        const expected = recurringExpected(ds); // when each recurring donor's next gift is due (nothing is done about it on its own)
        const byDonor = new Map();
        recDonors.forEach((d) => {
          const key = d.contact || "Anonymous";
          if (!byDonor.has(key)) byDonor.set(key, { name: key, contactId: d.contactId, freq: d.recurFreq || "monthly", amount: d.amount, lastDate: d.date, count: 0 });
          const r = byDonor.get(key);
          r.count++;
          if ((d.date || "") > (r.lastDate || "")) { r.lastDate = d.date; r.amount = d.amount; }
        });
        return (
          <Panel T={T} title="Recurring donors" head={<Badge T={T} tone={T.accent}>{byDonor.size}</Badge>}>
            {[...byDonor.values()].map((r) => (
              <div key={r.name} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 14 }}>
                <span style={{ fontWeight: 600 }}>{r.name}</span>
                <span style={{ color: T.textMuted }}>{money(r.amount)} {r.freq} · last {fmtAnyDate(r.lastDate)} · {r.count} gift{r.count === 1 ? "" : "s"}{(() => { const ex = expected.find((x) => x.name === r.name || x.contactId === r.contactId); return ex ? <span style={{ color: ex.overdue ? T.orange : T.textMuted, fontWeight: ex.overdue ? 700 : 400 }}> · {ex.overdue ? "overdue \u2014 expected" : "next expected"} {fmtAnyDate(ex.expected)}</span> : null; })()}</span>
              </div>
            ))}
          </Panel>
        );
      })()}


      {tab === "gifts" && <>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <Chips T={T} label="Show" value={showFilter} onChange={setShowFilter} options={[{ id: "Needs a thank-you", label: "To thank", n: unacked }, { id: "This year", label: thisYear, n: ds.filter(inYear).length }, { id: "All gifts", label: "All gifts", n: ds.length }]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search donor, fund, date…" aria-label="Search gifts" style={{ ...selStyle, flex: "1 1 200px", minWidth: 160 }} />
        {fundList.length > 1 && <select aria-label="Fund" value={fundFilter} onChange={(e) => setFundFilter(e.target.value)} style={selStyle}><option value="All">All funds</option>{fundList.map((f) => <option key={f}>{f}</option>)}</select>}
      </div>
      {waiting.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 14, padding: "12px 16px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg }}>
          <button onClick={() => ackGifts(printList, contactOf, ctx, setDonations)} style={btn(T)}>{picked.length ? `Print ${picked.length} thank-you${picked.length === 1 ? "" : "s"}` : waiting.length === 1 ? "Print 1 thank-you" : `Print all ${waiting.length} thank-yous`}</button>
          <label style={{ fontSize: 14.5, color: T.textMuted, display: "flex", alignItems: "center", gap: 8 }}>Letter
            <select aria-label="Thank-you letter" value={(ctx.orgInfo || {}).ackTemplateId || ""} onChange={(e) => ctx.setOrgInfo && ctx.setOrgInfo({ ...(ctx.orgInfo || {}), ackTemplateId: e.target.value })} style={selStyle}>
              <option value="">Built-in letter</option>
              {(ctx.letterTemplates || []).filter((t) => t.kind !== "email").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <span style={{ fontSize: 14, color: T.textMuted }}>{picked.length ? "" : "Tick gifts below to print only some."}</span>
        </div>)}
      <Panel T={T}>
        {(q || fundFilter !== "All" || showFilter !== "All gifts") && <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 8 }}>{filtered.length} of {ds.length} {"\u00b7"} {money(total)}</div>}
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "26px 0", color: T.textMuted }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: T.text }}>{ds.length === 0 ? "No gifts recorded yet" : showFilter === "Needs a thank-you" && !q && fundFilter === "All" ? "Everyone has been thanked" : "No gifts match"}</div>
            {ds.length === 0 && <button onClick={() => setShowEntry(true)} style={{ ...btn(T), marginTop: 14 }}>Record gift</button>}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr><th style={{ width: 34 }}><span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Pick</span></th>{["Donor", "Amount", "Date", "For", "Thanked", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{shownGifts.map((d) => { const need = toThank(d); const copyOf = () => printHTML(`Acknowledgment (copy), ${d.contact || ""}`, unpackAck(d.ackCopy, ctx.ackImages)); return (
              <tr key={d.id} data-gift={d.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={{ padding: "9px 0 9px 4px" }}>{need && <input type="checkbox" checked={ticked.has(d.id)} onChange={() => tick(d.id)} aria-label={`Pick the gift from ${d.contact}`} />}</td>
                <Td T={T} name>{d.anonymous ? <span style={{ fontStyle: "italic", fontWeight: 500 }}>Anonymous donor</span> : contactOf(d) && ctx.openContact ? <button onClick={() => ctx.openContact(contactOf(d).id)} style={{ background: "none", border: "none", padding: 0, color: T.text, fontWeight: 600, fontSize: 14.5, textAlign: "left" }}>{d.contact}</button> : d.contact}</Td>
                <Td T={T}>{isInkind(d) ? (Number(d.amount) > 0 ? <span title="Donated items: the donor's own estimate">{money(Number(d.amount))} est.</span> : "Items") : money(Number(d.amount) || 0)}</Td>
                <Td T={T}><span style={{ whiteSpace: "nowrap" }}>{fmtAnyDate(d.date)}</span><span style={{ display: "block", fontSize: 14, color: T.textDim, whiteSpace: "nowrap" }}>{[isInkind(d) ? "" : d.method === "Check" && d.checkNumber ? `Check ${d.checkNumber}` : d.method, d.receiptNo ? `#${d.receiptNo}` : ""].filter(Boolean).join(" \u00b7 ")}</span></Td>
                <Td T={T}><span style={{ display: "block", maxWidth: 360 }}>{what(d)}</span></Td>
                <Td T={T}>{d.ack ? <span title={d.ackTemplate ? `Letter: ${d.ackTemplate}` : undefined} style={{ whiteSpace: "nowrap" }}>{d.ackDate ? fmtAnyDate(d.ackDate) : "Yes"}</span> : need ? <strong style={{ color: T.orange }}>Not yet</strong> : <span style={{ color: T.textMuted }}>No name</span>}</Td>
                <Td T={T}><span style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center" }}>
                  {need && <button onClick={() => ackDonation(d)} style={{ ...btn(T, "secondary", "sm"), whiteSpace: "nowrap" }}>{isInkind(d) ? "Print receipt" : "Print thank-you"}</button>}
                  <RowMenu T={T} label={`More for the gift from ${d.anonymous ? "an anonymous donor" : d.contact}`} items={[
                    { label: "Edit", onClick: () => setEditRec({ ...d }) },
                    need && { label: "Already thanked", onClick: () => setDonations((prev) => prev.map((x) => x.id === d.id ? { ...x, ack: true, ackDate: todayISO(), ackTemplate: "Thanked another way" } : x)) },
                    d.anonymous && !d.ack && { label: isInkind(d) ? "Print receipt" : "Print thank-you", onClick: () => ackDonation(d) },
                    d.ack && !isInkind(d) && d.ackCopy && { label: "Reprint letter", onClick: copyOf },
                    d.ack && isInkind(d) && { label: "Reprint receipt", onClick: () => printInkindReceipt(d, contactOf(d)) },
                    d.tribute && { label: d.tributeNotified ? `Tribute notice (sent ${fmtAnyDate(d.tributeNotified)})` : "Tribute notice", onClick: () => printTributeNotice(d, d.contactId ? contactOf(d) : null, (entry) => setDonations((prev) => prev.map((x) => x.id === d.id ? { ...x, tributeNotified: entry.date } : x))) },
                    { label: "Delete", danger: true, onClick: () => deleteDonation(d) }]} />
                </span></Td>
              </tr>); })}</tbody>
          </table>
        )}
        {filtered.length > GIFTS_PER_PAGE && (
          <div data-gift-pager style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0 4px", marginTop: 6 }}>
            <span style={{ fontSize: 14, color: T.textMuted }}>Showing {gp * GIFTS_PER_PAGE + 1}–{Math.min(gp * GIFTS_PER_PAGE + GIFTS_PER_PAGE, filtered.length)} of {filtered.length}</span>
            <span style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setGiftPage(Math.max(0, gp - 1))} disabled={gp === 0} style={{ ...btn(T, "secondary", "sm"), opacity: gp === 0 ? 0.4 : 1 }}>‹ Prev</button>
              <span style={{ fontSize: 14, color: T.textMuted, alignSelf: "center" }}>Page {gp + 1} of {giftPages}</span>
              <button onClick={() => setGiftPage(Math.min(giftPages - 1, gp + 1))} disabled={gp >= giftPages - 1} style={{ ...btn(T, "secondary", "sm"), opacity: gp >= giftPages - 1 ? 0.4 : 1 }}>Next ›</button>
            </span>
          </div>
        )}
      </Panel>

      </>}
      {tab === "funds" && <>
        {(byFund.length > 0 || inkindGifts.length > 0) && <Panel T={T} title="Given to each fund, all years">
          {byFund.map(({ fund, total: t }) => <div key={fund} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 14.5 }}><span>{fund}</span><strong>{money(t)}</strong></div>)}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 14.5 }}><span>All money gifts ({cashGifts.length})</span><strong>{money(cashTotal)}</strong></div>
          {inkindGifts.length > 0 && <div title="Donated goods. Values are the donors’ own estimates and are not money received." style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 14.5, color: T.textMuted }}><span>Donated items ({inkindGifts.length}), donors{"\u2019"} own estimates</span><span>{money(inkindTotal)}</span></div>}
        </Panel>}
        <FundsEditor T={T} donations={donations} setDonations={setDonations} />
        <AppealsPanel T={T} donations={ds} />
      </>}

      {/* Entry modal */}
      {showEntry && <DonationEntryModal T={T} contacts={contacts} initial={showEntry === "object" ? { inkind: true, museumObject: true } : undefined} onSave={addDonation} canThank onClose={() => setShowEntry(false)} />}
      {editRec && <DonationEntryModal T={T} contacts={contacts} initial={editRec} onSave={updateDonation} onClose={() => setEditRec(null)} />}
    </Page>
  );
}
// ── Appeals (letters, events, campaigns) that gifts can be credited to ──
function AppealsPanel({ T, donations }) {
  const ctx = React.useContext(HestiaCtx);
  const appeals = ctx.appeals || [];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", date: todayISO(), cost: "" });
  const raised = (id) => (donations || []).filter((d) => d.appealId === id && !isInkind(d)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const count = (id) => (donations || []).filter((d) => d.appealId === id).length;
  const add = () => { if (!draft.name.trim()) return; ctx.setAppeals((prev) => [...(prev || []), { id: "ap" + Date.now(), name: draft.name.trim(), date: draft.date, cost: draft.cost }]); setDraft({ name: "", date: todayISO(), cost: "" }); };
  const edit = (id, patch) => ctx.setAppeals((prev) => prev.map((a) => a.id === id ? { ...a, ...patch } : a));
  const remove = async (a) => {
    const n = count(a.id);
    if (!await appConfirm(n ? `Delete the appeal “${a.name}”? ${n} gift(s) are credited to it; they stay in Giving but will show “no appeal”.` : `Delete the appeal “${a.name}”?`)) return;
    ctx.setAppeals((prev) => prev.filter((x) => x.id !== a.id));
  };
  return (
    <Panel T={T} title="Appeals" head={<button onClick={() => setOpen(!open)} style={linkBtn(T)}>{open ? "Hide" : `Manage (${appeals.length})`}</button>}>
      {!open ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>Letters, events, and campaigns you credit gifts to. {appeals.length ? appeals.slice(-3).map((a) => `${a.name}: ${money(raised(a.id))}`).join(" · ") : "None yet."}</p> : (
        <>
          {appeals.map((a) => (
            <div key={a.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
              <input value={a.name} onChange={(e) => edit(a.id, { name: e.target.value })} style={{ flex: "2 1 180px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 14 }} />
              <input type="date" value={a.date || ""} onChange={(e) => edit(a.id, { date: e.target.value })} style={{ flex: "0 0 150px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 14 }} />
              <input value={a.cost || ""} onChange={(e) => edit(a.id, { cost: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="cost $" style={{ flex: "0 0 90px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 14 }} />
              <span style={{ fontSize: 14, color: T.textMuted, flex: "1 1 120px" }}>{count(a.id)} gifts · {money(raised(a.id))}</span>
              <button onClick={() => remove(a)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. 2026 year-end letter" style={{ flex: "2 1 180px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 9px", fontSize: 14 }} />
            <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} style={{ flex: "0 0 150px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 9px", fontSize: 14 }} />
            <input value={draft.cost} onChange={(e) => setDraft({ ...draft, cost: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="cost $ (optional)" style={{ flex: "0 0 120px", border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, padding: "7px 9px", fontSize: 14 }} />
            <button onClick={add} disabled={!draft.name.trim()} style={btn(T, "secondary", "sm")}>Add appeal</button>
          </div>
        </>
      )}
    </Panel>
  );
}
// ── Donation entry / edit modal ──
function DonationEntryModal({ T, contacts, initial, onSave, onClose, canThank }) {
  const ctx = React.useContext(HestiaCtx);
  const editing = !!(initial && initial.id); // a prefill (contact only, no id) is a NEW donation
  const [anonymous, setAnonymous] = useState(initial?.anonymous || false);
  // Prefer contactId (how donations link now) over re-matching the stored
  // name \u2014 if the donor was renamed since this gift was recorded, matching
  // by name would fail and the edit form would open with no contact selected,
  // even though the record is correctly linked.
  const initialLinked = initial && initial.contactId ? (contacts || []).find((c) => c.id === initial.contactId) : null;
  const [mode, setMode] = useState(initial && (initial.id || initial.contact) ? (initial.anonymous ? "anonymous" : ((initialLinked || contacts.find((c) => fullName(c) === initial.contact)) ? "existing" : "name")) : "existing");
  const [contactId, setContactId] = useState(() => {
    if (!initial || initial.anonymous) return "";
    if (initialLinked) return initialLinked.id;
    const c = (contacts || []).find((c) => fullName(c) === initial.contact);
    return c ? c.id : "";
  });
  const [donorName, setDonorName] = useState(initial?.anonymous ? "" : (initial?.contact || ""));
  const [amount, setAmount] = useState(initial ? String(initial.amount || "") : "");
  const [fund, setFund] = useState(initial?.fund || "General");
  const [method, setMethod] = useState(initial?.method || "Cash");
  const [date, setDate] = useState(initial?.date || todayISO());
  const [tribute, setTribute] = useState(initial?.tribute || "none");
  const [honoree, setHonoree] = useState(initial?.honoree || "");
  const [notify, setNotify] = useState(initial?.notify || "");
  const [note, setNote] = useState(initial?.note || "");
  // Soft credit: the gift's money belongs to the donor above, but a second
  // person gets recognition for it — the member who asked their employer to
  // give, or the board member who secured a company cheque. Reporting can
  // then thank the right people without double-counting the money.
  const [softCredit, setSoftCredit] = useState(initial?.softCredit || "");
  const [softCreditId, setSoftCreditId] = useState(initial?.softCreditId || "");
  // a gift toward an open pledge of this donor (one open pledge is picked for a new gift; editable)
  const openPledges = mode === "existing" && contactId ? pledgesOf((contacts || []).find((c) => c.id === contactId)).filter((p) => (isOpen(p) || p.id === initial?.pledgeId) && p.id !== "legacy") : []; // (a gift already counted toward a finished pledge stays on it when edited)
  const [pledgeChoice, setPledgeChoice] = useState(initial && initial.id ? (initial.pledgeId || "") : null);
  const towardPledge = pledgeChoice === null ? (openPledges.length === 1 ? openPledges[0].id : "") : pledgeChoice;
  const [recurring, setRecurring] = useState(initial?.recurring || false);
  const [recurFreq, setRecurFreq] = useState(initial?.recurFreq || "monthly");
  // Gift of money vs donated goods (in-kind). In-kind gifts get a description
  // and a non-cash receipt; any value is the donor's own estimate.
  const [kind, setKind] = useState(isInkind(initial) ? "inkind" : "money");
  const [desc, setDesc] = useState(initial?.desc || "");
  const [condition, setCondition] = useState(initial?.condition || "");
  const [quidDesc, setQuidDesc] = useState(initial?.quidDesc || "");
  // a donated museum object (78): the donor side only; the object itself is catalogued in the collections system
  const [isObject, setIsObject] = useState(!!initial?.museumObject);
  const [accession, setAccession] = useState(initial?.accession || "");
  const [deedDate, setDeedDate] = useState(initial?.deedDate || "");
  const [quidValue, setQuidValue] = useState(initial?.quidValue ? String(initial.quidValue) : "");
  const inkind = kind === "inkind";
  const [appealId, setAppealId] = useState(initial?.appealId || "");
  const [newAppeal, setNewAppeal] = useState("");
  const [addToSupplies, setAddToSupplies] = useState(false);
  const [checkNumber, setCheckNumber] = useState(initial?.checkNumber ? String(initial.checkNumber) : "");
  // what most gifts don't need is behind one button; it is open when this gift uses any of it
  const [more, setMore] = useState(() => !!(initial && ((initial.fund && initial.fund !== "General") || initial.appealId || initial.softCredit || initial.recurring || initial.tribute || initial.note || initial.quidDesc)));

  const isAnon = mode === "anonymous";
  const donor = isAnon ? "Anonymous" : mode === "existing" ? (contactId ? fullName((contacts || []).find((c) => c.id === contactId)) || "" : "") : donorName.trim();
  const canSave = (isAnon || donor) && !!date && (inkind ? !!desc.trim() && !(Number(amount) < 0) : Number(amount) > 0) && (tribute === "none" || honoree.trim());

  const save = (then) => {
    const dateStr = toISODate(date) || date; // store ISO; screens format via fmtAnyDate
    // Opt-in: put donated equipment on the Supplies and Equipment list too.
    if (inkind && addToSupplies && !editing && ctx.setInventory) {
      const first = desc.trim().split(/\n/)[0].slice(0, 80);
      ctx.setInventory((prev) => [{ id: "inv" + Date.now(), name: first || "Donated item", cat: "Donated", location: "", qty: 1, value: Number(amount) || 0, acquired: dateStr, source: "Donated", vendor: isAnon ? "Anonymous" : donor, notes: `Donated in-kind${condition ? " · condition: " + condition : ""}. ${desc.trim()}`.trim() }, ...(prev || [])]);
    }
    // An edit starts from the gift as it was: the thank-you date, letter used and stored copy, "family
    // notified", the in-kind dues link and the check number aren't on this form and used to be lost.
    onSave({
      ...(editing ? initial : {}),
      ...(editing && !inkind ? { duesInkind: undefined } : {}),
      id: initial?.id || ("d" + Date.now() + Math.random().toString(36).slice(2, 5)),
      contact: isAnon ? "Anonymous" : donor,
      // typing a different name makes it that person's gift: it used to stay linked to (and counted for) the old donor
      contactId: (!isAnon && mode === "existing" && contactId) ? contactId : (mode === "name" && donor !== (initial?.contact || "")) ? undefined : (initial?.contactId || undefined),
      anonymous: isAnon,
      amount: Number(amount) || 0,
      fund, method: inkind ? "In-kind" : (method === "In-kind" ? "Other" : method), date: dateStr, note: note.trim() || undefined, ack: initial?.ack || false,
      ...(initial?.receiptNo ? { receiptNo: initial.receiptNo } : {}),
      ...(softCredit.trim() ? { softCredit: softCredit.trim(), ...(softCreditId ? { softCreditId } : {}) } : { softCredit: undefined, softCreditId: undefined }),
      ...(!inkind && towardPledge && openPledges.some((p) => p.id === towardPledge) ? { pledgeId: towardPledge } : { pledgeId: undefined }),
      ...(tribute !== "none" ? { tribute, honoree: honoree.trim(), notify: notify.trim() } : { tribute: undefined, honoree: undefined, notify: undefined, tributeNotified: undefined }),
      ...(recurring && !inkind ? { recurring: true, recurFreq } : { recurring: undefined, recurFreq: undefined }),
      appealId: appealId || undefined,
      ...(inkind ? { inkind: true, desc: desc.trim(), condition: condition || undefined, quidDesc: quidDesc.trim() || undefined, quidValue: Number(quidValue) > 0 ? Number(quidValue) : undefined } : { inkind: undefined, desc: undefined, condition: undefined, quidDesc: undefined, quidValue: undefined }),
      ...(inkind && isObject ? { museumObject: true, accession: accession.trim() || undefined, deedDate: deedDate || undefined } : { museumObject: undefined, accession: undefined, deedDate: undefined }),
      checkNumber: !inkind && method === "Check" && checkNumber.trim() ? checkNumber.trim() : undefined,
    }, then === "thank" ? "thank" : undefined);
  };

  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 500, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 32px rgba(0,0,0,.35)", padding: 26, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 21, fontWeight: 800, marginBottom: 16 }}>{editing ? (inkind ? "Edit donated items" : "Edit gift") : "Record a gift"}</div>

        <div style={{ display: "flex", gap: 6, marginBottom: 16, padding: 4, background: T.bg, border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
          {[["money", "Money"], ["inkind", "Donated items"]].map(([v, label]) => (
            <button key={v} type="button" aria-pressed={kind === v} onClick={() => setKind(v)} style={{ flex: 1, minHeight: 36, borderRadius: T.radiusSm, border: "none", background: kind === v ? T.accentSoft : "transparent", color: T.text, fontWeight: kind === v ? 700 : 500, fontSize: 14.5 }}>{label}</button>
          ))}
        </div>

        <div style={{ marginBottom: 14 }}>
          {mode === "existing" && <>{lbl("Donor")}<MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} /></>}
          {mode === "name" && <>{lbl("Donor name")}<input value={donorName} onChange={(e) => setDonorName(e.target.value)} placeholder="First Last or organization name" style={fs} /></>}
          {isAnon && <div style={{ padding: "10px 14px", background: T.surfaceAlt, borderRadius: T.radiusMd, fontSize: 14.5 }}>This gift will be recorded with no donor name.</div>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", alignItems: "center", marginTop: 8 }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14.5 }}><input type="checkbox" checked={isAnon} onChange={(e) => setMode(e.target.checked ? "anonymous" : contactId || !donorName ? "existing" : "name")} />Anonymous</label>
            {!isAnon && <button type="button" onClick={() => setMode(mode === "name" ? "existing" : "name")} style={linkBtn(T)}>{mode === "name" ? "Pick a contact" : "Not in contacts? Type a name"}</button>}
          </div>
        </div>

        {inkind && (
          <div style={{ marginBottom: 14 }}>
            {lbl("What was donated")}
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder={"e.g. Two glass display cases, 48\" x 24\"; one oak filing cabinet"} style={{ ...fs, resize: "vertical", fontFamily: T.fontBody }} />
            <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
              <div style={{ flex: 1 }}>
                {lbl("Condition (optional)")}
                <select value={condition} onChange={(e) => setCondition(e.target.value)} style={fs}>
                  {INKIND_CONDITIONS.map((x) => <option key={x} value={x}>{x || "—"}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }} />
            </div>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 14, marginTop: 10, cursor: "pointer" }}>
              <input type="checkbox" checked={isObject} onChange={(e) => setIsObject(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent, marginTop: 2 }} />
              <span>A museum object <span style={{ color: T.textMuted }}>{"\u2014"} for the collection (photographs, documents, artifacts); listed under Museum {"\u2192"} Donated objects</span></span>
            </label>
            {isObject && (
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                <div style={{ flex: 1 }}>{lbl("Accession number (optional)")}<input aria-label="Accession number" value={accession} onChange={(e) => setAccession(e.target.value)} placeholder="e.g. 2026.014" style={fs} /></div>
                <div style={{ flex: 1 }}>{lbl("Deed of gift signed (optional)")}<input aria-label="Deed of gift signed" type="date" value={deedDate} onChange={(e) => setDeedDate(e.target.value)} style={fs} /></div>
              </div>
            )}
          </div>
        )}

        {/* Amount + Date */}
        <div style={{ display: "flex", gap: 10, marginBottom: inkind ? 6 : 14 }}>
          <div style={{ flex: 1 }}>
            {lbl(inkind ? "Donor’s estimated value ($, optional)" : "Amount ($)")}
            <input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" style={fs} />
          </div>
          <div style={{ flex: 1 }}>
            {lbl("Date")}
            <input type="date" value={date.includes("/") ? "" : date} onChange={(e) => setDate(e.target.value)} style={fs} />
          </div>
        </div>

        {inkind && <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.5 }}>The receipt shows this as the donor’s own estimate. The society describes what it received but doesn’t appraise it. Leave blank if the donor hasn’t given a figure.</p>}

        {!inkind && openPledges.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            {lbl("Toward a pledge?")}
            <select aria-label="Toward pledge" value={towardPledge} onChange={(e) => setPledgeChoice(e.target.value)} style={fs}>
              <option value="">No {"\u2014"} a separate gift</option>
              {openPledges.map((p) => <option key={p.id} value={p.id}>{money(p.amount)} {p.frequency === "once" ? "one-time" : p.frequency} pledge{p.total ? ` (${money(p.total)} total)` : ""}{p.fund ? ` \u00b7 ${p.fund}` : ""}</option>)}
            </select>
          </div>
        )}
        {!inkind && <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            {lbl("How they paid")}
            <select aria-label="How they paid" value={method} onChange={(e) => setMethod(e.target.value)} style={fs}>
              {Array.from(new Set([...DONATION_METHODS, method])).filter((m) => m !== "In-kind").map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div style={{ flex: 1 }}>{method === "Check" && <>{lbl("Check number")}<input aria-label="Check number" value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} style={fs} /></>}</div>
        </div>}
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} style={{ ...btn(T, "secondary"), width: "100%", textAlign: "left", marginBottom: 14 }}>{more ? "\u25be" : "\u25b8"} Fund, appeal, tribute and more</button>
        {more && <>
        <div style={{ marginBottom: 14 }}>
            {lbl("Fund")}
            <select aria-label="Fund" value={fund} onChange={(e) => setFund(e.target.value)} style={fs}>
              {Array.from(new Set([...fundNames(ctx.orgInfo), ...(fund ? [fund] : [])])).map((f) => <option key={f}>{f}</option>)}
            </select>
        </div>

        {/* Appeal / source */}
        <div style={{ marginBottom: 14 }}>
          {lbl("Appeal / source (optional)")}
          <div style={{ display: "flex", gap: 8 }}>
            <select value={appealId} onChange={(e) => setAppealId(e.target.value)} style={{ ...fs, flex: 1 }}>
              <option value="">— none —</option>
              {(ctx.appeals || []).map((ap) => <option key={ap.id} value={ap.id}>{ap.name}</option>)}
              {appealId && !(ctx.appeals || []).some((ap) => ap.id === appealId) && <option value={appealId}>(deleted appeal)</option>}
            </select>
            <input value={newAppeal} onChange={(e) => setNewAppeal(e.target.value)} placeholder="or new appeal name" style={{ ...fs, flex: 1 }} />
            <button type="button" disabled={!newAppeal.trim()} onClick={() => { const ap = { id: "ap" + Date.now(), name: newAppeal.trim(), date: todayISO(), cost: "" }; ctx.setAppeals((prev) => [...(prev || []), ap]); setAppealId(ap.id); setNewAppeal(""); }} style={btn(T, "secondary", "sm")}>Add</button>
          </div>
          <p style={{ fontSize: 14, color: T.textMuted, margin: "5px 0 0" }}>Which letter, event, or campaign brought this gift in — see Reports › Giving by appeal.</p>
        </div>

        {/* Soft credit */}
        <div style={{ marginBottom: 14 }}>
          {lbl("Credit to (optional)")}
          <MemberSearch T={T} placeholder="Credit to a contact: type a name…" contacts={(contacts || []).filter((c) => c.id !== contactId)} value={softCreditId} onPick={(id) => { setSoftCreditId(id); const sc = (contacts || []).find((c) => c.id === id); setSoftCredit(sc ? fullName(sc) : ""); }} />
          {!softCreditId && <input value={softCredit} onChange={(e) => setSoftCredit(e.target.value)} placeholder="…or type a name that isn’t a contact" style={{ ...fs, marginTop: 6 }} />}
          <p style={{ fontSize: 14, color: T.textMuted, margin: "5px 0 0", lineHeight: 1.5 }}>The money still counts to the donor above — this just records who should also be recognized for bringing it in (a matching-gift employee, or the board member who asked). It never double-counts the amount.</p>
        </div>

        {/* Note */}
        <div style={{ marginBottom: 14 }}>
          {lbl("Note (optional)")}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to remember about this gift" style={fs} />
        </div>

        {inkind && !editing && (
          <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 14, marginBottom: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={addToSupplies} onChange={(e) => setAddToSupplies(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent, marginTop: 2 }} />
            <span>Also add it to <strong>Supplies and Equipment</strong> <span style={{ color: T.textMuted }}>— for things the society will keep and use, like a TV or display cases</span></span>
          </label>
        )}
        {inkind && (
          <div style={{ marginBottom: 14 }}>
            {lbl("Anything given in return? (optional)")}
            <div style={{ display: "flex", gap: 10 }}>
              <input value={quidDesc} onChange={(e) => setQuidDesc(e.target.value)} placeholder="Leave blank if nothing — e.g. event tickets" style={{ ...fs, flex: 2 }} />
              <input value={quidValue} onChange={(e) => setQuidValue(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="Value $" style={{ ...fs, flex: 1 }} />
            </div>
            <p style={{ fontSize: 14, color: T.textMuted, margin: "5px 0 0", lineHeight: 1.5 }}>If blank, the receipt states that no goods or services were provided in exchange.</p>
          </div>
        )}

        {/* Recurring */}
        {!inkind && <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, cursor: "pointer" }}>
            <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />
            <span style={{ color: T.text }}>Recurring donation</span>
          </label>
          {recurring && (
            <select value={recurFreq} onChange={(e) => setRecurFreq(e.target.value)} style={{ ...fs, width: "auto", flex: "0 0 auto" }}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </select>
          )}
        </div>}

        {/* Tribute */}
        <div style={{ marginBottom: tribute !== "none" ? 10 : 16 }}>
          {lbl("Tribute gift")}
          <select value={tribute} onChange={(e) => setTribute(e.target.value)} style={fs}>
            <option value="none">Not a tribute gift</option>
            <option value="honor">In honor of…</option>
            <option value="memory">In memory of…</option>
          </select>
        </div>
        {tribute !== "none" && (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 14, marginBottom: 16 }}>
            <div style={{ marginBottom: 10 }}>
              {lbl(tribute === "memory" ? "In memory of" : "In honor of")}
              <input value={honoree} onChange={(e) => setHonoree(e.target.value)} placeholder="Name of the person honored" style={fs} />
            </div>
            <div>
              {lbl("Notify (family/recipient — optional)")}
              <input value={notify} onChange={(e) => setNotify(e.target.value)} placeholder="Who to send a tribute notice to" style={fs} />
            </div>
          </div>
        )}

        </>}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          {(() => { const both = canThank && !editing && !isAnon; return <>
            <button onClick={() => save()} disabled={!canSave} style={{ ...btn(T, both ? "secondary" : "primary"), opacity: canSave ? 1 : 0.5 }}>{editing ? "Save changes" : both ? "Save only" : "Save"}</button>
            {both && <button onClick={() => save("thank")} disabled={!canSave} style={{ ...btn(T), opacity: canSave ? 1 : 0.5 }}>{inkind ? "Save and print receipt" : "Save and print thank-you"}</button>}
          </>; })()}
        </div>
      </div>
    </div>
  );
}
function RecordDonation({ T, contacts, onSave, onAddToSale, onClose }) {
  const rdctx = React.useContext(HestiaCtx) || {}; // configured funds
  const registerMode = !!onAddToSale;
  const [mode, setMode] = useState("existing");
  const [contactId, setContactId] = useState("");
  const [newName, setNewName] = useState("");
  const [amount, setAmount] = useState("");
  const [fund, setFund] = useState("General");
  const [method, setMethod] = useState("Cash");
  const [date, setDate] = useState(todayISO());
  const [tribute, setTribute] = useState("none"); // none | honor | memory
  const [honoree, setHonoree] = useState("");
  const [notify, setNotify] = useState(""); // family/notify name
  const donor = mode === "existing" ? (contactId ? fullName(contacts.find((c) => c.id === contactId)) : "") : newName.trim();
  const canSave = donor && Number(amount) > 0 && (tribute === "none" || honoree.trim());
  const tributeFields = tribute === "none" ? {} : { tribute, honoree: honoree.trim(), notify: notify.trim() };
  const save = () => {
    const dateLabel = toISODate(date) || date; // store ISO; screens format via fmtAnyDate
    if (registerMode) {
      // record the gift to giving history (paid via the register), and add a sale line
      // the gift is recorded when the sale completes, paid by that sale's payment type
      // (it used to be recorded here, so an abandoned sale still left a gift on the books)
      onAddToSale({ name: `${fund} fund donation — ${donor}`, price: Number(amount), meta: { kind: "donation", donation: { id: "d" + Date.now(), contact: donor, contactId: (mode === "existing" && contactId) ? contactId : undefined, amount: Number(amount), date: dateLabel, fund, ack: false, standalone: true, ...tributeFields } } });
      onClose();
      return;
    }
    // (This branch is currently unreachable — the one call site always passes
    // onAddToSale, so registerMode is always true — but kept correct in case a
    // second, non-register call site is ever added.)
    onSave({ id: "d" + Date.now(), contact: donor, contactId: (mode === "existing" && contactId) ? contactId : undefined, amount: Number(amount), date: dateLabel, fund, method, ack: false, standalone: true, ...tributeFields });
  };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{registerMode ? "Add donation to sale" : "Record a gift"}</div>
        <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 16 }}>{registerMode ? "A one-time gift, added to the current sale and paid at the register." : "A one-time gift, separate from membership dues."}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <button onClick={() => setMode("existing")} style={{ ...btn(T, mode === "existing" ? "primary" : "secondary", "sm"), flex: 1 }}>Existing contact</button>
          <button onClick={() => setMode("new")} style={{ ...btn(T, mode === "new" ? "primary" : "secondary", "sm"), flex: 1 }}>New donor</button>
        </div>
        {mode === "existing" ? (
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Search for a donor</label>
            <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} />
          </div>
        ) : (
          <div style={{ marginBottom: 12 }}><Field T={T} label="Donor name" value={newName} onChange={setNewName} placeholder="First Last or organization" /></div>
        )}
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Field T={T} label="Amount ($)" value={amount} onChange={setAmount} type="number" placeholder="0.00" />
          <Field T={T} label="Date" value={date} onChange={setDate} type="date" />
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
          <Select T={T} label="Fund" value={fund} onChange={setFund} options={fundNames(rdctx.orgInfo)} />
          {!registerMode && <Select T={T} label="Paid by" value={method} onChange={setMethod} options={["Cash", "Credit card", "Check", "Stripe", "PayPal"]} />}
        </div>
        <div style={{ marginBottom: tribute === "none" ? 16 : 12 }}>
          <Select T={T} label="Tribute gift" value={tribute} onChange={setTribute} options={[{ value: "none", label: "Not a tribute gift" }, { value: "honor", label: "In honor of…" }, { value: "memory", label: "In memory of…" }]} />
        </div>
        {tribute !== "none" && (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 14, marginBottom: 16 }}>
            <Field T={T} label={tribute === "memory" ? "In memory of" : "In honor of"} value={honoree} onChange={setHonoree} placeholder="Name of the person honored" />
            <div style={{ marginTop: 10 }}><Field T={T} label="Notify (family/recipient, optional)" value={notify} onChange={setNotify} placeholder="Who to send a tribute notice to" /></div>
            <p style={tiny(T)}>The tribute is saved with the gift. If you named someone to notify, you can print a tribute notice from the donor's Giving panel.</p>
          </div>
        )}
        {registerMode && Number(amount) > 0 && (
          <div style={{ background: T.accentSoft, border: `1px solid ${T.accent}33`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 16, fontSize: 14, color: T.text }}>
            Adds <strong>{money(Number(amount))}</strong> to the current sale for a {fund} fund gift. Paid with the rest of the sale at the register.
          </div>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} disabled={!canSave} style={{ ...btn(T), opacity: canSave ? 1 : 0.5 }}>{registerMode ? `Add ${amount ? money(Number(amount)) : "gift"} to sale` : `Record ${amount ? money(Number(amount)) : "donation"}`}</button>
        </div>
      </div>
    </div>
  );
}
// Membership → Renewals (79): what each Renewal run stage would send today, and who renews in the next 30 days.
// Counted exactly as the Renewal run screen counts; printing still happens there.
function MembershipRenewals({ T, contacts, orgInfo, mailLog, renewingSoon, startRenewals, setPage, openMember }) {
  const stages = renewalStages(orgInfo);
  const rows = stages.map((st) => ({ st, n: st.enabled ? stageMembers(st, contacts, mailLog, stages).length : null }));
  const open = () => (startRenewals ? startRenewals() : setPage("letters"));
  return (<>
    <Panel T={T} title="Renewal run this month" head={<button onClick={open} style={btn(T)}>Open the renewal run</button>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 8px" }}>Each notice goes once per renewal cycle. Print and mark as sent in the renewal run; anyone who renews drops off on their own.</p>
      {rows.map(({ st, n }) => (
        <div key={st.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
          <div><div style={{ fontSize: 14.5, fontWeight: 600 }}>{st.label}</div><div style={{ fontSize: 14, color: T.textMuted }}>{st.from < 0 ? `${-st.from} to ${Math.max(1, -st.to)} days before` : `${st.from} to ${st.to} days after`} the renewal date{st.repeatDays ? `, every ${st.repeatDays} days` : ""}</div></div>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, color: n ? T.text : T.textMuted }}>{n == null ? "off" : `${n} ready`}</div>
        </div>))}
    </Panel>
    <Panel T={T} title={`Renew in the next 30 days (${renewingSoon.length})`}>
      {renewingSoon.length === 0 ? <div style={{ fontSize: 14.5, color: T.textMuted }}>Nobody renews in the next 30 days.</div> : renewingSoon.map((c) => (
        <div key={c.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}`, fontSize: 14.5 }}>
          <span><strong>{fullName(c)}</strong> <span style={{ color: T.textMuted }}>· {c.level} · renews {fmtDate(c.renews)}</span></span>
          <button onClick={() => openMember(c)} style={linkBtn(T)}>Open</button>
        </div>))}
    </Panel>
  </>);
}

// Membership → Lapsed (79): the people to win back, most recently lapsed first. The full report
// (how long lapsed, total giving, gave but didn't renew) is Reports → Lapsed members.
function MembershipLapsed({ T, list, openMember, setPage }) {
  return (
    <Panel T={T} title={`Lapsed members (${list.length})`} head={<button onClick={() => setPage("reports-contact")} style={btn(T, "secondary", "sm")}>Lapsed members report</button>}>
      {list.length === 0 ? <div style={{ fontSize: 14.5, color: T.textMuted }}>No lapsed members.</div> : (
        <div style={{ maxHeight: 520, overflow: "auto" }}>
          {list.map((c) => (
            <div key={c.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}`, fontSize: 14.5 }}>
              <span><strong>{fullName(c)}</strong> <span style={{ color: T.textMuted }}>· {c.level}{c.renews ? ` · lapsed after ${fmtDate(c.renews)}` : " · no renewal date on file"}</span></span>
              <button onClick={() => openMember(c)} style={linkBtn(T)}>Open</button>
            </div>))}
        </div>)}
      <p style={{ ...tiny(T), marginTop: 8 }}>Renewal letters to lapsed members go out from the renewal run{"\u2019"}s Lapsed appeal stage; members with no renewal date on file aren{"\u2019"}t in it until one is set.</p>
    </Panel>
  );
}

function Membership({ T, contacts, setContacts, saveContact, addPayment, addDonation, payments, levels, setPage, setSel, startRenewals, addActivity, orgInfo, intent }) {
  const [recording, setRecording] = useState(!!(intent && intent.record));
  const LV = (levels && levels.length ? levels : LEVELS);
  const members = (contacts || []).filter((c) => c.level && !c.deceased); // the deceased aren't counted, renewed, flagged or carded
  const [cardFamily, setCardFamily] = useState(true); // a family's covered members go on the primary's card
  const duesOf = (name) => { const l = LV.find((x) => x.name === name); return l ? Number(l.dues) || 0 : 0; };

  // --- member search + filters (members only — contacts without a level are excluded) ---
  const [q, setQ] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState((intent && intent.status) || "All");
  const [levelFilter, setLevelFilter] = React.useState("All");
  const [renewFilter, setRenewFilter] = React.useState((intent && intent.renew) || "All"); // All | 30 | 60 | 90 | overdue
  // Membership home (79): one screen, tabs for each membership job. A jump with a filter opens Members.
  const tabFor = (it) => (it && it.tab) || (it && (it.status || it.renew) ? "members" : "overview");
  const [tab, setTab] = React.useState(tabFor(intent));
  React.useEffect(() => { if (!intent) return; setStatusFilter(intent.status || "All"); setRenewFilter(intent.renew || "All"); setLevelFilter("All"); setTab(tabFor(intent)); if (intent.record) setRecording(true); }, [intent && intent.at]);
  const mctx = React.useContext(HestiaCtx) || {};
  const found = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    const now0 = dayStart(todayISO()); const day = 864e5;
    return members.filter((c) => {
      if (ql && !(fullName(c).toLowerCase().includes(ql) || (c.email || "").toLowerCase().includes(ql) || (c.level || "").toLowerCase().includes(ql))) return false;
      if (statusFilter !== "All") {
        if (statusFilter === "Current" && !(c.status === "active" || isLifetime(c))) return false;
        // a lifetime member never owes dues, whatever status or date is left on the record
        if (statusFilter === "Renewal due" && (c.status !== "due" || isLifetime(c))) return false;
        if (statusFilter === "Lapsed" && (c.status !== "lapsed" || isLifetime(c))) return false;
        if (statusFilter === "Lifetime" && !(isLifetime(c))) return false;
      }
      if (levelFilter !== "All" && c.level !== levelFilter) return false;
      if (renewFilter !== "All") {
        const r0 = dayStart(c.renews);
        if (!r0 || isLifetime(c)) return false;
        const days = Math.round((r0 - now0) / day); // whole days: someone renewing today is due, not overdue
        if (renewFilter === "overdue" && days >= 0) return false;
        if (renewFilter !== "overdue" && !(days >= 0 && days <= Number(renewFilter))) return false;
      }
      return true;
    }).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [members, q, statusFilter, levelFilter, renewFilter]);
  const filtersActive = q.trim() !== "" || statusFilter !== "All" || levelFilter !== "All" || renewFilter !== "All";
  const clearFilters = () => { setQ(""); setStatusFilter("All"); setLevelFilter("All"); setRenewFilter("All"); };

  // Current + Lifetime = the Dashboard's "Active members" (0.9.115: lifetime members were counted in both)
  const current = members.filter((c) => c.status === "active" && !isLifetime(c)).length;
  const lifetime = members.filter((c) => isLifetime(c)).length;
  // covered family members renew with their primary: not counted, listed or flagged separately
  const payers = members.filter((c) => !c.familyOf && !isLifetime(c)); // nor do lifetime members owe or renew
  const due = payers.filter((c) => c.status === "due").length;
  const lapsed = payers.filter((c) => c.status === "lapsed").length;

  const now = new Date();
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
  const renewingSoon = payers
    .filter((c) => { const r = dayStart(c.renews); return r && r >= today0 && r <= in30; })
    .sort((a, b) => (dayStart(a.renews) || 0) - (dayStart(b.renews) || 0));

  // ── Flagged for review: active members whose renewal date has passed. ──
  // House rule: nothing flips a status automatically — staff confirm each change.
  const overdueActive = payers
    .filter((c) => c.status === "active" && !isLifetime(c) && dayStart(c.renews) && dayStart(c.renews) < today0)
    .sort((a, b) => (dayStart(a.renews) || 0) - (dayStart(b.renews) || 0));
  const markDue = (c) => {
    setContacts && setContacts((prev) => { const n = prev.map((x) => x.id === c.id ? { ...x, status: "due" } : x); return syncFamilyMembers(n, n.find((x) => x.id === c.id)); }); // a family membership's members follow
    addActivity && addActivity({ kind: "status_change", who: fullName(c), desc: `Marked "renewal due" — renewal date ${fmtDate(c.renews)} passed.` });
  };
  const markAllDue = () => {
    if (!overdueActive.length) return;
    appConfirm(`Mark all ${overdueActive.length} member${overdueActive.length === 1 ? "" : "s"} as "renewal due"? Their renewal dates have passed. This only changes status — no letters or emails are sent.`).then((ok) => {
      if (!ok) return;
      const ids = new Set(overdueActive.map((c) => c.id));
      setContacts && setContacts((prev) => { let n = prev.map((x) => ids.has(x.id) ? { ...x, status: "due" } : x); ids.forEach((id) => { n = syncFamilyMembers(n, n.find((x) => x.id === id)); }); return n; });
      overdueActive.forEach((c) => addActivity && addActivity({ kind: "status_change", who: fullName(c), desc: `Marked "renewal due" — renewal date ${fmtDate(c.renews)} passed.` }));
    });
  };

  // "Dues revenue (year)" really is this year's: before 0.9.91 it summed every dues payment ever.
  const fy = fiscalYearRange(0);
  const yr = fy.label;
  const duesPayments = (payments || []).filter((p) => { const iso = toISODate(p.date); return isCashDues(p) && iso && iso >= fy.from && iso <= fy.to; });
  const ytdDues = duesPayments.reduce((s, p) => s + (Number(p.amt) || 0), 0);

  const byLevel = LV.map((l) => ({ label: l.name, n: members.filter((c) => c.level === l.name && (c.status === "active" || isLifetime(c))).length, note: money(Number(l.dues) || 0).replace(/\.00$/, "") }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  // renewals by month, this month and the next 11, from the first month that has any to the last
  const renewMonths = (() => {
    const cols = Array.from({ length: 12 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); const key = todayISO(d).slice(0, 7);
      return { label: d.toLocaleDateString("en-US", { month: "short" }) + (i === 0 || d.getMonth() === 0 ? ` ’${String(d.getFullYear()).slice(2)}` : ""), parts: [{ n: payers.filter((c) => c.status !== "lapsed" && String(c.renews || "").startsWith(key)).length, color: T.accentFill }] }; });
    const has = cols.map((c) => c.parts[0].n > 0); const a = has.indexOf(true); return a < 0 ? [] : cols.slice(a, has.lastIndexOf(true) + 1);
  })();
  const nextRenewal = payers.filter((c) => c.status !== "lapsed" && dayStart(c.renews) && dayStart(c.renews) >= today0).map((c) => c.renews).sort()[0];
  const cardsWaiting = members.filter((c) => c.status !== "lapsed" && c.cardDue && !c.familyOf).length;
  const openMember = (c) => { if (setSel) setSel(c.id); setPage("contacts"); };

  // for the Lapsed and Checks tabs (79): the paying members whose membership has lapsed, newest first
  const lapsedList = payers.filter((c) => c.status === "lapsed" && !isLifetime(c, LV)).sort((a, b) => String(b.renews || "").localeCompare(String(a.renews || "")) || byLastName(a, b));
  const checks = membershipIssues(contacts, LV);
  const duesToThankCount = duesAwaitingThanks(payments, contacts).length;
  return (
    <Page T={T} help={HELP.membership} title="Membership" sub={`${current + lifetime} current member${current + lifetime === 1 ? "" : "s"}${lifetime ? ` (${lifetime} lifetime)` : ""} \u00b7 ${money(ytdDues)} in dues this year (${yr}) from ${duesPayments.length} payment${duesPayments.length === 1 ? "" : "s"}`}
      action={<>{saveContact && <button onClick={() => setRecording(true)} style={btn(T)}>Record membership</button>}</>}>
      {recording && <RecordMembership T={T} contacts={contacts} saveContact={saveContact} addPayment={addPayment} addDonation={addDonation} onClose={() => setRecording(false)} />}
      <Tabs T={T} label="Membership" value={tab} onChange={setTab} tabs={[
        { id: "overview", label: "Overview" }, { id: "members", label: "Members", count: members.length },
        { id: "renewals", label: "Renewals" }, { id: "lapsed", label: "Lapsed", count: lapsedList.length || "" },
        { id: "thanks", label: "Thank-yous", count: duesToThankCount || "" }, { id: "cards", label: "Cards", count: cardsWaiting || "" },
        { id: "checks", label: "Checks", count: checks.length || "" }]} />
      {tab === "cards" && (() => {
        // Membership cards: print the ones waiting (new or renewed since their last card), or everyone current.
        // Mark as sent after printing clears "needs a card".
        const current = members.filter((c) => c.status !== "lapsed");
        const waiting = current.filter((c) => c.cardDue && !(cardFamily && c.familyOf));
        const noNumber = members.filter((c) => !c.familyOf && !String(c.memberNo || "").trim());
        const print = (list) => printMemberCards(list, (orgInfo || {}).name, { levels: LV, contacts, onePerFamily: cardFamily, onSent: (entry) => { const ids = new Set(entry.ids); (contacts || []).filter((c) => ids.has(c.id) || (cardFamily && ids.has(c.familyOf))).forEach((c) => c.cardDue && saveContact({ ...c, cardDue: false })); } });
        const assign = () => appConfirm(`Give ${noNumber.length} member${noNumber.length === 1 ? "" : "s"} a member number?\n\nNumbers start after the highest one in use (${nextMemberNo(contacts)} next) and go A\u2013Z by last name. They print on cards as a barcode and can be typed or scanned at the register. You can change any number on the member\u2019s record.`).then((ok) => {
          if (!ok) return; let n = Number(nextMemberNo(contacts));
          noNumber.slice().sort(byLastName).forEach((c) => saveContact({ ...c, memberNo: String(n++) }));
        });
        return (
          <Panel T={T} title="Membership cards" head={<label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, color: T.textMuted }}><input type="checkbox" checked={cardFamily} onChange={(e) => setCardFamily(e.target.checked)} style={{ accentColor: T.accent }} />One card per family (both names)</label>}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button onClick={() => print(waiting)} disabled={!waiting.length} style={{ ...btn(T), opacity: waiting.length ? 1 : 0.5 }}>Print {waiting.length} waiting</button>
              <button onClick={() => print(current)} disabled={!current.length} style={{ ...btn(T, "secondary"), opacity: current.length ? 1 : 0.5 }}>Print all current ({current.filter((c) => !(cardFamily && c.familyOf)).length})</button>
              {noNumber.length > 0 && <button onClick={assign} style={btn(T, "secondary")}>Give {noNumber.length} member{noNumber.length === 1 ? "" : "s"} a number</button>}
            </div>
            <p style={{ ...tiny(T), marginTop: 8 }}>{"\u201c"}Waiting{"\u201d"} = joined or renewed since their last card. Cards show the member number as a barcode, the date they{"\u2019"}re valid through, and a reciprocal-program mark on levels that have one (Settings {"\u2192"} Membership Levels).</p>
          </Panel>
        );
      })()}
      {tab === "overview" && overdueActive.length > 0 && (
        <Panel T={T} title={`Renewals past due — needs review (${overdueActive.length})`} head={<button onClick={markAllDue} style={btn(T, "secondary", "sm")}>Mark all as due</button>}>
          <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px" }}>These members are still marked <strong>active</strong> but their renewal date has passed. Hestia never changes a status on its own — confirm each one (or all at once) and they'll show as “Renewal due” everywhere.</p>
          {overdueActive.slice(0, 12).map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}><span style={{ fontSize: 14.5, fontWeight: 600, cursor: "pointer" }} onClick={() => { setSel(c.id); setPage("contacts"); }}>{fullName(c)}</span><span style={{ fontSize: 14, color: T.textMuted }}> · {c.level} · renewal was {fmtDate(c.renews)}</span></div>
              <button onClick={() => markDue(c)} style={btn(T, "secondary", "sm")}>Mark due</button>
            </div>
          ))}
          {overdueActive.length > 12 && <div style={{ fontSize: 14, color: T.textMuted, marginTop: 8 }}>…and {overdueActive.length - 12} more — use “Mark all as due”, or filter below with “Renews within → Overdue”.</div>}
        </Panel>
      )}

      {tab === "overview" && <>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0 20px", alignItems: "stretch" }}>
          <div style={{ flex: "1 1 440px", minWidth: 0 }}><Panel T={T} title="Current members by level">
            {byLevel.length === 0 ? <div style={{ fontSize: 14.5, color: T.textMuted }}>No current members yet.</div> : <HBars T={T} rows={byLevel} />}
          </Panel></div>
          <div style={{ flex: "1 1 440px", minWidth: 0 }}><Panel T={T} title="When they renew">
            {renewMonths.length === 0 ? <div style={{ fontSize: 14.5, color: T.textMuted }}>No renewal dates in the next 12 months.</div> : <VBars T={T} cols={renewMonths} height={110} />}
          </Panel></div>
        </div>
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: "4px 20px" }}>
          {due > 0 && <ActionRow T={T} n={due} warn title={`Renewal${due === 1 ? "" : "s"} due`} sub="Past their renewal date, not lapsed yet" action="Send renewal letters" onAction={() => startRenewals ? startRenewals() : setPage("letters")} primary />}
          <ActionRow T={T} n={renewingSoon.length} title={renewingSoon.length === 1 ? "Renews in the next 30 days" : "Renew in the next 30 days"} sub={renewingSoon.length ? renewingSoon.slice(0, 4).map(fullName).join(", ") + (renewingSoon.length > 4 ? ` and ${renewingSoon.length - 4} more` : "") : nextRenewal ? `The next renewal is ${fmtDate(nextRenewal)}` : ""} action="See renewals" onAction={() => setTab("renewals")} />
          <ActionRow T={T} n={cardsWaiting} title={cardsWaiting === 1 ? "Card to print" : "Cards to print"} sub="Joined or renewed since the last card" action="Cards" onAction={() => setTab("cards")} />
          <ActionRow T={T} n={lapsed} title={lapsed === 1 ? "Lapsed member" : "Lapsed members"} sub={`${lapsedList.filter(hasMailingAddress).length} with an address, ${lapsedList.filter((c) => (c.email || "").trim() && !c.emailOptOut).length} with an email`} action="Write to them" onAction={() => (mctx.goWith ? mctx.goWith("mailing", { group: "lapsed" }) : setPage("mailing"))} last />
        </div>
      </>}

      {tab === "thanks" && <DuesToThank T={T} contacts={contacts} payments={payments} />}

      {tab === "members" && <Panel T={T} title="Find members" head={filtersActive ? <button onClick={clearFilters} style={linkBtn(T)}>Clear filters</button> : null}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
          <div style={{ flex: "2 1 240px", minWidth: 0 }}>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Search members</label>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, or level" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
          </div>
          <Select T={T} label="Status" value={statusFilter} onChange={setStatusFilter} options={["All", "Current", "Renewal due", "Lapsed", "Lifetime"]} w="1 1 130px" />
          <Select T={T} label="Level" value={levelFilter} onChange={setLevelFilter} options={["All", ...LV.map((l) => l.name)]} w="1 1 130px" />
          <Select T={T} label="Renews within" value={renewFilter} onChange={setRenewFilter} options={[{ value: "All", label: "Any time" }, { value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "90", label: "90 days" }, { value: "overdue", label: "Overdue" }]} w="1 1 130px" />
        </div>
        <div style={{ fontSize: 14, color: T.textMuted, marginBottom: 10 }}>{found.length} of {members.length} member{members.length === 1 ? "" : "s"}{filtersActive ? " match" : ""}.</div>
        {found.length === 0 ? (
          <div style={{ fontSize: 14.5, color: T.textMuted, padding: "10px 0" }}>No members match those filters.</div>
        ) : (
          <div style={{ maxHeight: 360, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr>{["Member", "Level", "Status", "Renews", "Dues", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {found.map((c) => {
                  const isLife = isLifetime(c);
                  const tone = isLife ? T.purple : c.status === "active" ? T.green : c.status === "due" ? T.orange : c.status === "lapsed" ? T.textMuted : T.textMuted;
                  const label = isLife ? "Lifetime" : c.status === "active" ? "Current" : c.status === "due" ? "Renewal due" : c.status === "lapsed" ? "Lapsed" : (c.status || "—");
                  return (
                    <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                      <Td T={T} name>{fullName(c)}{c.email && <span style={{ display: "block", fontSize: 14, color: T.textMuted }}>{c.email}</span>}</Td>
                      <Td T={T}>{c.level}</Td>
                      <Td T={T}><Badge T={T} tone={tone}>{label}</Badge></Td>
                      <Td T={T}>{c.renews ? fmtDate(c.renews) : "—"}</Td>
                      <Td T={T}>{c.familyOf ? <span style={{ fontSize: 14, color: T.textMuted }} title="Covered by a family membership">Family — {(() => { const p = (contacts || []).find((x) => x.id === c.familyOf); return p ? fullName(p) : "covered"; })()}</span> : <>{money(duesForContact(c, LV))}{hasDuesOverride(c) && <span title="Custom rate" style={{ color: T.orange }}> *</span>}</>}</Td>
                      <Td T={T}><button onClick={() => { if (setSel) setSel(c.id); setPage("contacts"); }} style={linkBtn(T)}>Open</button></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>}

      {tab === "renewals" && <MembershipRenewals T={T} contacts={contacts} orgInfo={orgInfo} mailLog={mctx.mailLog} renewingSoon={renewingSoon} startRenewals={startRenewals} setPage={setPage} openMember={openMember} />}
      {tab === "lapsed" && <MembershipLapsed T={T} list={lapsedList} openMember={openMember} setPage={setPage} />}
      {tab === "checks" && <MembershipChecks T={T} issues={checks} saveContact={saveContact} setContacts={setContacts} onEdit={Object.assign((c) => openMember(c), { label: "Open" })} />}
    </Page>
  );
}

// ── exports ──
export { ackGift, PledgeModal, RenewModal, TxnEditModal, DonationEntryModal, AppealsPanel, GivingPage, RecordDonation, RecordMembership, Membership, ackDues, DuesThankActions };
