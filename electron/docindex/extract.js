// electron/docindex/extract.js — read the words out of a stored document.
//
// Runs inside the background worker (worker.js), never on the app's main
// thread. Everything here is plain JavaScript/WebAssembly that ships with the
// app: no internet, no outside service, nothing installed on the computer.
//
//   PDF with text in it  → the text (pdf.js)
//   scanned PDF page     → its picture is read with OCR (tesseract.js)
//   picture (png/jpg/…)  → OCR
//   Word / Excel / ODT   → the text inside the file
//   txt / csv / md / rtf → the file itself
//
// Result: { text, method: "text"|"ocr"|"mixed"|"none", pages, ocrPages, confidence, note }

"use strict";
const fs = require("fs");
const path = require("path");

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "bmp", "webp", "tif", "tiff", "pbm"]);
const PLAIN_EXT = new Set(["txt", "csv", "md", "tsv", "json", "xml", "html", "htm", "log"]);
const MAX_BYTES = 200 * 1024 * 1024; // larger files are skipped (and said so)
const MAX_OCR_PAGES = 300;            // a scanned book stops here, with a note
const SCANNED_PAGE_CHARS = 25;        // a PDF page with less text than this is treated as a scan

let pdfjsPromise = null;
function pdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjsPromise;
}

// ── OCR (one tesseract worker, reused; created on first use) ──
// Languages that ship with Hestia. English is always on; others are added by choice
// (Document Center › OCR languages), e.g. Spanish or German for older Texas records.
const LANGUAGES = { eng: "English", spa: "Spanish", deu: "German", fra: "French", ita: "Italian", ces: "Czech" };
let ocrWorker = null;
let ocrCacheDir = null;
let ocrLangs = ["eng"];
function setCacheDir(dir) { ocrCacheDir = dir; }
async function setLanguages(list) {
  const next = ["eng", ...[...new Set(list || [])].filter((l) => l !== "eng" && LANGUAGES[l])];
  if (next.join("+") === ocrLangs.join("+")) return ocrLangs;
  ocrLangs = next; await closeOcr(); // the next page read starts a reader with the new languages
  return ocrLangs;
}
const langFile = (l) => require.resolve(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`);
/** tesseract.js reads every language from one folder: gather the chosen ones there. */
function langDir() {
  if (ocrLangs.length === 1 || !ocrCacheDir) return path.dirname(langFile(ocrLangs[0]));
  const dir = path.join(ocrCacheDir, "lang"); fs.mkdirSync(dir, { recursive: true });
  for (const l of ocrLangs) { const dest = path.join(dir, `${l}.traineddata.gz`); const src = langFile(l); try { if (!fs.existsSync(dest) || fs.statSync(dest).size !== fs.statSync(src).size) fs.copyFileSync(src, dest); } catch {} }
  return dir;
}
async function ocrImage(buf) {
  if (!ocrWorker) {
    const { createWorker } = require("tesseract.js");
    const opts = { langPath: langDir(), gzip: true };
    if (ocrCacheDir) { fs.mkdirSync(ocrCacheDir, { recursive: true }); opts.cachePath = ocrCacheDir; }
    ocrWorker = await createWorker(ocrLangs.join("+"), 1, opts);
  }
  const { data } = await ocrWorker.recognize(buf);
  return { text: (data && data.text) || "", confidence: Math.round((data && data.confidence) || 0) };
}
async function closeOcr() { if (ocrWorker) { const w = ocrWorker; ocrWorker = null; try { await w.terminate(); } catch {} } }

// ── pdf.js image object → PNG bytes tesseract can read ──
// kind 1 = 1 bit per pixel (black-and-white scans; a set bit is white),
// kind 2 = RGB, kind 3 = RGBA.
function imageToPng(img) {
  const { PNG } = require("pngjs");
  const { width, height, data, kind } = img;
  const png = new PNG({ width, height });
  const out = png.data;
  if (kind === 1) {
    const rowBytes = (width + 7) >> 3;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bit = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
        const v = bit ? 255 : 0; const o = (y * width + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
      }
    }
  } else {
    const n = width * height; const step = kind === 3 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const o = i * 4; const s = i * step;
      out[o] = data[s]; out[o + 1] = data[s + 1]; out[o + 2] = data[s + 2]; out[o + 3] = step === 4 ? data[s + 3] : 255;
    }
  }
  return PNG.sync.write(png);
}

function getObj(page, name) {
  const store = name.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 20000);
    try { store.get(name, (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } }); }
    catch { if (!done) { done = true; clearTimeout(t); resolve(null); } }
  });
}

async function extractPdf(buf, onProgress) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  const parts = []; let ocrPages = 0; let textPages = 0; const confs = []; let note = "";
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      if (onProgress) onProgress({ page: p, pages: doc.numPages });
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      let text = tc.items.map((i) => (i.str || "") + (i.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+\n/g, "\n").trim();
      if (text.replace(/\s/g, "").length >= SCANNED_PAGE_CHARS) { textPages++; parts.push(text); page.cleanup(); continue; }
      if (ocrPages >= MAX_OCR_PAGES) { note = `Only the first ${MAX_OCR_PAGES} scanned pages were read.`; parts.push(text); page.cleanup(); continue; }
      // Scanned page: read the largest picture on it.
      const ops = await page.getOperatorList();
      const names = [];
      for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === lib.OPS.paintImageXObject) names.push(ops.argsArray[i][0]);
      let best = null;
      for (const n of names) { const img = await getObj(page, n); if (img && img.data && img.width && (!best || img.width * img.height > best.width * best.height)) best = img; }
      if (best && best.width * best.height >= 200 * 200) {
        const r = await ocrImage(imageToPng(best));
        text = (text + "\n" + r.text).trim(); ocrPages++; confs.push(r.confidence);
      }
      parts.push(text);
      page.cleanup();
    }
  } finally { try { await doc.destroy(); } catch {} }
  const method = ocrPages && textPages ? "mixed" : ocrPages ? "ocr" : textPages ? "text" : "none";
  return { text: parts.join("\n\n"), pageTexts: parts.length > 1 ? parts : undefined, method, pages: doc.numPages, ocrPages, confidence: confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : null, note };
}

// ── TIFF: every page (scanners and fax machines often make one TIFF per stack) ──
function tiffPages(buf) {
  const UTIF = require("utif2");
  const ifds = UTIF.decode(buf).filter((f) => f.t256 && f.t257); // image width and height present
  return { UTIF, ifds };
}
function tiffPagePng(UTIF, buf, ifd) {
  UTIF.decodeImage(buf, ifd);
  const rgba = UTIF.toRGBA8(ifd);
  const { PNG } = require("pngjs"); const png = new PNG({ width: ifd.width, height: ifd.height });
  png.data = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  return PNG.sync.write(png);
}
async function extractTiff(buf, onProgress) {
  let pages;
  try { pages = tiffPages(buf); } catch { pages = null; }
  if (!pages || !pages.ifds.length) { const r = await ocrImage(buf); return { text: r.text.trim(), method: "ocr", pages: 1, ocrPages: 1, confidence: r.confidence }; }
  const parts = []; const confs = []; let note = "";
  for (let i = 0; i < pages.ifds.length; i++) {
    if (i >= MAX_OCR_PAGES) { note = `Only the first ${MAX_OCR_PAGES} pages were read.`; break; }
    if (onProgress) onProgress({ page: i + 1, pages: pages.ifds.length });
    let png; try { png = tiffPagePng(pages.UTIF, buf, pages.ifds[i]); } catch { parts.push(""); continue; }
    const r = await ocrImage(png); parts.push(r.text.trim()); confs.push(r.confidence);
  }
  return { text: parts.join("\n\n"), pageTexts: parts.length > 1 ? parts : undefined, method: "ocr", pages: pages.ifds.length, ocrPages: confs.length, confidence: confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : null, note };
}

// ── Office files: the text is XML inside a zip ──
function xmlText(xml, paraTag) {
  return xml
    .replace(new RegExp(`</${paraTag}>`, "g"), "\n")
    .replace(/<w:tab(?:\s[^>]*)?\/>|<text:tab(?:\s[^>]*)?\/>|<\/table:table-cell>/g, "\t")
    .replace(/<w:br(?:\s[^>]*)?\/>|<text:line-break\/>|<\/text:h>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
}
function extractZipXml(buf, ext) {
  const AdmZip = require("adm-zip");
  const zip = new AdmZip(buf);
  const read = (n) => { const e = zip.getEntry(n); return e ? zip.readAsText(e) : ""; };
  if (ext === "docx") {
    const names = zip.getEntries().map((e) => e.entryName).filter((n) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n)).sort((a, b) => (a === "word/document.xml" ? -1 : b === "word/document.xml" ? 1 : a.localeCompare(b)));
    return names.map((n) => xmlText(read(n), "w:p")).filter(Boolean).join("\n\n");
  }
  if (ext === "xlsx") {
    // A blank cell or row that only has formatting is written <c … /> with no closing tag. Reading on to
    // the next closing tag swallowed the cell after it and gave its internal number instead of its words.
    // Text in several styles is split into runs; they're joined with nothing between, as Excel shows them.
    const plain = (x) => xmlText(x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ""), "x-none");
    const shared = [...read("xl/sharedStrings.xml").matchAll(/<si\s*\/>|<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1] || ""));
    const sheets = zip.getEntries().map((e) => e.entryName).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
    const out = [];
    for (const n of sheets) {
      for (const row of read(n).matchAll(/<row\b(?:[^>]*[^/>])?>([\s\S]*?)<\/row>/g)) {
        const cells = [];
        for (const c of row[1].matchAll(/<c((?:\s[^>]*[^/>])?)>([\s\S]*?)<\/c>/g)) {
          const shared_ = /t="s"/.test(c[1]); const inline = /t="inlineStr"/.test(c[1]);
          const v = (c[2].match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          if (inline) cells.push(plain(c[2])); else if (v != null) cells.push(shared_ ? (shared[+v] || "") : v);
        }
        if (cells.length) out.push(cells.join("\t"));
      }
    }
    return out.join("\n");
  }
  if (ext === "odt" || ext === "ods" || ext === "odp") return xmlText(read("content.xml"), ext === "ods" ? "table:table-row" : "text:p");
  if (ext === "pptx") {
    const slides = zip.getEntries().map((e) => e.entryName).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
    return slides.map((n) => xmlText(read(n), "a:p")).filter(Boolean).join("\n\n");
  }
  return "";
}

// RTF: drop the font/colour/style tables and pictures, keep the words.
const RTF_SKIP = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "footer", "listtable", "listoverridetable", "themedata", "colorschememapping", "latentstyles", "datastore", "xmlnstbl", "rsidtbl", "generator"]);
const CP1252 = new TextDecoder("windows-1252");
function rtfText(s) {
  let out = ""; let i = 0; const stack = []; let skip = 0;
  let uc = 1; let drop = 0; // \uN is followed by uc stand-in characters for old programs, which are left out
  while (i < s.length) {
    const ch = s[i];
    if (ch === "{") { stack.push([skip, uc]); drop = 0; i++; const m = /^\\(\*\\)?([a-z]+)/i.exec(s.slice(i, i + 40)); if (m && (m[1] || RTF_SKIP.has(m[2]))) skip++; continue; }
    if (ch === "}") { [skip, uc] = stack.length ? stack.pop() : [0, 1]; drop = 0; i++; continue; }
    if (ch === "\\") {
      const hex = /^\\'([0-9a-f]{2})/i.exec(s.slice(i, i + 4));
      if (hex) { if (drop) drop--; else if (!skip) out += CP1252.decode(Buffer.from(hex[1], "hex")); i += 4; continue; } // Windows characters: \'92 is a curly apostrophe
      const w = /^\\([a-z]+)(-?\d+)? ?/i.exec(s.slice(i, i + 40));
      if (w && w[1] === "uc") { uc = Number(w[2]) || 0; i += w[0].length; continue; }
      if (w && w[1] === "u" && w[2]) { if (!skip) out += String.fromCharCode((Number(w[2]) + 65536) % 65536); drop = uc; i += w[0].length; continue; }
      if (w) { if (!skip && (w[1] === "par" || w[1] === "line")) out += "\n"; else if (!skip && w[1] === "tab") out += "\t"; i += w[0].length; continue; }
      if (!skip && /[\\{}]/.test(s[i + 1] || "")) out += s[i + 1];
      i += 2; continue;
    }
    if (ch !== "\r" && ch !== "\n") { if (drop) drop--; else if (!skip) out += ch; }
    i++;
  }
  return out.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString("utf16le");
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString("utf8");
  const s = buf.toString("utf8");
  return s.includes("�") ? buf.toString("latin1") : s;
}

/** Read the words out of one file. Never throws: problems come back as { method: "none", error }. */
async function extractFile(file, ext, onProgress) {
  ext = String(ext || path.extname(file)).toLowerCase().replace(/^\./, "");
  try {
    const st = fs.statSync(file);
    if (st.size > MAX_BYTES) return { text: "", method: "none", note: "File is too large to read (over 200 MB)." };
    const buf = fs.readFileSync(file);
    if (ext === "pdf") return await extractPdf(buf, onProgress);
    if (ext === "tif" || ext === "tiff") return await extractTiff(buf, onProgress);
    if (IMAGE_EXT.has(ext)) {
      if (onProgress) onProgress({ page: 1, pages: 1 });
      const r = await ocrImage(buf);
      return { text: r.text.trim(), method: "ocr", pages: 1, ocrPages: 1, confidence: r.confidence, note: "" };
    }
    if (["docx", "xlsx", "pptx", "odt", "ods", "odp"].includes(ext)) return { text: extractZipXml(buf, ext), method: "text", pages: null };
    if (ext === "rtf") return { text: rtfText(buf.toString("latin1")), method: "text", pages: null };
    if (PLAIN_EXT.has(ext)) return { text: decodeText(buf).slice(0, 5_000_000), method: "text", pages: null };
    return { text: "", method: "none", note: "Hestia can't read text from this kind of file." };
  } catch (err) {
    return { text: "", method: "none", error: String((err && err.message) || err).slice(0, 300) };
  }
}

function canRead(ext) {
  ext = String(ext || "").toLowerCase();
  return ext === "pdf" || IMAGE_EXT.has(ext) || PLAIN_EXT.has(ext) || ["docx", "xlsx", "pptx", "odt", "ods", "odp", "rtf"].includes(ext);
}

module.exports = { extractFile, canRead, closeOcr, setCacheDir, setLanguages, imageToPng, xmlText, rtfText, tiffPages, tiffPagePng, LANGUAGES };
