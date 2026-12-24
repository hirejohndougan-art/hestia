import React from "react";
import { Panel } from "./primitives.jsx";
import { btn } from "./style.jsx";
import { Ellipsis } from "lucide-react";

// ── Shared pieces of the 0.9.122 look ──
// A row that says how many, what, and has the button that deals with it (Dashboard, Membership).
function ActionRow({ T, n, title, sub, action, onAction, primary, warn, last }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 18px", padding: "13px 0", borderBottom: last ? "none" : `1px solid ${T.border}` }}>
      {n !== undefined && <span style={{ minWidth: 46, fontFamily: T.fontDisplay, fontSize: 25, fontWeight: 800, lineHeight: 1, color: warn ? T.orange : T.text }}>{n}</span>}
      <div style={{ flex: "1 1 240px", minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 15.5 }}>{title}</div>
        {sub && <div style={{ color: T.textMuted, fontSize: 14, marginTop: 1 }}>{sub}</div>}
      </div>
      {action && <button onClick={onAction} style={btn(T, primary ? "primary" : "secondary")}>{action}</button>}
    </div>
  );
}
// Sideways bars: rows = [{ label, n, note }]
function HBars({ T, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return rows.map((r) => (
    <div key={r.label} style={{ display: "grid", gridTemplateColumns: "minmax(110px, 170px) minmax(0, 1fr) 40px 72px", gap: 14, alignItems: "center", padding: "8px 0", fontSize: 15 }}>
      <span>{r.label}</span>
      <span style={{ height: 16, borderRadius: 4, background: T.accentFill, width: `${Math.max(r.n ? 2 : 0, (r.n / max) * 100)}%` }} />
      <strong style={{ textAlign: "right" }}>{r.n}</strong>
      <span style={{ textAlign: "right", color: T.textMuted }}>{r.note}</span>
    </div>));
}
// Upright bars, one or two colors: cols = [{ label, title, parts: [{ n, color }] }]
function VBars({ T, cols, height = 130, show = (n) => n }) {
  const sum = (c) => c.parts.reduce((a, p) => a + p.n, 0);
  const max = Math.max(1, ...cols.map(sum));
  return (
    <div style={{ display: "flex", gap: 14, alignItems: "flex-end", textAlign: "center" }}>
      {cols.map((c) => (
        <div key={c.label} title={c.title} style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 5, whiteSpace: "nowrap" }}>{show(sum(c))}</div>
          <div style={{ borderRadius: "5px 5px 0 0", overflow: "hidden", borderBottom: `1px solid ${T.borderMid}` }}>
            {c.parts.filter((p) => p.n > 0).map((p, i) => <div key={i} style={{ height: Math.max(3, (p.n / max) * height), background: p.color, marginTop: i ? 2 : 0 }} />)}
          </div>
          <div style={{ color: T.textMuted, fontSize: 14, marginTop: 6, whiteSpace: "nowrap" }}>{c.label}</div>
        </div>))}
    </div>
  );
}
// A page with nothing on it yet: what it is for, and the one thing to do.
function Empty({ T, title, children, action, onAction }) {
  return (
    <Panel T={T}>
      <div style={{ textAlign: "center", padding: "26px 12px" }}>
        <h2 style={{ margin: "0 0 6px", fontFamily: T.fontDisplay, fontSize: 20, fontWeight: 800 }}>{title}</h2>
        <p style={{ margin: "0 auto", maxWidth: "48ch", color: T.textMuted, fontSize: 15, lineHeight: 1.5 }}>{children}</p>
        {action && <button onClick={onAction} style={{ ...btn(T), marginTop: 16 }}>{action}</button>}
      </div>
    </Panel>
  );
}
// Filter chips: options = [{ id, label, n }]
function Chips({ T, options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label || "Show"} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => { const on = o.id === value; return (
        <button key={o.id} onClick={() => onChange(o.id)} aria-pressed={on}
          style={{ minHeight: 40, padding: "0 14px", borderRadius: 20, border: `1px solid ${on ? T.accent : T.borderMid}`, background: on ? T.accentSoft : "transparent", color: T.text, fontSize: 14.5, fontWeight: 600 }}>
          {o.label}{o.n !== undefined && <span style={{ fontWeight: 400, color: T.textMuted }}> {o.n}</span>}
        </button>); })}
    </div>
  );
}
// The "…" button at the end of a row, for what is done rarely (edit, receipt, delete).
function RowMenu({ T, items, label }) {
  const [at, setAt] = React.useState(null); const ref = React.useRef(null);
  React.useEffect(() => {
    if (!at) return undefined;
    const off = (e) => { if (!e.target.closest || !e.target.closest("[data-rowmenu]")) setAt(null); };
    const esc = (e) => { if (e.key === "Escape") setAt(null); };
    const away = () => setAt(null);
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc); window.addEventListener("scroll", away, true);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", away, true); };
  }, [at]);
  const list = (items || []).filter(Boolean);
  const toggle = () => { if (at) { setAt(null); return; } const r = ref.current.getBoundingClientRect(); const h = list.length * 42 + 12; setAt({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + h > window.innerHeight ? Math.max(8, r.top - h) : r.bottom + 2 }); };
  return (
    <span data-rowmenu>
      <button ref={ref} onClick={(e) => { e.stopPropagation(); toggle(); }} aria-haspopup="menu" aria-expanded={!!at} aria-label={label} title={label}
        style={{ width: 40, height: 34, display: "inline-grid", placeItems: "center", border: "none", borderRadius: 8, background: at ? T.accentSoft : "transparent", color: T.text }}><Ellipsis aria-hidden="true" size={20} /></button>
      {at && (
        <div role="menu" onClick={(e) => e.stopPropagation()} style={{ position: "fixed", right: at.right, top: at.top, minWidth: 190, background: T.surface, border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, boxShadow: T.shadowMd, padding: 5, zIndex: 150, textAlign: "left" }}>
          {list.map((it) => <button key={it.label} role="menuitem" onClick={() => { setAt(null); it.onClick(); }} style={{ display: "block", width: "100%", minHeight: 40, textAlign: "left", border: "none", borderRadius: T.radiusSm, background: "transparent", padding: "0 11px", fontSize: 14.5, color: it.danger ? T.red : T.text }}>{it.label}</button>)}
        </div>)}
    </span>
  );
}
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
              style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderTop: it.danger && n > 0 ? `1px solid ${T.border}` : "none", background: "transparent", padding: "8px 10px", fontSize: 14.5, color: it.danger ? T.red : T.text, cursor: "pointer", borderRadius: T.radiusSm, fontFamily: "inherit" }}>{it.label}</button>))}
        </div>)}
    </span>
  );
}
export { MoreMenu, ActionRow, HBars, VBars, Empty, Chips, RowMenu };
