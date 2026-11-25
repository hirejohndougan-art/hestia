// electron/docindex/pagesworker.js — runs the PDF page tools and checksums off the main thread.
//
// pdf-lib is plain JavaScript: rotating, splitting or combining a 200-page scan kept the main
// process busy for seconds, and while it ran Hestia couldn't save, answer the window or the
// Claude connector. pages.js runs here, in a worker thread, one job per worker (0.9.114).
//
// Message in:  { fn, args }    fn is one of RUNNABLE
// Message out: { ok: true, result } or { ok: false, error }
"use strict";
const { parentPort, workerData } = require("worker_threads");
const pages = require("./pages");

const RUNNABLE = new Set(["pageCount", "editPages", "splitPdf", "mergePdfs", "separatorSheet", "checksum", "checksums"]);

async function run({ fn, args }) {
  if (!RUNNABLE.has(fn)) throw new Error("Unknown page tool: " + fn);
  const a = Array.isArray(args) ? args.slice() : [];
  // splitPdf names its new files with a function; across the thread it gets the list instead
  if (fn === "splitPdf") { const dests = a[2] || []; a[2] = (k) => { if (!dests[k]) throw new Error("No file name for part " + (k + 1)); return dests[k]; }; }
  return pages[fn](...a);
}

run(workerData || {}).then(
  (result) => parentPort.postMessage({ ok: true, result }),
  (err) => parentPort.postMessage({ ok: false, error: String((err && err.message) || err) })
);
