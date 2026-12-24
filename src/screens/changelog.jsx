// src/screens/changelog.jsx — Change history: every change to Hestia's data, by you or by
// Claude, newest first. Each one can be opened to see what it changed, field by field, and
// undone on its own — even days later, after Hestia has been closed.

import React, { useMemo, useState } from "react";
import { HestiaCtx } from "../ui/primitives.jsx";
import { btn, linkBtn } from "../ui/style.jsx";
import { fieldChanges, canUndo, keyName, fmtValue } from "../lib/changelog.js";
import { appConfirm } from "../lib/runtime.js";

const dayOf = (iso) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const FIELD_WORDS = { first: "First name", last: "Last name", org: "Organization", amt: "Amount", amount: "Amount", renews: "Renews", docType: "Type", correspondent: "From", docDate: "Date on the document", asn: "Archive number", folderId: "Folder" };
const fieldWord = (f) => FIELD_WORDS[f] || f.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function ChangeDetail({ T, c }) {
  const what = keyName(c.key);
  if (c.outside) return <div style={{ fontSize: 14, color: T.textMuted }}>{what === "vault" ? "Password Vault" : what}: {c.kind} {c.name}{c.key === "vault" ? " (passwords themselves are never shown here)" : ""}</div>;
  if (c.big) return <div style={{ fontSize: 14, color: T.textMuted }}>{c.kind} {what} {c.name} — {c.old ? "an older change; its details are no longer kept" : "too big to keep here (it holds a picture or file)"}</div>;
  if (c.whole) {
    return <div style={{ fontSize: 14 }}><strong>{what}</strong>{c.name === "order" ? " (order)" : ""}: <span style={{ color: T.textMuted }}>{fmtValue(c.before)}</span> → {fmtValue(c.after)}</div>;
  }
  const verb = c.before == null ? "Added" : c.after == null ? "Deleted" : "Changed";
  const fields = c.before && c.after ? fieldChanges(c.before, c.after).filter((f) => !/^(updated|modified|_)/.test(f.field)) : [];
  const shown = c.before == null ? Object.entries(c.after).filter(([k, v]) => v !== "" && v != null && k !== "id" && !(Array.isArray(v) && !v.length)).slice(0, 8) : [];
  return (
    <div style={{ fontSize: 14, marginBottom: 6 }}>
      <div><strong>{verb} {what}</strong> {c.name}</div>
      {fields.length > 0 && (
        <table style={{ borderCollapse: "collapse", marginTop: 3 }}><tbody>
          {fields.slice(0, 20).map((f) => (
            <tr key={f.field}><td style={{ padding: "2px 10px 2px 0", color: T.textMuted, verticalAlign: "top" }}>{fieldWord(f.field)}</td><td style={{ padding: "2px 8px 2px 0", textDecoration: "line-through", color: T.textMuted, verticalAlign: "top" }}>{fmtValue(f.before)}</td><td style={{ padding: "2px 0", verticalAlign: "top" }}>{fmtValue(f.after)}</td></tr>
          ))}
        </tbody></table>
      )}
      {shown.length > 0 && <div style={{ color: T.textMuted, marginTop: 2 }}>{shown.map(([k, v]) => `${fieldWord(k)}: ${fmtValue(v)}`).join(" · ")}</div>}
    </div>
  );
}

function ChangeHistory({ T }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const log = Array.isArray(ctx.changeLog) ? ctx.changeLog : [];
  const [who, setWho] = useState("all");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(() => new Set());
  const [shown, setShown] = useState(100);
  const [msg, setMsg] = useState(null); // { id, conflicts, ok }
  const kinds = useMemo(() => [...new Set(log.flatMap((e) => e.changes.map((c) => c.key)))].sort((a, b) => keyName(a).localeCompare(keyName(b))), [log]);
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return log.filter((e) => (who === "all" || (who === "claude" ? e.by === "Claude" : e.by !== "Claude"))
      && (!kind || e.changes.some((c) => c.key === kind))
      && (!ql || `${e.label} ${e.note || ""} ${e.changes.map((c) => c.name || "").join(" ")}`.toLowerCase().includes(ql)));
  }, [log, who, kind, q]);
  const sel = { background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.text, borderRadius: T.radiusSm, padding: "7px 10px", fontSize: 14 };
  const doUndo = async (e, force) => {
    if (force && !await appConfirm(`Undo “${e.label}” anyway? The fields it changed go back to how they were before it, replacing the later changes to those same fields (you can undo this too).`)) return;
    const r = await ctx.undoFromLog(e.id, { force });
    setVaultPw(""); setMsg({ id: e.id, ...r });
  };
  // a Password Vault change: the vault is locked on this page, so its password is asked for here
  const [vaultPw, setVaultPw] = useState("");
  const undoVault = async (e) => { if (!vaultPw) return; const r = await ctx.undoFromLog(e.id, { vaultPassword: vaultPw }); setVaultPw(""); setMsg({ id: e.id, ...r }); };
  let lastDay = "";
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who" style={sel}><option value="all">Everyone</option><option value="you">Changes by people</option><option value="claude">Changes by Claude</option></select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What" style={sel}><option value="">Everything</option>{kinds.map((k) => <option key={k} value={k}>{keyName(k)}</option>)}</select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search changes (a name, a word…)" style={{ ...sel, flex: "1 1 220px" }} />
      </div>
      {list.length === 0 ? <p style={{ fontSize: 14.5, color: T.textMuted }}>{log.length ? "No changes match." : "No changes yet. From now on every change to Hestia's data is listed here."}</p> : list.slice(0, shown).map((e) => {
        const day = dayOf(e.at); const head = day !== lastDay; lastDay = day;
        const isOpen = open.has(e.id);
        const m = msg && msg.id === e.id ? msg : null;
        return (
          <React.Fragment key={e.id}>
            {head && <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 0.4, textTransform: "uppercase", color: T.textMuted, margin: "16px 0 6px" }}>{day}</div>}
            <div data-change={e.id} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 6, opacity: e.undone ? 0.65 : 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, color: T.textMuted, width: 62 }}>{timeOf(e.at)}</span>
                <span style={{ fontSize: 14, fontWeight: 800, padding: "2px 8px", borderRadius: 99, background: e.by === "Claude" ? T.purpleSoft : T.surfaceAlt, color: e.by === "Claude" ? T.purple : T.textMuted }}>{e.by === "Claude" ? "Claude" : "You"}</span>
                <span style={{ flex: 1, minWidth: 180, fontSize: 14.5, fontWeight: 600 }}>{e.label}{e.undone ? <span style={{ marginLeft: 8, fontSize: 14, color: T.orange, fontWeight: 700 }}>Undone</span> : null}</span>
                <button onClick={() => setOpen((s) => { const n = new Set(s); n.has(e.id) ? n.delete(e.id) : n.add(e.id); return n; })} style={linkBtn(T)}>{isOpen ? "Hide details" : "Details"}</button>
                {canUndo(e) && <button onClick={() => doUndo(e, false)} style={btn(T, "secondary", "sm")}>Undo this change</button>}
              </div>
              {e.note && <div style={{ fontSize: 14, color: T.textMuted, margin: "4px 0 0 72px" }}>{e.note}</div>}
              {isOpen && <div style={{ margin: "8px 0 0 72px" }}>{e.changes.map((c, i) => <ChangeDetail key={i} T={T} c={c} />)}</div>}
              {m && (m.ok ? <div style={{ fontSize: 14, color: T.green, margin: "6px 0 0 72px" }}>Undone. {m.conflicts && m.conflicts.length ? `(${m.conflicts.join("; ")})` : ""} The undo is listed at the top, so it can be undone too.</div> : m.vaultLocked ? (
                <form onSubmit={(ev) => { ev.preventDefault(); undoVault(e); }} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 14, color: T.orange, margin: "6px 0 0 72px" }}>
                  <span>{m.wrong ? "That password isn’t right. Enter the vault password to undo this:" : "Enter the vault password to undo this:"}</span>
                  <input type="password" autoFocus aria-label="Vault password" autoComplete="off" value={vaultPw} onChange={(ev) => setVaultPw(ev.target.value)} style={{ ...sel, padding: "5px 9px", width: 170 }} />
                  <button type="submit" disabled={!vaultPw} style={btn(T, "secondary", "sm")}>Undo</button>
                </form>
              ) : (
                <div style={{ fontSize: 14, color: T.orange, margin: "6px 0 0 72px" }}>
                  Not undone: {m.conflicts.join("; ")}.{" "}
                  {canUndo(e) && <button onClick={() => doUndo(e, true)} style={{ ...linkBtn(T), color: T.orange }}>Undo anyway</button>}
                </div>
              ))}
            </div>
          </React.Fragment>
        );
      })}
      {list.length > shown && <div style={{ textAlign: "center", marginTop: 10 }}><button onClick={() => setShown(shown + 200)} style={btn(T, "secondary")}>Show older changes</button></div>}
      <p style={{ fontSize: 14, color: T.textMuted, marginTop: 18 }}>Hestia keeps the last 2,000 changes (up to about 20 MB; past that, the oldest are listed but can’t be undone). Ctrl+Z / Ctrl+Y still undo and redo the most recent changes as you work.</p>
    </div>
  );
}

// Everyday activity (renewals, letters, edits): it was a long list at the bottom of the Document Center.
function ActivityLog({ T, log }) {
  const [n, setN] = useState(100); const list = log || [];
  if (!list.length) return <p style={{ fontSize: 14.5, color: T.textMuted }}>Nothing yet. Renewals, gifts, dues edits and letters are listed here as they happen.</p>;
  return <div>{list.slice(0, n).map((e) => (
    <div key={e.id} style={{ display: "flex", gap: 16, padding: "9px 0", borderBottom: `1px solid ${T.border}`, fontSize: 14.5 }}>
      <span style={{ width: 170, flexShrink: 0, color: T.textMuted }}>{e.ts ? new Date(e.ts).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</span>
      <span style={{ flex: 1, minWidth: 0 }}><strong>{e.who || ""}</strong> <span style={{ color: T.textMuted }}>{e.desc}</span></span>
    </div>))}{list.length > n && <button onClick={() => setN(n + 200)} style={{ ...btn(T, "secondary"), marginTop: 12 }}>Show older</button>}</div>;
}
export { ChangeHistory, ActivityLog };
