import { LEVELS, ORG_INFO } from "./runtime.js";
import { hasDuesOverride } from "./giving.js";
import { todayISO, dayStart } from "./format.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
const levelDues = (name, levels) => { const l = (levels || LEVELS).find((x) => x.name === name); return l ? Number(l.dues) || 0 : 0; };
// a family member covered by someone else's family membership owes nothing themselves
const duesForContact = (c, levels) => !c || !c.level || c.familyOf ? 0 : hasDuesOverride(c) ? Number(c.duesOverride) : levelDues(c.level, levels);
// ── Fiscal year ──  Settings → Organization → "Fiscal year starts" (1 = January).
const fiscalStartMonth = () => Math.min(12, Math.max(1, Number((ORG_INFO || {}).fiscalStartMonth) || 1));
function fiscalYearRange(offset = 0, ref = new Date()) {
  const sm = fiscalStartMonth();
  let y = ref.getFullYear(); if (ref.getMonth() + 1 < sm) y -= 1; y += offset;
  const start = new Date(y, sm - 1, 1); const end = new Date(y + 1, sm - 1, 0);
  return { from: todayISO(start), to: todayISO(end), year: y, label: sm === 1 ? String(y) : `FY ${y}–${String(y + 1).slice(2)}` };
}
const fiscalYearOf = (iso) => { const d = dayStart(iso); if (!d) return null; const sm = fiscalStartMonth(); return d.getMonth() + 1 < sm ? d.getFullYear() - 1 : d.getFullYear(); };

// ── Renewal dates and prorated dues (0.9.91) ──
// Settings → Membership Levels → "Renewal dates": each member's own anniversary
// (default), or everyone on one shared date (orgInfo.renewalMode = "shared",
// renewalMonth, renewalDay).
// Term length in months; null = never renews. ("2 years" used to renew after one year.)
const termMonths = (term) => { const t = String(term || "1 year").toLowerCase(); if (/lifetime/.test(t)) return null; if (/month/.test(t)) return Math.max(1, parseInt(t, 10) || 1); return Math.max(1, parseInt(t, 10) || 1) * 12; };
// Lifetime comes from the level's term (0.9.115), not from a level named "Life":
// A lifetime level can have any name ("Student & Senior"). A "lifetime" status still counts.
const isLifetime = (c, levels) => {
  if (!c) return false;
  if (c.status === "lifetime") return true;
  if (!c.level) return false;
  const l = (levels || LEVELS || []).find((x) => x.name === c.level);
  if (l) return /lifetime/i.test(String(l.term || ""));
  return /^life$/i.test(String(c.level)); // a level no longer in Settings: fall back to the old name test
};
const levelTerm = (levelName, levels) => { const l = (levels || LEVELS || []).find((x) => x.name === levelName); return l ? (l.term || "1 year") : "1 year"; };
function renewalPolicy() {
  const o = ORG_INFO || {};
  const month = Math.min(12, Math.max(1, Number(o.renewalMonth) || fiscalStartMonth()));
  const dim = new Date(2001, month, 0).getDate(); // a non-leap year: Feb 29 isn't a usable shared date
  return { shared: o.renewalMode === "shared", month, day: Math.min(dim, Math.max(1, Number(o.renewalDay) || 1)) };
}
const isoOf = (d) => todayISO(d);
// The renewal date for a membership on `levelName` paid now. Renewing early continues from
// the current renewal date instead of starting over from today.
//  - anniversary: one term after max(today, current renewal date)
//  - shared date: the first shared date after that, plus any extra years in the term
function renewDateFor(levelName, { levels, currentRenews, fromISO } = {}) {
  const months = termMonths(levelTerm(levelName, levels));
  if (months === null) return "";
  const today = dayStart(fromISO || todayISO());
  const cur = dayStart(currentRenews);
  const base = cur && cur > today ? cur : today;
  const pol = renewalPolicy();
  if (!pol.shared || months < 12) { const d = new Date(base); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + months); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return isoOf(d); }
  let d = new Date(base.getFullYear(), pol.month - 1, pol.day);
  if (d <= base) d = new Date(base.getFullYear() + 1, pol.month - 1, pol.day);
  d.setFullYear(d.getFullYear() + Math.max(0, Math.round(months / 12) - 1));
  return isoOf(d);
}
// Prorated dues for a period shorter than the level's term (someone joining partway
// through a shared membership year, or a renewal date set short by hand). Whole months,
// at least one; null when the period is a full term or more. Always OFFERED, never applied.
function proratedDuesFor(levelName, throughISO, { levels, full, fromISO } = {}) {
  const months = termMonths(levelTerm(levelName, levels));
  const amount = full !== undefined && full !== null ? Number(full) || 0 : levelDues(levelName, levels);
  const end = dayStart(throughISO); const start = dayStart(fromISO || todayISO());
  if (!months || !amount || !end || !start || end <= start) return null;
  const n = Math.max(1, Math.round((end - start) / 864e5 / 30.44));
  if (n >= months) return null;
  return { months: n, amount: Math.round((amount / months) * n * 100) / 100, full: amount, termMonths: months };
}

// ── exports ──
export { isLifetime, levelDues, duesForContact, fiscalStartMonth, fiscalYearRange, fiscalYearOf, termMonths, renewalPolicy, renewDateFor, proratedDuesFor };
