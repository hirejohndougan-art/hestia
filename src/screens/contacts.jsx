import { Badge, ErrorBoundary, HestiaCtx, Page, Panel, Select, Td, Th, MemberSearch, Field, Tabs } from "../ui/primitives.jsx";
import { DonationEntryModal, PledgeModal, RenewModal, TxnEditModal, ackGift, ackDues } from "./giving.jsx";
import { HELP } from "../lib/help.js";
import { KV, btn, linkBtn, muted2, tiny, two, lblS } from "../ui/style.jsx";
import { LEVELS, ORG_NAME, appConfirm, appAlert } from "../lib/runtime.js";
import { unpackAck } from "../lib/ackcopy.js";
import React, { useMemo, useState } from "react";
import { byLastName, isFamilyLevel, bgCheckState, contactIssues, displayName, donationBelongsTo, findHouseholds, fullName, greetName, orgLinksOf, householdName, householdSalutation, spouseOf, VOL_DAYS, VOL_FREQ, VOL_ROLES, VOL_SKILLS, VOL_STATUS, addrLine1 } from "../lib/contacts.js";
import { dayStart, escHtml, fmtAnyDate, fmtDate, money, toISODate, todayISO, fmtPhone, phoneNormalizable } from "../lib/format.js";
import { duesForContact, renewDateFor, proratedDuesFor, fiscalYearRange, isLifetime } from "../lib/dues.js";
import { hasDuesOverride, isInkind, withReceipt, PLANNED_STATUSES, PLANNED_TYPES, levelLabel, visitorTotal } from "../lib/giving.js";
import { printHTML, printInkindReceipt, printTributeNotice } from "../lib/receipts.js";
import { renderLetterhead, letterBodyHTML } from "../lib/print.js";
import DOMPurify from "dompurify";
import { mergeLetter, customFieldValue } from "../lib/letters.js";
import { LEGACY, pledgesOf, isOpen, pledgeId, pledgeStatus, pledgeGifts } from "../lib/pledges.js";
import { MAIL_KINDS } from "../lib/maillog.js";
import { TagPicker, mergeTagList } from "../ui/tagpicker.jsx";
import { membershipIssues } from "../lib/memberchecks.js";
import { MembershipChecks } from "./memberchecks.jsx";
import { CONNECTION_KINDS, blankConnection, isConnection } from "../lib/connections.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ════ CONTACTS (list / detail / edit / CSV import) ════
// per-contact letter: pick a saved template (or write a one-off), preview merged, print
function ContactLetter({ T, contact, contacts, templates, logoHTML, orgInfo, levels, onClose }) {
  const [templateId, setTemplateId] = React.useState(templates[0]?.id || "custom");
  const picked = templates.find((t) => t.id === templateId);
  const [body, setBody] = React.useState(picked ? picked.body : "");
  React.useEffect(() => { const p = templates.find((t) => t.id === templateId); setBody(p ? p.body : body); /* eslint-disable-next-line */ }, [templateId]);
  const merged = mergeLetter(body, contact, { orgInfo, levels: (levels && levels.length ? levels : LEVELS), contacts });
  const printLetter = () => printHTML(`Letter, ${fullName(contact)}`, `
    ${logoHTML || ""}
    ${letterBodyHTML(merged)}
    <p style="font-size:12px;color:#64748b;margin-top:18px">${fullName(contact)}${contact.addr1 ? ` · ${contact.addr1}${contact.addr2 ? ", " + contact.addr2 : ""}, ${contact.city}, ${contact.state} ${contact.zip}` : ""}</p>`);
  return (
    <Page T={T} title={`Letter to ${fullName(contact)}`} sub="Pick a template or write a one-off. Fields fill in for this contact. Then print." back={onClose}>
      <Panel T={T}>
        <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Template</label>
        <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "11px 13px", fontSize: 13.5, color: T.text, marginBottom: 14 }}>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          <option value="custom">Write a one-off letter…</option>
        </select>
        <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 6 }}>Letter body</label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} placeholder="Dear {first_name}, ..."
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        <p style={tiny(T)}>Editing here only affects this one letter. To change a saved template, use Settings → Letter Templates.</p>
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 6 }}>Preview for {fullName(contact)}:</div>
          <div style={{ background: "#fff", color: "#1e293b", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "16px 18px", fontSize: 13.5, lineHeight: 1.7, minHeight: 60 }}
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(merged ? letterBodyHTML(merged) : '<span style="color:#94a3b8">Your letter will appear here.</span>') }} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={printLetter} disabled={!body.trim()} style={{ ...btn(T), opacity: body.trim() ? 1 : 0.5 }}>Print letter</button>
        </div>
      </Panel>
    </Page>
  );
}
// ── manage the user's contact lists/tags: add, rename (updates all contacts), remove (strips from contacts) ──
function ManageContactLists({ T, contactTags, setContactTags, contacts, setContacts, onBack }) {
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState(null); // { i, draft }
  const mctx = React.useContext(HestiaCtx) || {};
  const tags = contactTags || [];
  const countFor = (t) => (contacts || []).filter((c) => (c.tags || []).includes(t)).length;
  const add = () => {
    const n = newName.trim();
    if (!n) return;
    if (tags.some((t) => t.toLowerCase() === n.toLowerCase())) { appAlert(`"${n}" already exists.`); return; }
    setContactTags([...tags, n]); setNewName("");
  };
  const rename = (i) => setRenaming({ i, draft: tags[i] });
  const commitRename = () => {
    if (!renaming) return;
    const { i } = renaming;
    const old = tags[i];
    const n = (renaming.draft || "").trim();
    if (!n || n === old) { setRenaming(null); return; }
    if (tags.some((t, k) => k !== i && t.toLowerCase() === n.toLowerCase())) { appAlert(`"${n}" already exists.`); return; }
    setContactTags(tags.map((t, k) => k === i ? n : t));
    // update the tag on every contact that has it
    setContacts((prev) => prev.map((c) => (c.tags || []).includes(old) ? { ...c, tags: Array.from(new Set(c.tags.map((x) => x === old ? n : x))) } : c));
    // and in the saved selections built on it (they went on looking for the old name and matched nobody)
    if (mctx.setSelections && (mctx.selections || []).some((x) => x && x.list === old)) mctx.setSelections((prev) => (prev || []).map((x) => x && x.list === old ? { ...x, list: n } : x));
    setRenaming(null);
  };
  const remove = (i) => {
    const t = tags[i]; const n = countFor(t);
    const uses = (mctx.selections || []).filter((x) => x && x.list === t);
    appConfirm(`Remove the "${t}" list?${n ? ` It will be removed from ${n} contact${n === 1 ? "" : "s"}.` : ""} This doesn't delete any contacts.${uses.length ? `\n\nSaved selections that use this list will match nobody until you change them: ${uses.map((x) => `\u201c${x.name}\u201d`).join(", ")}.` : ""}`).then((ok) => {
      if (!ok) return;
      setContactTags(tags.filter((_, k) => k !== i));
      setContacts((prev) => prev.map((c) => (c.tags || []).includes(t) ? { ...c, tags: c.tags.filter((x) => x !== t) } : c));
    });
  };
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "9px 11px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  return (
    <Page T={T} help={HELP.contactlists} title="Manage contact lists" sub="Lists are tags you can assign to contacts — Members, Donors, a newsletter list, a board, a holiday-card list, anything. A contact can be on several. Filter the Contacts page by any of them." back={onBack}>
      <Panel T={T} title="Add a list">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="e.g. Newsletter, Board, Holiday cards" style={{ ...inp, flex: 1, minWidth: 200 }} />
          <button onClick={add} style={btn(T)}>+ Add list</button>
        </div>
      </Panel>
      <Panel T={T} title="Your lists">
        {tags.length === 0 ? (
          <div style={{ textAlign: "center", padding: "24px", color: T.textMuted }}><div style={{ fontSize: 13.5 }}>No lists yet. Add one above.</div></div>
        ) : tags.map((t, i) => (
          <div key={t} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{t}</div>
              <div style={muted2(T)}>{countFor(t)} contact{countFor(t) === 1 ? "" : "s"}</div>
            </div>
            <button onClick={() => rename(i)} style={btn(T, "secondary", "sm")}>Rename</button>
            <button onClick={() => remove(i)} style={{ ...btn(T, "secondary", "sm"), color: T.red }}>Remove</button>
          </div>
        ))}
      </Panel>
      <p style={tiny(T)}>Looking to fix phone formatting or merge duplicates? Use “Clean up contacts” on the Contacts page.</p>
      {renaming && (
        <div onClick={() => setRenaming(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "80px 20px", overflow: "auto" }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 14 }}>Rename list</div>
            <label style={lblS(T)}>New name for “{tags[renaming.i]}”</label>
            <input value={renaming.draft} autoFocus onChange={(e) => setRenaming({ ...renaming, draft: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRenaming(null); }} style={{ ...inp, width: "100%" }} />
            <p style={{ ...tiny(T), marginTop: 8 }}>This updates the list on every contact that has it.</p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
              <button onClick={() => setRenaming(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={commitRename} style={btn(T)}>Rename</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
// ── side-by-side duplicate resolver: pick a master, choose each field, or delete the duplicate ──
function DuplicateCompare({ T, pair, onCommit, onDelete, onCancel }) {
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
  const [masterId, setMasterId] = useState(pair.a.id); // which record is the master
  const master = masterId === pair.a.id ? pair.a : pair.b;
  const other = masterId === pair.a.id ? pair.b : pair.a;
  // chosen value per field; default to master's value, falling back to other's if master is blank
  const initVals = () => { const v = {}; FIELDS.forEach((f) => { v[f.k] = (master[f.k] || other[f.k] || ""); }); return v; };
  const [vals, setVals] = useState(initVals);
  // when master switches, re-seed defaults
  React.useEffect(() => { setVals(initVals()); /* eslint-disable-next-line */ }, [masterId]);

  const set = (k, val) => setVals((p) => ({ ...p, [k]: val }));
  const cell = (c, f) => {
    const val = c[f.k]; const empty = val === undefined || val === null || val === "";
    const chosen = vals[f.k] === val && !empty;
    return (
      <button onClick={() => !empty && set(f.k, val)} disabled={empty} title={empty ? "" : "Use this value"}
        style={{ flex: 1, minWidth: 0, textAlign: "left", border: `1px solid ${chosen ? T.accent : T.border}`, background: chosen ? T.accentSoft : T.surfaceAlt, color: empty ? T.textDim : T.text, borderRadius: T.radiusSm, padding: "7px 9px", fontSize: 12.5, cursor: empty ? "default" : "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {empty ? "—" : String(val)}
      </button>
    );
  };

  // build the resolved record: master as base, overwrite with chosen field values, union the list fields
  const doMerge = () => {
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
    onCommit(resolved, master.id, other.id);
  };
  const askDelete = () => { appConfirm(`Delete "${fullName(other)}" and keep "${fullName(master)}" as-is? This does not merge any information.\n\nIts volunteer hours, shift and event sign-ups, and any family coverage it gives others go with it. Gifts and payments stay in your reports under that name. You can restore it from Settings \u2192 Recently deleted.`).then((ok) => { if (ok) onDelete(other.id); }); };

  const colHead = (c, isMaster) => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <button onClick={() => setMasterId(c.id)} style={{ width: "100%", textAlign: "left", border: `1px solid ${isMaster ? T.accent : T.border}`, background: isMaster ? T.accentSoft : T.surface, borderRadius: T.radiusMd, padding: "10px 12px", cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 2 }}>
          <span style={{ width: 14, height: 14, borderRadius: "50%", border: `2px solid ${isMaster ? T.accent : T.borderMid}`, background: isMaster ? T.accent : "transparent", flexShrink: 0 }} />
          <span style={{ fontWeight: 800, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(c) || "Unnamed"}</span>
          {isMaster && <Badge T={T} tone={T.accent}>master</Badge>}
        </div>
        <div style={{ ...muted2(T), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.email || "no email"}{c.tags?.length ? " · " + c.tags.join(", ") : ""}</div>
      </button>
    </div>
  );

  return (
    <Page T={T} help={HELP.cleanup} title="Compare & merge" sub="Two records look like the same person. Pick which one to keep (the master), then for each field choose the master's value, the duplicate's value, or type your own. The Result column is what gets saved." back={onCancel}
      action={<><button onClick={askDelete} style={{ ...btn(T, "secondary"), color: T.red }}>Delete duplicate</button><button onClick={doMerge} style={btn(T)}>Save merged</button></>}>
      <Panel T={T} title="Master record">
        <p style={tiny(T)}>Choose which record is the <strong>master</strong> — it's the one that's kept (its ID, history, and donations stay with it). The other is the <strong>duplicate</strong> and is removed after merging. Click a card to make it the master.</p>
        <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
          {colHead(pair.a, masterId === pair.a.id)}
          {colHead(pair.b, masterId === pair.b.id)}
        </div>
      </Panel>

      <Panel T={T} title="Resolve each field">
        <p style={tiny(T)}>For each field, click the <strong>Master</strong> or <strong>Duplicate</strong> value to use it — or type your own in the <strong>Result</strong> box. The <strong>Result</strong> column is exactly what gets saved to {fullName(master) || "the master"}.</p>
        {/* column legend so the three boxes are never ambiguous */}
        <div style={{ display: "flex", gap: 8, alignItems: "stretch", padding: "8px 0", borderBottom: `2px solid ${T.border}`, position: "sticky", top: 0, background: T.surface, zIndex: 1 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: 0.4 }}>
            Master<div style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: T.textMuted, fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(master) || "—"} (kept)</div>
          </div>
          <div style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.4 }}>
            Duplicate<div style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: T.textMuted, fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(other) || "—"} (removed)</div>
          </div>
          <div style={{ flex: 1.4, minWidth: 120, fontSize: 11, fontWeight: 800, color: T.green, textTransform: "uppercase", letterSpacing: 0.4 }}>
            ✓ Result<div style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, color: T.textMuted, fontSize: 11.5 }}>what gets saved</div>
          </div>
        </div>
        {FIELDS.map((f) => {
          const differs = (master[f.k] || "") !== (other[f.k] || "");
          return (
            <div key={f.k} style={{ padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ fontSize: 11.5, color: differs ? T.orange : T.textMuted, fontWeight: 600, marginBottom: 5 }}>{f.label}{differs ? " · differs" : ""}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
                {cell(master, f)}
                {cell(other, f)}
                <input value={vals[f.k]} onChange={(e) => set(f.k, e.target.value)} placeholder="result"
                  style={{ flex: 1.4, minWidth: 120, border: `2px solid ${T.green}`, borderRadius: T.radiusSm, background: T.greenSoft || T.surface, padding: "7px 9px", fontSize: 12.5, fontWeight: 600, color: T.text, outline: "none", boxSizing: "border-box" }} />
              </div>
            </div>
          );
        })}
        <div style={{ marginTop: 12, fontSize: 12, color: T.textMuted }}>
          Tags, attachments, and family links from both records are combined automatically into the master.
        </div>
      </Panel>
    </Page>
  );
}
// ── Contact cleanup hub: flag non-standard fields, normalize, and find duplicates ──
function ContactCleanup({ T, contacts, setContacts, saveContact, levels, dupePairs, tab, setTab, onCompare, onEdit, onBack }) {
  const memIssues = membershipIssues(contacts, levels); // 72: membership problems, fixed one click at a time
  const cs = contacts || [];
  // contacts with at least one issue
  const flagged = cs.map((c) => ({ c, issues: contactIssues(c) })).filter((x) => x.issues.length > 0);
  const fixablePhones = cs.filter((c) => ["cell", "work", "landline"].some((k) => phoneNormalizable(c[k]))).length;

  const normalizeAll = () => {
    let changed = 0;
    const next = cs.map((c) => {
      const cell = fmtPhone(c.cell || ""), work = fmtPhone(c.work || ""), landline = fmtPhone(c.landline || "");
      if (cell !== (c.cell || "") || work !== (c.work || "") || landline !== (c.landline || "")) changed++;
      return { ...c, cell, work, landline };
    });
    if (changed === 0) { appAlert("All phone numbers are already in the standard format."); return; }
    setContacts(next);
    appAlert(`Reformatted phone numbers on ${changed} contact${changed === 1 ? "" : "s"}.`);
  };
  // normalize phones on a single contact
  const fixPhones = (c) => setContacts((prev) => prev.map((x) => x.id === c.id ? { ...x, cell: fmtPhone(x.cell || ""), work: fmtPhone(x.work || ""), landline: fmtPhone(x.landline || "") } : x));

  const kindColor = (k) => k === "phone-fixable" ? T.orange : k === "missing" ? T.textMuted : T.red;
  const kindLabel = (iss) => iss.kind === "phone-fixable" ? "non-standard format" : iss.kind === "phone-bad" ? "unrecognized number" : iss.kind === "email-bad" ? "doesn't look valid" : iss.kind === "zip-bad" ? "invalid ZIP" : "missing";

  return (
    <Page T={T} help={HELP.cleanup} title="Contact cleanup" sub="Tidy up your contact data: fix phone formatting, catch fields that look wrong or are missing, and merge duplicates." back={onBack}>
      <Tabs T={T} label="Clean-up" value={tab} onChange={setTab} tabs={[{ id: "flagged", label: "Flagged fields", count: flagged.length }, { id: "dupes", label: "Duplicates", count: dupePairs.length }, { id: "membership", label: "Membership", count: memIssues.length }]} />

      {tab === "flagged" && (
        <>
          <Panel T={T} title="Phone numbers">
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Reformat every contact's phone to the standard <strong>(409) 555-0142</strong> style in one click. {fixablePhones > 0 ? `${fixablePhones} contact${fixablePhones === 1 ? " has a number" : "s have numbers"} that can be reformatted.` : "All numbers already look standard."} Numbers that aren't a standard 10-digit US number are left as-is.</p>
            <button onClick={normalizeAll} style={btn(T)}>Normalize all phone numbers</button>
          </Panel>
          <Panel T={T} title={`Flagged contacts (${flagged.length})`}>
            {flagged.length === 0 ? (
              <div style={{ textAlign: "center", padding: "28px", color: T.textMuted }}><div style={{ fontSize: 26, marginBottom: 6, opacity: 0.5 }}>✓</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>Everything looks clean</div><div style={{ fontSize: 13, marginTop: 3 }}>No formatting or missing-field issues found.</div></div>
            ) : flagged.map(({ c, issues }) => {
              const canFix = issues.some((i) => i.kind === "phone-fixable");
              return (
                <div key={c.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{fullName(c) || "Unnamed contact"}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 5 }}>
                      {issues.map((iss, k) => (
                        <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, color: kindColor(iss.kind), background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 99, padding: "3px 9px" }}>
                          {iss.label}: {kindLabel(iss)}{iss.value ? ` (${iss.value})` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                  {canFix && <button onClick={() => fixPhones(c)} style={btn(T, "secondary", "sm")} title="Reformat this contact's phone numbers">Fix phone</button>}
                  <button onClick={() => onEdit(c)} style={btn(T, "secondary", "sm")}>Edit</button>
                </div>
              );
            })}
          </Panel>
        </>
      )}

      {tab === "dupes" && (
        <Panel T={T} title={`Likely duplicates (${dupePairs.length})`}>
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 8px" }}>Matched by the same name or the same email. Compare a pair to pick a master and merge field by field.</p>
          {dupePairs.length === 0 ? (
            <div style={{ textAlign: "center", padding: "28px", color: T.textMuted }}><div style={{ fontSize: 26, marginBottom: 6, opacity: 0.5 }}>✓</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No likely duplicates found</div></div>
          ) : dupePairs.map(({ a, b, reason }, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(a)}</div><div style={{ ...muted2(T), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.email || "no email"} · {a.city || "—"}</div></div>
              <Badge T={T} tone={T.orange}>{reason}</Badge>
              <div style={{ flex: 1, minWidth: 0, textAlign: "right" }}><div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(b)}</div><div style={{ ...muted2(T), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.email || "no email"} · {b.city || "—"}</div></div>
              <button onClick={() => onCompare({ a, b })} style={btn(T)}>Compare</button>
            </div>
          ))}
        </Panel>
      )}
      {tab === "membership" && <MembershipChecks T={T} issues={memIssues} saveContact={saveContact} setContacts={setContacts} onEdit={onEdit} />}
    </Page>
  );
}
// "More ▾" menu for rare actions (build list 57): closes on a pick, a click elsewhere, or Escape.
function MoreMenu({ T, items, label }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const list = (items || []).filter(Boolean);
  return (
    <span ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} style={btn(T, "secondary")}>{label || "More"} {"\u25be"}</button>
      {open && (
        <div role="menu" style={{ position: "absolute", right: 0, top: "100%", marginTop: 4, minWidth: 190, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadowMd, padding: 4, zIndex: 50 }}>
          {list.map((it, n) => (
            <button key={it.label} role="menuitem" onClick={() => { setOpen(false); it.onClick && it.onClick(); }}
              style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderTop: it.danger && n > 0 ? `1px solid ${T.border}` : "none", background: "transparent", padding: "8px 10px", fontSize: 13.5, color: it.danger ? T.red : T.text, cursor: "pointer", borderRadius: T.radiusSm, fontFamily: "inherit" }}>{it.label}</button>))}
        </div>)}
    </span>
  );
}
// Is this payment this person's? By the contact link when there is one (theirs, or a gift membership
// for them), else by the name. Going by name as well showed a father's dues on the son's record.
const paymentIsFor = (p, c) => (p.contact || p.forContact) ? p.contact === c.id || p.forContact === c.id : !!p.who && p.who === fullName(c);
function Contacts({ T, intent, goLetter, contacts, saveContact, setContacts, letterTemplates, donations, setDonations, payments, setPayments, addActivity, contactTags, setContactTags, letterLogo, orgInfo, levels, letterheads, sel, setSel, recentContacts, go, sendToLabels, volHours, setVolHours, shifts, setShifts, events, setEvents, activityLog, customFields, fromReport }) {
  const ctx = React.useContext(HestiaCtx);
  const [q, setQ] = useState(""); const [tag, setTag] = useState("All");
  const [manageLists, setManageLists] = useState(false);
  const [renewDialog, setRenewDialog] = useState(null); // { contact }
  const [txnEdit, setTxnEdit] = useState(null); // { kind:'donation'|'payment', rec } being edited
  const [giftEdit, setGiftEdit] = useState(null); // in-kind gift being edited in the full gift form
  const LV = (levels && levels.length ? levels : LEVELS);
  const duesOf = (name) => { const l = LV.find((x) => x.name === name); return l ? Number(l.dues) || 0 : 0; };
  const termOf = (name) => { const l = LV.find((x) => x.name === name); return l ? (l.term || "annual") : "annual"; };
  // Compute the new renews date: one term from today
  // Print a wallet-sized membership card (CR80, 3.375in x 2.125in) — the size
  // most societies use for member admission and discounts.
  const printMembershipCard = (c) => {
    const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const org = (orgInfo && orgInfo.name) || "";
    const expires = isLifetime(c) ? "Lifetime member" : (c.renews ? `Valid through ${fmtDate(c.renews)}` : "");
    printHTML(`${fullName(c)} — membership card`, `
      <style>
        @page { margin: 0.5in; }
        .card { width: 3.375in; height: 2.125in; border: 1px solid #999; border-radius: 12px; padding: 0.22in 0.26in; box-sizing: border-box; font-family: Georgia, serif; display: flex; flex-direction: column; justify-content: space-between; }
        .org { font-size: 11pt; font-weight: bold; letter-spacing: .2px; }
        .lbl { font-size: 6.5pt; text-transform: uppercase; letter-spacing: 1px; color: #666; margin-bottom: 1px; }
        .nm { font-size: 13pt; font-weight: bold; }
        .lv { font-size: 9pt; }
        .exp { font-size: 7.5pt; color: #444; }
        .cut { font-size: 8pt; color: #888; margin-top: 10px; }
      </style>
      <div class="card">
        <div><div class="org">${esc(org)}</div><div class="lbl" style="margin-top:2px">Member</div></div>
        <div>
          <div class="nm">${esc(fullName(c))}</div>
          <div class="lv">${esc(c.level || "")}${c.joined ? ` &middot; Member since ${esc(fmtDate(c.joined))}` : ""}</div>
        </div>
        <div class="exp">${esc(expires)}</div>
      </div>
      <div class="cut">Cut along the border. Standard wallet size (3.375&Prime; &times; 2.125&Prime;) &mdash; fits a card sleeve or laminating pouch.</div>
    `);
  };
  // Renewal date and proration follow Settings → Membership Levels → "Renewal dates" (shared
  // helpers in lib/dues.js). Renewing early continues from the current renewal date.
  const nextRenewDate = (levelName, currentRenews) => renewDateFor(levelName, { levels: LV, currentRenews }) || null;
  const proratedDues = (levelName, throughISO, fullOverride, fromISO) => proratedDuesFor(levelName, throughISO, { levels: LV, full: fullOverride, fromISO });
  const allTags = contactTags || ["Member", "Donor", "Volunteer", "Vendor"];
  const [editing, setEditing] = useState(null); // contact object being edited (or blank new)
  const [letterFor, setLetterFor] = useState(null); // contact we're writing a letter to
  const [donateFor, setDonateFor] = useState(null); // contact to record a donation for — from a search-result row's $ Donation button, or the detail Giving panel
  const [pledgeFor, setPledgeFor] = useState(null); // { c, p } — the pledge being added (p null) or edited
  const [cleanup, setCleanup] = useState(false);
  const [cleanupTab, setCleanupTab] = useState("flagged"); // remembered across contact edits
  const [sortBy, setSortBy] = useState("name"); // column to sort the contacts list by
  const [sortDir, setSortDir] = useState("asc"); // asc | desc
  const [comparePair, setComparePair] = useState(null); // {a, b} being resolved
  const [page, setPage] = useState(0); // contacts list pagination (keeps each render cheap for big rosters)
  const PER_PAGE = 50;
  const [show, setShow] = useState("all"); // all | connections | noconnections (0.9.108)
  const [memFilter, setMemFilter] = useState((intent && intent.member) || "all");
  React.useEffect(() => { if (intent && intent.member) { setMemFilter(intent.member); setQ(""); setTag("All"); } }, [intent && intent.at]); // a page opened with a filter (People → Lists, 0.9.116) // membership filter (0.9.115): all | members | nonmembers | current | due | lapsed | lifetime
  // one word for where someone stands; covered family members follow their primary
  const memState = (c) => !c.level ? "none" : isLifetime(c, LV) ? "lifetime" : c.status === "lapsed" ? "lapsed" : c.status === "due" ? "due" : "current";
  const memOk = (c) => memFilter === "all" ? true : memFilter === "members" ? !!c.level : memFilter === "nonmembers" ? !c.level : memState(c) === memFilter;
  const tags = ["All", ...Array.from(new Set([...allTags, ...contacts.flatMap((c) => c.tags || [])]))];
  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    // search also looks at tags, what a connection does and their company (0.9.108)
    return contacts.filter((c) => (tag === "All" || (c.tags || []).includes(tag)) && (show === "all" || (show === "connections") === isConnection(c)) && memOk(c) && (`${fullName(c)} ${c.preferred || ""} ${c.org || ""} ${c.email || ""} ${c.altEmail || ""} ${c.cell || ""} ${c.work || ""} ${c.landline || ""} ${c.memberNo ? "#" + c.memberNo : ""} ${(c.tags || []).join(" ")} ${c.connection ? `${c.connection.trade || ""} ${c.connection.company || ""}` : ""}`.toLowerCase().includes(ql)));
  }, [contacts, tag, q, show, memFilter]);
  // sort the filtered list by the chosen column/direction
  const sortVal = (c) => {
    if (sortBy === "type") return (c.type || "").toLowerCase();
    if (sortBy === "membership") return ({ current: "1", due: "2", lapsed: "3", lifetime: "0", none: "9" })[memState(c)] + (c.renews || "");
    if (sortBy === "city") return (c.city || "").toLowerCase();
    if (sortBy === "tags") return ((c.tags || [])[0] || "").toLowerCase();
    return fullName(c).toLowerCase(); // name (default)
  };
  const rows = useMemo(() => {
    return [...filtered].sort((a, b) => { const av = sortVal(a), bv = sortVal(b); const cmp = av < bv ? -1 : av > bv ? 1 : 0; return sortDir === "asc" ? cmp : -cmp; });
  }, [filtered, sortBy, sortDir]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const pagedRows = useMemo(() => rows.slice(safePage * PER_PAGE, safePage * PER_PAGE + PER_PAGE), [rows, safePage]);
  React.useEffect(() => { setPage(0); }, [q, tag, show, memFilter, sortBy, sortDir]);
  const toggleSort = (col) => { if (sortBy === col) { setSortDir((d) => d === "asc" ? "desc" : "asc"); } else { setSortBy(col); setSortDir("asc"); } };

  // Find likely duplicate pairs: same normalized name, or same non-empty email.
  // Hash-bucket grouping is O(n) — the old nested-loop version was O(n^2) and
  // cost ~185ms per run at 700 contacts, which froze the page on every mount.
  const dupePairs = useMemo(() => {
    const norm = (c) => fullName(c).toLowerCase().replace(/\s+/g, " ").trim();
    const nameGroups = new Map(); const emailGroups = new Map();
    for (const c of contacts) {
      const n = norm(c); if (n) { let g = nameGroups.get(n); if (!g) { g = []; nameGroups.set(n, g); } g.push(c); }
      const e = (c.email || "").toLowerCase(); if (e) { let g = emailGroups.get(e); if (!g) { g = []; emailGroups.set(e, g); } g.push(c); }
    }
    const pairs = []; const seen = new Set();
    const addPairs = (group, reason) => {
      for (const arr of group.values()) {
        if (arr.length < 2) continue;
        for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
          const a = arr[i], b = arr[j]; const key = a.id < b.id ? a.id + "|" + b.id : b.id + "|" + a.id;
          if (!seen.has(key)) { seen.add(key); pairs.push({ a, b, reason }); }
        }
      }
    };
    addPairs(emailGroups, "same email");
    addPairs(nameGroups, "same name");
    return pairs;
  }, [contacts]);
  const flaggedCount = useMemo(() => contacts.filter((c) => contactIssues(c).length > 0).length, [contacts]);
  // commit a resolved merge: `keep` is the final record (keepId = which original to overwrite), drop the other
  const commitMerge = (resolved, keepId, dropId) => {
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
    if (setDonations && dropC) {
      const fromName = fullName(dropC), toName = fullName(resolved);
      setDonations((prev) => prev.map((d) => {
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
    if (setPayments) setPayments((prev) => prev.map((p) => onlyOne && !p.contact && !p.forContact && p.who === dropName ? { ...p, contact: keepId } : (p.contact === dropId || p.forContact === dropId) ? { ...p, contact: p.contact === dropId ? keepId : p.contact, forContact: p.forContact === dropId ? keepId : p.forContact } : p));
    if (setVolHours) setVolHours((prev) => (prev || []).map((h) => h.volId === dropId ? { ...h, volId: keepId } : h));
    if (setShifts) setShifts((prev) => (prev || []).map((sh) => (sh.signups || []).includes(dropId) ? { ...sh, signups: Array.from(new Set(sh.signups.map((x) => x === dropId ? keepId : x))) } : sh));
    if (setEvents) setEvents((prev) => (prev || []).map((ev) => (ev.regs || []).some((r) => r.contactId === dropId) || (ev.waitlist || []).some((w) => w.contactId === dropId) ? { ...ev, regs: (ev.regs || []).map((r) => r.contactId === dropId ? { ...r, contactId: keepId } : r), waitlist: (ev.waitlist || []).map((w) => w.contactId === dropId ? { ...w, contactId: keepId } : w) } : ev));
    if (ctx.setResearchRequests) ctx.setResearchRequests((prev) => (prev || []).map((r) => r.contactId === dropId ? { ...r, contactId: keepId } : r));
    // 0.9.114: tasks, committees, the default task assignee, document links, mailing history and
    // member visits stayed pointed at the record that no longer exists.
    const swap = (id) => (id === dropId ? keepId : id);
    const swapList = (ids) => Array.from(new Set((ids || []).map(swap)));
    if (ctx.setTasks) ctx.setTasks((prev) => (prev || []).map((t) => (t.assignedTo === dropId || t.contactId === dropId) ? { ...t, assignedTo: swap(t.assignedTo), contactId: swap(t.contactId) } : t));
    if (ctx.setCommittees) ctx.setCommittees((prev) => (prev || []).map((cm) => (cm.chairId === dropId || (cm.memberIds || []).includes(dropId)) ? { ...cm, chairId: swap(cm.chairId), memberIds: swapList(cm.memberIds) } : cm));
    if (ctx.setMainTeamUser) ctx.setMainTeamUser((prev) => swap(prev));
    if (ctx.setDocuments) ctx.setDocuments((prev) => (prev || []).map((d) => d.linkRef && d.linkRef.type === "contact" && d.linkRef.id === dropId ? { ...d, linkRef: { ...d.linkRef, id: keepId } } : d));
    if (ctx.setMailLog) ctx.setMailLog((prev) => (prev || []).map((m) => (m.ids || []).includes(dropId) ? { ...m, ids: swapList(m.ids) } : m));
    if (ctx.setVisitorLog) ctx.setVisitorLog((prev) => (prev || []).map((v) => (v.memberId === dropId || v.contactId === dropId) ? { ...v, memberId: v.memberId === dropId ? keepId : v.memberId, contactId: v.contactId === dropId ? keepId : v.contactId } : v));
    // the removed record's pledges and member number aren't lost when the kept one has none
    if (dropC) {
      const mine = pledgesOf(resolved).filter(Boolean); const have = new Set(mine.map((pl) => pl.id));
      const extra = dropPledges.filter((pl) => !have.has(pl.id));
      if (extra.length) { resolved = { ...resolved, pledges: [...mine.map((pl) => pl.id === LEGACY ? { ...pl, id: pledgeId(), legacyCount: true } : pl), ...extra] }; delete resolved.pledge; }
      if (!resolved.memberNo && dropC.memberNo) resolved = { ...resolved, memberNo: dropC.memberNo };
    }
    setContacts((prev) => prev.map((c) => c.id === keepId ? resolved : c).filter((c) => c.id !== dropId)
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
    setComparePair(null);
  };
  // Delete a contact: into Recently deleted with everything needed to put them back, and nobody
  // left pointing at them. Used by Delete on their page and by "Delete duplicate".
  const trashContact = (c) => {
    // Keep everything needed to put this person back exactly as they were.
    if (ctx.binPut) ctx.binPut({ kind: "contact", label: fullName(c), record: c, related: {
      volHours: (volHours || []).filter((h) => h.volId === c.id),
      shiftIds: (shifts || []).filter((sh) => (sh.signups || []).includes(c.id)).map((sh) => sh.id),
      eventRegs: (events || []).flatMap((ev) => (ev.regs || []).filter((r) => r.contactId === c.id).map((reg) => ({ eventId: ev.id, reg }))),
      spouseOf: c.spouseId || ((contacts || []).find((x) => x.spouseId === c.id) || {}).id || null,
      familyOf: (contacts || []).filter((x) => (x.family || []).includes(c.id)).map((x) => x.id),
      orgLinkOf: (contacts || []).flatMap((x) => orgLinksOf(x).filter((l) => l.contactId === c.id).map((link) => ({ personId: x.id, link }))),
    } });
    setContacts(contacts.filter((x) => x.id !== c.id)
      .map((x) => x.spouseId === c.id ? (() => { const y = { ...x }; delete y.spouseId; return y; })() : x)
      .map((x) => (x.orgLink && x.orgLink.contactId === c.id) || (x.orgLinks || []).some((l) => l.contactId === c.id) ? { ...x, orgLink: x.orgLink && x.orgLink.contactId === c.id ? undefined : x.orgLink, orgLinks: (x.orgLinks || []).filter((l) => l.contactId !== c.id) } : x)
      .map((x) => (x.family || []).includes(c.id) ? { ...x, family: x.family.filter((fid) => fid !== c.id) } : x)
      .map((x) => x.familyOf === c.id ? (() => { const y = { ...x, level: "", status: "", renews: "" }; delete y.familyOf; return y; })() : x));
    if (setVolHours) setVolHours((prev) => (prev || []).filter((h) => h.volId !== c.id));
    if (setShifts) setShifts((prev) => (prev || []).map((sh) => (sh.signups || []).includes(c.id) ? { ...sh, signups: sh.signups.filter((id) => id !== c.id) } : sh));
    if (setEvents) setEvents((prev) => (prev || []).map((ev) => (ev.regs || []).some((r) => r.contactId === c.id) ? { ...ev, regs: ev.regs.filter((r) => r.contactId !== c.id) } : ev));
    if (addActivity) addActivity({ kind: "contact", who: fullName(c), desc: `Deleted contact ${fullName(c)}.` });
  };
  // delete the duplicate outright (no merge); keep the master untouched. It used to skip most of the
  // above: its volunteer hours, sign-ups and covered family were left pointing at a contact that was
  // gone, and restoring it didn't put its links back.
  const deleteDuplicate = (dropId) => {
    const rec = (contacts || []).find((c) => c.id === dropId);
    if (rec) trashContact(rec);
    setComparePair(null);
  };

  if (editing) return <ContactEdit T={T} init={editing} contactTags={allTags} contacts={contacts} onSave={(c) => { saveContact(c); setEditing(null); if (cleanup) { /* stay in cleanup, keep the same tab */ } else if (fromReport) { setSel(null); /* opened from a report: saving finishes, back to the report (0.9.104) */ } else { setSel(c.id); } }} onCancel={() => setEditing(null)} onCreateOrg={(o) => { saveContact(o); return o.id; }} onSaveOther={saveContact} customFields={customFields} />;
  if (donateFor) {
    return <DonationEntryModal T={T} contacts={contacts} initial={{ contact: fullName(donateFor), contactId: donateFor.id }} onSave={(d) => {
      setDonations((prev) => [withReceipt(d, prev, ctx.deletedBin), ...prev]);
      if (addActivity) addActivity({ kind: "donation_added", who: d.contact, desc: `Recorded donation ${money(d.amount)} to ${d.fund} fund on ${d.date}${d.anonymous ? " (anonymous)" : ""}` });
      setDonateFor(null);
    }} onClose={() => setDonateFor(null)} />;
  }
  if (letterFor) { const _dh = (letterheads || []).find((h) => h.isDefault) || (letterheads || [])[0] || null; return <ContactLetter T={T} contact={letterFor} contacts={contacts} templates={letterTemplates || []} orgInfo={orgInfo} levels={levels} logoHTML={renderLetterhead(_dh, orgInfo, letterLogo)} onClose={() => setLetterFor(null)} />; }
  if (comparePair) return <DuplicateCompare T={T} pair={comparePair} onCommit={commitMerge} onDelete={deleteDuplicate} onCancel={() => setComparePair(null)} />;
  if (manageLists) return <ManageContactLists T={T} contactTags={allTags} setContactTags={setContactTags} contacts={contacts} setContacts={setContacts} onBack={() => setManageLists(false)} />;
  if (cleanup) return <ContactCleanup T={T} contacts={contacts} setContacts={setContacts} saveContact={saveContact} levels={LV} dupePairs={dupePairs} tab={cleanupTab} setTab={setCleanupTab} onCompare={(p) => setComparePair(p)} onEdit={(c) => setEditing(c)} onBack={() => setCleanup(false)} />;

  // Renew and TxnEdit overlays rendered below as proper components (RenewModal / TxnEditModal)

  if (sel) {
    const c = contacts.find((x) => x.id === sel); if (!c) { queueMicrotask(() => setSel(null)); return null; }
    const printContact = () => { const e = escHtml; return printHTML(`Contact, ${fullName(c)}`, `
      <h1>${e(displayName(c))}</h1><div class="sub">${e(c.type)} · ${e((c.tags || []).join(", "))}</div>
      ${(() => { const links = orgLinksOf(c).map((l) => { const org = contacts.find((x) => x.id === l.contactId); return org ? `${e(fullName(org))}${l.title ? " — " + e(l.title) : ""}` : null; }).filter(Boolean); return links.length ? `<div class="row"><span class="k">Organization${links.length > 1 ? "s" : ""}</span><span>${links.join("<br>")}</span></div>` : ""; })()}
      <div class="row"><span class="k">Email</span><span>${e(c.email)}</span></div>
      ${c.altEmail ? `<div class="row"><span class="k">Alternate email</span><span>${e(c.altEmail)}</span></div>` : ""}
      ${c.cell ? `<div class="row"><span class="k">Cell</span><span>${e(c.cell)}</span></div>` : ""}
      ${c.work ? `<div class="row"><span class="k">Work</span><span>${e(c.work)}</span></div>` : ""}
      ${c.landline ? `<div class="row"><span class="k">Landline</span><span>${e(c.landline)}</span></div>` : ""}
      <div class="row"><span class="k">Address</span><span>${e(c.addr1)}${c.addr2 ? ", " + e(c.addr2) : ""}, ${e(c.city)}, ${e(c.state)} ${e(c.zip)}</span></div>
      <div class="row"><span class="k">Member since</span><span>${fmtDate(c.joined)}</span></div>
      <div class="row"><span class="k">Level</span><span>${e(c.level) || "—"}</span></div>
      <div class="row"><span class="k">Status</span><span>${e(c.status)}</span></div>
      <div class="row"><span class="k">Renews</span><span>${fmtDate(c.renews) || "—"}</span></div>
      <div class="row"><span class="k">Contact preference</span><span>${e(c.commPref)}</span></div>
      ${c.notes ? `<div class="row"><span class="k">Notes</span><span>${e(c.notes)}</span></div>` : ""}
    `); };
    return (
      <ErrorBoundary>
      <>
      <Page T={T} title={displayName(c)} sub={`${c.type || "Individual"}${(() => { const links = orgLinksOf(c).map((l) => { const org = contacts.find((x) => x.id === l.contactId); return org ? (l.title ? l.title + " at " + fullName(org) : fullName(org)) : null; }).filter(Boolean); return links.length ? ", " + links.join("; ") : ""; })()}, member since ${fmtDate(c.joined)}`} back={() => setSel(null)}
        action={<>{/* one main action, a few common ones, the rest (and Delete) in More (build list 57) */}<button onClick={() => setEditing(c)} style={btn(T)}>Edit</button><button onClick={() => (goLetter ? goLetter(c) : setLetterFor(c))} style={btn(T, "secondary")}>Letter</button>{c.email && <button onClick={() => { window.location.href = `mailto:${c.email}`; }} style={btn(T, "secondary")}>Email</button>}<MoreMenu T={T} items={[
          c.addr1 && { label: "Mailing label", onClick: () => sendToLabels && sendToLabels(c) },
          c.level && !c.deceased && { label: "Membership card", onClick: () => printMembershipCard(c) },
          { label: "Print this record", onClick: printContact },
          { label: "Delete", danger: true, onClick: () => {
              // Spell out exactly what else is attached before deleting. Money
              // records (payments/donations) carry the person's NAME, so giving
              // totals and financial reports stay correct after the contact is
              // gone — but volunteer hours, shift signups, and event
              // registrations are linked by id and would be silently orphaned,
              // so those are listed and cleaned up rather than left dangling.
              const nm = fullName(c);
              const myPays = (payments || []).filter((p) => paymentIsFor(p, c)).length;
              const myGifts = (donations || []).filter((d) => donationBelongsTo(d, c)).length;
              const myHours = (volHours || []).filter((h) => h.volId === c.id);
              const hourTotal = myHours.reduce((a, h) => a + (Number(h.hours) || 0), 0);
              const myRegs = (events || []).reduce((a, ev) => a + (ev.regs || []).filter((r) => r.contactId === c.id).length, 0);
              const lines = [];
              if (myPays || myGifts) lines.push(`\u2022 ${myPays + myGifts} payment/donation record${myPays + myGifts === 1 ? "" : "s"} will be KEPT (they stay in your financial reports under this name).`);
              if (myHours.length) lines.push(`• ${hourTotal.toFixed(1)} logged volunteer hour${hourTotal === 1 ? "" : "s"} will be removed from volunteer reports (and put back if you restore the contact).`);
              if (myRegs) lines.push(`\u2022 ${myRegs} event registration${myRegs === 1 ? "" : "s"} will be removed.`);
              lines.push("\u2022 Any family or organization links to them will be cleared.");
              const covered = (contacts || []).filter((x) => x.familyOf === c.id);
              if (covered.length) lines.push(`\u2022 ${covered.length} family member${covered.length === 1 ? " is" : "s are"} covered by their family membership and will no longer be member${covered.length === 1 ? "" : "s"} (restoring ${nm} puts that back).`);
              const msg = `Delete ${nm}?\n\n${lines.join("\n")}\n\nThey go to Settings → Recently deleted, where you can restore them. If you only want to stop mailing them, use the Deceased flag or “No contact” preference instead.`;
              appConfirm(msg).then((ok) => { if (ok) {
                trashContact(c);
                setSel(null); } });
            } },
        ]} /></>}>
        {c.deceased && (
          <div style={{ background: T.surfaceAlt, border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, padding: "10px 14px", fontSize: 12.5, color: T.textMuted, marginBottom: 12, lineHeight: 1.5 }}>
            <b style={{ color: T.text }}>Deceased.</b> This record is kept for history. They are excluded from every mailing, label, envelope, postcard, batch email, and dues reminder, and they don't count toward membership totals.
          </div>
        )}
        {c.level && (levels || []).length > 0 && !(levels || []).some((l) => l.name === c.level) && (
          <div style={{ background: (T.orange || "#c2410c") + "1a", border: `1px solid ${(T.orange || "#c2410c")}55`, borderRadius: T.radiusMd, padding: "10px 14px", fontSize: 12.5, color: T.text, marginBottom: 12, lineHeight: 1.5 }}>
            This contact's membership level is <b>“{c.level}”</b>, which isn't one of your configured levels. Their dues will show as $0 everywhere and they'll be missed by level-filtered reports. Edit them to pick a real level, or add “{c.level}” under Settings → Membership Levels.
          </div>
        )}
        <div className="two-col" style={two}>
          <Panel T={T} title="Contact detail">
            <KV T={T} k="Email" v={c.email} />
            {c.altEmail && <KV T={T} k="Alternate email" v={c.altEmail} />}
            {c.cell && <KV T={T} k="Cell" v={c.cell} />}
            {c.work && <KV T={T} k="Work" v={c.work} />}
            {c.landline && <KV T={T} k="Landline" v={c.landline} />}
            <KV T={T} k="Mailing address" v={<span style={{ textAlign: "right" }}>{c.addr1}{c.addr2 ? `, ${c.addr2}` : ""}<br />{c.city}, {c.state} {c.zip}</span>} />
            {(!isConnection(c) || c.level || c.joined) && <KV T={T} k="Member since" v={fmtDate(c.joined)} />}
            {isConnection(c) && <KV T={T} k="Connection" v={<span style={{ textAlign: "right" }}>{[c.connection.trade, c.connection.company].filter(Boolean).join(" · ") || "Yes"}{c.connection.howKnown ? <><br /><span style={{ fontSize: 12, color: T.textMuted }}>{c.connection.howKnown}</span></> : null}{ctx.setPage && <><br /><button onClick={() => ctx.setPage("connections")} style={linkBtn(T)}>Open Connections</button></>}</span>} />}
            {c.giftedBy && c.giftedBy.name && <KV T={T} k="Gift membership" v={`from ${c.giftedBy.name}${c.giftedBy.date ? " · " + fmtDate(c.giftedBy.date) : ""}`} />}
            {c.planned && c.planned.status && <KV T={T} k="Planned gift" v={<span><Badge T={T} tone={T.accent}>{c.planned.status}</Badge>{c.planned.type ? <span style={{ fontSize: 12, color: T.textMuted }}> {c.planned.type}</span> : null}{c.planned.legacySociety ? <span style={{ fontSize: 12, color: T.textMuted }}> · legacy society</span> : null}</span>} />}
            <KV T={T} k="Contact preference" v={c.commPref} />
            {c.noSolicit && <KV T={T} k="Solicitations" v="No appeals or renewal requests" />}
            {(c.addressee || "").trim() && <KV T={T} k="Addressee on mail" v={c.addressee} />}
            {(c.salutation || "").trim() && <KV T={T} k="Greeting" v={`Dear ${c.salutation}`} />}
            {c.emailOptOut && <KV T={T} k="Batch email" v="Excluded from email sends" />}
            {(!isConnection(c) || c.level) && <KV T={T} k="Status" v={<Badge T={T} tone={c.status === "active" || c.status === "lifetime" ? T.green : c.status === "due" ? T.orange : c.status === "lapsed" ? T.red : T.orange}>{c.status}</Badge>} />}
            <KV T={T} k="Tags" v={<span style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>{(c.tags || []).map((t) => <Badge key={t} T={T}>{t}</Badge>)}</span>} />
            {c.notes && <KV T={T} k="Notes" v={c.notes} />}
            {(ctx.customFields || []).filter((f) => customFieldValue(c, f)).map((f) => <KV key={f.id} T={T} k={f.label} v={customFieldValue(c, f)} />)}
            {c.type === "Individual" && <OrgLinksPanel T={T} person={c} contacts={contacts} onChange={saveContact} createOrg={(o) => { saveContact(o); return o.id; }} openContact={setSel} />}
          </Panel>
          <div>
            {c.level && (
              <Panel T={T} title="Membership">
                <KV T={T} k="Level" v={c.level ? <span>{c.level} <span style={{ color: hasDuesOverride(c) ? T.orange : T.textMuted }}>{"—"} {money(duesForContact(c, LV))}{hasDuesOverride(c) ? " (custom rate)" : ""}</span></span> : c.level} />
                <KV T={T} k="Status" v={<Badge T={T} tone={c.status === "active" || c.status === "lifetime" ? T.green : c.status === "due" ? T.orange : c.status === "lapsed" ? T.red : T.orange}>{c.status}</Badge>} />
                <KV T={T} k="Member since" v={fmtDate(c.joined)} />
                {c.memberNo && <KV T={T} k="Member #" v={c.memberNo} />}
                {(() => { const vs = (ctx.visitorLog || []).filter((v) => v.memberId === c.id); if (!vs.length) return null; const fy = fiscalYearRange(0); const yr = vs.filter((v) => v.date >= fy.from && v.date <= fy.to).length; const last = vs.map((v) => v.date).sort().pop(); return <KV T={T} k="Museum visits" v={`${yr} this year \u00b7 last ${fmtAnyDate(last)}`} />; })()}
                <KV T={T} k="Renews" v={isLifetime(c) ? "—" : (fmtDate(c.renews) || "—")} />
                {c.familyOf && (() => { const p = (contacts || []).find((x) => x.id === c.familyOf); return (
                  <div style={{ marginTop: 10, fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>
                    Covered by {p ? <button onClick={() => setSel(p.id)} style={{ ...linkBtn(T), fontSize: 12.5 }}>{fullName(p)}</button> : "another member"}{"\u2019"}s family membership {"\u2014"} no dues of their own. Renew it on {p ? fullName(p) : "the primary member"}{"\u2019"}s page; this record follows automatically.
                  </div>); })()}
                {!c.familyOf && (c.status === "due" || c.status === "lapsed") && (
                  <div style={{ marginTop: 10 }}>
                    <button onClick={() => setRenewDialog({ contact: c })} style={btn(T)}>{c.status === "due" ? "Mark dues paid" : "Renew now"}</button>
                  </div>
                )}
              </Panel>
            )}
            {c.type === "Organization" && <OrgPeoplePanel T={T} org={c} contacts={contacts} saveContact={saveContact} openContact={setSel} />}
            {(() => {
              const gifts = (donations || []).filter((d) => donationBelongsTo(d, c));
              const total = gifts.reduce((a, g) => a + (Number(g.amount) || 0), 0);
              const ackLetter = (g) => { if (setDonations) ackGift(g, c, ctx, setDonations); };
              const delDonation = (g) => {
                appConfirm(`Delete this ${money(g.amount)} gift to ${g.fund || "the general fund"} from ${fmtAnyDate(g.date)}?\n\nIt will be removed from giving totals and reports. You can restore it from Settings → Recently deleted.`).then((ok) => {
                  if (!ok) return;
                  if (ctx.binPut) ctx.binPut({ kind: "donation", label: `${money(g.amount)} gift from ${g.contact || fullName(c)} (${fmtAnyDate(g.date)})`, record: g });
                  if (setDonations) { setDonations((prev) => prev.filter((x) => x.id !== g.id)); }
                  if (addActivity) addActivity({ kind: "donation_deleted", who: fullName(c), desc: `Deleted donation ${money(g.amount)} on ${g.date} (${g.fund})` });
                });
              };
              return (
                <Panel T={T} title="Giving" head={<span style={{ display: "flex", gap: 10, alignItems: "center" }}>{gifts.length > 0 && <Badge T={T} tone={T.accent}>{money(total)} total</Badge>}<button onClick={() => setDonateFor(c)} style={linkBtn(T)}>Record donation</button></span>}>
                  {gifts.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No gifts recorded for this contact.</p> : gifts.map((g) => {
                    const tributeNotice = () => printTributeNotice(g, c, (entry) => { if (setDonations) setDonations((prev) => prev.map((x) => x.id === g.id ? { ...x, tributeNotified: entry.date } : x)); });
                    return (
                    <div key={g.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
                      <div>
                        <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800 }}>{isInkind(g) && !(Number(g.amount) > 0) ? "In-kind gift" : money(g.amount)}</div>
                        <div style={muted2(T)}>{fmtAnyDate(g.date)} · {g.fund}{g.method ? " · " + g.method : ""}</div>
                        {isInkind(g) && g.desc && <div style={{ fontSize: 12, color: T.text, marginTop: 2 }}>{g.desc}{g.condition ? ` · ${g.condition}` : ""}</div>}
                        {g.tribute && <div style={{ fontSize: 11.5, color: T.accent, marginTop: 2 }}>{g.tribute === "memory" ? "In memory of" : "In honor of"} {g.honoree}{g.notify ? ` · notify ${g.notify}` : ""}</div>}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                        {g.ack ? <Badge T={T} tone={T.green}>{g.ackDate ? `thanked ${fmtAnyDate(g.ackDate)}` : "acknowledged"}</Badge> : <button onClick={() => ackLetter(g)} style={linkBtn(T)}>{isInkind(g) ? "Print receipt" : "Send letter"}</button>}
                        {!isInkind(g) && g.ack && g.ackCopy && <button onClick={() => printHTML(`Acknowledgment (copy), ${g.contact || ""}`, unpackAck(g.ackCopy, (ctx || {}).ackImages))} style={linkBtn(T)}>Reprint letter</button>}
                        {isInkind(g) && g.ack && <button onClick={() => printInkindReceipt(g, c)} style={linkBtn(T)}>Reprint receipt</button>}
                        {g.tribute && g.tributeNotified && <Badge T={T} tone={T.green}>family notified {fmtAnyDate(g.tributeNotified)}</Badge>}
                        {g.tribute && <button onClick={tributeNotice} style={linkBtn(T)}>{g.tributeNotified ? "Reprint tribute notice" : "Tribute notice"}</button>}
                        <div style={{ display: "flex", gap: 6 }}>
                          <button onClick={() => isInkind(g) ? setGiftEdit({ ...g }) : setTxnEdit({ kind: "donation", rec: { ...g } })} style={linkBtn(T)}>Edit</button>
                          <button onClick={() => delDonation(g)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </Panel>
              );
            })()}
            {c.level && (() => {
              const dues = (payments || []).filter((p) => p.src === "dues" && paymentIsFor(p, c));
              const delDues = (p) => {
                appConfirm(`Delete this ${money(p.amt)} dues payment from ${fmtAnyDate(p.date)}?\n\nIt will be removed from financial reports. You can restore it from Settings → Recently deleted.`).then((ok) => {
                  if (!ok) return;
                  if (ctx.binPut) ctx.binPut({ kind: "payment", label: `${money(p.amt)} dues payment from ${p.who || fullName(c)} (${fmtAnyDate(p.date)})`, record: p });
                  if (setPayments) setPayments((prev) => prev.filter((x) => x.id !== p.id));
                  if (addActivity) addActivity({ kind: "dues_deleted", who: fullName(c), desc: `Deleted dues payment ${money(p.amt)} on ${p.date}` });
                });
              };
              return (
                <Panel T={T} title="Dues history" head={dues.length > 0 ? <Badge T={T} tone={T.green}>{money(dues.reduce((a,p)=>a+(Number(p.amt)||0),0))} total</Badge> : null}>
                  {dues.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No dues payments recorded.</p> : dues.map((p) => (
                    <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                      <div>
                        <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700 }}>{money(p.amt)}</div>
                        <div style={muted2(T)}>{fmtAnyDate(p.date)}{p.type ? " · " + p.type : ""}{p.what ? " · " + p.what : ""}{p.receiptNo ? " · #" + p.receiptNo : ""}</div>
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        {p.ack === false && <button onClick={() => ackDues(p, c, ctx)} style={btn(T, "secondary", "sm")}>Print thank-you</button>}
                        {p.ack === true && <span style={{ fontSize: 11.5, color: T.green }} title={p.ackTemplate || ""}>{"\u2713"} thanked</span>}
                        <button onClick={() => setTxnEdit({ kind: "payment", rec: { ...p } })} style={linkBtn(T)}>Edit</button>
                        <button onClick={() => delDues(p)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
                      </div>
                    </div>
                  ))}
                </Panel>
              );
            })()}
            {(() => {
              const mine = (ctx.tasks || []).filter((t) => t && t.contactId === c.id && !t.done).sort((a, b) => String(a.due || "9999").localeCompare(String(b.due || "9999")));
              if (!mine.length) return null;
              return (
                <Panel T={T} title="Open tasks" head={<button onClick={() => ctx.setPage && ctx.setPage("tasks")} style={linkBtn(T)}>Tasks</button>}>
                  {mine.map((t) => (
                    <div key={t.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
                      <span style={{ color: T.text }}>{t.title}</span><span style={{ color: T.textMuted, whiteSpace: "nowrap" }}>{t.due ? `due ${fmtAnyDate(t.due)}` : ""}</span>
                    </div>))}
                </Panel>
              );
            })()}
            {(c.terms || []).length > 0 && (
              <Panel T={T} title="Membership history" head={<Badge T={T}>{c.terms.length} term{c.terms.length === 1 ? "" : "s"}</Badge>}>
                {c.terms.slice().sort((a, b) => String(b.start || "").localeCompare(String(a.start || ""))).map((t) => (
                  <div key={t.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
                    <span><strong style={{ color: T.text }}>{({ new: "Joined", renewal: "Renewed", rejoin: "Rejoined", upgrade: "Upgraded", downgrade: "Downgraded", unknown: "Member" })[t.kind] || t.kind}</strong> {"\u00b7"} {t.level}{t.gift ? " (gift)" : ""}{t.reconstructed ? <span style={{ color: T.textMuted, fontSize: 11.5 }}> {"\u00b7"} rebuilt from dues history</span> : null}</span>
                    <span style={{ color: T.textMuted, whiteSpace: "nowrap" }}>{fmtAnyDate(t.start)} {"\u2013"} {t.end ? fmtAnyDate(t.end) : "no end"}{t.amount ? ` \u00b7 ${money(t.amount)}` : t.tender ? ` \u00b7 ${t.tender}` : ""}</span>
                  </div>
                ))}
                {c.lapseReason && <p style={{ fontSize: 12, color: T.textMuted, margin: "8px 0 0" }}>Lapsed {fmtAnyDate(c.lapseReason.date)}: {c.lapseReason.reason}</p>}
              </Panel>
            )}
            {(() => {
              // Pledges: several per contact, each paid by gifts marked "toward" it
              const pls = pledgesOf(c);
              const setPledges = (list) => { const rest = { ...c }; delete rest.pledge; saveContact({ ...rest, pledges: list }); };
              const asReal = (list) => list.map((x) => x.id === "legacy" ? { ...x, id: pledgeId(), legacyCount: true } : x);
              const close = (p, how) => {
                const st = pledgeStatus(p, c, donations, donationBelongsTo);
                const msg = how === "written off" ? `Write off the remaining ${money(st.balance || 0)} of this pledge and close it?` : "Mark this pledge as complete? It stops showing as due.";
                appConfirm(msg).then((ok) => { if (!ok) return; setPledges(asReal(pls).map((x, i) => (pls[i].id === p.id ? { ...x, status: how, closed: todayISO(), ...(how === "written off" ? { writtenOff: st.balance || 0 } : {}) } : x))); });
              };
              return (
                <Panel T={T} title="Pledges" head={<button onClick={() => setPledgeFor({ c, p: null })} style={linkBtn(T)}>+ Add pledge</button>}>
                  {pls.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No pledges. Add one to track a commitment paid over time.</p> : pls.map((p) => {
                    const st = pledgeStatus(p, c, donations, donationBelongsTo);
                    const pct = p.total > 0 ? Math.min(100, Math.round((st.paid / p.total) * 100)) : 0;
                    const open = isOpen(p);
                    return (
                      <div key={p.id} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                          <span style={{ fontWeight: 700, color: T.text, fontSize: 13.5 }}>{money(p.amount)} {p.frequency === "once" ? "one-time" : p.frequency}{p.fund ? ` \u00b7 ${p.fund}` : ""}{p.note ? <span style={{ fontWeight: 400, color: T.textMuted }}> {"\u00b7"} {p.note}</span> : null}</span>
                          <Badge T={T} tone={!open ? T.textMuted : st.overdue ? T.orange : T.green}>{!open ? (p.status === "written off" ? "written off" : "complete") : st.overdue ? "payment overdue" : "open"}</Badge>
                        </div>
                        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 3 }}>{money(st.paid)} paid{p.total > 0 ? ` of ${money(p.total)} \u00b7 balance ${money(st.balance)}` : ""}{open && st.nextDue ? ` \u00b7 next payment ${fmtAnyDate(st.nextDue)}` : ""}{p.id === "legacy" ? " \u00b7 counts every gift since the start date" : ""}</div>
                        {p.total > 0 && <div style={{ height: 6, background: T.surfaceAlt, borderRadius: 4, overflow: "hidden", marginTop: 5 }}><div style={{ width: `${pct}%`, height: "100%", background: T.accent }} /></div>}
                        <div style={{ display: "flex", gap: 10, marginTop: 5 }}>
                          <button onClick={() => setPledgeFor({ c, p })} style={linkBtn(T)}>Edit</button>
                          {open && <button onClick={() => close(p, "closed")} style={linkBtn(T)}>Mark complete</button>}
                          {open && p.total > 0 && st.balance > 0 && <button onClick={() => close(p, "written off")} style={{ ...linkBtn(T), color: T.red }}>Write off balance</button>}
                        </div>
                      </div>
                    );
                  })}
                </Panel>
              );
            })()}
            {(c.tags || []).includes("Volunteer") && (() => {
              const v = c.vol || {};
              return (
                <Panel T={T} title="Volunteer" head={<Badge T={T} tone={v.status === "Active" ? T.green : v.status === "Prospective" ? T.orange : T.textMuted}>{v.status || "Active"}</Badge>}>
                  <KV T={T} k="Roles" v={<span style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>{(v.roles || []).length ? v.roles.map((r) => <Badge key={r} T={T}>{r}</Badge>) : "—"}</span>} />
                  <KV T={T} k="Skills" v={(v.skills || []).join(", ") || "—"} />
                  <KV T={T} k="Availability" v={`${(v.days || []).join(", ") || "—"}${v.freq ? " · " + v.freq : ""}`} />
                  {v.startDate && <KV T={T} k="Volunteer since" v={fmtDate(v.startDate)} />}
                  {v.bgCheck && (() => { const bs = bgCheckState(v); return <KV T={T} k="Background check" v={<span>{bs.state === "expired" ? <Badge T={T} tone={T.red}>expired</Badge> : bs.state === "soon" ? <Badge T={T} tone={T.orange}>renew in {bs.days}d</Badge> : <Badge T={T} tone={T.green}>on file</Badge>}{v.bgCheckDate ? <span style={{ fontSize: 12, color: T.textMuted }}> {fmtDate(v.bgCheckDate)}{v.bgCheckExpires ? " → " + fmtDate(v.bgCheckExpires) : ""}</span> : null}</span>} />; })()}
                  {v.emergencyName && <KV T={T} k="Emergency contact" v={`${v.emergencyName}${v.emergencyPhone ? " · " + v.emergencyPhone : ""}`} />}
                  {v.causes && <KV T={T} k="Causes they care about" v={v.causes} />}
                  {v.joy && <KV T={T} k="How they want to help" v={v.joy} />}
                  {v.buddy && <KV T={T} k="Team preference" v={v.buddy} />}
                  {v.notes && <KV T={T} k="Volunteer notes" v={v.notes} />}
                  <div style={{ marginTop: 10 }}><button onClick={() => setEditing(c)} style={btn(T, "secondary", "sm")}>Edit volunteer details</button></div>
                </Panel>
              );
            })()}
            {c.type === "Individual" && <SpousePanel T={T} contact={c} contacts={contacts} onChange={saveContact} saveOther={saveContact} onOpen={setSel} />}
            {(/family/i.test(c.level || "") || (c.family || []).length > 0) && <FamilyPanel T={T} contact={c} contacts={contacts} onChange={saveContact} onOpen={setSel} />}
            {(() => {
              const hh = findHouseholds(contacts).find((g) => g.some((m) => m.id === c.id));
              if (!hh || hh.length < 2) return null;
              const others = hh.filter((m) => m.id !== c.id);
              return (
                <Panel T={T} title="Household" head={<Badge T={T}>{hh.length} at this address</Badge>}>
                  <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 8px" }}>Other contacts sharing this mailing address:</p>
                  {others.map((m) => (
                    <div key={m.id} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
                      <span style={{ fontWeight: 600 }}>{fullName(m)}</span>
                      <button onClick={() => setSel(m.id)} style={linkBtn(T)}>View</button>
                    </div>
                  ))}
                </Panel>
              );
            })()}
            <ContactAttachments T={T} contact={c} saveContact={saveContact} />
            <CommLogPanel T={T} contact={c} saveContact={saveContact} />
            <ContactTimeline T={T} contact={c} donations={donations} payments={payments} volHours={volHours} events={events} activityLog={activityLog} />
          </div>
        </div>
      </Page>
      {pledgeFor && pledgeFor.c.id === c.id && <PledgeModal T={T} contact={c} pledge={pledgeFor.p} onSave={(pl) => { const list = pledgesOf(c).filter((x) => x.id !== (pledgeFor.p && pledgeFor.p.id)).map((x) => x.id === "legacy" ? { ...x, id: pledgeId(), legacyCount: true } : x); const rest = { ...c }; delete rest.pledge; saveContact({ ...rest, pledges: [...list, pl] }); setPledgeFor(null); }} onClose={() => setPledgeFor(null)} />}
      {renewDialog && <RenewModal T={T} contact={renewDialog.contact} duesOf={duesOf} nextRenewDate={nextRenewDate} proratedDues={proratedDues} saveContact={saveContact} setPayments={setPayments} addActivity={addActivity} onClose={() => setRenewDialog(null)} />}
      {txnEdit && <TxnEditModal T={T} kind={txnEdit.kind} rec={txnEdit.rec} setDonations={setDonations} setPayments={setPayments} addActivity={addActivity} onClose={() => setTxnEdit(null)} />}
      {giftEdit && <DonationEntryModal T={T} contacts={contacts} initial={giftEdit} onSave={(d) => { setDonations((prev) => prev.map((x) => x.id === d.id ? d : x)); if (addActivity) addActivity({ kind: "donation_edited", who: d.contact, desc: `Edited in-kind gift on ${d.date}` }); setGiftEdit(null); }} onClose={() => setGiftEdit(null)} />}
      </>
      </ErrorBoundary>
    );
  }

  const blank = { id: "c" + Date.now(), first: "", last: "", org: "", type: "Individual", email: "", altEmail: "", cell: "", work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: [], level: "", status: "", joined: todayISO(), renews: "", commPref: "Email", emailOptOut: false, notes: "" };
  return (
    <Page T={T} title="Contacts" help={HELP.contacts} sub="Everyone the society deals with: members, donors, volunteers, vendors, and any custom lists you create."
      action={<><button onClick={() => {
        const e = escHtml;
        const list = rows || filtered || [];
        const label = tag !== "All" ? `${tag} list` : "All contacts";
        printHTML(`Contact list \u2014 ${label}`, `
          <h1>${e(label)}</h1><div class="sub">${list.length} contact${list.length === 1 ? "" : "s"}${q ? ` matching \u201c${e(q)}\u201d` : ""} \u00b7 ${fmtDate(todayISO())}</div>
          <table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Level</th><th>City</th></tr></thead><tbody>
          ${list.map((c) => `<tr><td>${e(displayName(c))}${c.deceased ? " <em style=\"color:#64748b\">(deceased)</em>" : ""}</td><td>${e(c.cell || c.work || c.landline || "")}</td><td>${e(c.email || "")}</td><td>${e(c.level || "")}</td><td>${e([c.city, c.state].filter(Boolean).join(", "))}</td></tr>`).join("")}
          </tbody></table>`);
      }} style={btn(T, "secondary")} title="Print the list exactly as filtered and sorted right now — a call sheet or sign-in list">Print list</button><button onClick={() => setManageLists(true)} style={btn(T, "secondary")}>Manage lists</button><button onClick={() => setCleanup(true)} style={btn(T, "secondary")}>Clean up contacts{dupePairs.length || flaggedCount ? ` (${dupePairs.length + flaggedCount})` : ""}</button><button onClick={() => setEditing(blank)} style={btn(T)}>+ New contact</button></>}>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "flex-end", position: "relative", zIndex: 2 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, nickname, email, phone, or tag" style={{ flex: 1, minWidth: 220, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box" }} />
        <div style={{ width: 200 }}>
          <Select T={T} label="List / tag" value={tag} onChange={setTag} options={tags} />
        </div>
        <div style={{ width: 170 }} data-contacts-membership>
          <Select T={T} label="Membership" value={memFilter} onChange={setMemFilter} options={[{ value: "all", label: "Anyone" }, { value: "members", label: "Members" }, { value: "nonmembers", label: "Non-members" }, { value: "current", label: "Current" }, { value: "due", label: "Renewal due" }, { value: "lapsed", label: "Lapsed" }, { value: "lifetime", label: "Lifetime" }]} />
        </div>
        <div style={{ width: 190 }} data-contacts-show>
          <Select T={T} label="Show" value={show} onChange={setShow} options={[{ value: "all", label: "Everyone" }, { value: "connections", label: "Connections only" }, { value: "noconnections", label: "Leave out connections" }]} />
        </div>
      </div>
      {(recentContacts || []).length > 0 && !q && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <span style={{ fontSize: 11.5, color: T.textDim, marginRight: 4 }}>Recent:</span>
          {recentContacts.map((id) => contacts.find((x) => x.id === id)).filter(Boolean).map((rc) => (
            <button key={rc.id} onClick={() => setSel(rc.id)} style={{ border: `1px solid ${T.border}`, background: T.surface, color: T.text, borderRadius: 99, padding: "3px 10px", fontSize: 12, cursor: "pointer" }}>{displayName(rc)}</button>
          ))}
        </div>
      )}
      <Panel T={T} pad={6}>
          {/* row buttons show on hover or keyboard focus (0.9.118, build list 57); a flagged bad address stays visible */}
          <style>{`.hrow .row-act{opacity:0;transition:opacity .12s}.hrow:hover .row-act,.hrow:focus-within .row-act,.row-act:focus-visible{opacity:1}@media (hover:none){.hrow .row-act{opacity:1}}`}</style>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr>
            {[["name", "Name"], ["membership", "Membership"], ["city", "City"], ["tags", "Tags"]].map(([col, label]) => (
              <Th key={col} T={T}>
                <button onClick={() => toggleSort(col)} style={{ background: "none", border: "none", padding: 0, font: "inherit", color: sortBy === col ? T.accent : T.textMuted, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, textTransform: "uppercase", letterSpacing: ".5px", fontSize: 11 }}>
                  {label}<span style={{ fontSize: 9, opacity: sortBy === col ? 1 : 0.35 }}>{sortBy === col ? (sortDir === "asc" ? "▲" : "▼") : "▲"}</span>
                </button>
              </Th>
            ))}
            <Th T={T}>Actions</Th>
            <Th T={T}>{""}</Th>
          </tr></thead>
          <tbody>
            {pagedRows.map((c) => (
              <tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setSel(c.id)}>
                <Td T={T} name>{displayName(c)}{c.type === "Organization" && <span style={{ fontSize: 11, color: T.textDim, fontWeight: 400 }}> · organization</span>}{c.deceased && <span style={{ fontSize: 11, color: T.textDim, fontWeight: 400 }}> · deceased</span>}</Td>
                <Td T={T}>{(() => { const st = memState(c); if (st === "none") return <span style={{ color: T.textDim }}>{"\u2014"}</span>;
                  const tone = st === "current" || st === "lifetime" ? T.green : st === "due" ? T.orange : T.red;
                  const word = { current: "Current", due: "Renewal due", lapsed: "Lapsed", lifetime: "Lifetime" }[st];
                  return <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span><Badge T={T} tone={tone}>{word}</Badge> <span style={{ fontSize: 12, color: T.textMuted }}>{c.level}</span></span>{st !== "lifetime" && c.renews ? <span style={{ fontSize: 11, color: T.textDim }}>renews {fmtDate(c.renews)}</span> : null}</span>; })()}</Td>
<Td T={T}>{[c.city, c.state].filter(Boolean).join(", ")}</Td>
                <Td T={T}><span style={{ display: "flex", gap: 5 }}>{(c.tags || []).map((t) => <Badge key={t} T={T}>{t}</Badge>)}</span></Td>
                <Td T={T}>
                  <span style={{ display: "flex", gap: 6 }}>
                    <button className="row-act"
                      onClick={(e) => { e.stopPropagation(); setDonateFor(c); }}
                      title={`Record a donation from ${fullName(c)}`} aria-label={`Record a donation from ${fullName(c)}`}
                      style={{ border: `1px solid ${T.accent}55`, background: "transparent", color: T.accent, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                      $ Donation
                    </button>
                    <button className={c.addressBad ? undefined : "row-act"}
                      onClick={(e) => { e.stopPropagation(); saveContact({ ...c, addressBad: !c.addressBad }); }}
                      title={c.addressBad ? "Address flagged bad — click to clear" : "Mark this address as bad (removes from mailing lists until fixed)"}
                      style={{ border: `1px solid ${c.addressBad ? (T.red || "#dc2626") : T.border}`, background: c.addressBad ? (T.red || "#dc2626") : "transparent", color: c.addressBad ? "#fff" : T.textMuted, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                      {c.addressBad ? "✉ Bad address" : "✉"}
                    </button>
                  </span>
                </Td>
                <Td T={T}><span style={{ color: T.textDim, fontSize: 18 }}>›</span></Td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div style={{ padding: "22px 10px", textAlign: "center", color: T.textMuted, fontSize: 13 }}>No contacts match.</div>}
        {rows.length > PER_PAGE && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 10px 4px", borderTop: `1px solid ${T.border}`, marginTop: 6 }}>
            <span style={{ fontSize: 12, color: T.textMuted }}>Showing {safePage * PER_PAGE + 1}–{Math.min(safePage * PER_PAGE + PER_PAGE, rows.length)} of {rows.length}</span>
            <span style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setPage(Math.max(0, safePage - 1))} disabled={safePage === 0} style={{ ...btn(T, "secondary", "sm"), opacity: safePage === 0 ? 0.4 : 1 }}>‹ Prev</button>
              <span style={{ fontSize: 12, color: T.textMuted, alignSelf: "center" }}>Page {safePage + 1} of {pageCount}</span>
              <button onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))} disabled={safePage >= pageCount - 1} style={{ ...btn(T, "secondary", "sm"), opacity: safePage >= pageCount - 1 ? 0.4 : 1 }}>Next ›</button>
            </span>
          </div>
        )}
      </Panel>
    </Page>
  );
}
// ── attachments on a contact: signed forms, correspondence, photos (stored inline) ──
// ── Contact Timeline: chronological history of every interaction ──
// Plain words for the activity log's internal kinds (0.9.115: the timeline showed "status_change").
const ACTIVITY_LABELS = {
  status_change: "Status changed", renewal: "Membership renewed", contact_saved: "Record edited", contact: "Record changed",
  donation_added: "Donation recorded", donation_edited: "Donation edited", donation_deleted: "Donation deleted",
  dues_edited: "Dues payment edited", dues_deleted: "Dues payment deleted", restored: "Restored", deposit: "Bank deposit",
  data_fixup: "Data corrected", merge: "Records merged", undo: "Change undone", letter: "Letter", email: "Email", ack: "Thank-you",
};
const activityLabel = (k) => ACTIVITY_LABELS[k] || (k ? String(k).replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()) : "Activity");
function ContactTimeline({ T, contact, donations, payments, volHours, events, activityLog }) {
  const [expanded, setExpanded] = useState(false);
  const { mailLog, visitorLog } = React.useContext(HestiaCtx) || {};
  const c = contact;
  const name = fullName(c);
  const items = useMemo(() => {
    const list = [];
    // Dues payments
    (payments || []).filter((p) => paymentIsFor(p, c)).forEach((p) => {
      // shop sales, tickets and refunds all used to read "Dues payment"
      const kind = p.src === "sale" || /^Shop sale/.test(p.what || "") ? "Shop sale" : p.src === "event" ? "Event ticket" : p.src === "grant" ? "Grant" : !p.src || p.src === "dues" ? "Dues payment" : "Payment";
      const refund = p.refund || Number(p.amt) < 0;
      list.push({ date: p.date, icon: p.src === "sale" ? "\u{1F6CD}\uFE0F" : "🎫", label: refund ? `Refund: ${kind.toLowerCase()}` : kind, detail: `${money(p.amt)} by ${p.type || "unknown"}`, id: "p" + p.id });
    });
    // Donations
    (donations || []).filter((d) => donationBelongsTo(d, c)).forEach((d) => {
      list.push({ date: d.date, icon: "🎁", label: "Donation", detail: `${money(d.amount)} to ${d.fund || "general"}${d.ack ? " (acknowledged)" : ""}`, id: "d" + d.id });
    });
    // Volunteer hours
    (volHours || []).filter((h) => h.volId === c.id).forEach((h) => {
      list.push({ date: h.date, icon: "🙋", label: "Volunteer hours", detail: `${h.hours}h${h.role ? " — " + h.role : ""}${h.notes ? " · " + h.notes : ""}`, id: "vh" + h.id });
    });
    // Event attendance
    (events || []).forEach((ev) => {
      (ev.regs || []).filter((r) => r.contactId === c.id).forEach((r) => {
        list.push({ date: ev.date, icon: "📅", label: r.attended ? "Attended event" : "Registered for event", detail: ev.name || ev.title || "", id: "ev" + ev.id + r.id });
      });
    });
    // Activity log entries mentioning this contact
    (activityLog || []).filter((a) => a.who === name).forEach((a) => {
      list.push({ date: a.ts ? todayISO(new Date(a.ts)) : "", icon: "📋", label: activityLabel(a.kind), detail: a.desc, id: "al" + a.id });
    });
    // Soft credits: gifts where this person is recognized (the money is the donor's)
    (donations || []).filter((d) => d && d.softCreditId === c.id).forEach((d) => {
      list.push({ date: d.date, icon: "\u{1F91D}", label: "Soft credit", detail: `${money(d.amount)} from ${d.contact || "a donor"}`, id: "sc" + d.id });
    });
    // Museum visits recorded against this member (Visitor Log → Member visit)
    (visitorLog || []).filter((v) => v && v.memberId === c.id).forEach((v) => {
      list.push({ date: v.date, icon: "\u{1F3DB}\uFE0F", label: "Museum visit", detail: `${visitorTotal(v)} in the party`, id: "mv" + v.id });
    });
    // Mailing history: letters, postcards, thank-yous, renewal notices marked as sent
    (mailLog || []).filter((e) => e && (e.ids || []).includes(c.id)).forEach((e) => {
      list.push({ date: e.date, icon: e.kind === "email" ? "\u2709\uFE0F" : e.kind === "ack" ? "\u{1F48C}" : "\u{1F4EC}", label: MAIL_KINDS[e.kind] || "Mailing", detail: e.name || e.template || "", id: "ml" + e.id });
    });
    // Communication log
    (c.commLog || []).forEach((entry, i) => {
      list.push({ date: entry.date, icon: entry.type === "call" ? "📞" : entry.type === "email" ? "✉" : entry.type === "meeting" ? "🤝" : "💬", label: (entry.type || "Note").charAt(0).toUpperCase() + (entry.type || "note").slice(1), detail: entry.note, id: "cl" + i });
    });
    // Sort on the NORMALIZED date. Payment/donation records can still carry
    // legacy "Aug 12, 2026" strings, and comparing those against ISO dates as
    // plain text shuffles the timeline into the wrong order.
    list.sort((a, b) => (toISODate(b.date) || b.date || "").localeCompare(toISODate(a.date) || a.date || ""));
    return list;
  }, [c, donations, payments, volHours, events, activityLog, mailLog, visitorLog]);
  const shown = expanded ? items : items.slice(0, 8);
  if (items.length === 0) return null;
  return (
    <Panel T={T} title="Timeline" head={<Badge T={T}>{items.length}</Badge>}>
      {shown.map((it) => (
        <div key={it.id} style={{ display: "flex", gap: 10, padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
          <span style={{ flexShrink: 0, fontSize: 15 }}>{it.icon}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: T.text }}>{it.label}</div>
            <div style={{ color: T.textMuted, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.detail}</div>
          </div>
          <span style={{ flexShrink: 0, fontSize: 11, color: T.textDim, whiteSpace: "nowrap" }}>{fmtAnyDate(it.date)}</span>
        </div>
      ))}
      {items.length > 8 && !expanded && <button onClick={() => setExpanded(true)} style={linkBtn(T)}>Show all {items.length} entries</button>}
    </Panel>
  );
}
// ── Communication Log: record calls, emails, meetings, notes per contact ──
function CommLogPanel({ T, contact, saveContact }) {
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState("call");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayISO());
  const log = contact.commLog || [];
  const add = () => {
    if (!note.trim()) return;
    const entry = { date, type, note: note.trim() };
    saveContact({ ...contact, commLog: [entry, ...log] });
    setNote(""); setAdding(false);
  };
  const remove = (i) => { appConfirm("Remove this logged interaction?").then((ok) => { if (ok) saveContact({ ...contact, commLog: log.filter((_, j) => j !== i) }); }); };
  return (
    <Panel T={T} title="Communication log" head={<button onClick={() => setAdding(!adding)} style={linkBtn(T)}>{adding ? "Cancel" : "+ Log"}</button>}>
      {adding && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12, padding: 10, background: T.surfaceAlt, borderRadius: T.radiusMd }}>
          <div style={{ display: "flex", gap: 8 }}>
            <select value={type} onChange={(e) => setType(e.target.value)} style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surface, padding: "6px 8px", fontSize: 13, color: T.text }}>
              <option value="call">Phone call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="note">Note</option>
            </select>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surface, padding: "6px 8px", fontSize: 13, color: T.text }} />
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="What was discussed?" style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surface, padding: "8px 10px", fontSize: 13, color: T.text, resize: "vertical" }} />
          <button onClick={add} disabled={!note.trim()} style={{ ...btn(T, "primary", "sm"), alignSelf: "flex-end", opacity: note.trim() ? 1 : 0.5 }}>Save</button>
        </div>
      )}
      {log.length === 0 && !adding && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No logged interactions yet.</p>}
      {log.map((entry, i) => (
        <div key={i} style={{ display: "flex", gap: 10, padding: "7px 0", borderBottom: "1px solid " + T.border, fontSize: 13 }}>
          <span style={{ flexShrink: 0, fontSize: 14 }}>{entry.type === "call" ? "📞" : entry.type === "email" ? "✉" : entry.type === "meeting" ? "🤝" : "💬"}</span>
          <div style={{ flex: 1 }}>
            <div style={{ color: T.text }}>{entry.note}</div>
            <div style={{ fontSize: 11, color: T.textDim }}>{fmtAnyDate(entry.date)} · {entry.type}</div>
          </div>
          <button onClick={() => remove(i)} style={{ ...linkBtn(T), color: T.red, fontSize: 11, flexShrink: 0 }}>Remove</button>
        </div>
      ))}
    </Panel>
  );
}
// ── Organizations a person is connected to ─────────────────────────────────
// Used in TWO places with the same UI so there's only one way to do this:
//   \u2022 the contact's page  \u2014 onChange={saveContact}, saves immediately
//   \u2022 the contact's edit form \u2014 onChange={setC}, stages until Save
// The search is NEVER disabled. It used to switch off when no contact had
// Type = "Organization" \u2014 which is the normal state after a CSV import,
// since every imported row comes in as an Individual. The box simply would
// not accept a click and said nothing useful, so the whole feature looked
// broken. Now you can always type, and if the organization isn't a contact
// yet you can create it from right here.
function OrgLinksPanel({ T, person, contacts, onChange, createOrg, openContact }) {
  const links = orgLinksOf(person);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  // Search EVERY contact, not just ones already typed as "Organization".
  // Deciding for the user which of their records "count" as an organization
  // was wrong: depending on how a record was entered or imported it might be
  // typed Individual, carry a person's name alongside the business name, or
  // have no type at all \u2014 and it would silently never appear, leaving only
  // "Create", which would make a duplicate of something they already had.
  // Now everything is findable; organizations sort first, and connecting a
  // record that isn't typed as one marks it as an organization.
  const pool = (contacts || []).filter((x) => x.id !== person.id && !links.some((l) => l.contactId === x.id));
  const isOrg = (x) => x.type === "Organization";
  const hasOrgName = (x) => !!(x.org || "").trim();
  const ql = q.trim().toLowerCase();
  const hay = (o) => `${fullName(o)} ${o.org || ""} ${o.first || ""} ${o.last || ""} ${o.city || ""} ${o.email || ""}`.toLowerCase();
  const rank = (x) => isOrg(x) ? 0 : hasOrgName(x) ? 1 : 2;
  const pick = (ql ? pool.filter((o) => hay(o).includes(ql)) : pool.filter((o) => isOrg(o) || hasOrgName(o)))
    .sort((a, b) => rank(a) - rank(b) || fullName(a).localeCompare(fullName(b)))
    .slice(0, 10);
  const exact = pool.some((o) => fullName(o).trim().toLowerCase() === ql || (o.org || "").trim().toLowerCase() === ql);
  const canCreate = !!ql && !exact && !!createOrg;
  // Label an entry by its organization name where it has one, so a record
  // stored as "Tom Whitaker / Whitaker & Sons Hardware" reads as the business.
  const orgLabel = (x) => (x.org || "").trim() || fullName(x);
  const subLabel = (x) => {
    const bits = [];
    if (!isOrg(x) && (x.first || x.last)) bits.push(`${(x.first || "").trim()} ${(x.last || "").trim()}`.trim());
    if (x.city) bits.push(x.city);
    if (!isOrg(x)) bits.push("mark as an organization");
    return bits.join(" \u00b7 ");
  };

  const connect = (orgId) => { onChange({ ...person, orgLinks: [...links, { contactId: orgId, title: "" }] }); setQ(""); setOpen(false); };
  // Connecting a record that isn't typed as an Organization marks it as one,
  // so it behaves like an organization everywhere else from then on.
  const connectAny = (o) => { if (!isOrg(o) && createOrg) createOrg({ ...o, type: "Organization" }); connect(o.id); };
  const createAndConnect = () => { const id = createOrg({ id: "c" + Date.now() + "-" + Math.random().toString(36).slice(2, 10), type: "Organization", org: q.trim(), first: "", last: "", email: "", cell: "", work: "", landline: "", addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: [], family: [], level: "", status: "", joined: todayISO(), renews: "", commPref: "Email", emailOptOut: false, notes: "" }); if (id) connect(id); };
  const remove = (orgId) => {
    const org = (contacts || []).find((x) => x.id === orgId);
    appConfirm(`Disconnect ${fullName(person) || "this contact"} from ${org ? fullName(org) : "this organization"}?\n\nNeither record is deleted \u2014 only the connection.`).then((ok) => {
      if (!ok) return;
      const next = { ...person, orgLinks: links.filter((l) => l.contactId !== orgId) };
      if (next.orgLink && next.orgLink.contactId === orgId) delete next.orgLink;
      onChange(next);
    });
  };
  const setTitleFor = (orgId, t) => {
    const next = { ...person, orgLinks: links.map((l) => l.contactId === orgId ? { ...l, title: t } : l) };
    if (next.orgLink && next.orgLink.contactId === orgId) next.orgLink = { ...next.orgLink, title: t };
    onChange(next);
  };
  const rowStyle = { display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: `1px solid ${T.border}`, padding: "9px 12px", fontSize: 13.5, color: T.text, cursor: "pointer" };
  return (
    <Panel T={T} title="Organizations" head={links.length > 0 ? <Badge T={T}>{links.length}</Badge> : null}>
      <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Connect this person to any organization — a museum, business, agency, or group. The connection shows on both records, and you can add as many as you need. If the organization isn’t in your contacts yet, type its name and create it here.</p>
      <div style={{ position: "relative", marginBottom: links.length ? 14 : 0 }}>
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          placeholder="Search organizations, or type a new name…"
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
        {open && (pick.length > 0 || canCreate) && (
          <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, maxHeight: 280, overflowY: "auto" }}>
            {pick.map((o) => (
              <button key={o.id} onMouseDown={(e) => { e.preventDefault(); connectAny(o); }} style={rowStyle}>
                {"\uD83C\uDFDB\uFE0F "}{orgLabel(o)}
                {subLabel(o) ? <span style={{ color: T.textMuted, fontSize: 11.5 }}>{" \u00b7 " + subLabel(o)}</span> : null}
              </button>
            ))}
            {canCreate && (
              <button onMouseDown={(e) => { e.preventDefault(); createAndConnect(); }} style={{ ...rowStyle, borderBottom: "none", color: T.accent, fontWeight: 600 }}>
                {"+ Create \u201c" + q.trim() + "\u201d as a new organization"}
              </button>
            )}
          </div>
        )}
        {open && !pick.length && !canCreate && <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, padding: "10px 12px", fontSize: 12.5, color: T.textMuted }}>No contacts yet — add the organization as a contact first.</div>}
      </div>
      {links.map((l) => {
        const org = (contacts || []).find((x) => x.id === l.contactId);
        if (!org) return null;
        return (
          <div key={l.contactId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              {openContact
                ? <button onClick={() => openContact(org.id)} style={{ ...linkBtn(T), fontWeight: 600, fontSize: 13.5 }}>{fullName(org)}</button>
                : <div style={{ fontWeight: 600, fontSize: 13.5, color: T.text }}>{fullName(org)}</div>}
              <input value={l.title || ""} onChange={(e) => setTitleFor(l.contactId, e.target.value)} placeholder="Role at this organization (optional)" style={{ border: "none", background: "transparent", fontSize: 12, color: T.textMuted, outline: "none", padding: "2px 0", width: "100%" }} />
            </div>
            <button onClick={() => remove(l.contactId)} style={{ ...linkBtn(T), color: T.red, fontSize: 12, flexShrink: 0 }}>Disconnect</button>
          </div>
        );
      })}
    </Panel>
  );
}
// ── People connected to an organization (shown on the organization's page) ──
// The link itself is stored on each person; this panel edits it from the
// other side so a connection can be made from whichever record you're on.
function OrgPeoplePanel({ T, org, contacts, saveContact, openContact }) {
  const people = (contacts || []).filter((x) => x.type !== "Organization" && orgLinksOf(x).some((l) => l.contactId === org.id)).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const [adding, setAdding] = useState(false);
  const [pickId, setPickId] = useState("");
  const [title, setTitle] = useState("");
  const candidates = (contacts || []).filter((x) => x.type !== "Organization" && x.id !== org.id && !orgLinksOf(x).some((l) => l.contactId === org.id));
  const add = () => {
    const person = candidates.find((x) => x.id === pickId);
    if (!person) return;
    saveContact({ ...person, orgLinks: [...orgLinksOf(person), { contactId: org.id, title: title.trim() }] });
    setAdding(false); setPickId(""); setTitle("");
  };
  const remove = (person) => {
    appConfirm(`Disconnect ${fullName(person)} from ${fullName(org)}?\n\nNeither record is deleted \u2014 only the connection.`).then((ok) => {
      if (!ok) return;
      const next = { ...person, orgLinks: orgLinksOf(person).filter((l) => l.contactId !== org.id) };
      if (next.orgLink && next.orgLink.contactId === org.id) delete next.orgLink;
      saveContact(next);
    });
  };
  const fs = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 13, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="People" head={<span style={{ display: "flex", gap: 8, alignItems: "center" }}>{people.length > 0 && <Badge T={T}>{people.length}</Badge>}<button onClick={() => setAdding((v) => !v)} style={linkBtn(T)}>{adding ? "Cancel" : "+ Connect a person"}</button></span>}>
      {adding && (
        <div style={{ marginBottom: 12, padding: 10, background: T.surfaceAlt, borderRadius: T.radiusMd }}>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Person</label>
          <MemberSearch T={T} contacts={candidates} value={pickId} onPick={setPickId} />
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginTop: 8, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 160px" }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Role (optional)</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Board member, Director…" style={{ ...fs, width: "100%", boxSizing: "border-box" }} />
            </div>
            <button onClick={add} disabled={!pickId} style={{ ...btn(T, "primary", "sm"), opacity: pickId ? 1 : 0.5 }}>Connect</button>
          </div>
        </div>
      )}
      {people.length === 0 && !adding && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No one connected yet. Use “+ Connect a person” to link a contact who works here, sits on the board, or represents this organization.</p>}
      {people.map((p) => {
        const link = orgLinksOf(p).find((l) => l.contactId === org.id) || {};
        return (
          <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ minWidth: 0 }}>
              <button onClick={() => openContact(p.id)} style={{ ...linkBtn(T), fontWeight: 600, fontSize: 13.5 }}>{displayName(p)}</button>
              {link.title && <div style={{ fontSize: 12, color: T.textMuted }}>{link.title}</div>}
              {p.email && <div style={{ fontSize: 12, color: T.textDim }}>{p.email}</div>}
            </div>
            <button onClick={() => remove(p)} style={{ ...linkBtn(T), color: T.red, fontSize: 12, flexShrink: 0 }}>Disconnect</button>
          </div>
        );
      })}
    </Panel>
  );
}
function ContactAttachments({ T, contact, saveContact }) {
  const fileRef = React.useRef(null);
  const [viewing, setViewing] = useState(null); // attachment shown in the in-app viewer
  const files = contact.attachments || [];
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) { appAlert("That file is larger than 5 MB. Please attach a smaller file."); e.target.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      const att = { id: "att" + Date.now(), name: f.name, type: f.type, size: f.size, data: String(reader.result), added: todayISO() };
      saveContact({ ...contact, attachments: [att, ...files] });
    };
    reader.readAsDataURL(f);
    e.target.value = "";
  };
  const remove = (id) => { appConfirm("Remove this attachment?").then((ok) => { if (ok) saveContact({ ...contact, attachments: files.filter((a) => a.id !== id) }); }); };
  const open = (a) => setViewing(a);
  const kb = (n) => n > 1024 * 1024 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  return (
    <Panel T={T} title="Attachments" head={<button onClick={() => fileRef.current && fileRef.current.click()} style={linkBtn(T)}>+ Add file</button>}>
      <input ref={fileRef} type="file" accept="image/*,application/pdf,.doc,.docx,.txt" onChange={onFile} style={{ display: "none" }} />
      {files.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No files attached. Add signed forms, correspondence, or photos.</p>
      ) : files.map((a) => (
        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
          <span style={{ fontSize: 18 }}>{(a.type || "").startsWith("image") ? "🖼️" : (a.type || "").includes("pdf") ? "📄" : "📎"}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.name}</div>
            <div style={muted2(T)}>{kb(a.size)} · {fmtDate(a.added)}</div>
          </div>
          <button onClick={() => open(a)} style={linkBtn(T)}>Open</button>
          <button onClick={() => remove(a.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
        </div>
      ))}
      <p style={tiny(T)}>Files are stored inside Hestia and included in backups. Keep them small; large files grow your data file.</p>
      {viewing && (
        <div onClick={() => setViewing(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.78)", zIndex: 70, display: "flex", flexDirection: "column", padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, color: "#fff" }} onClick={(e) => e.stopPropagation()}>
            <span style={{ fontSize: 14, fontWeight: 700, flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{viewing.name}</span>
            <a href={viewing.data} download={viewing.name} style={{ ...btn(T, "secondary", "sm"), textDecoration: "none" }}>Download</a>
            <button onClick={() => setViewing(null)} style={btn(T, "secondary", "sm")}>Close</button>
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ flex: 1, minHeight: 0, background: "#fff", borderRadius: T.radiusMd, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
            {(viewing.type || "").startsWith("image")
              ? <img src={viewing.data} alt={viewing.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
              : (viewing.type || "").includes("pdf")
                ? <iframe title={viewing.name} sandbox="allow-same-origin" src={viewing.data} style={{ border: 0, width: "100%", height: "100%" }} />
                : <div style={{ padding: 30, textAlign: "center", color: "#333" }}><div style={{ fontSize: 32, marginBottom: 10 }}>📎</div><div style={{ fontSize: 14, marginBottom: 12 }}>{viewing.name}</div><a href={viewing.data} download={viewing.name} style={{ ...btn(T), textDecoration: "none" }}>Download to open</a></div>}
          </div>
        </div>
      )}
    </Panel>
  );
}
// ── Spouse / partner (mutual link, shown on both records) ──────────────────
// onChange  \u2014 update THIS contact (saveContact on the contact page, setC in the edit form)
// saveOther \u2014 write the PARTNER's record. Always immediate: it's a separate
//             record, so it can't ride along with this form's Save/Cancel.
function SpousePanel({ T, contact, contacts, onChange, saveOther, onOpen }) {
  const sp = spouseOf(contact, contacts);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ql = q.trim().toLowerCase();
  const pool = (contacts || []).filter((x) => x.id !== contact.id && x.type !== "Organization" && !x.spouseId);
  const matches = (ql ? pool.filter((x) => `${fullName(x)} ${x.preferred || ""} ${x.email || ""} ${x.city || ""}`.toLowerCase().includes(ql)) : pool).slice(0, 8);
  // Write BOTH records so the link exists from either side.
  const link = (other) => {
    onChange({ ...contact, spouseId: other.id });
    if (saveOther) saveOther({ ...other, spouseId: contact.id });
    setQ(""); setOpen(false);
  };
  const unlink = () => {
    appConfirm(`Remove the spouse/partner link between ${fullName(contact)} and ${fullName(sp)}?\n\nNeither contact is deleted \u2014 only the link.`).then((ok) => {
      if (!ok) return;
      const a = { ...contact }; delete a.spouseId; onChange(a);
      if (sp && saveOther) { const b = { ...sp }; delete b.spouseId; saveOther(b); }
    });
  };
  const rowStyle = { display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: `1px solid ${T.border}`, padding: "9px 12px", fontSize: 13.5, color: T.text, cursor: "pointer" };
  return (
    <Panel T={T} title="Spouse / partner">
      {sp ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "4px 0" }}>
            <div style={{ minWidth: 0 }}>
              <button onClick={() => onOpen && onOpen(sp.id)} style={{ ...linkBtn(T), fontWeight: 600, fontSize: 14 }}>{displayName(sp)}</button>
              {sp.email && <div style={{ fontSize: 12, color: T.textMuted }}>{sp.email}</div>}
            </div>
            <button onClick={unlink} style={{ ...linkBtn(T), color: T.red, fontSize: 12, flexShrink: 0 }}>Remove link</button>
          </div>
          <div style={{ marginTop: 10, padding: "9px 12px", background: T.surfaceAlt, borderRadius: T.radiusSm, fontSize: 12, color: T.textMuted, lineHeight: 1.55 }}>
            Letters can address them together with <b style={{ color: T.text }}>{"{household_name}"}</b> ({householdName(contact, contacts)}) or <b style={{ color: T.text }}>{"{household_salutation}"}</b> ({householdSalutation(contact, contacts)}). When generating a group mailing, tick <b style={{ color: T.text }}>One letter per household</b> so they get a single copy.
          </div>
        </>
      ) : (
        <>
          <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Link a spouse or partner so letters can address them together and a group mailing can send one letter to the household instead of two.</p>
          <div style={{ position: "relative" }}>
            <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)}
              placeholder="Search contacts…"
              style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
            {open && matches.length > 0 && (
              <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, maxHeight: 260, overflowY: "auto" }}>
                {matches.map((x) => (
                  <button key={x.id} onMouseDown={(e) => { e.preventDefault(); link(x); }} style={rowStyle}>
                    {displayName(x)}{x.city ? <span style={{ color: T.textMuted, fontSize: 12 }}>{" \u00b7 " + x.city}</span> : null}
                  </button>
                ))}
              </div>
            )}
            {open && ql && matches.length === 0 && <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 60, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadow, marginTop: 4, padding: "10px 12px", fontSize: 12.5, color: T.textMuted }}>No match. Contacts already linked to someone else aren’t listed.</div>}
          </div>
        </>
      )}
    </Panel>
  );
}
// saveOther: as for SpousePanel — in the edit form onChange only changes the form, so the family someone
// is moved off has to be saved separately (it used to keep listing them and took them back later).
function FamilyPanel({ T, contact, contacts, onChange, saveOther, onOpen }) {
  const [adding, setAdding] = useState(false);
  const fam = (contact.family || []).map((id) => contacts.find((c) => c.id === id)).filter(Boolean);
  const candidates = contacts.filter((c) => c.id !== contact.id && !(contact.family || []).includes(c.id));
  const covers = isFamilyLevel(contact.level) && !contact.deceased;
  // Adding someone to a family membership gives them the primary's level, status and renewal
  // date (saveContact applies it). Ask first if that replaces a membership of their own or
  // moves them off another family.
  const addMember = async (id) => {
    const m = contacts.find((x) => x.id === id); if (!m) return;
    if (covers) {
      const other = m.familyOf && m.familyOf !== contact.id ? contacts.find((x) => x.id === m.familyOf) : null;
      if (other && !await appConfirm(`${fullName(m)} is on ${fullName(other)}\u2019s family membership. Move them to ${fullName(contact)}\u2019s?`)) return;
      if (!other && m.level && !m.familyOf && !await appConfirm(`${fullName(m)} has their own ${m.level} membership (${m.status || "no status"}${m.renews ? ", renews " + fmtDate(m.renews) : ""}).\n\nPut them on ${fullName(contact)}\u2019s family membership instead? Their level, status and renewal date will match ${fullName(contact)}\u2019s, and they won\u2019t owe dues of their own.`)) return;
      if (other) (saveOther || onChange)({ ...other, family: (other.family || []).filter((x) => x !== id) });
    }
    onChange({ ...contact, family: [...(contact.family || []), id] }); setAdding(false);
  };
  const removeMember = (id) => {
    const m = contacts.find((x) => x.id === id);
    appConfirm(`Remove ${m ? fullName(m) : "this person"} from ${fullName(contact)}\u2019s family membership?\n\n${m && m.familyOf === contact.id ? "They will no longer be a member (their level, status and renewal date are cleared). " : ""}Their own contact record is not deleted.`).then((ok) => {
      if (ok) onChange({ ...contact, family: (contact.family || []).filter((x) => x !== id) });
    });
  };
  return (
    <Panel T={T} title="Family membership" head={<Badge T={T} tone={T.accent}>{fam.length + 1} on this membership</Badge>}>
      <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>{fullName(contact)} is the primary member. Add the other people this family membership covers {"\u2014"} {covers ? `they get the same level, status and renewal date as ${fullName(contact)} and stay in step when the membership is renewed or changed.` : "they\u2019ll share the membership once this contact is on a family level."}</p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
        <div><span style={{ fontSize: 13.5, fontWeight: 700 }}>{fullName(contact)}</span></div>
        <Badge T={T}>Primary</Badge>
      </div>
      {fam.map((m) => (
        <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
          <button onClick={() => onOpen(m.id)} style={{ ...linkBtn(T), fontSize: 13.5, fontWeight: 600 }}>{fullName(m)}</button>
          <button onClick={() => removeMember(m.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
        </div>
      ))}
      {adding ? (
        <div style={{ marginTop: 12 }}>
          <MemberSearch T={T} contacts={candidates} value="" onPick={addMember} />
          <button onClick={() => setAdding(false)} style={{ ...linkBtn(T), marginTop: 8 }}>Cancel</button>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} style={{ ...btn(T, "secondary", "sm"), marginTop: 12 }}>+ Add family member</button>
      )}
    </Panel>
  );
}
// ── Contact create/edit form ──
function ContactEdit({ T, init, contactTags, contacts, onSave, onCancel, onCreateOrg, onSaveOther, customFields }) {
  const [c, setC] = useState(init);
  const ectx = React.useContext(HestiaCtx);
  const allTags = contactTags || ["Member", "Donor", "Volunteer", "Vendor", "Board"];
  const set = (k, v) => setC({ ...c, [k]: v });
  const isNew = init.email === "" && !init.first && !init.last && !init.org;
  // Organization affiliation — for Individuals, link to an Organization contact
  // Tabbed layout: extra sections (business affiliation, volunteer, custom fields)
  // live on their own tabs; Cancel/Save sit in the header so they're always visible.
  const [edTab, setEdTab] = useState("basics");
  const showBusiness = c.type === "Individual";
  const showVolunteer = (c.tags || []).includes("Volunteer");
  const showCustom = (customFields || []).length > 0;
  // Light-touch validation: block only a genuinely empty record (nothing to
  // identify the person by), and warn — not block — on a malformed email or
  // ZIP, since real data has odd cases and a hard block would trap people.
  // A spouse link touches the PARTNER's record too. Stage that change here and
  // apply it only when this form is saved, so Cancel can't leave a one-sided
  // link (partner pointing at someone who doesn't point back).
  const [pendingOthers, setPendingOthers] = useState([]);
  const stageOther = (other) => setPendingOthers((prev) => [...prev.filter((x) => x.id !== other.id), other]);
  // contacts as they'll be once those staged changes are saved
  const staged = (contacts || []).map((x) => pendingOthers.find((o) => o.id === x.id) || x);
  const nameMissing = c.type === "Organization" ? !(c.org || "").trim() : !((c.first || "").trim() || (c.last || "").trim() || (c.org || "").trim());
  const emailBad = !!(c.email || "").trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((c.email || "").trim());
  const altEmailBad = !!(c.altEmail || "").trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((c.altEmail || "").trim());
  const zipBad = !!String(c.zip || "").trim() && !/^\d{5}(-\d{4})?$/.test(String(c.zip || "").trim()); // a ZIP stored as a number crashed the page
  const doSave = async () => {
    if (nameMissing) { appAlert(c.type === "Organization" ? "Give the organization a name before saving." : "Enter a first name, last name, or organization before saving."); return; }
    // Duplicate guard on NEW contacts only: catch the obvious repeat before it
    // becomes a cleanup job later. Matches on same email, or same last name +
    // same street address. Warns rather than blocks \u2014 households legitimately
    // share an address, and two people really can share a name.
    if (isNew) {
      const em = (c.email || "").trim().toLowerCase();
      const a1 = addrLine1(c).trim().toLowerCase();
      const ln = (c.last || "").trim().toLowerCase();
      const dupes = (contacts || []).filter((x) => x.id !== c.id && (
        (em && (x.email || "").trim().toLowerCase() === em) ||
        (ln && a1 && (x.last || "").trim().toLowerCase() === ln && addrLine1(x).trim().toLowerCase() === a1)
      )).slice(0, 5);
      if (dupes.length) {
        const who = dupes.map((x) => `\u2022 ${fullName(x)}${x.email ? " \u2014 " + x.email : ""}`).join("\n");
        const ok = await appConfirm(`This looks like it may already be in your contacts:\n\n${who}\n\nAdd ${fullName(c) || "this contact"} as a separate record anyway?`);
        if (!ok) return;
      }
    }
    const warns = [];
    if (emailBad) warns.push(`\u201c${c.email}\u201d doesn\u2019t look like a valid email address.`);
    if (altEmailBad) warns.push(`\u201c${c.altEmail}\u201d doesn\u2019t look like a valid alternate email address.`);
    if (zipBad) warns.push(`\u201c${c.zip}\u201d isn\u2019t a 5-digit (or ZIP+4) postal code.`);
    if (warns.length && !(await appConfirm(warns.join("\n") + "\n\nSave anyway?"))) return;
    // A family's primary member has died: offer to hand the family membership to a surviving
    // covered member (spouse first), so the household keeps its level, renewal date and letters.
    // Declining leaves the old behaviour: the others lose the family coverage.
    let saveC = c;
    const was = (contacts || []).find((x) => x.id === c.id);
    const covered = (contacts || []).filter((x) => x.familyOf === c.id && !x.deceased);
    if (c.deceased && !(was && was.deceased) && covered.length && onSaveOther) {
      const sp = covered.find((x) => x.id === c.spouseId || (x.spouseId && x.spouseId === c.id));
      const heir = sp || covered[0];
      const others = covered.filter((x) => x.id !== heir.id);
      const ok = await appConfirm(`${fullName(c) || "This person"} is the primary member of a family membership that also covers ${covered.map(fullName).join(", ")}.\n\nMake ${fullName(heir)} the primary member? They take over the ${c.level || "family"} membership with the same renewal date${others.length ? `, still covering ${others.map(fullName).join(", ")}` : ""}, and renewal letters go to them.\n\nChoose Cancel to leave it: the family coverage then ends for everyone.`);
      if (ok) {
        const rest = { ...heir }; delete rest.familyOf;
        onSaveOther({ ...rest, level: c.level, status: c.status, renews: c.renews || "", joined: heir.joined || c.joined || "", family: others.map((x) => x.id), ...(c.duesOverride !== undefined ? { duesOverride: c.duesOverride } : {}) });
        saveC = { ...c, family: [] };
      }
    }
    // commit any staged partner records first, then this contact
    if (onSaveOther) pendingOthers.forEach((o) => onSaveOther(o));
    if (ectx && ectx.setContactTags && (saveC.tags || []).some((t) => !allTags.includes(t))) ectx.setContactTags((prev) => mergeTagList(prev, saveC.tags));
    onSave({ ...saveC, cell: fmtPhone(saveC.cell), work: fmtPhone(saveC.work), landline: fmtPhone(saveC.landline) });
  };
  const tabBtn = (id, label) => (
    <button key={id} onClick={() => setEdTab(id)} style={{ border: "none", borderBottom: edTab === id ? `2px solid ${T.accent}` : "2px solid transparent", background: "none", color: edTab === id ? T.accent : T.textMuted, padding: "8px 4px", marginRight: 18, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{label}</button>
  );
  return (
    <Page T={T} title={isNew ? "New contact" : `Edit ${fullName(c) || "contact"}`} sub="Name, contact details, mailing address, and membership." back={onCancel}
      action={<><button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button><button onClick={doSave} style={btn(T)}>Save contact</button></>}>
      <div style={{ borderBottom: `1px solid ${T.border}`, marginBottom: 16 }}>
        {tabBtn("basics", "Basics")}
        {showBusiness && tabBtn("family", "Spouses & Family")}
        {showBusiness && tabBtn("business", "Organizations")}
        {showVolunteer && tabBtn("volunteer", "Volunteer")}
        {showCustom && tabBtn("custom", "Custom fields")}
        {tabBtn("connection", isConnection(c) ? "Connection ✓" : "Connection")}
      </div>
      {edTab === "basics" && <>
      <Panel T={T} title="Identity">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Select T={T} label="Type" value={c.type} onChange={(v) => set("type", v)} options={["Individual", "Organization"]} w={1} />
          {c.type === "Individual" ? (<>
            <Field T={T} label="Title" value={c.prefix || ""} onChange={(v) => set("prefix", v)} w={0.7} placeholder="Dr." />
            <Field T={T} label="First name" value={c.first} onChange={(v) => set("first", v)} w={1.5} />
            <Field T={T} label="Goes by" value={c.preferred || ""} onChange={(v) => set("preferred", v)} w={1} placeholder="Bob" />
            <Field T={T} label="Last name" value={c.last} onChange={(v) => set("last", v)} w={1.5} />
            <Field T={T} label="Suffix" value={c.suffix || ""} onChange={(v) => set("suffix", v)} w={0.7} placeholder="Jr." />
          </>) : (
            <Field T={T} label="Organization name" value={c.org} onChange={(v) => set("org", v)} w={3} />
          )}
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 4 }}>
          <Field T={T} label="Addressee on mail (optional)" value={c.addressee || ""} onChange={(v) => set("addressee", v)} w={1.5} placeholder={c.type === "Organization" ? "Attn: Treasurer" : "Mrs. John Smith"} />
          <Field T={T} label="Greeting in letters (optional)" value={c.salutation || ""} onChange={(v) => set("salutation", v)} w={1} placeholder="Mrs. Smith" />
        </div>
        <p style={{ fontSize: 11.5, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>Leave these blank and Hestia works the names out itself. Fill them in only when a person needs something specific {"\u2014"} a widow who prefers {"\u201c"}Mrs. John Smith{"\u201d"}, clergy, or a couple with different surnames. The addressee goes on envelopes, labels and postcards; the greeting replaces the first name after {"\u201c"}Dear{"\u201d"}.</p>
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Field T={T} label="Email" value={c.email} onChange={(v) => set("email", v)} w={1.5} />
          <Field T={T} label="Alternate email" value={c.altEmail || ""} onChange={(v) => set("altEmail", v)} w={1.5} />
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Field T={T} label="Cell phone" value={c.cell} onChange={(v) => set("cell", v)} onBlur={() => set("cell", fmtPhone(c.cell))} w={1} />
          <Field T={T} label="Work phone" value={c.work} onChange={(v) => set("work", v)} onBlur={() => set("work", fmtPhone(c.work))} w={1} />
          <Field T={T} label="Landline" value={c.landline} onChange={(v) => set("landline", v)} onBlur={() => set("landline", fmtPhone(c.landline))} w={1} />
        </div>
      </Panel>
      <Panel T={T} title="Mailing address">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <Field T={T} label="Address line 1" value={c.addr1} onChange={(v) => set("addr1", v)} w={2} />
          <Field T={T} label="Address line 2" value={c.addr2} onChange={(v) => set("addr2", v)} w={1} />
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Field T={T} label="City" value={c.city} onChange={(v) => set("city", v)} w={2} />
          <Field T={T} label="State" value={c.state} onChange={(v) => set("state", v)} w={0.6} />
          <Field T={T} label="ZIP" value={c.zip} onChange={(v) => set("zip", v)} w={1} />
        </div>
        <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 12, padding: "9px 11px", background: c.addressBad ? (T.redBg || "#fef2f2") : T.surfaceAlt, border: `1px solid ${c.addressBad ? (T.red || "#dc2626") : T.border}`, borderRadius: T.radiusSm, cursor: "pointer" }}>
          <input type="checkbox" checked={!!c.addressBad} onChange={(e) => set("addressBad", e.target.checked)} style={{ marginTop: 2, width: 15, height: 15, accentColor: T.red || "#dc2626", flexShrink: 0 }} />
          <span style={{ fontSize: 12.5, color: c.addressBad ? (T.red || "#dc2626") : T.textMuted, lineHeight: 1.5 }}>
            <b>Address is bad / undeliverable.</b> Checking this removes {fullName(c) || "this contact"} from letters, labels, envelopes, and postcards until it's unchecked — the address on file stays here so you can fix it without retyping.
          </span>
        </label>
      </Panel>
      <Panel T={T} title="Membership & preferences">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          {/* Keep an unrecognized saved level in the list. Without this the
              select falls back to the first option, so opening and saving a
              contact whose level isn't configured (e.g. an imported "Senior
              Citizen") would silently rewrite it to something else. */}
          <Select T={T} label="Level" value={c.level || "None"} onChange={(v) => { const lv = v === "None" ? "" : v; setC({ ...c, level: lv, status: lv ? (c.status || "active") : "" }); }} options={["None", ...LEVELS.map((l) => ({ value: l.name, label: levelLabel(l) })), ...((c.level && !LEVELS.some((l) => l.name === c.level)) ? [{ value: c.level, label: `${c.level} (not a configured level)` }] : [])]} w={1.4} />
          {c.level ? <Select T={T} label="Status" value={c.status || "active"} onChange={(v) => set("status", v)} options={Array.from(new Set(["active", "due", "lapsed", "pending", "lifetime", ...(c.status ? [c.status] : [])]))} w={1} /> : <div style={{ flex: 1, fontSize: 12, color: T.textMuted, alignSelf: "flex-end", paddingBottom: 10 }}>Status: not a member (pick a level)</div>}
          <Field T={T} label="Member since" value={c.joined} onChange={(v) => set("joined", v)} type="date" w={1} />
          <Field T={T} label="Renews on" value={c.renews} onChange={(v) => set("renews", v)} type="date" w={1} />
          <Field T={T} label="Member #" value={c.memberNo || ""} onChange={(v) => set("memberNo", v.trim())} w={0.7} placeholder="auto" />
        </div>
        {c.level && (() => {
          const lvl = LEVELS.find((l) => l.name === c.level);
          const base = lvl ? Number(lvl.dues) || 0 : 0;
          const on = hasDuesOverride(c);
          return (
            <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "0 0 200px" }}>
                <Field T={T} label="Custom dues amount (optional)" value={c.duesOverride ?? ""} onChange={(v) => set("duesOverride", v.replace(/[^0-9.]/g, ""))} placeholder={lvl ? `Level price ${money(base)}` : "0.00"} />
              </div>
              <div style={{ flex: "1 1 300px", fontSize: 12, color: on ? T.orange : T.textMuted, lineHeight: 1.5, paddingBottom: 8 }}>
                {on
                  ? <>This member is billed <strong>{money(Number(c.duesOverride))}</strong> instead of the {c.level} price{lvl ? <> ({money(base)})</> : null} — on invoices, renewals, and {"{amount_due}"}. <button onClick={() => set("duesOverride", "")} style={{ ...linkBtn(T), fontSize: 12 }}>Use level price</button></>
                  : <>Leave blank to bill the {c.level} price{lvl ? <> ({money(base)})</> : null}. Fill in to give this member a different standing rate.</>}
              </div>
            </div>
          );
        })()}
        {c.type !== "Organization" && (
          <div style={{ marginBottom: 12, padding: "11px 13px", background: T.surfaceAlt, border: `1px solid ${(c.tags || []).includes("Volunteer") ? T.accent : T.border}`, borderRadius: T.radiusMd }}>
            <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer", fontWeight: 600 }}>
              <input type="checkbox" checked={(c.tags || []).includes("Volunteer")} onChange={(e) => {
                const tags = (c.tags || []).filter((t) => t !== "Volunteer");
                setC(e.target.checked
                  ? { ...c, tags: [...tags, "Volunteer"], vol: { ...(c.vol || {}), status: (c.vol && c.vol.status) || "Active" } }
                  : { ...c, tags });
              }} style={{ width: 16, height: 16, accentColor: T.accent }} />
              <span>Volunteer</span>
            </label>
            <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>
              {(c.tags || []).includes("Volunteer")
                ? "On the Volunteers roster. Roles, skills, availability, and emergency contact are on the Volunteer tab above."
                : "Check to add this person to the Volunteers roster. Unchecking later takes them off the roster but keeps any hours already logged."}
            </p>
          </div>
        )}
        {(() => {
          const p = c.planned || {};
          const on = !!p.status;
          const setP = (patch) => setC({ ...c, planned: { ...p, ...patch } });
          return (
            <div style={{ marginBottom: 12, padding: "11px 13px", background: T.surfaceAlt, border: `1px solid ${on ? T.accent : T.border}`, borderRadius: T.radiusMd }}>
              <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer", fontWeight: 600 }}>
                <input type="checkbox" checked={on} onChange={(e) => setC(e.target.checked ? { ...c, planned: { type: "", amount: "", legacySociety: false, notes: "", since: todayISO(), ...(c.planned || {}), status: (c.planned && c.planned.status) || "Interested" } } : { ...c, planned: undefined })} style={{ width: 16, height: 16, accentColor: T.accent }} />
                <span>Planned gift (bequest or estate plan)</span>
              </label>
              {on && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <Select T={T} label="Status" value={p.status} onChange={(v) => setP({ status: v })} options={Array.from(new Set([...PLANNED_STATUSES, p.status]))} />
                    <Select T={T} label="Type" value={p.type || ""} onChange={(v) => setP({ type: v })} options={["", ...PLANNED_TYPES, ...(p.type && !PLANNED_TYPES.includes(p.type) ? [p.type] : [])]} />
                    <Field T={T} label="Estimated amount (if shared)" value={String(p.amount || "")} onChange={(v) => setP({ amount: v.replace(/[^0-9.]/g, "") })} placeholder="optional" />
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginTop: 10, cursor: "pointer" }}><input type="checkbox" checked={!!p.legacySociety} onChange={(e) => setP({ legacySociety: e.target.checked })} style={{ width: 15, height: 15, accentColor: T.accent }} />Recognize in the legacy society</label>
                  <div style={{ marginTop: 10 }}><Field T={T} label="Notes" value={p.notes || ""} onChange={(v) => setP({ notes: v })} placeholder="e.g. told the director at the spring social; attorney is ..." /></div>
                </div>
              )}
            </div>
          );
        })()}
        <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
          <Select T={T} label="Contact preference" value={c.commPref || "Email"} onChange={(v) => set("commPref", v)} options={Array.from(new Set(["Email", "Print", "Print only", "No contact", ...(c.commPref ? [c.commPref] : [])]))} w={1} />
          <div style={{ flex: 2 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Lists / tags</label>
            {/* 0.9.108: type any tag (new ones are added to the shared list when you save) */}
            <TagPicker T={T} value={c.tags || []} onChange={(t) => set("tags", t)} allTags={allTags} placeholder="Type a tag and press Enter, or pick one below" />
          </div>
        </div>
        <div style={{ marginBottom: 14, padding: "11px 13px", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
          <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer" }}>
            <input type="checkbox" checked={!!c.emailOptOut} onChange={(e) => set("emailOptOut", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
            <span>Exclude from email sends (Email in batches / Batch Email)</span>
          </label>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>When checked, Hestia leaves this contact out of every batch email run, including emailed invoices. They can still receive printed mail.</p>
          <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: T.text, cursor: "pointer", marginTop: 12 }}>
            <input type="checkbox" checked={!!c.noSolicit} onChange={(e) => set("noSolicit", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
            <span>No solicitations</span>
          </label>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>They still get newsletters, receipts and thank-yous, but are left out of mailings that ask for money {"\u2014"} renewal reminders and appeals {"\u2014"} whenever that mailing is marked as an ask.</p>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", marginTop: 12 }}>
            <input type="checkbox" checked={!!c.deceased} onChange={(e) => set("deceased", e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <span>Deceased</span>
          </label>
          <p style={{ fontSize: 11.5, color: T.textMuted, margin: "6px 0 0 25px", lineHeight: 1.5 }}>Keeps the record and their full giving history, but removes them from every mailing, label, envelope, postcard, and batch email — so no letter goes out to someone who has died. Their past gifts still count in reports.</p>
        </div>
        <div>
          <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Notes</label>
          <textarea value={c.notes} onChange={(e) => set("notes", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical" }} />
        </div>
      </Panel>
      </>}
      {edTab === "family" && showBusiness && (<>
        <SpousePanel T={T} contact={c} contacts={staged} onChange={(next) => setC(next)} saveOther={stageOther} />
        <div style={{ height: 14 }} />
        <FamilyPanel T={T} contact={c} contacts={staged} onChange={(next) => setC(next)} saveOther={stageOther} />
      </>)}
      {edTab === "business" && showBusiness && (
        <OrgLinksPanel T={T} person={c} contacts={contacts} onChange={(next) => setC(next)} createOrg={onCreateOrg} />
      )}
      {edTab === "volunteer" && (c.tags || []).includes("Volunteer") && (() => {
        const v = c.vol || {};
        const setVol = (k, val) => set("vol", { ...v, [k]: val });
        const toggleVol = (k, item) => setVol(k, (v[k] || []).includes(item) ? v[k].filter((x) => x !== item) : [...(v[k] || []), item]);
        const chip = (on) => ({ border: `1px solid ${on ? T.accent : T.border}`, background: on ? T.accentSoft : T.surface, color: on ? T.accent : T.textMuted, padding: "7px 13px", borderRadius: 99, fontSize: 12.5, fontWeight: 600, cursor: "pointer" });
        return (
          <Panel T={T} title="Volunteer details">
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
              <Select T={T} label="Volunteer status" value={v.status || "Active"} onChange={(x) => setVol("status", x)} options={VOL_STATUS} />
              <Field T={T} label="Volunteer since" value={v.startDate || ""} onChange={(x) => setVol("startDate", x)} type="date" />
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 7 }}>Roles they'll take on</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
              {VOL_ROLES.map((r) => <button key={r} onClick={() => toggleVol("roles", r)} style={chip((v.roles || []).includes(r))}>{r}</button>)}
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 7 }}>Skills</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 14 }}>
              {VOL_SKILLS.map((s) => <button key={s} onClick={() => toggleVol("skills", s)} style={chip((v.skills || []).includes(s))}>{s}</button>)}
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, marginBottom: 7 }}>Availability</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 12 }}>
              {VOL_DAYS.map((d) => <button key={d} onClick={() => toggleVol("days", d)} style={chip((v.days || []).includes(d))}>{d}</button>)}
            </div>
            <div style={{ maxWidth: 280, marginBottom: 14 }}><Select T={T} label="How often" value={v.freq || ""} onChange={(x) => setVol("freq", x)} options={["", ...VOL_FREQ]} /></div>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", marginBottom: 14 }}>
              <input type="checkbox" checked={!!v.bgCheck} onChange={(e) => setVol("bgCheck", e.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>Background check / minimum qualifications on file</span>
            </label>
            {v.bgCheck && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "-4px 0 14px 27px" }}>
                <div style={{ flex: "0 0 180px" }}><Field T={T} label="Checked on" value={v.bgCheckDate || ""} onChange={(x) => setVol("bgCheckDate", toISODate(x) || x)} type="date" /></div>
                <div style={{ flex: "0 0 180px" }}><Field T={T} label="Renew by (optional)" value={v.bgCheckExpires || ""} onChange={(x) => setVol("bgCheckExpires", toISODate(x) || x)} type="date" /></div>
                <div style={{ flex: "1 1 200px", fontSize: 11.5, color: T.textMuted, alignSelf: "flex-end", paddingBottom: 9 }}>With a renew-by date, the Dashboard warns 30 days ahead.</div>
              </div>
            )}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
              <Field T={T} label="Emergency contact name" value={v.emergencyName || ""} onChange={(x) => setVol("emergencyName", x)} />
              <Field T={T} label="Emergency contact phone" value={v.emergencyPhone || ""} onChange={(x) => setVol("emergencyPhone", x)} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Causes they feel strongly about</label>
              <textarea value={v.causes || ""} onChange={(e) => setVol("causes", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>How they want to help</label>
              <textarea value={v.joy || ""} onChange={(e) => setVol("joy", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <Field T={T} label="Buddy / team preference" value={v.buddy || ""} onChange={(x) => setVol("buddy", x)} />
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Volunteer notes</label>
              <textarea value={v.notes || ""} onChange={(e) => setVol("notes", e.target.value)} rows={2} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical", boxSizing: "border-box" }} />
            </div>
          </Panel>
        );
      })()}
      {edTab === "connection" && (
        <Panel T={T} title="Connections">
          <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13.5, cursor: "pointer" }}>
            <input data-is-connection type="checkbox" checked={isConnection(c)} onChange={(e) => { const nc = { ...c }; if (e.target.checked) nc.connection = { ...blankConnection(), ...(c.connection || {}) }; else delete nc.connection; setC(nc); }} style={{ width: 16, height: 16, accentColor: T.accent }} />
            Keep {fullName(c) || c.org || "this contact"} in Connections (people worth knowing: tradespeople, people at other organizations…)
          </label>
          {isConnection(c) && (() => { const k = c.connection; const setK = (f, v) => setC({ ...c, connection: { ...k, [f]: v } }); return (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>What they do</label>
                  <input list="conn-kinds-ed" value={k.trade || ""} onChange={(e) => setK("trade", e.target.value)} placeholder="Electrician, plumber, county clerk…" style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none" }} />
                  <datalist id="conn-kinds-ed">{CONNECTION_KINDS.map((x) => <option key={x} value={x} />)}</datalist></div>
                {c.type !== "Organization" && <div style={{ flex: "1 1 200px" }}><Field T={T} label="Company / organization" value={k.company || ""} onChange={(v) => setK("company", v)} /></div>}
                <div style={{ flex: "1 1 200px" }}><Field T={T} label="Website" value={k.website || ""} onChange={(v) => setK("website", v)} /></div>
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
                <div style={{ flex: "2 1 260px" }}><Field T={T} label="How we know them" value={k.howKnown || ""} onChange={(v) => setK("howKnown", v)} /></div>
                <div style={{ flex: "0 0 180px" }}><Field T={T} label="Last worked with them" type="date" value={k.lastUsed || ""} onChange={(v) => setK("lastUsed", v)} /></div>
                <div><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Would use again</label>
                  <div style={{ display: "flex" }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setK("rating", k.rating === n ? 0 : n)} aria-label={`${n} of 5`} style={{ background: "none", border: "none", fontSize: 20, color: n <= (k.rating || 0) ? T.orange : T.textDim, cursor: "pointer", padding: "0 2px" }}>{n <= (k.rating || 0) ? "★" : "☆"}</button>)}</div></div>
              </div>
              <p style={{ fontSize: 11.5, color: T.textMuted, margin: "10px 0 0" }}>Tags and notes are on the Basics tab and are the same everywhere.</p>
            </div>); })()}
        </Panel>
      )}
      {edTab === "custom" && (customFields || []).length > 0 && (
        <Panel T={T} title="Custom fields">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {(customFields || []).map((f) => {
              const val = (c.customData || {})[f.id] || "";
              const setVal = (v) => setC({ ...c, customData: { ...(c.customData || {}), [f.id]: v } });
              if (f.type === "select") return <Select key={f.id} T={T} label={f.label} value={val} onChange={setVal} options={["", ...(f.options || []).filter(Boolean)]} w={1} />;
              if (f.type === "date") return <div key={f.id} style={{ flex: 1, minWidth: 140 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{f.label}</label><input type="date" value={val} onChange={(e) => setVal(e.target.value)} style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 13.5, color: T.text, boxSizing: "border-box" }} /></div>;
              if (f.type === "number") return <Field key={f.id} T={T} label={f.label} value={val} onChange={setVal} type="number" w={1} />;
              return <Field key={f.id} T={T} label={f.label} value={val} onChange={setVal} w={1} />;
            })}
          </div>
        </Panel>
      )}
    </Page>
  );
}

// ── exports ──
export { Contacts, ContactLetter, ManageContactLists, DuplicateCompare, ContactCleanup, ContactTimeline, CommLogPanel, OrgLinksPanel, OrgPeoplePanel, ContactAttachments, SpousePanel, FamilyPanel, ContactEdit };
