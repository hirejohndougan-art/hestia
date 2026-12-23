import { dayStart, isStdPhone, looksLikeEmail, phoneNormalizable, todayISO } from "./format.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ── Donation ↔ contact linking ─────────────────────────────────────────────
// Donations historically stored only the donor's NAME as text. That breaks the
// moment a contact is renamed (marriage, typo fix, adding a title): their gifts
// stop matching. Every donation now also carries contactId; the name is kept
// for display and for records that predate this. Reads prefer the id and fall
// back to the name only when no id was ever recorded.
function donationBelongsTo(d, c) {
  if (!d || !c) return false;
  if (d.contactId) return d.contactId === c.id;
  return !!d.contact && d.contact === fullName(c);
}
// One-time, idempotent migration: attach contactId to any donation that lacks
// one, but ONLY when exactly one contact matches the stored name. Two contacts
// with the same name are left alone rather than guessed at. Safe to run on
// every load; it changes nothing once everything is linked.
function linkDonationsToContacts(donations, contacts) {
  if (!Array.isArray(donations) || !donations.length || !Array.isArray(contacts)) return { donations, linked: 0 };
  const byName = new Map();
  contacts.forEach((c) => { const n = fullName(c); if (!n) return; byName.set(n, (byName.get(n) || []).concat(c.id)); });
  let linked = 0;
  const out = donations.map((d) => {
    if (d.contactId || !d.contact || d.anonymous || d.contact === "Anonymous") return d;
    const ids = byName.get(d.contact);
    if (!ids || ids.length !== 1) return d;
    linked++;
    return { ...d, contactId: ids[0] };
  });
  return { donations: linked ? out : donations, linked };
}
// Giving tiers recognize donors by TOTAL given in a year — separate from
// membership levels, which are about dues paid. Editable under Settings.
// ── Spouses / partners ──────────────────────────────────────────────────────
// A mutual link: setting it writes spouseId on BOTH records, so the connection
// is visible from either person and can't drift out of step. Separate from the
// family-membership list, which is about who shares one paid membership — two
// people can be a couple without being on a family membership, and a family
// membership can include people who aren't a couple.
function spouseOf(c, contacts) {
  if (!c || !c.spouseId) return null;
  return (contacts || []).find((x) => x.id === c.spouseId) || null;
}
// "John and Jane Smith" when they share a surname, "John Smith and Jane Doe"
// when they don't. Falls back to the single person when there's no spouse.
function householdName(c, contacts) {
  if ((c.addressee || "").trim()) return c.addressee.trim(); // "Addressee (override)": exactly what goes on the envelope
  const sp = spouseOf(c, contacts);
  if (!sp || sp.deceased) return displayName(c); // a widow(er)'s mail shouldn't still name the late spouse (0.9.91)
  const aF = (c.preferred || c.first || "").trim(), bF = (sp.preferred || sp.first || "").trim();
  const aL = (c.last || "").trim(), bL = (sp.last || "").trim();
  if (!aF || !bF) return `${displayName(c)} and ${displayName(sp)}`;
  return (aL && aL === bL) ? `${aF} and ${bF} ${aL}` : `${[aF, aL].filter(Boolean).join(" ")} and ${[bF, bL].filter(Boolean).join(" ")}`;
}
// Formal version for letters: "Mr. and Mrs. Smith" style when both have titles
// and a shared surname, otherwise the plain household name.
function householdSalutation(c, contacts) {
  const sp = spouseOf(c, contacts);
  if (!sp || sp.deceased) return formalName(c);
  const aT = (c.prefix || "").trim(), bT = (sp.prefix || "").trim();
  const aL = (c.last || "").trim(), bL = (sp.last || "").trim();
  if (aT && bT && aL && aL === bL) return `${aT} and ${bT} ${aL}`;
  return householdName(c, contacts);
}
// One contact per household for a mailing: when two linked spouses are both in
// the list, keep the first and drop the partner so the couple gets ONE letter.
function dedupeHouseholds(list) {
  const seen = new Set(); const out = [];
  (list || []).forEach((c) => {
    if (seen.has(c.id)) return;
    out.push(c); seen.add(c.id);
    if (c.spouseId) seen.add(c.spouseId);
  });
  return out;
}
// ── Person ↔ organization links ─────────────────────────────────────────────
// A person can be connected to any number of organizations (board member at
// one, employee of another). Links live on the PERSON as orgLinks:
// [{ contactId, title }]. Older records carry a single `orgLink`; this helper
// merges both so every reader sees one list. Writes always go to orgLinks.
function orgLinksOf(c) {
  if (!c) return [];
  const list = Array.isArray(c.orgLinks) ? c.orgLinks.slice() : [];
  if (c.orgLink && c.orgLink.contactId && !list.some((l) => l.contactId === c.orgLink.contactId)) list.unshift({ contactId: c.orgLink.contactId, title: c.orgLink.title || "" });
  return list.filter((l) => l && l.contactId);
}
// Volunteer feature constants
const VOL_ROLES = ["Front desk", "Tours / docent", "Archives assistant", "Events", "Gift shop", "Maintenance", "Education / outreach", "Fundraising", "Board / committee", "Other"];
const VOL_SKILLS = ["Research", "Cataloging", "Photography", "Digitization", "Writing / editing", "Public speaking", "Bookkeeping", "Carpentry / repair", "IT / computers", "Social media", "Graphic design", "Languages", "Teaching", "Customer service"];
const VOL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const VOL_FREQ = ["Weekly", "Every other week", "Monthly", "Occasionally", "One-time / events only"];
const VOL_STATUS = ["Prospective", "Active", "Inactive", "On hold"];
// ── Volunteer-merge migration ────────────────────────────────────────────────
// One-time, idempotent: folds the old separate `volunteers` profile list into
// `contacts` (the single source of truth). Each profile either merges into a
// matching contact (by email, else normalized name) or becomes a new contact
// tagged "Volunteer". Rich volunteer fields move under contact.vol. volHours and
// shifts are re-keyed from profile ids to contact ids via the returned remap.
// Returns { contacts, volHours, shifts, migrated } — migrated=false means there
// was nothing to do (so callers can skip a redundant state write).
const VOL_FIELDS = ["status", "roles", "skills", "days", "freq", "startDate", "bgCheck", "bgCheckDate", "bgCheckExpires", "buddy", "causes", "joy", "emergencyName", "emergencyPhone"];
const normName = (s) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
function splitName(name) {
  const parts = (name || "").trim().split(/\s+/);
  if (parts.length <= 1) return { first: parts[0] || "", last: "" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}
function pickVolFields(v) {
  const out = {};
  VOL_FIELDS.forEach((k) => { if (v[k] !== undefined) out[k] = v[k]; });
  return out;
}
function migrateVolunteers(contacts, volunteers, volHours, shifts) {
  const vols = volunteers || [];
  if (!vols.length) return { contacts: contacts || [], volHours: volHours || [], shifts: shifts || [], migrated: false };
  let cs = (contacts || []).map((c) => ({ ...c }));
  const remap = {}; // volunteer profile id -> contact id
  const byEmail = new Map(), byName = new Map();
  cs.forEach((c) => {
    if (c.email) byEmail.set(c.email.trim().toLowerCase(), c);
    byName.set(normName(fullName(c)), c);
  });
  let _seq = 0;
  vols.forEach((v) => {
    const email = (v.email || "").trim().toLowerCase();
    let match = (email && byEmail.get(email)) || byName.get(normName(v.name));
    const volData = pickVolFields(v);
    if (v.notes) volData.notes = v.notes; // keep volunteer notes distinct from contact notes
    if (match) {
      match.tags = Array.from(new Set([...(match.tags || []), "Volunteer"]));
      match.vol = { ...(match.vol || {}), ...volData };
      if (!match.email && v.email) match.email = v.email;
      if (!match.cell && v.phone) match.cell = v.phone;
      remap[v.id] = match.id;
    } else {
      const { first, last } = splitName(v.name);
      const id = "c" + Date.now() + "-" + (_seq++) + Math.random().toString(36).slice(2, 6);
      const nc = { id, first, last, org: "", type: "Individual", email: v.email || "", cell: v.phone || "", work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: ["Volunteer"], level: "", status: "", joined: v.startDate || todayISO(), renews: "", commPref: "Email", emailOptOut: false, notes: "", vol: volData };
      cs.push(nc);
      if (nc.email) byEmail.set(nc.email.trim().toLowerCase(), nc);
      byName.set(normName(v.name), nc);
      remap[v.id] = id;
    }
  });
  const reHours = (volHours || []).map((h) => remap[h.volId] ? { ...h, volId: remap[h.volId] } : h);
  const reShifts = (shifts || []).map((s) => ({ ...s, signups: (s.signups || []).map((sid) => remap[sid] || sid) }));
  return { contacts: cs, volHours: reHours, shifts: reShifts, migrated: true };
}
// fullName is the MATCHING KEY: donations and payments store it as text, so it
// must not change when a title or suffix is added later — that would silently
// detach a person from their entire giving history. Keep it plain.
const fullName = (c) => c.org || `${c.first || ""} ${c.last || ""}`.trim();
// displayName is for showing a person: "Dr. Eleanor Whitfield Jr." Use it in
// headings, letters, labels — never as a lookup key.
const displayName = (c) => c.org || [c.prefix, c.first, c.last, c.suffix].filter((x) => (x || "").trim()).join(" ").trim();
// The name to open a letter or email with — "Goes by" wins over the legal first
// name, so a Robert who goes by Bob gets "Dear Bob". Falls back sensibly.
// A "Greeting (override)" on the contact wins ("Mrs. Smith", "Father Tom", "Friends").
const greetName = (c) => (c.salutation || "").trim() || (c.preferred || "").trim() || (c.first || "").trim() || c.org || "";
// Formal salutation for letters: "Dr. Hayes" if a title is set, else first name.
const formalName = (c) => ((c.prefix || "").trim() && (c.last || "").trim()) ? `${c.prefix.trim()} ${c.last.trim()}` : greetName(c);
// Alphabetical sort key so labels, envelopes, and letters print in the SAME
// order and line up page-for-page. Orgs sort by org name; people by last then
// first. Case-insensitive, locale-aware.
const sortKey = (c) => (c.org ? c.org : `${c.last || ""} ${c.first || ""}`).trim().toLowerCase();
const byLastName = (a, b) => sortKey(a).localeCompare(sortKey(b));
// Household grouping: contacts sharing the same normalized address
function findHouseholds(contacts) {
  const key = (c) => [addrLine1(c), addrCity(c), addrZip(c)].join("|").toLowerCase().trim();
  const groups = new Map();
  for (const c of contacts) {
    const k = key(c);
    if (!addrLine1(c).trim()) continue; // same town isn't the same household: everyone with a city but no street used to be one
    let g = groups.get(k);
    if (!g) { g = []; groups.set(k, g); }
    g.push(c);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
// scan a contact for cleanup issues; returns an array of {field, label, kind, fix?}
function contactIssues(c) {
  const out = [];
  ["cell", "work", "landline"].forEach((k) => {
    const label = k === "cell" ? "Cell phone" : k === "work" ? "Work phone" : "Landline";
    if (c[k] && !isStdPhone(c[k])) out.push({ field: k, label, value: c[k], kind: phoneNormalizable(c[k]) ? "phone-fixable" : "phone-bad" });
  });
  if (c.email && !looksLikeEmail(c.email)) out.push({ field: "email", label: "Email", value: c.email, kind: "email-bad" });
  if (c.altEmail && !looksLikeEmail(c.altEmail)) out.push({ field: "altEmail", label: "Alternate email", value: c.altEmail, kind: "email-bad" });
  if ((c.addr1 || c.city || c.zip) && !c.state) out.push({ field: "state", label: "State", value: "", kind: "missing" });
  if ((c.addr1 || c.city) && !c.zip) out.push({ field: "zip", label: "ZIP", value: "", kind: "missing" });
  if (c.zip && !/^\d{5}(-\d{4})?$/.test(String(c.zip).trim())) out.push({ field: "zip", label: "ZIP", value: c.zip, kind: "zip-bad" });
  return out;
}
// ════ MAILINGS & LABELS ════
// ════ LABELS (address labels for a chosen segment) ════
// Resolve a contact's mailing address from any of the common field names that
// imports may produce, so labels work regardless of exactly how data came in.
// Every helper returns TEXT. Some imported records carry the address as an object
// ({ line1, city, state, zip }) instead of separate fields; that used to make
// hasMailingAddress() crash, taking down every mailing screen (0.9.91).
const txt = (v) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const firstTxt = (...vals) => { for (const v of vals) { const t = txt(v); if (t) return t; } return ""; };
const addrObj = (c) => (c && c.address && typeof c.address === "object") ? c.address : {};
function addrLine1(c) {
  const o = addrObj(c);
  return firstTxt(c.addr1, c.address1, c.address, c.addressLine1, c.street, c.streetAddress, c.mailingAddress, o.line1, o.addr1, o.street);
}
function addrLine2(c) { const o = addrObj(c); return firstTxt(c.addr2, c.address2, c.addressLine2, c.unit, c.suite, c.apt, o.line2, o.addr2); }
function addrCity(c) { const o = addrObj(c); return firstTxt(c.city, c.town, c.municipality, o.city); }
function addrState(c) { const o = addrObj(c); return firstTxt(c.state, c.province, c.region, o.state); }
function addrZip(c) { const o = addrObj(c); return firstTxt(c.zip, c.zipcode, c.zipCode, c.postal, c.postalCode, c.postcode, o.zip, o.postalCode); }
// A contact is mailable if we can find at least a street line (the minimum to address an envelope)
// AND the address hasn't been flagged as bad — mail returned undeliverable, etc.
// This single function gates every mailing list (letters, labels, envelopes, postcards),
// so one flag on the contact card keeps them out of ALL of those until it's corrected.
function hasMailingAddress(c) { return !!c && !!addrLine1(c).trim() && !c.addressBad && !c.deceased; }
function teamMemberName(contacts, id) { const p = (contacts || []).find((x) => x.id === id); return p ? fullName(p) : ""; }
function committeeName(committees, id) { const c = (committees || []).find((x) => x.id === id); return c ? c.name : ""; }
// ── Volunteer background checks ──
const bgCheckState = (v) => {
  if (!v || !v.bgCheck) return { state: "none" };
  if (!v.bgCheckExpires) return { state: "ok-noexpiry" };
  const exp = dayStart(v.bgCheckExpires); const t0 = dayStart(todayISO());
  if (!exp || !t0) return { state: "ok-noexpiry" };
  const days = Math.round((exp - t0) / 864e5);
  return { state: days < 0 ? "expired" : days <= 30 ? "soon" : "ok", days };
};

// ── Family memberships (0.9.92) ──
// A family member added to a contact whose level is a family level is COVERED by that
// membership: they carry the same level, status and renewal date, plus familyOf = the
// primary's id. Covered members count as members (rosters, cards, counts) but never owe
// dues themselves and never get their own renewal reminders — the primary does.
const isFamilyLevel = (level) => /family/i.test(String(level || ""));
const isFamilyDependent = (c) => !!(c && c.familyOf);
// The membership a covered family member mirrors from the primary.
const familyCoverage = (primary) => ({ level: primary.level, status: primary.status, renews: primary.renews || "", familyOf: primary.id });
// Bring every family member in line with the primary after the primary changes.
// Members still listed get the primary's level/status/renewal date; people who were covered
// by this primary but are no longer listed (or the primary is no longer on a family level,
// or has died) lose the coverage: level, status and renewal date are cleared.
// Returns the same array when nothing changed.
function syncFamilyMembers(list, primary) {
  if (!primary || !primary.id) return list;
  const covering = isFamilyLevel(primary.level) && !primary.deceased;
  const ids = new Set(covering ? (primary.family || []) : []);
  const cov = familyCoverage(primary);
  let changed = false;
  const next = (list || []).map((m) => {
    if (!m || m.id === primary.id) return m;
    if (ids.has(m.id)) {
      const tags = (m.tags || []).includes("Member") ? m.tags : [...(m.tags || []), "Member"];
      const joined = m.joined || primary.joined || "";
      if (m.level === cov.level && m.status === cov.status && (m.renews || "") === cov.renews && m.familyOf === cov.familyOf && tags === m.tags && (m.joined || "") === joined) return m;
      changed = true;
      return { ...m, ...cov, joined, tags };
    }
    if (m.familyOf === primary.id) {
      changed = true;
      const rest = { ...m }; delete rest.familyOf;
      return { ...rest, level: "", status: "", renews: "" };
    }
    return m;
  });
  return changed ? next : list;
}

// ── Member numbers (0.9.99): a short number for the card, its barcode, and lookup at the desk.
// Assigned in sequence (1001 upward) when a membership is first recorded; editable on the contact.
const nextMemberNo = (contacts) => String(Math.max(1000, ...(contacts || []).map((c) => parseInt(c && c.memberNo, 10)).filter((n) => !isNaN(n))) + 1);
const findByMemberNo = (contacts, no) => { const q = String(no || "").trim().replace(/^#/, ""); return q ? (contacts || []).find((c) => String(c.memberNo || "").trim() === q) || null : null; };

// ── exports ──
export { nextMemberNo, findByMemberNo, isFamilyLevel, isFamilyDependent, familyCoverage, syncFamilyMembers, fullName, displayName, greetName, formalName, sortKey, byLastName, spouseOf, householdName, householdSalutation, dedupeHouseholds, orgLinksOf, addrLine1, addrLine2, addrCity, addrState, addrZip, hasMailingAddress, findHouseholds, contactIssues, normName, splitName, VOL_FIELDS, pickVolFields, migrateVolunteers, VOL_ROLES, VOL_SKILLS, VOL_DAYS, VOL_FREQ, VOL_STATUS, teamMemberName, committeeName, donationBelongsTo, linkDonationsToContacts, bgCheckState };
