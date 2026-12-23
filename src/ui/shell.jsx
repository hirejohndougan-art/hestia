import React, { useState } from "react";
import { tiny, lblS, btn } from "./style.jsx";
import { Panel } from "./primitives.jsx";
import { HELP } from "../lib/help.js";
import { NotificationBell } from "../screens/notifications.jsx";
import { NavIcon } from "./icons.jsx";
import { appAlert, appConfirm } from "../lib/runtime.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// Horizontal top navigation — the alternative to the sidebar. Grouped sections
// (People, Correspondence, …) become hover/click dropdowns; standalone items
// (Dashboard, Calendar, Settings, Help) are direct buttons. Selected via
// Settings → Theme → Menu layout.
// ── Search everything (0.9.115): the top menu's search box, now also at the top of the
// sidebar. Ctrl+K (Cmd+K on a Mac) jumps to it from anywhere; Enter opens the first
// match, the arrow keys move through the list, Esc clears it.
function GlobalSearch({ T, search, onJump, setPage, width, full, focusReq }) {
  const [gq, setGq] = useState("");
  const [hi, setHi] = useState(0);
  const inputRef = React.useRef(null);
  React.useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === "k") { const el = inputRef.current; if (el && el.offsetParent !== null) { e.preventDefault(); el.focus(); el.select(); } } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  React.useEffect(() => { if (focusReq && inputRef.current) inputRef.current.focus(); }, [focusReq]);
  // ── Global search: match across contacts, grants, documents, events, catalog ──
  const results = React.useMemo(() => {
    const ql = gq.trim().toLowerCase();
    if (ql.length < 2 || !search) return [];
    const out = [];
    const push = (type, icon, label, sub, page, id) => out.push({ type, icon, label, sub, page, id });
    for (const c of (search.contacts || [])) {
      if (`${c.first || ""} ${c.last || ""} ${c.org || ""} ${c.email || ""} ${(c.tags || []).join(" ")} ${(c.connection && (c.connection.trade + " " + c.connection.company)) || ""}`.toLowerCase().includes(ql)) push("Contact", "🗂️", (c.org || `${c.first || ""} ${c.last || ""}`).trim() || "(unnamed)", c.email || c.level || "", "contacts", c.id);
      if (out.length > 40) break;
    }
    for (const g of (search.grants || [])) if (`${g.funder || ""} ${g.program || ""}`.toLowerCase().includes(ql)) push("Grant", "📜", g.funder || "(grant)", g.program || "", "grants", g.id);
    for (const d of (search.documents || [])) if (`${d.name || ""} ${(d.tags || []).join(" ")}`.toLowerCase().includes(ql)) push("Document", "📄", d.name || "(file)", (d.tags || []).join(", "), "documents", d.id);
    for (const e of (search.events || [])) if (`${e.name || e.title || ""}`.toLowerCase().includes(ql)) push("Event", "📅", e.name || e.title || "(event)", e.date || "", "events", e.id);
    for (const s of (search.stock || [])) if (`${s.name || ""} ${s.code || s.sku || ""}`.toLowerCase().includes(ql)) push("Shop item", "🏷️", s.name || "(item)", s.sku || "", "catalog", s.id);
    // many matching contacts leave room for the rest (an event used to be missing when 40 people matched)
    const people = out.filter((r) => r.type === "Contact"), others = out.filter((r) => r.type !== "Contact").slice(0, 40);
    return [...people.slice(0, 40 - Math.min(others.length, 15)), ...others].slice(0, 40);
  }, [gq, search]);
  const jump = (r) => { setGq(""); if (onJump) onJump(r.page, r.id); else setPage(r.page); };
  React.useEffect(() => { setHi(0); }, [gq]);
  const onKeyDown = (e) => {
    if (e.key === "Escape") { setGq(""); e.currentTarget.blur(); return; }
    if (!results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(results.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); jump(results[Math.min(hi, results.length - 1)]); }
  };
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || "");
  return (
        <div style={{ position: "relative", width: full ? "100%" : undefined }} onClick={(e) => e.stopPropagation()}>
        <input ref={inputRef} value={gq} onChange={(e) => setGq(e.target.value)} onKeyDown={onKeyDown} placeholder={`Search everything\u2026 (${mac ? "\u2318" : "Ctrl+"}K)`} aria-label="Search everything"
          style={{ width: full ? "100%" : width || 200, boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "7px 11px", fontSize: 13, color: T.text, outline: "none" }} />
        {gq.trim().length >= 2 && (
          <div style={{ position: "absolute", top: "100%", ...(full ? { left: 0 } : { right: 0 }), marginTop: 4, width: 320, maxHeight: 420, overflow: "auto", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadowLg, padding: 5, zIndex: 250 }}>
            {results.length === 0 ? (
              <div style={{ padding: "14px 12px", fontSize: 13, color: T.textMuted, textAlign: "center" }}>No matches for "{gq.trim()}".</div>
            ) : results.map((r, i) => (
              <button key={i} onClick={() => jump(r)} onMouseEnter={() => setHi(i)}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderRadius: T.radiusSm, border: "none", background: i === hi ? T.surfaceAlt : "transparent", color: T.text, fontSize: 13, cursor: "pointer", textAlign: "left" }}>
                <span style={{ width: 18, textAlign: "center", flexShrink: 0 }}>{r.icon}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
                  {r.sub ? <span style={{ display: "block", fontSize: 11, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.sub}</span> : null}
                </span>
                <span style={{ fontSize: 10.5, color: T.textDim, flexShrink: 0 }}>{r.type}</span>
              </button>
            ))}
          </div>
        )}
        </div>
  );
}
function TopNav({ T, groups, page, setPage, orgInfo, badges, search, onJump, dark, setDark }) {
  const [openMenu, setOpenMenu] = useState(null);
  const hoverTimer = React.useRef(null);
  // The bell and its list live in screens/notifications.jsx (NotificationBell) since 0.9.93.
  // Hover-open with a small close delay so moving between the button and its
  // dropdown doesn't snap it shut. Click still toggles (and works on touch).
  // The click that follows the hover leaves the menu open (it used to close the one the mouse had just
  // opened); the next click closes it.
  const byHover = React.useRef(null);
  const hoverOpen = (id) => { if (openMenu !== id) byHover.current = id; if (hoverTimer.current) { clearTimeout(hoverTimer.current); hoverTimer.current = null; } setOpenMenu(id); };
  const hoverClose = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setOpenMenu(null), 180); };
  React.useEffect(() => {
    const close = () => setOpenMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);
  const allIds = (g) => g.items.map((i) => i.id);
  const isActiveGroup = (g) => allIds(g).includes(page);


  return (
    <div style={{ minHeight: 52, flexShrink: 0, background: T.surface, borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 4, padding: "0 12px", position: "sticky", top: 0, zIndex: 200, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, paddingRight: 14, marginRight: 4, borderRight: `1px solid ${T.border}`, flexShrink: 0 }}>
        <div style={{ width: 30, height: 30, borderRadius: T.radiusSm, background: T.accent, color: "#fff", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 16, display: "grid", placeItems: "center" }}>H</div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 800 }}>Hestia</div>
      </div>
      {groups.filter((g) => !g.utility).map((g) => { // the utility group (notifications, history, settings, help) is the icons at the right
        // standalone (single unlabeled item) → direct button
        if (!g.label && g.items.length === 1) {
          const it = g.items[0];
          const active = page === it.id || (it.prefix && String(page).startsWith(it.prefix));
          return (
            <button key={g.id} onClick={() => setPage(it.id)}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: T.radiusMd, border: "none", background: active ? T.accentSoft : "transparent", color: active ? T.accent : T.text, fontSize: 13.5, fontWeight: active ? 700 : 600, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>
              <span>{it.label}</span>
            </button>
          );
        }
        // grouped → dropdown
        const open = openMenu === g.id;
        const activeG = isActiveGroup(g);
        return (
          <div key={g.id} onMouseEnter={() => hoverOpen(g.id)} onMouseLeave={hoverClose} style={{ position: "relative", flexShrink: 0 }}>
            <button onClick={(e) => { e.stopPropagation(); const keep = byHover.current === g.id; byHover.current = null; setOpenMenu(open && !keep ? null : g.id); }}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: T.radiusMd, border: "none", background: activeG ? T.accentSoft : "transparent", color: activeG ? T.accent : T.text, fontSize: 13.5, fontWeight: activeG ? 700 : 600, cursor: "pointer", whiteSpace: "nowrap" }}>
              <span>{g.label}</span>
              <span style={{ fontSize: 9, color: T.textDim }}>▼</span>
            </button>
            {open && (
              <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", top: "100%", left: 0, marginTop: 4, minWidth: 190, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadowLg, padding: 5, zIndex: 250 }}>
                {g.items.map((it) => {
                  const active = page === it.id;
                  const badge = it.badge && badges && badges[it.badge];
                  return (
                    <button key={it.id} onClick={() => { setPage(it.id); setOpenMenu(null); }}
                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderRadius: T.radiusSm, border: "none", background: active ? T.accentSoft : "transparent", color: active ? T.accent : T.text, fontSize: 13.5, fontWeight: active ? 700 : 500, cursor: "pointer", textAlign: "left" }}>
                      <span style={{ width: 18, display: "flex", justifyContent: "center" }}><NavIcon id={it.id} emoji={it.icon} size={16} /></span>
                      <span style={{ flex: 1 }}>{it.label}</span>
                      {badge ? <span style={{ fontSize: 11, fontWeight: 700, background: T.accent, color: "#fff", borderRadius: 99, padding: "1px 7px" }}>{badge}</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <div onClick={(e) => e.stopPropagation()} style={{ marginLeft: "auto", position: "relative", flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>
        <NotificationBell T={T} onJump={onJump} goAll={() => setPage("notifications")} />
        {/* Change history lives in the sidebar's Notifications group, which this menu leaves out (0.9.115) */}
        <button onClick={() => setPage("history")} title="Change history" aria-label="Change history"
          style={{ background: page === "history" ? T.accentSoft || T.surfaceAlt : T.surfaceAlt, border: `1px solid ${T.border}`, color: page === "history" ? T.accent : T.textMuted, padding: "7px 10px", borderRadius: T.radiusMd, fontSize: 13, cursor: "pointer", lineHeight: 1 }}>
          <NavIcon id="history" emoji={"\u{1F558}"} size={15} />
        </button>
        {[["settings", "Settings", "\u2699\uFE0F"], ["help", "Help", "?"]].map(([id, label, icon]) => (
          <button key={id} onClick={() => setPage(id)} title={label} aria-label={label}
            style={{ background: page === id ? T.accentSoft || T.surfaceAlt : T.surfaceAlt, border: `1px solid ${T.border}`, color: page === id ? T.accent : T.textMuted, padding: "7px 10px", borderRadius: T.radiusMd, fontSize: 13, fontWeight: 700, cursor: "pointer", lineHeight: 1 }}>
            <NavIcon id={id} emoji={icon} size={15} />
          </button>))}
        {setDark && (
          <button onClick={() => setDark(!dark)} title={dark ? "Light theme" : "Dark theme"}
            style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.textMuted, padding: "7px 10px", borderRadius: T.radiusMd, fontSize: 13, cursor: "pointer", lineHeight: 1 }}>
            {dark ? "☀" : "🌙"}
          </button>
        )}
        <GlobalSearch T={T} search={search} onJump={onJump} setPage={setPage} width={200} />
      </div>
    </div>
  );
}
// About panel — a discoverable, in-app place to see which build you're running.
// Fed by hestia:getBuildInfo (main process, populated from BUILD_STAMP + Electron
// runtime info). Renders identically whether it's the Settings tab or the modal
// opened from the sidebar version chip.
function AboutContent({ T, iconURL, buildInfo }) {
  const known = buildInfo || {};
  const rows = [
    ["Version", known.version ? `v${known.version}` : "—"],
    ["Build", known.buildStamp || "—"],
    ["Electron runtime", known.electron || "—"],
    ["Chromium", known.chromium || "—"],
    ["Node.js", known.node || "—"],
    ["Platform", known.platform || "—"],
  ];
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 18 }}>
        {iconURL
          ? <img src={iconURL} alt="Hestia" width={72} height={72} style={{ display: "block", flexShrink: 0 }} />
          : <div style={{ width: 72, height: 72, borderRadius: T.radiusMd, background: T.accent, color: "#fff", fontFamily: T.fontDisplay, fontWeight: 800, fontSize: 34, display: "grid", placeItems: "center" }}>H</div>}
        <div>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 22, fontWeight: 800, letterSpacing: 0.3 }}>Hestia</div>
          <div style={{ fontSize: 13, color: T.textMuted, marginTop: 2 }}>Membership CRM, correspondence, and offline records for the Dickinson Historical Society.</div>
        </div>
      </div>
      <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden" }}>
        {rows.map(([label, value], i) => (
          <div key={label} style={{ display: "flex", padding: "9px 14px", background: i % 2 ? T.surfaceAlt : "transparent", borderBottom: i < rows.length - 1 ? `1px solid ${T.border}` : "none" }}>
            <div style={{ width: 150, fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{label}</div>
            <div style={{ flex: 1, fontSize: 12.5, color: T.text, fontFamily: label === "Build" ? "ui-monospace, Menlo, Consolas, monospace" : "inherit", wordBreak: "break-word" }}>{value}</div>
          </div>
        ))}
      </div>
      {!buildInfo && (
        <p style={{ ...tiny(T), marginTop: 12 }}>Build info is populated by the installed desktop app. In the browser mockup these fields stay empty.</p>
      )}
      <p style={{ ...tiny(T), marginTop: 12 }}>Data lives on this computer, or in the shared folder you chose under Backup &amp; Restore. Hestia never uploads your records to a server. See Backup &amp; Restore for how to protect your data.</p>
    </>
  );
}
function AboutPanel({ T, iconURL, buildInfo }) {
  return <Panel T={T} title="About Hestia"><AboutContent T={T} iconURL={iconURL} buildInfo={buildInfo} /></Panel>;
}
function AboutModal({ T, iconURL, buildInfo, onClose }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd || "0 8px 24px rgba(0,0,0,0.4)", padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>About Hestia</div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: T.textMuted, fontSize: 18, cursor: "pointer", padding: 0 }}>×</button>
        </div>
        <AboutContent T={T} iconURL={iconURL} buildInfo={buildInfo} />
      </div>
    </div>
  );
}
function HelpOverview({ T }) {
  const order = ["dash", "calendar", "notifications", "history", "contacts", "lists", "connections", "contactlists", "cleanup", "membership", "giving", "volunteers", "committees", "tasks", "events", "grants", "boilerplate", "pos", "endofday", "catalog", "inventory", "letters", "email", "envelopes", "mailings", "postcards", "documents", "vault", "visitors", "research", "objects", "recordsreports", "settings"];
  const [picked, setPicked] = React.useState("overview"); // default landing
  const [q, setQ] = React.useState("");
  const query = q.trim().toLowerCase();

  // flatten a help entry's searchable text
  const matchText = (h) => [h.title, h.intro, ...(h.sections || []).flatMap((s) => [s.heading, ...(Array.isArray(s.body) ? s.body : [s.body])])].filter(Boolean).join(" ").toLowerCase();
  const visible = order.filter((id) => HELP[id] && (!query || matchText(HELP[id]).includes(query)));

  // when searching, jump to the first matching page; otherwise honor the dropdown (which can be "overview")
  const current = query ? (visible[0] || null) : picked;
  const h = current && current !== "overview" ? HELP[current] : null;

  const inputBase = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "11px 13px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box" };

  const Landing = () => (
    <div>
      <p style={{ fontSize: 13.5, color: T.textMuted, lineHeight: 1.65, margin: "0 0 16px" }}>
        Welcome to Hestia's help. Pick a page from the menu above to see how it works, or search for a word like “labels,” “backup,” or “volunteer.” Every page in Hestia also has its own <strong style={{ color: T.text }}>“?”</strong> button in its header.
      </p>
      <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 8 }}>How Hestia fits together</div>
      <div style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.65 }}>
        <p style={{ margin: "0 0 10px" }}><strong style={{ color: T.text }}>Contacts</strong> are everyone you deal with. <strong style={{ color: T.text }}>Lists</strong> (tags like Member, Donor, Volunteer) sort them; a contact can be on several.</p>
        <p style={{ margin: "0 0 10px" }}><strong style={{ color: T.text }}>Volunteers</strong> are contacts with the Volunteer tag. Putting someone on a <strong style={{ color: T.text }}>committee</strong> or assigning them to an <strong style={{ color: T.text }}>event</strong> tags them automatically, and only volunteers can be assigned <strong style={{ color: T.text }}>tasks</strong>.</p>
        <p style={{ margin: "0 0 10px" }}>The <strong style={{ color: T.text }}>Calendar</strong> gathers deadlines, events, renewals, and open tasks in one place. <strong style={{ color: T.text }}>Labels</strong> and <strong style={{ color: T.text }}>Letters</strong> print to a group or to one person from their page.</p>
        <p style={{ margin: 0 }}><strong style={{ color: T.text }}>Backups</strong> are the complete, lossless copy of everything — including photos and relationships that CSV export can't hold. Back up regularly.</p>
      </div>
    </div>
  );

  return (
    <Panel T={T} title="Help">
      <div style={{ position: "relative", marginBottom: 12 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help… (e.g. labels, backup, volunteer)" style={inputBase} />
        {q && <button onClick={() => setQ("")} aria-label="Clear search" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "none", color: T.textMuted, fontSize: 16, cursor: "pointer", padding: 4, lineHeight: 1 }}>×</button>}
      </div>

      {query && visible.length === 0 ? (
        <p style={{ fontSize: 13, color: T.textMuted, padding: "8px 0" }}>No help matches “{q}”. Try a simpler word.</p>
      ) : (
        <>
          <label style={lblS(T)}>{query ? `Showing the best match (${visible.length} found)` : "Choose a page"}</label>
          <select value={current || "overview"} onChange={(e) => { setPicked(e.target.value); setQ(""); }} style={{ ...inputBase, marginBottom: 16 }}>
            {!query && <option value="overview">Overview — start here</option>}
            {visible.map((id) => <option key={id} value={id}>{HELP[id].title}</option>)}
          </select>

          {current === "overview" ? <Landing /> : h && (
            <div>
              {h.intro && <p style={{ fontSize: 13.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 14px" }}>{h.intro}</p>}
              {(h.sections || []).map((s, i) => (
                <div key={i} style={{ marginBottom: 14 }}>
                  {s.heading && <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 6 }}>{s.heading}</div>}
                  {Array.isArray(s.body)
                    ? <ul style={{ margin: 0, paddingLeft: 18 }}>{s.body.map((b, j) => <li key={j} style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, marginBottom: 4 }}>{b}</li>)}</ul>
                    : <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>{s.body}</p>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
// full-system backup and restore (replace-everything + confirm)
// ── shown instead of the app when the configured shared data folder is unreachable ──
function DataLocationProblem({ T, dir }) {
  const [busy, setBusy] = useState(false);
  const useLocal = async () => {
    const ok = await appConfirm("Use the data stored on THIS computer instead?\n\nIt may be older than what’s in the shared folder. Anything entered on another computer since then won’t be here. You can switch back to the shared folder later in Settings → Backup & Restore.");
    if (!ok) return;
    setBusy(true);
    const r = await window.hestia.setDataFolder(null, "use");
    if (r && r.ok) window.location.reload(); else { setBusy(false); appAlert("Couldn’t switch: " + ((r && r.error) || "unknown error")); }
  };
  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, display: "grid", placeItems: "center", padding: 20, fontFamily: T.fontBody }}>
      <div style={{ maxWidth: 520, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 28 }}>
        <div style={{ fontSize: 30, marginBottom: 6 }}>🔌</div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Can’t reach Hestia’s data folder</div>
        <p style={{ fontSize: 13.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 10px" }}>This computer is set to use the shared folder:</p>
        <div style={{ fontFamily: "monospace", fontSize: 12.5, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: "7px 10px", marginBottom: 12, wordBreak: "break-all" }}>{dir}</div>
        <p style={{ fontSize: 13.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 18px" }}>It isn’t available right now — the network may be down, or the drive unplugged. Hestia hasn’t opened anything, so nothing can be overwritten. Reconnect and try again.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={() => window.location.reload()} style={btn(T)}>Try again</button>
          <button onClick={useLocal} disabled={busy} style={btn(T, "secondary")}>Use this computer’s copy instead</button>
        </div>
      </div>
    </div>
  );
}
// ── the data file exists but can't be read (damaged, half-written, locked) ──
// Hestia doesn't open (it would start empty and the next save would overwrite
// the file). An untouched copy is kept beside it; you can replace the data file
// with one of the automatic backups, or fix/replace the file and try again.
function DataReadProblem({ T, info }) {
  const [backups, setBackups] = useState(null); const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (window.hestia && window.hestia.listBackups) window.hestia.listBackups().then((b) => setBackups(b || [])).catch(() => setBackups([])); else setBackups([]); }, []);
  const takeBackup = async (b) => {
    const ok = await appConfirm(`Replace the unreadable data file with the automatic backup from ${new Date(b.time).toLocaleString()}?\n\nAnything entered after that backup won’t be there. The unreadable file stays where it is${info.copy ? " (and a copy was kept)" : ""}.`);
    if (!ok) return;
    setBusy(true);
    const r = await window.hestia.replaceDataFromBackup(b.name).catch((e) => ({ ok: false, error: String(e) }));
    if (r && r.ok) window.location.reload(); else { setBusy(false); appAlert("Couldn’t use that backup: " + ((r && r.error) || "unknown error")); }
  };
  const mono = { fontFamily: "monospace", fontSize: 12, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: "6px 9px", marginBottom: 10, wordBreak: "break-all" };
  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, display: "grid", placeItems: "center", padding: 20, fontFamily: T.fontBody }}>
      <div style={{ maxWidth: 560, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 28 }}>
        <div style={{ fontSize: 30, marginBottom: 6 }}>⚠️</div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Hestia can’t read its data file</div>
        <div style={mono}>{info.file}</div>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 10px" }}>{info.error}</p>
        <p style={{ fontSize: 13.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 10px" }}>Hestia hasn’t opened anything and won’t save over this file.{info.copy ? " An untouched copy was kept here:" : ""}</p>
        {info.copy && <div style={mono}>{info.copy}</div>}
        <div style={{ fontSize: 13, fontWeight: 700, margin: "14px 0 6px" }}>Use an automatic backup instead</div>
        {backups === null ? <div style={{ fontSize: 12.5, color: T.textDim }}>Looking for backups…</div>
          : backups.length === 0 ? <div style={{ fontSize: 12.5, color: T.textDim }}>No automatic backups on this computer. If you have a backup file elsewhere, ask for help putting it in place, or try again after fixing the file.</div>
          : <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto", marginBottom: 6 }}>
              {backups.slice(0, 10).map((b) => (
                <div key={b.name} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                  <span style={{ flex: 1 }}>{new Date(b.time).toLocaleString()}</span>
                  <button onClick={() => takeBackup(b)} disabled={busy} style={{ ...btn(T, "secondary"), padding: "4px 12px", fontSize: 12 }}>Use this backup</button>
                </div>))}
            </div>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          <button onClick={() => window.location.reload()} style={btn(T)}>Try again</button>
          {window.hestia && window.hestia.openBackupFolder && <button onClick={() => window.hestia.openBackupFolder()} style={btn(T, "secondary")}>Open backups folder</button>}
        </div>
      </div>
    </div>
  );
}
// ── autosave didn't reach the disk ──
function SaveFailedBanner({ T, info }) {
  return (
    <div role="alert" style={{ position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 16, zIndex: 60, maxWidth: 640, background: T.red || "#b91c1c", color: "#fff", borderRadius: T.radiusMd, padding: "10px 16px", fontSize: 13, lineHeight: 1.5, boxShadow: T.shadowMd }}>
      <b>Your changes aren’t being saved.</b> Hestia couldn’t write its data file ({info.error}). Keep Hestia open — it tries again every few seconds and with every change. If the data is on a shared folder, check the network or drive; otherwise make a backup from Settings → Backup &amp; Restore.
    </div>
  );
}
// ── app password screen ──
function LockScreen({ T, orgName, onUnlock }) {
  const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const go = async (e) => {
    if (e) e.preventDefault();
    setBusy(true); setErr("");
    try { const r = await window.hestia.appLockVerify(pw); if (r && r.ok) { setPw(""); onUnlock(); } else setErr(r && r.error ? "Couldn’t check the password: " + r.error : "That password isn’t right."); }
    catch (ex) { setErr("Couldn’t check the password: " + String(ex && ex.message || ex)); }
    finally { setBusy(false); }
  };
  return (
    <div data-lockscreen style={{ minHeight: "100vh", background: T.bg, color: T.text, display: "grid", placeItems: "center", padding: 20, fontFamily: T.fontBody }}>
      <form onSubmit={go} style={{ width: "min(380px, 100%)", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 28, textAlign: "center" }}>
        <div style={{ width: 52, height: 52, borderRadius: 14, background: T.accent, color: "#fff", display: "grid", placeItems: "center", fontSize: 26, fontWeight: 800, margin: "0 auto 12px" }}>H</div>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 20, fontWeight: 800 }}>Hestia is locked</div>
        {orgName && <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 2 }}>{orgName}</div>}
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" aria-label="Password"
          style={{ width: "100%", marginTop: 18, border: `1px solid ${err ? T.red : T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 14, color: T.text, outline: "none" }} />
        {err && <div style={{ fontSize: 12.5, color: T.red, marginTop: 8 }}>{err}</div>}
        <button type="submit" disabled={busy || !pw} style={{ ...btn(T), width: "100%", marginTop: 14 }}>{busy ? "Checking…" : "Unlock"}</button>
      </form>
    </div>
  );
}
// ── read-only notice when another computer owns the data file ──
function ReadOnlyBanner({ T, owner }) {
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try { const r = await window.hestia.retryLock(); if (r && !r.readOnly) window.location.reload(); else appAlert("Hestia is still open on " + ((r && r.lockedBy && r.lockedBy.host) || "the other computer") + ". Close it there first."); }
    finally { setBusy(false); }
  };
  const since = owner && owner.since ? new Date(owner.since).toLocaleString() : "";
  // Check by itself every minute (0.9.118, build list 85): when the other copy closes or its
  // lock goes stale, take the file and reload so changes save again.
  const [freed, setFreed] = useState(false);
  React.useEffect(() => {
    const t = setInterval(async () => {
      try { const r = await window.hestia.retryLock(); if (r && !r.readOnly) { clearInterval(t); setFreed(true); setTimeout(() => window.location.reload(), 2500); } } catch {}
    }, 60 * 1000);
    return () => clearInterval(t);
  }, []);
  if (freed) return (
    <div role="status" style={{ position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 70, background: T.green, color: "#fff", borderRadius: T.radiusMd, padding: "10px 14px", boxShadow: T.shadowMd, fontSize: 13 }}>
      <strong>The data file is free again.</strong> Reloading so your changes save{"\u2026"}
    </div>);
  return (
    <div style={{ position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 70, background: T.orange, color: "#111", borderRadius: T.radiusMd, padding: "10px 14px", boxShadow: T.shadowMd, display: "flex", gap: 12, alignItems: "center", maxWidth: "calc(100vw - 32px)", fontSize: 13 }}>
      <span><strong>Read-only.</strong> Hestia is open on <strong>{(owner && owner.host) || "another computer"}</strong>{owner && owner.user ? ` (${owner.user})` : ""}{since ? ` since ${since}` : ""}. Changes you make here won’t be saved. Hestia checks again every minute.</span>
      <button onClick={retry} disabled={busy} style={{ ...btn(T, "secondary", "sm"), background: "#fff", color: "#111", whiteSpace: "nowrap" }}>Check again</button>
    </div>
  );
}

// ── exports ──
export { GlobalSearch, TopNav, AboutContent, AboutPanel, AboutModal, HelpOverview, DataLocationProblem, DataReadProblem, SaveFailedBanner, LockScreen, ReadOnlyBanner };
