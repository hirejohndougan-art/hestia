// Password vault storage. Reuses the same encryptSecret/decryptSecret helpers
// (electron/crypto.js) as everything else in Hestia that needs to store a
// secret — Electron's safeStorage, tied to the current Windows user/OS
// keychain. No new crypto was written for this.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { app } = require("electron");
const { encryptSecret, decryptSecret } = require("../crypto");

function dataFolder() {
  const dir = path.join(app.getPath("userData"), "Vault");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function entriesFile() {
  return path.join(dataFolder(), "entries.json");
}
// Undo records (0.9.112): what each entry looked like before every add, edit and delete,
// so one change can be undone from Hestia's Change history. Passwords stay encrypted here
// exactly as in entries.json; nothing in this file is ever readable without Windows' keys.
function changesFile() {
  return path.join(dataFolder(), "changes.json");
}
const MAX_CHANGES = 300;
function recordChange(id, before) {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(changesFile(), "utf8")); if (!Array.isArray(list)) list = []; } catch { list = []; }
  const changeId = "vch-" + crypto.randomUUID();
  list.unshift({ changeId, at: new Date().toISOString(), id, before: before || null });
  writeAtomic(changesFile(), JSON.stringify(list.slice(0, MAX_CHANGES)));
  return changeId;
}
// Put the entry back the way it was before the change; the undo is itself recorded.
function revertChange(changeId) {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(changesFile(), "utf8")); } catch { list = []; }
  const ch = (Array.isArray(list) ? list : []).find((c) => c.changeId === changeId);
  if (!ch) throw new Error("That Password Vault change is too old to undo (only the last " + MAX_CHANGES + " are kept).");
  const entries = readEntries();
  const ix = entries.findIndex((e) => e.id === ch.id);
  const now = ix >= 0 ? entries[ix] : null;
  const undoId = recordChange(ch.id, now);
  if (!ch.before) { if (ix >= 0) entries.splice(ix, 1); }
  else if (ix >= 0) entries[ix] = ch.before;
  else entries.push(ch.before);
  writeEntries(entries); refreshPortable();
  const shown = ch.before ? (({ secret, ...rest }) => rest)(ch.before) : null; // eslint-disable-line no-unused-vars
  return { changeId: undoId, entry: shown, removed: !ch.before ? ch.id : null };
}
function masterFile() {
  return path.join(dataFolder(), "master.json");
}

// ── Master password gate ────────────────────────────────────────────────────
// A SEPARATE layer from the entry encryption above: entries are always
// encrypted at rest via safeStorage regardless of this. This gate exists so
// opening Hestia isn't the same as opening the vault — someone glancing at an
// unlocked, unattended computer still can't see stored passwords without also
// knowing this. Uses scrypt (deliberately slow, memory-hard) with a random
// salt, not a fast general-purpose hash — appropriate for a real password.
// Write via a temp file + rename so a crash mid-write can't leave half a file.
function writeAtomic(file, text) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}
function readMaster() {
  try { return JSON.parse(fs.readFileSync(masterFile(), "utf8")); }
  catch { return null; }
}
// ── Portable copy (0.9.114) ─────────────────────────────────────────────────
// entries.json is locked with this computer's Windows keys, so a backup restored on another
// computer brought back every login with no way to read the passwords. While the vault is open
// (its password just entered), Hestia also keeps portable.json: each password encrypted with a
// key made from the vault password (scrypt + AES-256-GCM). Backups carry it. On the other
// computer, entering that vault password re-stores each password with that computer's keys.
// With no vault password set there is no key to make, so no portable copy.
function portableFile() { return path.join(dataFolder(), "portable.json"); }
const PORTABLE_CHECK = "hestia-vault-portable";
let portable = null; // { key: Buffer, salt: base64 } while the vault is open
function readPortable() { try { const j = JSON.parse(fs.readFileSync(portableFile(), "utf8")); return j && j.v === 1 && j.salt ? j : null; } catch { return null; } }
function seal(key, text) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return { iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") };
}
function unseal(key, box) {
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"));
  d.setAuthTag(Buffer.from(box.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(box.data, "base64")), d.final()]).toString("utf8");
}
const portableKey = (password, salt) => crypto.scryptSync(String(password || ""), Buffer.from(salt, "base64"), 32);
// Rewrite portable.json from entries.json (only while the vault is open).
function refreshPortable() {
  if (!portable) return false;
  let list; try { list = readEntries(); } catch { return false; }
  const entries = {};
  for (const e of list) {
    if (!e.secret) continue;
    let plain; try { plain = decryptSecret(e.secret); } catch { continue; } // can't read it here: keep whatever copy there was
    entries[e.id] = { updatedAt: e.updatedAt || "", ...seal(portable.key, plain) };
  }
  const old = readPortable(); // a password this computer can't read yet keeps its old portable copy
  if (old && old.salt === portable.salt && old.entries) for (const [id, box] of Object.entries(old.entries)) if (!entries[id] && list.some((e) => e.id === id && e.secret)) entries[id] = box;
  writeAtomic(portableFile(), JSON.stringify({ v: 1, salt: portable.salt, check: seal(portable.key, PORTABLE_CHECK), entries }));
  return true;
}
// The vault password was just entered (or set): make the key, put back any password this
// computer can't read from the portable copy, and bring the copy up to date.
// Returns how many passwords were re-stored for this computer.
function openPortable(password, { fresh = false } = {}) {
  let restored = 0;
  const have = fresh ? null : readPortable();
  if (have) {
    const key = portableKey(password, have.salt);
    let good = false; try { good = !!have.check && unseal(key, have.check) === PORTABLE_CHECK; } catch { good = false; }
    if (good) {
      portable = { key, salt: have.salt };
      let list = null; try { list = readEntries(); } catch { list = null; }
      if (list) {
        let changed = false;
        for (const e of list) {
          const box = have.entries && have.entries[e.id]; if (!box || !e.secret) continue;
          let readable = true; try { decryptSecret(e.secret); } catch { readable = false; }
          if (readable) continue;
          try { e.secret = encryptSecret(unseal(key, box)); restored++; changed = true; } catch { /* no secure storage here: leave it */ }
        }
        if (changed) writeEntries(list);
      }
      refreshPortable();
      return restored;
    }
  }
  // no copy yet, a copy made with another password, or a new password: start a new one
  const salt = crypto.randomBytes(16).toString("base64");
  portable = { key: portableKey(password, salt), salt };
  refreshPortable();
  return restored;
}
function closePortable() { portable = null; }
function writeMaster(rec) {
  writeAtomic(masterFile(), JSON.stringify(rec, null, 2));
}
function hashPassword(password, saltB64) {
  const salt = saltB64 ? Buffer.from(saltB64, "base64") : crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return { salt: salt.toString("base64"), hash: hash.toString("base64") };
}
// Fail closed: a master file that exists but can't be read still counts as a
// password being set (it can't be verified, so the vault stays locked until the
// "forgot password" reset). Before 0.9.91 a damaged file opened the vault.
function hasMasterPassword() {
  return !!readMaster() || fs.existsSync(masterFile());
}
// Set or change the master password. If one is already set, the current one
// must be supplied and verified first — this isn't a "forgot password" path.
function setMasterPassword(newPassword, currentPassword) {
  if (!newPassword || newPassword.length < 4) throw new Error("Choose a longer password.");
  const existing = readMaster();
  if (existing) {
    if (!currentPassword || !verifyMasterPassword(currentPassword)) {
      throw new Error("Current password is incorrect.");
    }
  }
  writeMaster(hashPassword(newPassword));
  // a new password means a new key: the portable copy is rewritten with it (the old copy would
  // otherwise open only with the old password)
  try { openPortable(newPassword, { fresh: true }); } catch (err) { console.error("Vault: portable copy not updated:", err); }
  return true;
}
function verifyMasterPassword(password) {
  const rec = readMaster();
  if (!rec || !rec.salt || !rec.hash) return false;
  const { hash } = hashPassword(password || "", rec.salt);
  // Constant-time comparison so response timing can't leak whether a guess was close.
  const a = Buffer.from(hash, "base64"), b = Buffer.from(rec.hash, "base64");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// "Forgot password" path: removes the gate entirely — does NOT touch entries.json
// or the encryption on any stored password, since those are independent of this
// gate. The vault's actual contents are exactly as safe/unsafe after a reset as
// they were before; only the lock screen requirement is gone until a new master
// password is set. The renderer requires a typed confirmation before calling this.
function resetMasterPassword() {
  try { fs.unlinkSync(masterFile()); } catch {}
  // the portable copy opens only with the forgotten password, so it goes too; a new vault
  // password makes a new one
  closePortable(); try { fs.unlinkSync(portableFile()); } catch {}
  return true;
}

// Every entry on disk: { id, title, username, url, category, notes, updatedAt, secret }
// "secret" is the encrypted password blob. Nothing else here is sensitive.
// A missing file is an empty vault. A file that exists but can't be read is an
// error: before 0.9.91 it read as empty, and the next add or edit wrote a new
// file over it, wiping every stored login.
function readEntries() {
  let text;
  try { text = fs.readFileSync(entriesFile(), "utf8"); }
  catch (err) { if (err && err.code === "ENOENT") return []; throw new Error("The password vault file couldn't be read (" + (err && err.code || err) + ")."); }
  let list;
  try { list = JSON.parse(text); } catch { throw new Error("The password vault file is damaged and can't be read. Nothing was changed. Restore it from a backup (Settings \u2192 Backup & Restore)."); }
  if (!Array.isArray(list)) throw new Error("The password vault file isn't in the expected format. Nothing was changed.");
  return list;
}
function writeEntries(list) {
  writeAtomic(entriesFile(), JSON.stringify(list, null, 2));
}

// Public list — NEVER includes the decrypted password, matching how mail
// accounts are listed. The renderer only ever gets a password back through
// an explicit reveal() call, one entry at a time, on request.
function listEntries() {
  return readEntries().map(({ secret, ...rest }) => rest);
}

function addEntry({ title, username, password, url, category, notes }) {
  const list = readEntries();
  const entry = {
    id: crypto.randomUUID(),
    title: title || "Untitled",
    username: username || "",
    url: url || "",
    category: category || "",
    notes: notes || "",
    updatedAt: new Date().toISOString(),
    secret: password ? encryptSecret(password) : "",
  };
  list.push(entry);
  writeEntries(list); refreshPortable();
  const changeId = recordChange(entry.id, null);
  const { secret, ...safe } = entry;
  return { ...safe, changeId };
}

function updateEntry(id, patch) {
  const list = readEntries();
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error("Vault entry not found.");
  const prev = list[idx];
  const next = {
    ...prev,
    ...("title" in patch ? { title: patch.title } : {}),
    ...("username" in patch ? { username: patch.username } : {}),
    ...("url" in patch ? { url: patch.url } : {}),
    ...("category" in patch ? { category: patch.category } : {}),
    ...("notes" in patch ? { notes: patch.notes } : {}),
    updatedAt: new Date().toISOString(),
  };
  // Only re-encrypt if a new password was actually provided — leaving the
  // password field blank in the edit form must NOT wipe the stored secret.
  if (typeof patch.password === "string" && patch.password !== "") {
    next.secret = encryptSecret(patch.password);
  }
  list[idx] = next;
  writeEntries(list); refreshPortable();
  const changeId = recordChange(id, prev);
  const { secret, ...safe } = next;
  return { ...safe, changeId };
}

function removeEntry(id) {
  const list = readEntries();
  const prev = list.find((e) => e.id === id);
  writeEntries(list.filter((e) => e.id !== id)); refreshPortable();
  return { changeId: prev ? recordChange(id, prev) : null };
}

// Decrypt on demand — the one place a plaintext password is ever produced.
function revealPassword(id) {
  const entry = readEntries().find((e) => e.id === id);
  if (!entry) throw new Error("Vault entry not found.");
  return entry.secret ? decryptSecret(entry.secret) : "";
}

// A reasonably strong random password: upper/lower/digits/symbols, no
// ambiguous characters (0/O, 1/l/I) so it's easy to read back if ever needed.
function generatePassword(length = 20) {
  const sets = {
    upper: "ABCDEFGHJKLMNPQRSTUVWXYZ",
    lower: "abcdefghijkmnopqrstuvwxyz",
    digit: "23456789",
    symbol: "!@#$%^&*()-_=+[]{}",
  };
  const all = Object.values(sets).join("");
  const pick = (set) => set[crypto.randomInt(set.length)];
  let pw = [pick(sets.upper), pick(sets.lower), pick(sets.digit), pick(sets.symbol)];
  while (pw.length < length) pw.push(pick(all));
  // shuffle so the guaranteed-category characters aren't always in the same spots
  for (let i = pw.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [pw[i], pw[j]] = [pw[j], pw[i]];
  }
  return pw.join("");
}

module.exports = {
  dataFolder, entriesFile, masterFile, portableFile, openPortable, closePortable, refreshPortable,
  readEntries, writeEntries,
  listEntries, addEntry, updateEntry, removeEntry, revertChange, changesFile, revealPassword, generatePassword,
  hasMasterPassword, setMasterPassword, verifyMasterPassword, resetMasterPassword,
};
