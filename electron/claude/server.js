// The Claude connector, desktop side (0.9.112; installed as a Claude desktop extension since 0.9.113).
//
//   Claude desktop ──stdio──▶ hestia-mcp.js ──HTTP on 127.0.0.1 + secret key──▶ this server
//        ──IPC──▶ Hestia's window (src/lib/claudetools.js runs the tool on the live data)
//
// Off until turned on in Settings › Claude. Listens only on this computer's loopback
// address, answers only requests carrying the secret key from <userData>/claude-connector.json
// (readable only by this Windows user), and checks the Host header so a web page can't reach it.

const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const crypto = require("crypto");
const { TOOLS } = require("./tools.js");

const MAX_BODY = 1024 * 1024;
const CALL_TIMEOUT_MS = 90000;

// The kinds of file add_document takes: the ones the Document Center can read (0.9.114).
// Before, any file on the computer could be added and its text read back to Claude.
const DOC_TYPES = new Set(["pdf", "png", "jpg", "jpeg", "gif", "bmp", "webp", "tif", "tiff", "txt", "csv", "md", "tsv", "rtf", "doc", "docx", "xls", "xlsx", "pptx", "odt", "ods", "odp"]);
// Folders add_document never takes files from: Hestia's own folder (the vault, the connector's
// key, backups), and hidden folders such as .ssh, where keys and passwords usually live.
function refusedPath(p, dataDir) {
  const norm = (x) => path.resolve(String(x)).toLowerCase();
  const full = norm(p);
  if (dataDir) { const d = norm(dataDir); if (full === d || full.startsWith(d + path.sep)) return "That file is inside Hestia's own folder."; }
  const parts = path.resolve(String(p)).split(/[\\/]+/).slice(0, -1);
  if (parts.some((seg) => seg.startsWith(".") && seg.length > 1)) return "That file is in a hidden folder.";
  if (parts.some((seg) => /^appdata$/i.test(seg))) return "That file is in a program-settings folder (AppData).";
  return "";
}

function createClaudeServer({ dataDir, getWindow, storeFile, removeStored, launch, version, onActivity, openFile, revealFile, callTimeoutMs = CALL_TIMEOUT_MS, readyDelayMs = 500 }) {
  const file = path.join(dataDir, "claude-connector.json");
  let server = null; let port = 0;
  const pending = new Map();
  const recent = [];

  const read = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch { return {}; } };
  const write = (cfg) => { fs.mkdirSync(dataDir, { recursive: true }); const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { mode: 0o600 }); fs.renameSync(tmp, file); };
  const cfg = () => { const c = read(); if (!c.token) { c.token = crypto.randomBytes(32).toString("hex"); write(c); } return c; };

  function note(tool, ok, summary) {
    recent.unshift({ at: new Date().toISOString(), tool, ok, summary: String(summary || "").slice(0, 200) });
    recent.length = Math.min(recent.length, 50);
    if (onActivity) try { onActivity(recent[0]); } catch {}
  }

  // run one tool: desktop-side preparation here, the tool itself in the window
  async function call(tool, args) {
    args = args && typeof args === "object" ? { ...args } : {};
    delete args._stored;
    const win = getWindow();
    if (!win || win.isDestroyed()) throw new Error("Hestia's window isn't open.");
    if (tool === "add_document") {
      const p = String(args.path || "");
      if (!p || !path.isAbsolute(p)) throw new Error("Give the file's full path, e.g. C:\\Users\\you\\Downloads\\deed.pdf.");
      let st; try { st = fs.statSync(p); } catch { throw new Error(`There's no file at ${p}.`); }
      if (!st.isFile()) throw new Error(`${p} is a folder, not a file.`);
      const ext = path.extname(p).toLowerCase().replace(/^\./, "");
      if (!DOC_TYPES.has(ext)) throw new Error(`Hestia's Document Center takes PDFs, pictures, Word, Excel and text files, not .${ext || "(no extension)"} files.`);
      // the file's real place counts too: a link in Documents can point into a hidden folder
      const real = (x) => { try { return fs.realpathSync.native(x); } catch { return x; } };
      const why = refusedPath(p, dataDir) || refusedPath(real(p), real(dataDir)); if (why) throw new Error(why + " Add documents from your own folders, such as Documents or Downloads.");
      args._stored = storeFile(p);
    }
    if (tool === "show_in_hestia") { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    // Claude can open Hestia itself; its first call then arrives before the window has loaded, was sent
    // to nobody, and failed 90 seconds later. Wait for the page (and a moment for it to start listening).
    const wc = win.webContents;
    if (typeof wc.isLoadingMainFrame === "function" && wc.isLoadingMainFrame()) await new Promise((res) => { const t = setTimeout(res, 30000); wc.once("did-finish-load", () => { clearTimeout(t); setTimeout(res, readyDelayMs); }); });
    const callId = crypto.randomUUID();
    const stored = tool === "add_document" ? args._stored : null;
    const result = await new Promise((resolve, reject) => {
      const t = setTimeout(() => { pending.delete(callId); reject(Object.assign(new Error("Hestia didn't answer in time. It may be busy or showing a message; check the window."), { late: true })); }, callTimeoutMs);
      pending.set(callId, { resolve: (r) => { clearTimeout(t); resolve(r); }, reject: (e) => { clearTimeout(t); reject(e); } });
      win.webContents.send("hestia:claude-call", { callId, tool, args });
    }).catch((err) => {
      // the window refused it (locked, read-only…): don't leave the copied file behind (0.9.114)
      // (no answer in time isn't a refusal: the window may still add the document, and needs its file)
      if (stored && stored.storedName && removeStored && !err.late) { try { removeStored(stored.storedName); } catch {} }
      throw err;
    });
    return result;
  }
  // the window's answer
  function reply(callId, payload) {
    const p = pending.get(callId); if (!p) return false;
    pending.delete(callId);
    if (payload && payload.error) p.reject(new Error(payload.error)); else p.resolve(payload ? payload.result : null);
    return true;
  }

  function handle(req, res) {
    const send = (code, body) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); };
    const host = String(req.headers.host || "");
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(403, { error: "Wrong host." });
    if (req.headers.origin) return send(403, { error: "Not for browsers." });
    const want = Buffer.from("Bearer " + cfg().token); const got = Buffer.from(String(req.headers.authorization || ""));
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return send(401, { error: "Wrong key. In Hestia, Settings › Claude › Connect to Claude desktop again." });
    if (req.method === "GET" && req.url === "/status") return send(200, { ok: true, version });
    // the tool list comes from the Hestia that is running, so a new version's tools need no new extension (0.9.120)
    if (req.method === "GET" && req.url === "/tools") return send(200, { ok: true, version, tools: TOOLS });
    if (req.method !== "POST" || req.url !== "/call") return send(404, { error: "Not found." });
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { send(413, { error: "Too big." }); req.destroy(); } else chunks.push(c); });
    req.on("end", async () => {
      if (size > MAX_BODY) return;
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400, { error: "Bad request." }); }
      const tool = String(body.tool || "");
      try {
        const result = await call(tool, body.args);
        note(tool, true, body.args && body.args.request);
        send(200, { ok: true, result });
      } catch (err) {
        note(tool, false, err && err.message);
        send(200, { ok: false, error: err && err.message ? err.message : String(err) });
      }
    });
  }

  function start() {
    if (server) return Promise.resolve(port);
    const c = cfg();
    return new Promise((resolve) => {
      const s = http.createServer(handle);
      const listen = (p) => s.listen(p, "127.0.0.1");
      s.on("listening", () => {
        server = s; port = s.address().port;
        write({ ...read(), port, launch, version, pid: process.pid, dataDir });
        resolve(port);
      });
      s.on("error", (err) => { if (err && err.code === "EADDRINUSE" && c.port) { c.port = 0; listen(0); } else { console.error("Claude connector:", err); resolve(0); } });
      listen(c.port || 0);
    });
  }
  function stop() {
    if (!server) return; try { server.close(); } catch {} server = null; port = 0;
    for (const [, p] of pending) p.reject(new Error("The Claude connector was turned off."));
    pending.clear();
  }
  async function setEnabled(on) {
    write({ ...cfg(), enabled: !!on });
    if (on) await start(); else stop();
    return status();
  }
  function newKey() { const was = !!server; stop(); write({ ...read(), token: crypto.randomBytes(32).toString("hex") }); return was ? start().then(status) : status(); }
  function status() { const c = read(); return { enabled: !!c.enabled, running: !!server, port, recent: recent.slice(0, 20), desktop: desktopStatus() }; }
  async function init() {
    if (cfg().enabled) { updateInstalled({ own: true }); await start(); } // keep Claude desktop's copy current by itself (0.9.121)
    else write({ ...read(), launch, version, dataDir });
  }

  // ── Claude desktop ──
  // 0.9.113: Hestia is installed as a Claude desktop extension. Connect builds hestia.mcpb
  // (manifest + the stdio bridge) and opens it, and Claude desktop installs it through its own
  // window, so Hestia never has to guess which settings file Claude desktop reads (the
  // Microsoft Store version keeps its own copy). Entries that 0.9.112 wrote into
  // claude_desktop_config.json are removed on Connect and Disconnect so Hestia isn't listed twice.
  function claudeDirs() {
    const dirs = [];
    if (process.platform === "win32") {
      const roaming = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
      const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
      dirs.push(path.join(roaming, "Claude"));
      // the Microsoft Store version
      try { for (const d of fs.readdirSync(path.join(local, "Packages"))) if (/^Claude_/i.test(d) || /^AnthropicClaude/i.test(d)) dirs.push(path.join(local, "Packages", d, "LocalCache", "Roaming", "Claude")); } catch {}
    } else if (process.platform === "darwin") dirs.push(path.join(os.homedir(), "Library", "Application Support", "Claude"));
    else dirs.push(path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Claude"));
    return dirs;
  }
  const desktopConfigFiles = () => claudeDirs().map((d) => path.join(d, "claude_desktop_config.json"));
  function bridgePath() { return path.join(__dirname, "hestia-mcp.js").replace(/app\.asar([\\/])/, "app.asar.unpacked$1"); }
  // for adding Hestia to claude_desktop_config.json by hand (Settings › Claude › Advanced)
  function serverEntry() { return { command: launch.exe, args: [bridgePath()], env: { ELECTRON_RUN_AS_NODE: "1", HESTIA_DATA_DIR: dataDir } }; }

  function manifest() {
    return {
      manifest_version: "0.2",
      name: "hestia",
      display_name: "Hestia",
      version,
      description: "Use Hestia, the Dickinson Historical Society's app, on this computer: members, donors, gifts, events, volunteers, documents and more.",
      long_description: "Lets Claude look things up in Hestia and add or change records. Hestia must be installed on this computer with its Claude connector turned on (Hestia › Settings › Claude). Everything Claude changes is listed in Hestia's Change history and can be undone there. Nothing is opened to the internet.",
      author: { name: "Dickinson Historical Society" },
      server: {
        type: "node",
        entry_point: "server/hestia-mcp.js",
        mcp_config: { command: "node", args: ["${__dirname}/server/hestia-mcp.js"], env: { HESTIA_DATA_DIR: dataDir } },
      },
      tools: TOOLS.map((t) => ({ name: t.name, description: String(t.description || t.title || "").split(". ")[0].slice(0, 200) })),
      compatibility: { platforms: ["win32", "darwin", "linux"], runtimes: { node: ">=16.0.0" } },
    };
  }
  // what the extension holds; the manifest is last, so an update cut short still reads as old
  function extensionFiles() {
    // read from beside this file (inside app.asar works for reads)
    const src = (n) => fs.readFileSync(path.join(__dirname, n));
    return [["server/tools.js", src("tools.js")], ["server/hestia-mcp.js", src("hestia-mcp.js")], ["manifest.json", Buffer.from(JSON.stringify(manifest(), null, 2))]];
  }
  function buildExtension() {
    const AdmZip = require("adm-zip");
    const zip = new AdmZip();
    for (const [name, bytes] of extensionFiles().reverse()) zip.addFile(name, bytes);
    fs.mkdirSync(dataDir, { recursive: true });
    const out = path.join(dataDir, "hestia.mcpb");
    zip.writeZip(out + ".tmp"); fs.renameSync(out + ".tmp", out);
    return out;
  }
  // Is the extension installed? Claude desktop unpacks extensions into "Claude Extensions"
  // beside its settings; look for one whose manifest is ours rather than guess its folder name.
  function installedExtensions() {
    const found = [];
    for (const d of claudeDirs()) {
      const root = path.join(d, "Claude Extensions");
      let names = []; try { names = fs.readdirSync(root); } catch { continue; }
      for (const n of names) {
        try {
          const m = JSON.parse(fs.readFileSync(path.join(root, n, "manifest.json"), "utf8"));
          if (m && m.name === "hestia") found.push({ folder: path.join(root, n), version: m.version, current: m.version === version, dataDir: (((m.server || {}).mcp_config || {}).env || {}).HESTIA_DATA_DIR });
        } catch {}
      }
    }
    return found;
  }
  function installedExtension() { const all = installedExtensions(); return all.find((x) => !x.current) || all[0] || null; }
  // Hestia is already an extension in Claude desktop, from an earlier version: put this version's
  // files in its folder (0.9.121). Before, every update went through Windows and Claude desktop's
  // install window again, and with the Microsoft Store version Windows only asked which app to use.
  // It never adds Hestia to Claude desktop by itself: that is still the user's click on Install.
  // own: only a copy that belongs to this data folder (a test copy of Hestia leaves the real one alone).
  let refreshed = false;
  function updateInstalled({ own = false } = {}) {
    let updated = 0; const failed = [];
    for (const x of installedExtensions()) {
      if (x.current || (own && x.dataDir !== dataDir)) continue;
      try {
        for (const [name, bytes] of extensionFiles()) {
          const to = path.join(x.folder, name); fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.writeFileSync(to + ".tmp", bytes); fs.renameSync(to + ".tmp", to);
        }
        updated++; refreshed = true;
      } catch (err) { failed.push(String((err && err.message) || err)); }
    }
    return { updated, failed };
  }
  function desktopStatus() {
    const legacy = [];
    for (const f of desktopConfigFiles()) {
      let entry = null; try { entry = ((JSON.parse(fs.readFileSync(f, "utf8")) || {}).mcpServers || {}).hestia || null; } catch {}
      if (entry) legacy.push(f);
    }
    const ext = installedExtension();
    return {
      found: claudeDirs().some((d) => fs.existsSync(d)),
      installed: !!ext, current: !!ext && ext.current, installedVersion: ext ? ext.version : null, refreshed,
      legacy, entry: serverEntry(),
    };
  }
  // remove the "hestia" entry 0.9.112 put in claude_desktop_config.json (backup beside it)
  function removeLegacyEntries() {
    const done = []; const failed = [];
    for (const f of desktopConfigFiles()) {
      try {
        if (!fs.existsSync(f)) continue;
        const text = fs.readFileSync(f, "utf8"); if (!text.trim()) continue;
        let c; try { c = JSON.parse(text); } catch { continue; } // not ours to fix
        if (!c || !c.mcpServers || !c.mcpServers.hestia) continue;
        fs.copyFileSync(f, f + ".before-hestia");
        delete c.mcpServers.hestia;
        fs.writeFileSync(f + ".tmp", JSON.stringify(c, null, 2)); fs.renameSync(f + ".tmp", f);
        done.push(f);
      } catch (err) { failed.push(`${f}: ${err && err.message ? err.message : err}`); }
    }
    return { removed: done, failed };
  }
  async function connectDesktop() {
    if (!cfg().enabled) await setEnabled(true); // connecting is asking for it to work (0.9.117)
    const file = buildExtension();
    const legacy = removeLegacyEntries();
    if (installedExtension()) {
      const u = updateInstalled();
      if (!u.failed.length) return { ok: true, file, updated: true, ...legacy };
    }
    const err = openFile ? await openFile(file) : "Hestia can't open files here.";
    if (err && revealFile) try { revealFile(file); } catch {}
    return { ok: !err, file, opened: !err, error: err || undefined, ...legacy };
  }
  function disconnectDesktop() {
    const legacy = removeLegacyEntries();
    return { ok: legacy.failed.length === 0, ...legacy, stillInstalled: !!installedExtension() };
  }
  function showExtensionFile() { const f = buildExtension(); if (revealFile) revealFile(f); return { ok: true, file: f }; }

  return { init, start, stop, setEnabled, newKey, status, reply, call, connectDesktop, disconnectDesktop, desktopStatus, showExtensionFile, file };
}

module.exports = { createClaudeServer };
