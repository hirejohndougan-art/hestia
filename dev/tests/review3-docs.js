// dev/tests/review3-docs.js — Document Center: filing, tags, thumbnails, and reading words out of files.
// Lane 3 of the 2026-12-22 code review: each check fails on 0.9.118 before its fix. Shared parts: review3-lib.js.
const { suite } = require('./review3-lib');
const fs = require('fs'); const os = require('os'); const path = require('path');
const doc = (id, name, more) => ({ id, name, storedName: id + '.pdf', ext: 'pdf', size: 1000, added: '2026-01-01T00:00:00Z', folderId: null, tags: [], ...more });
const BRIDGE = `{ addDocument: async () => ({ ok: true, documents: [{ id: 'new1', name: 'Letter.pdf', storedName: 'new1.pdf', ext: 'pdf', size: 10, sizeLabel: '10 B', added: '2026-12-22T12:00:00Z', version: 1, history: [], tags: [] }] }), deleteDocument: async () => ({ ok: true }), openDocument: async () => ({ ok: true }) }`;
suite('review3-docs', [
  ['a file added while looking at the Inbox isn\'t lost to a folder that doesn\'t exist', { bridge: BRIDGE, data: { documents: [doc('d1', 'Scan 1.pdf', { inbox: true }), doc('d9', 'Stray.pdf', { folderId: 'inbox' })], docFolders: [{ id: 'f1', name: 'Deeds', parent: null }] } }, async ({ p, ok, nav, btn, wait, saved, body }) => {
    await nav('Document Center'); await p.getByText(/^\s*Inbox$/).click(); await wait(200); await btn(/^Add document$/).click(); const d = (await saved()).documents.find((x) => x.id === 'new1') || {};
    ok(d.folderId === null, 'saved as Unfiled: folder ' + JSON.stringify(d.folderId)); await p.getByText(/^\s*Unfiled$/).click(); await wait(300); const rows = await p.locator('button:text-is("Details")').count(); const t = await body(); ok(rows === 3 && /3 documents in Unfiled/.test(t) && /Stray\.pdf/.test(t), 'it shows under Unfiled, with one saved that way before: ' + rows);
    await p.getByText('Deeds', { exact: true }).click(); await wait(200); await btn(/^Add document$/).click(); ok((await saved()).documents[0].folderId === 'f1', 'adding inside a real folder still files it there');
  }],
  ['more than one tag can be typed on a document', { bridge: BRIDGE, data: { documents: [doc('d1', 'Audit.pdf', { tags: ['2026'] }), doc('d2', 'Deed.pdf')] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    await nav('Document Center'); await btn(/^Details$/).first().click(); await wait(300); const i = p.locator('input[placeholder="e.g. 2026, audit, urgent"]'); await i.click(); await p.keyboard.press('End'); await p.keyboard.type(', board minutes, urgent');
    ok(await i.inputValue() === '2026, board minutes, urgent', 'the box keeps commas and spaces while typing: ' + await i.inputValue());
    ok(JSON.stringify((await saved()).documents[0].tags) === '["2026","board minutes","urgent"]', 'three tags saved: ' + JSON.stringify((await saved()).documents[0].tags));
    await btn(/^Done$/).click(); await wait(200); await btn(/^Details$/).nth(1).click(); await wait(300); ok(await i.inputValue() === '', 'the next document starts with its own tags');
  }],
  ['thumbnails are still made after the list changes', { bridge: `{ ...${BRIDGE}, docBytes: async (n) => { await new Promise((r) => setTimeout(r, 400)); const s = atob('R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs='); return { ok: true, bytes: Uint8Array.from(s, (c) => c.charCodeAt(0)) }; }, thumbGet: async () => ({ ok: true, thumbs: {} }), thumbSave: async (n) => { (window.__thumbs = window.__thumbs || []).push(n); return { ok: true }; } }`,
    data: { documents: ['a', 'b', 'c', 'd'].map((x) => doc(x, x + '.gif', { storedName: x + '.gif', ext: 'gif' })) } }, async ({ p, ok, nav, wait }) => {
    await nav('Document Center'); await p.locator('input[placeholder^="Search name"]').fill('c.gif'); await wait(100); await p.locator('input[placeholder^="Search name"]').fill(''); await wait(3500);
    const t = [...new Set(await p.evaluate(() => window.__thumbs || []))].sort(); ok(t.join() === 'a.gif,b.gif,c.gif,d.gif', 'every document gets its picture: ' + t.join());
  }],
  ['a saved view whose folder was deleted shows all documents', { bridge: BRIDGE, data: { documents: [doc('d1', 'Audit.pdf')], docFolders: [{ id: 'f1', name: 'Deeds', parent: null }], docViews: [{ id: 'v1', name: 'Old deeds', filters: { q: '', folder: 'gone' } }] } }, async ({ p, ok, nav, wait, body }) => {
    await nav('Document Center'); await p.getByText(/^\s*Old deeds$/).click(); await wait(300); ok(/Audit\.pdf/.test(await body()) && !/in null/.test(await body()), 'no empty "in null" list');
  }],
  ['words after a blank formatted cell in an Excel file are read', null, async ({ ok, root }) => {
    const Excel = require(path.join(root, 'node_modules/exceljs')); const { extractFile } = require(path.join(root, 'electron/docindex/extract.js')); const wb = new Excel.Workbook(); const ws = wb.addWorksheet('S');
    ws.getCell('A1').value = 'Donor'; ws.getCell('A2').border = { bottom: { style: 'thin' } }; ws.getCell('B2').value = 'Railroad depot'; ws.getCell('C2').value = 1912; ws.getCell('D2').value = { richText: [{ text: 'Gal' }, { font: { bold: true }, text: 'veston' }] };
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'r3x-')), 'a.xlsx'); await wb.xlsx.writeFile(f); const r = await extractFile(f, 'xlsx');
    ok(/Railroad depot\t1912/.test(r.text), 'words, not a cell\'s internal number: ' + JSON.stringify(r.text)); ok(/Galveston/.test(r.text), 'a partly bold word stays one word');
  }],
  ['a scan from a scanner with a fast clock is brought in', null, async ({ ok, root }) => {
    const { createIntake } = require(path.join(root, 'electron/docindex/intake.js')); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r3i-')); const mk = (n) => { const x = path.join(d, n); fs.mkdirSync(x); return x; }; const dir = mk('scans'), store = mk('store'), data = mk('data');
    const it = createIntake({ dataDir: data, docsRoot: () => store, humanSize: String, intervalMs: 1e9 }); it.setConfig({ dir, enabled: true }); it.stop();
    fs.writeFileSync(path.join(dir, 'scan.pdf'), 'x'); const ahead = new Date(Date.now() + 3 * 3600e3); fs.utimesSync(path.join(dir, 'scan.pdf'), ahead, ahead); it.scan(); ok(it.scan().length === 1, 'file dated three hours ahead comes in once it stops changing');
    fs.writeFileSync(path.join(dir, 'fresh.pdf'), 'x'); it.scan(); ok(it.scan().length === 0, 'a file written this second still waits');
  }],
  ['words in Word and OpenDocument files don\'t run together', null, async ({ ok, root }) => {
    const { xmlText, extractFile } = require(path.join(root, 'electron/docindex/extract.js')); const Zip = require(path.join(root, 'node_modules/adm-zip')); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r3o-'));
    ok(xmlText('<w:p><w:t>Page one</w:t><w:br w:type="page"/><w:t>Deed</w:t><w:tab w:val="x"/><w:t>1912</w:t></w:p>', 'w:p') === 'Page one\nDeed\t1912', 'page breaks in Word');
    const odf = async (ext, xml) => { const z = new Zip(); z.addFile('content.xml', Buffer.from(xml)); const f = path.join(dir, 'a.' + ext); z.writeZip(f); return (await extractFile(f, ext)).text; };
    const odt = await odf('odt', '<office:text><text:h>Minutes</text:h><text:p>Railroad</text:p></office:text>'); ok(odt === 'Minutes\nRailroad', 'a heading and the text under it: ' + JSON.stringify(odt));
    const ods = await odf('ods', '<table:table-row><table:table-cell><text:p>Smith</text:p></table:table-cell><table:table-cell><text:p>1912</text:p></table:table-cell></table:table-row>'); ok(/^Smith\s+1912$/.test(ods), 'spreadsheet cells: ' + JSON.stringify(ods));
  }],
  ['a two-digit year like 12/25/48 is suggested as 1948', null, async ({ ok, root }) => {
    const { findDates } = require(path.join(root, 'electron/docindex/suggest.js')); const now = new Date('2026-11-15T12:00:00'); const one = (s) => (findDates(s, now)[0] || {}).iso;
    ok(one('Dated 12/25/48') === '1948-12-25', String(one('Dated 12/25/48'))); ok(one('Dated 3/4/21') === '2021-03-04' && one('Dated 3/4/75') === '1975-03-04' && one('Dated 3/4/2048') === undefined, 'others unchanged');
  }],
  ['curly quotes and special letters in RTF files are read', null, async ({ ok, root }) => {
    const { rtfText } = require(path.join(root, 'electron/docindex/extract.js')); const a = rtfText("{\\rtf1\\ansi don\\'92t \\'93stop\\'94 Jos\\'e9}"); ok(a === 'don\u2019t \u201cstop\u201d Jos\u00e9', JSON.stringify(a));
    const b = rtfText("{\\rtf1\\ansi don\\u8217\\'92t D\\u345?vo\\u-10179?x}"); ok(/^don\u2019t D\u0159vo/.test(b), JSON.stringify(b));
  }],
  ['deleted folders stay deleted', { bridge: BRIDGE, data: { documents: [doc('d1', 'Old.pdf', { category: 'legal', folderId: 'fold-legal' })], docFolders: [{ id: 'fold-legal', name: 'Legal', parent: null }] } }, async ({ p, ok, nav, btn, wait, saved }) => {
    await nav('Document Center'); await p.locator('[title="Delete folder"]').first().click(); await wait(200); await btn(/^Delete folder$/).last().click(); await wait(300); await nav('Dashboard'); await nav('Document Center'); const d = await saved();
    ok(d.docFolders.length === 0 && d.documents[0].folderId === null, 'the starter folders don\'t come back: ' + JSON.stringify(d.docFolders.map((f) => f.name)));
  }],
  ['a document that was deleted can be scanned in again', null, async ({ ok, root }) => {
    const { createIntake, storedCopyOf = () => 'missing' } = require(path.join(root, 'electron/docindex/intake.js')); const pages = require(path.join(root, 'electron/docindex/pages.js')); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r3d-')); const mk = (n) => { const x = path.join(d, n); fs.mkdirSync(x); return x; }; const dir = mk('scans'), store = mk('store'), data = mk('data');
    fs.writeFileSync(path.join(store, 'gone.pdf'), 'old deed'); fs.writeFileSync(path.join(store, 'gone0.pdf'), 'older deed'); fs.writeFileSync(path.join(store, 'kept.pdf'), 'minutes');
    let bin = [{ kind: 'contact', record: { id: 'c1' } }, { kind: 'document', record: { id: 'd1', storedName: 'gone.pdf', history: [{ storedName: 'gone0.pdf' }] } }];
    const it = createIntake({ dataDir: data, docsRoot: () => store, humanSize: String, intervalMs: 1e9, duplicateOf: (f) => storedCopyOf(pages.checksum(f), pages.checksums(store), () => bin) }); it.setConfig({ dir, enabled: true }); it.stop();
    const scan = (name, words) => { const f = path.join(dir, name); fs.writeFileSync(f, words); const t = new Date(Date.now() - 60000); fs.utimesSync(f, t, t); it.scan(); return it.scan().map((x) => x.name).join(); };
    ok(scan('Deed.pdf', 'old deed') === 'Deed.pdf', 'the deleted document\'s paper comes into the Inbox as new'); ok(scan('Deed0.pdf', 'older deed') === 'Deed0.pdf', 'so does an earlier version of it');
    ok(scan('Minutes.pdf', 'minutes') === '' && it.info().skipped.length === 1, 'a document that is still there isn\'t added twice'); ok(scan('Deed again.pdf', 'old deed') === '', 'nor is the new copy, scanned once more');
    ok(fs.readFileSync(path.join(store, 'gone.pdf'), 'utf8') === 'old deed', 'the deleted document\'s own file is left alone, so it can still be put back'); bin = null; ok(scan('Minutes2.pdf', 'minutes') === '', 'works when there is no list of deleted things');
  }],
]);
