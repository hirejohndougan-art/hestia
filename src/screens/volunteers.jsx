import { SortTable } from "../ui/sorttable.jsx";
import { Badge, Page, Panel, Stat, Td, Th, Field, Select } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { KV, btn, statRow, two, linkBtn, muted2 } from "../ui/style.jsx";
import { appConfirm, appAlert } from "../lib/runtime.js";
import { fmtDate, todayISO, escHtml } from "../lib/format.js";
import { fullName, VOL_ROLES } from "../lib/contacts.js";
import { printHTML } from "../lib/receipts.js";
import { useState } from "react";
import { csvCell, downloadText } from "../lib/print.js";
import { compareNames, listName } from "../lib/tablesort.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
const E = escHtml;
// ════ VOLUNTEERS (contact-backed: roster, scheduling, hours) ════
// Volunteers are now contacts tagged "Volunteer". Each carries a `.vol` detail
// object (roles, skills, availability, etc.). This page is a filtered view over
// contacts; editing a volunteer's details happens on their contact page.
function Volunteers({ T, contacts, setContacts, shifts, setShifts, volHours, setVolHours, tasks, go }) {
  const [tab, setTab] = useState("roster");
  const [sel, setSel] = useState(null);
  const [adding, setAdding] = useState(false);

  // Flatten a contact into the {name, status, roles, ...} shape the rest of the
  // page (and VolSchedule/VolHoursLog) expects.
  const toVol = (c) => ({ id: c.id, name: fullName(c), email: c.email || "", phone: c.cell || c.work || c.landline || "", ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active", _contact: c });
  const volunteers = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && !c.deceased).map(toVol).sort((a, b) => a.name.localeCompare(b.name));

  const removeVol = (id) => {
    // Demote: drop the Volunteer tag + vol details and take them off UPCOMING shifts. Their past
    // hours and past shifts stay — they're history that reports and the Annual Report count.
    // (Before 0.9.91 this deleted every hour they had ever logged.)
    const today = todayISO();
    setContacts((prev) => prev.map((c) => c.id === id ? { ...c, tags: (c.tags || []).filter((t) => t !== "Volunteer"), vol: undefined } : c));
    setShifts((prev) => prev.map((s) => (s.date || "") >= today ? { ...s, signups: (s.signups || []).filter((sid) => sid !== id) } : s));
    setSel(null);
  };
  const hoursFor = (id) => volHours.filter((h) => h.volId === id).reduce((a, h) => a + (Number(h.hours) || 0), 0);
  // hours can belong to someone no longer tagged a volunteer: fall back to their contact record
  const nameFor = (id) => { const v = volunteers.find((x) => x.id === id); if (v) return v.name; const c = (contacts || []).find((x) => x.id === id); return c ? fullName(c) : "Unknown"; };
  const taskTitleFor = (id) => { if (!id) return ""; const t = (tasks || []).find((x) => x.id === id); return t ? t.title : "(deleted task)"; };

  // ---- detail view ----
  if (sel) {
    const v = volunteers.find((x) => x.id === sel); if (!v) { queueMicrotask(() => setSel(null)); return null; }
    const myHours = volHours.filter((h) => h.volId === v.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const myShifts = shifts.filter((s) => (s.signups || []).includes(v.id)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const printProfile = () => printHTML(`Volunteer, ${v.name}`, `
      <h1>${E(v.name)}</h1><div class="sub">${E(v.status)} · ${E((v.roles || []).join(", ") || "no roles set")}</div>
      ${v.email ? `<div class="row"><span class="k">Email</span><span>${E(v.email)}</span></div>` : ""}
      ${v.phone ? `<div class="row"><span class="k">Phone</span><span>${E(v.phone)}</span></div>` : ""}
      <div class="row"><span class="k">Skills</span><span>${E((v.skills || []).join(", ") || "—")}</span></div>
      <div class="row"><span class="k">Availability</span><span>${E((v.days || []).join(", "))}${v.freq ? " · " + E(v.freq) : ""}</span></div>
      <div class="row"><span class="k">Start date</span><span>${fmtDate(v.startDate) || "—"}</span></div>
      <div class="row"><span class="k">Total hours</span><span>${hoursFor(v.id).toFixed(1)}</span></div>
      ${v.emergencyName ? `<div class="row"><span class="k">Emergency contact</span><span>${E(v.emergencyName)}${v.emergencyPhone ? " · " + E(v.emergencyPhone) : ""}</span></div>` : ""}
      ${v.bgCheck ? `<div class="row"><span class="k">Background check</span><span>On file</span></div>` : ""}
      ${v.causes ? `<div class="row"><span class="k">Causes they care about</span><span>${E(v.causes)}</span></div>` : ""}
      ${v.notes ? `<div class="row"><span class="k">Notes</span><span>${E(v.notes)}</span></div>` : ""}`);
    return (
      <Page T={T} title={v.name} sub={`${v.status} · ${hoursFor(v.id).toFixed(1)} hours logged`} back={() => setSel(null)}
        action={<><button onClick={() => { appConfirm(`Remove ${v.name} from volunteers? This clears their volunteer details and takes them off upcoming shifts. Their past hours stay in your reports, and their contact record stays.`).then((ok) => { if (ok) removeVol(v.id); }); }} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Remove from volunteers</button><button onClick={() => go && go("contacts", v.id)} style={btn(T, "secondary")}>Edit on contact page</button><button onClick={printProfile} style={btn(T)}>Print</button></>}>
        <div className="two-col" style={two}>
          <Panel T={T} title="Profile">
            {v.email && <KV T={T} k="Email" v={v.email} />}
            {v.phone && <KV T={T} k="Phone" v={v.phone} />}
            <KV T={T} k="Status" v={<Badge T={T} tone={v.status === "Active" ? T.green : v.status === "Prospective" ? T.orange : T.textMuted}>{v.status}</Badge>} />
            <KV T={T} k="Roles" v={<span style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>{(v.roles || []).length ? v.roles.map((r) => <Badge key={r} T={T}>{r}</Badge>) : "—"}</span>} />
            <KV T={T} k="Skills" v={(v.skills || []).join(", ") || "—"} />
            <KV T={T} k="Availability" v={`${(v.days || []).join(", ") || "—"}${v.freq ? " · " + v.freq : ""}`} />
            <KV T={T} k="Start date" v={fmtDate(v.startDate) || "—"} />
            {v.bgCheck && <KV T={T} k="Background check" v={<Badge T={T} tone={T.green}>on file</Badge>} />}
            {v.emergencyName && <KV T={T} k="Emergency contact" v={`${v.emergencyName}${v.emergencyPhone ? " · " + v.emergencyPhone : ""}`} />}
            {v.notes && <KV T={T} k="Notes" v={v.notes} />}
          </Panel>
          <div>
            <Panel T={T} title="Hours" head={<Badge T={T} tone={T.accent}>{hoursFor(v.id).toFixed(1)} total</Badge>}>
              {myHours.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No hours logged yet.</p> : myHours.slice(0, 8).map((h) => (
                <div key={h.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
                  <span style={{ color: T.textMuted }}>{fmtDate(h.date)}{h.role ? " · " + h.role : ""}{h.taskId ? " · " + taskTitleFor(h.taskId) : ""}</span>
                  <strong style={{ color: T.text }}>{Number(h.hours).toFixed(1)} h</strong>
                </div>
              ))}
            </Panel>
            <Panel T={T} title="Upcoming shifts">
              {myShifts.filter((s) => s.date >= todayISO()).length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Not signed up for any upcoming shifts.</p> : myShifts.filter((s) => s.date >= todayISO()).map((s) => (
                <div key={s.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
                  <span style={{ color: T.textMuted }}>{fmtDate(s.date)} · {s.role}</span><span style={{ color: T.textDim }}>{s.start}–{s.end}</span>
                </div>
              ))}
            </Panel>
          </div>
        </div>
      </Page>
    );
  }

  // ---- main tabbed view ----
  const active = volunteers.filter((v) => v.status === "Active").length;
  const prospective = volunteers.filter((v) => v.status === "Prospective").length;
  const totalHours = volHours.reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const addAsVolunteer = (id) => { setContacts((prev) => prev.map((c) => c.id === id ? { ...c, tags: Array.from(new Set([...(c.tags || []), "Volunteer"])), vol: { ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active" } } : c)); setAdding(false); setSel(id); };
  return (
    <Page T={T} title="Volunteers" help={HELP.volunteers} sub="Roster, scheduling, and hours for the people who give their time. Volunteers are contacts tagged “Volunteer.”"
      action={<button onClick={() => setAdding(true)} style={btn(T)}>+ Add volunteer</button>}>
      {adding && <AddVolunteerModal T={T} contacts={contacts} existing={volunteers} onPick={addAsVolunteer} onClose={() => setAdding(false)} go={go} />}
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={active} l="Active" tone={active ? T.green : undefined} />
        <Stat T={T} n={prospective} l="Prospective" tone={prospective ? T.orange : undefined} />
        <Stat T={T} n={volunteers.length} l="Total volunteers" />
        <Stat T={T} n={totalHours.toFixed(0)} l="Hours logged" />
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {[["roster", "Roster"], ["schedule", "Schedule"], ["hours", "Hours"], ["reports", "Hours report"]].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary")}>{label}</button>
        ))}
      </div>

      {tab === "roster" && (
        <Panel T={T} pad={6}>
          {volunteers.length === 0 ? (
            <div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}>
              <div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>🙋</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No volunteers yet</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>Tap “Add volunteer” to tag a contact as a volunteer and start tracking roles, schedules, and hours.</div>
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
              <thead><tr>{["Name", "Status", "Roles", "Availability", "Hours", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {volunteers.map((v) => (
                  <tr key={v.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setSel(v.id)}>
                    <Td T={T} name>{v.name}</Td>
                    <Td T={T}><Badge T={T} tone={v.status === "Active" ? T.green : v.status === "Prospective" ? T.orange : T.textMuted}>{v.status}</Badge></Td>
                    <Td T={T}>{(v.roles || []).slice(0, 2).join(", ")}{(v.roles || []).length > 2 ? "…" : ""}</Td>
                    <Td T={T}>{(v.days || []).join(", ") || "—"}</Td>
                    <Td T={T}>{hoursFor(v.id).toFixed(1)}</Td>
                    <Td T={T}><span style={{ color: T.textDim, fontSize: 18 }}>›</span></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}

      {tab === "schedule" && <VolSchedule T={T} volunteers={volunteers} shifts={shifts} setShifts={setShifts} nameFor={nameFor} />}
      {tab === "hours" && <VolHoursLog T={T} volunteers={volunteers} volHours={volHours} setVolHours={setVolHours} tasks={tasks} nameFor={nameFor} hoursFor={hoursFor} taskTitleFor={taskTitleFor} />}
      {tab === "reports" && <VolHoursReport T={T} volunteers={volunteers} volHours={volHours} tasks={tasks} nameFor={nameFor} taskTitleFor={taskTitleFor} />}
    </Page>
  );
}
// ---- add an existing contact as a volunteer (tags them "Volunteer") ----
function AddVolunteerModal({ T, contacts, existing, onPick, onClose, go }) {
  const [q, setQ] = useState("");
  const have = new Set((existing || []).map((v) => v.id));
  const pool = (contacts || []).filter((c) => !have.has(c.id) && !c.deceased);
  const ql = q.trim().toLowerCase();
  const matches = ql
    ? pool.filter((c) => fullName(c).toLowerCase().includes(ql) || (c.email || "").toLowerCase().includes(ql)).slice(0, 30)
    : pool.slice(0, 30);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 60, padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.surface, borderRadius: T.radiusLg, border: `1px solid ${T.border}`, width: "min(520px, 100%)", maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: T.shadowLg }}>
        <div style={{ padding: "16px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, color: T.text }}>Add a volunteer</div>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 3 }}>Pick a contact to tag as a volunteer. Fill in their roles, skills, and availability on their contact page afterward.</div>
        </div>
        <div style={{ padding: "12px 18px 6px" }}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search contacts by name or email…" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, boxSizing: "border-box" }} />
        </div>
        <div style={{ overflow: "auto", padding: "4px 10px 10px" }}>
          {matches.length === 0 ? (
            <div style={{ padding: "20px 12px", textAlign: "center", color: T.textMuted, fontSize: 13 }}>
              {pool.length === 0 ? "Every contact is already a volunteer." : "No matching contacts."}
            </div>
          ) : matches.map((c) => (
            <button key={c.id} onClick={() => onPick(c.id)} style={{ width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, marginBottom: 6, cursor: "pointer" }}>
              <span><span style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{fullName(c)}</span>{c.email ? <span style={{ fontSize: 12, color: T.textMuted, marginLeft: 8 }}>{c.email}</span> : null}</span>
              <span style={{ color: T.accent, fontSize: 12.5, fontWeight: 700 }}>+ Add</span>
            </button>
          ))}
        </div>
        <div style={{ padding: "10px 18px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <button onClick={() => { onClose(); go && go("contacts"); }} style={{ ...linkBtn(T), fontSize: 12.5 }}>Need a new contact? Go to Contacts</button>
          <button onClick={onClose} style={btn(T, "secondary", "sm")}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
// ---- scheduling: create shifts, volunteers sign up ----
function VolSchedule({ T, volunteers, shifts, setShifts, nameFor }) {
  const [creating, setCreating] = useState(false);
  const [s, setS] = useState({ date: "", start: "09:00", end: "12:00", role: VOL_ROLES[0], slots: 2, notes: "" });
  const [assignTo, setAssignTo] = useState({}); // shiftId -> volunteerId pending pick
  const addShift = () => { if (s.start && s.end && s.end <= s.start) { appAlert("The shift has to end after it starts."); return; } setShifts((prev) => [...prev, { id: "sh" + Date.now(), ...s, slots: Number(s.slots) || 1, signups: [] }]); setCreating(false); setS({ date: "", start: "09:00", end: "12:00", role: VOL_ROLES[0], slots: 2, notes: "" }); };
  const removeShift = (id) => { appConfirm("Delete this shift?").then((ok) => { if (ok) setShifts((prev) => prev.filter((x) => x.id !== id)); }); };
  const slotsOf = (x) => Number(x.slots) || Number(x.need) || 1; // a shift Claude or the sample data made may not say; it read "Full" and nobody could be added
  const signUp = (shiftId, volId) => { if (!volId) return; setShifts((prev) => prev.map((x) => x.id === shiftId && !(x.signups || []).includes(volId) && (x.signups || []).length < slotsOf(x) ? { ...x, signups: [...(x.signups || []), volId] } : x)); setAssignTo({ ...assignTo, [shiftId]: "" }); };
  const dropOut = (shiftId, volId) => setShifts((prev) => prev.map((x) => x.id === shiftId ? { ...x, signups: (x.signups || []).filter((id) => id !== volId) } : x));
  const sorted = [...shifts].sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.start || "").localeCompare(b.start || ""));
  const upcoming = sorted.filter((x) => x.date >= todayISO());
  const past = sorted.filter((x) => x.date < todayISO()).reverse();
  const ShiftCard = ({ x }) => {
    const filled = (x.signups || []).length;
    const open = slotsOf(x) - filled;
    return (
      <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "13px 15px", marginBottom: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700 }}>{fmtDate(x.date)} · {x.role}</div>
            <div style={muted2(T)}>{x.start}–{x.end}{x.notes ? " · " + x.notes : ""}</div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Badge T={T} tone={open > 0 ? T.orange : T.green}>{open > 0 ? `${open} open` : "Full"}</Badge>
            <button onClick={() => removeShift(x.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          {(x.signups || []).map((id) => (
            <div key={id} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 99, padding: "4px 6px 4px 11px", fontSize: 12.5, marginRight: 6, marginBottom: 6 }}>
              {nameFor(id)}<button onClick={() => dropOut(x.id, id)} style={{ ...linkBtn(T), color: T.red, fontSize: 14, lineHeight: 1 }}>×</button>
            </div>
          ))}
          {open > 0 && volunteers.length > 0 && (
            <div style={{ display: "inline-flex", gap: 6, alignItems: "center", marginTop: 4 }}>
              <select value={assignTo[x.id] || ""} onChange={(e) => setAssignTo({ ...assignTo, [x.id]: e.target.value })}
                style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 9px", fontSize: 12.5, color: T.text }}>
                <option value="">Add volunteer…</option>
                {volunteers.filter((vv) => !(x.signups || []).includes(vv.id)).map((vv) => <option key={vv.id} value={vv.id}>{vv.name}</option>)}
              </select>
              <button onClick={() => signUp(x.id, assignTo[x.id])} disabled={!assignTo[x.id]} style={btn(T, "secondary", "sm")}>Add</button>
            </div>
          )}
        </div>
      </div>
    );
  };
  return (
    <>
      <div style={{ marginBottom: 14 }}>
        {creating ? (
          <Panel T={T} title="New shift">
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <Field T={T} label="Date" value={s.date} onChange={(x) => setS({ ...s, date: x })} type="date" />
              <Field T={T} label="Start" value={s.start} onChange={(x) => setS({ ...s, start: x })} type="time" />
              <Field T={T} label="End" value={s.end} onChange={(x) => setS({ ...s, end: x })} type="time" />
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <Select T={T} label="Role" value={s.role} onChange={(x) => setS({ ...s, role: x })} options={VOL_ROLES} />
              <Field T={T} label="Slots needed" value={String(s.slots)} onChange={(x) => setS({ ...s, slots: x })} type="number" />
            </div>
            <Field T={T} label="Notes" value={s.notes} onChange={(x) => setS({ ...s, notes: x })} placeholder="Optional, e.g. front desk coverage for the spring exhibit" />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
              <button onClick={() => setCreating(false)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={addShift} disabled={!s.date} style={{ ...btn(T), opacity: s.date ? 1 : 0.5 }}>Create shift</button>
            </div>
          </Panel>
        ) : (
          <button onClick={() => setCreating(true)} style={btn(T)}>+ New shift</button>
        )}
      </div>
      <Panel T={T} title="Upcoming shifts">
        {upcoming.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No upcoming shifts. Create one above.</p> : upcoming.map((x) => <ShiftCard key={x.id} x={x} />)}
      </Panel>
      {past.length > 0 && (
        <Panel T={T} title="Past shifts">
          {past.slice(0, 10).map((x) => <ShiftCard key={x.id} x={x} />)}
        </Panel>
      )}
    </>
  );
}
// ---- hours log ----
// ── Volunteer hours report: totals over a date range, grouped by volunteer,
// task, or role, with a print/export. Answers "how many hours this quarter",
// "hours per task", "who did what". Pure read over volHours + tasks.
function VolHoursReport({ T, volunteers, volHours, tasks, nameFor, taskTitleFor }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [volFilter, setVolFilter] = useState("");
  const [taskFilter, setTaskFilter] = useState("");
  const [groupBy, setGroupBy] = useState("volunteer"); // volunteer | task | role | none

  // Quick presets fill the date range from today's clock.
  const setPreset = (key) => {
    const now = new Date(); const y = now.getFullYear(); const iso = (d) => todayISO(d);
    if (key === "ytd") { setFrom(`${y}-01-01`); setTo(iso(now)); }
    else if (key === "q") { const q = Math.floor(now.getMonth() / 3); setFrom(iso(new Date(y, q * 3, 1))); setTo(iso(now)); }
    else if (key === "30") { const d = new Date(now); d.setDate(d.getDate() - 30); setFrom(iso(d)); setTo(iso(now)); }
    else if (key === "12mo") { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); setFrom(iso(d)); setTo(iso(now)); }
    else if (key === "all") { setFrom(""); setTo(""); }
  };

  // Filter: date range is inclusive; blank ends are open. volHours dates are ISO.
  const rows = (volHours || []).filter((h) => {
    if (from && (h.date || "") < from) return false;
    if (to && (h.date || "") > to) return false;
    if (volFilter && h.volId !== volFilter) return false;
    if (taskFilter === "__none__" && h.taskId) return false;
    else if (taskFilter && taskFilter !== "__none__" && h.taskId !== taskFilter) return false;
    return true;
  });
  // list order: volunteers A–Z by last name, newest entry first within each
  const byVolThenDate = (a, b) => compareNames(nameFor(a.volId), nameFor(b.volId)) || (b.date || "").localeCompare(a.date || "");
  const total = rows.reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const rangeLabel = (from || to) ? `${from ? fmtDate(from) : "start"} – ${to ? fmtDate(to) : "today"}` : "all time";

  // Build grouped subtotals.
  const groups = (() => {
    if (groupBy === "none") return null;
    const keyOf = (h) => groupBy === "volunteer" ? h.volId
      : groupBy === "task" ? (h.taskId || "__none__")
      : (h.role || "__none__");
    const labelOf = (k) => groupBy === "volunteer" ? listName(nameFor(k))
      : groupBy === "task" ? (k === "__none__" ? "No task" : taskTitleFor(k))
      : (k === "__none__" ? "No role" : k);
    const m = new Map();
    for (const h of rows) { const k = keyOf(h); const g = m.get(k) || { hours: 0, count: 0 }; g.hours += Number(h.hours) || 0; g.count += 1; m.set(k, g); }
    return [...m.entries()].map(([k, g]) => ({ key: k, label: labelOf(k), ...g })).sort((a, b) => (a.key === "__none__") - (b.key === "__none__") || (groupBy === "volunteer" ? compareNames(a.label, b.label) : String(a.label || "").localeCompare(String(b.label || ""), undefined, { numeric: true, sensitivity: "base" })));
  })();

  const groupLabelText = { volunteer: "volunteer", task: "task", role: "role", none: "" }[groupBy];
  const printReport = () => {
    const head = `<h1>Volunteer hours report</h1><div class="sub">${rangeLabel}${volFilter ? " · " + E(nameFor(volFilter)) : ""}${taskFilter && taskFilter !== "__none__" ? " · " + E(taskTitleFor(taskFilter)) : taskFilter === "__none__" ? " · no task" : ""} · ${total.toFixed(1)} hours total</div>`;
    let body = "";
    if (groups) {
      body = `<table><thead><tr><th>${groupLabelText[0].toUpperCase() + groupLabelText.slice(1)}</th><th>Entries</th><th>Hours</th></tr></thead><tbody>` +
        groups.map((g) => `<tr><td>${E(g.label)}</td><td>${g.count}</td><td>${g.hours.toFixed(1)}</td></tr>`).join("") +
        `</tbody></table><div class="row tot"><span>Total</span><span>${total.toFixed(1)} hours</span></div>`;
    } else {
      const sorted = [...rows].sort(byVolThenDate);
      body = `<table><thead><tr><th>Date</th><th>Volunteer</th><th>Task</th><th>Role</th><th>Hours</th></tr></thead><tbody>` +
        sorted.map((h) => `<tr><td>${fmtDate(h.date)}</td><td>${E(listName(nameFor(h.volId)))}</td><td>${h.taskId ? E(taskTitleFor(h.taskId)) : "—"}</td><td>${E(h.role || "—")}</td><td>${Number(h.hours).toFixed(1)}</td></tr>`).join("") +
        `</tbody></table><div class="row tot"><span>Total</span><span>${total.toFixed(1)} hours</span></div>`;
    }
    printHTML("Volunteer hours report", head + body);
  };
  const exportCsv = () => {
    // like every other export: a note like "=…" is text, not a formula to run
    const esc = (s) => { const c = csvCell(s); return c.startsWith('"') ? c : `"${c}"`; };
    const sorted = [...rows].sort(byVolThenDate);
    const lines = [["Date", "Volunteer", "Task", "Role", "Hours", "Notes"].join(",")]
      .concat(sorted.map((h) => [h.date || "", nameFor(h.volId), h.taskId ? taskTitleFor(h.taskId) : "", h.role || "", Number(h.hours) || 0, h.notes || ""].map(esc).join(",")));
    downloadText("volunteer-hours.csv", lines.join("\n"));
  };

  const selStyle = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{text}</label>;
  const anyFilter = from || to || volFilter || taskFilter;

  return (
    <>
      <Panel T={T} title="Report options">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          {[["30", "Last 30 days"], ["q", "This quarter"], ["ytd", "Year to date"], ["12mo", "Last 12 months"], ["all", "All time"]].map(([k, label]) => (
            <button key={k} onClick={() => setPreset(k)} style={btn(T, "secondary", "sm")}>{label}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 150px" }}>{lbl("From")}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={selStyle} /></div>
          <div style={{ flex: "1 1 150px" }}>{lbl("To")}<input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={selStyle} /></div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Volunteer")}
            <select value={volFilter} onChange={(e) => setVolFilter(e.target.value)} style={selStyle}>
              <option value="">Everyone</option>
              {volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Task")}
            <select value={taskFilter} onChange={(e) => setTaskFilter(e.target.value)} style={selStyle}>
              <option value="">Any task (and none)</option>
              <option value="__none__">Not tied to a task</option>
              {(tasks || []).map((t) => <option key={t.id} value={t.id}>{t.title}{t.done ? " (done)" : ""}</option>)}
            </select>
          </div>
          <div style={{ flex: "1 1 150px" }}>{lbl("Group by")}
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} style={selStyle}>
              <option value="volunteer">Volunteer</option>
              <option value="task">Task</option>
              <option value="role">Role</option>
              <option value="none">No grouping (list)</option>
            </select>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 14, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={printReport} style={btn(T)} disabled={rows.length === 0}>Print report</button>
          <button onClick={exportCsv} style={btn(T, "secondary")} disabled={rows.length === 0}>Export CSV</button>
          {anyFilter && <button onClick={() => { setFrom(""); setTo(""); setVolFilter(""); setTaskFilter(""); }} style={linkBtn(T)}>Clear filters</button>}
        </div>
      </Panel>

      <div className="stat-row" style={statRow}>
        <Stat T={T} n={total.toFixed(1)} l="Hours in range" tone={T.accent} />
        <Stat T={T} n={rows.length} l="Entries" />
        <Stat T={T} n={new Set(rows.map((h) => h.volId)).size} l="Volunteers" />
        <Stat T={T} n={new Set(rows.filter((h) => h.taskId).map((h) => h.taskId)).size} l="Tasks worked" />
      </div>

      <Panel T={T} title={`Results — ${rangeLabel}`} head={<Badge T={T} tone={T.accent}>{total.toFixed(1)} hours</Badge>}>
        {rows.length === 0 ? (
          <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No hours match these filters. Widen the date range or clear a filter.</p>
        ) : groups ? (
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{[groupBy === "volunteer" ? "Volunteer" : groupBy === "task" ? "Task" : "Role", "Entries", "Hours", "Share"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.key} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{g.label}</Td>
                  <Td T={T}>{g.count}</Td>
                  <Td T={T}><strong style={{ color: T.text }}>{g.hours.toFixed(1)}</strong></Td>
                  <Td T={T}>{total > 0 ? Math.round((g.hours / total) * 100) : 0}%</Td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr style={{ borderTop: `2px solid ${T.border}` }}><Td T={T} name><strong>Total</strong></Td><Td T={T}>{rows.length}</Td><Td T={T}><strong style={{ color: T.text }}>{total.toFixed(1)}</strong></Td><Td T={T}>100%</Td></tr></tfoot>
          </SortTable>
        ) : (
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Date", "Volunteer", "Task", "Role", "Hours"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {[...rows].sort(byVolThenDate).map((h) => (
                <tr key={h.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}>{fmtDate(h.date)}</Td>
                  <Td T={T} name>{listName(nameFor(h.volId))}</Td>
                  <Td T={T}>{h.taskId ? taskTitleFor(h.taskId) : "—"}</Td>
                  <Td T={T}>{h.role || "—"}</Td>
                  <Td T={T}><strong style={{ color: T.text }}>{Number(h.hours).toFixed(1)}</strong></Td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        )}
      </Panel>
    </>
  );
}
function VolHoursLog({ T, volunteers, volHours, setVolHours, tasks, nameFor, hoursFor, taskTitleFor }) {
  const [adding, setAdding] = useState(false);
  const blankH = () => ({ volId: "", date: todayISO(), hours: "", role: "", taskId: "", notes: "" });
  const [h, setH] = useState(blankH);
  // Open tasks first (most likely target), then completed — both selectable so
  // you can still log hours against something already finished.
  const openTasks = (tasks || []).filter((t) => !t.done);
  const doneTasks = (tasks || []).filter((t) => t.done);
  const addHours = () => { if (!h.volId || !h.hours) return; if (!(Number(h.hours) > 0)) { appAlert("Enter the hours worked — a number greater than zero."); return; } setVolHours((prev) => [{ id: "h" + Date.now() + Math.random().toString(36).slice(2, 5), ...h, taskId: h.taskId || undefined, hours: Number(h.hours) }, ...prev]); setAdding(false); setH(blankH()); };
  const remove = (id) => { const x = volHours.find((y) => y.id === id); appConfirm(`Delete ${x ? Number(x.hours).toFixed(1) + " hours on " + fmtDate(x.date) + " for " + nameFor(x.volId) : "this entry"}?`).then((ok) => { if (ok) setVolHours((prev) => prev.filter((y) => y.id !== id)); }); };
  const sorted = [...volHours].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const total = volHours.reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const printLog = () => printHTML("Volunteer hours", `
    <h1>Volunteer hours</h1><div class="sub">${volHours.length} entries · ${total.toFixed(1)} total hours</div>
    <table><thead><tr><th>Date</th><th>Volunteer</th><th>Role</th><th>Task</th><th>Hours</th></tr></thead><tbody>
    ${sorted.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${E(nameFor(x.volId))}</td><td>${E(x.role || "—")}</td><td>${x.taskId ? E(taskTitleFor ? taskTitleFor(x.taskId) : "") : "—"}</td><td>${Number(x.hours).toFixed(1)}</td></tr>`).join("")}
    </tbody></table>
    <div class="row tot"><span>Total hours</span><span>${total.toFixed(1)}</span></div>`);
  return (
    <>
      <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
        {!adding && <button onClick={() => setAdding(true)} style={btn(T)} disabled={volunteers.length === 0}>+ Log hours</button>}
        <button onClick={printLog} style={btn(T, "secondary")} disabled={!volHours.length}>Print hours report</button>
      </div>
      {volunteers.length === 0 && <Panel T={T}><p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Add a volunteer first, then you can log their hours here.</p></Panel>}
      {adding && (
        <Panel T={T} title="Log hours">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Volunteer</label>
              <select value={h.volId} onChange={(e) => setH({ ...h, volId: e.target.value })}
                style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none" }}>
                <option value="">Choose…</option>
                {volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <Field T={T} label="Date" value={h.date} onChange={(x) => setH({ ...h, date: x })} type="date" />
            <Field T={T} label="Hours" value={h.hours} onChange={(x) => setH({ ...h, hours: x })} type="number" />
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Select T={T} label="Role (optional)" value={h.role} onChange={(x) => setH({ ...h, role: x })} options={["", ...VOL_ROLES]} />
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Task (optional)</label>
              <select value={h.taskId} onChange={(e) => setH({ ...h, taskId: e.target.value })}
                style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none" }}>
                <option value="">— none —</option>
                {openTasks.length > 0 && <optgroup label="Open tasks">{openTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
                {doneTasks.length > 0 && <optgroup label="Completed tasks">{doneTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
              </select>
            </div>
            <Field T={T} label="Notes" value={h.notes} onChange={(x) => setH({ ...h, notes: x })} w={2} />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
            <button onClick={() => setAdding(false)} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={addHours} disabled={!h.volId || !h.hours} style={{ ...btn(T), opacity: (h.volId && h.hours) ? 1 : 0.5 }}>Save</button>
          </div>
        </Panel>
      )}
      <Panel T={T} title="Hours by volunteer">
        {volunteers.length === 0 ? null : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Volunteer", "Entries", "Total hours"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {volunteers.map((v) => (
                <tr key={v.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{v.name}</Td><Td T={T}>{volHours.filter((x) => x.volId === v.id).length}</Td><Td T={T}><strong style={{ color: T.text }}>{hoursFor(v.id).toFixed(1)}</strong></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel T={T} title="Recent entries">
        {sorted.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No hours logged yet.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead><tr>{["Date", "Volunteer", "Role", "Task", "Hours", ""].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {sorted.slice(0, 30).map((x) => (
                <tr key={x.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}>{fmtDate(x.date)}</Td><Td T={T} name>{nameFor(x.volId)}</Td><Td T={T}>{x.role || "—"}</Td><Td T={T}>{x.taskId ? (taskTitleFor ? taskTitleFor(x.taskId) : "—") : "—"}</Td><Td T={T}>{Number(x.hours).toFixed(1)}</Td>
                  <Td T={T}><button onClick={() => remove(x.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

// ── exports ──
export { Volunteers, AddVolunteerModal, VolSchedule, VolHoursReport, VolHoursLog };
