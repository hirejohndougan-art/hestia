// electron/docindex/intake.js — the scan folder.
//
// The user picks a folder (often where the office scanner saves). Hestia looks
// in it every little while; each finished file is copied into the documents
// folder and the original is moved into "Imported" inside the scan folder, so
// nothing is ever deleted and nothing is imported twice. New files wait in the
// Document Center's Inbox until someone files them.
//
// Settings live in <app data>/doc-intake.json:  { dir, enabled }
// Files picked up but not yet seen by the app: <app data>/doc-intake-pending.json

"use strict";
const fs = require("fs");
const path = require("path");

const SKIP = /^(~\$|\.|thumbs\.db$|desktop\.ini$)|\.(tmp|part|crdownload|download|partial|lnk)$/i;
const IMPORTED = "Imported";

function createIntake({ dataDir, docsRoot, humanSize, onNew, canRun = () => true, intervalMs = 20000, settleMs = 3000, duplicateOf = () => null }) {
  const cfgFile = path.join(dataDir, "doc-intake.json");
  const pendingFile = path.join(dataDir, "doc-intake-pending.json");
  const seen = new Map(); // file name -> "size:mtime" from the previous look (a file must stop changing before it is taken)
  let timer = null; let scanning = false; let lastCheck = null; let lastError = "";
  let skipped = []; // [{ name, duplicateOf, at }] files already in the Document Center (left in Imported, not added again)

  const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
  const writeJSON = (f, v) => { const tmp = f + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(v, null, 2), "utf8"); fs.renameSync(tmp, f); };
  const config = () => { const c = readJSON(cfgFile, {}) || {}; return { dir: c.dir || "", enabled: !!c.enabled && !!c.dir }; };
  const pending = () => { const p = readJSON(pendingFile, []); return Array.isArray(p) ? p : []; };

  function info() {
    const c = config();
    let waiting = 0; let exists = false;
    if (c.dir) { try { exists = fs.statSync(c.dir).isDirectory(); if (exists) waiting = fs.readdirSync(c.dir, { withFileTypes: true }).filter((e) => e.isFile() && !SKIP.test(e.name)).length; } catch {} }
    return { ...c, exists, waitingInFolder: waiting, pending: pending().length, lastCheck, lastError, running: !!timer, skipped: skipped.slice(0, 20) };
  }

  function uniqueName(dir, name) {
    const ext = path.extname(name); const base = path.basename(name, ext); let n = 1; let cand = name;
    while (fs.existsSync(path.join(dir, cand))) { n++; cand = `${base} (${n})${ext}`; }
    return cand;
  }
  function moveFile(from, to) {
    try { fs.renameSync(from, to); }
    catch { fs.copyFileSync(from, to); fs.unlinkSync(from); } // other drive
  }

  /** Look in the scan folder once. Returns the documents taken in. */
  function scan({ now = Date.now() } = {}) {
    const c = config();
    if (!c.enabled || scanning || !canRun()) return [];
    scanning = true; lastCheck = new Date(now).toISOString(); lastError = "";
    const taken = [];
    try {
      if (!fs.existsSync(c.dir)) { lastError = "The scan folder can't be found. It may be on a drive that isn't connected."; return []; }
      const store = docsRoot(); fs.mkdirSync(store, { recursive: true });
      const doneDir = path.join(c.dir, IMPORTED);
      const names = new Set();
      for (const e of fs.readdirSync(c.dir, { withFileTypes: true })) {
        if (!e.isFile() || SKIP.test(e.name)) continue;
        names.add(e.name);
        const src = path.join(c.dir, e.name);
        let st; try { st = fs.statSync(src); } catch { continue; }
        const sig = `${st.size}:${st.mtimeMs}`;
        const before = seen.get(e.name); seen.set(e.name, sig);
        // Only take a file once it has stopped changing (the scanner may still be writing it).
        // A date in the future means the scanner's clock is fast; "hasn't changed since the last look" is enough then.
        const age = now - st.mtimeMs;
        if (before !== sig || (age >= 0 && age < settleMs) || st.size === 0) continue;
        const ext = path.extname(e.name);
        // Already in the Document Center (same bytes)? Don't add it twice; the original still moves to Imported.
        let dup = null; try { dup = duplicateOf(src); } catch {}
        if (dup) {
          try { fs.mkdirSync(doneDir, { recursive: true }); moveFile(src, path.join(doneDir, uniqueName(doneDir, e.name))); seen.delete(e.name); skipped = [{ name: e.name, duplicateOf: dup, at: new Date(now).toISOString() }, ...skipped].slice(0, 50); }
          catch (err) { lastError = `"${e.name}" couldn't be moved to Imported (${err.code || err.message}). It will be tried again.`; seen.delete(e.name); }
          continue;
        }
        const id = "doc" + now + Math.random().toString(36).slice(2, 7);
        const storedName = id + ext;
        try {
          fs.copyFileSync(src, path.join(store, storedName));
          fs.mkdirSync(doneDir, { recursive: true });
          try { moveFile(src, path.join(doneDir, uniqueName(doneDir, e.name))); }
          catch (err) {
            // Couldn't move the original (open in another program?). Undo the copy and try again next time.
            try { fs.unlinkSync(path.join(store, storedName)); } catch {}
            lastError = `"${e.name}" couldn't be moved to Imported (${err.code || err.message}). It will be tried again.`;
            seen.delete(e.name); continue;
          }
          seen.delete(e.name);
          let checksum = ""; try { checksum = require("./pages").checksum(path.join(store, storedName)); } catch {}
          taken.push({ id, checksum, name: e.name, storedName, ext: ext.replace(/^\./, "").toLowerCase(), size: st.size, sizeLabel: humanSize(st.size), added: new Date(now).toISOString(), version: 1, history: [], tags: [], description: "", folderId: null, linkRef: null, expiry: "", inbox: true, source: "scan folder" });
        } catch (err) { lastError = `"${e.name}" couldn't be copied (${err.code || err.message}).`; }
      }
      for (const k of [...seen.keys()]) if (!names.has(k)) seen.delete(k);
      if (taken.length) { writeJSON(pendingFile, [...pending(), ...taken]); try { onNew && onNew(taken); } catch {} }
    } catch (err) { lastError = String(err && err.message || err); }
    finally { scanning = false; }
    return taken;
  }

  /** The app takes the waiting documents (they are then its responsibility to save). */
  function take() { const p = pending(); if (p.length) { try { fs.unlinkSync(pendingFile); } catch {} } return p; }

  function start() { stop(); if (config().enabled) { timer = setInterval(() => scan(), intervalMs); if (timer.unref) timer.unref(); } }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function setConfig(patch) {
    const c = { ...readJSON(cfgFile, {}), ...patch };
    if (!c.dir) c.enabled = false;
    writeJSON(cfgFile, { dir: c.dir || "", enabled: !!c.enabled });
    seen.clear(); start(); return info();
  }

  return { info, scan, take, start, stop, setConfig, config };
}

/**
 * The stored file with the same bytes as a scan (its name), or null. Files that belong only to documents in
 * Recently deleted don't count: scanning that paper again brings it in as new. `deletedBin` is a function
 * giving the app's list of deleted things, asked for only when there is a match.
 */
function storedCopyOf(sha, checksums, deletedBin = () => []) {
  const same = sha ? Object.keys(checksums).filter((sn) => checksums[sn] === sha) : [];
  if (!same.length) return null;
  const gone = new Set((deletedBin() || []).filter((e) => e && e.kind === "document" && e.record).flatMap((e) => [e.record, ...(e.record.history || [])].map((f) => f.storedName)));
  return same.find((sn) => !gone.has(sn)) || null;
}

module.exports = { storedCopyOf, createIntake, IMPORTED };
