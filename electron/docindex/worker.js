// electron/docindex/worker.js — background thread that reads documents one at a
// time, so OCR never freezes the window. Messages:
//   in : { type: "job", id, file, ext } | { type: "setup", cacheDir } | { type: "stop" }
//   out: { type: "progress", id, page, pages } | { type: "done", id, result }

"use strict";
const { parentPort } = require("worker_threads");
const { extractFile, closeOcr, setCacheDir, setLanguages } = require("./extract");

const queue = [];
let running = false;

async function pump() {
  if (running) return;
  running = true;
  while (queue.length) {
    const job = queue.shift();
    if (job.type === "langs") { await setLanguages(job.langs); continue; } // between files, never in the middle of one
    const result = await extractFile(job.file, job.ext, (p) => parentPort.postMessage({ type: "progress", id: job.id, ...p }));
    parentPort.postMessage({ type: "done", id: job.id, result });
  }
  running = false;
}

parentPort.on("message", async (msg) => {
  if (!msg) return;
  if (msg.type === "setup") { if (msg.cacheDir) setCacheDir(msg.cacheDir); if (msg.langs) { queue.unshift({ type: "langs", langs: msg.langs }); pump(); } return; }
  if (msg.type === "job") { queue.push(msg); pump(); return; }
  if (msg.type === "stop") { queue.length = 0; await closeOcr(); parentPort.postMessage({ type: "stopped" }); }
});
