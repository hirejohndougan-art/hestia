import { useEffect } from "react";
import { Badge, Field, Page, Panel, Stat, MemberSearch, Select, HestiaCtx } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { isLifetime } from "../lib/dues.js";
import { appAlert, appConfirm } from "../lib/runtime.js";
import { btn, linkBtn, muted2, statRow, tiny, two, lblS } from "../ui/style.jsx";
import { dayStart, escHtml, fmtDate, money, todayISO, fmtAnyDate } from "../lib/format.js";
import { fullName, addrLine1, addrLine2, byLastName, hasMailingAddress } from "../lib/contacts.js";
import { printHTML, printTicketReceipt } from "../lib/receipts.js";
import { useState, useContext } from "react";
import { mailList, cityLine, isActiveMember, HouseholdToggle, SolicitToggle } from "./mailings.jsx";
import { extraGroups, solicitOk } from "../lib/groups.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// ════ EVENT CHECK-IN (tablet-friendly tap screen) ════
function EventCheckIn({ T, event, contacts, onToggle, onBack }) {
  const [q, setQ] = useState("");
  const regs = event.regs || [];
  const ql = q.toLowerCase();
  const filtered = regs.filter((r) => {
    const c = contacts.find((x) => x.id === r.contactId);
    return c ? fullName(c).toLowerCase().includes(ql) : (r.name || "").toLowerCase().includes(ql);
  });
  const checked = regs.filter((r) => r.attended).length;
  return (
    <Page T={T} title={"Check-in: " + (event.name || event.title || "")} sub={fmtAnyDate(event.date) + " — " + checked + " of " + regs.length + " checked in"} back={onBack}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" style={{ width: "100%", maxWidth: 400, border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "14px 16px", fontSize: 16, color: T.text, marginBottom: 16, boxSizing: "border-box" }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {filtered.map((r) => {
          const c = contacts.find((x) => x.id === r.contactId);
          const name = c ? fullName(c) : (r.name || "Guest");
          return (
            <button key={r.id} onClick={() => onToggle(r.id)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 18px", background: r.attended ? T.accentSoft : T.surfaceAlt, border: "1px solid " + (r.attended ? T.accent : T.border), borderRadius: T.radiusMd, cursor: "pointer", width: "100%", textAlign: "left" }}>
              <span style={{ fontSize: 22, flexShrink: 0 }}>{r.attended ? "✅" : "⬜"}</span>
              <span style={{ flex: 1, fontSize: 16, fontWeight: 600, color: T.text }}>{name}</span>
              {r.attended && <span style={{ fontSize: 12, color: T.accent, fontWeight: 600 }}>Checked in</span>}
            </button>
          );
        })}
        {filtered.length === 0 && <p style={{ fontSize: 14, color: T.textMuted }}>No registrations{q ? " matching “" + q + "”" : ""}.</p>}
      </div>
    </Page>
  );
}
// ════ EVENTS (lectures, tours, fundraisers: registration + attendance) ════
// ── assign committees and volunteers (contacts) to an event ──
function EventAssignments({ T, ev, update, contacts, setContacts, contactTags, setContactTags, committees }) {
  const [volQuery, setVolQuery] = useState("");
  const committeeIds = ev.committeeIds || [];
  const volunteerIds = ev.volunteerIds || [];

  const ensureVolunteerTag = (id) => {
    if (setContactTags && !(contactTags || []).includes("Volunteer")) setContactTags([...(contactTags || []), "Volunteer"]);
    if (setContacts) setContacts((prev) => prev.map((c) => c.id === id && !(c.tags || []).includes("Volunteer") ? { ...c, tags: [...(c.tags || []), "Volunteer"] } : c));
  };

  const toggleCommittee = (id) => update({ committeeIds: committeeIds.includes(id) ? committeeIds.filter((x) => x !== id) : [...committeeIds, id] });
  const addVolunteer = (id) => { ensureVolunteerTag(id); if (!volunteerIds.includes(id)) update({ volunteerIds: [...volunteerIds, id] }); setVolQuery(""); };
  const removeVolunteer = (id) => update({ volunteerIds: volunteerIds.filter((x) => x !== id) });

  const chosenVols = volunteerIds.map((id) => (contacts || []).find((c) => c.id === id)).filter(Boolean);
  const q = volQuery.trim().toLowerCase();
  const volMatches = q ? (contacts || []).filter((c) => !volunteerIds.includes(c.id) && fullName(c).toLowerCase().includes(q)).slice(0, 8) : [];
  const inputBase = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };

  return (
    <Panel T={T} title="Assigned to this event" head={<span style={tiny(T)}>Who's running it</span>}>
      <div className="two-col" style={two}>
        <div>
          <label style={lblS(T)}>Committees</label>
          {(committees || []).length === 0 ? <p style={tiny(T)}>No committees yet. Create them under People → Committees.</p> : (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {committees.map((c) => {
                const on = committeeIds.includes(c.id);
                return <button key={c.id} onClick={() => toggleCommittee(c.id)} style={{ padding: "6px 12px", borderRadius: 20, border: `1.5px solid ${on ? T.accent : T.border}`, background: on ? T.accentSoft : T.surfaceAlt, color: on ? T.accent : T.textMuted, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>{c.name}</button>;
              })}
            </div>
          )}
        </div>
        <div>
          <label style={lblS(T)}>Volunteers</label>
          <p style={{ ...tiny(T), marginTop: 0, marginBottom: 8 }}>Add people from your contacts. Anyone added here is automatically tagged as a Volunteer.</p>
          {chosenVols.length > 0 && (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 10 }}>
              {chosenVols.map((p) => (
                <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 8px 5px 12px", borderRadius: 20, border: `1.5px solid ${T.accent}`, background: T.accentSoft, color: T.accent, fontSize: 12.5, fontWeight: 600 }}>
                  {fullName(p)}<button onClick={() => removeVolunteer(p.id)} style={{ border: "none", background: "none", color: T.accent, cursor: "pointer", fontSize: 15, lineHeight: 1, padding: 0 }}>×</button>
                </span>
              ))}
            </div>
          )}
          <input value={volQuery} onChange={(e) => setVolQuery(e.target.value)} placeholder="Search contacts to add…" style={inputBase} />
          {volMatches.length > 0 && (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginTop: 6, overflow: "hidden" }}>
              {volMatches.map((p) => (
                <button key={p.id} onClick={() => addVolunteer(p.id)} style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 12px", border: "none", borderBottom: `1px solid ${T.border}`, background: T.surface, color: T.text, fontSize: 13, cursor: "pointer" }}>
                  {fullName(p)}{(p.tags || []).includes("Volunteer") ? "" : <span style={{ color: T.textDim, fontSize: 11.5 }}>  · will be tagged Volunteer</span>}
                </button>
              ))}
            </div>
          )}
          {q && volMatches.length === 0 && <p style={{ ...tiny(T), marginTop: 6 }}>No matching contacts.</p>}
        </div>
      </div>
    </Panel>
  );
}
// ── Postcard printing: 4x6 or 5x7, front + back ──
function PostcardPrinter({ T, contacts, orgInfo }) {
  const ctx = useContext(HestiaCtx) || {};
  const [size, setSize] = useState("4x6");
  // Who gets a card: a group (same groups and rules as Labels and Envelopes) — never anyone marked
  // "No contact", never a bad or missing address, and one card per household unless unticked.
  const [seg, setSeg] = useState("all");
  const [perHousehold, setPerHousehold] = useState(true);
  const segs = [
    { id: "all", label: "All contacts", filter: () => true },
    { id: "active", label: "Active members", filter: isActiveMember },
    { id: "lapsed", label: "Lapsed members", filter: (c) => c.status === "lapsed" && !c.familyOf && !isLifetime(c) },
    { id: "donors", label: "Donors", filter: (c) => (c.tags || []).includes("Donor") },
    ...extraGroups(ctx),
  ];
  const cur = segs.find((x) => x.id === seg) || segs[0];
  const inGroup = contacts.filter(cur.filter);
  const [isAsk, setIsAsk] = useState(false);
  const recipients = inGroup.filter((c) => c.commPref !== "No contact").filter(solicitOk(isAsk));
  const askLeft = isAsk ? inGroup.filter((c) => c.commPref !== "No contact" && c.noSolicit).length : 0;
  const { list: mailable, nameFor, merged } = mailList(recipients, contacts, perHousehold);
  const [msg, setMsg] = useState("You are invited to our upcoming event!");
  const [heading, setHeading] = useState((orgInfo || {}).name || "");
  const printCards = () => {
    const w = size === "4x6" ? "6in" : "7in";
    const h = size === "4x6" ? "4in" : "5in";
    const cards = mailable.map((c) => {
      const front = '<div class="pc-front" data-noterm><div class="pc-heading">' + escHtml(heading || "") + '</div><div class="pc-msg">' + escHtml(msg || "").replace(/\n/g, "<br>") + '</div></div>';
      const back = '<div class="pc-back" data-noterm><div class="pc-addr"><div>' + escHtml(nameFor(c)) + '</div><div>' + escHtml(addrLine1(c)) + (addrLine2(c) ? '<br>' + escHtml(addrLine2(c)) : '') + '</div><div>' + escHtml(cityLine(c)) + '</div></div></div>';
      return front + back;
    });
    const css = '<style>' +
      '@page{size:' + w + ' ' + h + ';margin:0}html,body{margin:0;padding:0}' +
      '.pc-front,.pc-back{width:' + w + ';height:calc(' + h + ' - 0.04in);box-sizing:border-box;break-after:page;page-break-after:always;break-inside:avoid;font-family:Inter,system-ui,sans-serif;}' +
      '.pc-front{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0.5in;text-align:center;}' +
      '.pc-heading{font-size:18px;font-weight:800;margin-bottom:12px;color:#0f172a;}' +
      '.pc-msg{font-size:14px;line-height:1.6;color:#334155;}' +
      '.pc-back{display:flex;justify-content:flex-end;align-items:flex-end;padding:0.4in;}' +
      '.pc-addr{text-align:right;font-size:13px;line-height:1.5;color:#0f172a;}' +
      '</style>';
    printHTML("Postcards (" + mailable.length + ")", css + cards.join(""), undefined, { kind: "postcards", name: `${heading || "Postcard"} \u2014 ${cur.label}, ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })}`, ids: recipients.filter(hasMailingAddress).map((c) => c.id) });
  };
  return (
    <Page T={T} title="Postcards" help={HELP.postcards} sub="Print a postcard for a group of contacts — your message on the front, their address on the back.">
    <Panel T={T} title="Print postcards">
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 12px" }}>Each side prints on a separate page, so you can print double-sided or run the fronts and then the backs.</p>
      <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
        <Select T={T} label="Size" value={size} onChange={setSize} options={[{ value: "4x6", label: '4×6"' }, { value: "5x7", label: '5×7"' }]} w={1} />
        <Field T={T} label="Heading" value={heading} onChange={setHeading} w={2} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Message</label>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, resize: "vertical", boxSizing: "border-box" }} />
      </div>
      <div style={{ marginBottom: 12, maxWidth: 360 }}>
        <Select T={T} label="Send to" value={seg} onChange={setSeg} options={segs.map((x) => ({ value: x.id, label: `${x.label} (${contacts.filter(x.filter).length})` }))} />
        <HouseholdToggle T={T} on={perHousehold} set={setPerHousehold} merged={merged} />
        <SolicitToggle T={T} on={isAsk} set={setIsAsk} left={askLeft} />
      </div>
      <button onClick={printCards} disabled={!mailable.length} style={{ ...btn(T), opacity: mailable.length ? 1 : 0.5 }}>Print {mailable.length} postcard{mailable.length === 1 ? "" : "s"}</button>
      {(() => { const noContact = inGroup.filter((c) => c.commPref === "No contact").length; const noAddr = recipients.filter((c) => !hasMailingAddress(c)).length;
        const parts = [noAddr ? `${noAddr} with no usable mailing address (missing, flagged bad, or deceased)` : "", noContact ? `${noContact} marked \u201cNo contact\u201d` : "", perHousehold && merged ? `${merged} sharing a card with their household` : ""].filter(Boolean);
        return parts.length ? <p style={{ ...tiny(T) }}>Skipped: {parts.join("; ")}.</p> : null; })()}
    </Panel>
    </Page>
  );
}
function Events({ T, events, setEvents, contacts, setContacts, contactTags, setContactTags, committees, addPayment, openId, onOpened }) {
  const ctx = useContext(HestiaCtx) || {};
  const [sel, setSel] = useState(null);
  // picked in Search everything (or on the calendar): open that one (John, 2026-12-22)
  useEffect(() => { if (!openId) return; if ((events || []).some((e) => e.id === openId)) { setEditing(null); setCheckInId(null); setSel(openId); } if (onOpened) onOpened(); }, [openId]);
  const [editing, setEditing] = useState(null);
  const [checkInId, setCheckInId] = useState(null);
  const [newExp, setNewExp] = useState({ desc: "", amount: "" });
  const [promoting, setPromoting] = useState(null); // { id, method, checkNumber } — waitlist "Give a place" asking how they paid
  const evs = events || [];
  const saveEvent = (ev) => { setEvents((es) => es.some((x) => x.id === ev.id) ? es.map((x) => x.id === ev.id ? ev : x) : [ev, ...es]); setEditing(null); setSel(ev.id); };
  const blank = () => ({ id: "ev" + Date.now(), name: "", date: todayISO(), time: "", location: "", capacity: 0, ticket: 0, notes: "", regs: [], waitlist: [], committeeIds: [], volunteerIds: [] });

  if (editing) return <EventEdit T={T} init={editing} onSave={saveEvent} onCancel={() => setEditing(null)} />;

  if (checkInId) {
    const cev = evs.find((e) => e.id === checkInId);
    if (!cev) { queueMicrotask(() => setCheckInId(null)); return null; }
    const toggleCheckIn = (regId) => setEvents((es) => es.map((e) => e.id !== cev.id ? e : { ...e, regs: (e.regs || []).map((r) => r.id === regId ? { ...r, attended: !r.attended } : r) }));
    return <EventCheckIn T={T} event={cev} contacts={contacts} onToggle={toggleCheckIn} onBack={() => setCheckInId(null)} />;
  }

  if (sel) {
    const ev = evs.find((e) => e.id === sel);
    if (!ev) { queueMicrotask(() => setSel(null)); return null; }
    const update = (patch) => setEvents((es) => es.map((x) => x.id === ev.id ? { ...x, ...patch } : x));
    const regs = ev.regs || [];
    const attended = regs.filter((r) => r.attended).length;
    const revenue = regs.reduce((a, r) => a + (r.paid || 0), 0);
    const waitlist = ev.waitlist || [];
    const atCap = ev.capacity > 0 && regs.length >= ev.capacity;
    const addReg = (name, contactId, pay) => {
      if (!name) return;
      // At capacity, the sign-up goes to the waitlist instead — and no ticket
      // payment is taken, since they don't have a place yet.
      if (atCap) {
        update({ waitlist: [...waitlist, { id: "w" + Date.now(), name, contactId: contactId || "", added: todayISO() }] });
        appAlert(`${ev.name} is full (${ev.capacity}). ${name} has been added to the waitlist — no payment was taken.`);
        return;
      }
      const r = { id: "r" + Date.now(), name, contactId: contactId || "", attended: false, paid: 0 };
      const method = (pay && pay.method) || "Cash"; const checkNumber = (pay && pay.checkNumber) || undefined;
      if (ev.ticket > 0) { r.method = method; if (checkNumber) r.checkNumber = checkNumber; }
      // if there's a ticket price, record the payment
      if (ev.ticket > 0 && addPayment) { addPayment({ who: name, contact: contactId || undefined, regId: r.id, checkNumber, what: `Event: ${ev.name}`, amt: ev.ticket, type: method, ref: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" }), src: "event" }); r.paid = ev.ticket; }
      update({ regs: [...regs, r] });
    };
    // Move someone off the waitlist into a real place (takes payment if there's
    // a ticket price, same as a normal registration).
    // The payment method is asked for, like a normal registration (it was always recorded as "Cash").
    const promoteFromWaitlist = (wid, pay) => {
      const w = waitlist.find((x) => x.id === wid);
      if (!w) return;
      const method = (pay && pay.method) || "Cash"; const checkNumber = (pay && method === "Check" && String(pay.checkNumber || "").trim()) || undefined;
      const r = { id: "r" + Date.now(), name: w.name, contactId: w.contactId || "", attended: false, paid: 0, ...(ev.ticket > 0 ? { method, ...(checkNumber ? { checkNumber } : {}) } : {}) };
      if (ev.ticket > 0 && addPayment) { addPayment({ who: w.name, contact: w.contactId || undefined, regId: r.id, checkNumber, what: `Event: ${ev.name}`, amt: ev.ticket, type: method, ref: "", date: todayISO(), src: "event" }); r.paid = ev.ticket; }
      update({ regs: [...regs, r], waitlist: waitlist.filter((x) => x.id !== wid) });
      setPromoting(null);
    };
    const removeFromWaitlist = (wid) => { const w = waitlist.find((x) => x.id === wid); appConfirm(`Take ${w ? w.name : "this person"} off the waitlist?`).then((ok) => { if (ok) update({ waitlist: waitlist.filter((x) => x.id !== wid) }); }); };
    const toggleAttend = (id) => update({ regs: regs.map((r) => r.id === id ? { ...r, attended: !r.attended } : r) });
    const expenses = ev.expenses || [];
    const ticketRevenue = regs.reduce((a, r) => a + (Number(r.paid) || 0), 0);
    const totalExpenses = expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    const netEvent = ticketRevenue - totalExpenses;
    const addExpense = () => {
      if (!newExp.desc.trim() || !(Number(newExp.amount) > 0)) return;
      update({ expenses: [...expenses, { id: "exp" + Date.now(), desc: newExp.desc.trim(), amount: Number(newExp.amount), date: todayISO() }] });
      setNewExp({ desc: "", amount: "" });
    };
    const removeExpense = (id) => { const x = expenses.find((e) => e.id === id); appConfirm(`Remove the expense \u201c${x ? x.desc : ""}\u201d (${money(x ? x.amount : 0)})?`).then((ok) => { if (ok) update({ expenses: expenses.filter((e) => e.id !== id) }); }); };
    const removeReg = (id) => {
      const r = regs.find((x) => x.id === id); if (!r) return;
      appConfirm(`Remove ${r.name}'s registration?${r.paid > 0 ? ` Their ${money(r.paid)} ticket payment stays in income \u2014 if you gave the money back, record the refund separately.` : ""}`).then((ok) => { if (ok) update({ regs: regs.filter((x) => x.id !== id) }); });
    };
    const deleteEvent = () => {
      const paidN = regs.filter((r) => r.paid > 0).length;
      appConfirm(`Delete \u201c${ev.name}\u201d with its ${regs.length} registration${regs.length === 1 ? "" : "s"}${waitlist.length ? ` and ${waitlist.length} on the waitlist` : ""}?${paidN ? ` The ${paidN} ticket payment${paidN === 1 ? "" : "s"} already recorded ${paidN === 1 ? "stays" : "stay"} in income.` : ""} You can bring it back from Settings \u2192 Recently deleted.`).then((ok) => {
        if (!ok) return;
        if (ctx.binPut) ctx.binPut({ kind: "event", label: `${ev.name} (${fmtDate(ev.date)})`, record: ev });
        setSel(null); setEvents((es) => es.filter((x) => x.id !== ev.id));
      });
    };
    const assignedCommittees = (ev.committeeIds || []).map((id) => (committees || []).find((c) => c.id === id)).filter(Boolean).map((c) => c.name);
    const assignedVols = (ev.volunteerIds || []).map((id) => (contacts || []).find((c) => c.id === id)).filter(Boolean).map((c) => fullName(c));
    const printRoster = () => printHTML(`${ev.name} — roster`, `
      <h1>${escHtml(ev.name)}</h1><div class="sub">${fmtDate(ev.date)}${ev.time ? " · " + escHtml(ev.time) : ""}${ev.location ? " · " + escHtml(ev.location) : ""}</div>
      ${assignedCommittees.length || assignedVols.length ? `<div class="row"><span class="k">Assigned</span><span>${escHtml([...assignedCommittees, ...assignedVols].join(", "))}</span></div>` : ""}
      <table><thead><tr><th>Registered</th><th>Paid</th><th>Attended</th></tr></thead><tbody>
      ${regs.map(r => `<tr><td>${escHtml(r.name)}</td><td>${r.paid ? money(r.paid) : "—"}</td><td>${r.attended ? "Yes" : ""}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Registered</span><span>${regs.length}${ev.capacity ? " / " + ev.capacity : ""}</span></div>
      ${(ev.waitlist || []).length ? `<h2 style="margin:18px 0 6px;font-size:14px">Waitlist (${ev.waitlist.length})</h2><table><thead><tr><th>#</th><th>Name</th><th>Added</th></tr></thead><tbody>${ev.waitlist.map((w, i) => `<tr><td>${i + 1}</td><td>${escHtml(w.name)}</td><td>${fmtDate(w.added)}</td></tr>`).join("")}</tbody></table>` : ""}`);
    return (
      <Page T={T} title={ev.name} sub={`${fmtDate(ev.date)}${ev.time ? " · " + ev.time : ""}${ev.location ? " · " + ev.location : ""}`} back={() => setSel(null)}
        action={<><button onClick={() => setCheckInId(ev.id)} style={btn(T, "secondary")} disabled={!regs.length}>Check-in</button><button onClick={printRoster} style={btn(T, "secondary")} disabled={!regs.length}>Print roster</button><button onClick={() => setEditing(ev)} style={btn(T, "secondary")}>Edit</button><button onClick={deleteEvent} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Delete</button></>}>
        <div className="stat-row" style={statRow}>
          <Stat T={T} n={regs.length} l="Registered" />
          {ev.capacity > 0 && <Stat T={T} n={Math.max(0, ev.capacity - regs.length)} l="Spots left" tone={regs.length >= ev.capacity ? T.orange : undefined} />}
          <Stat T={T} n={attended} l="Attended" />
          {ev.ticket > 0 && <Stat T={T} n={money(revenue)} l="Ticket revenue" />}
        </div>
        {ev.ticket > 75 && (ev.fmvPerTicket === undefined || ev.fmvPerTicket === "") && (
          <div style={{ background: T.orange + "1a", border: `1px solid ${T.orange}55`, borderRadius: T.radiusMd, padding: "10px 14px", fontSize: 12.5, color: T.text, marginBottom: 12, lineHeight: 1.5 }}>
            Tickets are {money(ev.ticket)}. If attendees receive a meal or other benefit, the IRS requires a written statement of the deductible portion for payments over $75. Use <strong>Edit</strong> to enter the value of what attendees receive; each attendee’s <strong>Receipt</strong> will then state it.
          </div>
        )}
        <div className="two-col" style={two}>
          <Panel T={T} title="Register someone">
            <EventRegister T={T} contacts={contacts} ticket={ev.ticket} onAdd={addReg} atCapacity={ev.capacity > 0 && regs.length >= ev.capacity} />
            {ev.notes && <p style={{ ...tiny(T), marginTop: 14 }}>{ev.notes}</p>}
          </Panel>
          {waitlist.length > 0 && (
            <Panel T={T} title={`Waitlist (${waitlist.length})`}>
              <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>These people signed up after the event filled. No ticket payment has been taken. If a place opens, use “Give a place” — that registers them and takes payment if there's a ticket price.</p>
              {waitlist.map((w, i) => (
                <div key={w.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: i < waitlist.length - 1 ? `1px solid ${T.border}` : "none" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{i + 1}. {w.name}</div>
                    <div style={{ fontSize: 11.5, color: T.textMuted }}>Added {fmtDate(w.added)}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    <button onClick={() => ev.ticket > 0 ? setPromoting({ id: w.id, method: "Cash", checkNumber: "" }) : promoteFromWaitlist(w.id)} style={btn(T, "secondary", "sm")}>Give a place</button>
                    <button onClick={() => removeFromWaitlist(w.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
                  </div>
                  {promoting && promoting.id === w.id && (
                    <div style={{ flexBasis: "100%", display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
                      <div style={{ width: 150 }}><Select T={T} label="Paid by" value={promoting.method} onChange={(v) => setPromoting({ ...promoting, method: v })} options={["Cash", "Check", "Credit card", "Online", "Other"]} /></div>
                      {promoting.method === "Check" && <div style={{ width: 130 }}><Field T={T} label="Check number" value={promoting.checkNumber} onChange={(v) => setPromoting({ ...promoting, checkNumber: v })} placeholder="e.g. 1042" /></div>}
                      <button onClick={() => promoteFromWaitlist(w.id, promoting)} style={btn(T, "primary", "sm")}>Give a place & charge {money(ev.ticket)}</button>
                      <button onClick={() => setPromoting(null)} style={btn(T, "secondary", "sm")}>Cancel</button>
                    </div>
                  )}
                </div>
              ))}
            </Panel>
          )}
          <Panel T={T} title={`Registrations (${regs.length})`}>
            {regs.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No one registered yet.</p> : regs.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                <input type="checkbox" checked={!!r.attended} onChange={() => toggleAttend(r.id)} title="Attended" style={{ width: 16, height: 16, accentColor: T.green }} />
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 600 }}>{r.name}</div>{r.paid > 0 && <div style={muted2(T)}>paid {money(r.paid)}{r.method ? ` · ${r.method}${r.checkNumber ? " #" + r.checkNumber : ""}` : ""}</div>}</div>
                {r.attended && <Badge T={T} tone={T.green}>here</Badge>}
                {r.paid > 0 && <button onClick={() => printTicketReceipt(ev, r, r.contactId ? (contacts || []).find((c) => c.id === r.contactId) : null)} style={linkBtn(T)}>Receipt</button>}
                <button onClick={() => removeReg(r.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
              </div>
            ))}
          </Panel>
        </div>
        <Panel T={T} title="Financials" head={<span style={{ fontSize: 13, fontWeight: 700, color: netEvent >= 0 ? T.green : T.red }}>Net: {money(netEvent)}</span>}>
          <div style={{ display: "flex", gap: 20, marginBottom: 12, fontSize: 13 }}>
            <span>Ticket revenue: <strong>{money(revenue)}</strong></span>
            <span>Expenses: <strong>{money(totalExpenses)}</strong></span>
          </div>
          {expenses.map((e) => (
            <div key={e.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
              <span>{e.desc}</span>
              <span style={{ display: "flex", gap: 10, alignItems: "center" }}>{money(e.amount)}<button onClick={() => removeExpense(e.id)} style={{ ...linkBtn(T), color: T.red, fontSize: 11 }}>Remove</button></span>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "flex-end" }}>
            <Field T={T} label="Expense description" value={newExp.desc} onChange={(v) => setNewExp({ ...newExp, desc: v })} w={2} />
            <Field T={T} label="Amount" value={newExp.amount} onChange={(v) => setNewExp({ ...newExp, amount: v })} w={1} />
            <button onClick={addExpense} disabled={!newExp.desc.trim() || !(Number(newExp.amount) > 0)} style={{ ...btn(T, "secondary", "sm"), opacity: newExp.desc.trim() && Number(newExp.amount) > 0 ? 1 : 0.5, whiteSpace: "nowrap" }}>+ Add</button>
          </div>
        </Panel>
        <EventAssignments T={T} ev={ev} update={update} contacts={contacts} setContacts={setContacts} contactTags={contactTags} setContactTags={setContactTags} committees={committees} />
      </Page>
    );
  }

  const now = new Date(); now.setHours(0, 0, 0, 0);
  // dayStart, not new Date(iso): UTC parsing put today's events in "Past" all day
  // and displayed the previous day's number in the date chip.
  const upcoming = evs.filter((e) => { const d = dayStart(e.date); return d && d >= now; }).sort((a, b) => (dayStart(a.date) || 0) - (dayStart(b.date) || 0));
  const past = evs.filter((e) => { const d = dayStart(e.date); return !d || d < now; }).sort((a, b) => (dayStart(b.date) || 0) - (dayStart(a.date) || 0));
  const row = (e) => (
    <div key={e.id} onClick={() => setSel(e.id)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, cursor: "pointer", background: T.surface }}>
      <div style={{ textAlign: "center", minWidth: 46 }}>
        <div style={{ fontSize: 11, color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>{dayStart(e.date) ? dayStart(e.date).toLocaleDateString("en-US", { month: "short" }) : "No"}</div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: dayStart(e.date) ? 20 : 13, fontWeight: 800 }}>{dayStart(e.date) ? dayStart(e.date).getDate() : "date"}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{e.name}</div><div style={muted2(T)}>{e.time ? e.time + " · " : ""}{e.location || "No location"}{e.ticket > 0 ? " · " + money(e.ticket) : " · Free"}</div></div>
      <div style={{ textAlign: "right" }}><div style={{ fontSize: 13, fontWeight: 700 }}>{(e.regs || []).length}{e.capacity > 0 ? `/${e.capacity}` : ""}</div><div style={muted2(T)}>registered</div></div>
    </div>
  );
  return (
    <Page T={T} title="Events" help={HELP.events} sub="Lectures, tours, and fundraisers. Track registration, attendance, and ticket revenue."
      action={<button onClick={() => setEditing(blank())} style={btn(T)}>+ New event</button>}>
      {evs.length === 0 ? (
        <Panel T={T}><div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}><div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>📅</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No events yet</div><div style={{ fontSize: 13, marginTop: 4 }}>Create your first event to start taking registrations.</div></div></Panel>
      ) : (
        <>
          <Panel T={T} title={`Upcoming (${upcoming.length})`}>{upcoming.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No upcoming events.</p> : upcoming.map(row)}</Panel>
          {past.length > 0 && <Panel T={T} title={`Past (${past.length})`}>{past.map(row)}</Panel>}
        </>
      )}
    </Page>
  );
}
function EventRegister({ T, contacts, ticket, onAdd, atCapacity }) {
  const [mode, setMode] = useState("contact");
  const [contactId, setContactId] = useState("");
  const [name, setName] = useState("");
  const [method, setMethod] = useState("Cash");
  const [checkNumber, setCheckNumber] = useState("");
  const pay = { method, checkNumber: method === "Check" ? checkNumber.trim() : "" };
  const go = () => {
    if (mode === "contact") { const c = (contacts || []).find((x) => x.id === contactId); if (c) { onAdd(fullName(c), c.id, pay); setContactId(""); setCheckNumber(""); } }
    else if (name.trim()) { onAdd(name.trim(), "", pay); setName(""); setCheckNumber(""); }
  };
  return (
    <>
      {atCapacity && <div style={{ background: T.orange + "1a", border: `1px solid ${T.orange}55`, color: T.orange, borderRadius: T.radiusMd, padding: "8px 11px", fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>At capacity — registering adds to a waitlist.</div>}
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => setMode("contact")} style={{ ...btn(T, mode === "contact" ? "primary" : "secondary", "sm"), flex: 1 }}>Existing contact</button>
        <button onClick={() => setMode("guest")} style={{ ...btn(T, mode === "guest" ? "primary" : "secondary", "sm"), flex: 1 }}>Guest</button>
      </div>
      {mode === "contact" ? <MemberSearch T={T} contacts={contacts} value={contactId} onPick={setContactId} /> : <Field T={T} label="Guest name" value={name} onChange={setName} placeholder="First Last" />}
      {ticket > 0 && !atCapacity && (
        <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <Select T={T} label="Paid by" value={method} onChange={setMethod} options={["Cash", "Check", "Credit card", "Online", "Other"]} />
          {method === "Check" && <Field T={T} label="Check number" value={checkNumber} onChange={setCheckNumber} placeholder="e.g. 1042" />}
        </div>
      )}
      <button onClick={go} style={{ ...btn(T), marginTop: 12, width: "100%" }}>{atCapacity ? "Add to the waitlist" : ticket > 0 ? `Register & charge ${money(ticket)}` : "Register"}</button>
      {ticket > 0 && !atCapacity && <p style={tiny(T)}>The {money(ticket)} ticket is recorded as a payment automatically.</p>}
    </>
  );
}
function EventEdit({ T, init, onSave, onCancel }) {
  const [e, setE] = useState(init);
  const set = (k, v) => setE({ ...e, [k]: v });
  return (
    <Page T={T} title={init.name ? `Edit ${init.name}` : "New event"} sub="Set the details, capacity, and ticket price." back={onCancel}>
      <Panel T={T} title="Event details">
        <Field T={T} label="Event name" value={e.name} onChange={(v) => set("name", v)} placeholder="e.g. Galveston 1900 Storm Lecture" />
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Date" value={e.date} onChange={(v) => set("date", v)} type="date" />
          <Field T={T} label="Time" value={e.time} onChange={(v) => set("time", v)} placeholder="e.g. 6:30 PM" />
        </div>
        <div style={{ marginTop: 12 }}><Field T={T} label="Location" value={e.location} onChange={(v) => set("location", v)} placeholder="e.g. Dickinson Library, Room A" /></div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Capacity (0 = unlimited)" value={String(e.capacity)} onChange={(v) => set("capacity", parseInt(v, 10) || 0)} type="number" />
          <Field T={T} label="Ticket price ($, 0 = free)" value={Number(e.ticket) || 0} onChange={(v) => set("ticket", Number(v) || 0)} type="number" />
        </div>
        {Number(e.ticket) > 0 && (
          <div style={{ marginTop: 12, padding: "12px 14px", background: T.surfaceAlt, border: `1px solid ${Number(e.ticket) > 75 && (e.fmvPerTicket === undefined || e.fmvPerTicket === "") ? T.orange : T.border}`, borderRadius: T.radiusMd }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "0 0 220px" }}><Field T={T} label="Value of what each attendee receives ($)" value={e.fmvPerTicket === undefined ? "" : String(e.fmvPerTicket)} onChange={(v) => set("fmvPerTicket", v.replace(/[^0-9.]/g, ""))} placeholder="e.g. 40" /></div>
              <div style={{ flex: "1 1 220px" }}><Field T={T} label="What that is (optional)" value={e.fmvDesc || ""} onChange={(v) => set("fmvDesc", v)} placeholder="e.g. dinner and wine" /></div>
            </div>
            <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0", lineHeight: 1.5 }}>
              {e.fmvPerTicket !== undefined && e.fmvPerTicket !== ""
                ? `Deductible portion per ticket: ${money(Math.max(0, Number(e.ticket) - (Number(e.fmvPerTicket) || 0)))}. Ticket receipts will state this.`
                : "For a fundraiser, enter the value of the meal, drinks, or other benefits. Enter 0 if attendees receive nothing of value (the whole ticket is a gift). For a plain admission ticket, leave it blank."}
              {Number(e.ticket) > 75 ? " Tickets over $75 that are partly a gift require a written disclosure to the buyer — print each attendee’s receipt from the registration list." : ""}
            </p>
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Notes</label>
          <textarea value={e.notes} onChange={(ev) => set("notes", ev.target.value)} rows={3} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onSave(e)} disabled={!e.name.trim()} style={{ ...btn(T), opacity: e.name.trim() ? 1 : 0.5 }}>Save event</button>
        </div>
      </Panel>
    </Page>
  );
}

// ── exports ──
export { Events, EventCheckIn, EventAssignments, EventRegister, EventEdit, PostcardPrinter };
