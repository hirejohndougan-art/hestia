// End-to-end: the packaged Hestia + the stdio bridge, exactly as Claude desktop runs it.
// Run: npx vite build && npx electron-builder --linux dir -c.directories.output=/tmp/pkgout && xvfb-run -a node dev/claude-e2e.js (needs Playwright; EXE below).
const { _electron } = require('./tests/pw');
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const EXE = process.env.HESTIA_ELECTRON || '/tmp/pkgout/linux-unpacked/hestia';

function mcpClient(entry, env) {
  const child = spawn(entry.command, entry.args, { env: { ...env, ...entry.env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = ''; const waiting = new Map(); let n = 0; let stderr = '';
  child.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { console.log('NON-JSON ON STDOUT:', line); continue; } const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } } });
  child.stderr.on('data', (c) => { stderr += c; });
  const req = (method, params) => new Promise((res) => { const id = ++n; waiting.set(id, res); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const tool = async (name, args) => { const r = await req('tools/call', { name, arguments: args || {} }); const res = r.result || {}; const text = (res.content || [])[0] ? res.content[0].text : ''; let data = null; try { data = JSON.parse(text); } catch {} return { isError: !!res.isError, text, data }; };
  return { req, tool, child, notify: (method) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n'), stderr: () => stderr, close: () => child.kill() };
}

(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ce2e-')); const cfgHome = path.join(home, 'cfg'); const ud = path.join(cfgHome, 'hestia');
  fs.mkdirSync(ud, { recursive: true });
  // Claude desktop already installed, with another server configured
  const claudeCfg = path.join(cfgHome, 'Claude', 'claude_desktop_config.json'); fs.mkdirSync(path.dirname(claudeCfg), { recursive: true });
  fs.writeFileSync(claudeCfg, JSON.stringify({ mcpServers: { other: { command: 'other-server' } }, someSetting: true }, null, 2));
  const scan = path.join(home, 'Batch 7.tif'); fs.copyFileSync('/home/claude/hestia/dev/tests/fixtures/two-page.tif', scan);
  const env = { ...process.env, XDG_CONFIG_HOME: cfgHome, HOME: home };
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox'], env });
  const p = await app.firstWindow(); p.setDefaultTimeout(15000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.waitForTimeout(4000);
  const body = () => p.locator('body').innerText(); const btnT = (re) => p.locator('button').filter({ hasText: re });
  for (let i = 0; i < 6 && !(await btnT(/^\W*Settings$/).count()); i++) { const nb = btnT(/^(Skip|Continue|Get started|Next|Start|Not now|Later)/).first(); if (await nb.count()) await nb.click().catch(() => {}); await p.waitForTimeout(800); }
  await btnT(/^\W*Settings$/).first().click(); await btnT(/^Claude$/).click(); await p.waitForTimeout(800);
  ok(/Claude connector: Off/.test(await body()) && /Not connected yet/.test(await body()), 'Settings › Claude: off, Claude desktop found but not connected');
  await btnT(/^Turn on$/).click(); await p.waitForTimeout(800);
  // 0.9.113: Connect builds hestia.mcpb (a Claude desktop extension) and opens it. Here nothing
  // installs it, so do what Claude desktop does: unpack it into "Claude Extensions".
  fs.writeFileSync(claudeCfg, JSON.stringify({ mcpServers: { other: { command: 'other-server' }, hestia: { command: 'old' } }, someSetting: true }, null, 2)); // as 0.9.112 left it
  await btnT(/^Connect to Claude desktop$/).click(); await p.waitForTimeout(1500);
  const mcpb = path.join(ud, 'hestia.mcpb');
  ok(fs.existsSync(mcpb), 'Connect made hestia.mcpb in Hestia\'s folder');
  const cfgNow = JSON.parse(fs.readFileSync(claudeCfg, 'utf8'));
  ok(cfgNow.mcpServers.other && cfgNow.someSetting === true && !cfgNow.mcpServers.hestia && fs.existsSync(claudeCfg + '.before-hestia'), 'the old settings-file entry is removed, everything else kept, old file backed up');
  const AdmZip = require('/home/claude/hestia/node_modules/adm-zip');
  const extDir = path.join(cfgHome, 'Claude', 'Claude Extensions', 'local.mcpb.dickinson-historical-society.hestia');
  new AdmZip(mcpb).extractAllTo(extDir, true);
  const man = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
  ok(man.name === 'hestia' && man.server.type === 'node' && man.server.mcp_config.env.HESTIA_DATA_DIR === ud && fs.existsSync(path.join(extDir, 'server', 'hestia-mcp.js')) && fs.existsSync(path.join(extDir, 'server', 'tools.js')) && man.tools.length === 25, 'the extension: manifest, bridge and tool list');
  await btnT(/^Notifications$/).click(); await p.waitForTimeout(300); await btnT(/^Claude$/).click(); await p.waitForTimeout(800);
  ok(/Claude connector: On/.test(await body()) && /Claude desktop: Connected/.test(await body()), 'turned on, and Connected once Claude desktop has the extension');
  // run the bridge as Claude desktop would: its own Node, ${__dirname} = the extension's folder
  const entry = { command: process.execPath, args: man.server.mcp_config.args.map((a) => a.replace('${__dirname}', extDir)), env: man.server.mcp_config.env };
  const conn = JSON.parse(fs.readFileSync(path.join(ud, 'claude-connector.json'), 'utf8'));
  ok(conn.enabled && conn.port > 0 && conn.token.length === 64, 'connector listening on a port with a key');

  // ── talk MCP like Claude desktop ──
  const c = mcpClient(entry, env);
  const init = await c.req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  ok(init.result && init.result.serverInfo.name === 'hestia' && init.result.capabilities.tools && /hestia_overview first/.test(init.result.instructions), 'initialize');
  c.notify('notifications/initialized');
  const list = await c.req('tools/list', {});
  ok(list.result.tools.length === 25 && list.result.tools.every((t) => t.inputSchema && t.inputSchema.type === 'object' && t.description), 'tools/list: 25 tools with schemas');
  let r = await c.tool('hestia_overview');
  ok(!r.isError && r.data && r.data.counts && 'contacts' in r.data.counts, 'overview from the real app: ' + r.text.slice(0, 120));
  const contactsBefore = r.data.counts.contacts;
  r = await c.tool('create_record', { collection: 'contacts', record: { first: 'Marjorie', last: 'Kline', city: 'Dickinson', tags: ['Member'] }, request: 'add Marjorie Kline from Dickinson' });
  const mk = r.data && r.data.id;
  ok(!r.isError && mk, 'create a contact over MCP: ' + r.text.slice(0, 160));
  r = await c.tool('list_records', { collection: 'contacts', search: 'kline' });
  ok(r.data.total === 1 && r.data.records[0].city === 'Dickinson', 'find it again');
  r = await c.tool('add_document', { path: scan, name: 'Batch 7 (deed).tif', tags: ['deeds'], linkContactId: mk, request: 'file the scan for Marjorie' });
  const docId = r.data && r.data.id;
  ok(!r.isError && docId, 'add a real file from a path: ' + r.text.slice(0, 160));
  r = await c.tool('add_document', { path: path.join(home, 'nope.pdf') });
  ok(r.isError && /There's no file/.test(r.text), 'a missing file is explained');
  let read = null; for (let i = 0; i < 40 && !(read && !read.isError); i++) { await new Promise((s) => setTimeout(s, 2000)); read = await c.tool('read_document_text', { id: docId, page: 1 }); }
  ok(read && !read.isError && /railroad/i.test(read.data.text) && read.data.pages === 2, 'the file was read (OCR) and Claude can read page 1: ' + (read && read.text.slice(0, 140)));
  r = await c.tool('search_documents_text', { query: 'separator' });
  ok(r.data && r.data.documents.some((d) => d.id === docId), 'search inside documents finds it');
  r = await c.tool('get_record', { collection: 'contacts', id: mk });
  ok(r.data.related.documents.some((d) => d.id === docId), 'the document is linked to her');
  r = await c.tool('list_vault_logins');
  ok(!r.isError && Array.isArray(r.data.logins), 'vault names (empty vault)');
  r = await c.tool('update_record', { collection: 'contacts', id: mk, changes: { city: 'League City' } });
  r = await c.tool('undo_change', {});
  r = await c.tool('get_record', { collection: 'contacts', id: mk });
  ok(r.data.record.city === 'Dickinson', 'undo_change undid Claude\'s last change');
  r = await c.tool('show_in_hestia', { page: 'history' });
  await p.waitForTimeout(1000);
  const txt = await body();
  ok(/Change history/.test(txt) && /Asked: add Marjorie Kline from Dickinson/.test(txt) && /Asked: file the scan for Marjorie/.test(txt) && (await p.locator('[data-change]').filter({ hasText: 'Claude' }).count()) >= 4, 'Hestia shows Claude\'s changes in Change history');
  // the person undoes Claude's contact from the history page
  const row = p.locator('[data-change]').filter({ hasText: /^(?![\s\S]*Undo from)[\s\S]*new contact Marjorie Kline/ }).first();
  await row.locator('button', { hasText: /^Undo this change$/ }).click(); await p.waitForTimeout(400);
  ok(/changed again later/.test(await row.innerText()) || /Undone/.test(await row.innerText()), 'undo from the page answers: ' + (await row.innerText()).replace(/\s+/g, ' ').slice(0, 200));
  r = await c.tool('list_changes', { by: 'claude' });
  ok(r.data.changes.length >= 4, 'list_changes over MCP');
  r = await c.tool('create_record', { collection: 'sales', record: { total: 1 } });
  ok(r.isError && /read-only/.test(r.text), 'tool errors come back as isError with words');
  // wrong key → refused
  const bad = await new Promise((res) => { const http = require('http'); const q = http.request({ host: '127.0.0.1', port: conn.port, path: '/call', method: 'POST', headers: { Authorization: 'Bearer nope', 'Content-Type': 'application/json' } }, (s) => res(s.statusCode)); q.on('error', () => res(0)); q.end('{"tool":"hestia_overview"}'); });
  ok(bad === 401, 'a request without the key is refused (' + bad + ')');
  const badHost = await new Promise((res) => { const http = require('http'); const q = http.request({ host: '127.0.0.1', port: conn.port, path: '/call', method: 'POST', headers: { Host: 'evil.example:80', Authorization: 'Bearer ' + conn.token } }, (s) => res(s.statusCode)); q.on('error', () => res(0)); q.end('{}'); });
  ok(badHost === 403, 'a request with another Host (a web page) is refused (' + badHost + ')');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await p.waitForTimeout(1500); // let the autosave land
  // With the connector on, closing the window sends Hestia to the tray, so
  // app.close() would wait forever. Quit the way the tray's "Quit Hestia" does.
  const gone = app.waitForEvent('close');
  await app.evaluate(({ app: a }) => a.quit());
  await gone;

  // ── Hestia closed: the bridge opens it ──
  const cj = JSON.parse(fs.readFileSync(path.join(ud, 'claude-connector.json'), 'utf8'));
  cj.launch.args = ['--no-sandbox']; fs.writeFileSync(path.join(ud, 'claude-connector.json'), JSON.stringify(cj)); // test machine runs as root
  const t0 = Date.now();
  r = await c.tool('list_records', { collection: 'contacts', search: 'kline' });
  ok(!r.isError && r.data, `with Hestia closed, the bridge opened it and answered (${Math.round((Date.now() - t0) / 1000)} s): ` + r.text.slice(0, 120));
  c.close();
  // stop the Hestia the bridge opened
  try { const pid = JSON.parse(fs.readFileSync(path.join(ud, 'claude-connector.json'), 'utf8')).pid; if (pid) process.kill(pid); } catch {}
  // turned off → a clear message
  const cj2 = JSON.parse(fs.readFileSync(path.join(ud, 'claude-connector.json'), 'utf8')); cj2.enabled = false; fs.writeFileSync(path.join(ud, 'claude-connector.json'), JSON.stringify(cj2));
  const c2 = mcpClient(entry, env); await c2.req('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  r = await c2.tool('hestia_overview');
  ok(r.isError && /turned off in Hestia/.test(r.text), 'connector off → Claude is told how to turn it on');
  c2.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(0);
})().catch((e) => { console.log('CRASH', e.stack.slice(0, 600)); process.exit(1); });
