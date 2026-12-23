// Finds Claude desktop on Windows and opens hestia.mcpb in it (0.9.117).
//
// Before, Connect left it to Windows to know which program opens .mcpb files. On a PC where that
// isn't registered (seen after a Windows reinstall), Windows asked "How do you want to open this
// file?" instead. Now Hestia starts Claude desktop itself with the file, exactly as Windows does
// for a registered file type ("claude.exe" "<file>"). Windows is only asked when Claude desktop
// can't be found this way (the Microsoft Store version) and .mcpb files have a chosen program.

"use strict";
const fs = require("fs");
const path = require("path");
const { execFile, spawn } = require("child_process");
const W = path.win32;

// the output of `reg query`, or "" when the key isn't there
function regQuery(args) {
  return new Promise((resolve) => {
    try { execFile("reg.exe", ["query", ...args], { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? "" : String(out || ""))); }
    catch { resolve(""); }
  });
}
// the program in a registry command line: "C:\…\claude.exe" "%1"
function exeFromCommand(text) {
  const m = /REG_(?:EXPAND_)?SZ\s+(?:"([^"]+\.exe)"|([^\r\n"]+?\.exe)(?=\s|$))/i.exec(String(text || ""));
  return m ? (m[1] || m[2]).trim() : null;
}
const verParts = (n) => n.replace(/^app-/i, "").split(/[.-]/).map((x) => Number(x) || 0);
function newestFirst(a, b) { const x = verParts(a), y = verParts(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; }

// Claude desktop's program file, or null. Looks at the program registered for claude:// links
// (Claude desktop registers it itself), then in the usual install folder.
async function findClaudeExe({ env = process.env, exists = fs.existsSync, readdir = fs.readdirSync, reg = regQuery } = {}) {
  const usable = (p) => !!p && W.basename(p).toLowerCase() === "claude.exe" && !/[\\/]WindowsApps[\\/]/i.test(p) && exists(p);
  const linked = exeFromCommand(await reg(["HKCU\\Software\\Classes\\claude\\shell\\open\\command", "/ve"]));
  if (usable(linked)) return linked;
  if (!env.LOCALAPPDATA) return null;
  const base = W.join(env.LOCALAPPDATA, "AnthropicClaude");
  const main = W.join(base, "claude.exe"); if (usable(main)) return main;
  let names = []; try { names = readdir(base); } catch {}
  for (const n of names.filter((x) => /^app-\d/i.test(x)).sort(newestFirst)) { const p = W.join(base, n, "claude.exe"); if (usable(p)) return p; }
  return null;
}
// start the program with the file; "" when it started, else what went wrong
function startWith(exe, file) {
  return new Promise((resolve) => {
    try {
      const child = spawn(exe, [file], { detached: true, stdio: "ignore", cwd: path.dirname(exe) });
      child.once("error", (err) => resolve(String((err && err.message) || err)));
      child.once("spawn", () => { child.unref(); resolve(""); });
    } catch (err) { resolve(String((err && err.message) || err)); }
  });
}
const USER_CHOICE = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.mcpb\\UserChoice";
const exeOrStore = (text) => /ProgId\s+REG_SZ\s+\S/i.test(String(text || ""));
// Open the extension in Claude desktop. "" when opened, else what went wrong.
async function openInClaude(file, { openPath, platform = process.platform, find = findClaudeExe, start = startWith, reg = regQuery } = {}) {
  if (platform !== "win32") return openPath(file);
  const exe = await find();
  if (exe && !(await start(exe, file))) return "";
  // Without a program chosen for .mcpb, Windows only asks which one to use, even when it lists
  // Claude several times and none of them opens it (0.9.121).
  if (!exeOrStore(await reg([USER_CHOICE, "/v", "ProgId"]))) return "Windows doesn't know which program opens it";
  return openPath(file);
}

module.exports = { findClaudeExe, openInClaude, exeFromCommand };
