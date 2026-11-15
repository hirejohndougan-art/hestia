// Settings › Claude — turn on the Claude connector and connect it to Claude desktop.
import React, { useEffect, useState } from "react";
import { Panel } from "../ui/primitives.jsx";
import { btn, linkBtn } from "../ui/style.jsx";
import { appConfirm } from "../lib/runtime.js";

const TOOL_WORDS = {
  hestia_overview: "looked at the overview", describe_collection: "looked at how records are kept", list_records: "searched records", get_record: "opened a record", get_settings: "read settings",
  membership_renewals: "checked renewals", giving_summary: "totaled gifts", get_calendar: "read the calendar", fill_letter: "filled in a letter", search_documents_text: "searched inside documents",
  read_document_text: "read a document", list_vault_logins: "listed vault login names", list_changes: "read the change history", create_record: "added a record", update_record: "changed a record",
  delete_record: "deleted a record", restore_deleted: "restored a record", update_setting: "changed a setting", record_membership_payment: "recorded membership dues", register_for_event: "registered someone for an event",
  log_volunteer_hours: "logged volunteer hours", add_document: "added a document", undo_change: "undid a change", backup_now: "made a backup", show_in_hestia: "opened a page",
};

function ClaudeSettings({ T, goHistory }) {
  const has = typeof window !== "undefined" && window.hestia && window.hestia.claudeStatus;
  const [st, setSt] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => has && window.hestia.claudeStatus().then((r) => r && r.ok && setSt(r)).catch(() => {});
  useEffect(() => {
    refresh();
    if (!has || !window.hestia.onClaudeActivity) return undefined;
    return window.hestia.onClaudeActivity(() => refresh());
  }, []);
  if (!has) return <Panel T={T} title="Claude"><p style={{ fontSize: 13, color: T.textMuted }}>The Claude connector works in the Hestia desktop app.</p></Panel>;
  if (!st) return <Panel T={T} title="Claude"><p style={{ fontSize: 13, color: T.textMuted }}>Loading…</p></Panel>;
  const desk = st.desktop || {};
  const connected = (desk.files || []).some((f) => f.connected && f.current);
  const outdated = (desk.files || []).some((f) => f.connected && !f.current);
  const toggle = async () => {
    setBusy(true); const r = await window.hestia.claudeSetEnabled(!st.enabled); setBusy(false);
    if (r && r.ok) { setSt(r); setMsg(null); } else setMsg({ bad: true, text: (r && r.error) || "Couldn't change that." });
  };
  const connect = async () => {
    setBusy(true); const r = await window.hestia.claudeConnectDesktop(); setBusy(false); refresh();
    if (r && r.ok) setMsg({ text: `Done. Now quit Claude desktop completely (right-click its icon by the clock › Quit) and open it again. Hestia then appears under Claude's “Search and tools” (the slider icon), and Claude asks your permission the first time it uses each tool.${r.failed && r.failed.length ? " (Not changed: " + r.failed.join("; ") + ")" : ""}` });
    else setMsg({ bad: true, text: `Claude desktop's settings couldn't be changed: ${(r && (r.error || (r.failed || []).join("; "))) || "unknown error"}` });
  };
  const disconnect = async () => {
    if (!await appConfirm("Remove Hestia from Claude desktop? Claude won't be able to use Hestia until you connect it again.")) return;
    setBusy(true); const r = await window.hestia.claudeDisconnectDesktop(); setBusy(false); refresh();
    setMsg(r && r.ok ? { text: "Removed. Restart Claude desktop to finish." } : { bad: true, text: "Couldn't change Claude desktop's settings." });
  };
  const newKey = async () => {
    if (!await appConfirm("Make a new secret key? Anything holding the old key (an old copy of the connector) stops working. Claude desktop keeps working, because it reads the key from this computer.")) return;
    setBusy(true); await window.hestia.claudeNewKey(); setBusy(false); refresh(); setMsg({ text: "New key made." });
  };
  const row = { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "10px 0" };
  return (
    <>
      <Panel T={T} title="Claude">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 10px" }}>
          Let Claude, in the Claude desktop app on this computer, use Hestia for you: look things up, add and change records, renew members, record gifts, file documents, check the calendar, and more. Everything Claude changes is saved straight away, listed in <button onClick={goHistory} style={linkBtn(T)}>Change history</button> marked “Claude”, and can be undone there or with Ctrl+Z.
        </p>
        <ul style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 10px", paddingLeft: 18 }}>
          <li>Only Claude desktop on <strong>this computer</strong> can connect. Nothing is opened to the internet.</li>
          <li>Claude can't send email, ring up sales or change the cash drawer, and sees only the <em>names</em> of Password Vault logins, never the passwords.</li>
          <li>Claude desktop asks you before Claude uses each Hestia tool (you can allow a tool for the whole chat).</li>
        </ul>
        <div style={row}>
          <strong style={{ fontSize: 13.5 }}>1.</strong>
          <span style={{ fontSize: 13.5, flex: 1 }}>Claude connector: <strong style={{ color: st.enabled ? T.green : T.textMuted }}>{st.enabled ? (st.running ? "On" : "On (starting…)") : "Off"}</strong></span>
          <button onClick={toggle} disabled={busy} style={btn(T, st.enabled ? "secondary" : "primary")}>{st.enabled ? "Turn off" : "Turn on"}</button>
        </div>
        <div style={row}>
          <strong style={{ fontSize: 13.5 }}>2.</strong>
          <span style={{ fontSize: 13.5, flex: 1 }}>Claude desktop: {connected ? <strong style={{ color: T.green }}>Connected</strong> : outdated ? <strong style={{ color: T.orange }}>Needs connecting again (Hestia was moved or updated)</strong> : desk.found ? "Not connected yet" : "Not found on this computer (install Claude desktop, open it once, then come back)"}</span>
          {connected ? <button onClick={disconnect} disabled={busy} style={btn(T, "secondary")}>Disconnect</button> : <button onClick={connect} disabled={busy} style={btn(T)}>{outdated ? "Connect again" : "Connect to Claude desktop"}</button>}
        </div>
        {msg && <p style={{ fontSize: 13, color: msg.bad ? T.red : T.green, lineHeight: 1.5 }}>{msg.text}</p>}
        <details style={{ marginTop: 10 }}>
          <summary style={{ fontSize: 12.5, color: T.textMuted, cursor: "pointer" }}>Advanced</summary>
          <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>Connecting adds an entry named “hestia” to Claude desktop's settings file (a copy of the old file is kept beside it as .before-hestia). To add it by hand, put this under "mcpServers" in claude_desktop_config.json:</p>
          <pre style={{ fontSize: 11.5, background: T.surfaceAlt, padding: 10, borderRadius: T.radiusSm, overflow: "auto", userSelect: "text" }}>{JSON.stringify({ hestia: desk.entry }, null, 2)}</pre>
          <button onClick={newKey} disabled={busy} style={btn(T, "secondary", "sm")}>Make a new secret key</button>
        </details>
      </Panel>
      <Panel T={T} title="What Claude did recently">
        {(st.recent || []).length === 0 ? <p style={{ fontSize: 13, color: T.textMuted }}>Nothing yet{st.enabled ? "" : " (the connector is off)"}.</p> : (st.recent || []).map((a, i) => (
          <div key={i} style={{ display: "flex", gap: 10, fontSize: 13, padding: "5px 0", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ color: T.textMuted, width: 80 }}>{new Date(a.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
            <span style={{ flex: 1 }}>{TOOL_WORDS[a.tool] || a.tool}{a.summary ? <span style={{ color: a.ok ? T.textMuted : T.red }}> — {a.summary}</span> : null}</span>
            {!a.ok && <span style={{ color: T.red, fontWeight: 700 }}>didn't work</span>}
          </div>
        ))}
        <p style={{ fontSize: 12, color: T.textMuted, marginBottom: 0 }}>This list is since Hestia opened. Every change Claude made is kept in Change history.</p>
      </Panel>
    </>
  );
}

export { ClaudeSettings };
