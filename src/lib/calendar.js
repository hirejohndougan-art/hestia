import { isLifetime } from "./dues.js";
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
// next occurrence date for a recurring task after completion. rec.day is the day it first fell on, kept by
// repeatFor when a short month moved it (the 31st to Feb 28), so the next one goes back to the 31st.
function nextOccurrence(due, rec) {
  if (!rec || rec.type === "none" || !due) return null;
  const d = new Date(due + "T00:00:00");
  if (rec.type === "weekly") d.setDate(d.getDate() + 7);
  else if (rec.type === "monthly") return todayISO(addMonthsClamped(d, 1, repeatDay(d, rec))); // Jan 31 → Feb 28, not Mar 3
  else if (rec.type === "yearly") return todayISO(addMonthsClamped(d, 12, repeatDay(d, rec))); // Feb 29 → Feb 28, not Mar 1
  else return null;
  return todayISO(d);
}
// the day of the month a repeating task belongs on: rec.day only counts while the task sits on a month's last day
const repeatDay = (d, rec) => { const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return d.getDate() === last && rec.day > last ? rec.day : d.getDate(); };
// The repeat setting for the task made next: remembers the day when `next` falls short of it, forgets it otherwise.
function repeatFor(due, rec, next) {
  if (!rec) return rec; const { day: _old, ...rest } = rec; if (rec.type !== "monthly" && rec.type !== "yearly") return rest;
  const day = repeatDay(new Date(due + "T00:00:00"), rec);
  return day > Number(next.slice(8, 10)) ? { ...rest, day } : rest;
}
// The start time in an event's Time box ("6:30 PM", "2 - 4 pm", "noon", "18:30") as "18:30", or ""
// when it isn't a clock time ("after church"). The box is free text, but the calendar and the .ics
// file need a real time: they used to show "6:NaNam" and file 6:30 PM under 6 in the morning.
function clockTime(text) {
  const t = String(text || "").trim().toLowerCase(); if (!t) return "";
  const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])?(?:\.?m\b)?/.exec(t);
  const word = /\bnoon\b/.test(t) ? "12:00" : /\bmidnight\b/.test(t) ? "00:00" : "";
  if (!m) return word;
  let h = Number(m[1]); const min = m[2] || "00"; if (h > 23 || Number(min) > 59) return "";
  let ap = m[3] || "";
  if (!ap) { // "2 - 4 pm": the first time takes the second one's am/pm, unless that would run backwards ("10 - 2 pm")
    const end = /^\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?::\d{2})?\s*([ap])\.?m?\b/.exec(t.slice(m.index + m[0].length));
    if (end) { ap = end[2]; if (h % 12 > Number(end[1]) % 12) ap = ap === "p" ? "a" : "p"; }
  }
  if (!ap && !m[2]) return word; // a bare number could be anything
  if (ap && h >= 1 && h <= 12) h = (h % 12) + (ap === "p" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${min}`;
}
// When a committee's repeating meeting next falls: the saved date, or once that has passed, the next one
// worked out from it. "" for none (paused, a one-time meeting already held, no usable date). Changes no
// record. electron/main.js has its own copy of this for notifications.
function nextMeetingDate(rem, today = todayISO()) {
  if (!rem || !rem.enabled || !rem.nextDate) return "";
  let d = new Date(rem.nextDate + "T12:00:00"); if (isNaN(d)) return "";
  if (rem.nextDate >= today) return rem.nextDate;
  if (rem.frequency === "once") return "";
  const day = d.getDate(); const step = rem.frequency === "weekly" ? 7 : rem.frequency === "biweekly" ? 14 : 0;
  while (todayISO(d) < today) { if (step) d.setDate(d.getDate() + step); else d = addMonthsClamped(d, 1, day); } // monthly: the 31st, or the month's last day
  return todayISO(d);
}
// build all calendar items (synthesized + user) within [from,to]
function buildCalItems(from, to, { calEvents, events, grants, contacts, grantDeadlines, tasks, grantOpps, committees }) {
  const list = [];
  // The next date of a repeating committee meeting whose saved date has passed. (Saving the committee puts
  // that date on the calendar as an entry of its own, so an upcoming saved date needs nothing here.)
  (committees || []).forEach((c) => (c.reminders || []).forEach((rem) => {
    const next = nextMeetingDate(rem); if (!next || next === rem.nextDate) return;
    if ((calEvents || []).some((e) => e._remKey === `comrem:${rem.id}:${next}`)) return;
    const d = parseYMD(next); if (d >= from && d <= to) list.push({ id: "cm-" + rem.id, title: rem.title || "Committee meeting", date: next, time: rem.time || "", allDay: !rem.time, source: "committee", refId: c.id, color: CAL_COLORS.user, notes: `${c.name || "Committee"} meeting` });
  }));
  // user events store start/end; the views and .ics read `time` (it was never set, so timed events showed as all-day)
  (calEvents || []).forEach((ev) => expandEvent(ev, from, to).forEach((i) => list.push({ ...i, time: i.allDay ? "" : (i.start || i.time || ""), source: "user", color: CAL_COLORS.user })));
  (tasks || []).forEach((t) => { if (t.due && !t.done) { const d = parseYMD(t.due); if (d >= from && d <= to) list.push({ id: "tk-" + t.id, title: t.title, date: t.due, time: t.reminder || "", allDay: !t.reminder, source: "task", refId: t.id, color: CAL_COLORS.task, notes: t.description || "" }); } });
  (events || []).forEach((ev) => { if (ev.date) { const d = parseYMD(ev.date); const at = clockTime(ev.time); if (d >= from && d <= to) list.push({ id: "ev-" + ev.id, title: ev.name, date: ev.date, time: at, allDay: !at, source: "event", refId: ev.id, color: CAL_COLORS.event, notes: [at ? "" : ev.time, ev.location].filter(Boolean).join(" · ") }); } });
  (grants || []).forEach((g) => ((g.structure && g.structure.deadlines) || grantDeadlines || GRANT_DEADLINES).forEach((d) => { const v = g.deadlines && g.deadlines[d.key]; if (!v) return; const dt = parseYMD(v); if (dt >= from && dt <= to) list.push({ id: `gr-${g.id}-${d.key}`, title: `${d.label}: ${g.funder}`, date: v, allDay: true, source: d.key === "reportDue" ? "report" : "grant", refId: g.id, color: d.key === "reportDue" ? CAL_COLORS.report : CAL_COLORS.grant, notes: g.program || "" }); }));
  // 0.9.106: reports and deliverables promised to funders, and grant-library deadlines (yearly ones every year)
  const inWin = (v) => { if (!v) return false; const dt = parseYMD(v); return dt && dt >= from && dt <= to; };
  (grants || []).forEach((g) => {
    (g.reports || []).forEach((r) => { if (!r.submitted && inWin(r.due)) list.push({ id: `grr-${g.id}-${r.id}`, title: `${r.kind || "Grant"} report: ${g.funder}`, date: r.due, allDay: true, source: "report", refId: g.id, color: CAL_COLORS.report, notes: g.program || "" }); });
    (g.deliverables || []).forEach((d) => { if (!d.done && inWin(d.due)) list.push({ id: `grd-${g.id}-${d.id}`, title: `Deliverable: ${d.text || g.funder}`, date: d.due, allDay: true, source: "grant", refId: g.id, color: CAL_COLORS.grant, notes: g.funder || "" }); });
  });
  (grantOpps || []).forEach((o) => {
    if (!(o.status === "Watching" || o.status === "Planning to apply") || o.cycle === "rolling") return;
    const add = (v, what) => { if (inWin(v)) list.push({ id: `op-${o.id}-${what}-${v}`, title: `${o.funder}: ${what === "LOI" ? "letter of inquiry" : "application"} due`, date: v, allDay: true, source: "grant", refId: o.id, color: CAL_COLORS.grant, notes: o.program || "" }); };
    const each = (iso, what) => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return;
      if (o.cycle !== "yearly") { add(iso.slice(0, 10), what); return; }
      const [y0, m, d] = iso.slice(0, 10).split("-").map(Number);
      for (let y = Math.max(y0, from.getFullYear()); y <= to.getFullYear(); y++) { const dim = new Date(y, m, 0).getDate(); add(`${y}-${String(m).padStart(2, "0")}-${String(Math.min(d, dim)).padStart(2, "0")}`, what); }
    };
    each(o.deadline, "Application"); each(o.loiDeadline, "LOI");
  });
  (contacts || []).forEach((c) => { if (c.level && c.renews && !c.deceased && !c.familyOf && !isLifetime(c) && ((LEVELS.find((l) => l.name === c.level) || {}).term !== "lifetime") && !isLifetime(c)) { const dt = parseYMD(c.renews); if (dt >= from && dt <= to) list.push({ id: "rn-" + c.id, title: `Renewal: ${fullName(c)}`, date: c.renews, allDay: true, source: "renewal", refId: c.id, color: CAL_COLORS.renewal, notes: `${c.level} membership` }); } });
  return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.allDay === b.allDay ? (a.time || "").localeCompare(b.time || "") : a.allDay ? -1 : 1)));
}

// ── exports ──
export { CAL_COLORS, CAL_REPEAT, DOW, expandEvent, PRIORITIES, priTone, fmtReminder, nextOccurrence, repeatFor, nextMeetingDate, clockTime, buildCalItems };
