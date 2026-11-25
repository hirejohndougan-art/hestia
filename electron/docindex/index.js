// electron/docindex/index.js — the document text index, on the desktop side.
//
// Each stored document's words are kept in a small JSON file beside the
// documents: <documents folder>/.hestia-text/<storedName>.json
//   { text, method, pages, ocrPages, confidence, note, error, size, mtimeMs, readAt }
// The words can always be read again from the file, so this folder is not in
// backups and nothing breaks if it is deleted.
//
// Reading happens in one background thread (worker.js), one document at a time.

"use strict";
const fs = require("fs");
const path = require("path");
const { Worker } = require("worker_threads");
const { canRead } = require("./extract");
const { suggest, fold, matchRule } = require("./suggest");
const { findSeparators } = require("./pages");

const TEXT_DIR = ".hestia-text";
const THUMB_DIR = ".hestia-thumbs";

function createIndex({ docsRoot, cacheDir, onStatus, langs = ["eng"] }) {
  const textDir = () => path.join(docsRoot(), TEXT_DIR);
  const textFile = (storedName) => path.join(textDir(), path.basename(String(storedName || "")) + ".json");
  const cache = new Map();       // storedName -> record (lazy)
  let cacheLoadedFrom = null;
  const queue = [];              // [{ storedName, ext, name }]
  const queued = new Set();
  let worker = null; let current = null; let progress = null; let done = 0; let failed = 0;
  let currentLangs = langs;
  function setLanguages(list) { currentLangs = list; if (worker) worker.postMessage({ type: "setup", langs: list }); }

  function status() {
    return { busy: !!current || queue.length > 0, current: current ? { storedName: current.storedName, name: current.name, ...(progress || {}) } : null, waiting: queue.length, done, failed };
  }
  function tell() { try { onStatus && onStatus(status()); } catch {} }

  function loadAll() {
    const dir = textDir();
    if (cacheLoadedFrom === dir) return;
    cache.clear(); cacheLoadedFrom = dir;
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json") || f.startsWith("_")) continue;
      try { cache.set(f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))); } catch {}
    }
  }
  function get(storedName) {
    loadAll();
    const k = path.basename(String(storedName || ""));
    if (cache.has(k)) return cache.get(k);
    try { const r = JSON.parse(fs.readFileSync(textFile(k), "utf8")); cache.set(k, r); return r; } catch { return null; }
  }
  function put(storedName, rec) {
    const k = path.basename(String(storedName || ""));
    fs.mkdirSync(textDir(), { recursive: true });
    const tmp = textFile(k) + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(rec), "utf8"); fs.renameSync(tmp, textFile(k));
    loadAll(); cache.set(k, rec);
  }
  function remove(storedNames) {
    for (const sn of [].concat(storedNames || [])) {
      const k = path.basename(String(sn || "")); cache.delete(k);
      try { fs.unlinkSync(textFile(k)); } catch {}
      try { fs.unlinkSync(thumbFile(k)); } catch {}
      const i = queue.findIndex((q) => q.storedName === k); if (i >= 0) { queue.splice(i, 1); queued.delete(k); }
    }
    tell();
  }

  // A document that stops making progress (one page taking more than 5 minutes) is given up on,
  // so one stuck file can't hold up every document behind it (0.9.114). Multi-page files report
  // each page, so a long one keeps going as long as pages keep coming.
  const STALL_MS = 5 * 60 * 1000;
  let stallTimer = null;
  function watch() {
    clearTimeout(stallTimer);
    if (!current) return;
    stallTimer = setTimeout(() => {
      const job = current; if (!job) return;
      const w = worker; worker = null; current = null; progress = null; failed++;
      try { put(job.storedName, { text: "", method: "none", error: "Reading took too long and was stopped. Try Read again, or open the file and save it again as a PDF.", readAt: new Date().toISOString() }); } catch {}
      if (w) w.terminate().catch(() => {});
      next();
    }, STALL_MS);
    if (stallTimer.unref) stallTimer.unref();
  }
  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(path.join(__dirname, "worker.js"));
    const me = worker; // a worker given up on (see watch) may still report in; it no longer counts
    worker.postMessage({ type: "setup", cacheDir, langs: currentLangs });
    worker.on("message", (msg) => {
      if (worker !== me || !msg || !current) return;
      if (msg.type === "progress" && msg.id === current.storedName) { progress = { page: msg.page, pages: msg.pages }; watch(); tell(); }
      if (msg.type === "done" && msg.id === current.storedName) {
        const job = current; const r = msg.result || {};
        let st = null; try { st = fs.statSync(path.join(docsRoot(), job.storedName)); } catch {}
        try {
          put(job.storedName, { text: r.text || "", pageTexts: r.pageTexts, method: r.method || "none", pages: r.pages ?? null, ocrPages: r.ocrPages || 0, confidence: r.confidence ?? null, note: r.note || "", error: r.error || "", size: st ? st.size : null, mtimeMs: st ? st.mtimeMs : null, readAt: new Date().toISOString() });
          if (r.error) failed++; else done++;
        } catch { failed++; }
        current = null; progress = null; clearTimeout(stallTimer); next();
      }
    });
    worker.on("error", (err) => {
      if (worker !== me) return;
      // A crash while reading one file marks that file and carries on with a fresh thread.
      const job = current; worker = null; current = null; progress = null; failed++; clearTimeout(stallTimer);
      if (job) { try { put(job.storedName, { text: "", method: "none", error: "Reading stopped: " + String(err && err.message || err).slice(0, 200), readAt: new Date().toISOString() }); } catch {} }
      next();
    });
    worker.on("exit", () => { if (worker === me) worker = null; });
    return worker;
  }
  function next() {
    if (current) return;
    const job = queue.shift();
    if (!job) { tell(); return; }
    queued.delete(job.storedName);
    const file = path.join(docsRoot(), job.storedName);
    if (!fs.existsSync(file)) { failed++; next(); return; }
    current = job; progress = null; tell();
    ensureWorker().postMessage({ type: "job", id: job.storedName, file, ext: job.ext });
    watch();
  }

  /** Queue documents for reading. Already-read files are skipped unless force. */
  function enqueue(list, { force = false } = {}) {
    let added = 0;
    for (const d of list || []) {
      const storedName = path.basename(String(d.storedName || "")); if (!storedName) continue;
      const ext = String(d.ext || path.extname(storedName).slice(1)).toLowerCase();
      if (!canRead(ext) || queued.has(storedName) || (current && current.storedName === storedName)) continue;
      if (!force && get(storedName)) continue;
      queue.push({ storedName, ext, name: d.name || storedName }); queued.add(storedName); added++;
    }
    if (added) next(); else tell();
    return added;
  }

  /** Which of these stored files have been read, and how. */
  function summary(storedNames) {
    const out = {};
    for (const sn of storedNames || []) {
      const k = path.basename(String(sn || "")); const r = get(k);
      if (queued.has(k)) out[k] = { state: "waiting" };
      else if (current && current.storedName === k) out[k] = { state: "reading", ...(progress || {}) };
      else if (r) out[k] = { state: r.error ? "error" : r.method === "none" && !(r.text || "").trim() ? "empty" : "read", method: r.method, chars: (r.text || "").length, pages: r.pages, ocrPages: r.ocrPages, confidence: r.confidence, note: r.note || "", error: r.error || "", readAt: r.readAt };
      else out[k] = { state: canRead(path.extname(k).slice(1)) ? "unread" : "unsupported" };
    }
    return out;
  }

  // ── search: every word (or "quoted phrase") must appear; accents and case ignored ──
  function parseQuery(q) {
    const terms = []; const s = fold(q || "");
    for (const m of s.matchAll(/"([^"]+)"|(\S+)/g)) { const t = (m[1] || m[2] || "").trim(); if (t) terms.push(t); }
    return terms;
  }
  function search(q, { limit = 500, within = null } = {}) {
    const terms = parseQuery(q); if (!terms.length) return [];
    loadAll();
    const allow = within ? new Set(within.map((s) => path.basename(String(s)))) : null;
    const hits = [];
    for (const [k, r] of cache) {
      if (allow && !allow.has(k)) continue;
      const raw = r && r.text; if (!raw) continue;
      const t = fold(raw);
      let score = 0; let first = -1; let all = true;
      for (const term of terms) {
        let i = t.indexOf(term); if (i < 0) { all = false; break; }
        if (first < 0 || i < first) first = i;
        let n = 0; while (i >= 0 && n < 50) { n++; i = t.indexOf(term, i + term.length); }
        score += n;
      }
      if (!all) continue;
      // folding keeps the same length for ordinary text; clamp in case it didn't
      const start = Math.max(0, first - 70); const end = Math.min(raw.length, first + 130);
      const snippet = (start > 0 ? "…" : "") + raw.slice(start, end).replace(/\s+/g, " ").trim() + (end < raw.length ? "…" : "");
      hits.push({ storedName: k, score, snippet });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** Which documents' words match a matching rule (for "this rule matches N documents"). */
  function ruleMatches(rule, within) {
    loadAll(); const allow = within ? new Set(within.map((x) => path.basename(String(x)))) : null; const out = [];
    for (const [k, r] of cache) { if (allow && !allow.has(k)) continue; if (r && r.text && matchRule(rule, r.text)) out.push(k); }
    return out;
  }

  /** Filing suggestions for one document (see suggest.js). */
  function suggestFor({ storedName, current = {}, filed = [], names = [], rules = [] }) {
    const r = get(storedName); if (!r || !r.text) return { ok: true, none: true };
    const filedWithText = [];
    for (const f of filed || []) { const fr = get(f.storedName); if (fr && fr.text) filedWithText.push({ ...f, text: fr.text }); }
    return { ok: true, suggestions: suggest({ text: r.text, filed: filedWithText, names, current, rules }) };
  }

  async function stop() {
    queue.length = 0; queued.clear(); clearTimeout(stallTimer);
    if (worker) { const w = worker; worker = null; try { await w.terminate(); } catch {} }
    current = null;
  }

  /** The documents folder moved: carry the index across. */
  function moveTo(oldRoot, newRoot) {
    for (const sub of [TEXT_DIR, THUMB_DIR]) {
      const from = path.join(oldRoot, sub); const to = path.join(newRoot, sub);
      if (!fs.existsSync(from) || path.resolve(from) === path.resolve(to)) continue;
      fs.mkdirSync(to, { recursive: true });
      for (const f of fs.readdirSync(from)) { try { fs.copyFileSync(path.join(from, f), path.join(to, f)); fs.unlinkSync(path.join(from, f)); } catch {} }
      try { fs.rmdirSync(from); } catch {}
    }
    cacheLoadedFrom = null;
  }

  // ── thumbnails: small JPEG pictures of each document's first page, made by the window ──
  const thumbFile = (sn) => path.join(docsRoot(), THUMB_DIR, path.basename(String(sn || "")) + ".jpg");
  function thumbs(storedNames) {
    const out = {};
    for (const sn of storedNames || []) { try { out[path.basename(String(sn))] = "data:image/jpeg;base64," + fs.readFileSync(thumbFile(sn)).toString("base64"); } catch {} }
    return out;
  }
  function saveThumb(storedName, dataUrl) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
    if (!m) throw new Error("Not a JPEG picture.");
    const buf = Buffer.from(m[1], "base64"); if (buf.length > 400 * 1024) throw new Error("Thumbnail too large.");
    fs.mkdirSync(path.join(docsRoot(), THUMB_DIR), { recursive: true });
    fs.writeFileSync(thumbFile(storedName), buf);
  }

  /** Pages of a PDF from its stored words: separator sheets and the groups between them. */
  function separatorsFor(storedName) {
    const r = get(storedName);
    return r && Array.isArray(r.pageTexts) ? findSeparators(r.pageTexts) : { separators: [], groups: [] };
  }

  return { enqueue, summary, search, get, remove, status, suggestFor, stop, moveTo, textDir, thumbs, saveThumb, separatorsFor, setLanguages, ruleMatches };
}

module.exports = { createIndex, TEXT_DIR, THUMB_DIR };
