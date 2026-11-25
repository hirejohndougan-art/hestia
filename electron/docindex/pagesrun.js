// electron/docindex/pagesrun.js — call a page tool (pages.js) in a worker thread.
//
//   run("mergePdfs", [srcs, dest])  → Promise of what pages.mergePdfs returns
//
// Lives in docindex/ (unpacked from the app archive) so the worker file's path is a real file.
// If a worker can't start, the tool runs here instead, so nothing stops working.
"use strict";
const path = require("path");
const { Worker } = require("worker_threads");
const pages = require("./pages");

const WORKER = path.join(__dirname, "pagesworker.js");
let workersOk = true;

function inline(fn, args) {
  const a = Array.isArray(args) ? args.slice() : [];
  if (fn === "splitPdf") { const dests = a[2] || []; a[2] = (k) => dests[k]; }
  return Promise.resolve().then(() => pages[fn](...a));
}

function run(fn, args) {
  if (!workersOk) return inline(fn, args);
  return new Promise((resolve, reject) => {
    let w, settled = false;
    try { w = new Worker(WORKER, { workerData: { fn, args } }); }
    catch (err) { workersOk = false; console.error("Page tools: no worker thread, running in the main process:", err); inline(fn, args).then(resolve, reject); return; }
    w.once("message", (m) => { settled = true; if (m && m.ok) resolve(m.result); else reject(new Error((m && m.error) || "The page tool failed.")); w.terminate().catch(() => {}); });
    w.once("error", (err) => { if (!settled) { settled = true; reject(err); } });
    w.once("exit", (code) => { if (!settled) { settled = true; reject(new Error("The page tool stopped unexpectedly (" + code + ").")); } });
  });
}

module.exports = { run };
