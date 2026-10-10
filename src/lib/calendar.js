import { addMonthsClamped, parseYMD, ymd, todayISO } from "./format.js";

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

// ── exports ──
export { CAL_COLORS, CAL_REPEAT, DOW, expandEvent, PRIORITIES, priTone, fmtReminder, nextOccurrence };
