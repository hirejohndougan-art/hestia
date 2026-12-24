import { Glyph } from "../ui/glyph.jsx";
import { Badge, HestiaCtx, Page, PasswordInput } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import React, { useState } from "react";
import { appAlert, appConfirm } from "../lib/runtime.js";
import { btn, linkBtn } from "../ui/style.jsx";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// ════ DOCUMENT CENTER ════
// Real files stored on disk (userData/documents) via the Electron bridge; only
// metadata lives in app state. Add → native file picker copies the file in;
// click a row → opens it in the OS default app; delete → removes the file too.
// ── Password Vault ───────────────────────────────────────────────────────────
// Stores logins for things the Society uses outside Hestia itself — the
// hosting control panel, social media accounts, the bank's online portal,
// domain registrar, etc. Passwords are encrypted at rest by Windows' own
// secure storage (the exact same mechanism already protecting mail account
// passwords) and are NEVER held in memory or on screen except when explicitly
// revealed one entry at a time. Nothing here is part of the regular
// contacts/donations data — it lives in its own encrypted file and travels
// with backups separately (see Settings → Backup & Restore).
function PasswordVault({ T }) {
  const hasApi = !!(typeof window !== "undefined" && window.api && window.api.vaultList);
  const [entries, setEntries] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const ctx = React.useContext(HestiaCtx) || {};
  // every add / edit / delete goes in Change history (names only, never a password) and can be undone there
  const logVault = (kind, e, changeId) => ctx.logOutside && ctx.logOutside({ label: `${kind === "added" ? "new" : kind === "deleted" ? "deleting" : "edit to"} password entry ${e.title || ""}`.trim(), key: "vault", id: e.id, name: e.title || "", kind, revert: changeId || null });
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null); // entry being added/edited, or {} for new
  const [revealed, setRevealed] = useState({}); // id -> plaintext, only while shown
  const [busy, setBusy] = useState(null);
  // Master-password gate — separate from entry encryption. "checking" while we
  // find out if one exists; "setup" if none is set yet; "locked" until the
  // right password is entered; "unlocked" for the rest of this session (this
  // resets to locked every time you leave and come back to this page, and on
  // every app restart — it is never remembered between sessions).
  const [gate, setGate] = useState("checking");
  const [changingPw, setChangingPw] = useState(false);

  React.useEffect(() => {
    (async () => {
      if (!hasApi || !window.api.vaultHasMasterPassword) { setGate("unlocked"); return; } // browser preview
      const r = await window.api.vaultHasMasterPassword().catch(() => null);
      // Fail CLOSED: if the check itself errors, stay locked. (Before 0.9.91 an error showed the
      // "set a new password" screen, which let anyone set their own password and open the vault.)
      setGate(r && r.ok ? (r.data ? "locked" : "setup") : "locked");
    })();
  }, []);

  const load = async () => {
    if (!hasApi) { setLoaded(true); return; }
    const r = await window.api.vaultList().catch((e) => ({ ok: false, error: String(e && e.message || e) }));
    if (r && r.ok) setEntries(r.data || []);
    else appAlert("Couldn’t open the password vault: " + ((r && r.error) || "unknown error")); // was: silently shown as empty
    setLoaded(true);
  };
  React.useEffect(() => { if (gate === "unlocked") load(); }, [gate]);
  // Leaving this page locks the vault on the desktop side too (0.9.114), matching the gate above.
  React.useEffect(() => () => { if (hasApi && window.api.vaultLock) window.api.vaultLock().catch(() => {}); }, []);

  const filtered = entries.filter((e) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.title, e.username, e.url, e.category, e.notes].some((v) => (v || "").toLowerCase().includes(s));
  }).sort((a, b) => (a.title || "").localeCompare(b.title || ""));

  const toggleReveal = async (id) => {
    if (revealed[id]) { setRevealed((r) => { const n = { ...r }; delete n[id]; return n; }); return; }
    if (!hasApi) return;
    const r = await window.api.vaultReveal({ id });
    if (r && r.ok) setRevealed((prev) => ({ ...prev, [id]: r.data }));
    else appAlert("Could not reveal that password: " + ((r && r.error) || "unknown error"));
  };
  const copyPassword = async (id) => {
    if (!hasApi) return;
    const r = await window.api.vaultReveal({ id });
    if (r && r.ok && navigator.clipboard) {
      const secret = r.data;
      await navigator.clipboard.writeText(secret);
      // don't leave the password sitting on the clipboard: clear it after 30 seconds,
      // unless something else has been copied since
      setTimeout(async () => { try { if ((await navigator.clipboard.readText()) === secret) await navigator.clipboard.writeText(""); } catch { /* clipboard not readable — leave it */ } }, 30000);
      appAlert("Password copied. It will be cleared from the clipboard in 30 seconds.");
    }
    else if (!(r && r.ok)) appAlert("Could not copy that password: " + ((r && r.error) || "unknown error"));
  };
  const doDelete = (e) => {
    appConfirm(`Delete the saved login for "${e.title}"? You can undo this from Change history.`).then(async (ok) => {
      if (!ok || !hasApi) return;
      setBusy(e.id);
      const r = await window.api.vaultRemove({ id: e.id });
      setBusy(null);
      if (r && r.ok) { setEntries((prev) => prev.filter((x) => x.id !== e.id)); logVault("deleted", e, r.data && r.data.changeId); }
      else appAlert("Could not delete: " + ((r && r.error) || "unknown error"));
    });
  };

  if (gate === "checking") {
    return <Page T={T} title="Password Vault" help={HELP.vault} sub="Logins for things the Society uses outside Hestia — hosting, social media, banking portals, and more."><p style={{ fontSize: 14, color: T.textMuted }}>Loading…</p></Page>;
  }
  if (gate === "setup" || gate === "locked") {
    return <Page T={T} title="Password Vault" help={HELP.vault} sub="Logins for things the Society uses outside Hestia — hosting, social media, banking portals, and more.">
      <VaultLockScreen T={T} mode={gate} onUnlocked={() => setGate("unlocked")} onReset={() => setGate("setup")} />
    </Page>;
  }

  return (
    <Page T={T} title="Password Vault" help={HELP.vault} sub="Logins for things the Society uses outside Hestia — hosting, social media, banking portals, and more.">
      <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px", minWidth: 200 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vault…" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
        </div>
        <button onClick={() => setChangingPw(true)} style={btn(T, "secondary")}>Change password</button>
        <button onClick={() => { setRevealed({}); setEntries([]); setGate("locked"); if (hasApi && window.api.vaultLock) window.api.vaultLock().catch(() => {}); }} style={btn(T, "secondary")}>Lock now</button>
        <button onClick={() => setEditing({})} style={btn(T)}>+ Add login</button>
      </div>

      {!hasApi && (
        <div style={{ background: T.orangeSoft || "#fff7ed", border: `1px solid ${T.orange || "#c2410c"}55`, borderRadius: T.radiusMd, padding: "12px 16px", fontSize: 14, color: T.text, marginBottom: 16 }}>
          The vault only works in the installed desktop app — this browser preview has no secure storage to encrypt passwords with.
        </div>
      )}

      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden" }}>
        {loaded && filtered.length === 0 && (
          <div style={{ padding: 28, textAlign: "center", color: T.textDim, fontSize: 14.5 }}>
            {entries.length === 0 ? "No saved logins yet. Click \u201c+ Add login\u201d to store your first one." : "No logins match your search."}
          </div>
        )}
        {filtered.map((e, i) => (
          <div key={e.id} style={{ padding: "14px 16px", borderBottom: i < filtered.length - 1 ? `1px solid ${T.border}` : "none" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: T.text }}>{e.title}{e.category && <span style={{ marginLeft: 8 }}><Badge T={T}>{e.category}</Badge></span>}</div>
                {e.username && <div style={{ fontSize: 14, color: T.textMuted, marginTop: 2 }}>{e.username}</div>}
                {e.url && (/^https?:\/\//i.test(e.url.trim()) ? <a href={e.url.trim()} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14, color: T.accent, marginTop: 2, display: "inline-block" }}>{e.url}</a>
                  : <div style={{ fontSize: 14, color: T.textMuted, marginTop: 2 }}>{e.url}</div> /* no https://: shown, not a link (it used to be left out) */)}
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button onClick={() => setEditing(e)} style={{ ...linkBtn(T), fontSize: 14 }}>Edit</button>
                <button onClick={() => doDelete(e)} disabled={busy === e.id} style={{ ...linkBtn(T), color: T.red, fontSize: 14 }}>Delete</button>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: "7px 10px" }}>
              <span style={{ fontFamily: "monospace", fontSize: 14, color: T.text, flex: 1, letterSpacing: revealed[e.id] ? "normal" : "2px" }}>
                {revealed[e.id] || "••••••••••••"}
              </span>
              <button onClick={() => toggleReveal(e.id)} style={{ ...linkBtn(T), fontSize: 14, fontWeight: 700 }}>{revealed[e.id] ? "HIDE" : "SHOW"}</button>
              <button onClick={() => copyPassword(e.id)} style={{ ...linkBtn(T), fontSize: 14, fontWeight: 700 }}>COPY</button>
            </div>
            {e.notes && <div style={{ fontSize: 14, color: T.textMuted, marginTop: 8, whiteSpace: "pre-wrap" }}>{e.notes}</div>}
          </div>
        ))}
      </div>

      <p style={{ fontSize: 14, color: T.textDim, lineHeight: 1.6, marginTop: 16 }}>
        Passwords are encrypted using Windows' own secure storage, tied to this computer and Windows account. With a vault password set, backups also carry a copy locked with that password, so a backup restored on a different computer, or after a Windows reinstall, opens with the vault password that was in use when the backup was made. Without a vault password, passwords from such a backup need to be re-entered here.
      </p>

      {editing && <VaultEntryModal T={T} initial={editing} hasApi={hasApi} onSaved={(saved) => {
        logVault(entries.some((x) => x.id === saved.id) ? "edited" : "added", saved, saved.changeId);
        setEntries((prev) => prev.some((x) => x.id === saved.id) ? prev.map((x) => x.id === saved.id ? saved : x) : [...prev, saved]);
        setEditing(null);
      }} onClose={() => setEditing(null)} />}
      {changingPw && <VaultChangePasswordModal T={T} onClose={() => setChangingPw(false)} />}
    </Page>
  );
}
function VaultLockScreen({ T, mode, onUnlocked, onReset }) {
  const isSetup = mode === "setup";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(null);
    if (isSetup) {
      if (password.length < 4) { setErr("Choose a longer password."); return; }
      if (password !== confirm) { setErr("Passwords don't match."); return; }
      setBusy(true);
      const r = await window.api.vaultSetMasterPassword({ newPassword: password });
      setBusy(false);
      if (r && r.ok) onUnlocked();
      else setErr((r && r.error) || "Could not set the password.");
    } else {
      setBusy(true);
      const r = await window.api.vaultVerifyMasterPassword({ password }).catch((e) => ({ ok: false, error: String(e && e.message || e) }));
      setBusy(false);
      if (r && r.ok && r.data) onUnlocked();
      else if (r && r.ok) setErr("Incorrect password.");
      else setErr("Couldn't check the password: " + ((r && r.error) || "unknown error"));
    }
  };
  const onKeyDown = (e) => { if (e.key === "Enter") submit(); };

  return (
    <div style={{ maxWidth: 380, margin: "40px auto", textAlign: "center" }}>
      <div style={{ fontSize: 38, marginBottom: 10 }}><Glyph e="🔒" size={20} /></div>
      <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 6 }}>{isSetup ? "Set up a vault password" : "Vault locked"}</div>
      <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, marginBottom: 20 }}>
        {isSetup
          ? "This password gates the vault every time you open it — separate from your Windows login, and separate from the encryption already protecting what's stored inside."
          : "Enter your vault password to continue."}
      </p>
      <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={onKeyDown} placeholder={isSetup ? "New vault password" : "Vault password"}
        style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 15, color: T.text, outline: "none", boxSizing: "border-box", marginBottom: isSetup ? 10 : 14, textAlign: "center" }} />
      {isSetup && (
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} onKeyDown={onKeyDown} placeholder="Confirm password"
          style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 15, color: T.text, outline: "none", boxSizing: "border-box", marginBottom: 14, textAlign: "center" }} />
      )}
      {err && <div style={{ fontSize: 14, color: T.red, marginBottom: 12 }}>{err}</div>}
      <button onClick={submit} disabled={busy || !password} style={{ ...btn(T), width: "100%", opacity: busy || !password ? 0.5 : 1 }}>{busy ? "Checking…" : isSetup ? "Set password" : "Unlock"}</button>
      {!isSetup && <VaultForgotPassword T={T} onReset={onReset} />}
    </div>
  );
}
// "Forgot password" — clears the gate so a new one can be set, but never
// touches the stored entries or their encryption (see resetMasterPassword in
// electron/vault/storage.js). Gated behind a typed confirmation so it can't be
// used as an accidental or casual bypass.
function VaultForgotPassword({ T, onReset }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const doReset = async () => {
    const r = await window.api.vaultResetMasterPassword().catch((e) => ({ ok: false, error: String(e && e.message || e) }));
    if (r && r.ok) onReset();
    else if (r && /was not removed/.test(r.error || "")) setOpen(false); // cancelled in the Windows dialog
    else appAlert("Couldn't reset the vault password: " + ((r && r.error) || "unknown error"));
  };
  if (!open) return <button onClick={() => setOpen(true)} style={{ ...linkBtn(T), fontSize: 14, marginTop: 14 }}>Forgot your password?</button>;
  return (
    <div style={{ marginTop: 16, padding: 14, border: `1px solid ${T.red || "#dc2626"}55`, borderRadius: T.radiusMd, background: (T.red || "#dc2626") + "0f", textAlign: "left" }}>
      <p style={{ fontSize: 14, color: T.text, lineHeight: 1.55, margin: "0 0 10px" }}>This removes the vault password so you can set a new one. Your saved logins are not affected or deleted — they're protected by Windows' own encryption regardless of this password. Backups made from now until a new vault password is set can't bring the passwords to another computer.</p>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 8px" }}>Type RESET to confirm:</p>
      <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 14, color: T.text, outline: "none", boxSizing: "border-box", marginBottom: 10 }} />
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setOpen(false)} style={btn(T, "secondary", "sm")}>Cancel</button>
        <button onClick={doReset} disabled={confirmText !== "RESET"} style={{ ...btn(T), background: T.red || "#dc2626", opacity: confirmText === "RESET" ? 1 : 0.5 }}>Reset password</button>
      </div>
    </div>
  );
}
function VaultChangePasswordModal({ T, onClose }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (t) => <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{t}</label>;

  const submit = async () => {
    setErr(null);
    if (next.length < 4) { setErr("Choose a longer password."); return; }
    if (next !== confirm) { setErr("New passwords don't match."); return; }
    setBusy(true);
    const r = await window.api.vaultSetMasterPassword({ newPassword: next, currentPassword: current });
    setBusy(false);
    if (r && r.ok) { appAlert("Vault password changed."); onClose(); }
    else setErr((r && r.error) || "Could not change the password.");
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 26, width: 380, maxWidth: "95vw" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800, marginBottom: 16 }}>Change vault password</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>{lbl("Current password")}<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} style={fs} autoFocus /></div>
          <div>{lbl("New password")}<input type="password" value={next} onChange={(e) => setNext(e.target.value)} style={fs} /></div>
          <div>{lbl("Confirm new password")}<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} style={fs} /></div>
        </div>
        {err && <div style={{ fontSize: 14, color: T.red, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 20, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={submit} disabled={busy} style={btn(T)}>{busy ? "Saving…" : "Change password"}</button>
        </div>
      </div>
    </div>
  );
}
function VaultEntryModal({ T, initial, hasApi, onSaved, onClose }) {
  const isNew = !initial.id;
  const [title, setTitle] = useState(initial.title || "");
  const [username, setUsername] = useState(initial.username || "");
  const [password, setPassword] = useState(""); // always starts blank — never prefilled with a decrypted secret
  const [url, setUrl] = useState(initial.url || "");
  const [category, setCategory] = useState(initial.category || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [saving, setSaving] = useState(false);
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const lbl = (text) => <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{text}</label>;

  const generate = async () => {
    if (!hasApi) return;
    const r = await window.api.vaultGeneratePassword({ length: 20 });
    if (r && r.ok) setPassword(r.data);
  };
  const save = async () => {
    if (!title.trim()) { appAlert("Give this login a name first — e.g. the service or site it's for."); return; }
    if (isNew && !password) { appAlert("Enter a password (or use Generate) for a new login."); return; }
    if (!hasApi) { onClose(); return; }
    setSaving(true);
    const r = isNew
      ? await window.api.vaultAdd({ title: title.trim(), username, password, url, category, notes })
      : await window.api.vaultUpdate({ id: initial.id, patch: { title: title.trim(), username, url, category, notes, ...(password ? { password } : {}) } });
    setSaving(false);
    if (r && r.ok) onSaved(r.data);
    else appAlert("Could not save: " + ((r && r.error) || "unknown error"));
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 28, width: 420, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 18 }}>{isNew ? "Add login" : "Edit login"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          <div>{lbl("Name")}<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Web hosting" style={fs} autoFocus /></div>
          <div>{lbl("Username / email")}<input value={username} onChange={(e) => setUsername(e.target.value)} style={fs} /></div>
          <div>
            {lbl(isNew ? "Password" : "Password (leave blank to keep the current one)")}
            <div style={{ display: "flex", gap: 8 }}>
              <PasswordInput T={T} value={password} onChange={setPassword} placeholder={isNew ? "" : "•••••••••••• (unchanged)"} style={fs} />
              <button type="button" onClick={generate} style={{ ...btn(T, "secondary", "sm"), flexShrink: 0 }}>Generate</button>
            </div>
          </div>
          <div>{lbl("Website (optional)")}<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" style={fs} /></div>
          <div>{lbl("Category (optional)")}<input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Hosting, Social media, Banking" style={fs} /></div>
          <div>{lbl("Notes (optional)")}<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} style={{ ...fs, resize: "vertical" }} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={save} disabled={saving} style={btn(T)}>{saving ? "Saving\u2026" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}

// ── exports ──
export { PasswordVault, VaultLockScreen, VaultForgotPassword, VaultChangePasswordModal, VaultEntryModal };
