// Mailing groups shared by Letters, Labels, Envelopes, Postcards and Batch Email.
//
// Each screen has its own fixed groups (Members with dues due, Active members, …). These helpers
// add the user's own contact lists ("tags", Settings → Contact lists) so a list built anywhere —
// for example "Add to list" on the Donor retention report — can be mailed from every screen.
// Groups are { id, label, filter(contact) }.

const LIST_PREFIX = "list:";

// one group per contact list, in A–Z order; empty lists are kept (the count shows 0)
function listGroups(tags) {
  const seen = new Set();
  return (Array.isArray(tags) ? tags : [])
    .map((t) => String(t || "").trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map((t) => ({ id: LIST_PREFIX + t, label: `List: ${t}`, list: t, filter: (c) => !!c && (c.tags || []).includes(t) }));
}

const isListGroup = (id) => String(id || "").startsWith(LIST_PREFIX);

// "No solicitations": the contact still gets newsletters, receipts and thank-yous, but not
// appeals or renewal requests. A mailing that asks for money leaves them out.
const solicitOk = (on) => (c) => !on || !(c && c.noSolicit);
// Letters guesses from the template name whether it asks for money; the user can change it.
const looksLikeAsk = (t) => !!t && (t.solicit === true || (t.solicit !== false && /renew|appeal|dues|invoice|lapse|reminder|pledge|campaign/i.test(t.name || "") && !/thank|receipt|statement|welcome/i.test(t.name || "")));

// ── Saved selections (0.9.99): named filters that are run fresh each time they're used ──
// { id, name, who: "everyone"|"members"|"nonmembers", statuses: [], levels: [], list: "",
//   renews: null | { from, to } (days from today; minus = past), gave: "any"|"this"|"last"|"lastNotThis"|"ever"|"never" }
// Relative dates keep a monthly batch ("renewing next month") right without editing it.
import { dayStart, todayISO, toISODate } from "./format.js";
import { fiscalYearOf, isLifetime } from "./dues.js";
const SEL_PREFIX = "sel:";
function selectionFilter(sel, donations, today) {
  const s = sel || {}; const t = dayStart(today || todayISO());
  const fyNow = fiscalYearOf(today || todayISO());
  const years = new Map();
  if (s.gave && s.gave !== "any") (donations || []).forEach((d) => { if (!d || !d.contactId) return; const y = fiscalYearOf(toISODate(d.date)); if (y === null) return; if (!years.has(d.contactId)) years.set(d.contactId, new Set()); years.get(d.contactId).add(y); });
  return (c) => {
    if (!c) return false;
    if (s.who === "members" && !c.level) return false;
    if (s.who === "nonmembers" && c.level) return false;
    // "lifetime" is anyone on a lifetime level, whatever their status says (it can be called "Student & Senior", with
    // status active); a lifetime member is never picked up by "due" or "lapsed"
    if ((s.statuses || []).length) { const life = !!c.level && isLifetime(c); if (!((life && s.statuses.includes("lifetime")) || (s.statuses.includes(c.status) && !(life && (c.status === "due" || c.status === "lapsed"))))) return false; }
    if ((s.levels || []).length && !s.levels.includes(c.level)) return false;
    if (s.list && !(c.tags || []).includes(s.list)) return false;
    if (s.renews && (s.renews.from !== "" || s.renews.to !== "")) {
      const r = dayStart(c.renews); if (!r || !t) return false;
      const dd = Math.round((r - t) / 864e5);
      if (s.renews.from !== "" && s.renews.from !== undefined && dd < Number(s.renews.from)) return false;
      if (s.renews.to !== "" && s.renews.to !== undefined && dd > Number(s.renews.to)) return false;
    }
    if (s.gave && s.gave !== "any") {
      const ys = years.get(c.id) || new Set();
      if (s.gave === "this" && !ys.has(fyNow)) return false;
      if (s.gave === "last" && !ys.has(fyNow - 1)) return false;
      if (s.gave === "lastNotThis" && !(ys.has(fyNow - 1) && !ys.has(fyNow))) return false;
      if (s.gave === "ever" && !ys.size) return false;
      if (s.gave === "never" && ys.size) return false;
    }
    return true;
  };
}
const selectionGroups = (selections, donations) => (Array.isArray(selections) ? selections : []).filter((x) => x && x.id && x.name)
  .slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  .map((x) => ({ id: SEL_PREFIX + x.id, label: `Saved: ${x.name}`, filter: selectionFilter(x, donations) }));
// every extra group a mailing picker offers: the user's contact lists and saved selections
const extraGroups = (ctx) => [...listGroups((ctx || {}).contactTags), ...selectionGroups((ctx || {}).selections, (ctx || {}).donations)];

export { listGroups, isListGroup, LIST_PREFIX, solicitOk, looksLikeAsk, selectionFilter, selectionGroups, extraGroups, SEL_PREFIX };
