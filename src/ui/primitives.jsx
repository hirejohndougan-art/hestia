import { Glyph } from "./glyph.jsx";
import React, { useState } from "react";
import { code128, PRINT_CSS, buildDoc, printNow, downloadText } from "../lib/print.js";
import { btn, linkBtn } from "./style.jsx";
import { fullName } from "../lib/contacts.js";
import { sortOptions, defaultSort, sortReportHTML, reportTablesCSV } from "../lib/tablesort.js";
import { mailEntry, MAIL_KINDS } from "../lib/maillog.js";
import { todayISO } from "../lib/format.js";
import { PRINT_FONT_CSS } from "../lib/printfonts.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// Shared app context for screens that need many collections without threading
// a dozen props (recently-deleted bin, appeals, visitor log, deposits, research).
const HestiaCtx = React.createContext({});
// ── In-app confirm modal (used by appConfirm) — replaces native window.confirm ──
function ConfirmModal({ T, req }) {
  if (!req) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", zIndex: 4000, display: "flex", alignItems: "center", justifyContent: "center" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) req.resolve(false); }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: 22, width: 420, maxWidth: "92vw", boxShadow: "0 18px 50px rgba(0,0,0,0.35)" }}>
        <div style={{ fontSize: 15, color: T.text, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{req.message}</div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
          <button autoFocus onClick={() => req.resolve(false)} style={{ border: `1px solid ${T.border}`, background: T.surfaceAlt, color: T.text, borderRadius: 8, padding: "8px 16px", fontSize: 14, cursor: "pointer" }}>Cancel</button>
          <button onClick={() => req.resolve(true)} style={{ border: "1px solid #b91c1c", background: "#dc2626", color: "#fff", borderRadius: 8, padding: "8px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>OK</button>
        </div>
      </div>
    </div>
  );
}
// ── In-app alert modal (used by appAlert) — replaces native window.alert ──
function AlertModal({ T, req }) {
  if (!req) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", zIndex: 4000, display: "flex", alignItems: "center", justifyContent: "center" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) req.resolve(); }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: 22, width: 420, maxWidth: "92vw", boxShadow: "0 18px 50px rgba(0,0,0,0.35)" }}>
        <div style={{ fontSize: 15, color: T.text, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{req.message}</div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
          <button autoFocus onClick={() => req.resolve()} style={{ border: `1px solid ${T.border}`, background: T.accentFill, color: "#fff", borderRadius: 8, padding: "8px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>OK</button>
        </div>
      </div>
    </div>
  );
}
// ── Error boundary: catches render crashes and shows a recovery message instead of a black screen ──
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("Hestia render error:", error, info.componentStack); }
  render() {
    if (this.state.error) {
      return React.createElement("div", { style: { padding: 40, color: "#ef4444", fontFamily: "system-ui", maxWidth: 600 } },
        React.createElement("h2", null, "Something went wrong"),
        React.createElement("p", { style: { color: "#94a3b8", fontSize: 15, lineHeight: 1.6 } }, "This page hit an error. The details are below: a screenshot of this screen is the most useful thing to send whoever looks after Hestia. Try again, or go to another page from the menu."),
        React.createElement("pre", { style: { fontSize: 14, color: "#f8fafc", background: "#1e293b", padding: 16, borderRadius: 8, overflow: "auto", whiteSpace: "pre-wrap" } }, String(this.state.error)),
        React.createElement("button", { onClick: () => this.setState({ error: null }), style: { marginTop: 16, padding: "10px 20px", background: "#3b82f6", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 15 } }, "Try again")
      );
    }
    return this.props.children;
  }
}
function Barcode({ value, height = 44, scale = 1.4, color = "#000", showText = true }) {
  const pattern = code128(value);
  let x = 0; const bars = [];
  for (let i = 0; i < pattern.length; i++) {
    const w = parseInt(pattern[i], 10) * scale;
    if (i % 2 === 0) bars.push(<rect key={i} x={x} y={0} width={w} height={height} fill={color} />);
    x += w;
  }
  return (
    <svg width={x} height={height + (showText ? 14 : 0)} viewBox={`0 0 ${x} ${height + (showText ? 14 : 0)}`} style={{ display: "block" }}>
      <rect x={0} y={0} width={x} height={height} fill="#fff" />
      {bars}
      {showText && <text x={x / 2} y={height + 11} textAnchor="middle" fontSize="11" fontFamily="ui-monospace,monospace" fill={color}>{value}</text>}
    </svg>
  );
}
// ════ shared primitives ════
const Page = ({ T, title, sub, action, back, children, help, wide, embedded }) => {
  const [showHelp, setShowHelp] = React.useState(false);
  // embedded: shown inside another page that already has the title and description
  // (Reports), so only the action buttons are drawn, not a second heading.
  if (embedded) return (
    <div>
      {action && <div className="page-actions" style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>{action}</div>}
      {children}
    </div>
  );
  return (
  <div className="page-pad" style={{ padding: "24px 24px 40px", maxWidth: wide ? "none" : 1360, margin: wide ? 0 : "0 auto" }}>
    <div className="page-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 18, gap: 16, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 300px", minWidth: 0 }}>
        {back && <button onClick={back} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, color: T.text, fontSize: 14, padding: "6px 12px", marginBottom: 10, fontWeight: 600, cursor: "pointer" }}>‹ Back</button>}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h1 style={{ fontFamily: T.fontDisplay, fontSize: 28, fontWeight: 800, lineHeight: 1.2, margin: 0 }}>{title}</h1>
          {help && <button onClick={() => setShowHelp(true)} title={`Help: ${title}`} aria-label="Help for this page" style={{ width: 24, height: 24, flexShrink: 0, borderRadius: "50%", border: `1.5px solid ${T.border}`, background: T.surfaceAlt, color: T.textMuted, fontSize: 14, fontWeight: 800, cursor: "pointer", display: "grid", placeItems: "center", lineHeight: 1 }}>?</button>}
        </div>
        {sub && <p style={{ fontSize: 14, color: T.textMuted, margin: "5px 0 0", maxWidth: 680, lineHeight: 1.5 }}>{sub}</p>}
      </div>
      <div className="page-actions" style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>{action}</div>
    </div>
    {children}
    {showHelp && help && <HelpModal T={T} title={title} help={help} onClose={() => setShowHelp(false)} />}
  </div>
  );
};
// ── help system: a "?" on each page opens this; content also surfaced in Settings → Help ──
function HelpModal({ T, title, help, onClose }) {
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 540, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 26 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <span style={{ fontSize: 20 }}><Glyph e="💡" size={20} /></span>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800 }}>{help.title || title}</div>
        </div>
        {help.intro && <p style={{ fontSize: 14.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 16px" }}>{help.intro}</p>}
        {(help.sections || []).map((s, i) => (
          <div key={i} style={{ marginBottom: 16 }}>
            {s.heading && <div style={{ fontSize: 14, fontWeight: 800, color: T.text, marginBottom: 6 }}>{s.heading}</div>}
            {Array.isArray(s.body) ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>{s.body.map((b, j) => <li key={j} style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.6, marginBottom: 4 }}>{b}</li>)}</ul>
            ) : <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>{s.body}</p>}
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
          <button onClick={onClose} style={btn(T)}>Got it</button>
        </div>
      </div>
    </div>
  );
}
// ── a small inline tooltip: a "?" the user hovers/taps for a one-line explanation ──
function Tip({ T, text }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span style={{ position: "relative", display: "inline-flex", verticalAlign: "middle" }}>
      <button type="button" onClick={() => setOpen((v) => !v)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
        aria-label="More info" style={{ width: 16, height: 16, marginLeft: 5, borderRadius: "50%", border: `1px solid ${T.borderMid}`, background: T.surfaceAlt, color: T.textMuted, fontSize: 12.5, fontWeight: 800, cursor: "help", display: "inline-grid", placeItems: "center", lineHeight: 1, padding: 0 }}>?</button>
      {open && (
        <span role="tooltip" style={{ position: "absolute", bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)", width: 230, background: T.text, color: T.surface, fontSize: 14, lineHeight: 1.45, padding: "8px 10px", borderRadius: T.radiusSm, boxShadow: T.shadowMd, zIndex: 70, fontWeight: 500, textTransform: "none", letterSpacing: 0 }}>{text}</span>
      )}
    </span>
  );
}
const Panel = ({ T, title, head, children, pad = 16 }) => (
  <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: pad, marginBottom: 13, boxShadow: T.shadow }}>
    {(title || head) && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 11, gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700, flex: "1 1 auto", minWidth: 0 }}>{title}</span>{head}</div>}
    {children}
  </div>
);
const Stat = ({ T, n, l, tone, sm, onClick }) => (
  <button onClick={onClick} disabled={!onClick} style={{ flex: 1, minWidth: 110, textAlign: "left", background: T.surface, border: `1px solid ${tone ? tone : T.border}`, borderRadius: T.radiusMd, padding: "10px 13px", boxShadow: T.shadow, cursor: onClick ? "pointer" : "default", opacity: 1 }}>
    <div style={{ fontFamily: T.fontDisplay, fontSize: sm ? 15 : 20, fontWeight: 800, color: tone || T.text, lineHeight: 1.1 }}>{n}</div>
    <div style={{ fontSize: 14, color: T.textMuted, marginTop: 1 }}>{l}</div>
  </button>
);
const Badge = ({ T, children, tone }) => {
  const c = tone || T.textMuted;
  const soft = { [T.green]: T.greenSoft, [T.orange]: T.orangeSoft, [T.red]: T.redSoft, [T.accent]: T.accentSoft, [T.purple]: T.purpleSoft }[c] || T.surfaceAlt;
  return <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: c, background: soft, border: `1px solid ${c}33`, padding: "2px 9px", borderRadius: 99, whiteSpace: "nowrap" }}>{children}</span>;
};
// A password input with an eye toggle to unmask what you've typed. Long app
// passwords from Gmail/etc. are painful to enter blind — showing them briefly
// lets you verify before saving. The rest of the styling matches the caller's
// existing input style so it drops in.
function PasswordInput({ T, value, onChange, placeholder, autoFocus, style }) {
  const [shown, setShown] = React.useState(false);
  return (
    <div style={{ position: "relative", width: "100%" }}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={shown ? "text" : "password"}
        autoFocus={autoFocus}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        style={{ ...(style || {}), paddingRight: 44, boxSizing: "border-box", width: "100%" }}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        title={shown ? "Hide password" : "Show password"}
        aria-label={shown ? "Hide password" : "Show password"}
        style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", padding: "4px 8px", fontSize: 15, lineHeight: 1 }}>
        {shown ? "HIDE" : "SHOW"}
      </button>
    </div>
  );
}
const Th = ({ T, children }) => <th style={{ textAlign: "left", fontSize: 14, textTransform: "uppercase", letterSpacing: 0.5, color: T.textDim, fontWeight: 700, padding: "8px 10px", borderBottom: `1px solid ${T.border}` }}>{children}</th>;
const Td = ({ T, children, name }) => <td style={{ padding: "11px 10px", color: name ? T.text : T.textMuted, fontWeight: name ? 700 : 400 }}>{children}</td>;
const Field = ({ T, label, value, onChange, placeholder, type = "text", w, onBlur, onKeyDown }) => (
  <div style={{ flex: w || 1, minWidth: 0 }}>
    <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{label}</label>
    <input aria-label={typeof label === "string" ? label : undefined} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} onKeyDown={onKeyDown} placeholder={placeholder} type={type}
      style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none" }} />
  </div>
);
const TextArea = ({ T, label, value, onChange, placeholder, w }) => (
  <div style={{ flex: w || 1, minWidth: 0, marginBottom: 12 }}>
    {label && <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{label}</label>}
    <textarea value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={3}
      style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none", lineHeight: 1.5, resize: "vertical", fontFamily: "inherit", boxSizing: "border-box" }} />
  </div>
);
const Select = ({ T, label, value, onChange, options, w }) => (
  <div style={{ flex: w || 1, minWidth: 0 }}>
    {label && <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{label}</label>}
    <select value={value} onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none" }}>
      {options.map((o) => { const val = typeof o === "object" ? o.value : o; const txt = typeof o === "object" ? o.label : o; return <option key={val} value={val}>{txt}</option>; })}
    </select>
  </div>
);
// ════ PRINT PREVIEW (accurate in-app preview before the OS print dialog) ════
function PrintPreview({ T, job, onClose }) {
  const { title, headerHTML } = job;
  const isLabels = /class="label-sheet"/.test(job.bodyHTML || "");
  // Report tables can be put in any column's order before printing. They open alphabetized
  // by name (by last name) unless the table is a dated ledger; "As built" keeps the report's own order.
  const sortOpts = React.useMemo(() => isLabels ? [] : sortOptions(job.bodyHTML), [job.bodyHTML, isLabels]);
  const [sort, setSort] = useState(() => isLabels ? null : (job.sort || defaultSort(job.bodyHTML))); // job.sort: the order chosen on screen
  const bodyHTML = React.useMemo(() => sortReportHTML(job.bodyHTML, sort), [job.bodyHTML, sort]);
  const optKey = (o) => o ? o.col + "|" + o.by : "";
  // the exact HTML the printer receives, rendered onto simulated US-Letter paper.
  // Label sheets bring their own page sizing/margins, so we render them flush (no .pp-page letter padding).
  const docHTML = isLabels
    ? `<style>
        ${PRINT_FONT_CSS}
        body{margin:0;padding:0;background:transparent;}
        .pp-page{background:#fff;margin:0 auto 18px;box-shadow:0 2px 10px rgba(0,0,0,.25);display:inline-block;}
      </style><div class="pp-page">${bodyHTML}</div>`
    : `<style>${PRINT_CSS}
    .pp-page{width:8.5in;min-height:11in;background:#fff;margin:0 auto 18px;padding:0.6in 0.75in;box-sizing:border-box;box-shadow:0 2px 10px rgba(0,0,0,.25);}
    body{padding:0;margin:0;background:transparent;max-width:none;}
  </style><div class="pp-page">${buildDoc(title, bodyHTML, headerHTML)}</div>`;
  // A mailing (letters, labels, postcards, thank-yous…) asks afterwards whether it printed right,
  // and only then records it in the mailing history. "Not now" records nothing.
  const ctx = React.useContext(HestiaCtx) || {};
  const mailing = job.mailing || null;
  const [askSent, setAskSent] = useState(false);
  const [mailName, setMailName] = useState(() => (mailing && mailing.name) || "");
  const doPrint = () => {
    if (mailing && ctx.setMailLog) { setTimeout(() => printNow(title, bodyHTML, headerHTML), 60); setAskSent(true); return; }
    onClose(); setTimeout(() => printNow(title, bodyHTML, headerHTML), 60);
  };
  const markSent = () => {
    const entry = mailEntry({ ...mailing, name: mailName }, todayISO());
    if (entry.ids.length) ctx.setMailLog((prev) => [...(prev || []), entry]);
    if (typeof mailing.onSent === "function") mailing.onSent(entry);
    onClose();
  };
  // spreadsheet copy of the report's tables, in the order shown
  const csv = React.useMemo(() => isLabels ? "" : reportTablesCSV(bodyHTML), [bodyHTML, isLabels]);
  const exportCSV = () => { const name = String(title || "report").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "report"; downloadText(name + ".csv", "\uFEFF" + csv); };
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(15,23,42,0.75)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 18px", background: T.surface, borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <span style={{ fontSize: 18 }}><Glyph e="🖨️" size={20} /></span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Print preview</div>
            <div style={{ fontSize: 14, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {sortOpts.length > 0 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginRight: 6 }}>
              <label htmlFor="pp-sort" style={{ fontSize: 14, color: T.textMuted, fontWeight: 600 }}>Sort rows by</label>
              <select id="pp-sort" value={sort ? optKey(sort) : ""} onChange={(e) => { const o = sortOpts.find((x) => optKey(x) === e.target.value); setSort(o ? { col: o.col, by: o.by, dir: sort && sort.col === o.col ? sort.dir : "asc" } : null); }}
                style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 14, color: T.text }}>
                <option value="">As built (report’s own order)</option>
                {sortOpts.map((o) => <option key={optKey(o)} value={optKey(o)}>{o.label}</option>)}
              </select>
              {sort && <button onClick={() => setSort({ ...sort, dir: sort.dir === "desc" ? "asc" : "desc" })} title="Reverse the order" style={btn(T, "secondary")}>{sort.dir === "desc" ? "↓ Z–A / high–low" : "↑ A–Z / low–high"}</button>}
            </div>
          )}
          {csv && <button onClick={exportCSV} title="Save the table(s) in this report as a spreadsheet file (opens in Excel), in the order shown" style={btn(T, "secondary")}>Export CSV</button>}
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={doPrint} style={btn(T)}>Print…</button>
        </div>
      </div>
      {askSent && mailing && (
        <div role="dialog" aria-label="Mark as sent" style={{ position: "absolute", inset: 0, zIndex: 2, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: T.surface, color: T.text, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22, maxWidth: 460, width: "100%" }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 6 }}>Did {(mailing.ids || []).length > 1 ? `all ${mailing.ids.length}` : "it"} print correctly?</div>
            <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Mark as sent and {(mailing.ids || []).length > 1 ? `each of the ${mailing.ids.length} people gets` : (mailing.ids || []).length ? "they get" : "it is recorded with"} a {(MAIL_KINDS[mailing.kind] || "mailing").toLowerCase()} entry dated today{(mailing.ids || []).length ? " on their timeline" : ""}{mailing.kind === "ack" ? ", and the gift is marked thanked" : mailing.kind === "tribute" ? ", and the gift shows the family was notified" : ""}. If something went wrong, choose Not now and print again {"\u2014"} nothing is recorded.</p>
            <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }} htmlFor="ml-name">Name for this mailing</label>
            <input id="ml-name" value={mailName} onChange={(e) => setMailName(e.target.value)} style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none", marginBottom: 14 }} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button onClick={onClose} style={btn(T, "secondary")}>Not now</button>
              <button onClick={markSent} style={btn(T)}>Mark as sent</button>
            </div>
          </div>
        </div>
      )}
      <div style={{ flex: 1, overflow: "auto", background: "#64748b", padding: "24px 16px" }}>
        <iframe title="print preview" sandbox="" srcDoc={docHTML} style={{ width: "min(8.7in, 100%)", height: "calc(100vh - 120px)", border: "none", display: "block", margin: "0 auto", background: "transparent" }} />
      </div>
    </div>
  );
}
// ── type-to-search member picker ──
function MemberSearch({ T, contacts, value, onPick, placeholder }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const picked = contacts.find((c) => c.id === value);
  // (contacts without an email used to crash this search — c.email.toLowerCase())
  const matches = q.trim() === "" ? [] : contacts.filter((c) => fullName(c).toLowerCase().includes(q.toLowerCase()) || String(c.email || "").toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  if (picked) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", border: `1px solid ${T.accent}`, borderRadius: T.radiusMd, background: T.accentSoft, padding: "9px 12px" }}>
        <div><div style={{ fontSize: 14.5, fontWeight: 700, color: T.text }}>{fullName(picked)}</div><div style={{ fontSize: 14, color: T.textMuted }}>{picked.level || "No level"} · {picked.city}, {picked.state}</div></div>
        <button onClick={() => { onPick(""); setQ(""); }} style={linkBtn(T)}>Change</button>
      </div>
    );
  }
  return (
    <div style={{ position: "relative" }}>
      <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={placeholder || "Type a name or email…"} autoFocus={!placeholder}
        style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none" }} />
      {open && matches.length > 0 && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadowMd, zIndex: 10, maxHeight: 220, overflowY: "auto" }}>
          {matches.map((c) => (
            <button key={c.id} onClick={() => { onPick(c.id); setOpen(false); }} style={{ width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", border: "none", borderBottom: `1px solid ${T.border}`, background: "transparent", color: T.text, cursor: "pointer" }}>
              <span><span style={{ fontSize: 14.5, fontWeight: 600 }}>{fullName(c)}</span><span style={{ fontSize: 14, color: T.textMuted, marginLeft: 8 }}>{c.email}</span></span>
              {c.level && <Badge T={T}>{c.level}</Badge>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── exports ──
// Tabs that look like tabs (build list 61, after 0.9.116): an underlined strip, so switching views never
// looks like one more action button. tabs = [{ id, label, count? }]; count shows as a small number.
const Tabs = ({ T, tabs, value, onChange, label }) => (
  <div role="tablist" aria-label={label || "Sections"} data-tabs style={{ display: "flex", gap: 2, flexWrap: "wrap", borderBottom: `1px solid ${T.border}`, marginBottom: 16 }}>
    {tabs.map((t) => { const on = t.id === value; return (
      <button key={t.id} role="tab" data-tab={t.id} aria-selected={on} onClick={() => onChange(t.id)}
        style={{ background: "transparent", border: "none", borderBottom: `3px solid ${on ? T.accent : "transparent"}`, marginBottom: -1, padding: "11px 15px", fontSize: 15, fontWeight: 600, color: on ? T.text : T.textMuted, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit" }}>
        {t.label}{t.count != null && t.count !== "" && <span style={{ fontSize: 14, fontWeight: 700, minWidth: 18, padding: "1px 6px", borderRadius: 99, background: on ? T.accentSoft : T.surfaceAlt, color: on ? T.accent : T.textMuted }}>{t.count}</span>}
      </button>); })}
  </div>
);
export { Tabs, HestiaCtx, ConfirmModal, AlertModal, ErrorBoundary, Barcode, Page, HelpModal, Tip, Panel, Stat, Badge, PasswordInput, Th, Td, Field, TextArea, Select, PrintPreview, MemberSearch };
