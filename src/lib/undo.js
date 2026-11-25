// Undo history helpers (pure). The app keeps every collection as immutable state,
// so an undo step is just the set of references from before the change — cheap to
// keep 50 of. These helpers decide whether two states differ and put a change into
// words ("edit to contact Ann Alpha", "deleting 3 tasks").
import { fullName } from "./contacts.js";
import { money } from "./format.js";

// collection key -> [singular, plural, name-of-record]
const KINDS = {
  contacts: ["contact", "contacts", (r) => fullName(r) || r.org || ""],
  donations: ["gift", "gifts", (r) => `${money(r.amount)}${r.contact ? " from " + r.contact : ""}`],
  payments: ["payment", "payments", (r) => `${money(r.amt)}${r.what ? " (" + r.what + ")" : ""}`],
  events: ["event", "events", (r) => r.name || ""],
  grants: ["grant", "grants", (r) => r.funder || r.program || ""],
  tasks: ["task", "tasks", (r) => r.title || r.label || ""],
  committees: ["committee", "committees", (r) => r.name || ""],
  stock: ["shop item", "shop items", (r) => r.name || ""],
  inventory: ["supplies item", "supplies items", (r) => r.name || ""],
  volHours: ["volunteer hours entry", "volunteer hours entries", () => ""],
  shifts: ["volunteer shift", "volunteer shifts", (r) => r.title || r.role || ""],
  calEvents: ["calendar event", "calendar events", (r) => r.title || ""],
  salesHistory: ["sale", "sales", (r) => r.id || ""],
  levels: ["membership level", "membership levels", (r) => r.name || ""],
  givingTiers: ["giving tier", "giving tiers", (r) => r.name || ""],
  appeals: ["appeal", "appeals", (r) => r.name || ""],
  visitorLog: ["visitor log day", "visitor log days", (r) => r.date || ""],
  researchRequests: ["research request", "research requests", (r) => r.requester || r.topic || ""],
  deposits: ["bank deposit", "bank deposits", () => ""],
  letterTemplates: ["letter template", "letter templates", (r) => r.name || ""],
  letterheads: ["letterhead", "letterheads", (r) => r.name || ""],
  customFields: ["custom field", "custom fields", (r) => r.label || ""],
  drawerHistory: ["drawer close-out", "drawer close-outs", () => ""],
  grantBoiler: ["boilerplate text", "boilerplate texts", (r) => r.label || ""],
  volunteers: ["volunteer", "volunteers", (r) => r.name || ""],
  deletedBin: ["recently deleted entry", "recently deleted entries", (r) => r.label || ""],
  documents: ["document", "documents", (r) => r.name || ""],
  docFolders: ["document folder", "document folders", (r) => r.name || ""],
  docViews: ["saved view", "saved views", (r) => r.name || ""],
  docRules: ["matching rule", "matching rules", (r) => r.name || ""],
  docFields: ["document field", "document fields", (r) => r.name || ""],
};
// non-list values
const SINGLE = {
  orgInfo: "organization details", posSettings: "register settings", discounts: "register discounts",
  grantConfig: "grant template", grantOpps: "grant library", funders: "funders", envSettings: "envelope settings", labelSettings: "label settings",
  contactTags: "contact lists", letterLogo: "letter logo", mainTeamUser: "default task assignee",
  till: "cash drawer", posSales: "register sales", drawerRefunds: "drawer refunds", backupCfg: "backup settings",
};

// Same state? Compares each key by reference (state is never mutated in place).
function sameState(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}

function listDiff(prev, next) {
  const p = Array.isArray(prev) ? prev : []; const n = Array.isArray(next) ? next : [];
  const keyOf = (r, i) => (r && typeof r === "object" && r.id != null) ? "id:" + r.id : "ix:" + i;
  const pm = new Map(p.map((r, i) => [keyOf(r, i), r])); const nm = new Map(n.map((r, i) => [keyOf(r, i), r]));
  const added = [], removed = [], changed = [];
  for (const [k, r] of nm) { if (!pm.has(k)) added.push(r); else if (pm.get(k) !== r) changed.push(r); }
  for (const [k, r] of pm) if (!nm.has(k)) removed.push(r);
  return { added, removed, changed };
}

// Words for what changed between two states.
function describeChange(prev, next) {
  if (!prev || !next) return "a change";
  const phrases = [];
  const keys = Object.keys(next).filter((k) => prev[k] !== next[k]);
  const listKeys = keys.filter((k) => KINDS[k]);
  // A delete also files the record in Recently deleted; describe the delete, not the bin.
  const main = listKeys.filter((k) => k !== "deletedBin");
  const useKeys = main.length ? main : listKeys;
  for (const k of useKeys) {
    const [one, many, nameOf] = KINDS[k];
    const { added, removed, changed } = listDiff(prev[k], next[k]);
    const say = (verb, rs) => { if (!rs.length) return; const nm = rs.length === 1 ? (nameOf(rs[0]) || "").trim() : ""; phrases.push(rs.length === 1 ? `${verb} ${one}${nm ? " " + nm : ""}` : `${verb} ${rs.length} ${many}`); };
    say("new", added); say("deleting", removed); say("edit to", changed);
    if (!added.length && !removed.length && !changed.length) phrases.push(`reordering ${many}`);
  }
  if (!phrases.length) for (const k of keys) if (SINGLE[k]) phrases.push(`change to ${SINGLE[k]}`);
  if (!phrases.length) return keys.length ? "a change" : "nothing";
  return phrases.length <= 2 ? phrases.join(" and ") : `${phrases.slice(0, 2).join(", ")} and ${phrases.length - 2} more change${phrases.length - 2 === 1 ? "" : "s"}`;
}

export { sameState, listDiff, describeChange, KINDS, SINGLE };
