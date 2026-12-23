// dev/tests/claudefind.js — Connect finds Claude desktop and opens hestia.mcpb in it (0.9.117), in plain Node.
const path = require('path');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const { findClaudeExe, openInClaude, exeFromCommand } = require(path.resolve(__dirname, '../../electron/claude/finddesktop.js'));
const L = 'C:\\Users\\Jo Ann\\AppData\\Local'; const base = L + '\\AnthropicClaude'; const F = 'C:\\Users\\Jo Ann\\AppData\\Roaming\\hestia\\hestia.mcpb';
const cmd = (v) => `\r\nHKEY_CURRENT_USER\\Software\\Classes\\claude\\shell\\open\\command\r\n    (Default)    REG_SZ    ${v}\r\n\r\n`;
const find = (files, reg, dirs) => findClaudeExe({ env: { LOCALAPPDATA: L }, exists: (p) => files.includes(p), readdir: () => dirs || [], reg: async () => reg || '' });
(async () => {
  ok(exeFromCommand(cmd(`"${base}\\claude.exe" "%1"`)) === base + '\\claude.exe', 'reads the program from a quoted command, spaces in the user name');
  ok(exeFromCommand(cmd('C:\\Apps\\claude.exe %1')) === 'C:\\Apps\\claude.exe', 'and from an unquoted one');
  ok(exeFromCommand('') === null, 'no registry entry: nothing');
  ok(await find(['D:\\Claude\\claude.exe'], cmd('"D:\\Claude\\claude.exe" "%1"')) === 'D:\\Claude\\claude.exe', 'the program registered for claude:// links is used, wherever it is');
  ok(await find([base + '\\claude.exe'], cmd('"D:\\Gone\\claude.exe" "%1"')) === base + '\\claude.exe', 'a registered program that is gone: the usual folder is used');
  ok(await find([base + '\\claude.exe'], cmd('"D:\\Other\\browser.exe" "%1"')) === base + '\\claude.exe', 'a program that is not Claude is never used');
  const vs = ['app-1.9.0', 'app-1.10.2', 'packages']; ok(await find(vs.map((v) => `${base}\\${v}\\claude.exe`), '', vs) === base + '\\app-1.10.2\\claude.exe', 'only version folders: the newest one (1.10 after 1.9)');
  const store = 'C:\\Program Files\\WindowsApps\\Claude_1\\claude.exe'; ok(await find([store], cmd(`"${store}" "%1"`)) === null, 'the Microsoft Store version is left to Windows');
  ok(await find([]) === null, 'not installed: null');
  const run = async (o) => { const log = []; const r = await openInClaude(F, { platform: o.platform || 'win32', openPath: async (p) => { log.push('windows ' + p); return ''; }, find: async () => o.exe || null, start: async (e, f) => { log.push(`start ${e} ${f}`); return o.startErr || ''; }, reg: async (a) => (/UserChoice/.test(a[0]) ? (o.assoc ? '    ProgId    REG_SZ    AppXclaude\r\n' : '') : 'listed') }); return { r, log: log.join('|') }; };
  let x = await run({ exe: 'c.exe' }); ok(x.r === '' && x.log === 'start c.exe ' + F, 'found: Claude is started with the file and Windows is not asked');
  x = await run({}); ok(/doesn't know/.test(x.r) && x.log === '', 'not found and no program chosen for .mcpb (even if some are listed): an explanation, never the "choose an app" window');
  x = await run({ assoc: true }); ok(x.r === '' && x.log === 'windows ' + F, 'not found but .mcpb has a chosen program (Store version): Windows opens it');
  x = await run({ exe: 'c.exe', startErr: 'EACCES', assoc: true }); ok(x.r === '' && /windows/.test(x.log), "couldn't start it: Windows opens it");
  x = await run({ platform: 'linux' }); ok(x.log === 'windows ' + F, 'other systems open the file as before');
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
