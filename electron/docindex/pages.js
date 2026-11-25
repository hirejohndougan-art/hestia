// electron/docindex/pages.js — page tools for PDFs, and duplicate checks.
//
// Every tool writes a NEW file; the file it started from is never changed, so a
// page edit becomes a new version (the old one stays in the document's history)
// and a split or a combine leaves the originals where they are.
//
//   pageCount(file)                         how many pages
//   editPages(src, dest, { rotate, remove }) turn pages (90° steps) and leave some out
//   splitPdf(src, groups, makeDest)          one new PDF per group of page numbers
//   mergePdfs(srcs, dest)                    one PDF, in the order given
//   separatorSheet(dest)                     the printable sheet that marks where to split a batch scan
//   findSeparators(pageTexts)                pages that are separator sheets → suggested groups
//   checksum(file) / checksums(dir, names)   SHA-256 of stored files (cached by size and time)

"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const lib = () => require("pdf-lib");
const SEPARATOR_WORDS = /hestia\s*separator/i;

async function load(file) {
  const { PDFDocument } = lib();
  try { return await PDFDocument.load(fs.readFileSync(file), { updateMetadata: false }); }
  catch (err) {
    if (/encrypt/i.test(String(err && err.message))) throw new Error("This PDF is password-protected, so its pages can't be changed.");
    throw new Error("This PDF couldn't be opened for page changes (" + String(err && err.message || err).slice(0, 120) + ").");
  }
}
async function save(doc, dest) {
  const bytes = await doc.save({ useObjectStreams: true });
  const tmp = dest + ".tmp"; fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, dest);
  return { size: bytes.length };
}

async function pageCount(file) { return (await load(file)).getPageCount(); }

/** rotate: { pageIndex: degrees (any multiple of 90, added to the page's own) }, remove: [pageIndex] (0-based). */
async function editPages(src, dest, { rotate = {}, remove = [] } = {}) {
  const { PDFDocument, degrees } = lib();
  const doc = await load(src); const n = doc.getPageCount();
  const drop = new Set((remove || []).map(Number).filter((i) => i >= 0 && i < n));
  if (drop.size >= n) throw new Error("At least one page has to stay.");
  const out = await PDFDocument.create();
  const keep = [...Array(n).keys()].filter((i) => !drop.has(i));
  const copied = await out.copyPages(doc, keep);
  copied.forEach((p, k) => {
    const turn = Number((rotate || {})[keep[k]] || 0);
    if (turn % 90 !== 0) throw new Error("Pages turn in quarter turns (90°).");
    if (turn) p.setRotation(degrees((((p.getRotation().angle + turn) % 360) + 360) % 360));
    out.addPage(p);
  });
  return { pages: keep.length, ...(await save(out, dest)) };
}

/** groups: [[0,1],[2,3,4]] — page numbers (0-based) for each new document, in order. */
async function splitPdf(src, groups, makeDest) {
  const { PDFDocument } = lib();
  const doc = await load(src); const n = doc.getPageCount();
  const clean = (groups || []).map((g) => [...new Set((g || []).map(Number))].filter((i) => i >= 0 && i < n)).filter((g) => g.length);
  if (clean.length < 2) throw new Error("Choose where to split: there has to be more than one part.");
  const results = [];
  for (let k = 0; k < clean.length; k++) {
    const out = await PDFDocument.create();
    (await out.copyPages(doc, clean[k])).forEach((p) => out.addPage(p));
    const dest = makeDest(k);
    results.push({ dest, pages: clean[k].length, ...(await save(out, dest)) });
  }
  return results;
}

async function mergePdfs(srcs, dest) {
  const { PDFDocument } = lib();
  if (!srcs || srcs.length < 2) throw new Error("Choose two or more PDFs to combine.");
  const out = await PDFDocument.create();
  for (const s of srcs) { const d = await load(s); (await out.copyPages(d, d.getPageIndices())).forEach((p) => out.addPage(p)); }
  return { pages: out.getPageCount(), ...(await save(out, dest)) };
}

/** A sheet to print and put between documents in a batch scan. Hestia recognizes it and suggests splitting there. */
async function separatorSheet(dest) {
  const { PDFDocument, StandardFonts, rgb } = lib();
  const doc = await PDFDocument.create(); const page = doc.addPage([612, 792]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold); const reg = await doc.embedFont(StandardFonts.Helvetica);
  const center = (text, font, size, y) => page.drawText(text, { x: (612 - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color: rgb(0, 0, 0) });
  page.drawRectangle({ x: 36, y: 36, width: 540, height: 720, borderWidth: 6, borderColor: rgb(0, 0, 0) });
  center("HESTIA SEPARATOR", bold, 54, 520);
  center("HESTIA SEPARATOR", bold, 54, 440);
  center("Put this page between documents in a batch scan.", reg, 16, 360);
  center("Hestia offers to split the scan wherever it finds this page,", reg, 13, 330);
  center("and leaves this page out.", reg, 13, 312);
  center("HESTIA SEPARATOR", bold, 54, 200);
  return save(doc, dest);
}

/** Separator pages (by their words) and the groups of pages between them. */
function findSeparators(pageTexts) {
  const seps = []; const groups = []; let cur = [];
  (pageTexts || []).forEach((t, i) => {
    if (SEPARATOR_WORDS.test(String(t || ""))) { seps.push(i); if (cur.length) groups.push(cur); cur = []; }
    else cur.push(i);
  });
  if (cur.length) groups.push(cur);
  return { separators: seps, groups };
}

// ── duplicates ──
function checksum(file) {
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r"); const buf = Buffer.alloc(1 << 20);
  try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); }
  finally { fs.closeSync(fd); }
  return h.digest("hex");
}
/** SHA-256 of stored files, cached in <dir>/.hestia-text/_checksums.json by size + modified time. */
function checksums(dir, names) {
  const cacheFile = path.join(dir, ".hestia-text", "_checksums.json");
  let cache = {}; try { cache = JSON.parse(fs.readFileSync(cacheFile, "utf8")) || {}; } catch {}
  const out = {}; let changed = false;
  const list = names || fs.readdirSync(dir).filter((f) => { try { return fs.statSync(path.join(dir, f)).isFile(); } catch { return false; } });
  for (const raw of list) {
    const f = path.basename(String(raw || "")); const p = path.join(dir, f);
    let st; try { st = fs.statSync(p); if (!st.isFile()) continue; } catch { continue; }
    const c = cache[f];
    if (c && c.size === st.size && c.mtimeMs === st.mtimeMs) { out[f] = c.sha; continue; }
    try { const sha = checksum(p); cache[f] = { size: st.size, mtimeMs: st.mtimeMs, sha }; out[f] = sha; changed = true; } catch {}
  }
  if (changed) { try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(cache)); } catch {} }
  return out;
}

module.exports = { pageCount, editPages, splitPdf, mergePdfs, separatorSheet, findSeparators, checksum, checksums, SEPARATOR_WORDS };
