// The Claude connector, desktop side (0.9.112).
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

const MAX_BODY = 1024 * 1024;
const CALL_TIMEOUT_MS = 90000;

function createClaudeServer({ dataDir, getWindow, storeFile, launch, version, onActivity }) {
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
      if (!p || !path.isAbsolute(p)) throw new Error("Give the file's full path, e.g. C:\\Users\\dicki\\Downloads\\deed.pdf.");
      let st; try { st = fs.statSync(p); } catch { throw new Error(`There's no file at ${p}.`); }
      if (!st.isFile()) throw new Error(`${p} is a folder, not a file.`);
      args._stored = storeFile(p);
    }
    if (tool === "show_in_hestia") { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    const callId = crypto.randomUUID();
    const result = await new Promise((resolve, reject) => {
      const t = setTimeout(() => { pending.delete(callId); reject(new Error("Hestia didn't answer in time. It may be busy or showing a message; check the window.")); }, CALL_TIMEOUT_MS);
      pending.set(callId, { resolve: (r) => { clearTimeout(t); resolve(r); }, reject: (e) => { clearTimeout(t); reject(e); } });
      win.webContents.send("hestia:claude-call", { callId, tool, args });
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
  async function init() { if (cfg().enabled) await start(); else write({ ...read(), launch, version, dataDir }); }

  // ── Claude desktop's config: add / remove the "hestia" server ──
  function desktopConfigFiles() {
    const files = [];
    if (process.platform === "win32") {
      const roaming = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
      const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
      files.push(path.join(roaming, "Claude", "claude_desktop_config.json"));
      // the Microsoft Store version keeps its settings in its own package folder
      try { for (const d of fs.readdirSync(path.join(local, "Packages"))) if (/^Claude_/i.test(d) || /^AnthropicClaude/i.test(d)) files.push(path.join(local, "Packages", d, "LocalCache", "Roaming", "Claude", "claude_desktop_config.json")); } catch {}
    } else if (process.platform === "darwin") files.push(path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json"));
    else files.push(path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Claude", "claude_desktop_config.json"));
    return files;
  }
  function bridgePath() { return path.join(__dirname, "hestia-mcp.js").replace(/app\.asar([\\/])/, "app.asar.unpacked$1"); }
  function serverEntry() { return { command: launch.exe, args: [bridgePath()], env: { ELECTRON_RUN_AS_NODE: "1", HESTIA_DATA_DIR: dataDir } }; }
  function desktopStatus() {
    const out = [];
    for (const f of desktopConfigFiles()) {
      const installed = fs.existsSync(path.dirname(f));
      if (!installed) continue;
      let entry = null; try { entry = ((JSON.parse(fs.readFileSync(f, "utf8")) || {}).mcpServers || {}).hestia || null; } catch {}
      out.push({ file: f, connected: !!entry, current: !!entry && entry.args && entry.args[0] === bridgePath() && entry.command === launch.exe });
    }
    return { found: out.length > 0, files: out, entry: serverEntry() };
  }
  function editDesktopConfig(fn) {
    const done = []; const failed = [];
    let targets = desktopConfigFiles().filter((f) => fs.existsSync(path.dirname(f)));
    if (!targets.length) targets = [desktopConfigFiles()[0]]; // Claude desktop not run yet: make its folder
    for (const f of targets) {
      try {
        let cfgJson = {};
        if (fs.existsSync(f)) {
          const text = fs.readFileSync(f, "utf8");
          if (text.trim()) { try { cfgJson = JSON.parse(text); } catch { throw new Error("its settings file isn't valid JSON, so Hestia left it alone"); } }
          fs.copyFileSync(f, f + ".before-hestia");
        }
        fn(cfgJson);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f + ".tmp", JSON.stringify(cfgJson, null, 2)); fs.renameSync(f + ".tmp", f);
        done.push(f);
      } catch (err) { failed.push(`${f}: ${err && err.message ? err.message : err}`); }
    }
    return { ok: done.length > 0, files: done, failed };
  }
  const connectDesktop = () => editDesktopConfig((c) => { c.mcpServers = { ...(c.mcpServers || {}), hestia: serverEntry() }; });
  const disconnectDesktop = () => editDesktopConfig((c) => { if (c.mcpServers) delete c.mcpServers.hestia; });

  return { init, start, stop, setEnabled, newKey, status, reply, call, connectDesktop, disconnectDesktop, desktopStatus, file };
}

module.exports = { createClaudeServer };
