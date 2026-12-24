import { Glyph } from "../ui/glyph.jsx";
import { NavIcon } from "../ui/icons.jsx";
import React, { useState } from "react";
import { Page, Panel } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { btn, linkBtn } from "../ui/style.jsx";
import { appConfirm } from "../lib/runtime.js";

// ════ NOTIFICATIONS (0.9.93) ════
// The full list behind the 🔔: everything that needs attention, plus what was
// snoozed or dismissed (so nothing silently disappears). The main process owns
// the list (electron/main.js "notifications engine"); this screen only reads it
// and sends snooze / dismiss / restore / mark-read requests back.

// What each kind of item is called, and its icon. Unknown kinds fall back to "Other".
const NOTIF_KINDS = {
  system: { label: "Hestia", icon: "⚠️" },
  renewSoon: { label: "Renewals", icon: "🎟️" },
  renewOver: { label: "Overdue members", icon: "⏰" },
  grant: { label: "Grants", icon: "📜" },
  document: { label: "Documents", icon: "📄" },
  task: { label: "Tasks", icon: "☑️" },
  committeeReminder: { label: "Meetings", icon: "🏛" },
  donations: { label: "Thank-yous", icon: "🎁" },
};
const kindOf = (n) => NOTIF_KINDS[n.kind] || { label: "Other", icon: "🔔" };

const hasBridge = () => typeof window !== "undefined" && !!(window.hestia && window.hestia.notifList);

// Which tab an item belongs on right now.
function bucketOf(n, now) {
  if (n.dismissed) return "dismissed";
  if (n.snoozedUntil && n.snoozedUntil > now) return "snoozed";
  return "active";
}

// Hestia-made notices first, then newest first.
const byPriority = (a, b) => (b.system ? 1 : 0) - (a.system ? 1 : 0) || (b.addedAt || 0) - (a.addedAt || 0);

function ago(ms, now) {
  if (!ms) return "";
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
const until = (ms) => new Date(ms).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Shared by the bell and the page: the list, kept current, plus the actions.
function useNotifications() {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);
  const reload = React.useCallback(async () => {
    if (!hasBridge()) { setReady(true); return; }
    try { const list = await window.hestia.notifList(); setItems(Array.isArray(list) ? list : []); } catch { /* keep what we had */ }
    setReady(true);
  }, []);
  React.useEffect(() => {
    reload();
    if (!hasBridge() || !window.hestia.onNotifUpdate) return;
    return window.hestia.onNotifUpdate(() => reload());
  }, [reload]);
  const act = (fn) => async (...a) => { try { await fn(...a); } catch { /* the list reload below shows the real state */ } reload(); };
  const now = Date.now();
  const active = items.filter((n) => bucketOf(n, now) === "active").sort(byPriority);
  return {
    ready, items, active, reload,
    unread: active.filter((n) => !n.seen).length,
    snooze: act((key, hours) => window.hestia.notifSnooze({ key, hours })),
    dismiss: act((key) => window.hestia.notifDismiss({ key })),
    dismissMany: act((keys) => window.hestia.notifClearAll(keys)),
    restore: act((key) => window.hestia.notifRestore ? window.hestia.notifRestore({ key }) : null),
    markSeen: act((keys) => window.hestia.notifMarkSeen ? window.hestia.notifMarkSeen(keys) : null),
    checkNow: async () => { let r = null; try { r = await window.hestia.notifRunNow(); } catch { /* reported below */ } await reload(); return r; },
  };
}

// Small buttons used on rows (page and bell).
const miniBtn = (T) => ({ background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.textMuted, fontSize: 14, borderRadius: 4, padding: "3px 8px", cursor: "pointer" });

function NotificationsPage({ T, onJump, goSettings }) {
  const n = useNotifications();
  const [tab, setTab] = useState("active");
  const [kind, setKind] = useState("all");
  const [msg, setMsg] = useState("");
  const [popups, setPopups] = useState(null); // Windows pop-ups on? (Settings → Notifications)
  // Items that were unread when the page opened keep a "New" mark for this
  // visit; they're marked read in the background so the menu count clears.
  const [fresh, setFresh] = useState(() => new Set());
  const marked = React.useRef(false);
  React.useEffect(() => {
    if (!n.ready || marked.current) return;
    marked.current = true;
    const keys = n.active.filter((x) => !x.seen).map((x) => x.key);
    if (keys.length) { setFresh(new Set(keys)); n.markSeen(keys); }
  }, [n.ready]); // once, when the list first arrives
  React.useEffect(() => { if (hasBridge() && window.hestia.notifGetSettings) window.hestia.notifGetSettings().then((s) => setPopups(!!(s && s.enabled))).catch(() => {}); }, []);

  if (!hasBridge()) {
    return <Page T={T} title="Notifications" help={HELP.notifications}><Panel T={T}><p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>Notifications are part of the installed desktop app.</p></Panel></Page>;
  }

  const now = Date.now();
  const inTab = n.items.filter((x) => bucketOf(x, now) === tab).sort(byPriority);
  const counts = { active: 0, snoozed: 0, dismissed: 0 };
  for (const x of n.items) counts[bucketOf(x, now)]++;
  const kindsHere = Array.from(new Set(inTab.map((x) => x.kind)));
  const shownKind = kind !== "all" && !kindsHere.includes(kind) ? "all" : kind; // filter whose items all left this tab
  const rows = shownKind === "all" ? inTab : inTab.filter((x) => x.kind === shownKind);

  const open = (x) => { if (onJump) onJump(x.page, x.refId); };
  const checkNow = async () => { setMsg(""); const r = await n.checkNow(); setMsg(r && r.new ? `Found ${r.new} new.` : "Checked — nothing new."); };
  const dismissShown = async () => {
    if (!rows.length) return;
    if (!await appConfirm(`Dismiss all ${rows.length} shown? They move to the Dismissed tab, where you can bring any of them back.`)) return;
    n.dismissMany(rows.map((x) => x.key));
  };

  const tabBtn = (id, label) => (
    <button key={id} onClick={() => setTab(id)}
      style={{ padding: "8px 14px", border: "none", borderBottom: `2px solid ${tab === id ? T.accent : "transparent"}`, background: "transparent", color: tab === id ? T.accent : T.textMuted, fontSize: 14.5, fontWeight: 700 }}>
      {label}{counts[id] ? <span style={{ marginLeft: 6, fontSize: 14, fontWeight: 800, color: tab === id ? T.accent : T.textDim }}>{counts[id]}</span> : null}
    </button>
  );
  const chip = (id, label, count) => (
    <button key={id} onClick={() => setKind(id)}
      style={{ padding: "4px 11px", borderRadius: 99, border: `1px solid ${shownKind === id ? T.accent : T.border}`, background: shownKind === id ? T.accentSoft : T.surface, color: shownKind === id ? T.accent : T.text, fontSize: 14, fontWeight: 600 }}>
      {label} <span style={{ color: T.textMuted, fontWeight: 700 }}>{count}</span>
    </button>
  );

  const emptyText = { active: "Nothing needs your attention right now.", snoozed: "Nothing is snoozed.", dismissed: "Nothing has been dismissed. Dismissed items stay listed here while they still apply." }[tab];

  return (
    <Page T={T} title="Notifications" help={HELP.notifications}
      sub="Renewals, deadlines, tasks, meetings and anything Hestia itself needs you to know. Snooze or dismiss what you've handled; nothing disappears without a trace."
      action={<>
        <button onClick={checkNow} style={btn(T, "secondary", "sm")}>Check now</button>
        {tab === "active" && counts.active > 0 && <button onClick={dismissShown} style={btn(T, "secondary", "sm")}>Dismiss all shown</button>}
      </>}>
      {popups === false && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "9px 13px", marginBottom: 12, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, fontSize: 14, color: T.textMuted }}>
          <span style={{ flex: 1, minWidth: 220 }}>Windows pop-ups are off, so new items only show here and in the menu count.</span>
          {goSettings && <button onClick={goSettings} style={linkBtn(T)}>Notification settings</button>}
        </div>
      )}
      <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${T.border}`, marginBottom: 12 }}>
        {tabBtn("active", "Needs attention")}{tabBtn("snoozed", "Snoozed")}{tabBtn("dismissed", "Dismissed")}
      </div>
      {kindsHere.length > 1 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {chip("all", "All", inTab.length)}
          {kindsHere.map((k) => chip(k, NOTIF_KINDS[k] ? NOTIF_KINDS[k].label : "Other", inTab.filter((x) => x.kind === k).length))}
        </div>
      )}
      {msg && <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px" }}>{msg}</p>}
      <Panel T={T} pad={0}>
        {rows.length === 0 ? (
          <div style={{ padding: "32px 16px", textAlign: "center", color: T.textMuted, fontSize: 14.5 }}>{n.ready ? emptyText : "Loading…"}</div>
        ) : rows.map((x) => {
          const k = kindOf(x); const isNew = tab === "active" && (fresh.has(x.key) || !x.seen);
          return (
            <div key={x.key} data-notif={x.key} style={{ display: "flex", gap: 12, padding: "12px 16px", borderBottom: `1px solid ${T.border}`, background: x.system && tab === "active" ? T.accentSoft : "transparent" }}>
              <div style={{ fontSize: 20, width: 26, textAlign: "center", flexShrink: 0, paddingTop: 1 }} title={k.label}><Glyph e={k.icon} size={20} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button onClick={() => open(x)} style={{ background: "none", border: "none", padding: 0, textAlign: "left", color: T.text, fontSize: 15, fontWeight: isNew ? 800 : 600 }}>{x.title}</button>
                  {isNew && <span style={{ fontSize: 12.5, fontWeight: 800, color: "#fff", background: T.accentFill, borderRadius: 99, padding: "1px 7px" }}>New</span>}
                  <span style={{ fontSize: 14, color: T.textDim }}>{k.label}</span>
                </div>
                <div style={{ fontSize: 14, color: T.textMuted, marginTop: 2, lineHeight: 1.45 }}>{x.body}</div>
                <div style={{ fontSize: 14, color: T.textDim, marginTop: 4 }}>
                  {tab === "snoozed" ? `Snoozed until ${until(x.snoozedUntil)}` : ago(x.lastAt || x.addedAt, now)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexWrap: "wrap", justifyContent: "flex-end", flexShrink: 0, maxWidth: 340 }}>
                {x.page && <button onClick={() => open(x)} style={miniBtn(T)}>Open</button>}
                {tab === "active" && <>
                  <button onClick={() => n.snooze(x.key, 24)} style={miniBtn(T)}>Snooze 1 day</button>
                  <button onClick={() => n.snooze(x.key, 24 * 7)} style={miniBtn(T)}>1 week</button>
                  <button onClick={() => n.dismiss(x.key)} style={miniBtn(T)}>Dismiss</button>
                </>}
                {tab === "snoozed" && <><button onClick={() => n.restore(x.key)} style={miniBtn(T)}>Wake now</button><button onClick={() => n.dismiss(x.key)} style={miniBtn(T)}>Dismiss</button></>}
                {tab === "dismissed" && <button onClick={() => n.restore(x.key)} style={miniBtn(T)}>Bring back</button>}
              </div>
            </div>
          );
        })}
      </Panel>
      <p style={{ fontSize: 14, color: T.textDim, lineHeight: 1.5, margin: "12px 0 0" }}>
        {"Items leave this list on their own once they no longer apply — a member renews, a task is marked done, a backup works again. Which kinds of things are watched, and how far ahead, is set in Settings → Notifications."}
      </p>
    </Page>
  );
}

// The 🔔 in the top menu: a quick look at the newest few, with a way to the full page.
function NotificationBell({ T, onJump, goAll }) {
  const n = useNotifications();
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(() => new Set());
  if (!hasBridge()) return null;
  const toggle = () => {
    const next = !open; setOpen(next);
    if (next) { const keys = n.active.filter((x) => !x.seen).map((x) => x.key); setFresh(new Set(keys)); if (keys.length) n.markSeen(keys); }
  };
  const shown = n.active.slice(0, 6);
  return (
    <div style={{ position: "relative" }}>
      <button onClick={toggle} title="Notifications" aria-label={`Notifications${n.unread ? `, ${n.unread} new` : ""}`}
        style={{ width: 38, height: 42, display: "grid", placeItems: "center", background: "transparent", border: "none", color: T.text, padding: 0, borderRadius: T.radiusMd, fontSize: 14, cursor: "pointer", lineHeight: 1, position: "relative" }}>
        <NavIcon id="notifications" emoji={"🔔"} size={19} />
        {n.unread > 0 && (
          <span style={{ position: "absolute", top: 2, right: 0, background: T.red, color: "#fff", borderRadius: 99, minWidth: 16, height: 16, fontSize: 12.5, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{n.unread > 99 ? "99+" : n.unread}</span>
        )}
      </button>
      {open && (
        <div style={{ position: "absolute", top: "100%", right: 0, marginTop: 4, width: 380, maxHeight: 520, overflow: "auto", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, boxShadow: T.shadowLg || "0 8px 24px rgba(0,0,0,0.4)", padding: 8, zIndex: 260 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 6px 8px", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: T.text }}>Notifications{n.active.length ? ` (${n.active.length})` : ""}</span>
            <button onClick={() => { setOpen(false); goAll && goAll(); }} style={linkBtn(T)}>See all</button>
          </div>
          {shown.length === 0 ? (
            <div style={{ padding: "24px 12px", textAlign: "center", color: T.textMuted, fontSize: 14 }}>Nothing needs your attention right now.</div>
          ) : shown.map((x) => (
            <div key={x.key} style={{ padding: "10px 8px", borderBottom: `1px solid ${T.border}` }}>
              <div onClick={() => { setOpen(false); if (onJump) onJump(x.page, x.refId); }} style={{ cursor: "pointer", display: "flex", gap: 8 }}>
                <span style={{ fontSize: 15 }}><Glyph e={kindOf(x).icon} /></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: fresh.has(x.key) ? 800 : 700, color: T.text, marginBottom: 2 }}>{x.title}{fresh.has(x.key) && <span style={{ marginLeft: 6, width: 7, height: 7, borderRadius: "50%", background: T.accentFill, display: "inline-block" }} />}</div>
                  <div style={{ fontSize: 14, color: T.textMuted }}>{x.body}</div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", paddingLeft: 23 }}>
                <button onClick={() => n.snooze(x.key, 24)} style={miniBtn(T)}>Snooze 1 day</button>
                <button onClick={() => n.snooze(x.key, 24 * 7)} style={miniBtn(T)}>1 week</button>
                <button onClick={() => n.dismiss(x.key)} style={miniBtn(T)}>Dismiss</button>
              </div>
            </div>
          ))}
          {n.active.length > shown.length && (
            <button onClick={() => { setOpen(false); goAll && goAll(); }} style={{ ...linkBtn(T), display: "block", width: "100%", padding: "10px 0 4px", textAlign: "center" }}>
              {n.active.length - shown.length} more {"—"} see all
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export { NotificationsPage, NotificationBell, useNotifications, NOTIF_KINDS };
