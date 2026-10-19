import { addMonthsClamped, parseYMD, todayISO, ymd } from "./format.js";

import { GRANT_DEADLINES } from "./grants.js";
import { LEVELS } from "./runtime.js";
import { fullName } from "./contacts.js";
// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ════ CALENDAR (aggregated deadlines/events/renewals + user events, multi-view) ════
const CAL_COLORS = { user: "#6366f1", grant: "#f59e0b", event: "#10b981", renewal: "#3b82f6", report: "#ef4444", task: "#0d9488" };
const CAL_REPEAT = [{ value: "none", label: "Does not repeat" }, { value: "weekly", label: "Weekly" }, { value: "biweekly", label: "Every 2 weeks" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function expandEvent(ev, from, to) {
  const out = [];
  const start = parseYMD(ev.date);
  const push = (d) => out.push({ ...ev, date: ymd(d), isInstance: ev.repeat && ev.repeat !== "none" });
  if (!ev.repeat || ev.repeat === "none") { if (start >= from && start <= to) push(start); return out; }
  const until = ev.repeatUntil ? parseYMD(ev.repeatUntil) : to;
  let cur = new Date(start); let count = 0; const max = ev.repeatCount || 500;
  while (cur <= to && cur <= until && count < max) {
    if (cur >= from) push(cur);
    count++;
    if (ev.repeat === "weekly") cur.setDate(cur.getDate() + 7);
    else if (ev.repeat === "biweekly") cur.setDate(cur.getDate() + 14);
    else if (ev.repeat === "monthly") cur = addMonthsClamped(cur, 1, start.getDate());
    else if (ev.repeat === "yearly") cur = addMonthsClamped(cur, 12, start.getDate());
    else break;
  }
  return out;
}
const PRIORITIES = ["High", "Medium", "Low"];
const priTone = (T, p) => p === "High" ? T.orange : p === "Medium" ? T.accent : T.purple;
const fmtReminder = (r) => {
  if (!r) return "";
  const [h, m] = r.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM"; const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ap}`;
};
// next occurrence date for a recurring task after completion
function nextOccurrence(due, rec) {
  if (!rec || rec.type === "none" || !due) return null;
  const d = new Date(due + "T00:00:00");
  if (rec.type === "weekly") d.setDate(d.getDate() + 7);
  else if (rec.type === "monthly") d.setMonth(d.getMonth() + 1);
  else if (rec.type === "yearly") d.setFullYear(d.getFullYear() + 1);
  else return null;
  return todayISO(d);
}
// build all calendar items (synthesized + user) within [from,to]
function buildCalItems(from, to, { calEvents, events, grants, contacts, grantDeadlines, tasks }) {
  const list = [];
  // user events store start/end; the views and .ics read `time` (it was never set, so timed events showed as all-day)
  (calEvents || []).forEach((ev) => expandEvent(ev, from, to).forEach((i) => list.push({ ...i, time: i.allDay ? "" : (i.start || i.time || ""), source: "user", color: CAL_COLORS.user })));
  (tasks || []).forEach((t) => { if (t.due && !t.done) { const d = parseYMD(t.due); if (d >= from && d <= to) list.push({ id: "tk-" + t.id, title: t.title, date: t.due, time: t.reminder || "", allDay: !t.reminder, source: "task", refId: t.id, color: CAL_COLORS.task, notes: t.description || "" }); } });
  (events || []).forEach((ev) => { if (ev.date) { const d = parseYMD(ev.date); if (d >= from && d <= to) list.push({ id: "ev-" + ev.id, title: ev.name, date: ev.date, time: ev.time || "", allDay: !ev.time, source: "event", refId: ev.id, color: CAL_COLORS.event, notes: ev.location || "" }); } });
  (grants || []).forEach((g) => ((g.structure && g.structure.deadlines) || grantDeadlines || GRANT_DEADLINES).forEach((d) => { const v = g.deadlines && g.deadlines[d.key]; if (!v) return; const dt = parseYMD(v); if (dt >= from && dt <= to) list.push({ id: `gr-${g.id}-${d.key}`, title: `${d.label}: ${g.funder}`, date: v, allDay: true, source: d.key === "reportDue" ? "report" : "grant", refId: g.id, color: d.key === "reportDue" ? CAL_COLORS.report : CAL_COLORS.grant, notes: g.program || "" }); }));
  (contacts || []).forEach((c) => { if (c.level && c.renews && !c.deceased && !c.familyOf && c.status !== "lifetime" && ((LEVELS.find((l) => l.name === c.level) || {}).term !== "lifetime") && c.level !== "Life") { const dt = parseYMD(c.renews); if (dt >= from && dt <= to) list.push({ id: "rn-" + c.id, title: `Renewal: ${fullName(c)}`, date: c.renews, allDay: true, source: "renewal", refId: c.id, color: CAL_COLORS.renewal, notes: `${c.level} membership` }); } });
  return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.allDay === b.allDay ? (a.time || "").localeCompare(b.time || "") : a.allDay ? -1 : 1)));
}

// ── exports ──
export { CAL_COLORS, CAL_REPEAT, DOW, expandEvent, PRIORITIES, priTone, fmtReminder, nextOccurrence, buildCalItems };
