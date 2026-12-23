// dev/tests/review1-claudeserver.js — the connector's desktop side: a call that arrives before the
// window has loaded waits for it; a slow answer doesn't throw away a file the window may still file;
// a shortcut (link) into a hidden folder is refused like the folder itself.
const fs = require('fs'), path = require('path'), os = require('os'); const { reporter } = require('./review1-harness');
const t = reporter(); const { createClaudeServer } = require('../../electron/claude/server.js');
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'r1c-'))); const own = path.join(dir, 'Hestia'), docs = path.join(own, 'documents'); fs.mkdirSync(docs, { recursive: true });
const put = (rel) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); return f; };
let loading = false, once = null, handler = null; let srv;
const win = { isDestroyed: () => false, isMinimized: () => false, webContents: { isLoadingMainFrame: () => loading, once: (ev, fn) => { once = fn; }, send: (_c, m) => { if (!loading && handler) handler(m); } } };
srv = createClaudeServer({ dataDir: own, getWindow: () => win, launch: {}, version: 't', callTimeoutMs: 1500, readyDelayMs: 50,
  storeFile: (p) => { const sn = 'doc' + Math.random().toString(36).slice(2) + path.extname(p); fs.copyFileSync(p, path.join(docs, sn)); return { storedName: sn }; }, removeStored: (sn) => fs.unlinkSync(path.join(docs, sn)) });
(async () => {
  handler = (m) => setImmediate(() => srv.reply(m.callId, { result: 'answered' }));
  loading = true; const c = srv.call('hestia_overview', {}).catch((e) => 'ERR ' + e.message);
  setTimeout(() => { loading = false; if (once) once(); }, 300);
  let r = await c; t.ok(r === 'answered', 'a call while the window is still loading is answered once it has loaded (' + r + ')');
  // answered too late
  let late = null; handler = (m) => { late = m; };
  r = await srv.call('add_document', { path: put('Documents/deed.pdf') }).catch((e) => e.message);
  t.ok(/in time/.test(r) && fs.readdirSync(docs).length === 1 && fs.existsSync(path.join(docs, late.args._stored.storedName)), 'no answer in time: the stored file stays, because the window may still add the document');
  handler = (m) => setImmediate(() => srv.reply(m.callId, { error: 'locked' }));
  await srv.call('add_document', { path: put('Documents/deed2.pdf') }).catch(() => {}); t.ok(fs.readdirSync(docs).length === 1, 'a refused one is still removed');
  // links
  handler = (m) => setImmediate(() => srv.reply(m.callId, { result: 'took it' }));
  put('.ssh/keys.txt'); put('Hestia/notes.txt'); fs.mkdirSync(path.join(dir, 'Documents'), { recursive: true });
  fs.symlinkSync(path.join(dir, '.ssh', 'keys.txt'), path.join(dir, 'Documents', 'list.txt')); fs.symlinkSync(own, path.join(dir, 'Documents', 'H'));
  r = await srv.call('add_document', { path: path.join(dir, 'Documents', 'list.txt') }).catch((e) => e.message); t.ok(/hidden folder/.test(r), 'a link to a file in a hidden folder is refused (' + r + ')');
  r = await srv.call('add_document', { path: path.join(dir, 'Documents', 'H', 'notes.txt') }).catch((e) => e.message); t.ok(/own folder/.test(r), "a link into Hestia's own folder too (" + r + ')');
  r = await srv.call('add_document', { path: put('Documents/plain.txt') }).catch((e) => e.message); t.ok(r === 'took it', 'an ordinary file is taken');
  t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
