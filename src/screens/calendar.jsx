import { CAL_COLORS, DOW, buildCalItems, CAL_REPEAT, PRIORITIES } from "../lib/calendar.js";
import { DEFAULT_GRANT_CONFIG } from "../lib/grants.js";
import { HELP } from "../lib/help.js";
import { Page, Panel, Badge } from "../ui/primitives.jsx";
import { appConfirm, appAlert } from "../lib/runtime.js";
import { btn, useViewport, lblS } from "../ui/style.jsx";
import { downloadText } from "../lib/print.js";
import { addMonthsClamped, fmtTime12, parseYMD, sameDayD, ymd } from "../lib/format.js";
import { useMemo, useState } from "react";
import { fullName } from "../lib/contacts.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
function Calendar({ T, calEvents, setCalEvents, events, grants, grantOpps, contacts, grantConfig, tasks, setTasks, committees, go }) {
  const { isMobile } = useViewport();
  const [view, setView] = useState(isMobile ? "agenda" : "month");
  const [cursor, setCursor] = useState(new Date());
  const [modal, setModal] = useState(null);   // user event being created/edited
  const [taskModal, setTaskModal] = useState(null); // task being created from the calendar
  const [detail, setDetail] = useState(null); // item being viewed
  const [showExport, setShowExport] = useState(false);

  // wide window covering any current view
  // (whole days, first of last month to the end of next month; on the 29th–31st this used to start
  // partway through the 1st of the month being shown, and that day's entries disappeared)
  const winFrom = useMemo(() => new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1), [cursor]);
  const winTo = useMemo(() => new Date(cursor.getFullYear(), cursor.getMonth() + 2, 0), [cursor]);
  const items = useMemo(() => buildCalItems(winFrom, winTo, { calEvents, events, grants, contacts, grantDeadlines: (grantConfig || DEFAULT_GRANT_CONFIG).deadlines, tasks, grantOpps, committees }), [winFrom, winTo, calEvents, events, grants, contacts, grantConfig, tasks, grantOpps, committees]);
  const itemsOn = (d) => items.filter((i) => i.date === ymd(d));
  const today = new Date();

  const saveEvent = (ev) => { setCalEvents((xs) => xs.some((x) => x.id === ev.id) ? xs.map((x) => x.id === ev.id ? ev : x) : [ev, ...xs]); setModal(null); };
  const deleteEvent = async (id) => {
    const ev = (calEvents || []).find((x) => x.id === id);
    const series = ev && ev.repeat && ev.repeat !== "none";
    if (!await appConfirm(series ? `Delete “${ev.title || "this event"}”? It repeats — every date in the series will be removed.` : `Delete “${(ev && ev.title) || "this event"}”?`)) return;
    setCalEvents((xs) => xs.filter((x) => x.id !== id)); setDetail(null); setModal(null);
  };
  const openItem = (it) => setDetail(it);
  const newOn = (d) => setModal({ id: "ce" + Date.now(), title: "", type: "Meeting", date: ymd(d), allDay: true, start: "", end: "", repeat: "none", repeatUntil: "", notes: "" });
  // create a task with its due date set to the clicked/cursor day
  const newTaskOn = (d) => setTaskModal({ id: "t" + Date.now(), title: "", description: "", contact: "", priority: "Medium", due: ymd(d), reminder: "", done: false, file: "", assignedTo: "", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" });
  const saveTask = (t) => { if (setTasks) setTasks((prev) => prev.some((x) => x.id === t.id) ? prev.map((x) => x.id === t.id ? t : x) : [t, ...prev]); setTaskModal(null); };

  // .ics export of everything in the current window
  const exportICS = () => {
    const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    let out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hestia//Calendar//EN", "CALSCALE:GREGORIAN"];
    items.forEach((i) => {
      const d = i.date.replace(/-/g, "");
      out.push("BEGIN:VEVENT", `UID:${i.id}-${d}@hestia`, `DTSTAMP:${stamp}`); // per-date UID: one shared UID made calendar apps import a repeating event once
      if (i.allDay || !i.time) { const nx = parseYMD(i.date); nx.setDate(nx.getDate() + 1); /* not +24 hours: the day the clocks change has 25 */ const next = ymd(nx).replace(/-/g, ""); out.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`); }
      else { const t = i.time.replace(":", "") + "00"; out.push(`DTSTART:${d}T${t}`); if (i.end && i.end > i.time) out.push(`DTEND:${d}T${i.end.replace(":", "")}00`); }
      out.push(`SUMMARY:${esc(i.title)}`, i.notes ? `DESCRIPTION:${esc(i.notes)}` : "DESCRIPTION:", "END:VEVENT");
    });
    out.push("END:VCALENDAR");
    downloadText("hestia-calendar.ics", out.join("\r\n"), "text/calendar");
    setShowExport(false);
  };

  const move = (n) => { if (view === "month") { setCursor(addMonthsClamped(cursor, n)); return; } /* Jan 31 → Feb 28, not Mar 3 */ const d = new Date(cursor); if (view === "week") d.setDate(d.getDate() + 7 * n); else if (view === "day") d.setDate(d.getDate() + n); setCursor(d); };
  const title = view === "month" ? cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : view === "week" ? `Week of ${cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
    : view === "day" ? cursor.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
    : "Agenda — next 30 days";

  const chip = (it) => (
    <div key={it.id} onClick={(e) => { e.stopPropagation(); openItem(it); }} title={it.title} style={{ display: "flex", alignItems: "center", gap: 4, background: it.color + "22", borderLeft: `3px solid ${it.color}`, borderRadius: 4, padding: "2px 5px", fontSize: 14, color: T.text, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 2 }}>
      {it.repeat && it.repeat !== "none" ? "↻ " : ""}{!it.allDay && it.time ? fmtTime12(it.time) + " " : ""}{it.title}
    </div>
  );

  // ── MONTH ──
  const monthGrid = () => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const lead = first.getDay();
    const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
    return (
      <div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", background: T.accentFill, borderTopLeftRadius: T.radiusMd, borderTopRightRadius: T.radiusMd, overflow: "hidden" }}>
          {DOW.map((d) => <div key={d} style={{ padding: "7px 0", textAlign: "center", color: "#fff", fontSize: 14, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase" }}>{d}</div>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 1, background: T.border }}>
          {cells.map((d, i) => {
            if (!d) return <div key={i} style={{ minHeight: 104, background: T.surfaceAlt }} />;
            const dayItems = itemsOn(d); const isToday = sameDayD(d, today);
            return (
              <div key={i} onClick={() => newOn(d)} style={{ minHeight: 104, background: T.surface, padding: 6, cursor: "pointer", overflow: "hidden" }}>
                <div style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 14, fontWeight: 700, marginBottom: 4, background: isToday ? T.accentFill : "transparent", color: isToday ? "#fff" : T.text }}>{d.getDate()}</div>
                {dayItems.slice(0, 3).map(chip)}
                {dayItems.length > 3 && <div style={{ fontSize: 12.5, color: T.textMuted, fontWeight: 600 }}>+{dayItems.length - 3} more</div>}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // ── WEEK / DAY (hour grid) ──
  const HOURS = Array.from({ length: 24 }, (_, h) => h);
  const hourLabel = (h) => { const ap = h < 12 ? "am" : "pm"; return `${h % 12 || 12}${ap}`; };
  const weekDays = () => { const s = new Date(cursor); s.setDate(s.getDate() - s.getDay()); return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return d; }); };
  const hourGrid = (cols) => (
    <div style={{ maxHeight: 540, overflow: "auto", border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
      {/* all-day row */}
      <div style={{ display: "grid", gridTemplateColumns: `56px repeat(${cols.length},1fr)`, borderBottom: `1px solid ${T.border}`, background: T.surfaceAlt }}>
        <div style={{ padding: "6px 4px", fontSize: 12.5, color: T.textDim, textAlign: "right" }}>all day</div>
        {cols.map((d, i) => <div key={i} style={{ padding: 4, borderLeft: `1px solid ${T.border}`, background: sameDayD(d, today) ? T.accentSoft : "transparent" }}>{itemsOn(d).filter((it) => it.allDay || !it.time).map(chip)}</div>)}
      </div>
      {HOURS.map((h) => (
        <div key={h} style={{ display: "grid", gridTemplateColumns: `56px repeat(${cols.length},1fr)`, borderBottom: `1px solid ${T.border}`, minHeight: 40 }}>
          <div style={{ padding: "4px 6px", fontSize: 12.5, color: T.textDim, textAlign: "right" }}>{hourLabel(h)}</div>
          {cols.map((d, i) => (
            <div key={i} onClick={() => { const ev = { id: "ce" + Date.now(), title: "", type: "Meeting", date: ymd(d), allDay: false, start: `${String(h).padStart(2, "0")}:00`, end: "", repeat: "none", repeatUntil: "", notes: "" }; setModal(ev); }} style={{ borderLeft: `1px solid ${T.border}`, padding: 2, cursor: "pointer", background: sameDayD(d, today) ? T.accentSoft + "55" : "transparent" }}>
              {itemsOn(d).filter((it) => !it.allDay && it.time && parseInt(it.time, 10) === h).map(chip)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );

  // ── AGENDA ──
  const agenda = () => {
    const from = new Date(today); from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + 30 * 864e5);
    const within = items.filter((i) => { const d = parseYMD(i.date); return d >= from && d <= to; });
    const byDay = {};
    within.forEach((i) => { (byDay[i.date] = byDay[i.date] || []).push(i); });
    const days = Object.keys(byDay).sort();
    if (days.length === 0) return <Panel T={T}><div style={{ textAlign: "center", padding: "30px", color: T.textMuted }}>Nothing scheduled in the next 30 days.</div></Panel>;
    return days.map((d) => (
      <Panel T={T} key={d} title={parseYMD(d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}>
        {byDay[d].map((it) => (
          <div key={it.id} onClick={() => openItem(it)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: it.color, flexShrink: 0 }} />
            <span style={{ flex: 1, fontSize: 14.5 }}>{it.title}</span>
            <span style={{ fontSize: 14, color: T.textMuted }}>{it.allDay || !it.time ? "All day" : fmtTime12(it.time)}</span>
          </div>
        ))}
      </Panel>
    ));
  };

  return (
    <Page T={T} title="Calendar" help={HELP.calendar} sub="Deadlines, events, and renewals in one place — plus your own events. Click a day to add one."
      action={<>
        {["month", "week", "day", "agenda"].map((v) => <button key={v} onClick={() => { setView(v); if (v === "agenda") setCursor(new Date()); }} style={btn(T, view === v ? "primary" : "secondary", "sm")}>{v[0].toUpperCase() + v.slice(1)}</button>)}
        <button onClick={() => setShowExport(true)} style={btn(T, "secondary")}>Export</button>
        <button onClick={() => newTaskOn(cursor)} style={btn(T, "secondary")}>+ Task</button>
        <button onClick={() => newOn(cursor)} style={btn(T)}>+ Event</button>
      </>}>
      {view !== "agenda" && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginBottom: 14 }}>
          <button onClick={() => move(-1)} style={btn(T, "secondary", "sm")}>‹ Prev</button>
          <span style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, minWidth: 200, textAlign: "center" }}>{title}</span>
          <button onClick={() => move(1)} style={btn(T, "secondary", "sm")}>Next ›</button>
          <button onClick={() => setCursor(new Date())} style={btn(T, "secondary", "sm")}>Today</button>
        </div>
      )}
      {/* legend */}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14, fontSize: 14, color: T.textMuted }}>
        {[["user", "My events"], ["task", "Tasks"], ["event", "Society events"], ["grant", "Grant deadlines"], ["report", "Grant reports"], ["renewal", "Renewals"]].map(([k, l]) => (
          <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: CAL_COLORS[k] }} />{l}</span>
        ))}
      </div>
      {view === "month" && monthGrid()}
      {view === "week" && hourGrid(weekDays())}
      {view === "day" && hourGrid([cursor])}
      {view === "agenda" && agenda()}

      {modal && <CalEventModal T={T} init={modal} onSave={saveEvent} onClose={() => setModal(null)} onDelete={deleteEvent} />}
      {taskModal && <CalTaskModal T={T} init={taskModal} contacts={contacts} committees={committees} onSave={saveTask} onClose={() => setTaskModal(null)} />}
      {detail && <CalDetail T={T} it={detail} T2={T} go={go} onClose={() => setDetail(null)} onEdit={() => { const orig = (calEvents || []).find((x) => x.id === detail.id); if (orig) { setModal(orig); setDetail(null); } }} onDelete={() => deleteEvent(detail.id)} />}
      {showExport && (
        <div onClick={() => setShowExport(false)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px" }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Export calendar</div>
            <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 18px" }}>Download an .ics file of everything currently shown ({items.length} item{items.length === 1 ? "" : "s"}). Import it into Outlook, Google Calendar, or Apple Calendar.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setShowExport(false)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={exportICS} style={btn(T)}>Download .ics</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
function CalEventModal({ T, init, onSave, onClose, onDelete }) {
  const [e, setE] = useState(init);
  const set = (k, v) => setE({ ...e, [k]: v });
  const inp = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 11px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(ev) => ev.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 16 }}>{init.title ? "Edit event" : "New event"}</div>
        <label style={lblS(T)}>Title</label>
        <input value={e.title} onChange={(ev) => set("title", ev.target.value)} placeholder="Event title" style={{ ...inp, marginBottom: 12 }} />
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <div style={{ flex: 1 }}><label style={lblS(T)}>Date</label><input type="date" value={e.date} onChange={(ev) => set("date", ev.target.value)} style={inp} /></div>
          <div style={{ flex: 1 }}><label style={lblS(T)}>Repeat</label><select value={e.repeat} onChange={(ev) => set("repeat", ev.target.value)} style={inp}>{CAL_REPEAT.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, marginBottom: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={e.allDay} onChange={(ev) => set("allDay", ev.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} /> All day
        </label>
        {!e.allDay && (
          <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
            <div style={{ flex: 1 }}><label style={lblS(T)}>Start</label><input type="time" value={e.start} onChange={(ev) => set("start", ev.target.value)} style={inp} /></div>
            <div style={{ flex: 1 }}><label style={lblS(T)}>End</label><input type="time" value={e.end} onChange={(ev) => set("end", ev.target.value)} style={inp} /></div>
          </div>
        )}
        {e.repeat !== "none" && (
          <div style={{ marginBottom: 12 }}><label style={lblS(T)}>Repeat until (optional)</label><input type="date" value={e.repeatUntil} onChange={(ev) => set("repeatUntil", ev.target.value)} style={inp} /></div>
        )}
        <label style={lblS(T)}>Notes</label>
        <textarea value={e.notes} onChange={(ev) => set("notes", ev.target.value)} rows={3} style={{ ...inp, marginBottom: 16, fontFamily: "inherit", resize: "vertical" }} />
        <div style={{ display: "flex", gap: 10, justifyContent: "space-between" }}>
          <div>{init.title && <button onClick={() => onDelete(e.id)} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button>}</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={() => {
              if (!e.title.trim()) return;
              if (!e.date) { appAlert("Choose a date for the event. Without one it wouldn\u2019t show anywhere on the calendar."); return; }
              if (!e.allDay && e.start && e.end && e.end < e.start) { appAlert("The end time is before the start time."); return; }
              if (e.repeat !== "none" && e.repeatUntil && e.repeatUntil < e.date) { appAlert("“Repeat until” is before the first date."); return; }
              onSave(e);
            }} disabled={!e.title.trim()} style={{ ...btn(T), opacity: e.title.trim() ? 1 : 0.5 }}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}
// ── create a task straight from the Calendar (writes into the shared tasks list) ──
function CalTaskModal({ T, init, contacts, committees, onSave, onClose }) {
  const [t, setT] = useState(init);
  const set = (k, v) => setT({ ...t, [k]: v });
  const assignable = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const input = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const save = () => { if (!t.title.trim()) { appAlert("Give the task a title."); return; } onSave(t); };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 16 }}>New task</div>

        <label style={lblS(T)}>Title</label>
        <input value={t.title} onChange={(e) => set("title", e.target.value)} placeholder="What needs doing?" autoFocus style={input} />

        <label style={{ ...lblS(T), marginTop: 12 }}>Description</label>
        <textarea value={t.description} onChange={(e) => set("description", e.target.value)} rows={2} style={{ ...input, resize: "vertical", fontFamily: T.fontBody }} />

        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Priority</label>
            <select value={t.priority} onChange={(e) => set("priority", e.target.value)} style={input}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Due date</label>
            <input type="date" value={t.due} onChange={(e) => set("due", e.target.value)} style={input} />
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Assign to person</label>
            <select value={t.assignedTo} onChange={(e) => set("assignedTo", e.target.value)} style={input}>
              <option value="">— none —</option>
              {assignable.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS(T)}>Assign to committee</label>
            <select value={t.assignedToCommittee} onChange={(e) => set("assignedToCommittee", e.target.value)} style={input}>
              <option value="">— none —</option>
              {(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} style={btn(T)}>Add task</button>
        </div>
      </div>
    </div>
  );
}
function CalDetail({ T, it, go, onClose, onEdit, onDelete }) {
  const srcHint = { event: "From Events", grant: "From Grants", report: "From Grants (report)", renewal: "Membership renewal", task: "From Tasks", committee: "From Committees", user: "" }[it.source];
  const goTo = () => { if (it.source === "event") go("events", it.refId); else if (it.source === "grant" || it.source === "report") go("grants", it.refId); else if (it.source === "renewal") go("contacts", it.refId); else if (it.source === "task") go("tasks"); else if (it.source === "committee") go("committees"); };
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <span style={{ width: 11, height: 11, borderRadius: 3, background: it.color }} />
          {it.repeat && it.repeat !== "none" && <Badge T={T} tone={it.color}>↻ Recurring</Badge>}
          {srcHint && <span style={{ fontSize: 14, color: T.textMuted }}>{srcHint}</span>}
        </div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800, marginBottom: 6 }}>{it.title}</div>
        <div style={{ fontSize: 14.5, color: T.textMuted, marginBottom: 14 }}>{parseYMD(it.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}{it.allDay || !it.time ? " · All day" : ` · ${fmtTime12(it.time)}${it.end ? "–" + fmtTime12(it.end) : ""}`}</div>
        {it.notes && <p style={{ fontSize: 14.5, color: T.text, lineHeight: 1.6, margin: "0 0 14px" }}>{it.notes}</p>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          {it.source && it.source !== "user" && <button onClick={goTo} style={btn(T, "secondary")}>Open record</button>}
          {it.source === "user" && <><button onClick={onDelete} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button><button onClick={onEdit} style={btn(T, "secondary")}>Edit</button></>}
          <button onClick={onClose} style={btn(T)}>Close</button>
        </div>
      </div>
    </div>
  );
}

// ── exports ──
export { Calendar, CalEventModal, CalTaskModal, CalDetail };
