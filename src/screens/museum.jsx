import { Field, HestiaCtx, Page, Panel, Stat, Td, Th, Badge, MemberSearch, Select } from "../ui/primitives.jsx";
import { HELP, RESEARCH_STATUSES } from "../lib/help.js";
import { ORG_NAME, appAlert, appConfirm } from "../lib/runtime.js";
import React, { useState } from "react";
import { btn, linkBtn, statRow, tiny } from "../ui/style.jsx";
import { escHtml, fmtAnyDate, todayISO } from "../lib/format.js";
import { fiscalYearRange, fiscalYearOf } from "../lib/dues.js";
import { printHTML } from "../lib/receipts.js";
import { visitorTotal } from "../lib/giving.js";
import { fullName, findByMemberNo } from "../lib/contacts.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
function VisitorLog({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const log = (ctx.visitorLog || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const blank = { date: todayISO(), adults: "", children: "", seniors: "", groupName: "", groupSize: "", notes: "" };
  const [f, setF] = useState(blank);
  const set = (k, v) => setF((p) => ({ ...p, [k]: k === "date" || k === "groupName" || k === "notes" ? v : v.replace(/[^0-9]/g, "") }));
  const n = (x) => Number(x) || 0;
  const entryTotal = visitorTotal(f);
  const save = async () => {
    if (!f.date || entryTotal <= 0) { appAlert("Enter the date and at least one visitor."); return; }
    // Group size is ADDED to adults/children/seniors. Entering the same students in both doubles them.
    if (n(f.groupSize) > 0 && (n(f.adults) + n(f.children) + n(f.seniors)) > 0) {
      const ok = await appConfirm(`This counts ${n(f.adults) + n(f.children) + n(f.seniors)} individual visitor(s) PLUS a group of ${n(f.groupSize)} — ${entryTotal} in all. If the group's people are already in Adults/Children/Seniors, Cancel and clear one of them so they aren't counted twice.`);
      if (!ok) return;
    }
    ctx.setVisitorLog((prev) => [{ id: "vis" + Date.now(), ...f, adults: n(f.adults), children: n(f.children), seniors: n(f.seniors), groupSize: n(f.groupSize) }, ...(prev || [])]);
    setF({ ...blank, date: f.date });
  };
  // Member visits: look up by number (card scan) or name; counted as adults in the day's totals
  const [mScan, setMScan] = useState(""); const [mId, setMId] = useState(""); const [mParty, setMParty] = useState("");
  const addMemberVisit = () => {
    const m = (ctx.contacts || []).find((c) => c.id === mId); if (!m) return;
    const n = Math.max(1, Number(mParty) || 1);
    ctx.setVisitorLog((prev) => [{ id: "vis" + Date.now(), date: f.date || todayISO(), adults: n, children: 0, seniors: 0, groupName: "", groupSize: 0, notes: `Member visit: ${fullName(m)}`, memberId: m.id }, ...(prev || [])]);
    setMId(""); setMParty("");
  };
  const remove = async (v) => { if (await appConfirm(`Delete the ${fmtAnyDate(v.date)} entry (${visitorTotal(v)} visitors)?`)) ctx.setVisitorLog((prev) => prev.filter((x) => x.id !== v.id)); };
  const fy = fiscalYearRange(0); const lfy = fiscalYearRange(-1);
  const sumRange = (r) => (ctx.visitorLog || []).filter((v) => v.date >= r.from && v.date <= r.to).reduce((a, v) => a + visitorTotal(v), 0);
  const monthKey = (d) => (d || "").slice(0, 7);
  const months = Array.from(new Set(log.map((v) => monthKey(v.date)))).slice(0, 12);
  const print = () => printHTML("Visitor log", `<h1>Museum visitors</h1><div class="sub">${escHtml(ORG_NAME || "")} · ${fy.label}: ${sumRange(fy)} visitors · table: the ${months.length} most recent month${months.length === 1 ? "" : "s"} with visits</div>
    <table><thead><tr><th>Month</th><th style="text-align:right">Adults</th><th style="text-align:right">Children</th><th style="text-align:right">Seniors</th><th style="text-align:right">Group visitors</th><th style="text-align:right">Total</th></tr></thead><tbody>
    ${months.map((m) => { const vs = log.filter((v) => monthKey(v.date) === m); const s = (k) => vs.reduce((a, v) => a + (Number(v[k]) || 0), 0); return `<tr><td>${m}</td><td style="text-align:right">${s("adults")}</td><td style="text-align:right">${s("children")}</td><td style="text-align:right">${s("seniors")}</td><td style="text-align:right">${s("groupSize")}</td><td style="text-align:right">${vs.reduce((a, v) => a + visitorTotal(v), 0)}</td></tr>`; }).join("")}</tbody></table>`);
  return (
    <Page T={T} title="Visitor Log" help={HELP.visitors} sub="Daily museum attendance — the numbers grant applications and annual reports ask for." action={<button onClick={print} style={btn(T, "secondary")}>Print summary</button>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={(ctx.visitorLog || []).filter((v) => v.date === todayISO()).reduce((a, v) => a + visitorTotal(v), 0)} l="Today" />
        <Stat T={T} n={sumRange(fy)} l={`This year (${fy.label})`} />
        <Stat T={T} n={sumRange(lfy)} l={`Last year (${lfy.label})`} />
      </div>
      <Panel T={T} title="Record visitors">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 160px" }}><Field T={T} label="Date" value={f.date} onChange={(v) => set("date", v)} type="date" /></div>
          {[["adults", "Adults"], ["children", "Children"], ["seniors", "Seniors"]].map(([k, l]) => <div key={k} style={{ flex: "0 0 100px" }}><Field T={T} label={l} value={f[k]} onChange={(v) => set(k, v)} placeholder="0" /></div>)}
          <div style={{ flex: "1 1 180px" }}><Field T={T} label="School / tour group (optional)" value={f.groupName} onChange={(v) => set("groupName", v)} placeholder="e.g. Dickinson ISD 4th grade" /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="Group size" value={f.groupSize} onChange={(v) => set("groupSize", v)} placeholder="0" /></div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginTop: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}><Field T={T} label="Notes (optional)" value={f.notes} onChange={(v) => set("notes", v)} placeholder="e.g. Heritage Day open house" /></div>
          <button onClick={save} style={btn(T)}>Add {entryTotal > 0 ? entryTotal + " visitor" + (entryTotal === 1 ? "" : "s") : ""}</button>
        </div>
        <p style={tiny(T)}>Several entries on the same day are fine (morning and afternoon counts, or a separate line per group) — totals add them up. Group size is added to the other counts: record a school group either as its size or under Adults/Children, not both.</p>
      </Panel>
      <Panel T={T} title="Member visit">
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 200px" }}><Field T={T} label="Member # or scan card" value={mScan} onChange={setMScan} placeholder="then press Enter" onKeyDown={(e) => { if (e.key === "Enter") { const hit = findByMemberNo(ctx.contacts, mScan); if (hit) { setMId(hit.id); setMScan(""); } else if (mScan.trim()) appAlert(`No member has number ${mScan.trim()}.`); } }} /></div>
          <div style={{ flex: "1 1 240px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>or find by name</label><MemberSearch T={T} contacts={(ctx.contacts || []).filter((c) => c.level && !c.deceased)} value={mId} onPick={setMId} /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="Party size" value={mParty} onChange={(v) => setMParty(v.replace(/[^0-9]/g, ""))} placeholder="1" /></div>
          <button onClick={addMemberVisit} disabled={!mId} style={{ ...btn(T), opacity: mId ? 1 : 0.5 }}>Record visit</button>
        </div>
        {mId && (() => { const m = (ctx.contacts || []).find((c) => c.id === mId); if (!m) return null; const current = m.status === "active" || m.status === "lifetime"; return <p style={{ fontSize: 12.5, margin: "8px 0 0", color: current ? T.green : T.orange }}>{current ? "\u2713 Current member" : `Membership ${m.status || "not current"}`}{m.renews && m.status !== "lifetime" ? ` \u00b7 valid through ${fmtAnyDate(m.renews)}` : ""}{m.level ? ` \u00b7 ${m.level}` : ""}</p>; })()}
        <p style={tiny(T)}>Counts in the day{"\u2019"}s totals like any other entry, and shows on the member{"\u2019"}s record {"\u2014"} handy for seeing whether members use their membership.</p>
      </Panel>
      <Panel T={T} title="Recent entries">
        {log.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No visitors recorded yet.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Date", "Adults", "Children", "Seniors", "Group", "Total", "Notes", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{log.slice(0, 60).map((v) => (<tr key={v.id} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{fmtAnyDate(v.date)}</Td><Td T={T}>{v.adults || ""}</Td><Td T={T}>{v.children || ""}</Td><Td T={T}>{v.seniors || ""}</Td><Td T={T}>{v.groupName ? `${v.groupName} (${v.groupSize || 0})` : (v.groupSize || "")}</Td><Td T={T}><strong>{visitorTotal(v)}</strong></Td><Td T={T}>{v.notes || ""}</Td><Td T={T}><button onClick={() => remove(v)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></Td></tr>))}</tbody>
          </table>)}
      </Panel>
    </Page>
  );
}
function ResearchRequests({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const list = ctx.researchRequests || [];
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("Open");
  const blank = () => ({ id: "rr" + Date.now(), received: todayISO(), requester: "", contactId: "", email: "", phone: "", topic: "", details: "", status: "New", assignedTo: "", fee: "", feePaid: false, answer: "", answeredOn: "" });
  const shown = list.filter((r) => filter === "All" ? true : filter === "Open" ? !["Answered", "Closed"].includes(r.status) : r.status === filter).sort((a, b) => (b.received || "").localeCompare(a.received || ""));
  if (editing) {
    const r = editing; const set = (k, v) => setEditing((p) => ({ ...p, [k]: v }));
    const save = () => {
      if (!(r.requester || "").trim() || !(r.topic || "").trim()) { appAlert("Enter who asked and what they’re looking for."); return; }
      const rec = { ...r, answeredOn: r.status === "Answered" && !r.answeredOn ? todayISO() : r.answeredOn };
      ctx.setResearchRequests((prev) => (prev || []).some((x) => x.id === rec.id) ? prev.map((x) => x.id === rec.id ? rec : x) : [rec, ...(prev || [])]);
      setEditing(null);
    };
    const del = async () => { if (await appConfirm("Delete this research request?")) { ctx.setResearchRequests((prev) => prev.filter((x) => x.id !== r.id)); setEditing(null); } };
    return (
      <Page T={T} title={list.some((x) => x.id === r.id) ? "Research request" : "New research request"} back={() => setEditing(null)}
        action={<>{list.some((x) => x.id === r.id) && <button onClick={del} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button>}<button onClick={() => setEditing(null)} style={btn(T, "secondary")}>Cancel</button><button onClick={save} style={btn(T)}>Save</button></>}>
        <Panel T={T} title="Who’s asking">
          <div style={{ marginBottom: 10 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Existing contact (optional)</label>
            <MemberSearch T={T} contacts={ctx.contacts || []} value={r.contactId} onPick={(id) => { const c = (ctx.contacts || []).find((x) => x.id === id); setEditing((p) => ({ ...p, contactId: id, ...(c ? { requester: fullName(c), email: c.email || p.email, phone: c.cell || c.work || c.landline || p.phone } : {}) })); }} /></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Field T={T} label="Name" value={r.requester} onChange={(v) => set("requester", v)} />
            <Field T={T} label="Email" value={r.email} onChange={(v) => set("email", v)} />
            <Field T={T} label="Phone" value={r.phone} onChange={(v) => set("phone", v)} />
          </div>
        </Panel>
        <Panel T={T} title="The request">
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <Field T={T} label="Received" value={r.received} onChange={(v) => set("received", v)} type="date" />
            <Select T={T} label="Status" value={r.status} onChange={(v) => set("status", v)} options={RESEARCH_STATUSES} />
            <Field T={T} label="Assigned to" value={r.assignedTo} onChange={(v) => set("assignedTo", v)} placeholder="volunteer or staff" />
          </div>
          <div style={{ marginBottom: 10 }}><Field T={T} label="Topic" value={r.topic} onChange={(v) => set("topic", v)} placeholder="e.g. Family of Johann Mueller, Dickinson, 1890s" /></div>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Details</label>
          <textarea value={r.details} onChange={(e) => set("details", e.target.value)} rows={4} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, fontFamily: T.fontBody }} />
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
            <div style={{ flex: "0 0 140px" }}><Field T={T} label="Research fee ($)" value={String(r.fee || "")} onChange={(v) => set("fee", v.replace(/[^0-9.]/g, ""))} placeholder="0" /></div>
            <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, paddingBottom: 9 }}><input type="checkbox" checked={!!r.feePaid} onChange={(e) => set("feePaid", e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />Fee paid</label>
          </div>
          <p style={tiny(T)}>Ticking “Fee paid” only notes it here. To count the money in your reports, record it as a payment or gift too.</p>
        </Panel>
        <Panel T={T} title="What we found">
          <textarea value={r.answer} onChange={(e) => set("answer", e.target.value)} rows={4} placeholder="Sources checked, what was sent, follow-ups" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, fontFamily: T.fontBody }} />
        </Panel>
      </Page>
    );
  }
  const open = list.filter((r) => !["Answered", "Closed"].includes(r.status)).length;
  return (
    <Page T={T} title="Research Requests" help={HELP.research} sub="Questions from the public, genealogists, and researchers — who asked, what they need, and what you sent back." action={<button onClick={() => setEditing(blank())} style={btn(T)}>+ New request</button>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={open} l="Open" tone={open ? T.orange : undefined} />
        <Stat T={T} n={list.filter((r) => r.status === "Answered" && fiscalYearOf(r.answeredOn) === fiscalYearRange(0).year).length} l="Answered this year" />
        <Stat T={T} n={list.length} l="All time" />
      </div>
      <div style={{ display: "flex", gap: 7, marginBottom: 12, flexWrap: "wrap" }}>{["Open", "All", ...RESEARCH_STATUSES].map((s) => <button key={s} onClick={() => setFilter(s)} style={btn(T, filter === s ? "primary" : "secondary", "sm")}>{s}</button>)}</div>
      <Panel T={T} pad={6}>
        {shown.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 12 }}>No requests here.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Received", "From", "Topic", "Status", "Assigned", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{shown.map((r) => (<tr key={r.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setEditing({ ...r })}>
              <Td T={T}>{fmtAnyDate(r.received)}</Td><Td T={T} name>{r.requester}</Td><Td T={T}>{r.topic}</Td><Td T={T}><Badge T={T} tone={["Answered", "Closed"].includes(r.status) ? T.green : r.status === "New" ? T.orange : T.accent}>{r.status}</Badge></Td><Td T={T}>{r.assignedTo || ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
          </table>)}
      </Panel>
    </Page>
  );
}

// ── exports ──
export { VisitorLog, ResearchRequests };
