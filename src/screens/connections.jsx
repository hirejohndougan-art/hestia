import { Glyph } from "../ui/glyph.jsx";
import React, { useMemo, useState } from "react";
import { Badge, HestiaCtx, Page, Panel, Select, Field, MemberSearch } from "../ui/primitives.jsx";
import { TagPicker, TagFilter, tagCounts, mergeTagList } from "../ui/tagpicker.jsx";
import { useRemembered } from "../ui/remember.js";
import { btn, linkBtn, muted2, KV, two } from "../ui/style.jsx";
import { HELP } from "../lib/help.js";
import { fmtDate, fmtPhone, escHtml, todayISO } from "../lib/format.js";
import { appConfirm } from "../lib/runtime.js";
import { printHTML } from "../lib/receipts.js";
import { CONNECTION_KINDS, blankConnection, isConnection, connectionName, connectionCompany, bestPhone, matchesQuery, hasAllTags, tradeCounts } from "../lib/connections.js";

// ════ Connections (0.9.108) ════
// People and businesses worth knowing, with their details, notes and tags. Each one is a contact
// (see lib/connections.js), so tags, notes and the full record are shared with Contacts.

const stars = (v) => { const n = Math.min(5, Math.round(Number(v)) || 0); return (n > 0 ? "★".repeat(n) + "☆".repeat(5 - n) : ""); }; // a rating over 5 (from an import or Claude) crashed the page
const area = (T) => ({ width: "100%", minHeight: 110, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14.5, color: T.text, lineHeight: 1.55, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" });
const lbl = (T) => ({ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 });
const webHref = (u) => (/^https?:\/\//i.test(u) ? u : "https://" + u);

function Connections({ T }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const contacts = ctx.contacts || [];
  const [q, setQ] = useRemembered("connections:q", "");
  const [tagSel, setTagSel] = useRemembered("connections:tags", []);
  const [trade, setTrade] = useRemembered("connections:trade", "");
  const [sel, setSel] = useState(null); const [editing, setEditing] = useState(null); const [picking, setPicking] = useState(false);
  const conns = useMemo(() => contacts.filter(isConnection), [contacts]);
  const shown = useMemo(() => conns.filter((c) => matchesQuery(c, q) && hasAllTags(c, tagSel) && (!trade || (c.connection.trade || "") === trade))
    .sort((a, b) => connectionName(a).localeCompare(connectionName(b))), [conns, q, tagSel, trade]);
  const tCounts = useMemo(() => tagCounts(conns), [conns]);
  const trades = useMemo(() => tradeCounts(conns), [conns]);

  const save = (c) => {
    // through the shared contact save (0.9.114): a rename here also renames their gifts, as on Contacts
    if (ctx.saveContact) ctx.saveContact(c);
    else ctx.setContacts((prev) => (prev || []).some((x) => x.id === c.id) ? prev.map((x) => x.id === c.id ? c : x) : [...(prev || []), c]);
    if (ctx.setContactTags) ctx.setContactTags((prev) => mergeTagList(prev, c.tags));
    if (ctx.addActivity) ctx.addActivity({ kind: "contact_saved", who: connectionName(c), desc: "Saved in Connections" });
    setEditing(null); setSel(c.id);
  };
  const blank = () => ({ id: "c" + Date.now() + Math.random().toString(36).slice(2, 6), type: "Individual", first: "", last: "", org: "", email: "", altEmail: "", cell: "", work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "TX", zip: "", tags: [], level: "", status: "", joined: "", renews: "", commPref: "Email", notes: "", connection: blankConnection() });

  if (editing) return <ConnectionEdit T={T} init={editing} allTags={ctx.contactTags || []} onCancel={() => setEditing(null)} onSave={save} />;
  if (picking) return (
    <Page T={T} title="Add someone already in Contacts" sub="Pick the contact; you can then fill in what they do, tags and notes." back={() => setPicking(false)}>
      <Panel T={T}><MemberSearch T={T} contacts={contacts.filter((c) => !isConnection(c))} value="" onPick={(id) => { const c = contacts.find((x) => x.id === id); if (c) { setPicking(false); setEditing({ ...c, connection: blankConnection(), tags: c.tags || [] }); } }} /></Panel>
    </Page>
  );
  if (sel) {
    const c = contacts.find((x) => x.id === sel);
    if (!c || !isConnection(c)) { queueMicrotask(() => setSel(null)); return null; }
    return <ConnectionDetail T={T} c={c} onBack={() => setSel(null)} onEdit={() => setEditing(c)}
      onTag={(t) => { setTagSel([t]); setQ(""); setTrade(""); setSel(null); }}
      onOpenFull={() => ctx.openContact && ctx.openContact(c.id)}
      onRemove={() => appConfirm(`Take ${connectionName(c)} out of Connections? Their contact record, tags and notes stay in Contacts.`).then((ok) => { if (ok) { const rest = { ...c }; delete rest.connection; ctx.setContacts((prev) => prev.map((x) => x.id === c.id ? rest : x)); setSel(null); } })} />;
  }

  const printList = () => {
    const e = escHtml;
    const groups = new Map();
    shown.forEach((c) => { const k = (c.connection.trade || "").trim() || "Other"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
    const keys = [...groups.keys()].sort((a, b) => (a === "Other") - (b === "Other") || a.localeCompare(b));
    printHTML("Connections", `<h1>Connections</h1><div class="sub">${shown.length} ${shown.length === 1 ? "person" : "people"}${tagSel.length ? " tagged " + e(tagSel.join(", ")) : ""}${q ? ` matching “${e(q)}”` : ""} · ${fmtDate(todayISO())}</div>
      ${keys.map((k) => `<h2 style="margin:14px 0 4px;font-size:14px">${e(k)}</h2><table><thead><tr><th>Name</th><th>Company</th><th>Phone</th><th>Email</th><th>Tags</th></tr></thead><tbody>
        ${groups.get(k).map((c) => `<tr><td>${e(connectionName(c))}</td><td>${e(connectionCompany(c))}</td><td>${e(bestPhone(c))}</td><td>${e(c.email || "")}</td><td>${e((c.tags || []).join(", "))}</td></tr>`).join("")}</tbody></table>`).join("")}`);
  };

  return (
    <Page T={T} title="Connections" help={HELP.connections} sub="People worth knowing: electricians, plumbers, printers, people at other organizations, anyone whose number you'll want later."
      action={<><button onClick={printList} disabled={!shown.length} style={btn(T, "secondary")}>Print list</button><button onClick={() => setPicking(true)} style={btn(T, "secondary")}>Add from Contacts</button><button data-add-connection onClick={() => setEditing(blank())} style={btn(T)}>+ Add connection</button></>}>
      <Panel T={T}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
          <input data-conn-search value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company, what they do, tags, notes, phone…" style={{ flex: "2 1 280px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 15, color: T.text, outline: "none" }} />
          <div style={{ flex: "1 1 180px" }}><Select T={T} label="What they do" value={trade} onChange={setTrade} options={[{ value: "", label: "Anything" }, ...trades.map(([t, n]) => ({ value: t, label: `${t} (${n})` }))]} /></div>
        </div>
        <TagFilter T={T} counts={tCounts} selected={tagSel} onChange={setTagSel} />
      </Panel>
      {conns.length === 0 ? (
        <Panel T={T}><div style={{ textAlign: "center", padding: "28px 10px", color: T.textMuted }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}><Glyph e="🤝" size={20} /></div>
          <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>No connections yet</div>
          <div style={{ fontSize: 14, marginTop: 4 }}>Add the electrician you trust, the county records clerk, the printer who does your newsletter. Tag them so you can find them later.</div>
        </div></Panel>
      ) : shown.length === 0 ? (
        <Panel T={T}><p style={{ fontSize: 14, color: T.textMuted, margin: 0, textAlign: "center", padding: "18px 0" }}>Nobody matches. <button onClick={() => { setQ(""); setTagSel([]); setTrade(""); }} style={linkBtn(T)}>Clear the search</button></p></Panel>
      ) : (
        <Panel T={T} title={`${shown.length} of ${conns.length}`}>
          {shown.map((c) => { const k = c.connection; const ph = bestPhone(c); return (
            <div key={c.id} data-conn={c.id} onClick={() => setSel(c.id)} className="hrow" style={{ display: "flex", gap: 14, alignItems: "center", padding: "10px 12px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 6, cursor: "pointer", flexWrap: "wrap" }}>
              <div style={{ flex: "2 1 220px", minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{connectionName(c)}{k.rating > 0 && <span style={{ color: T.orange, fontSize: 14, marginLeft: 8 }}>{stars(k.rating)}</span>}</div>
                <div style={muted2(T)}>{[k.trade, connectionCompany(c), c.city].filter(Boolean).join(" · ") || " "}</div>
              </div>
              <div style={{ flex: "1 1 180px", fontSize: 14 }} onClick={(e) => e.stopPropagation()}>
                {ph && <div><a href={`tel:${ph.replace(/[^0-9+]/g, "")}`} style={{ color: T.accent, textDecoration: "none" }}>{ph}</a></div>}
                {c.email && <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><a href={`mailto:${c.email}`} style={{ color: T.accent, textDecoration: "none" }}>{c.email}</a></div>}
              </div>
              <div style={{ flex: "1 1 200px", display: "flex", gap: 5, flexWrap: "wrap" }}>{(c.tags || []).map((t) => <Badge key={t} T={T}>{t}</Badge>)}</div>
            </div>); })}
        </Panel>
      )}
    </Page>
  );
}

function ConnectionDetail({ T, c, onBack, onEdit, onRemove, onOpenFull, onTag }) {
  const k = c.connection || {};
  const ph = (v) => v ? <a href={`tel:${v.replace(/[^0-9+]/g, "")}`} style={{ color: T.accent }}>{v}</a> : null;
  const addr = [c.addr1, c.addr2, [c.city, c.state].filter(Boolean).join(", ") + (c.zip ? " " + c.zip : "")].filter((x) => x && x.trim()).join(", ");
  return (
    <Page T={T} title={connectionName(c)} sub={[k.trade, connectionCompany(c)].filter(Boolean).join(" · ") || "Connection"} back={onBack}
      action={<><button onClick={onRemove} style={btn(T, "secondary")}>Remove from Connections</button><button onClick={onOpenFull} style={btn(T, "secondary")}>Full contact record</button><button onClick={onEdit} style={btn(T)}>Edit</button></>}>
      <div className="two-col" style={two}>
        <Panel T={T} title="How to reach them">
          {c.cell && <KV T={T} k="Cell" v={ph(c.cell)} />}
          {c.work && <KV T={T} k="Work" v={ph(c.work)} />}
          {c.landline && <KV T={T} k="Other phone" v={ph(c.landline)} />}
          {c.email && <KV T={T} k="Email" v={<a href={`mailto:${c.email}`} style={{ color: T.accent }}>{c.email}</a>} />}
          {k.website && <KV T={T} k="Website" v={<a href={webHref(k.website)} target="_blank" rel="noreferrer" style={{ color: T.accent, wordBreak: "break-all" }}>{k.website}</a>} />}
          {addr && <KV T={T} k="Address" v={addr} />}
          {!c.cell && !c.work && !c.landline && !c.email && !k.website && !addr && <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No phone, email or address yet.</p>}
        </Panel>
        <Panel T={T} title="About them">
          <KV T={T} k="What they do" v={k.trade || "—"} />
          {connectionCompany(c) && <KV T={T} k="Company / organization" v={connectionCompany(c)} />}
          {k.howKnown && <KV T={T} k="How we know them" v={k.howKnown} />}
          {k.lastUsed && <KV T={T} k="Last worked with" v={fmtDate(k.lastUsed)} />}
          {k.rating > 0 && <KV T={T} k="Would use again" v={<span style={{ color: T.orange }}>{stars(k.rating)}</span>} />}
          <KV T={T} k="Tags" v={(c.tags || []).length ? <span style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>{c.tags.map((t) => <button key={t} onClick={() => onTag(t)} title={`Everyone tagged ${t}`} style={{ border: "none", background: "none", padding: 0, cursor: "pointer" }}><Badge T={T}>{t}</Badge></button>)}</span> : "—"} />
        </Panel>
      </div>
      <Panel T={T} title="Notes">{c.notes ? <p style={{ fontSize: 14.5, margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{c.notes}</p> : <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No notes yet. Edit to add what they did for you, prices, who referred them.</p>}</Panel>
    </Page>
  );
}

function ConnectionEdit({ T, init, allTags, onSave, onCancel }) {
  const [c, setC] = useState({ ...init, connection: { ...blankConnection(), ...(init.connection || {}) } });
  const set = (k, v) => setC((p) => ({ ...p, [k]: v }));
  const setK = (k, v) => setC((p) => ({ ...p, connection: { ...p.connection, [k]: v } }));
  const isOrg = c.type === "Organization";
  const ok = isOrg ? String(c.org || "").trim() : (String(c.first || "").trim() || String(c.last || "").trim() || String(c.connection.company || "").trim());
  const isNew = !init.first && !init.last && !init.org;
  const doSave = () => onSave({ ...c, first: (c.first || "").trim(), last: (c.last || "").trim(), org: (c.org || "").trim(), cell: fmtPhone(c.cell || ""), work: fmtPhone(c.work || ""), landline: fmtPhone(c.landline || ""), connection: { ...c.connection, trade: c.connection.trade.trim(), company: c.connection.company.trim() } });
  return (
    <Page T={T} title={isNew ? "New connection" : `Edit ${connectionName(init)}`} sub="Fill in what you know; everything but a name is optional." back={onCancel}
      action={<><button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button><button data-save-connection onClick={doSave} disabled={!ok} style={{ ...btn(T), opacity: ok ? 1 : 0.5 }}>Save connection</button></>}>
      <Panel T={T} title="Who">
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {[["Individual", "A person"], ["Organization", "A business or organization"]].map(([v, l]) => (
            <button key={v} type="button" onClick={() => set("type", v)} style={btn(T, c.type === v ? "primary" : "secondary", "sm")}>{l}</button>))}
        </div>
        {isOrg ? (
          <Field T={T} label="Business / organization name" value={c.org || ""} onChange={(v) => set("org", v)} placeholder="e.g. Gulf Coast Electric" />
        ) : (
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 180px" }}><Field T={T} label="First name" value={c.first || ""} onChange={(v) => set("first", v)} /></div>
            <div style={{ flex: "1 1 180px" }}><Field T={T} label="Last name" value={c.last || ""} onChange={(v) => set("last", v)} /></div>
            <div style={{ flex: "2 1 240px" }}><Field T={T} label="Company / organization" value={c.connection.company} onChange={(v) => setK("company", v)} placeholder="Where they work, if anywhere" /></div>
          </div>
        )}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <div style={{ flex: "1 1 220px" }}>
            <label style={lbl(T)}>What they do</label>
            <input data-conn-trade list="conn-kinds" value={c.connection.trade} onChange={(e) => setK("trade", e.target.value)} placeholder="Electrician, plumber, county clerk…" style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none" }} />
            <datalist id="conn-kinds">{CONNECTION_KINDS.map((k) => <option key={k} value={k} />)}</datalist>
          </div>
          <div style={{ flex: "2 1 280px" }}><Field T={T} label="How we know them" value={c.connection.howKnown} onChange={(v) => setK("howKnown", v)} placeholder="Fixed the museum wiring in 2025; referred by Pat" /></div>
        </div>
      </Panel>
      <Panel T={T} title="Tags">
        <TagPicker T={T} value={c.tags || []} onChange={(t) => set("tags", t)} allTags={allTags} placeholder="Type a tag (e.g. Electrician, Galveston County, Recommended) and press Enter" />
        <p style={{ fontSize: 14, color: T.textMuted, margin: "8px 0 0" }}>Tags are shared with Contacts: make up any you like, and search or filter by them anywhere.</p>
      </Panel>
      <Panel T={T} title="How to reach them">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 160px" }}><Field T={T} label="Cell" value={c.cell || ""} onChange={(v) => set("cell", v)} /></div>
          <div style={{ flex: "1 1 160px" }}><Field T={T} label="Work / office" value={c.work || ""} onChange={(v) => set("work", v)} /></div>
          <div style={{ flex: "2 1 240px" }}><Field T={T} label="Email" value={c.email || ""} onChange={(v) => set("email", v)} /></div>
          <div style={{ flex: "2 1 240px" }}><Field T={T} label="Website" value={c.connection.website} onChange={(v) => setK("website", v)} placeholder="www…" /></div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <div style={{ flex: "3 1 260px" }}><Field T={T} label="Street address" value={c.addr1 || ""} onChange={(v) => set("addr1", v)} /></div>
          <div style={{ flex: "2 1 150px" }}><Field T={T} label="City" value={c.city || ""} onChange={(v) => set("city", v)} /></div>
          <div style={{ flex: "0 0 80px" }}><Field T={T} label="State" value={c.state || ""} onChange={(v) => set("state", v)} /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="ZIP" value={c.zip || ""} onChange={(v) => set("zip", v)} /></div>
        </div>
      </Panel>
      <Panel T={T} title="Notes">
        <textarea data-conn-notes value={c.notes || ""} onChange={(e) => set("notes", e.target.value)} style={area(T)} placeholder="What they did for us, prices, hours, who to ask for, anything you'll want to remember" />
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end", marginTop: 12 }}>
          <div style={{ flex: "0 0 180px" }}><Field T={T} label="Last worked with them" type="date" value={c.connection.lastUsed} onChange={(v) => setK("lastUsed", v)} /></div>
          <div><label style={lbl(T)}>Would use again</label>
            <div style={{ display: "flex" }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setK("rating", c.connection.rating === n ? 0 : n)} aria-label={`${n} of 5`} style={{ background: "none", border: "none", fontSize: 22, color: n <= (c.connection.rating || 0) ? T.orange : T.textDim, cursor: "pointer", padding: "0 2px" }}>{n <= (c.connection.rating || 0) ? "★" : "☆"}</button>)}</div></div>
        </div>
      </Panel>
    </Page>
  );
}

export { Connections, ConnectionEdit };
