// dev/tests/review3-docs.js — Document Center: filing, tags, thumbnails, and reading words out of files.
// Lane 3 of the 2026-12-22 code review: each check fails on 0.9.118 before its fix. Shared parts: review3-lib.js.
const { suite } = require('./review3-lib');
const fs = require('fs'); const os = require('os'); const path = require('path');
const doc = (id, name, more) => ({ id, name, storedName: id + '.pdf', ext: 'pdf', size: 1000, added: '2026-01-01T00:00:00Z', folderId: null, tags: [], ...more });
const BRIDGE = `{ addDocument: async () => ({ ok: true, documents: [{ id: 'new1', name: 'Letter.pdf', storedName: 'new1.pdf', ext: 'pdf', size: 10, sizeLabel: '10 B', added: '2026-12-22T12:00:00Z', version: 1, history: [], tags: [] }] }), deleteDocument: async () => ({ ok: true }), openDocument: async () => ({ ok: true }) }`;
suite('review3-docs', [
  ['a file added while looking at the Inbox isn\'t lost to a folder that doesn\'t exist', { bridge: BRIDGE, data: { documents: [doc('d1', 'Scan 1.pdf', { inbox: true }), doc('d9', 'Stray.pdf', { folderId: 'inbox' })], docFolders: [{ id: 'f1', name: 'Deeds', parent: null }] } }, async ({ p, ok, nav, btn, wait, saved, body }) => {
    await nav('Document Center'); await p.getByText(/📥 Inbox/).click(); await wait(200); await btn(/^\+ Add document$/).click(); const d = (await saved()).documents.find((x) => x.id === 'new1') || {};
    ok(d.folderId === null, 'saved as Unfiled: folder ' + JSON.stringify(d.folderId)); await p.getByText(/📭 Unfiled/).click(); await wait(300); const rows = await p.locator('button:text-is("Details")').count(); const t = await body(); ok(rows === 3 && /3 documents in Unfiled/.test(t) && /Stray\.pdf/.test(t), 'it shows under Unfiled, with one saved that way before: ' + rows);
    await p.getByText('📁 Deeds').click(); await wait(200); await btn(/^\+ Add document$/).click(); ok((await saved()).documents[0].folderId === 'f1', 'adding inside a real folder still files it there');
  }],
]);
