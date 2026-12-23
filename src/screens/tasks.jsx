import { Badge, Page, Panel, Td, Th, Tip, MemberSearch, HestiaCtx } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { KV, btn, lblS, tiny } from "../ui/style.jsx";
import { PRIORITIES, fmtReminder, nextOccurrence, priTone, repeatFor } from "../lib/calendar.js";
import { appAlert, appConfirm } from "../lib/runtime.js";
import { committeeName, fullName, teamMemberName } from "../lib/contacts.js";
import { fmtDate, todayISO, escHtml, dayStart, addMonthsClamped } from "../lib/format.js";
import { printHTML } from "../lib/receipts.js";
import React, { useState } from "react";
import { renderLetterhead } from "../lib/print.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
const E = escHtml;
// Complete / reopen a task, reading its CURRENT state (not a stale copy). Completing a repeating
// task creates the next occurrence once per series+date: before 0.9.91 clicking "Mark complete"
// twice on the (stale) task page, or reopen + complete, created duplicate next occurrences.
const toggleTaskIn = (prev, id) => {
  const cur = prev.find((x) => x.id === id); if (!cur) return prev;
  const nowDone = !cur.done;
  let next = prev.map((x) => x.id === id ? { ...x, done: nowDone } : x);
  if (nowDone && cur.recurrence && cur.recurrence.type !== "none") {
    const nd = nextOccurrence(cur.due, cur.recurrence);
    const series = cur.seriesId || cur.id;
    if (nd && !prev.some((x) => (x.seriesId || x.id) === series && x.due === nd)) next = [{ ...cur, id: "t" + Date.now() + Math.random().toString(36).slice(2, 5), seriesId: series, due: nd, recurrence: repeatFor(cur.due, cur.recurrence, nd), done: false, completionNotes: "" }, ...next];
  }
  return next;
};
// A new due date set by hand starts the repeat from that day (forgets the 31st it was remembering).
const withDue = (t, due) => { if (!t.recurrence || !t.recurrence.day) return { ...t, due }; const { day: _old, ...recurrence } = t.recurrence; return { ...t, due, recurrence }; };
// Assignee is a contact id. Older committee tasks stored the person's NAME; resolve either.
const assigneeId = (contacts, v) => { if (!v) return ""; if ((contacts || []).some((c) => c.id === v)) return v; const c = (contacts || []).find((x) => fullName(x) === v); return c ? c.id : v; };
const assigneeName = (contacts, v) => teamMemberName(contacts, assigneeId(contacts, v)) || v || "";
// ── Tasks ──
function Tasks({ T, tasks, setTasks, contacts, committees, mainTeamUser, goReports }) {
  const [editing, setEditing] = useState(null);   // task being edited (or "new")
  const [detail, setDetail] = useState(null);     // task open in detail
  const [priTab, setPriTab] = useState("All");
  const [personFilter, setPersonFilter] = useState("");
  const [committeeFilter, setCommitteeFilter] = useState("");
  const [showDone, setShowDone] = useState(false);
  const tctx = React.useContext(HestiaCtx) || {};

  // people assignable to tasks = contacts tagged as volunteers, shown by full name
  const assignable = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).sort((a, b) => fullName(a).localeCompare(fullName(b)));

  const blank = () => ({ id: "t" + Date.now(), title: "", description: "", contact: "", priority: "Medium", due: todayISO(), reminder: "", done: false, file: "", assignedTo: mainTeamUser || "", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" });

  const save = (t) => {
    setTasks((prev) => prev.some((x) => x.id === t.id) ? prev.map((x) => x.id === t.id ? t : x) : [t, ...prev]);
    setEditing(null);
  };
  const remove = (id) => { appConfirm("Delete this task?").then((ok) => { if (ok) { setTasks((prev) => prev.filter((x) => x.id !== id)); setDetail(null); } }); };
  const toggleDone = (t) => {
    setTasks((prev) => toggleTaskIn(prev, t.id));
    if (detail && detail.id === t.id) setDetail({ ...detail, done: !t.done }); // keep the open task page current
  };

  const filtered = (tasks || []).filter((t) => {
    if (!showDone && t.done) return false;
    if (showDone && !t.done) return false;
    if (priTab !== "All" && t.priority !== priTab) return false;
    if (personFilter && assigneeId(contacts, t.assignedTo) !== personFilter) return false;
    if (committeeFilter && t.assignedToCommittee !== committeeFilter) return false;
    return true;
  }).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));

  // printable report respecting the current filters
  const printReport = () => {
    const assignedLabel = (t) => t.assignedTo ? assigneeName(contacts, t.assignedTo) : t.assignedToCommittee ? committeeName(committees, t.assignedToCommittee) : "Unassigned";
    const rows = filtered.map((t) => `<tr${t.done ? ' style="opacity:.55"' : ""}><td><strong>${E(t.title)}</strong>${t.description ? `<br><span style="color:#888;font-size:12px">${E(t.description)}</span>` : ""}</td><td>${E(t.priority)}</td><td>${t.due ? fmtDate(t.due) : "—"}</td><td>${assignedLabel(t)}</td><td>${t.done ? "✓ Done" : "Pending"}</td></tr>`).join("");
    const parts = [showDone ? "Completed" : "Open", priTab !== "All" ? priTab + " priority" : "", personFilter ? teamMemberName(contacts, personFilter) : "", committeeFilter ? committeeName(committees, committeeFilter) : ""].filter(Boolean).join(" · ");
    printHTML(`Task report — ${parts}`, `<h1>Task report</h1><p style="color:#666;font-size:13px">${parts} · ${filtered.length} task${filtered.length === 1 ? "" : "s"} · ${fmtDate(todayISO())}</p><table style="width:100%;border-collapse:collapse;margin-top:14px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th>Task</th><th>Priority</th><th>Due</th><th>Assigned</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`);
  };

  const inputBase = { border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box", width: "100%" };

  if (editing) {
    // a task Claude or an older version made may have no repeat setting (this page then went blank)
    const t = { ...editing, recurrence: editing.recurrence || { type: "none" } }; const set = (k, v) => setEditing(k === "due" ? withDue(t, v) : { ...t, [k]: v });
    const setRec = (k, v) => setEditing({ ...t, recurrence: { ...t.recurrence, [k]: v } });
    return (
      <Page T={T} title={tasks.some((x) => x.id === t.id) ? "Edit task" : "New task"} back={() => setEditing(null)}
        action={<button onClick={() => { if (t.title.trim()) save(t); else appAlert("Give the task a title."); }} style={btn(T)}>Save task</button>}>
        <Panel T={T}>
          <label style={lblS(T)}>Title</label>
          <input value={t.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs doing?" autoFocus style={inputBase} />
          <div style={{ height: 12 }} />
          <label style={lblS(T)}>Description</label>
          <textarea value={t.description} onChange={(e) => set("description", e.target.value)} rows={2} style={{ ...inputBase, resize: "vertical", fontFamily: T.fontBody }} />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 140px" }}><label style={lblS(T)}>Priority</label>
              <select value={t.priority} onChange={(e) => set("priority", e.target.value)} style={inputBase}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
            <div style={{ flex: "1 1 140px" }}><label style={lblS(T)}>Due date</label>
              <input type="date" value={t.due} onChange={(e) => set("due", e.target.value)} style={inputBase} /></div>
            <div style={{ flex: "1 1 120px" }}><label style={lblS(T)}>Due time <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
              <input type="time" value={t.reminder} onChange={(e) => set("reminder", e.target.value)} style={inputBase} /></div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 180px" }}><label style={lblS(T)}>Assign to person<Tip T={T} text="Only contacts tagged as volunteers appear here. Add the Volunteer tag on a contact (or put them on a committee) to make them assignable." /></label>
              <select value={assigneeId(contacts, t.assignedTo)} onChange={(e) => set("assignedTo", e.target.value)} style={inputBase}>
                <option value="">— none —</option>
                {assignable.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
                {t.assignedTo && !assignable.some((p) => p.id === assigneeId(contacts, t.assignedTo)) && <option value={assigneeId(contacts, t.assignedTo)}>{assigneeName(contacts, t.assignedTo) || "(removed contact)"} (not a volunteer)</option>}
              </select></div>
            <div style={{ flex: "1 1 180px" }}><label style={lblS(T)}>Assign to committee</label>
              <select value={t.assignedToCommittee} onChange={(e) => set("assignedToCommittee", e.target.value)} style={inputBase}>
                <option value="">— none —</option>
                {(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 160px" }}><label style={lblS(T)}>Repeat</label>
              <select value={t.recurrence.type} onChange={(e) => setRec("type", e.target.value)} style={inputBase}>
                <option value="none">Does not repeat</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select></div>
            <div style={{ flex: "1 1 240px" }}><label style={lblS(T)}>About which contact (optional)</label>
              <MemberSearch T={T} contacts={contacts || []} value={t.contactId || ""} onPick={(id) => set("contactId", id)} />
              <p style={{ ...tiny(T), marginTop: 4 }}>The task then shows on that contact{"\u2019"}s page.</p></div>
            <div style={{ flex: "1 1 180px" }}><label style={lblS(T)}>Contact note (optional)</label>
              <input value={t.contact} onChange={(e) => set("contact", e.target.value)} placeholder="Phone, or who to ask for" style={inputBase} /></div>
          </div>
          <p style={{ ...tiny(T), marginTop: 12 }}>Completing a repeating task automatically creates the next one. Due-date reminders show in the notification bell and as desktop alerts (Settings → Notifications).</p>
        </Panel>
      </Page>
    );
  }

  if (detail) {
    const t = detail;
    return (
      <Page T={T} title={t.title} back={() => setDetail(null)}
        action={<div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => { setEditing(t); setDetail(null); }} style={btn(T, "secondary")}>Edit</button>
          <button onClick={() => toggleDone(t)} style={btn(T)}>{t.done ? "Mark pending" : "Mark complete"}</button>
        </div>}>
        <Panel T={T}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
            <Badge T={T} tone={priTone(T, t.priority)}>{t.priority}</Badge>
            <Badge T={T} tone={t.done ? T.green : T.textMuted}>{t.done ? "✓ Complete" : "Pending"}</Badge>
          </div>
          {t.description && <KV T={T} k="Description" v={t.description} />}
          {t.contactId && (() => { const pc = (contacts || []).find((c) => c.id === t.contactId); return pc ? <KV T={T} k="About" v={<button onClick={() => tctx.openContact && tctx.openContact(pc.id)} style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", padding: 0, fontSize: 13 }}>{fullName(pc)}</button>} /> : null; })()}
          {t.grantId && (() => { const g = (tctx.grants || []).find((x) => x.id === t.grantId); return g ? <KV T={T} k="Grant" v={<button data-task-grant onClick={() => tctx.openGrant && tctx.openGrant(g.id)} style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", padding: 0, fontSize: "inherit", fontWeight: 600 }}>{g.funder}{g.program ? " — " + g.program : ""}</button>} /> : null; })()}
          {t.contact && <KV T={T} k="Contact note" v={t.contact} />}
          {t.due && <KV T={T} k="Due" v={fmtDate(t.due)} />}
          {t.reminder && <KV T={T} k="Due time" v={fmtReminder(t.reminder)} />}
          {t.assignedTo && <KV T={T} k="Assigned to" v={assigneeName(contacts, t.assignedTo)} />}
          {t.assignedToCommittee && <KV T={T} k="Committee" v={committeeName(committees, t.assignedToCommittee)} />}
          {t.recurrence && t.recurrence.type !== "none" && <KV T={T} k="Repeats" v={t.recurrence.type} />}
        </Panel>
        <Panel T={T} title="Completion notes">
          <textarea value={t.completionNotes} onChange={(e) => { const v = e.target.value; setDetail({ ...t, completionNotes: v }); setTasks((prev) => prev.map((x) => x.id === t.id ? { ...x, completionNotes: v } : x)); }} rows={4} placeholder="What happened, outcomes, follow-ups…" style={{ ...inputBase, resize: "vertical", fontFamily: T.fontBody }} />
        </Panel>
        <div style={{ marginTop: 8 }}>
          <button onClick={() => remove(t.id)} style={{ ...btn(T, "secondary"), color: T.red }}>Delete task</button>
        </div>
      </Page>
    );
  }

  return (
    <Page T={T} title="Tasks" help={HELP.tasks} sub="Track work, assign it to your team and committees, and check it off."
      action={<div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => goReports ? goReports() : printReport()} style={btn(T, "secondary")}>Task reports ↗</button>
        <button onClick={() => setEditing(blank())} style={btn(T)}>+ New task</button>
      </div>}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16, alignItems: "center" }}>
        <div style={{ display: "flex", gap: 4, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 4 }}>
          {["All", ...PRIORITIES].map((p) => (
            <button key={p} onClick={() => setPriTab(p)} style={{ padding: "6px 12px", borderRadius: T.radiusMd, border: "none", cursor: "pointer", background: priTab === p ? T.accent : "transparent", color: priTab === p ? "#fff" : T.textMuted, fontWeight: 700, fontSize: 12.5 }}>{p}</button>
          ))}
        </div>
        <select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text }}>
          <option value="">All people</option>
          {assignable.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
        </select>
        <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13, color: T.text }}>
          <option value="">All committees</option>
          {(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button onClick={() => setShowDone(!showDone)} style={btn(T, showDone ? "primary" : "secondary", "sm")}>{showDone ? "Showing completed" : "Show completed"}</button>
      </div>

      <Panel T={T} pad={0}>
        {filtered.length === 0 ? (
          <p style={{ padding: 24, color: T.textMuted, fontSize: 13, textAlign: "center" }}>No {showDone ? "completed" : "open"} tasks{priTab !== "All" ? ` at ${priTab} priority` : ""}.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th T={T}>Task</Th><Th T={T}>Priority</Th><Th T={T}>Due</Th><Th T={T}>Assigned</Th><Th T={T}></Th></tr></thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} style={{ cursor: "pointer", borderBottom: `1px solid ${T.border}` }} onClick={() => setDetail(t)}>
                  <Td T={T} name><span style={{ textDecoration: t.done ? "line-through" : "none", opacity: t.done ? 0.6 : 1 }}>{t.title}</span></Td>
                  <Td T={T}><Badge T={T} tone={priTone(T, t.priority)}>{t.priority}</Badge></Td>
                  <Td T={T}>{t.due ? fmtDate(t.due) : "—"}</Td>
                  <Td T={T}>{t.assignedTo ? assigneeName(contacts, t.assignedTo) : t.assignedToCommittee ? committeeName(committees, t.assignedToCommittee) : "—"}</Td>
                  <Td T={T}><button onClick={(e) => { e.stopPropagation(); toggleDone(t); }} style={{ ...btn(T, "secondary", "sm") }}>{t.done ? "Reopen" : "Done"}</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </Page>
  );
}
// ── Committees ──
function Committees({ T, committees, setCommittees, contacts, setContacts, contactTags, setContactTags, tasks, setTasks, calEvents, setCalEvents, mainTeamUser, letterheads, orgInfo, letterLogo, go }) {
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [memberQuery, setMemberQuery] = useState("");
  const [taskEditing, setTaskEditing] = useState(null); // { committeeId, task }
  const [calChoice, setCalChoice] = useState(null); // { task } — the "add to calendar" chooser
  const [deleteConfirm, setDeleteConfirm] = useState(null); // committee to delete
  const blank = () => ({ id: "c" + Date.now(), name: "", description: "", chairId: "", memberIds: [], meetings: [], reminders: [] });

  // ensure the Volunteer tag exists, and apply it to a contact who joins a committee
  const ensureVolunteerTag = (id) => {
    if (setContactTags && !(contactTags || []).includes("Volunteer")) setContactTags([...(contactTags || []), "Volunteer"]);
    if (setContacts) setContacts((prev) => prev.map((c) => c.id === id && !(c.tags || []).includes("Volunteer") ? { ...c, tags: [...(c.tags || []), "Volunteer"] } : c));
  };

  // Advance any past-due recurring reminders to their next occurrence, and
  // create calendar events for upcoming meetings when notify includes calendar.
  const advanceReminders = (committee) => {
    const today = todayISO();
    const reminders = (committee.reminders || []).map((rem) => {
      if (!rem.enabled || !rem.nextDate || rem.nextDate >= today) return rem;
      if (rem.frequency === "once") return { ...rem, enabled: false }; // one-shot, disable
      // Advance: step forward by the interval until nextDate is today or future.
      let d = new Date(rem.nextDate + "T12:00:00");
      if (isNaN(d)) return rem; // malformed saved date — leave it alone rather than crash on toISOString
      const stepDays = rem.frequency === "weekly" ? 7 : rem.frequency === "biweekly" ? 14 : 0;
      const todayD = new Date(today + "T12:00:00");
      if (stepDays) { while (d < todayD) d = new Date(d.getTime() + stepDays * 864e5); }
      else { /* monthly, keeping the day of the month (the 31st stays the 31st, or the month's last day) */ const day = d.getDate(); while (d < todayD) { d = addMonthsClamped(d, 1, day); d.setHours(12); } }
      return { ...rem, nextDate: todayISO(d) };
    });
    return { ...committee, reminders };
  };
  const syncCalendarReminders = (committee) => {
    if (!setCalEvents) return;
    for (const rem of (committee.reminders || [])) {
      if (!rem.enabled || !rem.nextDate) continue;
      // Every enabled reminder goes on the calendar. (Older saved reminders may
      // still carry notify:"email" from when email reminders existed — those
      // must not be silently skipped now that email is gone.)
      // Only create if no matching calEvent already exists for this reminder+date.
      setCalEvents((prev) => {
        const key = `comrem:${rem.id}:${rem.nextDate}`;
        if ((prev || []).some((e) => e._remKey === key)) return prev;
        return [...(prev || []), {
          id: "ce" + Date.now() + Math.random().toString(36).slice(2, 5),
          _remKey: key,
          title: rem.title || "Committee meeting",
          type: "Meeting",
          date: rem.nextDate,
          allDay: !rem.time,
          start: rem.time || "",
          end: "",
          repeat: "none",
          repeatUntil: "",
          notes: `${committee.name || "Committee"} meeting`,
        }];
      });
    }
  };
  // A meeting still to come whose date, time or title was edited: change the calendar entry it already
  // has. (It used to keep the old time, and a new date added a second meeting beside the old one.)
  const moveCalendarReminders = (before, after) => {
    if (!setCalEvents || !before) return;
    for (const rem of (after.reminders || [])) {
      const was = (before.reminders || []).find((r) => r.id === rem.id);
      if (!was || !was.nextDate || was.nextDate < todayISO() || !rem.enabled || !rem.nextDate) continue;
      if (was.nextDate === rem.nextDate && (was.time || "") === (rem.time || "") && was.title === rem.title) continue;
      const oldKey = `comrem:${rem.id}:${was.nextDate}`, newKey = `comrem:${rem.id}:${rem.nextDate}`;
      setCalEvents((prev) => {
        if (oldKey !== newKey && (prev || []).some((e) => e._remKey === newKey)) return prev;
        return (prev || []).map((e) => e._remKey === oldKey ? { ...e, _remKey: newKey, date: rem.nextDate, allDay: !rem.time, start: rem.time || "", ...(e.start !== (rem.time || "") ? { end: "" } : {}), ...(was.title !== rem.title ? { title: rem.title || "Committee meeting" } : {}) } : e);
      });
    }
  };
  const save = (c) => {
    const advanced = advanceReminders(c);
    moveCalendarReminders((committees || []).find((x) => x.id === c.id), advanced);
    setCommittees((prev) => prev.some((x) => x.id === advanced.id) ? prev.map((x) => x.id === advanced.id ? advanced : x) : [...prev, advanced]);
    syncCalendarReminders(advanced);
    setEditing(null);
  };
  // Delete is confirmed through an in-app modal (window.confirm has been unreliable
  // in packaged Electron — same class of bug as window.prompt was for the QR
  // generator). setDeleteConfirm opens the modal; doDelete completes it.
  // the dialog promises tasks "lose their committee link" — actually clear it
  const doDelete = (id) => { setCommittees((prev) => prev.filter((x) => x.id !== id)); if (setTasks) setTasks((prev) => prev.map((t) => t.assignedToCommittee === id ? { ...t, assignedToCommittee: "" } : t)); setDetail(null); setDeleteConfirm(null); };
  const inputBase = { border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box", width: "100%" };

  // ── task helpers ──
  // Save (create or update) a task, keeping the committee link intact.
  const saveTask = (task) => {
    if (!setTasks) return;
    setTasks((prev) => prev.some((t) => t.id === task.id) ? prev.map((t) => t.id === task.id ? task : t) : [...prev, task]);
    setTaskEditing(null);
  };
  const deleteTask = (id) => {
    if (!setTasks) return;
    appConfirm("Delete this task?").then((ok) => { if (ok) setTasks((prev) => prev.filter((t) => t.id !== id)); });
  };
  const toggleDone = (id) => setTasks && setTasks((prev) => toggleTaskIn(prev, id));

  // Add a task to the calendar as a scheduled event (a meeting-style entry), NOT
  // just a due-date dot. The dot for the due date is already automatic when the
  // task has one — buildCalItems in the Calendar shows every open task with a
  // due date. This helper is for when the user wants a proper timed event.
  const addTaskAsEvent = (task, when, opts) => {
    if (!setCalEvents) return;
    const ev = { id: "ce" + Date.now() + Math.random().toString(36).slice(2, 5),
      title: task.title || "Committee task",
      type: "Meeting",
      date: when || task.due || todayISO(),
      allDay: !opts || !opts.start,
      start: (opts && opts.start) || "",
      end: (opts && opts.end) || "",
      repeat: "none", repeatUntil: "",
      notes: task.description || "",
    };
    setCalEvents((prev) => [...(prev || []), ev]);
  };

  // Print the task list for a committee (letter-sized, black-on-white for the
  // Epson EcoTank; reuses the app's shared printHTML pipeline).
  const printCommitteeTasks = (committee, list) => {
    const rows = list.map((t) => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top">
          <div style="font-weight:600">${E(t.title || "(untitled)")}</div>
          ${t.description ? `<div style="font-size:11.5px;color:#555;margin-top:2px">${E(t.description)}</div>` : ""}
        </td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${E(t.priority || "—")}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.due ? fmtDate(t.due) : "—"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.done ? "✓ Done" : "Open"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #ddd;font-size:12px">${t.assignedTo ? E(assigneeName(contacts, t.assignedTo)) : "Whole committee"}</td>
      </tr>
    `).join("");
    const chair = committee.chairId ? (contacts || []).find((p) => p.id === committee.chairId) : null;
    const members = (committee.memberIds || []).map((id) => (contacts || []).find((p) => p.id === id)).filter(Boolean);
    const body = `
      <h2 style="font-size:20px;margin:0 0 4px">${E(committee.name || "Committee")}</h2>
      <div style="color:#555;font-size:12px;margin-bottom:12px">Task list — printed ${new Date().toLocaleDateString()}</div>
      ${chair ? `<div style="font-size:12.5px;margin-bottom:4px"><strong>Chair:</strong> ${E(fullName(chair))}</div>` : ""}
      ${members.length ? `<div style="font-size:12.5px;margin-bottom:14px"><strong>Members:</strong> ${E(members.map((p) => fullName(p)).join(", "))}</div>` : ""}
      ${list.length === 0
        ? `<p style="color:#666;font-style:italic">No tasks assigned to this committee yet.</p>`
        : `<table style="width:100%;border-collapse:collapse;font-size:13px">
             <thead><tr style="background:#f4f4f4;text-align:left">
               <th style="padding:6px 8px;border-bottom:2px solid #333">Task</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Priority</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Due</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Status</th>
               <th style="padding:6px 8px;border-bottom:2px solid #333">Assigned to</th>
             </tr></thead>
             <tbody>${rows}</tbody>
           </table>`
      }
    `;
    const lh = (letterheads || []).find((h) => h.isDefault) || (letterheads || [])[0] || null;
    printHTML(`${committee.name || "Committee"} — Task list`, body, renderLetterhead(lh, orgInfo, letterLogo));
  };

  if (editing) {
    const c = editing; const set = (k, v) => setEditing({ ...c, [k]: v });
    // Guard: an older committee record might have no memberIds field yet; treat
    // it as an empty array so .includes doesn't throw and crash the render (a
    // silent crash here would look exactly like "no way to add members").
    const memberIds = Array.isArray(c.memberIds) ? c.memberIds : [];
    const addMember = (id) => { ensureVolunteerTag(id); setEditing({ ...c, memberIds: memberIds.includes(id) ? memberIds : [...memberIds, id] }); setMemberQuery(""); };
    const removeMember = (id) => setEditing({ ...c, memberIds: memberIds.filter((x) => x !== id), chairId: c.chairId === id ? "" : c.chairId });
    const chosen = memberIds.map((id) => (contacts || []).find((p) => p.id === id)).filter(Boolean);
    const q = memberQuery.trim().toLowerCase();
    const matches = q ? (contacts || []).filter((p) => !memberIds.includes(p.id) && fullName(p).toLowerCase().includes(q)).slice(0, 8) : [];
    return (
      <Page T={T} title={committees.some((x) => x.id === c.id) ? "Edit committee" : "New committee"} back={() => setEditing(null)}
        action={<button onClick={() => {
          if (!c.name.trim()) { appAlert("Name the committee."); return; }
          const undated = (c.reminders || []).filter((r) => r.enabled && !r.nextDate);
          if (undated.length) { appAlert(`Give ${undated.length === 1 ? "the reminder" : "each reminder"} “${undated.map((r) => r.title || "Untitled").join("”, “")}” a date — without one it never reaches the calendar. (Or untick it to pause it.)`); return; }
          save(c);
        }} style={btn(T)}>Save</button>}>
        <Panel T={T}>
          <label style={lblS(T)}>Name</label>
          <input value={c.name} onChange={(e) => set("name", e.target.value)} autoFocus style={inputBase} />
          <div style={{ height: 12 }} />
          <label style={lblS(T)}>Description</label>
          <input value={c.description} onChange={(e) => set("description", e.target.value)} style={inputBase} />
          <div style={{ height: 16 }} />
          <label style={lblS(T)}>Members ({chosen.length})</label>
          <p style={{ ...tiny(T), marginTop: 2, marginBottom: 8 }}>Type a contact's name in the search box below to add them. Click × on a chip to remove someone. Anyone added is automatically tagged as a Volunteer.</p>
          {chosen.length > 0 ? (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 10 }}>
              {chosen.map((p) => (
                <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 8px 5px 12px", borderRadius: 20, border: `1.5px solid ${T.accent}`, background: T.accentSoft, color: T.accent, fontSize: 12.5, fontWeight: 600 }}>
                  {fullName(p)}<button onClick={() => removeMember(p.id)} title="Remove from committee" style={{ border: "none", background: "none", color: T.accent, cursor: "pointer", fontSize: 16, lineHeight: 1, padding: 0 }}>×</button>
                </span>
              ))}
            </div>
          ) : (
            <div style={{ background: T.surfaceAlt, border: `1px dashed ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", fontSize: 12, color: T.textMuted, marginBottom: 10 }}>No members yet. Search below to add the first one.</div>
          )}
          <input value={memberQuery} onChange={(e) => setMemberQuery(e.target.value)} placeholder="Search contacts to add…" style={inputBase} />
          {matches.length > 0 && (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginTop: 6, overflow: "hidden" }}>
              {matches.map((p) => (
                <button key={p.id} onClick={() => addMember(p.id)} style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 12px", border: "none", borderBottom: `1px solid ${T.border}`, background: T.surface, color: T.text, fontSize: 13, cursor: "pointer" }}>
                  + {fullName(p)}{(p.tags || []).includes("Volunteer") ? "" : <span style={{ color: T.textDim, fontSize: 11.5 }}>  · will be tagged Volunteer</span>}
                </button>
              ))}
            </div>
          )}
          {q && matches.length === 0 && <p style={{ ...tiny(T), marginTop: 6 }}>No matching contacts. Add them under Contacts first, then come back here.</p>}
          {chosen.length > 0 && (
            <>
              <div style={{ height: 16 }} />
              <label style={lblS(T)}>Chair</label>
              <p style={{ ...tiny(T), marginTop: 2, marginBottom: 6 }}>Pick one member to lead the committee. Only current members can be chair.</p>
              <select value={c.chairId || ""} onChange={(e) => set("chairId", e.target.value)} style={inputBase}>
                <option value="">— No chair —</option>
                {chosen.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
              </select>
            </>
          )}
        </Panel>

        {/* ── Meeting reminders ── */}
        <Panel T={T} title="Meeting reminders"
          head={<button onClick={() => {
            const r = { id: "rem" + Date.now() + Math.random().toString(36).slice(2, 5), title: c.name ? `${c.name} meeting` : "Committee meeting", frequency: "monthly", dayOfWeek: "1", nextDate: "", time: "18:00", notify: "both", leadDays: 2, emailMode: "lead", emailDate: "", emailTime: "09:00", enabled: true, body: "" };
            set("reminders", [...(c.reminders || []), r]);
          }} style={btn(T, "primary", "sm")}>+ Add reminder</button>}>
          {!(c.reminders || []).length ? (
            <p style={tiny(T)}>No reminders yet. Add one to schedule meeting alerts by email, calendar, or both.</p>
          ) : (c.reminders || []).map((rem, ri) => {
            const setRem = (k, v) => set("reminders", (c.reminders || []).map((r, i) => i === ri ? { ...r, [k]: v } : r));
            // The weekday and the next date must agree (before 0.9.91 the weekday was stored but never used,
            // so a "Tuesday" meeting could be scheduled on a Thursday). Picking a date sets the weekday;
            // picking a weekday moves the next date forward to that day.
            const remPatch = (patch) => set("reminders", (c.reminders || []).map((r, i) => i === ri ? { ...r, ...patch } : r));
            const dowOf = (iso) => { const d = dayStart(iso); return d ? String(d.getDay()) : null; };
            const setRemDate = (v) => { const w = dowOf(v); remPatch(w != null ? { nextDate: v, dayOfWeek: w } : { nextDate: v }); };
            const setRemDow = (w) => { const d = dayStart(rem.nextDate); if (!d) { remPatch({ dayOfWeek: w }); return; } d.setDate(d.getDate() + ((Number(w) - d.getDay() + 7) % 7)); remPatch({ dayOfWeek: w, nextDate: todayISO(d) }); };
            const removeRem = () => set("reminders", (c.reminders || []).filter((_, i) => i !== ri));
            return (
              <div key={rem.id} style={{ padding: "14px 0", borderBottom: ri < (c.reminders || []).length - 1 ? `1px solid ${T.border}` : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <input type="checkbox" checked={!!rem.enabled} onChange={(e) => setRem("enabled", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                  <input value={rem.title} onChange={(e) => setRem("title", e.target.value)} placeholder="Reminder title" style={{ ...inputBase, flex: 1, fontWeight: 600 }} />
                  <button onClick={removeRem} title="Remove this reminder" style={{ ...btn(T, "secondary", "sm"), color: T.red, padding: "3px 8px" }}>✕</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 14px", marginBottom: 10 }}>
                  <div>
                    <label style={{ ...lblS(T), marginBottom: 3 }}>Frequency</label>
                    <select value={rem.frequency} onChange={(e) => setRem("frequency", e.target.value)} style={inputBase}>
                      <option value="once">Once</option>
                      <option value="weekly">Every week</option>
                      <option value="biweekly">Every two weeks</option>
                      <option value="monthly">Every month</option>
                    </select>
                  </div>
                  {rem.frequency !== "once" && (
                    <div>
                      <label style={{ ...lblS(T), marginBottom: 3 }}>Day of week</label>
                      <select value={dowOf(rem.nextDate) || rem.dayOfWeek || "1"} onChange={(e) => setRemDow(e.target.value)} style={inputBase}>
                        {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => <option key={i} value={String(i)}>{d}</option>)}
                      </select>
                    </div>
                  )}
                  <div>
                    <label style={{ ...lblS(T), marginBottom: 3 }}>{rem.frequency === "once" ? "Date" : "Next occurrence"}</label>
                    <input type="date" value={rem.nextDate || ""} onChange={(e) => setRemDate(e.target.value)} style={inputBase} />
                  </div>
                  <div>
                    <label style={{ ...lblS(T), marginBottom: 3 }}>Time</label>
                    <input type="time" value={rem.time || "18:00"} onChange={(e) => setRem("time", e.target.value)} style={inputBase} />
                  </div>
                </div>
              </div>
            );
          })}
          {(c.reminders || []).length > 0 && (
            <p style={{ ...tiny(T), marginTop: 8 }}>Calendar entries are created automatically as the meeting date approaches, and a desktop reminder shows when it's within a few days (Settings → Notifications).</p>
          )}
        </Panel>
      </Page>
    );
  }

  if (detail) {
    const c = (committees || []).find((x) => x.id === detail.id) || detail;
    const members = (c.memberIds || []).map((id) => (contacts || []).find((p) => p.id === id)).filter(Boolean);
    const chair = c.chairId ? (contacts || []).find((p) => p.id === c.chairId) : null;
    const cTasks = (tasks || []).filter((t) => t.assignedToCommittee === c.id);
    const newBlankTask = () => ({ id: "t" + Date.now(), title: "", description: "", contact: "", priority: "Medium", due: "", reminder: "", done: false, file: "", assignedTo: mainTeamUser || "", assignedToCommittee: c.id, recurrence: { type: "none" }, completionNotes: "" });
    return (
      <Page T={T} title={c.name} sub={c.description} back={() => setDetail(null)}
        action={<>
          <button onClick={() => printCommitteeTasks(c, cTasks)} disabled={cTasks.length === 0} style={{ ...btn(T, "secondary"), opacity: cTasks.length === 0 ? 0.5 : 1 }}>🖨 Print tasks</button>
          <button onClick={() => { setEditing(c); setDetail(null); }} style={btn(T, "secondary")}>Edit</button>
        </>}>
        <Panel T={T} title={`Members (${members.length})`}>
          {chair && (
            <div style={{ marginBottom: 10, fontSize: 12.5, color: T.textMuted }}>
              <strong style={{ color: T.text }}>Chair:</strong> <span style={{ color: T.accent, fontWeight: 600 }}>{fullName(chair)}</span>
            </div>
          )}
          {members.length === 0 ? <p style={tiny(T)}>No members yet.</p> :
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>{members.map((p) => (
              <Badge key={p.id} T={T} tone={p.id === c.chairId ? T.orange : T.accent}>
                {p.id === c.chairId ? "★ " : ""}{fullName(p)}
              </Badge>
            ))}</div>}
        </Panel>
        <Panel T={T} title={`Tasks (${cTasks.length})`}
          head={setTasks ? <button onClick={() => setTaskEditing({ committeeId: c.id, task: newBlankTask() })} style={btn(T, "primary", "sm")}>+ New task</button> : null}
          pad={cTasks.length ? 0 : 20}>
          {cTasks.length === 0 ? <p style={tiny(T)}>No tasks assigned to this committee yet. Use "+ New task" to add one.</p> : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <Th T={T}></Th>
                <Th T={T}>Task</Th>
                <Th T={T}>Priority</Th>
                <Th T={T}>Due</Th>
                <Th T={T}>Status</Th>
                <Th T={T}></Th>
              </tr></thead>
              <tbody>{cTasks.map((t) => (
                <tr key={t.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T}><input type="checkbox" checked={!!t.done} onChange={() => toggleDone(t.id)} style={{ accentColor: T.accent }} /></Td>
                  <Td T={T} name>
                    <div style={{ textDecoration: t.done ? "line-through" : "none", color: t.done ? T.textDim : T.text }}>{t.title || "(untitled)"}</div>
                    {t.description && <div style={{ fontSize: 11.5, color: T.textDim, marginTop: 2 }}>{t.description}</div>}
                  </Td>
                  <Td T={T}><Badge T={T} tone={priTone(T, t.priority)}>{t.priority}</Badge></Td>
                  <Td T={T}>{t.due ? fmtDate(t.due) : "—"}</Td>
                  <Td T={T}>{t.done ? "✓ Done" : "Pending"}</Td>
                  <Td T={T}>
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                      {setCalEvents && <button onClick={() => setCalChoice({ task: t })} title="Add to calendar" style={{ ...btn(T, "secondary", "sm"), padding: "3px 8px" }}>📅</button>}
                      <button onClick={() => setTaskEditing({ committeeId: c.id, task: t })} title="Edit" style={{ ...btn(T, "secondary", "sm"), padding: "3px 8px" }}>✎</button>
                      <button onClick={() => deleteTask(t.id)} title="Delete" style={{ ...btn(T, "secondary", "sm"), padding: "3px 8px", color: T.red }}>✕</button>
                    </div>
                  </Td>
                </tr>))}</tbody>
            </table>
          )}
          {cTasks.length > 0 && (
            <p style={{ ...tiny(T), padding: "10px 14px 14px", margin: 0 }}>Tasks with a due date automatically appear on the Calendar. Use 📅 to also create a scheduled meeting for one.</p>
          )}
        </Panel>

        {/* ── Reminders summary ── */}
        {(c.reminders || []).length > 0 && (
          <Panel T={T} title={`Meeting reminders (${(c.reminders || []).filter((r) => r.enabled).length} active)`}>
            {(c.reminders || []).map((rem) => {
              const freqLabel = { once: "One-time", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" }[rem.frequency] || rem.frequency;
              const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
              return (
                <div key={rem.id} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, opacity: rem.enabled ? 1 : 0.5 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{rem.title || "Untitled"}</span>
                    {!rem.enabled && <Badge T={T} tone={T.textDim}>Paused</Badge>}
                  </div>
                  <div style={{ fontSize: 12, color: T.textMuted }}>
                    {freqLabel}{rem.frequency !== "once" && (rem.nextDate || rem.dayOfWeek) ? ` (${dayNames[dayStart(rem.nextDate) ? dayStart(rem.nextDate).getDay() : Number(rem.dayOfWeek)] || ""})` : ""} · {rem.time || "—"} · 📅 Calendar
                    {rem.nextDate ? ` · Next: ${fmtDate(rem.nextDate)}` : ""}
                  </div>
                </div>
              );
            })}
            <p style={{ ...tiny(T), marginTop: 8 }}>Edit these in the committee editor.</p>
          </Panel>
        )}

        <div style={{ marginTop: 8 }}><button onClick={() => setDeleteConfirm(c)} style={{ ...btn(T, "secondary"), color: T.red }}>Delete committee</button></div>

        {/* task editor modal */}
        {taskEditing && (
          <CommitteeTaskModal
            T={T}
            task={{ ...taskEditing.task, assignedTo: assigneeId(contacts, taskEditing.task.assignedTo) }}
            contacts={contacts}
            memberIds={c.memberIds || []}
            onSave={saveTask}
            onCancel={() => setTaskEditing(null)}
            inputBase={inputBase}
          />
        )}

        {/* calendar-add chooser */}
        {calChoice && (
          <CalendarAddChooser
            T={T}
            task={calChoice.task}
            onDueDateOnly={() => { setCalChoice(null); if (go) go("calendar"); }}
            onCreateEvent={(when, opts) => { addTaskAsEvent(calChoice.task, when, opts); setCalChoice(null); }}
            onClose={() => setCalChoice(null)}
            inputBase={inputBase}
          />
        )}

        {deleteConfirm && (
          <div onClick={() => setDeleteConfirm(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 22 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 6, color: T.red }}>Delete committee?</div>
              <p style={{ fontSize: 13, color: T.text, margin: "0 0 6px", lineHeight: 1.55 }}>
                <strong>{deleteConfirm.name}</strong> and its member list will be removed.
              </p>
              <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 16px", lineHeight: 1.55 }}>
                Any tasks assigned to this committee stay in your Tasks list but lose their committee link. Members keep their Volunteer tag and their contact records.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button onClick={() => setDeleteConfirm(null)} style={btn(T, "secondary")}>Cancel</button>
                <button onClick={() => doDelete(deleteConfirm.id)} style={{ ...btn(T), background: T.red, borderColor: T.red }}>Delete committee</button>
              </div>
            </div>
          </div>
        )}
      </Page>
    );
  }

  return (
    <Page T={T} title="Committees" help={HELP.committees} sub="Group your volunteers into committees and track their work. Committee members are part of your volunteers."
      action={<button onClick={() => setEditing(blank())} style={btn(T)}>+ New committee</button>}>
      {(committees || []).length === 0 ? (
        <Panel T={T}><p style={{ color: T.textMuted, fontSize: 13, textAlign: "center", padding: 20 }}>No committees yet. Create one to group your volunteers' work.</p></Panel>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
          {committees.map((c) => {
            const members = (c.memberIds || []).length;
            const open = (tasks || []).filter((t) => t.assignedToCommittee === c.id && !t.done).length;
            const chair = c.chairId ? (contacts || []).find((p) => p.id === c.chairId) : null;
            return (
              <div key={c.id} onClick={() => setDetail(c)} style={{ cursor: "pointer", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 18 }}>
                <div style={{ fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{c.name}</div>
                <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 8px", lineHeight: 1.5, minHeight: 34 }}>{c.description || "—"}</p>
                {chair && <div style={{ fontSize: 11.5, color: T.orange, marginBottom: 8 }}>★ {fullName(chair)}</div>}
                <div style={{ display: "flex", gap: 14, fontSize: 12.5, color: T.textMuted }}>
                  <span>{members} member{members === 1 ? "" : "s"}</span><span>{open} open task{open === 1 ? "" : "s"}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Page>
  );
}
// Task editor for the committee page — a stripped-down version of the full Tasks
// modal, because when you're on a committee you already know the committee.
function CommitteeTaskModal({ T, task, contacts, memberIds, onSave, onCancel, inputBase }) {
  // Assignee is stored as a contact id (as on the Tasks page). Committee members first, then
  // other volunteers; the current assignee is always listed. (Was: names, first 200 contacts.)
  const byId = new Map((contacts || []).map((c) => [c.id, c]));
  const members = (memberIds || []).map((id) => byId.get(id)).filter(Boolean);
  const others = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && !(memberIds || []).includes(c.id)).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const [t, setT] = React.useState(task);
  const set = (k, v) => setT(k === "due" ? withDue(t, v) : { ...t, [k]: v });
  const canSave = t.title && t.title.trim();
  return (
    <div onClick={onCancel} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 22 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 14 }}>{task.title ? "Edit task" : "New committee task"}</div>
        <label style={lblS(T)}>Title</label>
        <input autoFocus value={t.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs to happen?" style={inputBase} />
        <div style={{ height: 10 }} />
        <label style={lblS(T)}>Description (optional)</label>
        <textarea value={t.description || ""} onChange={(e) => set("description", e.target.value)} rows={3} style={{ ...inputBase, fontFamily: "inherit", resize: "vertical" }} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
          <div>
            <label style={lblS(T)}>Priority</label>
            <select value={t.priority || "Medium"} onChange={(e) => set("priority", e.target.value)} style={inputBase}>
              <option>Low</option><option>Medium</option><option>High</option>
            </select>
          </div>
          <div>
            <label style={lblS(T)}>Due date</label>
            <input type="date" value={t.due || ""} onChange={(e) => set("due", e.target.value)} style={inputBase} />
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <label style={lblS(T)}>Due time <span style={{ fontWeight: 400, color: T.textDim }}>(optional)</span></label>
          <input type="time" value={t.reminder || ""} onChange={(e) => set("reminder", e.target.value)} style={{ ...inputBase, width: 150 }} />
        </div>
        <div style={{ marginTop: 10 }}>
          <label style={lblS(T)}>Assigned to (person, optional)</label>
          <select value={t.assignedTo || ""} onChange={(e) => set("assignedTo", e.target.value)} style={inputBase}>
            <option value="">— Whole committee —</option>
            {members.length > 0 && <optgroup label="Committee members">{members.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</optgroup>}
            {others.length > 0 && <optgroup label="Other volunteers">{others.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</optgroup>}
            {t.assignedTo && !members.some((c) => c.id === t.assignedTo) && !others.some((c) => c.id === t.assignedTo) && <option value={t.assignedTo}>{byId.get(t.assignedTo) ? fullName(byId.get(t.assignedTo)) : t.assignedTo}</option>}
          </select>
        </div>
        <p style={{ ...tiny(T), marginTop: 10 }}>Adding a due date puts the task on the Calendar automatically.</p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => canSave && onSave(t)} disabled={!canSave} style={{ ...btn(T), opacity: canSave ? 1 : 0.5 }}>Save task</button>
        </div>
      </div>
    </div>
  );
}
// Chooser: "add to calendar" — as a due-date reminder (already automatic if the
// task has a due date), or as a proper scheduled event (a meeting entry).
function CalendarAddChooser({ T, task, onDueDateOnly, onCreateEvent, onClose, inputBase }) {
  const [when, setWhen] = React.useState(task.due || todayISO());
  const [timed, setTimed] = React.useState(false);
  const [start, setStart] = React.useState("10:00");
  const [end, setEnd] = React.useState("11:00");
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 22 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Add to calendar</div>
        <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 16px" }}>How should <strong style={{ color: T.text }}>{task.title || "this task"}</strong> appear on the calendar?</p>
        {task.due ? (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", marginBottom: 12, fontSize: 12.5, color: T.textMuted }}>
            ℹ This task already has a due date ({fmtDate(task.due)}), so it's already showing on the Calendar as a to-do dot.
          </div>
        ) : (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 12px", marginBottom: 12, fontSize: 12.5, color: T.textMuted }}>
            This task has no due date yet. Set one below to give it a slot on the calendar.
          </div>
        )}
        <label style={lblS(T)}>Date for the calendar entry</label>
        <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} style={inputBase} />
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13, color: T.text, cursor: "pointer" }}>
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} style={{ accentColor: T.accent }} />
          Give it a specific time (create as a scheduled meeting)
        </label>
        {timed && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
            <div>
              <label style={lblS(T)}>Start</label>
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} style={inputBase} />
            </div>
            <div>
              <label style={lblS(T)}>End</label>
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} style={inputBase} />
            </div>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onCreateEvent(when, timed ? { start, end } : null)} style={btn(T)}>{timed ? "Create scheduled meeting" : "Create all-day event"}</button>
        </div>
      </div>
    </div>
  );
}

// ── exports ──
export { toggleTaskIn, Tasks, Committees, CommitteeTaskModal, CalendarAddChooser };
