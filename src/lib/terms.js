// Membership history: one "term" record per join or renewal, kept on the contact (c.terms).
//
// A term: { id, start, end, level, kind, recorded, amount, tender, gift, reconstructed }
//   kind: "new" (first ever) | "renewal" (paid by the end of the grace period after the old
//         renewal date) | "rejoin" (paid after that) | "upgrade" / "downgrade" (a renewal onto a
//         level with higher / lower dues) | "unknown" (rebuilt from old records, can't tell)
//   tender: how dues were met ("Cash", "Check", "Comp", "Free period", "In-kind", …)
//   reconstructed: true for terms rebuilt from dues history ("flag over fabricate")
// Terms are written only at the moments a person records a membership (Renew, Record
// membership, the register). Editing a contact's dates by hand never writes one.
import { LEVELS, ORG_INFO } from "./runtime.js";
import { dayStart, todayISO, toISODate, addMonthsClamped } from "./format.js";
import { levelDues, termMonths, isLifetime } from "./dues.js";

const DAY = 864e5;
const graceDays = (orgInfo) => { const g = Number(((orgInfo || ORG_INFO || {}).graceDays)); return isNaN(g) || g < 0 ? 30 : Math.round(g); };
const isoAdd = (iso, days) => { const d = dayStart(iso); if (!d) return ""; d.setDate(d.getDate() + days); return todayISO(d); };
const termId = () => "tm" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const COMP_TENDERS = /^(comp|free period|in-kind)$/i;
const isCompTerm = (t) => !!t && COMP_TENDERS.test(String(t.tender || ""));

// what kind of term a membership recorded on `paidISO` is, given the member as they were before
function classifyTerm(before, level, paidISO, { levels, orgInfo } = {}) {
  const prevTerms = (before && Array.isArray(before.terms)) ? before.terms : [];
  const hadMembership = !!(before && before.level) || prevTerms.length > 0;
  if (!hadMembership) return "new";
  const oldEnd = dayStart(before && before.renews) || (prevTerms.length ? dayStart(prevTerms.slice().sort((a, b) => String(b.end || "").localeCompare(String(a.end || "")))[0].end) : null);
  const paid = dayStart(paidISO || todayISO());
  if (oldEnd && paid && (paid - oldEnd) / DAY > graceDays(orgInfo)) return "rejoin";
  const oldLevel = (before && before.level) || (prevTerms.length ? prevTerms[prevTerms.length - 1].level : "");
  if (oldLevel && level && oldLevel !== level) {
    const a = levelDues(oldLevel, levels || LEVELS), b = levelDues(level, levels || LEVELS);
    if (b > a) return "upgrade";
    if (b < a) return "downgrade";
  }
  return "renewal";
}

// the contact with a new term appended (call with the contact as it is BEFORE the change and
// the new values; returns only the terms array to merge into whatever is being saved)
// "Member since" is the day someone joined, not the day they were added to Contacts (0.9.123). Until then
// every new contact got the day it was typed in, so someone who had never been a member takes the real day.
function memberSince(c, dateISO) {
  const was = !!c && (!!c.level || (c.terms || []).length > 0 || (c.tags || []).includes("Member"));
  return (was && c.joined) || dateISO;
}

function addTerm(before, { level, start, end, paidISO, amount, tender, gift }, opts) {
  const kind = classifyTerm(before, level, paidISO, opts || {});
  const t = { id: termId(), start: start || paidISO || todayISO(), end: end || "", level: level || "", kind, recorded: todayISO(), amount: Number(amount) || 0, tender: tender || "" };
  if (gift) t.gift = true;
  return [...((before && Array.isArray(before.terms)) ? before.terms : []), t];
}

// ── Rebuilding history from dues payments (shown for review before saving) ──
// For each primary member without recorded terms before their first real one, every dues
// payment becomes a term. Its level comes from the payment's description when it names a level,
// else the member's current level; its kind from the gap since the previous term. The first one
// is "new" only when it's within 45 days of the member's join date, otherwise "unknown".
function rebuildTerms(contacts, payments, { levels, orgInfo } = {}) {
  const L = levels || LEVELS || [];
  const g = graceDays(orgInfo);
  const names = L.map((l) => l.name).sort((a, b) => b.length - a.length);
  const out = [];
  (contacts || []).forEach((c) => {
    if (!c || !c.level || c.familyOf) return;
    const real = (c.terms || []).filter((t) => !t.reconstructed);
    const cutoff = real.length ? real.map((t) => t.recorded || t.start).sort()[0] : "9999-12-31";
    if ((c.terms || []).some((t) => t.reconstructed)) return; // already rebuilt
    const pays = (payments || []).filter((p) => p && p.src === "dues" && (Number(p.amt) || 0) > 0 && ((p.forContact || p.contact) === c.id))
      .map((p) => { const d = dayStart(toISODate(p.date)); return { p, iso: d ? todayISO(d) : "" }; })
      .filter((x) => x.iso && x.iso < cutoff).sort((a, b) => a.iso.localeCompare(b.iso));
    const terms = []; let prevEnd = null; let prevLevel = "";
    pays.forEach(({ p, iso }, i) => {
      const lvl = names.find((n) => String(p.what || "").toLowerCase().includes(n.toLowerCase())) || c.level;
      const months = termMonths((L.find((l) => l.name === lvl) || {}).term || "1 year") || 12;
      const start = prevEnd && iso <= isoAdd(prevEnd, g) && iso < prevEnd ? prevEnd : iso;
      const sd = dayStart(start); const ed = addMonthsClamped(sd, months); // a term from Aug 31 ends Feb 28/29, not Mar 2
      let kind;
      if (i === 0) { const j = dayStart(c.joined); kind = j && Math.abs((dayStart(iso) - j) / DAY) <= 45 ? "new" : "unknown"; }
      else if ((dayStart(iso) - dayStart(prevEnd)) / DAY > g) kind = "rejoin";
      else { const a = levelDues(prevLevel, L), b = levelDues(lvl, L); kind = lvl !== prevLevel && b > a ? "upgrade" : lvl !== prevLevel && b < a ? "downgrade" : "renewal"; }
      terms.push({ id: termId(), start, end: todayISO(ed), level: lvl, kind, recorded: iso, amount: Number(p.amt) || 0, tender: p.type || "", ...(p.forContact ? { gift: true } : {}), reconstructed: true });
      prevEnd = todayISO(ed); prevLevel = lvl;
    });
    if (terms.length) out.push({ c, terms });
  });
  return out;
}

// ── Reports ──
const inRange = (iso, from, to) => !!iso && (!from || iso >= from) && (!to || iso <= to);
const allTerms = (contacts) => (contacts || []).filter((c) => c && !c.familyOf).flatMap((c) => (c.terms || []).map((t) => ({ c, t })));

// joins, renewals, rejoins, upgrades, downgrades recorded in a period, plus lapses: memberships
// whose renewal date + grace fell in the period with no later term
function membershipActivity(contacts, from, to, { orgInfo } = {}) {
  const g = graceDays(orgInfo); const today = todayISO();
  const rows = allTerms(contacts).filter(({ t }) => inRange(t.recorded || t.start, from, to));
  const by = (k) => rows.filter(({ t }) => t.kind === k);
  const lapsed = (contacts || []).filter((c) => c && c.level && !c.familyOf && !isLifetime(c) && !c.deceased).filter((c) => {
    const due = c.renews ? isoAdd(c.renews, g) : ""; return due && due < today && inRange(due, from, to);
  });
  return { new: by("new"), renewal: by("renewal"), rejoin: by("rejoin"), upgrade: by("upgrade"), downgrade: by("downgrade"), unknown: by("unknown"), lapsed };
}

// Of the paid terms that ended in [from, to] (and whose grace period is over), how many were
// renewed — overall, for first-year members, and for longer-standing members. Complimentary,
// free-period and in-kind terms are left out so free memberships don't distort the rate.
function renewalRates(contacts, from, to, { orgInfo } = {}) {
  const g = graceDays(orgInfo); const today = todayISO();
  const res = { first: { due: 0, renewed: 0, list: [] }, later: { due: 0, renewed: 0, list: [] }, compsLeftOut: 0 };
  (contacts || []).filter((c) => c && !c.familyOf && !c.deceased).forEach((c) => {
    const ts = (c.terms || []).slice().sort((a, b) => String(a.start || "").localeCompare(String(b.start || "")));
    ts.forEach((t, i) => {
      if (!t.end || !inRange(t.end, from, to) || isoAdd(t.end, g) >= today) return;
      if (isCompTerm(t)) { res.compsLeftOut++; return; }
      const next = ts.slice(i + 1).find((n) => (n.recorded || n.start) >= isoAdd(t.end, -120) || (n.start || "") >= t.end); // paid more than 120 days early still counts: the new term starts where this one ended
      const renewed = !!next && next.kind !== "rejoin" && next.kind !== "new";
      const firstYear = t.kind === "new"; // a member's very first term
      const bucket = firstYear ? res.first : res.later;
      bucket.due++; if (renewed) bucket.renewed++; else bucket.list.push({ c, t });
    });
  });
  const pct = (b) => b.due ? Math.round((b.renewed / b.due) * 1000) / 10 : null;
  return { ...res, overall: { due: res.first.due + res.later.due, renewed: res.first.renewed + res.later.renewed }, firstPct: pct(res.first), laterPct: pct(res.later), overallPct: pct({ due: res.first.due + res.later.due, renewed: res.first.renewed + res.later.renewed }) };
}

const LAPSE_REASONS = ["Cost", "Didn’t use it enough", "Moved away", "Didn’t realize it had lapsed", "Health or age", "Unhappy with the society", "Other"];

export { graceDays, classifyTerm, addTerm, rebuildTerms, membershipActivity, renewalRates, isCompTerm, LAPSE_REASONS, memberSince };

// ── Welcome calls (0.9.99): first-time donors and new members who haven't been welcomed ──
// A person is listed for `days` after their first gift or their joining term until someone logs
// a call or meeting with them (contact → Communication log), or a note mentioning "welcome".
function welcomeList(contacts, donations, { days = 60, today } = {}) {
  const t = today || todayISO(); const since = isoAdd(t, -days);
  const firstGift = new Map();
  (donations || []).forEach((d) => { if (!d || !d.contactId || d.anonymous) return; const iso = toISODate(d.date) || ""; if (!iso) return; const cur = firstGift.get(d.contactId); if (!cur || iso < cur.iso) firstGift.set(d.contactId, { iso, d }); });
  const welcomedSince = (c, iso) => (c.commLog || []).some((e) => e && String(e.date || "") >= iso && (e.type === "call" || e.type === "meeting" || /welcome/i.test(e.note || "")));
  const out = [];
  (contacts || []).forEach((c) => {
    if (!c || c.deceased || c.commPref === "No contact") return;
    const fg = firstGift.get(c.id);
    if (fg && fg.iso >= since && fg.iso <= t && !welcomedSince(c, fg.iso)) out.push({ c, why: "First gift", date: fg.iso, amount: Number(fg.d.amount) || 0 });
    const nt = (c.terms || []).find((x) => x && x.kind === "new" && !x.reconstructed && String(x.recorded || x.start || "") >= since);
    if (nt && !c.familyOf && !welcomedSince(c, nt.recorded || nt.start) && !out.some((o) => o.c.id === c.id)) out.push({ c, why: "New member", date: nt.recorded || nt.start, amount: nt.amount || 0 });
  });
  return out;
}

export { welcomeList };
