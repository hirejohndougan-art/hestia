// dev/tests/doctext.js — document text (reading, OCR, search, suggestions) and the
// scan folder, on the desktop side. Runs in plain Node (also passes with
// ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron, the app's own runtime),
// and finally through the real electron/main.js with a stubbed `electron`.
const fs = require("fs"); const path = require("path"); const os = require("os"); const Module = require("module");
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const root = path.resolve(__dirname, "../..");
const { findDates, findNames, suggest, tokens, matchRule, ruleError } = require(path.join(root, "electron/docindex/suggest.js"));
const { extractFile, closeOcr, setCacheDir, canRead, setLanguages, LANGUAGES } = require(path.join(root, "electron/docindex/extract.js"));
const { createIndex } = require(path.join(root, "electron/docindex/index.js"));
const { createIntake } = require(path.join(root, "electron/docindex/intake.js"));
const pages = require(path.join(root, "electron/docindex/pages.js"));
const { PDFDocument, degrees } = require(path.join(root, "node_modules/pdf-lib"));
const AdmZip = require(path.join(root, "node_modules/adm-zip"));
const { PNG } = require(path.join(root, "node_modules/pngjs"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hdoc-"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(100); } return false; };

// ── test files ──
// A scanned page: dev/tests/fixtures/scan.png (three lines of printed text, slightly crooked, grayscale).
const scanFixture = () => fs.readFileSync(path.join(__dirname, "fixtures/scan.png"));
function docx(paras) {
  const z = new AdmZip();
  z.addFile("word/document.xml", Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${paras.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`));
  z.addFile("word/footer1.xml", Buffer.from(`<w:ftr xmlns:w="x"><w:p><w:r><w:t>Footer note</w:t></w:r></w:p></w:ftr>`));
  return z.toBuffer();
}
function xlsx() {
  const z = new AdmZip();
  z.addFile("xl/sharedStrings.xml", Buffer.from(`<sst><si><t>Donor</t></si><si><t>Amount</t></si><si><t>Ann Van Dyke</t></si></sst>`));
  z.addFile("xl/worksheets/sheet1.xml", Buffer.from(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>250</v></c></row></sheetData></worksheet>`));
  return z.toBuffer();
}
// Smallest valid text PDF (one page, Helvetica), xref offsets computed.
function textPdf(lines) {
  const content = "BT /F1 18 Tf 72 720 Td " + lines.map((l, i) => (i ? "0 -26 Td " : "") + `(${l.replace(/[()\\]/g, "\\$&")}) Tj `).join("") + "ET";
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
// A "scanned" PDF: one page that is only a picture (RGB, Flate-compressed).
function imagePdf(pngBuf) {
  const img = PNG.sync.read(pngBuf); const rgb = Buffer.alloc(img.width * img.height * 3);
  for (let i = 0; i < img.width * img.height; i++) { rgb[i * 3] = img.data[i * 4]; rgb[i * 3 + 1] = img.data[i * 4 + 1]; rgb[i * 3 + 2] = img.data[i * 4 + 2]; }
  const data = require("zlib").deflateSync(rgb); const content = `q ${img.width} 0 0 ${img.height} 0 0 cm /Im1 Do Q`;
  const parts = [Buffer.from("%PDF-1.4\n", "latin1")]; const offs = []; let len = parts[0].length;
  const push = (b) => { parts.push(b); len += b.length; };
  const obj = (n, head, stream) => { offs[n] = len; push(Buffer.from(`${n} 0 obj\n${head}\n`, "latin1")); if (stream) { push(Buffer.from("stream\n", "latin1")); push(stream); push(Buffer.from("\nendstream\n", "latin1")); } push(Buffer.from("endobj\n", "latin1")); };
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>"); obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${img.width} ${img.height}] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>`);
  obj(4, `<< /Length ${content.length} >>`, Buffer.from(content, "latin1"));
  obj(5, `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>`, data);
  const x = len; push(Buffer.from(`xref\n0 6\n0000000000 65535 f \n` + [1, 2, 3, 4, 5].map((n) => String(offs[n]).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, "latin1"));
  return Buffer.concat(parts);
}

(async () => {
  // ── 1. dates and names ──
  const now = new Date("2026-11-15T12:00:00");
  ok(findDates("Galveston, March 4, 1921. Received", now)[0]?.iso === "1921-03-04", "\"March 4, 1921\"");
  ok(findDates("on the 4th of March, 1921", now)[0]?.iso === "1921-03-04", "\"4th of March, 1921\"");
  ok(findDates("Sept. 30 1899", now)[0]?.iso === "1899-09-30", "\"Sept. 30 1899\"");
  ok(findDates("dated 3/4/1921", now)[0]?.iso === "1921-03-04", "3/4/1921 is month first (US)");
  ok(findDates("2026-10-09 minutes", now)[0]?.iso === "2026-10-09", "2026-10-09");
  ok(findDates("Feb 30, 1921 and 13/45/2020 and March 4, 2090", now).length === 0, "impossible dates and far-future years are ignored");
  const ds = findDates("Paid 1/2/2024. Letter of June 5, 1950.", now); ok(ds.length === 2 && ds[0].iso === "2024-01-02", "dates come back in reading order");
  const names = [{ id: "c1", name: "Ann Van Dyke", alt: ["Van Dyke, Ann"] }, { id: "c2", name: "Bob Lee" }, { id: "c3", name: "Galveston County Clerk" }, { id: "c4", name: "Al" }];
  const fn = findNames("Received from VAN DYKE, ANN for the Galveston  County Clerk. Bob Leeds signed.", names);
  ok(fn.map((x) => x.id).join() === "c1,c3", "contacts found by full name, either order, any case and spacing; not inside other words; single names skipped: " + JSON.stringify(fn));
  ok(tokens("The Benson's deed, 1921!").join(",") === "benson,deed", "words for learning: lower case, no numbers or common words");

  // ── 2. suggestions learn from filed documents, and need two of each ──
  const filed = [
    { text: "Galveston County Clerk. Warranty deed recorded. Grantor Benson, grantee. Volume 12 page 40.", tags: ["deeds", "land"], folderId: "f-deeds", docType: "Deed", correspondent: "Galveston County Clerk" },
    { text: "Galveston County Clerk. Warranty deed recorded for lot 4, block 2. Grantor and grantee.", tags: ["deeds"], folderId: "f-deeds", docType: "Deed", correspondent: "Galveston County Clerk" },
    { text: "Minutes of the board meeting. Motion carried. Treasurer report accepted. Adjourned.", tags: ["board"], folderId: "f-min", docType: "Minutes", correspondent: "" },
    { text: "Minutes of the regular board meeting. Motion to approve the budget carried. Adjourned.", tags: ["board"], folderId: "f-min", docType: "Minutes", correspondent: "" },
    { text: "Invoice from Bayou Printing for newsletters.", tags: ["invoice"], folderId: "f-inv", docType: "Invoice", correspondent: "Bayou Printing" },
  ];
  const sg = suggest({ text: "WARRANTY DEED. Grantor: Hans Benson. Recorded by the county clerk, March 4, 1921, volume 14.", filed, names, now });
  ok(sg.docType?.value === "Deed" && sg.folderId?.value === "f-deeds", "a new deed is suggested Type Deed in the deeds folder: " + JSON.stringify([sg.docType, sg.folderId]));
  ok(sg.tags.map((t) => t.value).includes("deeds") && !sg.tags.map((t) => t.value).includes("land"), "tag with two filed examples suggested, tag with one not: " + JSON.stringify(sg.tags));
  ok(sg.correspondent?.value === "Galveston County Clerk" && sg.date?.iso === "1921-03-04", "correspondent and date suggested");
  const sg2 = suggest({ text: "Bayou Printing invoice for postcards. Amount due.", filed, names, now });
  ok(sg2.correspondent?.value === "Bayou Printing" && sg2.correspondent.named && !sg2.docType, "a known sender named in the text is suggested even with one example; a type with one example isn't");
  const sg3 = suggest({ text: "Minutes of the annual board meeting. Motion carried.", filed, names, now, current: { docType: "Minutes", tags: ["board"], folderId: "f-min" } });
  ok(!sg3.docType && !sg3.folderId && !sg3.tags.length, "values the document already has are not suggested again");
  ok(!suggest({ text: "Warranty deed recorded.", filed: filed.slice(0, 1), names, now }).docType, "nothing is learned from a single filed document");
  ok(JSON.stringify(suggest({ text: "", filed, names, now })) === JSON.stringify({ date: null, contacts: [], correspondent: null, docType: null, folderId: null, tags: [] }), "empty text, no suggestions");

  // ── 3. reading files ──
  setCacheDir(path.join(tmp, "ocr-cache"));
  const files = path.join(tmp, "in"); fs.mkdirSync(files);
  const W = (n, b) => { fs.writeFileSync(path.join(files, n), b); return path.join(files, n); };
  const scanPng = scanFixture();
  let r = await extractFile(W("a.docx", docx(["Board minutes", "Motion &amp; second"])), "docx");
  ok(r.method === "text" && /Board minutes\nMotion & second/.test(r.text) && /Footer note/.test(r.text), "Word file: body and footer, entities decoded");
  r = await extractFile(W("b.xlsx", xlsx()), "xlsx"); ok(/Donor\tAmount\nAnn Van Dyke\t250/.test(r.text), "Excel file: rows and cells: " + JSON.stringify(r.text));
  r = await extractFile(W("c.rtf", Buffer.from("{\\rtf1\\ansi{\\fonttbl\\f0 Arial;}\\f0 Caf\\'e9 receipt\\par Second line}", "latin1")), "rtf"); ok(/Café receipt\nSecond line/.test(r.text), "RTF: text and accents: " + JSON.stringify(r.text));
  r = await extractFile(W("d.txt", Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Unicode note ✓", "utf16le")])), "txt"); ok(r.text === "Unicode note ✓", "UTF-16 text file");
  r = await extractFile(W("e.pdf", textPdf(["Minutes of the Board, October 9, 2026", "Magnolia Cemetery survey approved"])), "pdf");
  ok(r.method === "text" && /Magnolia Cemetery survey approved/.test(r.text) && r.pages === 1, "PDF with text: read without OCR: " + JSON.stringify(r).slice(0, 160));
  r = await extractFile(W("f.png", scanPng), "png");
  ok(r.method === "ocr" && /Galveston County Clerk/.test(r.text) && /Santa Fe Railroad depot/.test(r.text) && r.confidence > 70, "picture: OCR reads it: " + JSON.stringify([r.text, r.confidence, r.error]));
  r = await extractFile(W("g.pdf", imagePdf(scanPng)), "pdf");
  ok(r.method === "ocr" && /Warranty deed, March 4, 1921/.test(r.text) && r.ocrPages === 1, "scanned PDF: the page picture is read with OCR: " + JSON.stringify([r.method, r.text, r.error]));
  r = await extractFile(W("h.pdf", Buffer.from("%PDF-1.4 broken")), "pdf"); ok(r.method === "none" && r.error, "a damaged PDF is reported, not thrown: " + r.error);
  r = await extractFile(W("i.exe", Buffer.from("MZ")), "exe"); ok(r.method === "none" && /can't read text/.test(r.note) && !canRead("exe") && canRead("JPG"), "unsupported files say so");
  await closeOcr();

  // ── 4. the index: background reading, state, search, removal, moving ──
  let docsDir = path.join(tmp, "docs"); fs.mkdirSync(docsDir);
  const statuses = [];
  const idx = createIndex({ docsRoot: () => docsDir, cacheDir: path.join(tmp, "ocr-cache"), onStatus: (s) => statuses.push(s) });
  fs.writeFileSync(path.join(docsDir, "d1.pdf"), textPdf(["Benson warranty deed recorded", "Café on Bayou Road"]));
  fs.writeFileSync(path.join(docsDir, "d2.docx"), docx(["Treasurer report", "Benson donation of land"]));
  fs.writeFileSync(path.join(docsDir, "d3.png"), scanPng);
  fs.writeFileSync(path.join(docsDir, "d4.zip"), "zip");
  const n = idx.enqueue([{ storedName: "d1.pdf", ext: "pdf", name: "Deed.pdf" }, { storedName: "d2.docx", ext: "docx" }, { storedName: "d3.png", ext: "png" }, { storedName: "d4.zip", ext: "zip" }, { storedName: "../evil.pdf", ext: "pdf" }]);
  ok(n === 4, "four readable files queued (zip skipped; a path with ../ is reduced to its file name): " + n);
  const sum0 = idx.summary(["d1.pdf", "d2.docx", "d3.png", "d4.zip"]);
  ok(["reading", "waiting"].includes(sum0["d1.pdf"].state) && sum0["d4.zip"].state === "unsupported", "states while working: " + JSON.stringify(sum0));
  ok(await until(() => !idx.status().busy), "background reading finishes");
  const sum = idx.summary(["d1.pdf", "d2.docx", "d3.png", "d9.pdf"]);
  ok(sum["d1.pdf"].state === "read" && sum["d1.pdf"].method === "text" && sum["d3.png"].method === "ocr" && sum["d9.pdf"].state === "unread", "states after: " + JSON.stringify(sum));
  ok(statuses.some((s) => s.current && s.current.name === "Deed.pdf") && statuses[statuses.length - 1].busy === false, "progress was reported with the file name");
  ok(fs.existsSync(path.join(docsDir, ".hestia-text", "d1.pdf.json")), "words kept beside the documents in .hestia-text");
  let hits = idx.search("benson");
  ok(hits.length === 2 && hits.every((h) => /Benson/.test(h.snippet)), "search finds a word in two documents, with snippets: " + JSON.stringify(hits));
  ok(idx.search("benson treasurer").map((h) => h.storedName).join() === "d2.docx", "every word must appear");
  ok(idx.search("\"warranty deed recorded\"").length === 1 && idx.search("\"deed warranty\"").length === 0 && idx.search("\"warranty deed\"").length === 2, "quoted phrases (one from a text PDF, one from a scan)");
  ok(idx.search("CAFE bayou").length === 1, "accents and capitals ignored");
  ok(idx.search("santa fe railroad")[0]?.storedName === "d3.png", "words read from a picture are searchable");
  ok(idx.search("benson", { within: ["d2.docx"] }).length === 1, "search can be limited to some documents");
  ok(idx.enqueue([{ storedName: "d1.pdf", ext: "pdf" }]) === 0 && idx.enqueue([{ storedName: "d1.pdf", ext: "pdf" }], { force: true }) === 1, "already-read files are skipped unless asked to read again");
  await until(() => !idx.status().busy);
  const sgI = idx.suggestFor({ storedName: "d1.pdf", filed: [], names: [{ id: "c9", name: "Bayou Road" }] });
  ok(sgI.ok && sgI.suggestions.contacts[0]?.id === "c9", "suggestions use the stored words");
  ok(idx.suggestFor({ storedName: "d9.pdf" }).none, "no suggestions for an unread file");
  idx.remove(["d2.docx"]);
  ok(!fs.existsSync(path.join(docsDir, ".hestia-text", "d2.docx.json")) && idx.search("treasurer").length === 0, "removing a document removes its words");
  const newDir = path.join(tmp, "docs2"); fs.mkdirSync(newDir);
  for (const f of fs.readdirSync(docsDir)) if (fs.statSync(path.join(docsDir, f)).isFile()) fs.renameSync(path.join(docsDir, f), path.join(newDir, f));
  idx.moveTo(docsDir, newDir); docsDir = newDir;
  ok(idx.search("benson").length === 1 && fs.existsSync(path.join(newDir, ".hestia-text", "d1.pdf.json")), "moving the documents folder carries the words across");
  await idx.stop();

  // ── 5. the scan folder ──
  const scanDir = path.join(tmp, "scans"); fs.mkdirSync(scanDir);
  const appData = path.join(tmp, "appdata"); fs.mkdirSync(appData);
  const store = path.join(tmp, "store");
  const told = []; let allowed = true;
  const intake = createIntake({ dataDir: appData, docsRoot: () => store, humanSize: (b) => b + " B", onNew: (d) => told.push(d), canRun: () => allowed, intervalMs: 999999, settleMs: 1000 });
  ok(intake.scan().length === 0 && !intake.info().enabled, "does nothing until a folder is chosen");
  intake.setConfig({ dir: scanDir, enabled: true });
  fs.writeFileSync(path.join(scanDir, "Scan 001.pdf"), "pdf one"); fs.writeFileSync(path.join(scanDir, "~$lock.docx"), "x"); fs.writeFileSync(path.join(scanDir, "half.pdf.part"), "x"); fs.writeFileSync(path.join(scanDir, "empty.pdf"), "");
  fs.mkdirSync(path.join(scanDir, "Imported")); fs.writeFileSync(path.join(scanDir, "Imported", "Scan 001.pdf"), "older");
  const t0 = Date.now() + 5000;
  ok(intake.scan({ now: t0 }).length === 0, "a file is not taken the first time it is seen (it may still be being written)");
  fs.appendFileSync(path.join(scanDir, "Scan 001.pdf"), " more"); // still being written
  ok(intake.scan({ now: t0 + 20000 }).length === 0, "a file that changed since the last look waits again");
  const got = intake.scan({ now: t0 + 40000 });
  ok(got.length === 1 && got[0].name === "Scan 001.pdf" && got[0].inbox === true && got[0].source === "scan folder", "a settled file is taken in, marked for the Inbox: " + JSON.stringify(got));
  ok(fs.readFileSync(path.join(store, got[0].storedName), "utf8") === "pdf one more", "copied into the documents folder");
  ok(!fs.existsSync(path.join(scanDir, "Scan 001.pdf")) && fs.readFileSync(path.join(scanDir, "Imported", "Scan 001 (2).pdf"), "utf8") === "pdf one more" && fs.readFileSync(path.join(scanDir, "Imported", "Scan 001.pdf"), "utf8") === "older", "original moved to Imported without overwriting an earlier file of the same name");
  ok(fs.existsSync(path.join(scanDir, "~$lock.docx")) && fs.existsSync(path.join(scanDir, "half.pdf.part")) && fs.existsSync(path.join(scanDir, "empty.pdf")), "Office lock files, partial downloads and empty files are left alone");
  ok(told.length === 1 && intake.info().pending === 1, "the app is told, and the document waits until the app takes it");
  const taken = intake.take(); ok(taken.length === 1 && intake.take().length === 0 && intake.info().pending === 0, "taking clears the waiting list");
  allowed = false; fs.writeFileSync(path.join(scanDir, "Scan 002.pdf"), "two"); intake.scan({ now: t0 + 60000 }); intake.scan({ now: t0 + 80000 });
  ok(fs.existsSync(path.join(scanDir, "Scan 002.pdf")), "a read-only computer leaves the scan folder alone");
  allowed = true; intake.setConfig({ enabled: false }); intake.scan({ now: t0 + 100000 }); intake.scan({ now: t0 + 120000 });
  ok(fs.existsSync(path.join(scanDir, "Scan 002.pdf")) && intake.info().dir === scanDir, "turned off: nothing taken, folder remembered");
  fs.rmSync(scanDir, { recursive: true }); intake.setConfig({ enabled: true }); intake.scan({ now: t0 + 140000 });
  ok(/can't be found/.test(intake.info().lastError) && intake.info().exists === false, "a missing folder (unplugged drive) is reported");
  intake.stop();

  // ── 7. page tools, separator sheets, duplicates ──
  const P = (n) => path.join(tmp, "pg-" + n);
  async function textPdfN(texts) { const { StandardFonts } = require(path.join(root, "node_modules/pdf-lib")); const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); for (const t of texts) { const pg = d.addPage([612, 792]); pg.drawText(t, { x: 72, y: 700, size: 18, font: f }); } return Buffer.from(await d.save()); }
  async function scanPdf(pngs) { const d = await PDFDocument.create(); for (const b of pngs) { const im = await d.embedPng(b); const pg = d.addPage([im.width, im.height]); pg.drawImage(im, { x: 0, y: 0, width: im.width, height: im.height }); } return Buffer.from(await d.save()); }
  fs.writeFileSync(P("three.pdf"), await textPdfN(["Page one of the minutes", "Page two of the minutes", "Page three of the minutes"]));
  let e = await pages.editPages(P("three.pdf"), P("edited.pdf"), { rotate: { 0: 90, 2: -90 }, remove: [1] });
  const ed = await PDFDocument.load(fs.readFileSync(P("edited.pdf")));
  ok(e.pages === 2 && ed.getPageCount() === 2 && ed.getPage(0).getRotation().angle === 90 && ed.getPage(1).getRotation().angle === 270, "pages turned (right and left) and one left out");
  ok(fs.readFileSync(P("three.pdf")).length > 0 && (await pages.pageCount(P("three.pdf"))) === 3, "the original file is not changed");
  let threw = ""; try { await pages.editPages(P("three.pdf"), P("x.pdf"), { remove: [0, 1, 2] }); } catch (err) { threw = err.message; } ok(/At least one page/.test(threw), "can't leave out every page");
  threw = ""; try { await pages.editPages(P("three.pdf"), P("x.pdf"), { rotate: { 0: 45 } }); } catch (err) { threw = err.message; } ok(/quarter turns/.test(threw), "only quarter turns");
  const parts = await pages.splitPdf(P("three.pdf"), [[0], [1, 2]], (k) => P("part" + k + ".pdf"));
  ok(parts.length === 2 && (await pages.pageCount(P("part0.pdf"))) === 1 && (await pages.pageCount(P("part1.pdf"))) === 2, "split into 1 + 2 pages");
  threw = ""; try { await pages.splitPdf(P("three.pdf"), [[0, 1, 2]], (k) => P("p" + k)); } catch (err) { threw = err.message; } ok(/more than one part/.test(threw), "a split needs two parts");
  const m = await pages.mergePdfs([P("part1.pdf"), P("part0.pdf")], P("merged.pdf"));
  ok(m.pages === 3 && (await extractFile(P("merged.pdf"), "pdf")).text.indexOf("Page two") < (await extractFile(P("merged.pdf"), "pdf")).text.indexOf("Page one"), "combined in the order given");
  fs.writeFileSync(P("bad.pdf"), "not a pdf"); threw = ""; try { await pages.pageCount(P("bad.pdf")); } catch (err) { threw = err.message; } ok(/couldn't be opened/.test(threw), "a damaged PDF gives a plain message");
  await pages.separatorSheet(P("sheet.pdf"));
  ok((await pages.pageCount(P("sheet.pdf"))) === 1 && pages.SEPARATOR_WORDS.test((await extractFile(P("sheet.pdf"), "pdf")).text), "the separator sheet is a one-page PDF Hestia recognizes");
  ok(JSON.stringify(pages.findSeparators(["a", "HESTIA SEPARATOR", "b", "c", "hestia  separator", "d"])) === JSON.stringify({ separators: [1, 4], groups: [[0], [2, 3], [5]] }), "separator pages divide the pages into groups");
  ok(JSON.stringify(pages.findSeparators(["HESTIA SEPARATOR", "a", "b"]).groups) === "[[1,2]]", "a separator first in the stack makes no empty part");
  // a real batch scan: letter, separator sheet, letter — all pictures, read with OCR
  const sepPng = fs.readFileSync(path.join(__dirname, "fixtures/separator-scan.png"));
  let docsDir2 = path.join(tmp, "docs3"); fs.mkdirSync(docsDir2);
  fs.writeFileSync(path.join(docsDir2, "batch.pdf"), await scanPdf([scanPng, sepPng, scanPng]));
  const idx2 = createIndex({ docsRoot: () => docsDir2, cacheDir: path.join(tmp, "ocr-cache"), onStatus: () => {} });
  idx2.enqueue([{ storedName: "batch.pdf" }]); await until(() => !idx2.status().busy, 120000);
  const sp = idx2.separatorsFor("batch.pdf");
  ok(JSON.stringify(sp) === JSON.stringify({ separators: [1], groups: [[0], [2]] }), "in a scanned batch the separator sheet is found by OCR: " + JSON.stringify(sp));
  idx2.saveThumb("batch.pdf", "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64"));
  ok(/^data:image\/jpeg;base64,/.test(idx2.thumbs(["batch.pdf"])["batch.pdf"] || ""), "thumbnails are kept and returned");
  threw = ""; try { idx2.saveThumb("batch.pdf", "data:text/html;base64,PGI+"); } catch (err) { threw = err.message; } ok(/JPEG/.test(threw), "only JPEG thumbnails are accepted");
  idx2.remove(["batch.pdf"]); ok(!fs.existsSync(path.join(docsDir2, ".hestia-thumbs", "batch.pdf.jpg")), "removing a document removes its thumbnail");
  await idx2.stop();
  // checksums
  fs.writeFileSync(path.join(docsDir2, "a.txt"), "same"); fs.writeFileSync(path.join(docsDir2, "b.txt"), "same"); fs.writeFileSync(path.join(docsDir2, "c.txt"), "other");
  let cs = pages.checksums(docsDir2);
  ok(cs["a.txt"] === cs["b.txt"] && cs["a.txt"] !== cs["c.txt"] && fs.existsSync(path.join(docsDir2, ".hestia-text", "_checksums.json")), "identical files have the same fingerprint; fingerprints are cached");
  fs.writeFileSync(path.join(docsDir2, "b.txt"), "changed now"); fs.utimesSync(path.join(docsDir2, "b.txt"), new Date(), new Date(Date.now() + 5000));
  cs = pages.checksums(docsDir2); ok(cs["a.txt"] !== cs["b.txt"], "a changed file gets a new fingerprint");
  // scan folder skips a file that's already here
  const scan3 = path.join(tmp, "scans3"); fs.mkdirSync(scan3); const appData3 = path.join(tmp, "appdata3"); fs.mkdirSync(appData3);
  const intake3 = createIntake({ dataDir: appData3, docsRoot: () => docsDir2, humanSize: (b) => b + " B", intervalMs: 999999, settleMs: 1000, duplicateOf: (file) => { const sha = pages.checksum(file); const all = pages.checksums(docsDir2); return Object.keys(all).find((k) => all[k] === sha) || null; } });
  intake3.setConfig({ dir: scan3, enabled: true });
  fs.writeFileSync(path.join(scan3, "again.txt"), "same"); fs.writeFileSync(path.join(scan3, "new.txt"), "brand new");
  const t3 = Date.now() + 5000; intake3.scan({ now: t3 }); const got3 = intake3.scan({ now: t3 + 20000 });
  ok(got3.length === 1 && got3[0].name === "new.txt" && got3[0].checksum && intake3.info().skipped[0].name === "again.txt" && intake3.info().skipped[0].duplicateOf === "a.txt", "a file already in the Document Center isn't added again (and it's reported): " + JSON.stringify(intake3.info().skipped));
  ok(fs.existsSync(path.join(scan3, "Imported", "again.txt")) && !fs.existsSync(path.join(scan3, "again.txt")), "its original still moves to Imported");
  intake3.stop();

  // ── 5b. 0.9.111: matching rules, languages, multi-page TIFF ──
  ok(matchRule({ how: "phrase", words: "County Clerk" }, "Filed with the COUNTY clerk's office") && !matchRule({ how: "phrase", words: "County Clerk" }, "county and the clerk"), "a phrase rule matches the words together, any case");
  ok(matchRule({ how: "any", words: "deed abstract" }, "an abstract of title") && !matchRule({ how: "all", words: "deed abstract" }, "an abstract of title"), "any / all rules");
  ok(matchRule({ how: "any", words: "cafe" }, "Café Dickinson") && !matchRule({ how: "any", words: "dep" }, "depot"), "accents folded, whole words only");
  ok(matchRule({ how: "pattern", words: "invoice\\s*#\\d+" }, "Invoice #4471") && ruleError({ how: "pattern", words: "(" }) && !matchRule({ how: "pattern", words: "(" }, "("), "pattern rules; a broken pattern is reported, never a crash");
  {
    const filed = [1, 2, 3].map((i) => ({ text: "minutes of the board meeting quorum motion carried " + i, docType: "Minutes", tags: ["board"] }));
    const rules = [{ name: "Clerk deeds", how: "phrase", words: "county clerk", set: { docType: "Deed", tags: ["deeds"], correspondent: "Galveston County Clerk" } }];
    const r = suggest({ text: "Recorded by the County Clerk. Minutes of the board meeting quorum motion carried.", filed, names: [], current: {}, rules });
    ok(r.docType && r.docType.value === "Deed" && r.docType.rule === "Clerk deeds", "a rule's suggestion wins over the learned one, and says which rule: " + JSON.stringify(r.docType));
    ok(r.tags[0].value === "deeds" && r.tags[0].rule === "Clerk deeds" && r.correspondent.value === "Galveston County Clerk", "rule tags come first; rule From suggested");
    const r2 = suggest({ text: "Recorded by the County Clerk", filed: [], names: [], current: { docType: "Deed", tags: ["deeds"] }, rules });
    ok(!r2.docType && !(r2.tags || []).length, "nothing is suggested that the document already has");
  }
  ok(LANGUAGES.spa === "Spanish" && LANGUAGES.ces === "Czech", "other text reader languages offered");
  const tif = await extractFile(path.join(__dirname, "fixtures/two-page.tif"), ".tif");
  ok(tif.pages === 2 && tif.pageTexts.length === 2 && /railroad/i.test(tif.pageTexts[0]) && /separator/i.test(tif.pageTexts[1]), "a multi-page TIFF: every page is read: " + JSON.stringify({ pages: tif.pages, err: tif.error, p: (tif.pageTexts || []).map((t) => t.slice(0, 40)) }));
  ok(pages.findSeparators(tif.pageTexts).separators.join() === "1", "a separator sheet is found inside a TIFF too");
  setLanguages(["spa"]);
  const es = await extractFile(path.join(__dirname, "fixtures/spanish-scan.png"), ".png");
  ok(/Muñoz/.test(es.text) && /pagó/.test(es.text) && /año/.test(es.text), "with Spanish on, accents are read: " + JSON.stringify(es.text));
  setLanguages([]); await closeOcr();

  // ── 6. through the real electron/main.js ──
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), "hdocmain-")); const handlers = {}; let readyCb = null; let pickFiles = [];
  class BW { constructor() { this.webContents = { on() {}, send() {}, setWindowOpenHandler() {}, openDevTools() {}, toggleDevTools() {} }; } loadFile() {} loadURL() {} on() {} isDestroyed() { return false; } show() {} focus() {} static getAllWindows() { return []; } }
  const electron = {
    app: { getPath: () => ud, getVersion: () => "test", requestSingleInstanceLock: () => true, on() {}, quit() {}, whenReady: () => ({ then: (cb) => { readyCb = cb; } }), setLoginItemSettings() {} },
    ipcMain: { handle: (ch, fnc) => { handlers[ch] = fnc; }, on() {} },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: pickFiles }) }, Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({ popup() {} }) }, MenuItem: class {}, Tray: class {}, shell: { openPath() {}, openExternal() {} },
    nativeImage: { createFromPath: () => ({}), createEmpty: () => ({}) }, BrowserWindow: BW, globalShortcut: {},
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from("enc:" + s), decryptString: (b) => b.toString().slice(4) },
    Notification: class { static isSupported() { return false; } },
  };
  const origLoad = Module._load; Module._load = function (req, ...a) { return req === "electron" ? electron : origLoad.call(this, req, ...a); };
  const realErr = console.error; console.error = () => {};
  require(path.join(root, "electron/main.js")); readyCb && readyCb();
  const call = (ch, ...args) => handlers[ch]({}, ...args);
  pickFiles = [W("Benson letter.docx", docx(["Dear Mr. Benson", "Thank you for the photographs of the depot."]))];
  const add = await call("hestia:addDocument");
  ok(add.ok && add.documents.length === 1, "adding a document works as before");
  const sn = add.documents[0].storedName;
  ok(await until(async () => { const s = await call("hestia:docTextStatus", { storedNames: [sn] }); return s.files[sn].state === "read"; }), "an added document is read by itself");
  const sr = await call("hestia:docTextSearch", { query: "depot photographs" });
  ok(sr.ok && sr.hits.length === 1 && sr.hits[0].storedName === sn, "and found by the words inside it");
  ok((await call("hestia:docText", { storedName: sn })).text.includes("Dear Mr. Benson"), "its words can be shown");
  const sgM = await call("hestia:docSuggest", { storedName: sn, filed: [], names: [] });
  ok(sgM.ok && sgM.suggestions, "suggestions over IPC");
  await call("hestia:deleteDocument", [sn]);
  ok(!fs.existsSync(path.join(ud, "documents", ".hestia-text", sn + ".json")), "deleting a document deletes its words");
  ok((await call("hestia:intakeInfo")).ok && (await call("hestia:intakeInfo")).dir === "", "scan folder starts unset");
  pickFiles = [path.join(ud, "documents")];
  ok(/different folder/.test((await call("hestia:intakeChoose")).error), "the documents folder itself can't be the scan folder");
  const scan2 = path.join(tmp, "scans2"); fs.mkdirSync(scan2); pickFiles = [scan2];
  const ch = await call("hestia:intakeChoose"); ok(ch.ok && ch.enabled && ch.dir === scan2, "choosing a scan folder turns it on");
  fs.writeFileSync(path.join(scan2, "Scan 7.png"), scanPng);
  fs.utimesSync(path.join(scan2, "Scan 7.png"), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  const cn = await call("hestia:intakeCheckNow");
  ok(cn.ok && cn.taken === 1 && fs.existsSync(path.join(scan2, "Imported", "Scan 7.png")), "Check now brings a file in");
  const tk = await call("hestia:intakeTake"); ok(tk.documents.length === 1 && tk.documents[0].inbox, "and hands it to the app for the Inbox");
  ok(await until(async () => (await call("hestia:docTextSearch", { query: "railroad depot" })).hits.length === 1), "scanned files from the folder are read (OCR) and searchable");
  await call("hestia:intakeSet", { enabled: false });
  // page tools and duplicates through IPC
  pickFiles = [P("three.pdf")]; const a1 = await call("hestia:addDocument");
  pickFiles = [P("three.pdf")]; const a2 = await call("hestia:addDocument");
  ok(a1.documents[0].checksum && !a1.documents[0].duplicateOf && a2.documents[0].duplicateOf === a1.documents[0].storedName, "adding the same file twice is flagged as a duplicate of the first");
  const sn3 = a1.documents[0].storedName;
  const pi = await call("hestia:docPageInfo", { storedName: sn3 }); ok(pi.ok && pi.pages === 3, "page count over IPC");
  const by = await call("hestia:docBytes", { storedName: sn3 }); ok(by.ok && by.bytes.length === fs.statSync(P("three.pdf")).size, "the window can get the file's bytes for previews");
  ok(!(await call("hestia:docBytes", { storedName: "nope.pdf" })).ok, "missing file: plain error");
  const edI = await call("hestia:docEditPages", { storedName: sn3, name: "Minutes.pdf", rotate: { 0: 180 }, remove: [2] });
  ok(edI.ok && edI.pages === 2 && edI.file.storedName !== sn3 && edI.file.name === "Minutes.pdf" && fs.existsSync(path.join(ud, "documents", sn3)), "page changes make a new file; the old one stays (it becomes the older version)");
  const spI = await call("hestia:docSplit", { storedName: sn3, name: "Minutes.pdf", groups: [[0], [1, 2]] });
  ok(spI.ok && spI.files.length === 2 && spI.files[1].name === "Minutes (part 2 of 2).pdf" && spI.files.every((f) => f.checksum), "split over IPC, parts named in order");
  const mgI = await call("hestia:docMerge", { storedNames: spI.files.map((f) => f.storedName), name: "Back together" });
  ok(mgI.ok && mgI.file.name === "Back together.pdf" && (await call("hestia:docPageInfo", { storedName: mgI.file.storedName })).pages === 3, "combine over IPC");
  ok(!(await call("hestia:docSplit", { storedName: sn3, name: "x", groups: [[0, 1, 2]] })).ok, "a bad split returns an error, not a crash");
  await call("hestia:thumbSave", { storedName: sn3, dataUrl: "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64") });
  ok(Object.keys((await call("hestia:thumbGet", { storedNames: [sn3, "nope.pdf"] })).thumbs).join() === sn3, "thumbnails over IPC");
  await call("hestia:deleteDocument", [sn3]); ok(!fs.existsSync(path.join(ud, "documents", ".hestia-thumbs", sn3 + ".jpg")), "deleting a document deletes its thumbnail");
  const shI = await call("hestia:separatorSheet"); ok(shI.ok && fs.existsSync(shI.file), "Print a separator sheet makes the PDF");
  // 0.9.111 over IPC
  pickFiles = [W("Benson again.docx", docx(["Dear Mr. Benson", "More photographs of the depot."]))];
  const snX = (await call("hestia:addDocument")).documents[0].storedName;
  await until(async () => (await call("hestia:docTextStatus", { storedNames: [snX] })).files[snX].state === "read");
  const ls0 = await call("hestia:docTextSettings"); ok(ls0.ok && ls0.langs.join() === "eng" && ls0.available.deu === "German", "languages: English only at first");
  const ls1 = await call("hestia:docTextSetLanguages", { langs: ["deu", "eng", "xx", "deu"] });
  ok(ls1.langs.join() === "eng,deu" && (await call("hestia:docTextSettings")).langs.join() === "eng,deu", "choosing German is saved; unknown languages ignored");
  await call("hestia:docTextSetLanguages", { langs: [] });
  const rt = await call("hestia:docRuleTest", { rule: { how: "all", words: "depot benson" }, within: [snX, "nope.pdf"] });
  ok(rt.ok && rt.matches.join() === snX, "Test a rule on my documents: " + JSON.stringify(rt));
  ok((await call("hestia:docRuleTest", { rule: { how: "pattern", words: "(" }, within: [snX] })).matches.length === 0, "a broken pattern tests as no matches");
  const exDir = fs.mkdtempSync(path.join(os.tmpdir(), "hexp-")); pickFiles = [exDir];
  const csvIn = '"File",Name\r\n"{{file:' + snX + '}}",Benson letter\r\n"{{file:' + snX + '}}",Copy';
  const ex = await call("hestia:docExport", { files: [{ storedName: snX, relPath: "Letters/Benson: letter.docx" }, { storedName: snX, relPath: "Letters/Benson: letter.docx" }, { storedName: "nope.pdf", relPath: "x.pdf" }], texts: [{ storedName: snX, relPath: "Letters/Benson letter (text).txt" }], csv: csvIn });
  const exOut = ex.dir || "";
  ok(ex.ok && ex.copied === 2 && ex.failed.length === 1 && fs.existsSync(path.join(exOut, "Letters", "Benson_ letter.docx")) && fs.existsSync(path.join(exOut, "Letters", "Benson_ letter (2).docx")), "export copies files into folders, cleans unsafe names, never overwrites: " + JSON.stringify(ex));
  const exCsv = fs.readFileSync(path.join(exOut, "documents.csv"), "utf8");
  ok(exCsv.charCodeAt(0) === 0xfeff && exCsv.includes(path.join("Letters", "Benson_ letter.docx")) && !exCsv.includes("{{file:"), "documents.csv names where each copy really is (and opens right in Excel)");
  ok(/depot/.test(fs.readFileSync(path.join(exOut, "Letters", "Benson letter (text).txt"), "utf8")), "the words read can go along as .txt");
  pickFiles = []; const exC = await call("hestia:docExport", { files: [], csv: "" }); ok(exC.canceled, "cancelling the folder choice does nothing");
  console.error = realErr; Module._load = origLoad;

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("CRASH", e && e.stack ? e.stack.slice(0, 500) : e); process.exit(1); });
