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
function readMaster() {
  try { return JSON.parse(fs.readFileSync(masterFile(), "utf8")); }
  catch { return null; }
}
function writeMaster(rec) {
  fs.writeFileSync(masterFile(), JSON.stringify(rec, null, 2), "utf8");
}
function hashPassword(password, saltB64) {
  const salt = saltB64 ? Buffer.from(saltB64, "base64") : crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return { salt: salt.toString("base64"), hash: hash.toString("base64") };
}
function hasMasterPassword() {
  return !!readMaster();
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
  return true;
}
function verifyMasterPassword(password) {
  const rec = readMaster();
  if (!rec) return false;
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
  return true;
}

// Every entry on disk: { id, title, username, url, category, notes, updatedAt, secret }
// "secret" is the encrypted password blob. Nothing else here is sensitive.
function readEntries() {
  try { return JSON.parse(fs.readFileSync(entriesFile(), "utf8")); }
  catch { return []; }
}
function writeEntries(list) {
  fs.writeFileSync(entriesFile(), JSON.stringify(list, null, 2), "utf8");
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
  writeEntries(list);
  const { secret, ...safe } = entry;
  return safe;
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
  writeEntries(list);
  const { secret, ...safe } = next;
  return safe;
}

function removeEntry(id) {
  writeEntries(readEntries().filter((e) => e.id !== id));
  return true;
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
  dataFolder, entriesFile, readEntries, writeEntries,
  listEntries, addEntry, updateEntry, removeEntry, revealPassword, generatePassword,
  hasMasterPassword, setMasterPassword, verifyMasterPassword, resetMasterPassword,
};
