// dev/tests/claudeserver.js — the Claude connector's desktop side, in plain Node (0.9.114):
// add_document refuses files it shouldn't take, and a refused call leaves no copy behind.
const fs = require('fs'), path = require('path'), os = require('os');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const { createClaudeServer } = require(path.resolve(__dirname, '../../electron/claude/server.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hcs-')); const own = path.join(dir, 'Hestia'); const docs = path.join(own, 'documents');
fs.mkdirSync(docs, { recursive: true }); const mine = path.join(dir, 'Documents'); fs.mkdirSync(path.join(mine, '.ssh'), { recursive: true });
const put = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text || 'x'); return f; };
let answer = { error: 'Hestia is locked. Unlock it on the computer first.' }; let srv; const seen = [];
const win = { isDestroyed: () => false, isMinimized: () => false, webContents: { send: (_ch, m) => { seen.push(m.tool); setImmediate(() => srv.reply(m.callId, answer)); } } };
srv = createClaudeServer({ dataDir: own, getWindow: () => win, launch: {}, version: 't',
  storeFile: (p) => { const sn = 'doc' + Math.random().toString(36).slice(2) + path.extname(p); fs.copyFileSync(p, path.join(docs, sn)); return { storedName: sn }; },
  removeStored: (sn) => fs.unlinkSync(path.join(docs, sn)) });
const msg = async (args) => { try { await srv.call('add_document', args); return 'ok'; } catch (e) { return e.message; } };
(async () => {
  const deed = put('Documents/deed.pdf');
  let m = await msg({ path: deed });
  ok(/locked/.test(m) && fs.readdirSync(docs).length === 0, 'refused by the window (locked): the copy is removed (' + fs.readdirSync(docs).length + ' left)');
  answer = { result: { added: 'deed.pdf' } };
  m = await msg({ path: deed });
  ok(m === 'ok' && fs.readdirSync(docs).length === 1, 'accepted: the copy stays');
  const n = seen.length;
  m = await msg({ path: put('Documents/.ssh/id_rsa.txt') }); ok(/hidden folder/.test(m), 'a file in a hidden folder is refused');
  m = await msg({ path: put('Hestia/claude-notes.txt') }); ok(/Hestia's own folder/.test(m), "a file in Hestia's own folder is refused");
  m = await msg({ path: put('Documents/AppData/Roaming/Thing/token.txt') }); ok(/AppData/.test(m), 'a file in AppData is refused');
  m = await msg({ path: put('Documents/script.ps1') }); ok(/not \.ps1 files/.test(m), 'a file the Document Center can\'t read is refused (' + m.slice(0, 60) + ')');
  ok(seen.length === n && fs.readdirSync(docs).length === 1, 'refused files never reach the window and are never copied');
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 400)); process.exit(1); });
