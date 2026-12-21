// ════ SAVED SELECTIONS (People → Lists; was Letters → Saved selections before 0.9.116) ════
// Named filters — "Members renewing in the next 60 days", "Gave last year, not this year" —
// that appear as "Saved: …" in every mailing picker and are re-run each time they're used.
import React, { useState } from "react";
import { Page, Panel, Badge, HestiaCtx, Field, Select } from "../ui/primitives.jsx";
import { btn, linkBtn, tiny } from "../ui/style.jsx";
import { appConfirm } from "../lib/runtime.js";
import { byLastName } from "../lib/contacts.js";
import { listName } from "../lib/tablesort.js";
import { selectionFilter } from "../lib/groups.js";
import { HELP } from "../lib/help.js";
import { ManageContactLists } from "./contacts.jsx";

const GAVE = [["any", "Any giving"], ["this", "Gave this year"], ["last", "Gave last year"], ["lastNotThis", "Gave last year, not yet this year"], ["ever", "Has ever given"], ["never", "Has never given"]];
const WHO = [["everyone", "Everyone"], ["members", "Members only"], ["nonmembers", "Non-members only"]];
const STATUSES = ["active", "due", "lapsed", "lifetime"];
const blankSel = () => ({ id: "sel" + Date.now().toString(36), name: "", who: "members", statuses: [], levels: [], list: "", renews: { from: "", to: "" }, gave: "any" });

function describe(s) {
  const parts = [];
  parts.push((WHO.find((w) => w[0] === s.who) || WHO[0])[1]);
  if ((s.statuses || []).length) parts.push("status " + s.statuses.join(" or "));
  if ((s.levels || []).length) parts.push(s.levels.join(" or "));
  if (s.list) parts.push(`on the list “${s.list}”`);
  const r = s.renews || {}; const d = (n) => Number(n) < 0 ? `${-Number(n)} days ago` : Number(n) === 0 ? "today" : `${n} days from now`;
  if (r.from !== "" && r.from !== undefined && r.to !== "" && r.to !== undefined) parts.push(`renewal date between ${d(r.from)} and ${d(r.to)}`);
  else if (r.from !== "" && r.from !== undefined) parts.push(`renewal date from ${d(r.from)} on`);
  else if (r.to !== "" && r.to !== undefined) parts.push(`renewal date up to ${d(r.to)}`);
  if (s.gave && s.gave !== "any") parts.push((GAVE.find((g) => g[0] === s.gave) || GAVE[0])[1].toLowerCase());
  return parts.join(" · ");
}

function SavedSelections({ T, contacts, levels, onBack, asLists, onManageLists }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const sels = ctx.selections || [];
  const [editing, setEditing] = useState(null);
  const count = (s) => (contacts || []).filter((c) => !c.deceased).filter(selectionFilter(s, ctx.donations)).length;
  const save = (s) => { ctx.setSelections((prev) => (prev || []).some((x) => x.id === s.id) ? prev.map((x) => x.id === s.id ? s : x) : [...(prev || []), s]); setEditing(null); };
  const remove = (s) => appConfirm(`Delete the saved selection “${s.name}”?\n\nNobody is changed; it just stops appearing in the mailing pickers.`).then((ok) => { if (ok) ctx.setSelections((prev) => (prev || []).filter((x) => x.id !== s.id)); });
  const chip = (on) => ({ border: `1px solid ${on ? T.accent : T.border}`, background: on ? T.accentSoft : T.surfaceAlt, color: on ? T.accent : T.text, borderRadius: 999, padding: "4px 11px", fontSize: 12.5, cursor: "pointer" });

  if (editing) {
    const s = editing; const set = (patch) => setEditing({ ...s, ...patch });
    const toggle = (k, v) => set({ [k]: (s[k] || []).includes(v) ? s[k].filter((x) => x !== v) : [...(s[k] || []), v] });
    const matches = (contacts || []).filter((c) => !c.deceased).filter(selectionFilter(s, ctx.donations)).sort(byLastName);
    const num = { width: 80, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 13, color: T.text };
    return (
      <Page T={T} title={sels.some((x) => x.id === s.id) ? "Edit saved selection" : "New saved selection"} back={() => setEditing(null)}>
        <Panel T={T} title="Who">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <Field T={T} label="Name" value={s.name} onChange={(v) => set({ name: v })} placeholder="e.g. Renewing next month" w={2} />
            <Select T={T} label="People" value={s.who} onChange={(v) => set({ who: v })} options={WHO.map(([value, label]) => ({ value, label }))} w={1} />
            <Select T={T} label="Contact list" value={s.list || ""} onChange={(v) => set({ list: v })} options={[{ value: "", label: "Any" }, ...(ctx.contactTags || []).map((t) => ({ value: t, label: t }))]} w={1} />
            <Select T={T} label="Giving" value={s.gave || "any"} onChange={(v) => set({ gave: v })} options={GAVE.map(([value, label]) => ({ value, label }))} w={1.4} />
          </div>
          <div style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, marginBottom: 5 }}>Status (none ticked = any)</div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 12 }}>{STATUSES.map((x) => <button key={x} type="button" onClick={() => toggle("statuses", x)} style={chip((s.statuses || []).includes(x))}>{x}</button>)}</div>
          <div style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, marginBottom: 5 }}>Level (none ticked = any)</div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 12 }}>{(levels || []).map((l) => <button key={l.name} type="button" onClick={() => toggle("levels", l.name)} style={chip((s.levels || []).includes(l.name))}>{l.name}</button>)}</div>
          <div style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, marginBottom: 5 }}>Renewal date (days from the day you use it; minus = in the past; leave blank for any)</div>
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 13, color: T.text }}>
            from <input type="number" aria-label="Renewal from (days)" value={(s.renews || {}).from ?? ""} onChange={(e) => set({ renews: { ...(s.renews || {}), from: e.target.value } })} style={num} />
            to <input type="number" aria-label="Renewal to (days)" value={(s.renews || {}).to ?? ""} onChange={(e) => set({ renews: { ...(s.renews || {}), to: e.target.value } })} style={num} /> days
          </span>
          <p style={{ ...tiny(T), marginTop: 8 }}>Example: 30 to 60 = renewing next month, every time you use it.</p>
        </Panel>
        <Panel T={T} title={<span style={{ display: "flex", gap: 8, alignItems: "center" }}>Matches today <Badge T={T} tone={T.accent}>{matches.length}</Badge></span>}>
          <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 8px" }}>{describe(s)}</p>
          <div style={{ fontSize: 13, color: T.text, lineHeight: 1.7 }}>{matches.slice(0, 30).map(listName).join(" · ")}{matches.length > 30 ? ` … and ${matches.length - 30} more` : ""}</div>
          <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
            <button onClick={() => save({ ...s, name: s.name.trim() })} disabled={!s.name.trim()} style={{ ...btn(T), opacity: s.name.trim() ? 1 : 0.5 }}>Save</button>
            <button onClick={() => setEditing(null)} style={btn(T, "secondary")}>Cancel</button>
          </div>
        </Panel>
      </Page>
    );
  }
  return (
    <Page T={T} title={asLists ? "Lists" : "Saved selections"} help={asLists ? HELP.lists : undefined} back={onBack} sub={asLists ? "Groups of people to mail, call or look at together: saved selections work themselves out each time; contact lists are tags you add people to." : "Reusable groups for mailings, worked out fresh each time you use them."}
      action={<>{onManageLists && <button onClick={onManageLists} style={btn(T, "secondary")}>Manage contact lists</button>}<button onClick={() => setEditing(blankSel())} style={btn(T)}>+ New selection</button></>}>
      {asLists && <ListShortcuts T={T} contacts={contacts} ctx={ctx} onNew={(patch) => setEditing({ ...blankSel(), ...patch })} />}
      <Panel T={T} title="Your selections">
        <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.55 }}>Each one appears as {"“"}Saved: {"…"}{"”"} in Letters, Labels, Envelopes, Postcards and Batch Email. Unlike a contact list, nobody is added by hand {"—"} it{"’"}s re-worked out every time, so {"“"}renewing next month{"”"} is always right.</p>
        {sels.length === 0 ? <p style={{ fontSize: 13, color: T.textDim, margin: 0 }}>None yet.</p> : sels.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => (
          <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
            <div><div style={{ fontWeight: 700, color: T.text, fontSize: 13.5 }}>{s.name} <Badge T={T}>{count(s)}</Badge></div><div style={{ fontSize: 12, color: T.textMuted }}>{describe(s)}</div></div>
            <span style={{ display: "flex", gap: 10 }}><button onClick={() => setEditing({ ...s })} style={linkBtn(T)}>Edit</button><button onClick={() => remove(s)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></span>
          </div>))}
      </Panel>
    </Page>
  );
}

// Quick answers at the top of People → Lists (80): how many non-members and members there are today,
// with one click to open them in Contacts or turn them into a saved selection.
function ListShortcuts({ T, contacts, ctx, onNew }) {
  const live = (contacts || []).filter((c) => !c.deceased);
  const non = live.filter((c) => !c.level).length;
  const mem = live.filter((c) => c.level).length;
  const tagCounts = (ctx.contactTags || []).map((t) => [t, live.filter((c) => (c.tags || []).includes(t)).length]);
  const open = (f) => { if (ctx.goWith) ctx.goWith("contacts", { member: f }); else if (ctx.setPage) ctx.setPage("contacts"); };
  const row = (label, n, f, patch) => (
    <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
      <div style={{ fontSize: 13.5, color: T.text }}><strong>{label}</strong> <Badge T={T}>{n}</Badge></div>
      <span style={{ display: "flex", gap: 12 }}>{f && <button onClick={() => open(f)} style={linkBtn(T)}>Show in Contacts</button>}{patch && <button onClick={() => onNew(patch)} style={linkBtn(T)}>Save as a selection</button>}</span>
    </div>);
  return (
    <div className="two-col" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
      <Panel T={T} title="Members and non-members">
        {row("Non-members (no level)", non, "nonmembers", { name: "Non-members", who: "nonmembers" })}
        {row("Members (any status)", mem, "members", { name: "Members", who: "members" })}
      </Panel>
      <Panel T={T} title="Contact lists">
        {tagCounts.length === 0 ? <p style={{ fontSize: 13, color: T.textDim, margin: 0 }}>No contact lists yet.</p> : tagCounts.map(([t, n]) => row(t, n, null, { name: t, list: t }))}
      </Panel>
    </div>
  );
}

// People → Lists: saved selections, the quick member/non-member answers, and Manage contact lists.
function ListsScreen({ T, contacts, levels, contactTags, setContactTags, setContacts }) {
  const [manage, setManage] = useState(false);
  if (manage) return <ManageContactLists T={T} contactTags={contactTags} setContactTags={setContactTags} contacts={contacts} setContacts={setContacts} onBack={() => setManage(false)} />;
  return <SavedSelections T={T} contacts={contacts} levels={levels} asLists onManageLists={() => setManage(true)} />;
}

export { SavedSelections, ListsScreen };
