// Shared secret encryption — Electron's safeStorage, tied to the current
// Windows user/OS keychain. Used by the password vault. (Previously lived in
// the mail module, which no longer exists — Hestia doesn't handle email
// accounts anymore, only hands generated letters to the desktop email client.)
const { safeStorage } = require("electron");

function encryptSecret(plaintext) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("OS secure storage is unavailable; refusing to store password as plaintext.");
  }
  return safeStorage.encryptString(plaintext).toString("base64");
}

function decryptSecret(b64) {
  if (!b64) return "";
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("OS secure storage is unavailable; cannot decrypt stored password.");
  }
  return safeStorage.decryptString(Buffer.from(b64, "base64"));
}

module.exports = { encryptSecret, decryptSecret };
