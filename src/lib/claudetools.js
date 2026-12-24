// Claude connector — the tools, run inside Hestia's window (0.9.112).
//
// Claude desktop starts electron/claude/hestia-mcp.js, which passes each tool call to the
// running Hestia (electron/claude/server.js), which hands it to this file. Everything runs
// against the same live data, setters and helpers the screens use, so a change by Claude
// is saved, undoable (Ctrl+Z) and listed in Change history marked "Claude", exactly like
// one made by hand. The tool descriptions Claude sees are in electron/claude/tools.js.
//
// Limits on purpose: no email is sent (Hestia never sends email); the cash register's
// sales, drawer and close-outs are read-only (money at a till needs a person); the
// Password Vault is names only — never a password, never its notes.

import { fullName, nextMemberNo } from "./contacts.js";
import { todayISO, toISODate, money, fmtPhone } from "./format.js";
import { renewDateFor, duesForContact, isLifetime } from "./dues.js";
import { addTerm, memberSince } from "./terms.js";
import { mergeLetter } from "./letters.js";
import { extractFloatingImgs, letterBodyPlainText } from "./print.js";
import { buildCalItems } from "./calendar.js";
import { daysPast } from "./renewals.js";
import { canUndo, keyName, fieldChanges } from "./changelog.js";
import { withDuesReceipt, DONATION_FUNDS } from "./giving.js";
import { FIELDS as MERGE_FIELDS, mergeDefaults, resolveMerge, applyMerge } from "./mergecontacts.js";

// friendly name → { key in the data, what it is, id prefix, readOnly? }
const COLLECTIONS = {
  contacts: { key: "contacts", prefix: "c", about: "People and organizations (members, donors, volunteers, vendors, board). first, last (or org for an organization; type \"Organization\"), email, cell, work, landline (phone numbers), addr1, addr2, city, state, zip, level (membership level name), status (active / lapsed / blank), renews (YYYY-MM-DD), memberNo, tags [lists], notes, spouseId, family [ids] / familyOf, orgLinks [{contactId, title}], deceased, commPref (Email / Mail / Phone / \"No contact\"), emailOptOut. Use record_membership_payment to renew." },
  gifts: { key: "donations", prefix: "don", about: "Donations. amount, date (YYYY-MM-DD), contactId + contact (name), method (Cash, Check, Card…), checkNumber, fund, appealId (appeal id), note, inkind + description/value for in-kind gifts, tribute fields, receiptNo (assigned automatically), ack (true once thanked)." },
  payments: { key: "payments", prefix: "pay", about: "Money received that isn't a gift: membership dues, event fees, shop sales posted to records. amt, date, who, contact (contact id), what, type (Cash, Check…), src (dues / event / …), checkNumber, note." },
  events: { key: "events", prefix: "ev", about: "Events: name, date, time, location, capacity, ticket (price), notes, regs [{id, contactId, name, paid, attended}], waitlist." },
  tasks: { key: "tasks", prefix: "t", about: "To-dos: title, due (YYYY-MM-DD), priority (High / Medium / Low), done, assignedTo (contact id), assignedToCommittee, contactId (who it's about), description, recurrence {type: none / weekly / monthly / yearly}, reminder, completionNotes." },
  committees: { key: "committees", prefix: "cm", about: "Committees: name, description, memberIds [contact ids], chairId (contact id), meetings [{date, notes}], reminders." },
  grants: { key: "grants", prefix: "g", about: "Grant applications: funder, program, amount (asked), amountAwarded, stage (Researching, Drafting, Submitted, Awarded, Declined, Closed…), deadlines {key: date}, narrative sections, checklist, reports, deliverables, notes." },
  grant_opportunities: { key: "grantOpps", prefix: "gop", about: "Grant library: opportunities heard about — funder, program, deadline, loiDeadline, amountMin, amountMax, cycle (once / yearly / rolling), website, appLink, status (Watching / Planning to apply / Applied / Not a fit), notes." },
  funders: { key: "funders", prefix: "fd", about: "Funder records: name, contact person, email, url, notes, history." },
  boilerplate: { key: "grantBoiler", prefix: "bp", about: "Reusable text for grant applications: label, text." },
  calendar_events: { key: "calEvents", prefix: "ce", about: "Calendar entries made by hand: title, date, allDay (true / false), start and end (HH:MM, when not all day), type, repeat (none / weekly / biweekly / monthly / yearly), repeatUntil, notes. (Use get_calendar for everything on the calendar.)" },
  volunteers: { key: "volunteers", prefix: "vol", readOnly: true, about: "The volunteer roster: contacts on the Volunteer list, with their volunteer details (status, roles, skills, days, startDate, bgCheckDate…). id is the contact id. To add or change one, use contacts: tags including \"Volunteer\" and vol {status, roles [], skills [], days []…}." },
  volunteer_shifts: { key: "shifts", prefix: "sh", about: "Volunteer shifts: role, date, start, end, slots, signups [contact ids], notes." },
  volunteer_hours: { key: "volHours", prefix: "vh", about: "Logged volunteer hours: volId (contact id), date, hours, role, taskId, notes." },
  shop_items: { key: "stock", prefix: "item", about: "Shop catalog: name, price, code, stock (number on hand), cat (category), taxExempt (true = no sales tax)." },
  supplies: { key: "inventory", prefix: "inv", about: "Supplies and equipment: name, cat (category), qty, value, location, acquired (date), source, vendor, notes." },
  appeals: { key: "appeals", prefix: "ap", about: "Fundraising appeals / campaigns gifts can be credited to: name, date, cost." },
  visitor_log: { key: "visitorLog", prefix: "vl", about: "Museum visitor counts per day: date, adults, children, seniors, groupName, groupSize, notes." },
  research_requests: { key: "researchRequests", prefix: "rr", about: "Research / genealogy requests: requester, email, topic, received, status, fee, notes." },
  deposits: { key: "deposits", prefix: "dep", about: "Bank deposits: date, amount, items (which payments / gifts went in), note." },
  membership_levels: { key: "levels", prefix: "lvl", about: "Membership levels: name, dues, term (\"1 year\", \"2 years\" or \"lifetime\"), benefitValue (what members get back, in dollars), reciprocal (program name). A level's id is its name. Renaming one moves its members; a lifetime level never comes up for renewal." },
  giving_tiers: { key: "givingTiers", prefix: "tier", about: "Giving recognition tiers: name, min amount. A tier's id is its name." },
  letter_templates: { key: "letterTemplates", prefix: "lt", about: "Letter templates: name, body (may be HTML) with merge fields like {first_name}, {last_name}, {full_name}, {household_name}, {full_address}, {level}, {renews}, {dues}, {gift_amount}, {today}, {org_name}." },
  letterheads: { key: "letterheads", prefix: "lh", about: "Letterheads (header blocks for printed letters)." },
  contact_fields: { key: "customFields", prefix: "cf", about: "Custom fields on contacts: label, type, options. Values are on each contact under customData {field id: value}." },
  saved_selections: { key: "selections", prefix: "sel", about: "Saved mailing selections (named, re-runnable contact filters)." },
  mail_log: { key: "mailLog", prefix: "ml", about: "Mailings marked as sent: date, name, kind, template, stage, ids [contact ids]." },
  documents: { key: "documents", prefix: "doc", about: "Document Center entries (the files live on disk): name, folderId, tags, description, correspondent (From), docType, docDate, asn (archive number), fields {custom field id: value}, linkRef {type, id}, expiry, inbox, version, history. Add files with add_document; read their words with read_document_text." },
  document_folders: { key: "docFolders", prefix: "fold", about: "Document Center folders: name, parent (folder id or empty)." },
  document_rules: { key: "docRules", prefix: "rule", about: "Matching rules: name, how (any / all / phrase / pattern), words, set {tags, folderId, docType, correspondent}." },
  document_fields: { key: "docFields", prefix: "fld", about: "Custom document fields: name, type (text / number / date / choice / check), options." },
  document_views: { key: "docViews", prefix: "view", about: "Saved Document Center views: name, filters." },
  recently_deleted: { key: "deletedBin", prefix: "bin", readOnly: true, about: "Recently deleted contacts, gifts, payments, events and documents: kind, label, deletedAt, record. Put one back with restore_deleted." },
  sales: { key: "salesHistory", prefix: "sale", readOnly: true, about: "Completed register sales (read-only for Claude)." },
  drawer_closeouts: { key: "drawerHistory", prefix: "dc", readOnly: true, about: "Cash drawer close-outs (read-only for Claude)." },
  activity_log: { key: "activityLog", prefix: "act", readOnly: true, about: "The older activity log (read-only). Change history is in list_changes." },
};
const SETTINGS = {
  organization: { key: "orgInfo", about: "Name, address, phone, email, website, EIN, fiscal year start month, renewal stages, funds, and other organization details used on letters and receipts." },
  register: { key: "posSettings", about: "Register settings: sales tax rate, tax on by default." },
  register_discounts: { key: "discounts", about: "Discounts offered at the register." },
  grant_template: { key: "grantConfig", about: "The grant application framework: sections, checklist, deadlines." },
  envelopes: { key: "envSettings", about: "Envelope printing alignment." },
  labels: { key: "labelSettings", about: "Label sheet alignment." },
  contact_lists: { key: "contactTags", about: "The contact lists / tags people can be put on." },
  default_task_assignee: { key: "mainTeamUser", about: "Contact id new tasks are assigned to by default." },
  backups: { key: "backupCfg", about: "Automatic backups: enabled, frequency, keep, lastRun." },
};
const READ_ONLY_KEYS = new Set(["salesHistory", "drawerHistory", "activityLog", "deletedBin", "till", "posSales", "drawerRefunds"]);

// A collection's records. Volunteers are contacts tagged "Volunteer" (the separate list was folded into
// Contacts long ago and is always empty, so Claude used to be told there were none).
function rowsOf(A, col) {
  if (col.key !== "volunteers") return A[col.key] || [];
  return (A.contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && !c.deceased).map((c) => ({ id: c.id, name: fullName(c), email: c.email || "", phone: c.cell || c.work || c.landline || "", ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active" }));
}
function resolveCollection(name) {
  const n = String(name || "").trim();
  if (COLLECTIONS[n]) return { name: n, ...COLLECTIONS[n] };
  const hit = Object.entries(COLLECTIONS).find(([, c]) => c.key === n) || Object.entries(COLLECTIONS).find(([k]) => k.replace(/_/g, "") === n.toLowerCase().replace(/[\s_-]/g, ""));
  if (!hit) throw new Error(`There's no collection called "${n}". Collections: ${Object.keys(COLLECTIONS).join(", ")}.`);
  return { name: hit[0], ...hit[1] };
}
function resolveSetting(name) {
  const n = String(name || "").trim();
  if (SETTINGS[n]) return { name: n, ...SETTINGS[n] };
  const hit = Object.entries(SETTINGS).find(([, s]) => s.key === n);
  if (!hit) throw new Error(`There's no setting called "${n}". Settings: ${Object.keys(SETTINGS).join(", ")}.`);
  return { name: hit[0], ...hit[1] };
}

// Pictures and very long text are left out of what Claude is sent.
function clean(v, max = 4000, depth = 0) {
  if (typeof v === "string") {
    if (v.startsWith("data:")) return "[picture]";
    return v.length > max ? v.slice(0, max) + `… [${v.length - max} more characters]` : v;
  }
  if (Array.isArray(v)) return depth > 6 ? `[${v.length} items]` : v.slice(0, 500).map((x) => clean(x, max, depth + 1));
  if (v && typeof v === "object") { if (depth > 6) return "[…]"; const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = clean(x, max, depth + 1); return o; }
  return v;
}
const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// Contacts keep cell, work and landline numbers; "phone" (which Claude was told to use) was stored but
// shown nowhere. It goes to the cell number, written the way Hestia writes them.
function phoneToCell(o) { if ("phone" in o) { if (!o.cell) o.cell = o.phone ? String(o.phone) : o.phone; delete o.phone; } if (o.cell) o.cell = fmtPhone(o.cell); return o; }
const isoDate = (v) => (v ? toISODate(v) || String(v) : "");
const low = (v) => String(v == null ? "" : v).toLowerCase();

// Membership levels and giving tiers are often kept with only a name, no id: Claude was shown none and
// could change none (0.9.120). Their name is their id. It is only shown to Claude, never saved.
const idOf = (r) => (r && r.id != null && r.id !== "" ? String(r.id) : String((r && r.name) || ""));
function withName(colKey, r) {
  if (colKey === "contacts") return { name: fullName(r) || r.org || "", ...r };
  if (r && typeof r === "object" && (r.id == null || r.id === "") && r.name) return { id: r.name, ...r };
  return r;
}
function textOf(r) {
  const parts = [];
  const walk = (v, d) => { if (d > 3 || v == null) return; if (typeof v === "string") { if (!v.startsWith("data:")) parts.push(v); } else if (typeof v === "number") parts.push(String(v)); else if (Array.isArray(v)) v.forEach((x) => walk(x, d + 1)); else if (typeof v === "object") Object.values(v).forEach((x) => walk(x, d + 1)); };
  walk(r, 0); return parts.join(" ").toLowerCase();
}
function matches(r, where) {
  for (const [field, cond] of Object.entries(where || {})) {
    const v = r[field];
    if (cond && typeof cond === "object" && !Array.isArray(cond)) {
      if ("equals" in cond && low(v) !== low(cond.equals)) return false;
      if ("not" in cond && low(v) === low(cond.not)) return false;
      if ("contains" in cond && !(Array.isArray(v) ? v.some((x) => low(x).includes(low(cond.contains))) : low(v).includes(low(cond.contains)))) return false;
      if ("gte" in cond && !(v != null && v !== "" && (typeof cond.gte === "number" ? Number(v) >= cond.gte : String(v) >= String(cond.gte)))) return false;
      if ("lte" in cond && !(v != null && v !== "" && (typeof cond.lte === "number" ? Number(v) <= cond.lte : String(v) <= String(cond.lte)))) return false;
      if ("exists" in cond && (cond.exists ? (v == null || v === "" || (Array.isArray(v) && !v.length)) : !(v == null || v === "" || (Array.isArray(v) && !v.length)))) return false;
    } else if (Array.isArray(v)) {
      if (!v.some((x) => low(x) === low(cond))) return false;
    } else if (typeof cond === "boolean") {
      if (!!v !== cond) return false;
    } else if (low(v) !== low(cond)) return false;
  }
  return true;
}

// ── contact deletion, the same way the Contacts page does it ──
function deleteContact(A, c) {
  const nm = fullName(c) || c.org || "";
  A.binPut({ kind: "contact", label: nm, record: c, related: {
    volHours: (A.volHours || []).filter((h) => h.volId === c.id),
    shiftIds: (A.shifts || []).filter((sh) => (sh.signups || []).includes(c.id)).map((sh) => sh.id),
    eventRegs: (A.events || []).flatMap((ev) => (ev.regs || []).filter((r) => r.contactId === c.id).map((reg) => ({ eventId: ev.id, reg }))),
    spouseOf: c.spouseId || ((A.contacts || []).find((x) => x.spouseId === c.id) || {}).id || null,
    familyOf: (A.contacts || []).filter((x) => (x.family || []).includes(c.id)).map((x) => x.id),
    orgLinkOf: (A.contacts || []).flatMap((x) => (x.orgLinks || []).filter((l) => l.contactId === c.id).map((link) => ({ personId: x.id, link }))),
  } });
  A.S.contacts((prev) => prev.filter((x) => x.id !== c.id)
    .map((x) => (x.spouseId === c.id ? (() => { const y = { ...x }; delete y.spouseId; return y; })() : x))
    .map((x) => ((x.orgLink && x.orgLink.contactId === c.id) || (x.orgLinks || []).some((l) => l.contactId === c.id) ? { ...x, orgLink: x.orgLink && x.orgLink.contactId === c.id ? undefined : x.orgLink, orgLinks: (x.orgLinks || []).filter((l) => l.contactId !== c.id) } : x))
    .map((x) => ((x.family || []).includes(c.id) ? { ...x, family: x.family.filter((fid) => fid !== c.id) } : x))
    .map((x) => (x.familyOf === c.id ? (() => { const y = { ...x, level: "", status: "", renews: "" }; delete y.familyOf; return y; })() : x)));
  A.S.volHours((prev) => (prev || []).filter((h) => h.volId !== c.id));
  A.S.shifts((prev) => (prev || []).map((sh) => ((sh.signups || []).includes(c.id) ? { ...sh, signups: sh.signups.filter((id) => id !== c.id) } : sh)));
  A.S.events((prev) => (prev || []).map((ev) => ((ev.regs || []).some((r) => r.contactId === c.id) ? { ...ev, regs: ev.regs.filter((r) => r.contactId !== c.id) } : ev)));
}

function findIn(A, col, id) {
  const list = rowsOf(A, col);
  const r = list.find((x) => x && x.id != null && String(x.id) === String(id)) || list.find((x) => x && idOf(x) === String(id)) || (col.key === "levels" || col.key === "givingTiers" ? list.find((x) => x && low(x.name) === low(id)) : undefined);
  if (!r) throw new Error(`No ${col.name.replace(/_/g, " ")} record with id "${id}". Use list_records to find the id.`);
  return r;
}
function contactRef(A, id) {
  if (!id) return null;
  const c = (A.contacts || []).find((x) => String(x.id) === String(id));
  if (!c) throw new Error(`No contact with id "${id}".`);
  return c;
}

// ── read tools ──
function overview(A) {
  const today = todayISO(); const in30 = todayISO(new Date(Date.now() + 30 * 864e5));
  const contacts = A.contacts || [];
  const members = contacts.filter((c) => c.level && !c.deceased);
  const payers = members.filter((c) => !c.familyOf && !isLifetime(c, A.levels));
  const year = today.slice(0, 4);
  const ytdGifts = (A.donations || []).filter((d) => String(d.date || "").startsWith(year));
  const counts = {}; for (const [n, c] of Object.entries(COLLECTIONS)) counts[n] = rowsOf(A, c).length;
  return {
    organization: clean({ name: (A.orgInfo || {}).name, city: (A.orgInfo || {}).city, state: (A.orgInfo || {}).state }),
    today, hestiaVersion: A.version || "", readOnly: !!A.readOnly,
    counts,
    membership: { // renewals: lifetime members don't renew, and covered family members renew with the one who pays
      active: members.filter((c) => c.status === "active" || isLifetime(c)).length, // as the Dashboard counts them
      renewingWithin30Days: payers.filter((c) => c.renews && c.renews >= today && c.renews <= in30).length,
      pastRenewalDate: payers.filter((c) => c.renews && c.renews < today && c.status !== "lapsed").length,
      lapsed: members.filter((c) => c.status === "lapsed" && !isLifetime(c, A.levels)).length,
    },
    giving: { thisYear: money(ytdGifts.reduce((s, d) => s + (Number(d.amount) || 0), 0)), giftsThisYear: ytdGifts.length },
    upcomingEvents: (A.events || []).filter((e) => e.date && e.date >= today).sort((a, b) => String(a.date).localeCompare(b.date)).slice(0, 5).map((e) => ({ id: e.id, name: e.name, date: e.date, registered: (e.regs || []).reduce((s, r) => s + (Number(r.count) || 1), 0) })),
    openTasks: (A.tasks || []).filter((t) => !t.done).length,
    documentsInInbox: (A.documents || []).filter((d) => d.inbox).length,
    collections: Object.fromEntries(Object.entries(COLLECTIONS).map(([n, c]) => [n, c.about + (c.readOnly ? " [read-only]" : "")])),
    settings: Object.fromEntries(Object.entries(SETTINGS).map(([n, s]) => [n, s.about])),
    notes: "Every change you make is saved at once, can be undone (undo_change), and is listed in Hestia's Change history marked Claude. Hestia never sends email; letters and mailings are printed or handed to the desktop email program by a person (use show_in_hestia to open the right page).",
  };
}

function describe(A, { collection }) {
  const col = resolveCollection(collection);
  const list = rowsOf(A, col);
  const fields = {};
  for (const r of list.slice(0, 2000)) for (const [k, v] of Object.entries(r || {})) {
    if (v === undefined || v === null || v === "") continue;
    const f = fields[k] || (fields[k] = { count: 0, example: undefined, type: Array.isArray(v) ? "list" : typeof v });
    f.count++; if (f.example === undefined) f.example = clean(v, 80);
  }
  return { collection: col.name, about: col.about, records: list.length, readOnly: !!col.readOnly || READ_ONLY_KEYS.has(col.key), fields };
}

function listRecords(A, { collection, search, where, sort, descending, limit, offset, fields }) {
  const col = resolveCollection(collection);
  let list = rowsOf(A, col).filter(Boolean);
  if (search) { const words = low(search).split(/\s+/).filter(Boolean); list = list.filter((r) => { const t = textOf(withName(col.key, r)); return words.every((w) => t.includes(w)); }); }
  if (where) list = list.filter((r) => matches(withName(col.key, r), where));
  if (sort) { const s = String(sort); list = [...list].sort((a, b) => { const x = withName(col.key, a)[s]; const y = withName(col.key, b)[s]; if (x == null || x === "") return 1; if (y == null || y === "") return -1; return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); }); if (descending) list.reverse(); }
  const total = list.length; const off = Math.max(0, Number(offset) || 0); const lim = Math.min(200, Math.max(1, Number(limit) || 25));
  let page = list.slice(off, off + lim).map((r) => withName(col.key, r));
  if (Array.isArray(fields) && fields.length) page = page.map((r) => Object.fromEntries(["id", ...fields].filter((k) => k in r).map((k) => [k, r[k]])));
  return { collection: col.name, total, offset: off, returned: page.length, records: clean(page, 600), ...(off + page.length < total ? { more: `${total - off - page.length} more — use offset ${off + page.length}` } : {}) };
}

function getRecord(A, { collection, id }) {
  const col = resolveCollection(collection);
  const r = findIn(A, col, id);
  const out = { collection: col.name, record: clean(withName(col.key, r), 20000) };
  if (col.key === "contacts") {
    const mine = (d) => d.contactId === r.id;
    out.related = clean({
      gifts: (A.donations || []).filter(mine).map((d) => ({ id: d.id, date: d.date, amount: d.amount, method: d.method, fund: d.fund, appeal: d.appealId || d.appeal, receiptNo: d.receiptNo })),
      payments: (A.payments || []).filter((p) => p.contact === r.id).map((p) => ({ id: p.id, date: p.date, amt: p.amt, what: p.what, type: p.type })),
      membership: r.level ? { level: r.level, status: r.status, renews: r.renews, duesOwed: duesForContact(r, A.levels), daysPastRenewal: r.renews ? daysPast(r.renews, todayISO()) : null } : null,
      family: (A.contacts || []).filter((x) => (r.family || []).includes(x.id) || x.id === r.familyOf).map((x) => ({ id: x.id, name: fullName(x) })),
      tasks: (A.tasks || []).filter((t) => t.assignedTo === r.id || t.contactId === r.id).map((t) => ({ id: t.id, title: t.title, due: t.due, done: t.done })),
      events: (A.events || []).filter((e) => (e.regs || []).some((g) => g.contactId === r.id)).map((e) => ({ id: e.id, name: e.name, date: e.date })),
      documents: (A.documents || []).filter((d) => d.linkRef && d.linkRef.type === "contact" && d.linkRef.id === r.id).map((d) => ({ id: d.id, name: d.name })),
      volunteerHours: (A.volHours || []).filter((h) => h.volId === r.id).reduce((s, h) => s + (Number(h.hours) || 0), 0),
      mailings: (A.mailLog || []).filter((m) => (m.ids || []).includes(r.id)).map((m) => ({ date: m.date, name: m.name })),
    });
  }
  return out;
}

function getSettings(A, { name }) {
  if (!name) return Object.fromEntries(Object.entries(SETTINGS).map(([n, s]) => [n, clean(A[s.key])]));
  const s = resolveSetting(name); return { setting: s.name, about: s.about, value: clean(A[s.key], 20000) };
}

function listChanges(A, { by, search, limit }) {
  let list = A.changeLog || [];
  if (by) list = list.filter((e) => (low(by) === "claude" ? e.by === "Claude" : e.by !== "Claude"));
  if (search) { const q = low(search); list = list.filter((e) => low(`${e.label} ${e.note || ""} ${e.changes.map((c) => c.name || "").join(" ")}`).includes(q)); }
  return { changes: list.slice(0, Math.min(100, Number(limit) || 20)).map((e) => ({ id: e.id, at: e.at, by: e.by, label: e.label, note: e.note, undone: !!e.undone, canUndo: canUndo(e), touched: e.changes.slice(0, 10).map((c) => ({ what: keyName(c.key), name: c.name, kind: c.outside ? c.kind : c.big ? c.kind : c.whole ? "changed" : c.before == null ? "added" : c.after == null ? "deleted" : "edited", fields: c.before && c.after && !c.whole ? fieldChanges(c.before, c.after).map((f) => f.field) : undefined })) })) };
}

function calendar(A, { from, to }) {
  const f = isoDate(from) || todayISO(); const t = isoDate(to) || todayISO(new Date(Date.now() + 30 * 864e5));
  const day = (iso, end) => { const [y, m, d] = iso.split("-").map(Number); return end ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d); };
  const items = buildCalItems(day(f), day(t, true), { calEvents: A.calEvents, events: A.events, grants: A.grants, contacts: A.contacts, grantDeadlines: (A.grantConfig || {}).deadlines, tasks: A.tasks, grantOpps: A.grantOpps, committees: A.committees }) || [];
  return { from: f, to: t, items: clean(items.map((i) => ({ date: typeof i.date === "string" ? i.date.slice(0, 10) : todayISO(i.date), time: i.time || "", title: i.title || i.label, kind: i.source, ...(i.refId ? { recordId: i.refId } : {}), ...(i.notes ? { notes: i.notes } : {}) }))) };
}

function renewals(A, { within_days, include_past }) {
  const today = todayISO(); const until = todayISO(new Date(Date.now() + (Number(within_days) || 30) * 864e5));
  const list = (A.contacts || []).filter((c) => c.level && !c.familyOf && !c.deceased && !isLifetime(c, A.levels) && c.renews && (c.renews >= today ? c.renews <= until : include_past !== false && c.status !== "lapsed"));
  return { today, members: list.sort((a, b) => String(a.renews).localeCompare(b.renews)).map((c) => ({ id: c.id, name: fullName(c), level: c.level, renews: c.renews, status: c.status, daysPast: c.renews < today ? daysPast(c.renews, today) : 0, dues: duesForContact(c, A.levels), email: c.email || "", hasAddress: !!c.addr1 })) };
}

function givingSummary(A, { from, to, group_by }) {
  const f = isoDate(from) || todayISO().slice(0, 4) + "-01-01"; const t = isoDate(to) || todayISO();
  const gifts = (A.donations || []).filter((d) => d.date && d.date >= f && d.date <= t);
  const by = group_by || "month";
  const keyOf = (d) => by === "donor" ? (d.contact || "(no name)") : by === "appeal" ? (((A.appeals || []).find((a) => a.id === (d.appealId || d.appeal)) || {}).name || d.appealId || d.appeal || "(none)") : by === "fund" ? (d.fund || "(none)") : by === "method" ? (d.method || "(none)") : String(d.date).slice(0, 7);
  const groups = {};
  for (const d of gifts) { const k = keyOf(d); const g = groups[k] || (groups[k] = { total: 0, gifts: 0 }); g.total += Number(d.amount) || 0; g.gifts++; }
  return { from: f, to: t, groupedBy: by, total: gifts.reduce((s, d) => s + (Number(d.amount) || 0), 0), gifts: gifts.length, groups: Object.entries(groups).sort((a, b) => b[1].total - a[1].total).map(([k, g]) => ({ [by]: k, total: Math.round(g.total * 100) / 100, gifts: g.gifts })) };
}

function fillLetter(A, { template, contactId }) {
  const list = A.letterTemplates || [];
  const tp = list.find((x) => x.id === template) || list.find((x) => low(x.name) === low(template)) || list.find((x) => low(x.name).includes(low(template)));
  if (!tp) throw new Error(`No letter template "${template}". Templates: ${list.map((x) => x.name).join(", ")}.`);
  const c = contactRef(A, contactId);
  // as an emailed letter reads: each line on its own, every field filled, no picture data
  return { template: tp.name, contact: fullName(c), text: letterBodyPlainText(mergeLetter(extractFloatingImgs(tp.body || "").html, c, { orgInfo: A.orgInfo || {}, levels: A.levels, contacts: A.contacts, customFields: A.customFields || [], donations: A.donations || [] })) };
}

// ── write tools ──
function prepNew(col, record, A) {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("record must be an object of fields.");
  const r = { ...record };
  if (col.key === "contacts") phoneToCell(r);
  if (col.key === "contacts") delete r.name; // computed for contacts (it used to go from every record: an event Claude added had no name); real names are first / last / org
  if (col.key === "contacts") { if (record.name && !r.first && !r.last && !r.org) { const parts = String(record.name).trim().split(/\s+/); r.last = parts.pop(); r.first = parts.join(" "); } if (!r.first && !r.last && !r.org) throw new Error("A contact needs first and last (or org for an organization)."); }
  if (col.key === "contacts") for (const [k, v] of Object.entries({ type: r.org ? "Organization" : "Individual", tags: [], family: [], level: "", status: "", joined: r.level ? todayISO() : "", commPref: "Email", emailOptOut: false })) if (r[k] === undefined || r[k] === null) r[k] = v; // what the New contact form fills in; without a type the page said "undefined"
  if (col.key === "documents") throw new Error("Add a document with add_document (it needs the file).");
  for (const k of ["date", "renews", "due", "docDate", "deadline", "expiry"]) if (r[k]) r[k] = isoDate(r[k]);
  if (col.key === "donations") { r.amount = Number(r.amount); if (!(r.amount > 0)) throw new Error("A gift needs an amount above 0."); if (!r.date) r.date = todayISO(); if (r.contactId) r.contact = fullName(contactRef(A, r.contactId)); }
  if (col.key === "payments") { r.amt = Number(r.amt != null ? r.amt : r.amount); delete r.amount; if (!(r.amt > 0)) throw new Error("A payment needs amt above 0."); if (r.contact) r.who = r.who || fullName(contactRef(A, r.contact)); }
  if (!r.id) r.id = newId(col.prefix);
  else if ((A[col.key] || []).some((x) => String(x.id) === String(r.id))) throw new Error(`A record with id "${r.id}" already exists.`);
  return r;
}

// ── field types (0.9.114) ──
// Claude's writes used to be stored exactly as sent, so text where Hestia keeps a list (tags:
// "Board") or a number (amount: "fifty") was saved, broke the screen that showed it, and Claude
// was told it had worked. Known fields are now checked and tidied before anything is saved:
// numbers given as text ("25.00", "$1,200") become numbers, "true"/"false" become yes/no, and
// anything that can't be made the right kind is refused with a message saying what's expected.
const LIST_FIELDS = new Set(["tags", "family", "memberIds", "regs", "waitlist", "signups", "committeeIds", "volunteerIds", "ids", "meetings", "reminders", "terms", "orgLinks", "pledges", "grantIds", "reports", "deliverables", "history", "commLog", "options", "items"]);
const NUMBER_FIELDS = new Set(["amount", "amt", "dues", "price", "stock", "capacity", "ticket", "hours", "adults", "children", "seniors", "groupSize", "amountAwarded", "amountMin", "amountMax", "fit", "goal", "min", "value", "quidValue", "fee", "total", "writtenOff", "asn", "rating", "paid", "taxRate", "qty", "slots", "benefitValue"]);
const YES_NO_FIELDS = new Set(["done", "deceased", "ack", "inkind", "anonymous", "emailOptOut", "taxable", "taxExempt", "inbox", "attended", "addressBad", "cardDue", "recurring"]);
const TEXT_FIELDS = new Set(["first", "last", "org", "name", "title", "email", "altEmail", "cell", "work", "landline", "addr1", "addr2", "city", "state", "zip", "level", "status", "notes", "note", "description", "fund", "method", "contact", "who", "what", "type", "location", "time", "funder", "program", "stage", "priority", "assignedTo", "contactId", "chairId", "appealId", "commPref", "prefix", "suffix", "preferred", "memberNo", "receiptNo", "checkNumber", "sku", "category", "body", "label", "text"]);
function checkField(k, v, where) {
  if (v === null || v === undefined) return v;
  if (LIST_FIELDS.has(k)) {
    if (Array.isArray(v)) return v;
    if (k === "tags" && typeof v === "string") return v.split(/\s*,\s*/).map((t) => t.trim()).filter(Boolean); // "Board, Donor" → ["Board", "Donor"]
    throw new Error(`${where}${k} must be a list (an array), not ${typeof v === "object" ? "an object" : JSON.stringify(v)}.`);
  }
  if (NUMBER_FIELDS.has(k)) {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/[$,\s]/g, "")) : NaN;
    if (!isFinite(n)) throw new Error(`${where}${k} must be a number, not ${JSON.stringify(v)}.`);
    return n;
  }
  if (YES_NO_FIELDS.has(k)) {
    if (typeof v === "boolean") return v;
    if (v === "true" || v === "yes" || v === 1) return true;
    if (v === "false" || v === "no" || v === 0) return false;
    throw new Error(`${where}${k} must be true or false, not ${JSON.stringify(v)}.`);
  }
  if (TEXT_FIELDS.has(k)) {
    if (typeof v === "string") return v;
    if (typeof v === "number" && k !== "name") return String(v);
    throw new Error(`${where}${k} must be text, not ${typeof v === "object" ? (Array.isArray(v) ? "a list" : "an object") : JSON.stringify(v)}.`);
  }
  return v;
}
function checkFields(obj, where) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) out[k] = checkField(k, v, where);
  return out;
}

function refuseReadOnly(col) {
  if (col.key === "volunteers") throw new Error("Volunteers are contacts on the Volunteer list. Use the contacts collection: tags including \"Volunteer\", and vol {status, roles, skills…} for the details.");
  if (col.readOnly || READ_ONLY_KEYS.has(col.key)) throw new Error(`${col.name} is read-only for Claude.`);
}
const MAX_MANY = 500;
const DATE_FIELDS = new Set(["date", "renews", "due", "docDate", "deadline", "expiry"]);
const labelOf = (col, r) => (col.key === "contacts" ? fullName(r) || r.org || "" : String(r.name || r.title || r.contact || r.who || r.what || r.label || r.funder || r.requester || ""));
const changedFields = (was, next) => fieldChanges(was, next).map((f) => ({ field: f.field, from: clean(f.before, 200), to: clean(f.after, 200) }));
// a level's term, as Settings offers it; anything else would quietly count as one year
function termOf(v) {
  const t = low(v).trim();
  if (/^life(time)?$/.test(t)) return "lifetime";
  if (/^(1|one)( year| yr)?$|^(a year|annual(ly)?|year(ly)?|12 months)$/.test(t)) return "1 year";
  if (/^(2|two)( years?| yrs?)?$|^24 months$/.test(t)) return "2 years";
  throw new Error(`term must be "1 year", "2 years" or "lifetime", not ${JSON.stringify(v)}.`);
}
// what a level's new term means for the people on it, so Claude can say so
function levelEffect(A, was, next) {
  if (String(was.term || "1 year") === String(next.term || "1 year")) return {};
  const on = (A.contacts || []).filter((c) => c.level === was.name && !c.deceased);
  const undated = on.filter((c) => c.status === "active" && !c.familyOf && !c.renews).length;
  return { members: on.length, note: next.term === "lifetime" ? "Members at this level no longer come up for renewal." : `Members at this level come up for renewal now.${undated ? ` ${undated} active one${undated === 1 ? " has" : "s have"} no renewal date yet.` : ""}` };
}
function checkChanges(col, changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length) throw new Error("changes must be an object of fields to set (null removes a field).");
  const set = checkFields(changes, "");
  if (col.key === "contacts") phoneToCell(set);
  if (col.key === "levels" && "term" in set) set.term = termOf(set.term);
  return set;
}
// the record as it will be; nothing is saved here
function nextRecord(A, col, was, set) {
  const next = { ...was };
  for (const [k, v] of Object.entries(set)) { if (k === "id" || (k === "name" && col.key === "contacts")) continue; if (v === null) delete next[k]; else next[k] = DATE_FIELDS.has(k) && v ? isoDate(v) : v; }
  if (col.key === "contacts" && next.level && !was.level && !("joined" in set)) next.joined = memberSince(was, todayISO()); // the day they joined, as in the edit form
  if (col.key === "donations" && "contactId" in set && next.contactId) next.contact = fullName(contactRef(A, next.contactId));
  if ((col.key === "levels" || col.key === "givingTiers") && next.name !== was.name) {
    const what = col.key === "levels" ? "level" : "tier";
    next.name = String(next.name || "").trim();
    if (!next.name) throw new Error(col.key === "levels" ? "A membership level needs a name." : "A giving tier needs a name.");
    if ((A[col.key] || []).some((l) => l !== was && l.name === next.name)) throw new Error(`There is already a ${what} named "${next.name}".`);
  }
  return next;
}
function saveNext(A, col, was, next) {
  // members carry their level by name: a rename takes them along, as in Settings (they were left on a level that no longer existed, with $0 dues)
  if (col.key === "levels" && next.name !== was.name) A.S.contacts((prev) => (prev || []).map((c) => (c.level === was.name ? { ...c, level: next.name } : c)));
  if (col.key === "contacts") { A.saveContact(next); addLists(A, next.tags, was.tags); }
  else A.S[col.key]((prev) => (prev || []).map((x) => (idOf(x) === idOf(was) ? next : x)));
}
// a list Claude puts someone on joins Contacts' lists, as it does when typed on their page
function addLists(A, tags, before) {
  const fresh = (tags || []).filter((t) => t && !(before || []).includes(t));
  if (fresh.length && A.S.contactTags) A.S.contactTags((prev) => { const out = [...(prev || [])]; fresh.forEach((t) => { if (!out.some((x) => low(x) === low(t))) out.push(t); }); return out.length === (prev || []).length ? prev : out; });
}
function readyNew(A, col, record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("record must be an object of fields.");
  const r = prepNew(col, checkFields(record, ""), A);
  if (col.key === "levels" || col.key === "givingTiers") {
    r.name = String(r.name || "").trim();
    if (!r.name) throw new Error(col.key === "levels" ? "A membership level needs a name." : "A giving tier needs a name.");
    if ((A[col.key] || []).some((l) => low(l.name) === low(r.name))) throw new Error(`There is already one named "${r.name}".`);
    if (col.key === "levels") r.term = termOf(r.term || "1 year");
  }
  return r;
}
function saveNew(A, col, r) {
  if (col.key === "contacts") { A.saveContact(r); addLists(A, r.tags); }
  else if (col.key === "donations") A.addDonation(r);
  else if (col.key === "payments") A.addPayment(r);
  else A.S[col.key]((prev) => [...(prev || []), r]);
}
const WRITES = {
  create_record(A, { collection, record }) {
    const col = resolveCollection(collection);
    refuseReadOnly(col);
    const r = readyNew(A, col, record);
    saveNew(A, col, r);
    return { created: col.name, id: idOf(r), record: clean(withName(col.key, r)), ...(col.key === "donations" ? { note: "A receipt number is assigned automatically." } : {}) };
  },
  update_record(A, { collection, id, changes }) {
    const col = resolveCollection(collection);
    refuseReadOnly(col);
    const was = findIn(A, col, id);
    const next = nextRecord(A, col, was, checkChanges(col, changes));
    saveNext(A, col, was, next);
    return { updated: col.name, id: idOf(next), changed: changedFields(was, next), ...(col.key === "levels" ? levelEffect(A, was, next) : {}) };
  },
  // the same change on many records, as one step (0.9.120): everything is checked before anything is saved
  update_many(A, { collection, ids, where, changes, dry_run }) {
    const col = resolveCollection(collection);
    refuseReadOnly(col);
    const set = checkChanges(col, changes);
    const hasIds = Array.isArray(ids) && ids.length > 0; const hasWhere = where && typeof where === "object" && Object.keys(where).length > 0;
    if (hasIds === !!hasWhere) throw new Error("Give ids (a list) or where (filters, as in list_records): one of them, not both.");
    if ((col.key === "levels" || col.key === "givingTiers") && "name" in set) throw new Error("Rename one at a time with update_record.");
    const list = hasIds ? [...new Set(ids.map(String))].map((id) => findIn(A, col, id)) : rowsOf(A, col).filter((r) => r && matches(withName(col.key, r), where));
    if (!list.length) throw new Error("No records match, so nothing was changed.");
    if (list.length > MAX_MANY) throw new Error(`That is ${list.length} records; the most in one go is ${MAX_MANY}. Narrow it down.`);
    const pairs = list.map((was) => [was, nextRecord(A, col, was, set)]).filter(([was, next]) => fieldChanges(was, next).length);
    const shown = pairs.slice(0, 200).map(([was, next]) => ({ id: idOf(next), name: labelOf(col, next), changed: changedFields(was, next) }));
    const more = pairs.length > shown.length ? { more: pairs.length - shown.length } : {};
    if (dry_run) return { wouldChange: pairs.length, alreadySo: list.length - pairs.length, records: shown, ...more, note: "Nothing was changed. Call again without dry_run to do it." };
    for (const [was, next] of pairs) saveNext(A, col, was, next);
    return { updated: col.name, count: pairs.length, alreadySo: list.length - pairs.length, records: shown, ...more, note: "One step: undo_change puts them all back." };
  },
  create_many(A, { collection, records }) {
    const col = resolveCollection(collection);
    refuseReadOnly(col);
    if (!Array.isArray(records) || !records.length) throw new Error("records must be a list of records.");
    if (records.length > MAX_MANY) throw new Error(`The most in one go is ${MAX_MANY}.`);
    const used = new Set();
    const ready = records.map((rec, i) => {
      try { const r = readyNew(A, col, rec); const key = low(idOf(r)); if (used.has(key)) throw new Error(`"${idOf(r)}" is in the list twice.`); used.add(key); return r; }
      catch (err) { throw new Error(`Record ${i + 1}: ${err.message} Nothing was added.`); }
    });
    ready.forEach((r) => saveNew(A, col, r));
    return { created: col.name, count: ready.length, records: ready.map((r) => ({ id: idOf(r), name: labelOf(col, r) })), note: "One step: undo_change removes them all." };
  },
  // two records for one person: the same merge as Contacts, Clean up contacts
  merge_contacts(A, { keepId, removeId, fields }) {
    const keep = contactRef(A, keepId); const other = contactRef(A, removeId);
    if (!keep || !other) throw new Error("Give keepId and removeId.");
    if (keep.id === other.id) throw new Error("keepId and removeId are the same contact.");
    const vals = mergeDefaults(keep, other); const pick = checkFields(fields || {}, "");
    for (const k of Object.keys(pick)) if (!MERGE_FIELDS.some((f) => f.k === k)) throw new Error(`"${k}" can't be chosen in a merge. Fields: ${MERGE_FIELDS.map((f) => f.k).join(", ")}.`);
    // nothing a person typed is dropped without being asked: both notes are kept, and a second email address
    if (keep.notes && other.notes && !String(keep.notes).includes(String(other.notes).trim())) vals.notes = `${keep.notes}\n\n${other.notes}`;
    if (!vals.altEmail && other.email && low(other.email) !== low(vals.email)) vals.altEmail = other.email;
    for (const [k, v] of Object.entries(pick)) vals[k] = k === "renews" || k === "joined" ? isoDate(v) : v == null ? "" : v;
    const resolved = resolveMerge(keep, other, vals);
    const notKept = MERGE_FIELDS.filter((f) => f.k !== "notes" && f.k !== "type" && other[f.k] && low(other[f.k]) !== low(resolved[f.k]) && !(f.k === "email" && low(resolved.altEmail) === low(other.email))).map((f) => ({ field: f.k, kept: clean(resolved[f.k], 200), dropped: clean(other[f.k], 200) }));
    applyMerge({ contacts: A.contacts || [], donations: A.donations || [], S: A.S }, resolved, keep.id, other.id);
    return { kept: { id: keep.id, name: fullName(resolved) }, removed: fullName(other) || other.org || "", notKept, note: "Their gifts, payments, hours, sign-ups, tasks and links are on the kept record now. undo_change puts both back." };
  },
  // rename or remove a contact list or a fund everywhere it is used
  change_list(A, { kind, from, to, remove }) {
    const old = String(from || "").trim(); const name = String(to || "").trim();
    if (!old) throw new Error("Give from: the name it has now.");
    if (!!remove === !!name) throw new Error("Give to (the new name) or remove: true.");
    if (kind === "contact_list") {
      const lists = A.contactTags || []; const has = (c) => (c.tags || []).includes(old);
      const n = (A.contacts || []).filter(has).length;
      if (!lists.includes(old) && !n) throw new Error(`There's no list called "${old}". Lists: ${lists.join(", ")}.`);
      if (low(old) === "volunteer") throw new Error("The Volunteers page is built on the Volunteer list, so it keeps its name.");
      const uses = (A.selections || []).filter((x) => x && x.list === old);
      if (remove) {
        A.S.contactTags((prev) => (prev || []).filter((t) => t !== old));
        A.S.contacts((prev) => (prev || []).map((c) => (has(c) ? { ...c, tags: c.tags.filter((t) => t !== old) } : c)));
        return { removed: old, contactsTakenOff: n, ...(uses.length ? { note: `These saved selections use it and will match nobody until changed: ${uses.map((x) => x.name).join(", ")}.` } : {}) };
      }
      if (lists.some((t) => t !== old && low(t) === low(name))) throw new Error(`There is already a list called "${name}".`);
      A.S.contactTags((prev) => ((prev || []).includes(old) ? prev.map((t) => (t === old ? name : t)) : [...(prev || []), name]));
      A.S.contacts((prev) => (prev || []).map((c) => (has(c) ? { ...c, tags: Array.from(new Set(c.tags.map((t) => (t === old ? name : t)))) } : c)));
      if (uses.length) A.S.selections((prev) => (prev || []).map((x) => (x && x.list === old ? { ...x, list: name } : x)));
      return { renamed: old, to: name, contacts: n, savedSelections: uses.length };
    }
    if (kind === "fund") {
      const o = A.orgInfo || {}; const used = (A.donations || []).map((d) => d.fund).filter(Boolean);
      const funds = Array.isArray(o.funds) && o.funds.length ? o.funds : Array.from(new Set([...DONATION_FUNDS, ...used])).map((f) => ({ name: f, code: "" }));
      if (!funds.some((f) => f.name === old)) throw new Error(`There's no fund called "${old}". Funds: ${funds.map((f) => f.name).join(", ")}.`);
      const n = used.filter((f) => f === old).length;
      if (remove) { A.S.orgInfo((prev) => ({ ...prev, funds: funds.filter((f) => f.name !== old) })); return { removed: old, note: n ? `Its ${n} gift${n === 1 ? " keeps" : "s keep"} the fund name.` : undefined }; }
      if (funds.some((f) => f.name !== old && low(f.name) === low(name))) throw new Error(`There is already a fund called "${name}".`);
      A.S.orgInfo((prev) => ({ ...prev, funds: funds.map((f) => (f.name === old ? { ...f, name } : f)) }));
      if (n) A.S.donations((prev) => (prev || []).map((d) => (d.fund === old ? { ...d, fund: name } : d)));
      return { renamed: old, to: name, gifts: n };
    }
    throw new Error("kind must be contact_list or fund.");
  },
  delete_record(A, { collection, id }) {
    const col = resolveCollection(collection);
    refuseReadOnly(col);
    const r = findIn(A, col, id);
    if (col.key === "levels") { const n = (A.contacts || []).filter((c) => c.level === r.name).length; if (n) throw new Error(`${n} member${n === 1 ? " is" : "s are"} on "${r.name}". Move them to another level first (update_many on contacts).`); }
    const binKinds = { contacts: "contact", donations: "donation", payments: "payment", events: "event", documents: "document" };
    if (col.key === "contacts") deleteContact(A, r);
    else {
      if (binKinds[col.key]) A.binPut({ kind: binKinds[col.key], label: col.key === "donations" ? `${money(r.amount)}${r.contact ? " from " + r.contact : ""}` : col.key === "payments" ? `${money(r.amt)}${r.what ? " (" + r.what + ")" : ""}` : r.name || r.title || "", record: r });
      A.S[col.key]((prev) => (prev || []).filter((x) => idOf(x) !== idOf(r)));
    }
    return { deleted: col.name, id, where: binKinds[col.key] ? "Moved to Recently deleted (restore_deleted puts it back)." : "Removed (undo_change puts it back)." };
  },
  restore_deleted(A, { id }) {
    const r = A.binRestore(id);
    if (!r || !r.ok) throw new Error((r && r.msg) || "Couldn't restore that.");
    return { restored: id };
  },
  update_setting(A, { name, value, changes }) {
    const s = resolveSetting(name);
    // Backups stay with the person at the computer (0.9.114): Claude can read them and run one
    // (backup_now), but not switch them off or send them to another folder.
    if (s.key === "backupCfg") throw new Error("Backup settings can only be changed in Hestia (Settings, Backup & Restore). Claude can run a backup with backup_now.");
    const cur = A[s.key];
    let next;
    if (changes && typeof changes === "object" && cur && typeof cur === "object" && !Array.isArray(cur)) { next = { ...cur }; for (const [k, v] of Object.entries(checkFields(changes, s.name + ": "))) { if (v === null) delete next[k]; else next[k] = v; } }
    else if (value !== undefined) next = value;
    else throw new Error("Give value (the whole new setting) or changes (fields to change).");
    // the whole setting must be the same kind of thing Hestia keeps there
    const kind = (x) => (Array.isArray(x) ? "list" : x === null ? "nothing" : typeof x === "object" ? "object" : typeof x);
    const want = s.key === "mainTeamUser" ? "string" : kind(cur) === "nothing" || kind(cur) === "undefined" ? kind(next) : kind(cur);
    if (kind(next) !== want) throw new Error(`${s.name} must be ${want === "list" ? "a list" : want === "object" ? "an object of fields" : want === "string" ? "text" : want}, not ${kind(next) === "string" ? JSON.stringify(next) : kind(next)}.`);
    if (s.key === "contactTags" && next.some((t) => typeof t !== "string" || !t.trim())) throw new Error("contact_lists must be a list of names.");
    if (s.key === "mainTeamUser" && next && !(A.contacts || []).some((c) => c.id === next)) throw new Error(`No contact has id "${next}".`);
    if (want === "object" && value !== undefined && !changes) next = checkFields(next, s.name + ": ");
    A.S[s.key](() => next);
    return { updated: s.name, value: clean(next) };
  },
  record_membership_payment(A, { contactId, amount, date, method, level, renews, checkNumber, note }) {
    const c = contactRef(A, contactId);
    const lvl = level || c.level;
    if (!lvl) throw new Error(`${fullName(c)} has no membership level; give level.`);
    if (!(A.levels || []).some((l) => l.name === lvl)) throw new Error(`"${lvl}" isn't a membership level. Levels: ${(A.levels || []).map((l) => l.name).join(", ")}.`);
    // the family's next save puts its level and renewal date back over a covered person's own (Record membership asks first)
    const primary = c.familyOf && (A.contacts || []).find((x) => x.id === c.familyOf);
    if (primary) throw new Error(`${fullName(c)} is covered by ${fullName(primary)}'s family membership. Record it for ${fullName(primary)}, or have the person record a membership of their own in Hestia (Membership, Record membership).`);
    const base = { ...c, level: lvl };
    const amt = amount != null ? Number(amount) : duesForContact(base, A.levels);
    if (!(amt > 0)) throw new Error("Give the amount paid.");
    const paid = isoDate(date) || todayISO();
    // counted from the day it was paid, as the Renew button does (0.9.114; it used to count from
    // today, so a payment recorded a few days late moved the renewal date on by those days)
    const end = isoDate(renews) || renewDateFor(lvl, { levels: A.levels, currentRenews: c.renews, fromISO: paid }) || c.renews || "";
    const start = c.renews && c.renews > paid ? c.renews : paid;
    const tender = method || "Cash";
    A.saveContact({ ...base, status: "active", joined: memberSince(c, paid), renews: end, terms: addTerm(c, { level: lvl, start, end, paidISO: paid, amount: amt, tender }), cardDue: true, ...(c.memberNo ? {} : { memberNo: nextMemberNo(A.contacts) }) });
    // with a receipt number and waiting under "Dues to thank", like the Renew button's (0.9.115)
    A.S.payments((prev) => [withDuesReceipt({ id: newId("pay"), who: fullName(c), contact: c.id, what: `${lvl} membership dues`, amt, type: tender, date: paid, src: "dues", ...(tender === "In-kind" ? { noncash: true } : {}), ...(checkNumber ? { checkNumber: String(checkNumber) } : {}), ...(note ? { note } : {}) }, prev || [], A.deletedBin), ...(prev || [])]);
    return { renewed: fullName(c), level: lvl, paid: money(amt), method: tender, date: paid, renewsNow: end, memberCard: "A new member card is marked to print." };
  },
  register_for_event(A, { eventId, contactId, name, count, paid, method, checkNumber }) {
    const col = resolveCollection("events"); const ev = findIn(A, col, eventId);
    const c = contactId ? contactRef(A, contactId) : null;
    if (!c && !name) throw new Error("Give contactId or name.");
    const who = c ? fullName(c) : name;
    // A party is one entry per person, so places, tickets and attendance come out right.
    // As the Events page does it: a paid ticket is recorded as a payment, "paid" on the entry is the amount,
    // and anyone past the event's capacity goes on the waitlist with no money taken.
    const size = Math.max(1, Math.min(50, Math.round(Number(count) || 1)));
    const names = Array.from({ length: size }, (_, i) => (i === 0 ? who : i === 1 ? `Guest of ${who}` : `Guest ${i} of ${who}`));
    const free = Number(ev.capacity) > 0 ? Math.max(0, Number(ev.capacity) - (ev.regs || []).length) : size;
    const price = paid ? Number(ev.ticket) || 0 : 0; const tender = method || "Cash"; const check = checkNumber ? String(checkNumber) : undefined;
    const regs = names.slice(0, free).map((n, i) => ({ id: newId("reg"), contactId: c && i === 0 ? c.id : "", name: n, attended: false, paid: price, ...(price ? { method: tender, ...(check ? { checkNumber: check } : {}) } : {}), added: new Date().toISOString() }));
    const waiting = names.slice(free).map((n) => ({ id: newId("w"), name: n, contactId: c && n === who ? c.id : "", added: todayISO() }));
    if (price) for (const r of regs) A.addPayment({ who, contact: c ? c.id : undefined, regId: r.id, checkNumber: check, what: `Event: ${ev.name}`, amt: price, type: tender, ref: "", date: todayISO(), src: "event" });
    A.S.events((prev) => (prev || []).map((e) => (e.id === ev.id ? { ...e, regs: [...(e.regs || []), ...regs], ...(waiting.length ? { waitlist: [...(e.waitlist || []), ...waiting] } : {}) } : e)));
    return { event: ev.name, registered: regs.map((r) => r.name), count: regs.length, ...(price && regs.length ? { paid: money(price * regs.length), method: tender } : {}), ...(waiting.length ? { waitlisted: waiting.map((w) => w.name), note: `${ev.name} is full (${ev.capacity}); ${waiting.length} on the waitlist, no payment recorded for them.` } : {}) };
  },
  log_volunteer_hours(A, { contactId, hours, date, task, note }) {
    const c = contactRef(A, contactId);
    const h = Number(hours); if (!(h > 0)) throw new Error("hours must be above 0.");
    const rec = { id: newId("vh"), volId: c.id, hours: h, date: isoDate(date) || todayISO(), ...(task ? { role: String(task) } : {}), ...(note ? { notes: String(note) } : {}) }; // role and notes: what the Volunteers page shows
    A.S.volHours((prev) => [...(prev || []), rec]);
    return { logged: rec };
  },
};

// tools that need Hestia's desktop side (files, the text reader, the vault)
const DESKTOP = {
  async search_documents_text(A, { query, limit }) {
    const r = await window.hestia.docTextSearch(String(query || ""));
    if (!r || r.ok === false) throw new Error((r && r.error) || "Search failed.");
    const byStored = new Map((A.documents || []).map((d) => [d.storedName, d]));
    const hits = (r.hits || []).map((h) => ({ ...h, doc: byStored.get(h.storedName) })).filter((h) => h.doc).slice(0, Math.min(50, Number(limit) || 15));
    return { query, found: hits.length, documents: hits.map((h) => ({ id: h.doc.id, name: h.doc.name, folderId: h.doc.folderId, snippet: clean(h.snippet || h.context || "", 300) })) };
  },
  async read_document_text(A, { id, page }) {
    const d = findIn(A, resolveCollection("documents"), id);
    const r = await window.hestia.docText(d.storedName);
    if (!r || r.ok === false) throw new Error((r && r.error) || "This document hasn't been read yet.");
    const pages = Array.isArray(r.pageTexts) ? r.pageTexts : null;
    const text = page && pages ? pages[Number(page) - 1] || "" : r.text || "";
    return { id: d.id, name: d.name, method: r.method, pages: r.pages, confidence: r.confidence, ...(page ? { page: Number(page) } : {}), text: clean(text, 60000) };
  },
  async add_document(A, { _stored, name, folderId, tags, description, correspondent, docType, docDate, asn, linkContactId }) {
    if (!_stored) throw new Error("The file couldn't be stored.");
    if (folderId) findIn(A, resolveCollection("document_folders"), folderId);
    if (linkContactId) contactRef(A, linkContactId);
    const doc = { ..._stored, ...(name ? { name } : {}), folderId: folderId || "", tags: Array.isArray(tags) ? tags : [], description: description || "", ...(correspondent ? { correspondent } : {}), ...(docType ? { docType } : {}), ...(docDate ? { docDate: isoDate(docDate) } : {}), ...(asn ? { asn: Number(asn) } : {}), ...(linkContactId ? { linkRef: { type: "contact", id: linkContactId } } : {}) };
    A.S.documents((prev) => [doc, ...(prev || [])]);
    return { added: doc.name, id: doc.id, ...(_stored.duplicateOf ? { warning: "The same file is already in the Document Center." } : {}), note: "Its words are read in the background; read_document_text works once that's done." };
  },
  async list_vault_logins() {
    const r = await window.api.vaultList();
    if (!r || !r.ok) throw new Error((r && r.error) || "The Password Vault couldn't be read.");
    return { logins: (r.data || []).map((e) => ({ title: e.title, username: e.username, url: e.url, category: e.category })), note: "Names only. Passwords and notes are never available to Claude." };
  },
  async backup_now(A) {
    const c = A.backupCfg || {};
    const r = await window.hestia.autoBackupNow(c.keep || 30, c.offsiteDir || "");
    if (!r || r.ok === false) throw new Error((r && r.error) || "The backup didn't finish.");
    return { backedUp: true, ...clean(r) };
  },
};

const READS = {
  hestia_overview: overview, describe_collection: describe, list_records: listRecords, get_record: getRecord, get_settings: getSettings,
  list_changes: listChanges, get_calendar: calendar, membership_renewals: renewals, giving_summary: givingSummary, fill_letter: fillLetter,
};

// Run one tool. A = the app (state, setters in A.S, helpers, flush/settle for the undo history).
async function runClaudeTool(name, args, A) {
  args = args || {};
  if (A.locked) throw new Error("Hestia is locked. Unlock it on the computer first.");
  if (READS[name]) return READS[name](A, args);
  if (name === "show_in_hestia") { if (args.page === "email") args = { ...args, page: "batchemail" }; // an older extension's name for it
    A.show(args.page, args.recordId); return { shown: args.page, ...(args.recordId ? { record: args.recordId } : {}) }; }
  if (name === "list_vault_logins" || name === "search_documents_text" || name === "read_document_text") return DESKTOP[name](A, args);
  const isWrite = WRITES[name] || name === "add_document" || name === "undo_change" || name === "backup_now";
  if (!isWrite) throw new Error(`Hestia doesn't have a tool called "${name}".`);
  if (A.readOnly && name !== "backup_now") throw new Error("Hestia is open read-only on this computer (another computer is using the data), so nothing can be changed here.");
  if (name === "backup_now") return DESKTOP.backup_now(A, args);
  if (name === "undo_change") {
    let id = args.changeId;
    if (!id) { const last = (A.changeLog || []).find((e) => e.by === "Claude" && canUndo(e) && !e.reverts); /* not an undo: asking twice undoes two changes, rather than putting the first one back */ if (!last) throw new Error("There's no change by Claude left to undo."); id = last.id; }
    const r = await A.undoFromLog(id, { force: !!args.force, by: "Claude" });
    if (!r.ok) throw new Error(`Not undone: ${r.conflicts.join("; ")}. Pass force: true to undo it anyway.`);
    return { undone: id, ...(r.conflicts && r.conflicts.length ? { notes: r.conflicts } : {}) };
  }
  // a change: make it its own step in the undo history, marked Claude
  A.flush();
  const result = name === "add_document" ? await DESKTOP.add_document(A, args) : WRITES[name](A, args);
  await A.settle();
  A.flush({ by: "Claude", ...(name === "merge_contacts" ? { label: `Merged ${result.removed || "a contact"} into ${result.kept.name}` } : {}), note: args.request ? `Asked: ${String(args.request).slice(0, 300)}` : undefined });
  return result;
}

export { runClaudeTool, COLLECTIONS, SETTINGS, resolveCollection, clean, matches };
