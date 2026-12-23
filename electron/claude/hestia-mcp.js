#!/usr/bin/env node
// Hestia's connector for Claude desktop (MCP over stdio). Since 0.9.113 Hestia installs it as a
// Claude desktop extension (hestia.mcpb, built by server.js) and Claude desktop runs it with its
// own Node. It can also be started by hand with Hestia's program in Node mode
// (ELECTRON_RUN_AS_NODE=1) — see Settings › Claude › Advanced.
// It lists Hestia's tools and passes each call to the running Hestia over this computer's
// loopback address with the secret key in <HESTIA_DATA_DIR>/claude-connector.json. If Hestia
// isn't open, it opens it. Nothing here touches Hestia's data itself.
// stdout carries only the protocol; anything else goes to stderr.

const fs = require("fs");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");
const { TOOLS } = require("./tools.js");

const os = require("os");
// Hestia's folder on this computer (Electron's userData for an app named "hestia")
function defaultDataDir() {
  const home = os.homedir();
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "hestia");
  if (process.platform === "darwin") return path.join(home, "Library", "Application Support", "hestia");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "hestia");
}
const DATA_DIR = process.env.HESTIA_DATA_DIR || defaultDataDir();
const CFG_FILE = path.join(DATA_DIR, "claude-connector.json");
const log = (...a) => { try { process.stderr.write("[hestia-mcp] " + a.join(" ") + "\n"); } catch {} };

const INSTRUCTIONS = "Hestia is the Dickinson Historical Society's own app for members, donors, gifts, dues, events, volunteers, committees, tasks, grants, the museum shop, the visitor log, research requests, letters and mailings, and the Document Center (files with their scanned text). Call hestia_overview first. Changes are saved at once and listed in Hestia's Change history marked Claude; any of them can be undone (undo_change). Ask before deleting anything or changing many records at once. Hestia never sends email, and the cash register's sales are read-only here; for printing letters, labels or receipts, open the page with show_in_hestia so a person can do it. The Password Vault shows names only, never passwords.";

const readCfg = () => { try { return JSON.parse(fs.readFileSync(CFG_FILE, "utf8")) || {}; } catch { return {}; } };

function post(cfg, body) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const req = http.request({ host: "127.0.0.1", port: cfg.port, path: "/call", method: "POST", timeout: 120000,
      headers: { "Content-Type": "application/json", "Content-Length": data.length, Authorization: "Bearer " + cfg.token, Host: `127.0.0.1:${cfg.port}` } }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c));
      res.on("end", () => { try { resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }); } catch (e) { reject(e); } });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(data);
  });
}

// Hestia's tools: from the Hestia that is running, else the list this extension came with (0.9.120).
// Before, the list was only ever the extension's own, so each new tool needed "Update in Claude desktop".
let known = TOOLS;
function currentTools() {
  const cfg = readCfg();
  if (!cfg.enabled || !cfg.port || !cfg.token) return Promise.resolve(known);
  return new Promise((resolve) => {
    const req = http.request({ host: "127.0.0.1", port: cfg.port, path: "/tools", method: "GET", timeout: 3000, headers: { Authorization: "Bearer " + cfg.token, Host: `127.0.0.1:${cfg.port}` } }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c)); res.on("error", () => resolve(known));
      res.on("end", () => { try { const b = JSON.parse(Buffer.concat(chunks).toString("utf8")); if (res.statusCode === 200 && Array.isArray(b.tools) && b.tools.length) known = b.tools; } catch {} resolve(known); });
    });
    req.on("timeout", () => req.destroy()); req.on("error", () => resolve(known)); req.on("close", () => resolve(known));
    req.end();
  });
}

let launching = null;
function launchHestia(cfg) {
  if (launching) return launching;
  launching = new Promise((resolve) => {
    const l = cfg.launch || {};
    if (!l.exe) { resolve(false); return; }
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.HESTIA_DATA_DIR;
    try { const child = spawn(l.exe, l.args || [], { detached: true, stdio: "ignore", env }); child.unref(); log("opening Hestia"); resolve(true); }
    catch (err) { log("couldn't open Hestia:", err.message); resolve(false); }
  }).finally(() => setTimeout(() => { launching = null; }, 60000));
  return launching;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callHestia(tool, args) {
  let cfg = readCfg();
  if (!cfg.token) throw new Error("Hestia's Claude connector hasn't been set up on this computer. In Hestia: Settings › Claude.");
  if (!cfg.enabled) throw new Error("The Claude connector is turned off in Hestia. Turn it on in Hestia: Settings › Claude.");
  const deadline = Date.now() + 60000; let opened = false;
  for (;;) {
    try {
      if (!cfg.port) throw Object.assign(new Error("no port"), { code: "ECONNREFUSED" });
      const r = await post(cfg, { tool, args });
      if (r.status === 401) { cfg = readCfg(); const again = await post(cfg, { tool, args }); if (again.status !== 200) throw new Error(again.body.error || "Hestia refused the connection."); return again.body; }
      if (r.status !== 200) throw new Error(r.body.error || `Hestia answered ${r.status}.`);
      return r.body;
    } catch (err) {
      if (!["ECONNREFUSED", "ECONNRESET", "EPIPE"].includes(err && err.code)) throw err;
      if (!opened) { opened = true; if (!(await launchHestia(cfg))) throw new Error("Hestia isn't open, and it couldn't be opened from here. Open Hestia, then try again."); }
      if (Date.now() > deadline) throw new Error("Hestia didn't start in time. Open it (and unlock it if it asks), then try again.");
      await sleep(1500); cfg = readCfg();
    }
  }
}

// ── MCP (JSON-RPC 2.0, one message per line) ──
const out = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const reply = (id, result) => out({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => out({ jsonrpc: "2.0", id, error: { code, message } });

async function onMessage(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    if (method === "initialize") {
      return reply(id, { protocolVersion: (params && params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "hestia", title: "Hestia", version: readCfg().version || "1" }, instructions: INSTRUCTIONS });
    }
    if (method === "ping") return reply(id, {});
    if (method === "tools/list") return reply(id, { tools: await currentTools() });
    if (method === "tools/call") {
      const name = params && params.name;
      if (!known.some((t) => t.name === name) && !(await currentTools()).some((t) => t.name === name)) return reply(id, { content: [{ type: "text", text: `Hestia has no tool called ${name}.` }], isError: true });
      try {
        const r = await callHestia(name, (params && params.arguments) || {});
        if (!r.ok) return reply(id, { content: [{ type: "text", text: r.error || "Hestia couldn't do that." }], isError: true });
        const result = r.result === undefined ? null : r.result;
        return reply(id, { content: [{ type: "text", text: JSON.stringify(result, null, 1) }], ...(result && typeof result === "object" && !Array.isArray(result) ? { structuredContent: result } : {}) });
      } catch (err) {
        return reply(id, { content: [{ type: "text", text: err && err.message ? err.message : String(err) }], isError: true });
      }
    }
    if (method === "resources/list") return reply(id, { resources: [] });
    if (method === "prompts/list") return reply(id, { prompts: [] });
    if (isRequest) return fail(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    if (isRequest) fail(id, -32603, err && err.message ? err.message : String(err));
  }
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg; try { msg = JSON.parse(line); } catch { fail(null, -32700, "Parse error"); continue; }
    if (Array.isArray(msg)) msg.forEach(onMessage); else onMessage(msg);
  }
});
process.stdin.on("end", () => process.exit(0));
