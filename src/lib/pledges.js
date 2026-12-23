// Pledges (0.9.100): several per contact, each paid by gifts linked to it (donation.pledgeId).
// A pledge: { id, amount (per payment), frequency: "monthly"|"quarterly"|"yearly"|"once",
//             total (0 = open-ended), start, fund, note, status: "open"|"closed"|"written off",
//             closed (date), writtenOff (amount) }
// The old single pledge (c.pledge, before 0.9.100) still reads: it shows as one pledge whose
// progress is every gift since its start date, until it's edited (then it becomes a real one).
import { dayStart, todayISO, toISODate, addMonthsClamped } from "./format.js";

const LEGACY = "legacy";
const pledgeId = () => "pl" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pledgesOf = (c) => !c ? [] : Array.isArray(c.pledges) ? c.pledges : c.pledge ? [{ id: LEGACY, status: "open", ...c.pledge }] : [];
const isOpen = (p) => !!p && (p.status || "open") === "open";
const monthsPer = (f) => ({ monthly: 1, quarterly: 3, yearly: 12, annual: 12, annually: 12 })[String(f || "").toLowerCase()] || 0;

// gifts counted toward a pledge
function pledgeGifts(p, contact, donations, belongsTo) {
  const mine = (donations || []).filter((d) => d && (belongsTo ? belongsTo(d, contact) : d.contactId === (contact && contact.id)));
  // an old single pledge (or one converted from it) counts every unlinked gift since its start
  if (p.id === LEGACY || p.legacyCount) { const st = dayStart(p.start); return mine.filter((g) => g.pledgeId === p.id || (!g.pledgeId && (() => { if (!st) return true; const gd = dayStart(toISODate(g.date) || g.date); return gd ? gd >= st : false; })())); }
  return mine.filter((g) => g.pledgeId === p.id);
}
// { paid, balance (null when open-ended), nextDue (ISO or ""), overdue (bool), count }
function pledgeStatus(p, contact, donations, belongsTo, today) {
  const gifts = pledgeGifts(p, contact, donations, belongsTo);
  const paid = gifts.reduce((a, g) => a + (Number(g.amount) || 0), 0);
  const total = Number(p.total) || 0;
  const balance = total > 0 ? Math.max(0, Math.round((total - paid - (Number(p.writtenOff) || 0)) * 100) / 100) : null;
  let nextDue = "";
  const per = monthsPer(p.frequency); const amt = Number(p.amount) || 0;
  if (isOpen(p) && (balance === null || balance > 0) && dayStart(p.start)) {
    if (!per) nextDue = p.start; // a one-time pledge is due from its start date
    else { const n = amt > 0 ? Math.floor(paid / amt + 1e-9) : gifts.length; nextDue = todayISO(addMonthsClamped(dayStart(p.start), n * per)); } // Jan 31 monthly: Feb 28, Mar 31 (was Mar 3)
  }
  const t = today || todayISO();
  return { paid, balance, nextDue, overdue: !!nextDue && nextDue < t, count: gifts.length };
}
// contacts with an open pledge payment due within `days` (or overdue)
function pledgesDue(contacts, donations, belongsTo, { days = 14, today } = {}) {
  const t = today || todayISO(); const lim = dayStart(t); lim.setDate(lim.getDate() + days); const limISO = todayISO(lim);
  const out = [];
  (contacts || []).forEach((c) => { if (!c || c.deceased) return; pledgesOf(c).filter(isOpen).forEach((p) => { const s = pledgeStatus(p, c, donations, belongsTo, t); if (s.nextDue && s.nextDue <= limISO) out.push({ c, p, ...s }); }); });
  return out;
}

// ── Recurring donors: when the next gift is expected (from their latest recurring gift) ──
function recurringExpected(donations, { graceDays = 15, today } = {}) {
  const t = today || todayISO(); const latest = new Map();
  (donations || []).filter((d) => d && d.recurring && d.contactId).forEach((d) => { const iso = toISODate(d.date) || ""; const cur = latest.get(d.contactId); if (iso && (!cur || iso > cur.iso)) latest.set(d.contactId, { iso, d }); });
  return [...latest.values()].map(({ iso, d }) => {
    const per = monthsPer(d.recurFreq || "monthly") || 1; const expected = todayISO(addMonthsClamped(dayStart(iso), per));
    const late = dayStart(expected); late.setDate(late.getDate() + graceDays);
    return { contactId: d.contactId, name: d.contact, last: iso, amount: Number(d.amount) || 0, freq: d.recurFreq || "monthly", expected, overdue: todayISO(late) < t };
  });
}

export { LEGACY, pledgeId, pledgesOf, isOpen, monthsPer, pledgeGifts, pledgeStatus, pledgesDue, recurringExpected };
