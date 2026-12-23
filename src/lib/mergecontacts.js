// Merging two contact records: used by Contacts, Clean up contacts and by the Claude connector
// (0.9.120; moved out of screens/contacts.jsx so both do exactly the same thing).
import { fullName, donationBelongsTo } from "./contacts.js";
import { fmtPhone } from "./format.js";
import { hasDuesOverride } from "./giving.js";
import { LEGACY, pledgesOf, pledgeId, pledgeGifts } from "./pledges.js";
import { isConnection } from "./connections.js";

// fields we let the user resolve, in display order
const FIELDS = [
  { k: "first", label: "First name" }, { k: "last", label: "Last name" }, { k: "org", label: "Organization" },
  { k: "type", label: "Type" }, { k: "email", label: "Email" }, { k: "altEmail", label: "Alternate email" }, { k: "cell", label: "Cell phone" },
  { k: "work", label: "Work phone" }, { k: "landline", label: "Landline" },
  { k: "addr1", label: "Address 1" }, { k: "addr2", label: "Address 2" }, { k: "city", label: "City" },
  { k: "state", label: "State" }, { k: "zip", label: "ZIP" }, { k: "level", label: "Membership level" },
  { k: "status", label: "Status" }, { k: "joined", label: "Member since" }, { k: "renews", label: "Renews on" },
  { k: "commPref", label: "Contact preference" }, { k: "notes", label: "Notes" },
];
// the kept record's value for each field, or the other's where it is blank
const mergeDefaults = (master, other) => { const v = {}; FIELDS.forEach((f) => { v[f.k] = (master[f.k] || other[f.k] || ""); }); return v; };

// the merged record: master as base, the chosen field values, and both records' lists
function resolveMerge(master, other, vals) {
  const resolved = { ...master };
  FIELDS.forEach((f) => { resolved[f.k] = vals[f.k]; });
  ["cell", "work", "landline"].forEach((k) => { resolved[k] = fmtPhone(resolved[k]); });
  resolved.tags = Array.from(new Set([...(master.tags || []), ...(other.tags || [])]));
  resolved.attachments = [...(master.attachments || []), ...(other.attachments || [])];
  resolved.family = Array.from(new Set([...(master.family || []), ...(other.family || [])])).filter((fid) => fid !== other.id && fid !== master.id);
  // Flags and name extras aren't in the pick-a-value list above; a flag set on
  // EITHER record must survive (deceased/bad address/opt-out are never
  // accidentally cleared by a merge), and title/nickname/suffix fall back to
  // the duplicate's when the master has none.
  ["deceased", "addressBad", "emailOptOut", "noSolicit"].forEach((k) => { resolved[k] = !!(master[k] || other[k]); });
  ["prefix", "preferred", "suffix", "addressee", "salutation"].forEach((k) => { if (!(resolved[k] || "").trim() && (other[k] || "").trim()) resolved[k] = other[k]; });
  // details kept in a group (volunteer details, Connections, custom fields): the duplicate fills in
  // whatever the kept record leaves blank. Before, its Connections details were dropped, and its
  // volunteer details too whenever the kept record had any.
  const isBlank = (v) => v === undefined || v === null || v === false || v === "" || v === 0 || (Array.isArray(v) && !v.length);
  const fillFrom = (mine, theirs) => { const out = { ...(mine || {}) }; Object.entries(theirs || {}).forEach(([k, v]) => { if (isBlank(out[k]) && !isBlank(v)) out[k] = v; }); return out; };
  if (master.vol || other.vol) resolved.vol = fillFrom(master.vol, other.vol);
  if (isConnection(master) || isConnection(other)) resolved.connection = fillFrom(master.connection, other.connection);
  if (!resolved.lapseReason && other.lapseReason) resolved.lapseReason = other.lapseReason;
  // 0.9.89 fields: keep whichever record has them (master wins when both do)
  if (!hasDuesOverride(resolved) && hasDuesOverride(other)) resolved.duesOverride = other.duesOverride;
  if (!(resolved.planned && resolved.planned.status) && other.planned && other.planned.status) resolved.planned = other.planned;
  if (!resolved.giftedBy && other.giftedBy) resolved.giftedBy = other.giftedBy;
  // membership history: keep both records' terms
  { const seen = new Set(); resolved.terms = [...(master.terms || []), ...(other.terms || [])].filter((t) => t && !seen.has(t.id) && seen.add(t.id)).sort((a, b) => String(a.start || "").localeCompare(String(b.start || ""))); if (!resolved.terms.length) delete resolved.terms; }
  // never their own spouse or covered by themselves (the two records were linked to each other)
  if (resolved.spouseId === other.id || resolved.spouseId === master.id) delete resolved.spouseId;
  if (!resolved.spouseId && other.spouseId && other.spouseId !== master.id) resolved.spouseId = other.spouseId;
  if (resolved.familyOf === other.id || resolved.familyOf === master.id) delete resolved.familyOf;
  // the membership came from the duplicate, who is covered by someone's family membership: so is the kept record
  if (!resolved.familyOf && !master.level && other.familyOf && other.familyOf !== master.id && resolved.level && resolved.level === other.level) resolved.familyOf = other.familyOf;
  // the person's own organization links: union, never drop the duplicate's
  { const seen = new Set(); resolved.orgLinks = [...(master.orgLinks || []), ...(other.orgLinks || [])].filter((l) => l && l.contactId && l.contactId !== master.id && l.contactId !== other.id && !seen.has(l.contactId) && seen.add(l.contactId)); if (!resolved.orgLinks.length) delete resolved.orgLinks; }
  // Preserve per-contact histories/links from BOTH records (master wins on conflicts)
  if (master.commLog || other.commLog) resolved.commLog = [...(master.commLog || []), ...(other.commLog || [])];
  if (!resolved.orgLink && other.orgLink) resolved.orgLink = other.orgLink;
  if (master.customData || other.customData) resolved.customData = fillFrom(master.customData, other.customData);
  resolved.id = master.id;
  return resolved;
}

// Save a merge: `resolved` replaces keepId, dropId goes, and everything linked to dropId moves to keepId.
// S = the setters, by data name; one that isn't there is skipped.
function applyMerge({ contacts, donations, S }, resolved, keepId, dropId) {
  const dropC = contacts.find((c) => c.id === dropId);
  // The removed record's pledges come along. One from before 0.9.100 (or converted from one) counts
  // "every gift since its start", which would mix in the kept person's gifts, so its own gifts are
  // linked to it and its progress stays what it was. An old single pledge on either record used to be
  // lost: dropped from the removed one, hidden on the kept one once another pledge joined it.
  const linkGift = new Map(); // gift id -> pledge id
  const dropPledges = dropC ? pledgesOf(dropC).filter(Boolean).map((pl) => {
    if (pl.id !== LEGACY && !pl.legacyCount) return pl;
    const real = { ...pl, id: pl.id === LEGACY ? pledgeId() : pl.id }; delete real.legacyCount;
    pledgeGifts(pl, dropC, donations, donationBelongsTo).forEach((g) => { if (!g.pledgeId) linkGift.set(g.id, real.id); });
    return real;
  }) : [];
  // Re-point the dropped record's donations at the kept contact. Donations
  // carry contactId now, but older ones may only have the name — both cases
  // are handled below. Runs even when the names match, so a same-name merge
  // still moves id-linked gifts off the record that's about to disappear.
  if (S.donations && dropC) {
    const fromName = fullName(dropC), toName = fullName(resolved);
    S.donations((prev) => prev.map((d) => {
      let x = (d.contactId === dropId || (!d.contactId && fromName && d.contact === fromName)) ? { ...d, contact: toName || d.contact, contactId: keepId } : d;
      if (x.softCreditId === dropId) x = { ...x, softCreditId: keepId }; // soft credits (0.9.114)
      if (linkGift.has(x.id)) x = { ...x, pledgeId: linkGift.get(x.id) };
      return x;
    }));
  }
  // Everything else linked to the dropped record by id moves to the kept one too
  // (before 0.9.89 only gifts did; dues payments, volunteer hours, shift
  // sign-ups and event registrations stayed pointed at a record that no longer existed).
  // (an older payment with only the removed person's name on it is linked now, unless someone else has that name)
  const dropName = dropC ? fullName(dropC) : ""; const onlyOne = !!dropName && !(contacts || []).some((c) => c.id !== dropId && c.id !== keepId && fullName(c) === dropName);
  if (S.payments) S.payments((prev) => prev.map((p) => onlyOne && !p.contact && !p.forContact && p.who === dropName ? { ...p, contact: keepId } : (p.contact === dropId || p.forContact === dropId) ? { ...p, contact: p.contact === dropId ? keepId : p.contact, forContact: p.forContact === dropId ? keepId : p.forContact } : p));
  if (S.volHours) S.volHours((prev) => (prev || []).map((h) => h.volId === dropId ? { ...h, volId: keepId } : h));
  if (S.shifts) S.shifts((prev) => (prev || []).map((sh) => (sh.signups || []).includes(dropId) ? { ...sh, signups: Array.from(new Set(sh.signups.map((x) => x === dropId ? keepId : x))) } : sh));
  if (S.events) S.events((prev) => (prev || []).map((ev) => (ev.regs || []).some((r) => r.contactId === dropId) || (ev.waitlist || []).some((w) => w.contactId === dropId) ? { ...ev, regs: (ev.regs || []).map((r) => r.contactId === dropId ? { ...r, contactId: keepId } : r), waitlist: (ev.waitlist || []).map((w) => w.contactId === dropId ? { ...w, contactId: keepId } : w) } : ev));
  if (S.researchRequests) S.researchRequests((prev) => (prev || []).map((r) => r.contactId === dropId ? { ...r, contactId: keepId } : r));
  // 0.9.114: tasks, committees, the default task assignee, document links, mailing history and
  // member visits stayed pointed at the record that no longer exists.
  const swap = (id) => (id === dropId ? keepId : id);
  const swapList = (ids) => Array.from(new Set((ids || []).map(swap)));
  if (S.tasks) S.tasks((prev) => (prev || []).map((t) => (t.assignedTo === dropId || t.contactId === dropId) ? { ...t, assignedTo: swap(t.assignedTo), contactId: swap(t.contactId) } : t));
  if (S.committees) S.committees((prev) => (prev || []).map((cm) => (cm.chairId === dropId || (cm.memberIds || []).includes(dropId)) ? { ...cm, chairId: swap(cm.chairId), memberIds: swapList(cm.memberIds) } : cm));
  if (S.mainTeamUser) S.mainTeamUser((prev) => swap(prev));
  if (S.documents) S.documents((prev) => (prev || []).map((d) => d.linkRef && d.linkRef.type === "contact" && d.linkRef.id === dropId ? { ...d, linkRef: { ...d.linkRef, id: keepId } } : d));
  if (S.mailLog) S.mailLog((prev) => (prev || []).map((m) => (m.ids || []).includes(dropId) ? { ...m, ids: swapList(m.ids) } : m));
  if (S.visitorLog) S.visitorLog((prev) => (prev || []).map((v) => (v.memberId === dropId || v.contactId === dropId) ? { ...v, memberId: v.memberId === dropId ? keepId : v.memberId, contactId: v.contactId === dropId ? keepId : v.contactId } : v));
  // the removed record's pledges and member number aren't lost when the kept one has none
  if (dropC) {
    const mine = pledgesOf(resolved).filter(Boolean); const have = new Set(mine.map((pl) => pl.id));
    const extra = dropPledges.filter((pl) => !have.has(pl.id));
    if (extra.length) { resolved = { ...resolved, pledges: [...mine.map((pl) => pl.id === LEGACY ? { ...pl, id: pledgeId(), legacyCount: true } : pl), ...extra] }; delete resolved.pledge; }
    if (!resolved.memberNo && dropC.memberNo) resolved = { ...resolved, memberNo: dropC.memberNo };
  }
  S.contacts((prev) => prev.map((c) => c.id === keepId ? resolved : c).filter((c) => c.id !== dropId)
    .map((c) => c.giftedBy && c.giftedBy.contactId === dropId ? { ...c, giftedBy: { ...c.giftedBy, contactId: keepId } } : c)
    // Re-point any org affiliations that referenced the dropped record
    // (their spouse follows; when the kept record already has another spouse, the old link is dropped
    // rather than left pointing one way)
    .map((c) => { if (c.spouseId !== dropId) return c; if (!resolved.spouseId || resolved.spouseId === c.id) return { ...c, spouseId: keepId }; const y = { ...c }; delete y.spouseId; return y; })
    .map((c) => {
      const hasOld = c.orgLink && c.orgLink.contactId === dropId;
      const hasNew = (c.orgLinks || []).some((l) => l.contactId === dropId);
      if (!hasOld && !hasNew) return c;
      return { ...c, orgLink: hasOld ? { ...c.orgLink, contactId: keepId } : c.orgLink, orgLinks: (c.orgLinks || []).map((l) => l.contactId === dropId ? { ...l, contactId: keepId } : l) };
    })
    // Re-point any family-membership links that referenced the dropped record
    .map((c) => (c.family || []).includes(dropId) ? { ...c, family: Array.from(new Set(c.family.map((fid) => fid === dropId ? keepId : fid).filter((fid) => fid !== c.id))) } : c)
    // family members covered by the removed record are now covered by the kept one (0.9.114)
    .map((c) => c.familyOf === dropId ? { ...c, familyOf: keepId } : c));
}

export { FIELDS, mergeDefaults, resolveMerge, applyMerge };
